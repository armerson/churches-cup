import "server-only";
import { getStripe } from "./stripe";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { canManageOffice, getOfficeSettings } from "./office-settings";
import { getOrgIdBySlug } from "./tournaments";

export async function getStripeOnboardingUrl(orgSlug: string): Promise<{ url: string | null; error: string | null }> {
  if (!(await canManageOffice(orgSlug))) return { url: null, error: "Only this office’s administrators can manage payment onboarding." };
  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) return { url: null, error: "Organisation not found." };
  let settings;
  try { settings = await getOfficeSettings(orgSlug); } catch { return {url:null,error:"Could not load payment settings."}; }
  if (!settings.country || !settings.legalName) return { url: null, error: "Save your legal organisation name and country in Office & payments first." };
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl || !siteUrl.startsWith("https://")) return { url: null, error: "Secure payment return URLs are not configured." };
  try {
    const db = await createClient();
    const { data: org, error: readError } = await db.from("organisations").select("stripe_account_id").eq("id", orgId).single();
    if (readError || !org) return { url: null, error: "Could not load payment settings." };
    const stripe = getStripe();
    let accountId = org.stripe_account_id;
    if (accountId) {
      const existing = await stripe.accounts.retrieve(accountId);
      if (existing.country !== settings.country) return { url: null, error: "Your legal country must match the existing Stripe account. Contact the platform administrator." };
    } else {
      const platform = await stripe.accounts.retrieve(null);
      if (!platform.country) return { url: null, error: "The platform’s Stripe country is not configured." };
      const [source, destination] = await Promise.all([
        stripe.countrySpecs.retrieve(platform.country), stripe.countrySpecs.retrieve(settings.country),
      ]);
      if (!source.supported_transfer_countries.includes(settings.country) || destination.id !== settings.country)
        return { url: null, error: "Stripe onboarding is not available for this office’s legal country on this platform. Free tournaments are still available." };
      // Preserve this live platform's existing v1 destination-charge model.
      // Idempotency makes double-clicks/retries reuse this office's account.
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
    const link = await stripe.accountLinks.create({ account: accountId, type: "account_onboarding",
      refresh_url: `${siteUrl}/orgs/${orgSlug}/admin/stripe/refresh`, return_url: `${siteUrl}/orgs/${orgSlug}/admin/stripe/return` });
    return { url: link.url, error: null };
  } catch {
    return { url: null, error: "Stripe could not start onboarding for this legal country. Check that it is enabled for your platform, or contact the platform administrator." };
  }
}
