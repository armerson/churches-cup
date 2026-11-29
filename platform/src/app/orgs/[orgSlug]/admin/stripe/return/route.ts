import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { canManageOffice } from "@/lib/office-settings";
import { getOrgIdBySlug } from "@/lib/tournaments";
import { isStripeRecipientReady } from "@/lib/stripe-readiness";
export async function GET(_request: NextRequest, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  if (!(await canManageOffice(orgSlug))) redirect("/account");
  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) redirect("/account");
  const db = await createClient();
  const { data: org } = await db.from("organisations").select("stripe_account_id").eq("id", orgId).maybeSingle();
  if (org?.stripe_account_id) {
    try {
      const account = await getStripe().accounts.retrieve(org.stripe_account_id);
      await createAdminClient().from("organisations").update({ stripe_onboarding_complete: isStripeRecipientReady(account) }).eq("id", orgId);
    } catch { redirect(`/orgs/${orgSlug}/admin/settings?payments=check-required`); }
  }
  redirect(`/orgs/${orgSlug}/admin/settings`);
}
