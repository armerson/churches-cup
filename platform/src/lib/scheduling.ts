import "server-only";
import { formatUKDateTime, parseUKDateTime } from "./tournament-schedule";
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

// A pitch turnaround and a team's recovery time are independent constraints.
// Existing matches reserve both their pitch and their participants, including
// when a later scheduling pass adds a new competition such as Shield.
export type SchedulableFixture = {
  id: string;
  round?: string | null;
  groupLabel?: string | null;
  competitionId?: string | null;
  bracketMatchId?: number | null;
  team1RegistrationId?: string | null;
  team2RegistrationId?: string | null;
};
export type ScheduleReservation = SchedulableFixture & {
  pitchId: string | null;
  scheduledAt: string | null;
  durationMinutes: number | null;
};
export type SchedulingOptions = {
  restMinutes?: number;
  timeZone?: string;
  existingFixtures?: ScheduleReservation[];
  notBefore?: Date;
};
function teams(f: SchedulableFixture): string[] {
  return [f.team1RegistrationId, f.team2RegistrationId].filter((id): id is string => !!id);
}
function validateTiming(start: Date, length: number, gap: number, rest: number) {
  if (!Number.isFinite(start.getTime()) || !Number.isInteger(length) || length < 1 || length > 1440 ||
      !Number.isInteger(gap) || gap < 0 || gap > 1440 || !Number.isInteger(rest) || rest < 0 || rest > 1440)
    throw new Error("Use valid dates and whole minutes (maximum 1440). Match lengths must be positive.");
}

// Find the first free slot on any allowed pitch. Keep the stage's slot grid,
// reorder ready matches to fill rest breaks, and leave an idle slot when no
// team can safely play. Never shorten a rest period to squeeze in a fixture.
function packFixtures(
  fixtures: SchedulableFixture[],
  pitchesFor: (f: SchedulableFixture) => string[],
  startAt: Date, matchMinutes: number, gapMinutes: number,
  options: SchedulingOptions,
  earliestFor: (f: SchedulableFixture, placed: ScheduleReservation[]) => number = () => 0,
): ScheduledFixture[] {
  const rest = options.restMinutes ?? 20;
  validateTiming(startAt, matchMinutes, gapMinutes, rest);
  const anchor = startAt.getTime(), slot = (matchMinutes + gapMinutes) * 60_000;
  const selected = new Set(fixtures.map((f) => f.id));
  const placed = (options.existingFixtures ?? []).filter((f) => !selected.has(f.id) && f.scheduledAt);
  if (placed.some((f) => f.durationMinutes == null))
    throw new Error("Set match lengths on existing scheduled fixtures before scheduling around them.");
  const pending = [...fixtures];
  const result: ScheduledFixture[] = [];
  while (pending.length) {
    let best: { index: number; pitch: string; at: number } | undefined;
    for (let i = 0; i < pending.length; i++) {
      const f = pending[i], participants = teams(f);
      const earliest = Math.max(anchor, options.notBefore?.getTime() ?? 0, earliestFor(f, placed));
      if (!Number.isFinite(earliest)) continue; // an unscheduled feeder still blocks this round
      for (const pitch of [...new Set(pitchesFor(f))]) {
        let at = anchor + Math.max(0, Math.ceil((earliest - anchor) / slot)) * slot;
        for (;;) {
          let moveTo = at;
          for (const other of placed) {
            const begin = Date.parse(other.scheduledAt!), end = begin + other.durationMinutes! * 60_000;
            const separation = other.pitchId === pitch ? gapMinutes * 60_000 : 0;
            if (other.pitchId === pitch && at < end + separation && at + matchMinutes * 60_000 + separation > begin)
              moveTo = Math.max(moveTo, end + separation);
            if (participants.some((id) => teams(other).includes(id)) &&
                at < end + rest * 60_000 && at + (matchMinutes + rest) * 60_000 > begin)
              moveTo = Math.max(moveTo, end + rest * 60_000);
          }
          if (moveTo === at) break;
          at = anchor + Math.ceil((moveTo - anchor) / slot) * slot;
        }
        if (!best || at < best.at) best = { index: i, pitch, at };
      }
    }
    if (!best) throw new Error("Schedule the feeder matches before scheduling later knockout rounds.");
    const [f] = pending.splice(best.index, 1);
    const row = { id: f.id, pitchId: best.pitch, scheduledAt: new Date(best.at).toISOString(), durationMinutes: matchMinutes };
    result.push(row);
    placed.push({ ...f, ...row });
  }
  return result;
}

export function scheduleGroupFixtures(
  fixtures: SchedulableFixture[], groupPitchIds: Record<string, string>,
  startAt: Date, matchMinutes: number, gapMinutes: number, options: SchedulingOptions = {},
): ScheduledFixture[] {
  const selected = fixtures.filter((f) => f.groupLabel && groupPitchIds[f.groupLabel]).sort((a, b) =>
    trailingRoundNumber(a.round ?? null) - trailingRoundNumber(b.round ?? null) ||
    (a.groupLabel ?? "").localeCompare(b.groupLabel ?? "") || a.id.localeCompare(b.id));
  return packFixtures(selected, (f) => [groupPitchIds[f.groupLabel!]], startAt, matchMinutes, gapMinutes, options);
}

// Leagues keep one round per calendar matchday. The packing algorithm still
// checks reservations from other rounds and existing competitions.
export function scheduleLeagueFixtures(
  fixtures: SchedulableFixture[], pitchIds: string[], firstMatchdayAt: Date,
  matchdayIntervalDays: number, matchMinutes: number, gapMinutes: number, options: SchedulingOptions = {},
): ScheduledFixture[] {
  if (!pitchIds.length) return [];
  if (!Number.isInteger(matchdayIntervalDays) || matchdayIntervalDays < 1)
    throw new Error("Days between matchdays must be a positive whole number.");
  const rounds = [...new Set(fixtures.map((f) => trailingRoundNumber(f.round ?? null)))].sort((a, b) => a - b);
  const selected = new Set(fixtures.map((f) => f.id));
  const reservations = (options.existingFixtures ?? []).filter((f) => !selected.has(f.id));
  const result: ScheduledFixture[] = [];
  rounds.forEach((round, i) => {
    const matches = fixtures.filter((f) => trailingRoundNumber(f.round ?? null) === round);
    const local = formatUKDateTime(firstMatchdayAt.toISOString(), options.timeZone);
    const day = new Date(`${local.slice(0, 10)}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + i * matchdayIntervalDays);
    const start = parseUKDateTime(`${day.toISOString().slice(0, 10)}T${local.slice(11)}`, options.timeZone);
    if (!start) throw new Error("A league matchday falls in a clock-change hour. Choose another kickoff time.");
    const rows = packFixtures(matches, () => pitchIds, start, matchMinutes, gapMinutes, { ...options, existingFixtures: reservations });
    result.push(...rows);
    rows.forEach((row) => reservations.push({ ...matches.find((f) => f.id === row.id)!, ...row }));
  });
  return result;
}

export function scheduleKnockoutFixtures(
  fixtures: SchedulableFixture[], competitionOrder: string[], pitchIds: string[],
  startAt: Date, matchMinutes: number, gapMinutes: number, options: SchedulingOptions = {},
): ScheduledFixture[] {
  if (!pitchIds.length) return [];
  const order = new Map(competitionOrder.map((id, i) => [id, i]));
  const sorted = [...fixtures].sort((a, b) =>
    (order.get(a.competitionId ?? "") ?? Infinity) - (order.get(b.competitionId ?? "") ?? Infinity) ||
    (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0) || a.id.localeCompare(b.id));
  // Bracket match ids are sequential within a round; round labels are not
  // numeric (Quarter-final, Semi-final, Final), so preserve their first-seen
  // order. A whole round must finish + rest before the next starts, even
  // while participants are TBD. This also works for byes and third-place games.
  const rounds = new Map<string, string[]>();
  for (const f of sorted) {
    const key = f.competitionId ?? "", label = f.round ?? "";
    if (!rounds.has(key)) rounds.set(key, []);
    if (!rounds.get(key)!.includes(label)) rounds.get(key)!.push(label);
  }
  return packFixtures(sorted, () => pitchIds, startAt, matchMinutes, gapMinutes, options, (f, placed) => {
    const labels = rounds.get(f.competitionId ?? "")!;
    const index = labels.indexOf(f.round ?? "");
    if (index === 0) return 0;
    const predecessors = sorted.filter((p) => p.competitionId === f.competitionId && labels.indexOf(p.round ?? "") < index);
    const scheduled = predecessors.map((p) => placed.find((r) => r.id === p.id));
    if (scheduled.some((p) => !p)) return Infinity;
    return Math.max(0, ...scheduled.map((p) => Date.parse(p!.scheduledAt!) + (p!.durationMinutes! + (options.restMinutes ?? 20)) * 60_000));
  });
}

// Manual edits use the same recovery and pitch-turnaround rules as bulk
// scheduling. Returning a conflict lets the organiser choose another time.
export function scheduleConflict(
  proposed: ScheduleReservation, existing: ScheduleReservation[], gapMinutes: number, restMinutes: number,
): string | null {
  if (!proposed.scheduledAt) return null;
  if (!proposed.durationMinutes) return "Enter a match length when setting a kickoff time.";
  const begin = Date.parse(proposed.scheduledAt), finish = begin + proposed.durationMinutes * 60_000;
  for (const other of existing) {
    if (other.id === proposed.id || !other.scheduledAt) continue;
    const sharedPitch = !!proposed.pitchId && other.pitchId === proposed.pitchId;
    const sharedTeam = teams(proposed).some((id) => teams(other).includes(id));
    if (!sharedPitch && !sharedTeam) continue;
    if (!other.durationMinutes) return "Set the match length on the other scheduled fixture before checking availability.";
    const at = Date.parse(other.scheduledAt), end = at + other.durationMinutes * 60_000;
    if (sharedPitch && begin < end + gapMinutes * 60_000 && finish + gapMinutes * 60_000 > at)
      return "This pitch is already booked or needs more turnaround time. Choose another pitch or kickoff.";
    if (sharedTeam && begin < end + restMinutes * 60_000 && finish + restMinutes * 60_000 > at)
      return `A team needs at least ${restMinutes} minutes of rest after its previous match. Choose another kickoff.`;
  }
  return null;
}
