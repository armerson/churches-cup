import "server-only";
import { getCurrentMemberships } from "./auth";
import { createClient } from "./supabase/server";

const ADMIN_ROLES = ["org_admin", "tournament_admin"];

// UI-level gate only, for a sensible logged-out/wrong-role experience —
// the real enforcement is the RLS policies on tournaments/competitions/
// pitches, which re-check this exact thing server-side on every write
// regardless of what this function returns.
export async function isOrgAdmin(orgSlug: string): Promise<boolean> {
  const memberships = await getCurrentMemberships();
  return memberships.some((m) => m.orgSlug === orgSlug && ADMIN_ROLES.includes(m.role));
}

// Same UI-level-gate-only caveat as isOrgAdmin() above — the real
// enforcement is promotions' (and organisations', platform_admins' own)
// RLS policies, which call the SQL is_platform_admin() function
// directly. Calls that same function via RPC rather than selecting from
// platform_admins (which a non-admin has no read access to at all) —
// the function is SECURITY DEFINER specifically so this check works
// without needing its own read grant on the underlying table.
export async function isPlatformAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("is_platform_admin");
  return data === true;
}
