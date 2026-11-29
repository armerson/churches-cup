import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";

export type FixtureScore = {
  score1: number | null;
  score2: number | null;
  penScore1: number | null;
  penScore2: number | null;
  status: "pending" | "confirmed" | "disputed";
  submittedBy: string | null;
  disputeNote: string | null;
  // A flat list of player names, one entry per goal (a name appearing
  // twice scored twice) — same convention as the old app's comma-
  // separated scorer fields, just stored as a real jsonb array instead.
  scorers1: string[];
  scorers2: string[];
  scorerIds1?: string[];
  scorerIds2?: string[];
};

export type FixtureWithTeams = {
  id: string;
  competitionId: string | null;
  competitionName: string;
  // Public scorer names are redacted by get_fixture_scorers in Postgres.
  // Authorised editors receive full names without changing stored values.
  isJunior: boolean;
  bracketMatchId: number | null;
  round: string | null;
  groupLabel: string | null;
  team1Name: string;
  team2Name: string;
  // Null for a knockout fixture whose opponent isn't decided yet — the
  // feeder match(es) haven't been played/confirmed. Shown as "TBD".
  team1RegistrationId: string | null;
  team2RegistrationId: string | null;
  team1TeamId: string | null;
  team2TeamId: string | null;
  // Whether this fixture is tied to a knockout bracket match — only those
  // can need a penalty shootout to settle a level score; a round-robin
  // group fixture just records the draw (see FixtureControls).
  isKnockout: boolean;
  score: FixtureScore | null;
  pitchId: string | null;
  pitchName: string | null;
  pitchColour: string | null;
  // ISO string (timestamptz), or null if not yet scheduled.
  scheduledAt: string | null;
  // How long this fixture runs for, in minutes — set by whichever
  // scheduling tool last scheduled it (lib/scheduling.ts), null if never
  // scheduled with a known length. Lets scheduledAt + durationMinutes
  // give an actual finish time, not just a kickoff.
  durationMinutes: number | null;
};

// The API projections share this shape; private score fields and pitch
// enrichment are optional because they are omitted from narrower queries.
type Relation<T> = T | T[] | null;
type FixtureQueryRow = {
  id: string;
  competition_id: string | null;
  bracket_match_id: number | null;
  round: string | null;
  group_label: string | null;
  pitch_id: string | null;
  scheduled_at: string | null;
  duration_minutes?: number | null;
  competition: Relation<{ name: string; is_junior: boolean }>;
  pitch?: Relation<{ name: string; colour: string | null }>;
  team1: Relation<{
    id: string;
    team_id: string;
    team: Relation<{ name: string }>;
  }>;
  team2: Relation<{
    id: string;
    team_id: string;
    team: Relation<{ name: string }>;
  }>;
  scores: Relation<{
    score1: number | null;
    score2: number | null;
    pen_score1: number | null;
    pen_score2: number | null;
    status: FixtureScore["status"];
    submitted_by?: string | null;
    dispute_note?: string | null;
    scorers1?: string[];
    scorers2?: string[];
  }>;
};

// Not cached — reads the session cookie, must sit behind Suspense.
// `client` lets an internal, already-privileged caller (lib/bracket.ts's
// feeder-competition auto-generation, which runs via the service-role
// client as a trusted consequence of a confirmed score — see its own
// comment) pass its own client instead of opening a new per-request one
// that would try to read cookies outside of a request/Suspense context.
export async function getFixtures(
  tournamentId: string,
  client?: SupabaseClient,
): Promise<FixtureWithTeams[]> {
  const supabase = client ?? (await createClient());
  // Signed-out visitors only have SELECT on the public score columns.
  // Explicit internal callers already carry their own trusted client.
  const includePrivateFields =
    client != null || !!(await supabase.auth.getUser()).data.user;
  const publicFields =
    `id, competition_id, round, group_label, bracket_match_id, pitch_id, scheduled_at, duration_minutes,
       competition:competitions(name, is_junior), pitch:pitches(name, colour),
       team1:registrations!fixtures_team1_registration_id_fkey(id, team_id, team:teams(name)),
       team2:registrations!fixtures_team2_registration_id_fkey(id, team_id, team:teams(name)),
       scores(score1, score2, pen_score1, pen_score2, status)` as const;
  const privateFields =
    `id, competition_id, round, group_label, bracket_match_id, pitch_id, scheduled_at, duration_minutes,
       competition:competitions(name, is_junior), pitch:pitches(name, colour),
       team1:registrations!fixtures_team1_registration_id_fkey(id, team_id, team:teams(name)),
       team2:registrations!fixtures_team2_registration_id_fkey(id, team_id, team:teams(name)),
       scores(score1, score2, pen_score1, pen_score2, status, submitted_by, dispute_note)` as const;
  // Bracket computation needs scores and entrants, not display-only pitch labels.
  // Its backend role deliberately has no pitch-table grant. Keep this read
  // independent of the display enrichment, even when a pitch is assigned.
  const internalFields =
    `id, competition_id, round, group_label, bracket_match_id, pitch_id, scheduled_at,
       competition:competitions(name, is_junior),
       team1:registrations!fixtures_team1_registration_id_fkey(id, team_id, team:teams(name)),
       team2:registrations!fixtures_team2_registration_id_fkey(id, team_id, team:teams(name)),
       scores(score1, score2, pen_score1, pen_score2, status, submitted_by, dispute_note, scorers1, scorers2)` as const;
  const { data, error } = await supabase
    .from("fixtures")
    .select<string>(
      client
        ? internalFields
        : includePrivateFields
          ? privateFields
          : publicFields,
    )
    .eq("tournament_id", tournamentId)
    .order("group_label", { ascending: true })
    .order("round", { ascending: true })
    .overrideTypes<FixtureQueryRow[], { merge: false }>();

  if (error || !data) return [];

  const names = new Map<string, { scorers1: string[]; scorers2: string[]; scorer_ids1?: string[]; scorer_ids2?: string[] }>();
  if (!client && data.length) {
    for (let offset = 0; offset < data.length; offset += 512) {
      const { data: scorerRows, error: scorerError } = await supabase.rpc("get_fixture_scorers", {
        p_fixture_ids: data.slice(offset, offset + 512).map((row) => row.id),
      });
      if (scorerError) throw new Error("Could not load protected scorer details.");
      for (const row of scorerRows ?? []) names.set(row.fixture_id, row);
    }
  }
  return data.map((row) => {
    const team1 = Array.isArray(row.team1) ? row.team1[0] : row.team1;
    const team2 = Array.isArray(row.team2) ? row.team2[0] : row.team2;
    const team1Info = Array.isArray(team1?.team) ? team1.team[0] : team1?.team;
    const team2Info = Array.isArray(team2?.team) ? team2.team[0] : team2?.team;
    const scoreRow = Array.isArray(row.scores) ? row.scores[0] : row.scores;
    const competition = Array.isArray(row.competition)
      ? row.competition[0]
      : row.competition;
    const pitchRelation = "pitch" in row ? row.pitch : null;
    const pitch = Array.isArray(pitchRelation)
      ? pitchRelation[0]
      : pitchRelation;

    return {
      id: row.id,
      competitionId: row.competition_id,
      competitionName: competition?.name ?? "Knockout",
      isJunior: competition?.is_junior ?? false,
      bracketMatchId: row.bracket_match_id,
      round: row.round,
      groupLabel: row.group_label,
      pitchId: row.pitch_id,
      pitchName:
        pitch &&
        typeof pitch === "object" &&
        "name" in pitch &&
        typeof pitch.name === "string"
          ? pitch.name
          : null,
      pitchColour:
        pitch &&
        typeof pitch === "object" &&
        "colour" in pitch &&
        typeof pitch.colour === "string"
          ? pitch.colour
          : null,
      scheduledAt: row.scheduled_at,
      durationMinutes: row.duration_minutes ?? null,
      team1Name: team1Info?.name ?? "TBD",
      team2Name: team2Info?.name ?? "TBD",
      team1RegistrationId: team1?.id ?? null,
      team2RegistrationId: team2?.id ?? null,
      team1TeamId: team1?.team_id ?? null,
      team2TeamId: team2?.team_id ?? null,
      isKnockout: row.bracket_match_id != null,
      score: scoreRow
        ? {
            score1: scoreRow.score1,
            score2: scoreRow.score2,
            penScore1: scoreRow.pen_score1,
            penScore2: scoreRow.pen_score2,
            status: scoreRow.status,
            submittedBy:
              includePrivateFields &&
              "submitted_by" in scoreRow &&
              typeof scoreRow.submitted_by === "string"
                ? scoreRow.submitted_by
                : null,
            disputeNote:
              includePrivateFields &&
              "dispute_note" in scoreRow &&
              typeof scoreRow.dispute_note === "string"
                ? scoreRow.dispute_note
                : null,
            scorerIds1: names.get(row.id)?.scorer_ids1,
            scorerIds2: names.get(row.id)?.scorer_ids2,
            scorers1: client && Array.isArray(scoreRow.scorers1) ? scoreRow.scorers1 : names.get(row.id)?.scorers1 ?? [],
            scorers2: client && Array.isArray(scoreRow.scorers2) ? scoreRow.scorers2 : names.get(row.id)?.scorers2 ?? [],
          }
        : null,
    };
  });
}

export type StandingsRow = {
  teamName: string;
  // Null only if a team never appears as team1 in any fixture passed in
  // (shouldn't happen for a real round-robin group, but calculateStandings
  // doesn't assume it) — group-position-based seeding should treat a null
  // registrationId as "skip this position", not crash.
  registrationId: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
};

// Aggregate goal difference from teamA's perspective across every
// confirmed meeting between exactly these two teams within the given
// fixture list (normally just one, for a single round-robin leg — summed
// in case a format ever has more). Positive means teamA is ahead on
// head-to-head.
function headToHeadGoalDifference(
  fixtures: FixtureWithTeams[],
  teamA: string,
  teamB: string,
): number {
  let gd = 0;
  for (const f of fixtures) {
    if (!f.score || f.score.status !== "confirmed") continue;
    const { score1, score2 } = f.score;
    if (score1 == null || score2 == null) continue;
    if (f.team1Name === teamA && f.team2Name === teamB) gd += score1 - score2;
    else if (f.team1Name === teamB && f.team2Name === teamA)
      gd += score2 - score1;
  }
  return gd;
}

// Standings are computed on read from confirmed scores, not stored —
// same approach as churches-cup's calcStandings, now driven by real
// relational data instead of a hand-maintained JS object.
export function calculateStandings(
  fixtures: FixtureWithTeams[],
  groupLabel?: string | null,
): StandingsRow[] {
  const table = new Map<string, StandingsRow>();

  const relevant = groupLabel
    ? fixtures.filter((f) => f.groupLabel === groupLabel)
    : fixtures;

  function ensure(name: string, registrationId: string | null): StandingsRow {
    let row = table.get(name);
    if (!row) {
      row = {
        teamName: name,
        registrationId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
      };
      table.set(name, row);
    } else if (!row.registrationId && registrationId) {
      row.registrationId = registrationId;
    }
    return row;
  }

  for (const f of relevant) {
    if (!f.score || f.score.status !== "confirmed") continue;
    const { score1, score2 } = f.score;
    if (score1 == null || score2 == null) continue;

    const t1 = ensure(f.team1Name, f.team1RegistrationId);
    const t2 = ensure(f.team2Name, f.team2RegistrationId);

    t1.played += 1;
    t2.played += 1;
    t1.goalsFor += score1;
    t1.goalsAgainst += score2;
    t2.goalsFor += score2;
    t2.goalsAgainst += score1;

    if (score1 > score2) {
      t1.won += 1;
      t1.points += 3;
      t2.lost += 1;
    } else if (score2 > score1) {
      t2.won += 1;
      t2.points += 3;
      t1.lost += 1;
    } else {
      t1.drawn += 1;
      t2.drawn += 1;
      t1.points += 1;
      t2.points += 1;
    }
  }

  for (const row of table.values()) {
    row.goalDifference = row.goalsFor - row.goalsAgainst;
  }

  // Tie-break order: points, then goal difference, then goals for, then
  // head-to-head goal difference between the two tied teams. If still
  // level after all of that, there's no further automatic decider here —
  // a real penalty shootout to separate group-stage teams isn't something
  // this system can run on its own (there's no fixture to attach it to);
  // that's a manual judgment call for whoever's running the tournament on
  // the day, same as it would be in the old app.
  return [...table.values()].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference)
      return b.goalDifference - a.goalDifference;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    const h2h = headToHeadGoalDifference(relevant, a.teamName, b.teamName);
    if (h2h !== 0) return -h2h;
    return 0;
  });
}
