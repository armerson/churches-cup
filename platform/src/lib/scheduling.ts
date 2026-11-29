import "server-only";
import { BracketsManager } from "brackets-manager";
import { InMemoryDatabase } from "brackets-memory-db";
import type { Match } from "brackets-model";

export type GeneratedFixture = {
  groupLabel: string;
  round: string;
  team1RegistrationId: string;
  team2RegistrationId: string;
};

// Splits registrations into `groupCount` groups by simple round-robin
// distribution (index i -> group i % groupCount). Doesn't attempt the
// brief's "avoid same-club teams in one group" refinement — a known,
// explicitly deferred simplification, not an oversight.
export function splitIntoGroups<T>(items: T[], groupCount: number): T[][] {
  const groups: T[][] = Array.from({ length: groupCount }, () => []);
  items.forEach((item, i) => groups[i % groupCount].push(item));
  return groups;
}

// Generates a complete round-robin schedule for one group of teams, one
// leg (every pair plays once) or two (a "league" running both a home
// and an away fixture — see `legs` below). brackets-manager only works
// with integer participant ids; it assigns them 0..N-1 strictly in the
// order the seeding array is given (verified against the real library,
// not assumed — see the commit message), so registrationIds[i] is
// always participant id i. Every match in a round-robin stage is
// immediately known at creation (no dependency on another match's
// result, unlike a knockout bracket), so this can write real, playable
// fixtures straight away.
export async function generateRoundRobinFixtures(
  groupLabel: string,
  registrationIds: string[],
  legs: 1 | 2 = 1,
): Promise<GeneratedFixture[]> {
  if (registrationIds.length < 2) return [];

  const storage = new InMemoryDatabase();
  const manager = new BracketsManager(storage);

  await manager.create.stage({
    tournamentId: 1,
    name: `Group ${groupLabel}`,
    type: "round_robin",
    seeding: registrationIds,
    settings: { groupCount: 1 },
  });

  const matches = (await storage.select("match")) as Match[] | null;
  if (!matches) return [];

  const leg1 = matches
    .filter((m) => m.opponent1?.id != null && m.opponent2?.id != null)
    .map((m) => ({
      groupLabel,
      round: `group-round-${Number(m.round_id) + 1}`,
      team1RegistrationId: registrationIds[m.opponent1!.id as number],
      team2RegistrationId: registrationIds[m.opponent2!.id as number],
    }));

  if (legs === 1 || leg1.length === 0) return leg1;

  // The second leg is the same pairings with sides reversed (an away
  // fixture for whoever was "home" in leg 1), numbered to continue
  // straight on from leg 1's rounds rather than restarting at 1 —
  // trailingRoundNumber() (used by both scheduleGroupFixtures and
  // scheduleLeagueFixtures below) sorts fixtures by this trailing
  // number, so leg 2 needs to sort strictly after every leg-1 round,
  // never interleaved with it.
  const totalRoundsLeg1 = Math.max(...leg1.map((f) => trailingRoundNumber(f.round)));
  const leg2 = leg1.map((f) => ({
    groupLabel,
    round: `group-round-${totalRoundsLeg1 + trailingRoundNumber(f.round)}`,
    team1RegistrationId: f.team2RegistrationId,
    team2RegistrationId: f.team1RegistrationId,
  }));

  return [...leg1, ...leg2];
}

export type ScheduledFixture = {
  id: string;
  pitchId: string;
  scheduledAt: string;
  // The match length (minutes) each scheduler below was actually given,
  // carried through to be persisted alongside pitch/kickoff (see
  // applySchedule in admin/actions.ts) — previously computed into the
  // kickoff-time arithmetic and then discarded, leaving no way to show
  // a finish time anywhere.
  durationMinutes: number;
};

export function trailingRoundNumber(round: string | null): number {
  if (!round) return 0;
  const m = round.match(/(\d+)$/);
  return m ? Number.parseInt(m[1], 10) : 0;
}

// Bulk-assigns a pitch + kickoff time to every group fixture, given which
// pitch each group plays on. Matches sharing a pitch (whether from one
// group or several assigned the same pitch) are laid out strictly back to
// back on that pitch, ordered by group label then round number within the
// group — a group's own matches never interleave with another group's on
// a shared pitch, they just queue up one after another.
export function scheduleGroupFixtures(
  fixtures: { id: string; groupLabel: string | null; round: string | null }[],
  groupPitchIds: Record<string, string>,
  startAt: Date,
  matchMinutes: number,
  gapMinutes: number,
): ScheduledFixture[] {
  const slotMs = (matchMinutes + gapMinutes) * 60_000;
  const byPitch = new Map<string, typeof fixtures>();
  for (const f of fixtures) {
    if (!f.groupLabel) continue;
    const pitchId = groupPitchIds[f.groupLabel];
    if (!pitchId) continue;
    if (!byPitch.has(pitchId)) byPitch.set(pitchId, []);
    byPitch.get(pitchId)!.push(f);
  }

  const result: ScheduledFixture[] = [];
  for (const [pitchId, pitchFixtures] of byPitch) {
    const sorted = [...pitchFixtures].sort((a, b) => {
      const groupCompare = (a.groupLabel ?? "").localeCompare(b.groupLabel ?? "");
      if (groupCompare !== 0) return groupCompare;
      return trailingRoundNumber(a.round) - trailingRoundNumber(b.round);
    });
    sorted.forEach((f, i) => {
      result.push({
        id: f.id,
        pitchId,
        scheduledAt: new Date(startAt.getTime() + i * slotMs).toISOString(),
        durationMinutes: matchMinutes,
      });
    });
  }
  return result;
}

// Spreads a league's round-robin fixtures one ROUND per calendar
// matchday, rather than packing every fixture into one day/pitch like
// scheduleGroupFixtures above does — built for a season running over
// many weeks, not a single tournament day. Each round's own fixtures
// are packed across the given pitch pool at fixed match/gap spacing,
// the same round-robin-across-pitches approach scheduleKnockoutFixtures
// uses; trailingRoundNumber() orders rounds, so (per
// generateRoundRobinFixtures) a two-leg league's leg 2 lands on later
// matchdays than every leg-1 round, not interleaved with them.
export function scheduleLeagueFixtures(
  fixtures: { id: string; round: string | null }[],
  pitchIds: string[],
  firstMatchdayAt: Date,
  matchdayIntervalDays: number,
  matchMinutes: number,
  gapMinutes: number,
): ScheduledFixture[] {
  if (pitchIds.length === 0) return [];
  const slotMs = (matchMinutes + gapMinutes) * 60_000;
  const dayMs = matchdayIntervalDays * 24 * 60 * 60_000;

  const byRound = new Map<number, typeof fixtures>();
  for (const f of fixtures) {
    const n = trailingRoundNumber(f.round);
    if (!byRound.has(n)) byRound.set(n, []);
    byRound.get(n)!.push(f);
  }
  const roundNumbers = [...byRound.keys()].sort((a, b) => a - b);

  const result: ScheduledFixture[] = [];
  roundNumbers.forEach((roundNumber, matchdayIndex) => {
    const matchdayStart = new Date(firstMatchdayAt.getTime() + matchdayIndex * dayMs);
    byRound.get(roundNumber)!.forEach((f, i) => {
      const pitchId = pitchIds[i % pitchIds.length];
      const slotIndex = Math.floor(i / pitchIds.length);
      result.push({
        id: f.id,
        pitchId,
        scheduledAt: new Date(matchdayStart.getTime() + slotIndex * slotMs).toISOString(),
        durationMinutes: matchMinutes,
      });
    });
  });
  return result;
}

// Bulk-assigns a pitch + kickoff time to every knockout fixture across
// however many knockout competitions exist, given an explicit competition
// play order and a pool of pitches to run them on in parallel. Matches are
// ordered by competition (per competitionOrder), then by bracket_match_id
// within a competition — brackets-manager assigns match ids sequentially
// per round (verified when the bracket generator itself was built), so
// ascending bracket_match_id is ascending round order without needing to
// decode the human-readable round label. The ordered sequence is then
// dealt round-robin across the pitch pool: with N pitches, the first N
// matches (one per pitch) all start at startAt, the next N start one slot
// later, and so on — correct because every match has the same fixed
// duration, so this is equivalent to always picking whichever pitch frees
// up soonest.
export function scheduleKnockoutFixtures(
  fixtures: { id: string; competitionId: string | null; bracketMatchId: number | null }[],
  competitionOrder: string[],
  pitchIds: string[],
  startAt: Date,
  matchMinutes: number,
  gapMinutes: number,
): ScheduledFixture[] {
  if (pitchIds.length === 0) return [];
  const slotMs = (matchMinutes + gapMinutes) * 60_000;
  const orderIndex = new Map(competitionOrder.map((id, i) => [id, i]));

  const sorted = [...fixtures].sort((a, b) => {
    const aOrder = orderIndex.get(a.competitionId ?? "") ?? Number.MAX_SAFE_INTEGER;
    const bOrder = orderIndex.get(b.competitionId ?? "") ?? Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0);
  });

  return sorted.map((f, i) => {
    const pitchId = pitchIds[i % pitchIds.length];
    const slotIndex = Math.floor(i / pitchIds.length);
    return {
      id: f.id,
      pitchId,
      scheduledAt: new Date(startAt.getTime() + slotIndex * slotMs).toISOString(),
      durationMinutes: matchMinutes,
    };
  });
}
