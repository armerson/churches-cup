import "server-only";
import { getStripe } from "./stripe";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { canManageOffice, getOfficeSettings } from "./office-settings";
import { getOrgIdBySlug } from "./tournaments";

// Turns the Stripe error behind a failed onboarding into something an
// office admin can act on. The common first-time causes are platform-side
// Stripe setup, not the office's country, so say which one it is instead
// of one catch-all message. Stripe's own error text never contains
// secrets, so it's safe to show to an org admin as a last resort.
export function onboardingErrorMessage(err: unknown): string {
  const e = (err ?? {}) as { type?: string; message?: string };
  const message = typeof e.message === "string" ? e.message : "";
  if (e.type === "StripeAuthenticationError" || /STRIPE_SECRET_KEY is not set|Neither apiKey nor config\.authenticator/i.test(message))
    return "The platform’s Stripe secret key is missing or invalid. Check STRIPE_SECRET_KEY in the deployment settings.";
  if (/signed up for Connect/i.test(message))
    return "Stripe Connect isn’t switched on for the platform’s Stripe account yet. In the Stripe Dashboard, open Connect and finish signing up, then try again.";
  if (/platform-profile|responsibilities of managing losses|platform profile/i.test(message))
    return "Stripe needs the platform’s Connect profile completed first. In the Stripe Dashboard go to Settings → Connect → Platform profile, confirm who is responsible for refunds and losses, then try again.";
  if (e.type === "StripePermissionError")
    return "The platform’s Stripe key isn’t allowed to create connected accounts. Use the account’s full secret key, not a restricted key.";
  return message
    ? `Stripe could not start onboarding: ${message}`
    : "Stripe could not start onboarding for this legal country. Check that it is enabled for your platform, or contact the platform administrator.";
}

export async function getStripeOnboardingUrl(orgSlug: string): Promise<{ url: string | null; error: string | null }> {
  if (!(await canManageOffice(orgSlug))) return { url: null, error: "Only this office’s administrators can manage payment onboarding." };
  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) return { url: null, error: "Organisation not found." };
  let settings;
  try { settings = await getOfficeSettings(orgSlug); } catch { return {url:null,error:"Could not load payment settings."}; }
  if (!settings.country || !settings.legalName) return { url: null, error: "Save your legal organisation name and country in Office & payments first." };
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl || !siteUrl.startsWith("https://")) return { url: null, error: "Secure payment return URLs are not configured." };
  let step = "loading the office's Stripe connection";
  try {
    const db = await createClient();
    const { data: org, error: readError } = await db.from("organisations").select("stripe_account_id").eq("id", orgId).single();
    if (readError || !org) return { url: null, error: "Could not load payment settings." };
    const stripe = getStripe();
    let accountId = org.stripe_account_id;
    if (accountId) {
      step = "retrieving the existing connected account";
      const existing = await stripe.accounts.retrieve(accountId);
      if (existing.country !== settings.country) return { url: null, error: "Your legal country must match the existing Stripe account. Contact the platform administrator." };
    } else {
      step = "reading the platform's Stripe account";
      const platform = await stripe.accounts.retrieve(null);
      if (!platform.country) return { url: null, error: "The platform’s Stripe country is not configured." };
      step = "checking Stripe country support";
      const [source, destination] = await Promise.all([
        stripe.countrySpecs.retrieve(platform.country), stripe.countrySpecs.retrieve(settings.country),
      ]);
      if (!source.supported_transfer_countries.includes(settings.country) || destination.id !== settings.country)
        return { url: null, error: "Stripe onboarding is not available for this office’s legal country on this platform. Free tournaments are still available." };
      // Preserve this live platform's existing v1 destination-charge model.
      // Idempotency makes double-clicks/retries reuse this office's account.
      step = "creating the connected account";
      const account = await stripe.accounts.create({
        country: settings.country,
        business_profile: { name: settings.legalName },
        controller: { stripe_dashboard: { type: "express" }, fees: { payer: "application" }, losses: { payments: "application" }, requirement_collection: "stripe" },
        capabilities: { transfers: { requested: true } },
        metadata: { organisation_id: orgId },
      }, { idempotencyKey: `office-onboarding-${orgId}` });
      accountId = account.id;
      // Trusted consequence of the exact office-admin check above. Never
      // accept an account ID or destination from the browser.
      const { error } = await createAdminClient().from("organisations").update({ stripe_account_id: accountId, stripe_onboarding_complete: false }).eq("id", orgId).select("id").single();
      if (error) return { url: null, error: "Could not save the payment connection. Please retry; your setup will be reused." };
    }
    step = "creating the onboarding link";
    const link = await stripe.accountLinks.create({ account: accountId, type: "account_onboarding",
      refresh_url: `${siteUrl}/orgs/${orgSlug}/admin/stripe/refresh`, return_url: `${siteUrl}/orgs/${orgSlug}/admin/stripe/return` });
    return { url: link.url, error: null };
  } catch (err) {
    // Server log only: which step failed and Stripe's own error/request id,
    // so the cause can be found in the host's logs.
    const e = (err ?? {}) as { type?: string; code?: string; message?: string; requestId?: string };
    console.error("Stripe onboarding failed", { orgSlug, step, type: e.type, code: e.code, message: e.message, requestId: e.requestId });
    return { url: null, error: onboardingErrorMessage(err) };
  }
}
