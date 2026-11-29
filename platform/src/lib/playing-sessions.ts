// Pure parsing/validation for tournament types and their playing
// sessions (20261129300000_tournament_types_playing_sessions.sql). No
// imports, so tests/playing-sessions.test.mjs can load it directly.

export const TOURNAMENT_TYPES = ["single_day", "multi_day", "weekly"] as const;
export type TournamentType = (typeof TOURNAMENT_TYPES)[number];

export const TOURNAMENT_TYPE_LABEL: Record<TournamentType, string> = {
  single_day: "1-day tournament",
  multi_day: "2–3-day tournament",
  weekly: "Weekly tournament",
};

// ISO weekday numbering, matching the playing_sessions.weekday column.
export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

// Any combination of weekdays — the distinct-weekday rule is the only
// real cap, so this is just the seven days of the week.
export const MAX_WEEKLY_NIGHTS = 7;

export type PlayingSessionInput = {
  sessionDate: string | null;
  weekday: number | null;
  startTime: string;
  endTime: string;
};

export function parseTournamentType(raw: unknown): TournamentType | null {
  return (TOURNAMENT_TYPES as readonly string[]).includes(String(raw)) ? (raw as TournamentType) : null;
}

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function all(formData: FormData, name: string): string[] {
  return formData.getAll(name).map((v) => String(v ?? "").trim());
}

// One session row. `key` is a YYYY-MM-DD date for multi_day or an ISO
// weekday number for weekly.
export function parseSessionRow(
  type: Exclude<TournamentType, "single_day">,
  key: string,
  startTime: string,
  endTime: string,
): PlayingSessionInput | { error: string } {
  if (!key) return { error: type === "multi_day" ? "Every playing day needs a date." : "Every playing night needs a day of the week." };
  if (!timePattern.test(startTime) || !timePattern.test(endTime))
    return { error: "Give every session a start and finish time." };
  if (endTime <= startTime) return { error: "A session's finish time must be after its start time." };
  if (type === "multi_day") {
    if (!isRealDate(key)) return { error: "One of the playing days isn't a valid date." };
    return { sessionDate: key, weekday: null, startTime, endTime };
  }
  const weekday = Number(key);
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return { error: "Choose a valid day of the week." };
  return { sessionDate: null, weekday, startTime, endTime };
}

type ParsedSessions =
  | { error: string }
  | { error: null; sessions: PlayingSessionInput[]; startsAt: string | null; endsAt: string | null };

// For single_day this returns no sessions and passes startsAt/endsAt
// straight through, so the 1-day create flow behaves exactly as before.
// multi_day derives the tournament's own start/end dates from its
// earliest/latest session; weekly requires a season start only.
export function parsePlayingSessions(
  type: TournamentType,
  formData: FormData,
  startsAt: string | null,
  endsAt: string | null,
): ParsedSessions {
  if (type === "single_day") {
    if ((startsAt && !isRealDate(startsAt)) || (endsAt && !isRealDate(endsAt))) return {error:"Choose valid tournament dates."};
    if (endsAt && endsAt !== startsAt) return {error:"A 1-day tournament must start and finish on the same date."};
    return { error: null, sessions: [], startsAt, endsAt };
  }

  const starts = all(formData, "sessionStart");
  const ends = all(formData, "sessionEnd");
  const keys = all(formData, type === "multi_day" ? "sessionDate" : "sessionWeekday");

  const sessions: PlayingSessionInput[] = [];
  for (let i = 0; i < keys.length; i++) {
    const startTime = starts[i] ?? "";
    const endTime = ends[i] ?? "";
    if (!keys[i] && !startTime && !endTime) continue;
    const row = parseSessionRow(type, keys[i], startTime, endTime);
    if ("error" in row) return row;
    sessions.push(row);
  }

  if (type === "multi_day") {
    if (sessions.length > 3) return { error: "Choose two or three playing days for this tournament type." };
    if (sessions.length < 2) return { error: "A multi-day tournament needs at least two playing days." };
    const dates = sessions.map((s) => s.sessionDate as string);
    if (new Set(dates).size !== dates.length) return { error: "Each playing day can only be listed once." };
    const sorted = [...dates].sort();
    return { error: null, sessions, startsAt: sorted[0], endsAt: sorted[sorted.length - 1] };
  }

  if (sessions.length < 1) return { error: "Add at least one playing night." };
  const weekdays = sessions.map((s) => s.weekday);
  if (new Set(weekdays).size !== weekdays.length) return { error: "Each night of the week can only be listed once." };
  // No end date at creation: a weekly season ends when its last game is
  // played, which isn't known until teams have entered and fixtures are
  // scheduled. scheduleFromSessions sets ends_at when a schedule is
  // published.
  if (!startsAt) return { error: "A weekly tournament needs a season start date." };
  return { error: null, sessions, startsAt, endsAt: null };
}

export function describeSession(s: { sessionDate: string | null; weekday: number | null; startTime: string; endTime: string }): string {
  const time = `${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}`;
  if (s.weekday != null) return `${WEEKDAYS.find((w) => w.value === s.weekday)?.label ?? "?"}s, ${time}`;
  const d = s.sessionDate ? new Date(`${s.sessionDate}T12:00:00Z`) : null;
  const date = d
    ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" })
    : "?";
  return `${date}, ${time}`;
}
