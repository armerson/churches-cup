import "server-only";
import { createClient } from "./supabase/server";

export type RosterPlayer = { id: string; playerName: string; shirtNumber: number | null };

// Not cached — same reason as lib/teams.ts (reads the session cookie via
// RLS-respecting queries), must sit behind Suspense.
export async function getRoster(registrationId: string): Promise<RosterPlayer[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("rosters")
    .select("id, player_name, shirt_number")
    .eq("registration_id", registrationId)
    .order("created_at", { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id,
    playerName: r.player_name,
    shirtNumber: r.shirt_number,
  }));
}

// Batch form of getRoster, keyed by registration_id — used by the
// fixtures page to populate a goalscorer dropdown for every fixture's two
// teams in one query instead of one per fixture. A plain object, not a
// Map, since this crosses the server/client component boundary as a
// prop (Map doesn't serialize through that boundary).
export async function getRostersByRegistrationIds(
  registrationIds: string[],
): Promise<Record<string, RosterPlayer[]>> {
  if (registrationIds.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("rosters")
    .select("id, registration_id, player_name, shirt_number")
    .in("registration_id", registrationIds)
    .order("created_at", { ascending: true });

  const byRegistration: Record<string, RosterPlayer[]> = {};
  for (const r of data ?? []) {
    const list = (byRegistration[r.registration_id] ??= []);
    list.push({ id: r.id, playerName: r.player_name, shirtNumber: r.shirt_number });
  }
  return byRegistration;
}

export type RegistrationContext = {
  teamName: string;
  tournamentName: string;
  orgSlug: string;
  tournamentSlug: string;
};

// For the roster page's header/back-link — which team and tournament a
// registration belongs to. Relies on the same RLS as everything else
// here (the viewer can read this registration at all only if they
// administer the tournament, manage the team, or the tournament/
// registration is otherwise visible to them).
export async function getRegistrationContext(
  registrationId: string,
): Promise<RegistrationContext | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("registrations")
    .select("teams(name), tournaments(name, slug, organisations(slug))")
    .eq("id", registrationId)
    .maybeSingle();
  if (!data) return null;

  const team = Array.isArray(data.teams) ? data.teams[0] : data.teams;
  const tournament = Array.isArray(data.tournaments) ? data.tournaments[0] : data.tournaments;
  const org = tournament ? (Array.isArray(tournament.organisations) ? tournament.organisations[0] : tournament.organisations) : null;
  if (!team || !tournament || !org) return null;

  return {
    teamName: team.name,
    tournamentName: tournament.name,
    orgSlug: org.slug,
    tournamentSlug: tournament.slug,
  };
}

export type RegistrationSummary = {
  id: string;
  teamId: string;
  teamName: string;
  status: string;
};

// The current user's own registrations for one tournament (across every
// status — pending/reserved/confirmed/waitlisted — not just confirmed
// ones), so a "manage squad" link can be offered as soon as a team has
// registered, before payment/capacity even resolves it.
export async function getMyRegistrationsForTournament(
  tournamentId: string,
): Promise<RegistrationSummary[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const [owned, managed] = await Promise.all([
    supabase.from("teams").select("id").eq("created_by", user.id),
    supabase.from("team_managers").select("team_id").eq("user_id", user.id),
  ]);
  const myTeamIds = [
    ...new Set([
      ...(owned.data ?? []).map((t) => t.id as string),
      ...(managed.data ?? []).map((t) => t.team_id as string),
    ]),
  ];
  if (myTeamIds.length === 0) return [];

  const { data } = await supabase
    .from("registrations")
    .select("id, team_id, status, teams(name)")
    .eq("tournament_id", tournamentId)
    .in("team_id", myTeamIds);

  return (data ?? []).map((r) => {
    const team = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    return { id: r.id, teamId: r.team_id, teamName: team?.name ?? "", status: r.status };
  });
}
