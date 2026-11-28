import "server-only";
import { createClient } from "./supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
};

// Data Access Layer: the one place that reads the session. Every caller
// must sit behind a <Suspense> boundary (Cache Components treats a cookie
// read as request-time, so it can't be part of the static shell) — see
// node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md
//
// Deliberately NOT "use cache: private" (despite that being the documented
// pattern for a session read under Cache Components) — supabase-js's own
// session-loading internals call Date.now(), which Next treats as an
// unstable value inside a "use cache" boundary and logged as a real error
// on every single request in production (confirmed via Vercel's runtime
// logs), not just a one-off build-time warning. Plain and uncached is
// exactly the choice already made for every other per-request,
// tenant-isolated read in this codebase (lib/teams.ts, lib/tournaments.ts,
// lib/fixtures.ts) — this just extends that same reasoning here instead
// of fighting a third-party library's internals to keep the cache.
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;
  return { id: user.id, email: user.email ?? null };
}

export type Membership = {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
};

// Which organisations the current user belongs to, and with what role.
// Same session-read pattern as getCurrentUser above (see its comment for
// why this isn't "use cache: private").
export async function getCurrentMemberships(): Promise<Membership[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("memberships")
    .select("org_id, role, organisations(name, slug)")
    .eq("user_id", user.id);

  if (error || !data) return [];

  // Without generated Database types (no real Supabase project linked yet),
  // supabase-js infers the joined relation as an array; it's really the one
  // parent row the foreign key points to.
  return data.map((row) => {
    const org = Array.isArray(row.organisations)
      ? row.organisations[0]
      : row.organisations;
    return {
      orgId: row.org_id,
      orgName: org?.name ?? "",
      orgSlug: org?.slug ?? "",
      role: row.role,
    };
  });
}
