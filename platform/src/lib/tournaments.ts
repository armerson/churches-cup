import "server-only";
import {readLeagueSetup,type LeagueSetup} from "./league-setup";
import { readRegion, type TournamentRegion } from "./regions";
import { readBranding, type TournamentBranding } from "./branding";
import { readSchedule, type TournamentSchedule } from "./tournament-schedule";
import { parseTournamentType, type TournamentType } from "./playing-sessions";
import { ALLOCATION_MODES, type AllocationMode } from "./session-scheduler";
import { createClient } from "./supabase/server";

export type TournamentDetail = {
  leagueSetup?: LeagueSetup;
  branding: TournamentBranding;
  schedule: TournamentSchedule;
  region: TournamentRegion;
  id: string;
  name: string;
  status: string;
  format: string;
  ageCategory: string | null;
  maxTeams: number | null;
  startsAt: string | null;
  endsAt: string | null;
  venue: { name?: string; address?: string } | null;
  entryFeeCents: number;
  registrationClosesAt: string | null;
  websiteRegistrationOpensAt: string | null;
  appRegistrationOpensAt: string | null;
  isPublic: boolean;
  suppressPublicResults: boolean;
  orgName: string;
  tournamentType: TournamentType;
  // Weekly only: per-game fee paid on the night (displayed, never charged).
  matchFeeCents: number | null;
};

// Not cached, same reason as lib/teams.ts — reads the session cookie
// (needed so RLS can apply per-caller), so it's dynamic by nature under
// Cache Components and must sit behind a Suspense boundary.
export async function getTournamentBySlug(
  orgSlug: string,
  tournamentSlug: string,
): Promise<TournamentDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .select(
      `id, name, status, format, age_category, max_teams, starts_at, ends_at, venue,
       entry_fee_cents, registration_closes_at, website_registration_opens_at,
       app_registration_opens_at, is_public, suppress_public_results, settings, tournament_type, match_fee_cents, organisations!inner(slug, name)`,
    )
    .eq("slug", tournamentSlug)
    .eq("organisations.slug", orgSlug)
    .maybeSingle();

  if (error || !data) return null;

  const org = Array.isArray(data.organisations)
    ? data.organisations[0]
    : data.organisations;

  return {
    leagueSetup: data.settings && typeof data.settings === "object" && "leagueSetup" in data.settings ? readLeagueSetup(data.settings) : undefined,
    branding: readBranding(data.settings),
    schedule: readSchedule(data.settings),
    region: readRegion(data.settings),
    id: data.id,
    name: data.name,
    status: data.status,
    format: data.format,
    ageCategory: data.age_category,
    maxTeams: data.max_teams,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    venue: data.venue,
    entryFeeCents: data.entry_fee_cents,
    registrationClosesAt: data.registration_closes_at,
    websiteRegistrationOpensAt: data.website_registration_opens_at,
    appRegistrationOpensAt: data.app_registration_opens_at,
    isPublic: data.is_public,
    suppressPublicResults: data.suppress_public_results,
    orgName: org?.name ?? "",
    tournamentType: parseTournamentType(data.tournament_type) ?? "single_day",
    matchFeeCents: data.match_fee_cents,
  };
}

export type PlayingSession = {
  id: string;
  sessionDate: string | null;
  weekday: number | null;
  startTime: string;
  endTime: string;
  venue: string | null;
};

// Multi-day sessions in date order, weekly ones Monday→Sunday. Public-safe
// (anon can read playing_sessions); pitch restrictions are organiser-only
// and come from getSessionPitchIds below.
export async function getPlayingSessions(tournamentId: string): Promise<PlayingSession[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("playing_sessions")
    .select("id, session_date, weekday, start_time, end_time, venue")
    .eq("tournament_id", tournamentId)
    .order("session_date", { ascending: true, nullsFirst: false })
    .order("weekday", { ascending: true, nullsFirst: false });
  return (data ?? []).map((s) => ({
    id: s.id,
    sessionDate: s.session_date,
    weekday: s.weekday,
    startTime: String(s.start_time).slice(0, 5),
    endTime: String(s.end_time).slice(0, 5),
    venue: s.venue,
  }));
}

// session id -> the pitches it's restricted to. A session missing from
// the map has no restriction (every pitch in the tournament).
export async function getSessionPitchIds(sessionIds: string[]): Promise<Record<string, string[]>> {
  if (sessionIds.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("playing_session_pitches")
    .select("session_id, pitch_id")
    .in("session_id", sessionIds);
  const map: Record<string, string[]> = {};
  for (const row of data ?? []) (map[row.session_id] ??= []).push(row.pitch_id);
  return map;
}

export type CompetitionSessionConfig = {
  sessionIds: string[]; // empty = any session
  groupSessions: Record<string, string>; // fixed group nights
};

export async function getCompetitionSessionConfig(
  competitionIds: string[],
): Promise<Record<string, CompetitionSessionConfig>> {
  const config: Record<string, CompetitionSessionConfig> = {};
  for (const id of competitionIds) config[id] = { sessionIds: [], groupSessions: {} };
  if (competitionIds.length === 0) return config;
  const supabase = await createClient();
  const [sessions, groups] = await Promise.all([
    supabase.from("competition_sessions").select("competition_id, session_id").in("competition_id", competitionIds),
    supabase.from("competition_group_sessions").select("competition_id, group_label, session_id").in("competition_id", competitionIds),
  ]);
  for (const row of sessions.data ?? []) config[row.competition_id]?.sessionIds.push(row.session_id);
  for (const row of groups.data ?? []) {
    if (config[row.competition_id]) config[row.competition_id].groupSessions[row.group_label] = row.session_id;
  }
  return config;
}

export async function getRegistrationCount(
  tournamentId: string,
): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("registrations")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .in("status", ["pending", "reserved", "confirmed"]);
  return count ?? 0;
}

export async function getMyRegisteredTeamIds(
  tournamentId: string,
): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("registrations")
    .select("team_id")
    .eq("tournament_id", tournamentId);
  return new Set((data ?? []).map((r) => r.team_id));
}

export type OrgTournamentSummary = {
  id: string;
  name: string;
  slug: string;
  status: string;
};

export async function listOrgTournaments(
  orgId: string,
): Promise<OrgTournamentSummary[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select("id, name, slug, status")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });
  return data ?? [];
}

// A lighter view of a tournament for "copy settings from an existing
// tournament" on the create form — deliberately excludes dates and
// registration windows, which are expected to differ for a new edition
// (e.g. next year's Churches Cup), but carries over format/venue/fee/etc.
export type TournamentTemplate = {
  id: string;
  name: string;
  format: string;
  ageCategory: string;
  maxTeams: string;
  venueName: string;
  venueAddress: string;
  entryFee: string;
  country: string;
  currency: string;
  timeZone: string;
  isPublic: boolean;
};

export async function listOrgTournamentTemplates(
  orgId: string,
): Promise<TournamentTemplate[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select(
      "id, name, format, age_category, max_teams, venue, entry_fee_cents, is_public, settings",
    )
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  return (data ?? []).map((t) => {
    const venue = (t.venue as { name?: string; address?: string } | null) ?? {};
    return {
      id: t.id,
      name: t.name,
      format: t.format ?? "",
      ageCategory: t.age_category ?? "",
      maxTeams: t.max_teams != null ? String(t.max_teams) : "",
      venueName: venue.name ?? "",
      venueAddress: venue.address ?? "",
      entryFee: t.entry_fee_cents ? (t.entry_fee_cents / 100).toFixed(2) : "",
      isPublic: t.is_public,
      country: readRegion(t.settings).country,
      currency: readRegion(t.settings).currency,
      timeZone: readSchedule(t.settings).timeZone,
    };
  });
}

export async function getOrgIdBySlug(orgSlug: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("organisations")
    .select("id")
    .eq("slug", orgSlug)
    .maybeSingle();
  return data?.id ?? null;
}

export type Competition = {
  id: string;
  name: string;
  format: string;
  advanceFromPositionStart: number | null;
  advanceFromPositionEnd: number | null;
  feederCompetitionId: string | null;
  // Per-competition override of the tournament's own
  // suppress_public_results — null means "inherit the tournament's
  // flag". Lets one tournament run a junior/age-restricted competition
  // alongside fully public open-age ones (see AGENTS.md's
  // "Safeguarding" note — this is what closes that known gap).
  ageCategory: string | null;
  suppressPublicResults: boolean | null;
  // Shows scorer names as first-name-only wherever they're displayed
  // read-only (lib/fixtures.ts / components/match-card.tsx) — see
  // 20261129290000_junior_safeguarding.sql. An explicit admin-set flag,
  // not derived from ageCategory's free text.
  isJunior: boolean;
  // How the stage's fixtures are spread over its playing sessions — see
  // 20261130100000_session_allocation.sql / lib/session-scheduler.ts.
  sessionAllocation: AllocationMode;
};
export type Pitch = { id: string; name: string; colour: string | null };

export async function listPitches(tournamentId: string): Promise<Pitch[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pitches")
    .select("id, name, colour")
    .eq("tournament_id", tournamentId)
    .order("name", { ascending: true });
  return data ?? [];
}

export type TournamentAdminView = TournamentDetail & {
  competitions: Competition[];
  pitches: Pitch[];
};

export async function getTournamentAdminView(
  orgSlug: string,
  tournamentSlug: string,
): Promise<TournamentAdminView | null> {
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) return null;

  const supabase = await createClient();
  const [competitions, pitches] = await Promise.all([
    supabase
      .from("competitions")
      .select(
        "id, name, format, advance_from_position_start, advance_from_position_end, feeder_competition_id, age_category, suppress_public_results, is_junior, session_allocation",
      )
      .eq("tournament_id", tournament.id),
    supabase
      .from("pitches")
      .select("id, name, colour")
      .eq("tournament_id", tournament.id),
  ]);

  return {
    ...tournament,
    competitions: (competitions.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      format: c.format,
      advanceFromPositionStart: c.advance_from_position_start,
      advanceFromPositionEnd: c.advance_from_position_end,
      feederCompetitionId: c.feeder_competition_id,
      ageCategory: c.age_category,
      suppressPublicResults: c.suppress_public_results,
      isJunior: c.is_junior,
      sessionAllocation: (ALLOCATION_MODES as string[]).includes(c.session_allocation) ? (c.session_allocation as AllocationMode) : "flexible",
    })),
    pitches: pitches.data ?? [],
  };
}

// Public tournament discovery (brief §12) — every org's public tournaments,
// most recently created first.
export type DiscoverableTournament = {
  branding: TournamentBranding;
  schedule: TournamentSchedule;
  region: TournamentRegion;
  endsAt: string | null;
  venueName: string;
  entryFeeCents: number;
  matchFeeCents: number | null;
  tournamentType: TournamentType;
  id: string;
  name: string;
  slug: string;
  status: string;
  startsAt: string | null;
  orgName: string;
  orgSlug: string;
};

export async function listPublicTournaments(): Promise<
  DiscoverableTournament[]
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .select(
      "id, name, slug, status, starts_at, ends_at, venue, entry_fee_cents, match_fee_cents, tournament_type, settings, organisations!inner(slug, name)",
    )
    .eq("is_public", true)
    .in("status", ["registration_open", "in_progress", "completed"])
    .order("starts_at", { ascending: true, nullsFirst: false });

  if (error) throw error;
  if (!data) return [];

  return data.map((row) => {
    const org = Array.isArray(row.organisations)
      ? row.organisations[0]
      : row.organisations;
    return {
      branding: readBranding(row.settings),
      schedule: readSchedule(row.settings),
      region: readRegion(row.settings),
      endsAt: row.ends_at,
      venueName:
        (row.venue as { name?: string } | null)?.name ??
        "Venue to be announced",
      entryFeeCents: row.entry_fee_cents,
      matchFeeCents: row.match_fee_cents,
      tournamentType: parseTournamentType(row.tournament_type) ?? "single_day",
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      startsAt: row.starts_at,
      orgName: org?.name ?? "",
      orgSlug: org?.slug ?? "",
    };
  });
}

export type ConfirmedEntrant = {id:string;name:string};
export async function getConfirmedEntrants(tournamentId:string):Promise<ConfirmedEntrant[]> {
 const db=await createClient();
 const {data,error}=await db.from("registrations").select("id,teams(name)").eq("tournament_id",tournamentId).eq("status","confirmed").order("created_at");
 if(error)throw new Error("Could not load confirmed teams.");
 return (data??[]).map(row=>({id:row.id,name:(Array.isArray(row.teams)?row.teams[0]:row.teams)?.name??"Team"}));
}

// Only used for the provisional public notice. Existing fixture rows are the
// source of truth for competitions generated through either league or knockout tools.
export async function hasTournamentFixtures(tournamentId: string): Promise<boolean> {
  const db = await createClient();
  const { data, error } = await db.from("fixtures").select("id")
    .eq("tournament_id", tournamentId).limit(1).maybeSingle();
  if (error) throw new Error("Could not check tournament fixtures.");
  return data !== null;
}
