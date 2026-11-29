import "server-only";
import { createClient } from "./supabase/server";
import { getFixtures, type FixtureWithTeams } from "./fixtures";

export type TeamProfile = {
  teamId: string;
  name: string;
  bio: string | null;
  crestUrl: string | null;
  foundedYear: number | null;
  homeVenue: string | null;
  followerCount: number;
  isFollowing: boolean;
  canEdit: boolean;
};

// Public — team_profiles' own RLS mirrors `teams` ("publicly readable",
// writable only by a manager) — see 20261129230000_team_profiles.sql.
// A team with no profile row yet (nobody's filled one in) still
// resolves, just with every profile field null.
export async function getTeamProfile(teamId: string): Promise<TeamProfile | null> {
  const supabase = await createClient();
  const [{ data: team }, { data: profile }, { data: followerCountRaw }, { data: userData }] = await Promise.all([
    supabase.from("teams").select("id, name, created_by").eq("id", teamId).maybeSingle(),
    supabase.from("team_profiles").select("bio, crest_url, founded_year, home_venue").eq("team_id", teamId).maybeSingle(),
    supabase.rpc("get_follower_count", { p_team_id: teamId }),
    supabase.auth.getUser(),
  ]);
  if (!team) return null;
  const user = userData.user;

  let isFollowing = false;
  let canEdit = false;
  if (user) {
    const { data: managed } = await supabase
      .from("team_managers")
      .select("team_id")
      .eq("team_id", teamId)
      .eq("user_id", user.id)
      .maybeSingle();
    canEdit = managed != null || team.created_by === user.id;

    const { data: follow } = await supabase
      .from("team_follows")
      .select("team_id")
      .eq("team_id", teamId)
      .eq("user_id", user.id)
      .maybeSingle();
    isFollowing = follow != null;
  }

  return {
    teamId: team.id,
    name: team.name,
    bio: profile?.bio ?? null,
    crestUrl: profile?.crest_url ?? null,
    foundedYear: profile?.founded_year ?? null,
    homeVenue: profile?.home_venue ?? null,
    followerCount: Number(followerCountRaw ?? 0),
    isFollowing,
    canEdit,
  };
}

// 1 | 2 | null — mirrors MatchCard's own winner logic (match-card.tsx)
// exactly, kept separate rather than shared since that one is a client
// component and this needs to run server-side over many fixtures at
// once.
function fixtureWinnerSide(f: FixtureWithTeams): 1 | 2 | null {
  const s = f.score;
  if (!s || s.status !== "confirmed" || s.score1 == null || s.score2 == null) return null;
  if (s.score1 !== s.score2) return s.score1 > s.score2 ? 1 : 2;
  if (s.penScore1 != null && s.penScore2 != null && s.penScore1 !== s.penScore2) {
    return s.penScore1 > s.penScore2 ? 1 : 2;
  }
  return null;
}

export type TeamHistoryEntry = {
  tournamentId: string;
  tournamentName: string;
  orgName: string;
  tournamentStatus: string;
  deepestRound: string | null;
  isChampion: boolean;
};

// Tournament history/achievements, entirely DERIVED from existing
// registrations/fixtures data — no new table needed for this. Only
// confirmed registrations count as "actually played". Only the
// knockout stage is examined for round-reached/championship status
// (a league's own end-of-season table isn't summarised here yet — see
// AGENTS.md).
export async function getTeamHistory(teamId: string): Promise<TeamHistoryEntry[]> {
  const supabase = await createClient();
  const { data: registrations } = await supabase
    .from("registrations")
    .select("id, tournament_id, tournaments(name, status, organisations(name))")
    .eq("team_id", teamId)
    .eq("status", "confirmed");
  if (!registrations || registrations.length === 0) return [];

  const entries: TeamHistoryEntry[] = [];
  for (const r of registrations) {
    const tournament = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
    if (!tournament) continue;
    const org = Array.isArray(tournament.organisations) ? tournament.organisations[0] : tournament.organisations;

    const fixtures = await getFixtures(r.tournament_id);
    const myKnockoutFixtures = fixtures.filter(
      (f) => f.isKnockout && (f.team1RegistrationId === r.id || f.team2RegistrationId === r.id),
    );

    let deepestRound: string | null = null;
    let isChampion = false;
    if (myKnockoutFixtures.length > 0) {
      const deepest = myKnockoutFixtures.reduce((a, b) => ((b.bracketMatchId ?? 0) > (a.bracketMatchId ?? 0) ? b : a));
      deepestRound = deepest.round;
      if (deepest.round === "Final") {
        const winnerSide = fixtureWinnerSide(deepest);
        const mySide = deepest.team1RegistrationId === r.id ? 1 : 2;
        isChampion = winnerSide === mySide;
      }
    }

    entries.push({
      tournamentId: r.tournament_id,
      tournamentName: tournament.name,
      orgName: org?.name ?? "",
      tournamentStatus: tournament.status,
      deepestRound,
      isChampion,
    });
  }
  return entries;
}
