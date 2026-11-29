// One scheduling engine for every tournament type. Playing sessions are
// expanded into dated windows (a weekly Tuesday session becomes every
// Tuesday of the season; a multi-day session is its own date; a 1-day
// tournament is a single window), then fixtures are placed into those
// windows' slots earliest-first, honouring pitch turnaround, team
// recovery, a per-team limit per window, round order and the stage's
// allocation mode. Pure: no database access, so tests can drive it.
import { parseUKDateTime } from "./tournament-schedule";
import { trailingRoundNumber, type ScheduledFixture, type ScheduleReservation, type SchedulableFixture } from "./scheduling";

export type AllocationMode = "flexible" | "fixed" | "rotating" | "manual";
export const ALLOCATION_MODES: AllocationMode[] = ["flexible", "fixed", "rotating", "manual"];

export type SessionDefinition = {
  id: string;
  sessionDate: string | null;
  weekday: number | null; // ISO, 1 = Monday
  startTime: string; // HH:MM, local to the tournament's time zone
  endTime: string;
  pitchIds: string[]; // pitches available in this session
};

export type SessionWindow = {
  sessionId: string;
  date: string; // YYYY-MM-DD local date
  start: number; // epoch ms
  end: number;
  pitchIds: string[];
};

function isoWeekday(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function nextDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Weekly sessions repeat on their weekday between seasonStart and
// seasonEnd inclusive; dated sessions are used as-is. A window whose
// start or end falls in a clock-change gap is skipped rather than
// guessed. Windows come back in chronological order.
export function expandSessions(
  sessions: SessionDefinition[],
  seasonStart: string | null,
  seasonEnd: string | null,
  timeZone: string,
  excludedDates: string[] = [],
): SessionWindow[] {
  const excluded = new Set(excludedDates);
  const windows: SessionWindow[] = [];
  const add = (s: SessionDefinition, date: string) => {
    if (excluded.has(date)) return;
    const start = parseUKDateTime(`${date}T${s.startTime}`, timeZone);
    const end = parseUKDateTime(`${date}T${s.endTime}`, timeZone);
    if (!start || !end || end <= start) return;
    windows.push({ sessionId: s.id, date, start: start.getTime(), end: end.getTime(), pitchIds: s.pitchIds });
  };
  for (const s of sessions) {
    if (s.sessionDate) add(s, s.sessionDate);
    else if (s.weekday != null && seasonStart && seasonEnd && seasonStart <= seasonEnd) {
      // A season is at most a few hundred days; cap the walk defensively.
      for (let d = seasonStart, n = 0; d <= seasonEnd && n < 800; d = nextDate(d), n++) {
        if (isoWeekday(d) === s.weekday) add(s, d);
      }
    }
  }
  return windows.sort((a, b) => a.start - b.start || a.sessionId.localeCompare(b.sessionId));
}

export type SessionScheduleOptions = {
  matchMinutes: number;
  gapMinutes: number; // pitch turnaround between matches
  restMinutes: number; // a team's minimum recovery between its matches
  maxMatchesPerTeamPerWindow: number | null; // null = no limit
  mode: AllocationMode;
  allowedSessionIds: string[]; // empty = any session
  groupSessions: Record<string, string>; // fixed mode: group label -> session
  existingFixtures: ScheduleReservation[]; // already-scheduled matches to work around
  notBefore: number | null; // epoch ms
};

export type FixtureToPlace = SchedulableFixture & { isKnockout: boolean };

export type SessionScheduleResult = {
  scheduled: ScheduledFixture[];
  unscheduled: { id: string; reason: string }[];
};

function teamsOf(f: SchedulableFixture): string[] {
  return [f.team1RegistrationId, f.team2RegistrationId].filter((id): id is string => !!id);
}

export function scheduleAcrossSessions(
  fixtures: FixtureToPlace[],
  windows: SessionWindow[],
  options: SessionScheduleOptions,
): SessionScheduleResult {
  const { matchMinutes, gapMinutes, restMinutes } = options;
  for (const [label, n] of [["Match length", matchMinutes], ["Pitch turnaround", gapMinutes], ["Team recovery", restMinutes]] as const) {
    if (!Number.isInteger(n) || n < (label === "Match length" ? 1 : 0) || n > 1440)
      throw new Error(`${label} must be a whole number of minutes between ${label === "Match length" ? 1 : 0} and 1440.`);
  }
  const max = options.maxMatchesPerTeamPerWindow;
  if (max != null && (!Number.isInteger(max) || max < 1)) throw new Error("Matches per team per session must be at least 1.");
  if (options.mode === "manual") return { scheduled: [], unscheduled: [] };

  const allowed = new Set(options.allowedSessionIds);
  const usable = windows.filter((w) => w.pitchIds.length > 0 && (allowed.size === 0 || allowed.has(w.sessionId)));
  // Rotation runs over the stage's own sessions in a stable order.
  const rotation = [...new Set(usable.map((w) => w.sessionId))].sort();
  const groupOrder = [...new Set(fixtures.map((f) => f.groupLabel ?? "").filter(Boolean))].sort();

  // Round keys: a group's round-robin rounds by number; a knockout's
  // rounds by first appearance in bracket order (labels like
  // "Quarter-final" aren't numeric).
  const selectedIds = new Set(fixtures.map((f) => f.id));
  const preserved = options.existingFixtures.filter((f) => !selectedIds.has(f.id));
  const preservedById = new Map(preserved.map((f) => [f.id,f]));
  const context: FixtureToPlace[] = [...fixtures, ...preserved.map((f) => ({...f,isKnockout:f.bracketMatchId != null}))];
  const knockoutRoundOrder = new Map<string, string[]>();
  for (const f of context.filter((f) => f.isKnockout).sort((a, b) => (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0))) {
    const key = f.competitionId ?? "";
    if (!knockoutRoundOrder.has(key)) knockoutRoundOrder.set(key, []);
    const labels = knockoutRoundOrder.get(key)!;
    if (!labels.includes(f.round ?? "")) labels.push(f.round ?? "");
  }
  const roundIndex = (f: FixtureToPlace) =>
    f.isKnockout ? knockoutRoundOrder.get(f.competitionId ?? "")!.indexOf(f.round ?? "") : trailingRoundNumber(f.round ?? null);
  const stageKey = (f: FixtureToPlace) => (f.isKnockout ? `ko:${f.competitionId}` : `grp:${f.competitionId}:${f.groupLabel}`);

  const ordered = [...fixtures].sort((a, b) =>
    roundIndex(a) - roundIndex(b) || stageKey(a).localeCompare(stageKey(b)) ||
    (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0) || a.id.localeCompare(b.id));

  const selected = new Set(fixtures.map((f) => f.id));
  const placed: ScheduleReservation[] = options.existingFixtures.filter((f) => !selected.has(f.id) && f.scheduledAt);
  if (placed.some((f) => f.durationMinutes == null))
    throw new Error("Set match lengths on existing scheduled fixtures before scheduling around them.");
  const placedById = new Map<string, ScheduleReservation>();
  const scheduled: ScheduledFixture[] = [];
  const unscheduled: { id: string; reason: string }[] = [];
  const failed = new Set<string>();
  const matchMs = matchMinutes * 60_000, gapMs = gapMinutes * 60_000, restMs = restMinutes * 60_000;
  const slotMs = matchMs + gapMs;

  const windowAllowed = (f: FixtureToPlace, w: SessionWindow) => {
    if (f.isKnockout || !f.groupLabel) return true;
    if (options.mode === "fixed" && options.groupSessions[f.groupLabel]) return options.groupSessions[f.groupLabel] === w.sessionId;
    if (options.mode === "rotating" && rotation.length > 1) {
      const g = groupOrder.indexOf(f.groupLabel);
      return rotation[(g + Math.max(0, roundIndex(f) - 1)) % rotation.length] === w.sessionId;
    }
    return true;
  };

  for (const f of ordered) {
    const key = stageKey(f), r = roundIndex(f);
    // Earlier rounds of the same group/bracket come first. A knockout
    // round also needs every earlier round finished (plus recovery),
    // since its teams depend on those results.
    const earlier = context.filter((o) => stageKey(o) === key && roundIndex(o) < r);
    if (earlier.some((o) => failed.has(o.id) || (!selectedIds.has(o.id) && !preservedById.get(o.id)?.scheduledAt))) {
      failed.add(f.id);
      unscheduled.push({ id: f.id, reason: "An earlier round couldn't be scheduled." });
      continue;
    }
    let earliest = options.notBefore ?? -Infinity;
    for (const o of earlier) {
      const p = placedById.get(o.id) ?? preservedById.get(o.id)!;
      const begin = Date.parse(p.scheduledAt!);
      earliest = Math.max(earliest, f.isKnockout ? begin + p.durationMinutes! * 60_000 + restMs : begin);
    }

    // A fixed later knockout round also bounds a round being filled in
    // before it. Never move a recorded game or create an inverted draw.
    const nextFixedKickoff = f.isKnockout ? Math.min(Infinity, ...preserved.filter((o) => o.scheduledAt && o.competitionId === f.competitionId && o.bracketMatchId != null && roundIndex({...o,isKnockout:true}) > r).map((o) => Date.parse(o.scheduledAt!))) : Infinity;
    const participants = teamsOf(f);
    let best: { at: number; pitch: string } | null = null;
    for (const w of usable) {
      if (best) break; // windows are chronological; the first fit is earliest
      if (w.end < earliest + matchMs || !windowAllowed(f, w)) continue;
      if (max != null && participants.some((team) =>
        placed.filter((p) => teamsOf(p).includes(team) && Date.parse(p.scheduledAt!) >= w.start && Date.parse(p.scheduledAt!) < w.end).length >= max))
        continue;
      for (let at = w.start; at + matchMs <= w.end && !best; at += slotMs) {
        if (at < earliest || at + matchMs + restMs > nextFixedKickoff) continue;
        for (const pitch of w.pitchIds) {
          const clash = placed.some((o) => {
            const begin = Date.parse(o.scheduledAt!), end = begin + o.durationMinutes! * 60_000;
            if (o.pitchId === pitch && at < end + gapMs && at + matchMs + gapMs > begin) return true;
            return participants.some((t) => teamsOf(o).includes(t)) && at < end + restMs && at + matchMs + restMs > begin;
          });
          if (!clash) {
            best = { at, pitch };
            break;
          }
        }
      }
    }
    if (!best) {
      failed.add(f.id);
      unscheduled.push({ id: f.id, reason: "No free slot in its sessions — add sessions, pitches or time, or relax the limits." });
      continue;
    }
    const row: ScheduledFixture = { id: f.id, pitchId: best.pitch, scheduledAt: new Date(best.at).toISOString(), durationMinutes: matchMinutes };
    scheduled.push(row);
    const reservation = { ...f, ...row };
    placed.push(reservation);
    placedById.set(f.id, reservation);
  }
  return { scheduled, unscheduled };
}
