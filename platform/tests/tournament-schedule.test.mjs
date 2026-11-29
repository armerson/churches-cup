import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

function load(file, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, Date, Intl, FormData, console, require: (name) => dependencies[name] ?? {} });
  return exports;
}
const schedule = load("lib/tournament-schedule.ts");
function form(extra = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ startsAt: "2027-06-12", endsAt: "", ...schedule.DEFAULT_SCHEDULE,
    startTime: "09:00", endTime: "17:00", groupStartAt: "2027-06-12T09:30", knockoutStartAt: "2027-06-12T14:00", ...extra })) data.set(key, String(value));
  return data;
}

test("stage start times use UK summer/winter time independently of the server timezone", () => {
  assert.equal(schedule.parseUKDateTime("2027-06-12T09:30").toISOString(), "2027-06-12T08:30:00.000Z");
  assert.equal(schedule.parseUKDateTime("2027-01-12T09:30").toISOString(), "2027-01-12T09:30:00.000Z");
  assert.equal(schedule.formatUKDateTime("2027-06-12T08:30:00Z"), "2027-06-12T09:30");
});
test("invalid dates and the missing or repeated UK clock-change hour are rejected", () => {
  for (const value of ["2027-02-30T09:00", "2027-03-28T01:30", "2027-10-31T01:30", "2027-06-12T25:00", "invalid"]) assert.equal(schedule.parseUKDateTime(value), null, value);
});
test("date and stage timing plans validate before persistence", () => {
  const result = schedule.parseScheduleForm(form());
  assert.equal(result.error, null);
  assert.equal(result.data.schedule.groupMatchMinutes, 20);
  for (const change of [ { startsAt: "2027-02-30" }, { endsAt: "2027-06-11" }, { endTime: "08:00" }, { groupStartAt: "2027-06-13T09:00" }, { groupMatchMinutes: 0 }, { knockoutGapMinutes: -1 }, { groupGapMinutes: "1.5" } ]) assert(schedule.parseScheduleForm(form(change)).error, JSON.stringify(change));
});
test("multi-day event windows and a zero-minute turnaround are supported", () => {
  assert.equal(schedule.parseScheduleForm(form({ endsAt: "2027-06-13", endTime: "08:00", knockoutStartAt: "2027-06-13T07:00", groupGapMinutes: 0 })).error, null);
});
test("blank schedules stay explicitly unconfirmed and date ranges avoid duplicate dates", () => {
  const empty = schedule.readSchedule(null);
  assert.equal(schedule.tournamentTimeLabel(empty), "Times to be confirmed");
  assert.equal(schedule.tournamentDateLabel(null), "Date to be announced");
  assert.equal(schedule.tournamentDateLabel("2027-06-12", "2027-06-12"), "Sat, 12 Jun 2027");
  assert(schedule.tournamentDateLabel("2027-06-12", "2027-06-13").includes("Sun, 13 Jun 2027"));
});
test("saved schedule parsing rejects corrupt values and preserves valid zero gaps", () => {
  const s = schedule.readSchedule({ schedule: { startTime: "bad", groupStartAt: "invalid", groupMatchMinutes: -5, groupGapMinutes: 0 } });
  assert.equal(s.startTime, ""); assert.equal(s.groupStartAt, ""); assert.equal(s.groupMatchMinutes, 20); assert.equal(s.groupGapMinutes, 0);
});
test("group and knockout scheduling apply their independent starts, lengths and gaps", () => {
  const engine = load("lib/scheduling.ts", { "./tournament-schedule": schedule });
  const input = schedule.parseScheduleForm(form({ groupMatchMinutes: 15, groupGapMinutes: 3, knockoutMatchMinutes: 25, knockoutGapMinutes: 10 })).data.schedule;
  const groups = engine.scheduleGroupFixtures([
    { id: "g1", groupLabel: "A", round: "Round 1" }, { id: "g2", groupLabel: "A", round: "Round 2" },
  ], { A: "pitch1" }, schedule.parseUKDateTime(input.groupStartAt), input.groupMatchMinutes, input.groupGapMinutes);
  assert.equal(groups[0].scheduledAt, "2027-06-12T08:30:00.000Z");
  assert.equal(groups[1].scheduledAt, "2027-06-12T08:48:00.000Z");
  assert.equal(groups[0].durationMinutes, 15);
  const knockouts = engine.scheduleKnockoutFixtures([
    { id: "k1", competitionId: "cup", bracketMatchId: 1 }, { id: "k2", competitionId: "cup", bracketMatchId: 2 },
  ], ["cup"], ["pitch1"], schedule.parseUKDateTime(input.knockoutStartAt), input.knockoutMatchMinutes, input.knockoutGapMinutes);
  assert.equal(knockouts[0].scheduledAt, "2027-06-12T13:00:00.000Z");
  assert.equal(knockouts[1].scheduledAt, "2027-06-12T13:35:00.000Z");
  assert.equal(knockouts[0].durationMinutes, 25);
});
test("saving timings authorizes the exact tournament, preserves branding and respects RLS errors", async () => {
  let allowed = false, targetId = "t1", writes = 0, payload, error = null;
  const query = { select: () => query, eq: () => query, single: async () => ({ data: { settings: { branding: { primaryColor: "#123456" }, other: true } }, error: null }),
    update: (value) => { writes++; payload = value; return { eq: () => ({ select: () => ({ single: async () => ({ data: error ? null : { id: "t1" }, error }) }) }) }; } };
  const invalidated = [];
  const actions = load("app/orgs/[orgSlug]/admin/actions.ts", {
    "@/lib/tournament-schedule": schedule,
    "@/lib/orgs": { isOrgAdmin: async () => allowed },
    "@/lib/tournaments": { getTournamentBySlug: async () => ({ id: targetId }) },
    "@/lib/supabase/server": { createClient: async () => ({ from: () => query }) },
    "next/cache": { revalidatePath: (p) => invalidated.push(p) },
  });
  const save = (data = form()) => actions.saveTournamentSchedule("t1", "ambassadors", "cup", { error: null, saved: false }, data);
  assert.equal((await save()).saved, false); assert.equal(writes, 0);
  allowed = true; targetId = "another-tournament";
  assert.equal((await save()).saved, false); assert.equal(writes, 0);
  targetId = "t1";
  assert.equal((await save(form({ groupMatchMinutes: 0 }))).saved, false); assert.equal(writes, 0);
  assert.equal((await save()).saved, true); assert.equal(writes, 1);
  assert.equal(payload.starts_at, "2027-06-12"); assert.equal(payload.settings.branding.primaryColor, "#123456"); assert.equal(payload.settings.other, true);
  assert.equal(payload.settings.schedule.knockoutStartAt, "2027-06-12T14:00");
  assert(invalidated.includes("/tournaments/ambassadors/cup")); assert(invalidated.includes("/matchday"));
  error = { code: "42501" }; assert.equal((await save()).saved, false);
});

test("international wall times round-trip with summer, winter and fractional offsets", () => {
  for (const [zone, value, utc] of [
    ["Europe/Madrid", "2027-06-12T10:00", "2027-06-12T08:00:00.000Z"],
    ["Europe/Tirane", "2027-01-12T10:00", "2027-01-12T09:00:00.000Z"],
    ["Europe/Prague", "2027-06-12T10:00", "2027-06-12T08:00:00.000Z"],
    ["Asia/Kolkata", "2027-06-12T10:00", "2027-06-12T04:30:00.000Z"],
    ["Asia/Kathmandu", "2027-06-12T10:00", "2027-06-12T04:15:00.000Z"],
    ["America/New_York", "2027-06-12T10:00", "2027-06-12T14:00:00.000Z"],
  ]) {
    assert.equal(schedule.parseUKDateTime(value, zone)?.toISOString(), utc);
    assert.equal(schedule.formatUKDateTime(utc, zone), value);
  }
  assert.equal(schedule.parseUKDateTime("2027-03-28T02:30", "Europe/Prague"), null);
  assert.equal(schedule.parseUKDateTime("2027-10-31T02:30", "Europe/Prague"), null);
  assert(schedule.parseScheduleForm(form({ timeZone: "invalid-zone" })).error);
  assert.equal(schedule.parseScheduleForm(form({ timeZone: "Europe/Prague" })).data.schedule.timeZone, "Europe/Prague");
});
test("fixture plans cannot overrun the chosen finish or tournament date window", () => {
  const plan = schedule.parseScheduleForm(form({ timeZone: "Europe/Prague" })).data.schedule;
  assert.equal(schedule.scheduleWindowError([{ scheduledAt: "2027-06-12T14:40:00Z", durationMinutes: 20 }], plan, "2027-06-12", null), null);
  assert.match(schedule.scheduleWindowError([{ scheduledAt: "2027-06-12T14:50:00Z", durationMinutes: 20 }], plan, "2027-06-12", null), /after the planned finish/);
  assert.match(schedule.scheduleWindowError([{ scheduledAt: "2027-06-12T05:00:00Z", durationMinutes: 20 }], plan, "2027-06-12", null), /before/);
  assert.match(schedule.scheduleWindowError([{ scheduledAt: "2027-06-13T12:00:00Z", durationMinutes: 20 }], plan, "2027-06-12", null), /dates/);
});

test("weekly timing edits need no end date, allow later stages and preserve the calculated season end", async () => {
  let payload;
  const q={select:()=>q,eq:()=>q,single:async()=>({data:{id:"t1",settings:{branding:{primaryColor:"#123456"}},tournament_type:"weekly",ends_at:"2027-09-01"},error:null}),update:v=>{payload=v;return q;}};
  const actions=load("app/orgs/[orgSlug]/admin/actions.ts",{"@/lib/tournament-schedule":schedule,"@/lib/orgs":{isOrgAdmin:async()=>true},"@/lib/tournaments":{getTournamentBySlug:async()=>({id:"t1"})},"@/lib/supabase/server":{createClient:async()=>({from:()=>q})},"next/cache":{revalidatePath(){}}});
  assert.equal((await actions.saveTournamentSchedule("t1","org","cup",{},form({endsAt:"not-a-date",knockoutStartAt:"2027-08-20T14:00"}))).saved,true);
  assert.equal("ends_at" in payload,false);assert.equal(payload.settings.schedule.knockoutStartAt,"2027-08-20T14:00");
});
