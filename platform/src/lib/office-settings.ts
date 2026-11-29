import "server-only";
import { createClient } from "./supabase/server";
import { getCurrentMemberships } from "./auth";
import { isPlatformAdmin } from "./orgs";
import { getOrgIdBySlug } from "./tournaments";
import { DEFAULT_OFFICE, type OfficeSettings } from "./office-defaults";
export type { OfficeSettings } from "./office-defaults";
export async function canManageOffice(orgSlug: string): Promise<boolean> {
  const [memberships, platformAdmin] = await Promise.all([getCurrentMemberships(), isPlatformAdmin()]);
  return platformAdmin || memberships.some((m) => m.orgSlug === orgSlug && m.role === "org_admin");
}
export async function getOfficeSettings(orgSlug: string): Promise<OfficeSettings> {
  const id = await getOrgIdBySlug(orgSlug);
  if (!id) return DEFAULT_OFFICE;
  const db = await createClient();
  const { data, error } = await db.from("organisation_settings").select("legal_name,country,currency,time_zone,default_language").eq("org_id", id).maybeSingle();
  if (error) throw new Error("Could not load national-office settings.");
  return data ? { legalName: data.legal_name, country: data.country, currency: data.currency,
    timeZone: data.time_zone, defaultLanguage: data.default_language } : DEFAULT_OFFICE;
}
