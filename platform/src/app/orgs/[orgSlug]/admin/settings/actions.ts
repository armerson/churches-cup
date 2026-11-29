"use server";
import { createClient } from "@/lib/supabase/server";
import { canManageOffice } from "@/lib/office-settings";
import { getOrgIdBySlug } from "@/lib/tournaments";
import { COUNTRY_CODES, isCurrency } from "@/lib/regions";
import { validTimeZone } from "@/lib/tournament-schedule";
import { getStripe } from "@/lib/stripe";
import { setLanguage } from "@/app/language-actions";
import { revalidatePath } from "next/cache";
export async function saveOfficeSettings(orgSlug: string, _previous: { error: string | null; saved: boolean }, form: FormData) {
  if (!(await canManageOffice(orgSlug))) return { error: "Only this office’s administrators can change these settings.", saved: false };
  const id = await getOrgIdBySlug(orgSlug);
  if (!id) return { error: "Organisation not found.", saved: false };
  const legalName = String(form.get("legalName") ?? "").trim();
  const country = String(form.get("country") ?? "");
  const currency = String(form.get("currency") ?? "");
  const timeZone = String(form.get("timeZone") ?? "");
  const defaultLanguage = String(form.get("defaultLanguage") ?? "");
  if (!legalName || legalName.length > 200 || !COUNTRY_CODES.includes(country) || !isCurrency(currency) || !validTimeZone(timeZone) || !["en","es","sq","cs","fr"].includes(defaultLanguage))
    return { error: "Choose a legal organisation name, country, currency, time zone and language.", saved: false };
  const db = await createClient();
  const { data: org, error: orgError } = await db.from("organisations").select("stripe_account_id").eq("id", id).single();
  if (orgError) return { error: "Could not load payment settings.", saved: false };
  if (org.stripe_account_id) {
    try {
      const account = await getStripe().accounts.retrieve(org.stripe_account_id);
      if (account.country !== country) return { error: "The legal country must match your connected Stripe account. Contact the platform administrator to change legal entities.", saved: false };
    } catch { return { error: "Could not verify the connected payment account. Please try again later.", saved: false }; }
  }
  const { error } = await db.from("organisation_settings").upsert({ org_id: id, legal_name: legalName,
    country, currency, time_zone: timeZone, default_language: defaultLanguage, updated_at: new Date().toISOString() }).select("org_id").single();
  if (error) return { error: "Could not save national-office settings.", saved: false };
  await setLanguage(defaultLanguage);
  revalidatePath(`/orgs/${orgSlug}/admin`, "layout");
  return { error: null, saved: true };
}
