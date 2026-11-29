import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";
function load(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, Intl, FormData, console, process: { env: { NEXT_PUBLIC_SITE_URL: "https://events.ambassadorsfc.org" } }, require: (name) => deps[name] ?? {} });
  return exports;
}
const regions = load("lib/regions.ts");
const timing = load("lib/tournament-schedule.ts");
test("legacy tournaments keep GBP, malformed currency settings cannot reach Checkout", () => {
  assert.equal(regions.readRegion(null).currency, "GBP");
  assert.equal(regions.readRegion({ region: { country: "forged", currency: "invalid" } }).currency, "GBP");
  assert.equal(regions.formatMoney(12500, "EUR"), "€125.00");
  assert(regions.formatMoney(12500, "CZK").includes("125.00"));
  assert.equal(regions.countryName("AL"), "Albania");
});
test("Checkout and payment records use the same event currency and connected organiser", async () => {
  for (const currency of ["GBP", "EUR", "CZK", "ALL"]) {
    let checkout, payment, reservations = 0;
    const tournament = { id: "t1", name: "Cup", entry_fee_cents: 12500, settings: { region: { country: "CZ", currency } }, organisations: { stripe_account_id: "acct_organiser", stripe_onboarding_complete: true } };
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: tournament }), insert: async (payload) => { payment = payload; return { error: null }; } };
    const payments = load("lib/payments.ts", {
      "./regions": regions, "./stripe-readiness": load("lib/stripe-readiness.ts"),
      "./supabase/server": { createClient: async () => ({ from: () => query, rpc: async () => { reservations++; return { error: null }; } }) },
      "./stripe": { getStripe: () => ({ accounts: {retrieve: async () => ({capabilities:{transfers:"active"},payouts_enabled:true,requirements:{}})}, checkout: { sessions: { create: async (payload) => { checkout = payload; return { id: "cs_test", url: "https://checkout.stripe.com/test" }; } } } }) },
    });
    assert.equal((await payments.createCheckoutForRegistration("r1", "t1")).error, null);
    assert.equal(checkout.line_items[0].price_data.currency, currency.toLowerCase());
    assert.equal(checkout.line_items[0].price_data.unit_amount, 12500);
    assert.equal(checkout.payment_intent_data.transfer_data.destination, "acct_organiser");
    assert.equal(payment.currency, currency.toLowerCase());
    assert.equal(payment.amount_cents, 12500);
    assert.equal(reservations, 1);
  }
});
test("new tournaments persist country, currency and local registration times; invalid settings never write", async () => {
  let payload, writes = 0;
  const actions = load("app/orgs/[orgSlug]/admin/actions.ts", {
    "@/lib/regions": regions, "@/lib/tournament-schedule": timing,
    "@/lib/playing-sessions": load("lib/playing-sessions.ts"),
    "@/lib/league-setup": load("lib/league-setup.ts"),
    "@/lib/tournaments": { getOrgIdBySlug: async () => "org1" },
    // createTournament reads back the new row's id (.select("id").single())
    // so it can insert a multi-day/weekly tournament's playing sessions.
    "@/lib/supabase/server": { createClient: async () => ({ from: () => ({ insert: (value) => { writes++; payload = value; return { select: () => ({ single: async () => ({ data: { id: "t1" }, error: null }) }) }; } }) }) },
    "next/navigation": { redirect: () => { throw new Error("redirect"); } },
  });
  function form(extra = {}) {
    const data = new FormData();
    for (const [key, value] of Object.entries({ name: "Prague Cup", country: "CZ", currency: "CZK", timeZone: "Europe/Prague", entryFee: "125.50", registrationClosesAt: "2027-06-12T10:00", ...extra })) data.set(key, value);
    return data;
  }
  await assert.rejects(actions.createTournament("ambassadors-cz", {}, form()), /redirect/);
  assert.equal(writes, 1); assert.equal(payload.settings.region.country, "CZ"); assert.equal(payload.settings.region.currency, "CZK");
  assert.equal(payload.settings.leagueSetup.kind, "undecided"); assert.equal(payload.settings.schedule.timeZone, "Europe/Prague"); assert.equal(payload.entry_fee_cents, 12550);
  assert.equal(payload.registration_closes_at, "2027-06-12T08:00:00.000Z");
  await assert.rejects(actions.createTournament("ambassadors-cz", {}, form({leagueKind:"groups",leagueCount:"2",leagueNames:"A\nB"})), /redirect/);
  assert.equal(payload.settings.leagueSetup.kind, "groups"); assert.equal(payload.settings.leagueSetup.status, "provisional");
  for (const change of [{ currency: "FAKE" }, { country: "invalid" }, { timeZone: "invalid" }, { entryFee: "1.999" }, { registrationClosesAt: "2027-03-28T02:30" }]) assert((await actions.createTournament("ambassadors-cz", {}, form(change))).error);
  assert.equal(writes, 2);
});

test("an unverified connected recipient cannot reserve a place or open Checkout", async () => {
  let writes = 0;
  const tournament = { entry_fee_cents: 1000, organisations: { stripe_account_id: "acct_pending", stripe_onboarding_complete: true } };
  const query = {select:()=>query,eq:()=>query,maybeSingle:async()=>({data:tournament})};
  const payments = load("lib/payments.ts", {
    "./regions":regions,"./stripe-readiness":load("lib/stripe-readiness.ts"),
    "./supabase/server":{createClient:async()=>({from:()=>query,rpc:async()=>{writes++;}})},
    "./stripe":{getStripe:()=>({accounts:{retrieve:async()=>({capabilities:{transfers:"pending"},payouts_enabled:false})},checkout:{sessions:{create:async()=>{writes++;}}}})},
  });
  assert((await payments.createCheckoutForRegistration("r1","t1")).error);
  assert.equal(writes,0);
});
