export type TournamentSchedule = {
  startTime: string;
  endTime: string;
  groupStartAt: string;
  knockoutStartAt: string;
  groupMatchMinutes: number;
  groupGapMinutes: number;
  knockoutMatchMinutes: number;
  knockoutGapMinutes: number;
};

export const DEFAULT_SCHEDULE: TournamentSchedule = {
  startTime: "", endTime: "", groupStartAt: "", knockoutStartAt: "",
  groupMatchMinutes: 20, groupGapMinutes: 5,
  knockoutMatchMinutes: 20, knockoutGapMinutes: 5,
};

const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function formatUKDateTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// datetime-local is an event's UK wall time, never the Vercel host's timezone.
// Reject the missing/repeated clock-change hour instead of silently moving it.
export function parseUKDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ||
      !validDate(value.slice(0, 10)) || !clockPattern.test(value.slice(11))) return null;
  const utc = Date.parse(`${value}:00Z`);
  const matches = [0, 60].map((offset) => new Date(utc - offset * 60_000)).filter((date) => {
    return formatUKDateTime(date.toISOString()) === value;
  });
  return matches.length === 1 ? matches[0] : null;
}

export function readSchedule(settings: unknown): TournamentSchedule {
  const raw = settings && typeof settings === "object" && "schedule" in settings
    ? settings.schedule : null;
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const result = { ...DEFAULT_SCHEDULE };
  for (const key of ["startTime", "endTime"] as const)
    if (typeof s[key] === "string" && clockPattern.test(s[key])) result[key] = s[key];
  for (const key of ["groupStartAt", "knockoutStartAt"] as const)
    if (typeof s[key] === "string" && parseUKDateTime(s[key])) result[key] = s[key];
  for (const key of ["groupMatchMinutes", "groupGapMinutes", "knockoutMatchMinutes", "knockoutGapMinutes"] as const) {
    const value = s[key];
    if (typeof value === "number" && Number.isInteger(value) && value >= (key.includes("Match") ? 1 : 0) && value <= 1440)
      result[key] = value;
  }
  return result;
}

export function parseScheduleForm(form: FormData):
  { error: string; data?: never } |
  { error: null; data: { startsAt: string | null; endsAt: string | null; schedule: TournamentSchedule } } {
  const get = (name: string) => String(form.get(name) ?? "").trim();
  const startsAt = get("startsAt"), endsAt = get("endsAt");
  if ((startsAt && !validDate(startsAt)) || (endsAt && !validDate(endsAt)))
    return { error: "Choose valid tournament dates." };
  if (endsAt && (!startsAt || endsAt < startsAt))
    return { error: "The end date must be on or after the start date." };
  const schedule = { ...DEFAULT_SCHEDULE };
  for (const key of ["startTime", "endTime"] as const) {
    const value = get(key);
    if (value && !clockPattern.test(value)) return { error: "Choose valid start and finish times." };
    schedule[key] = value;
  }
  if ((schedule.startTime || schedule.endTime) && !startsAt)
    return { error: "Choose a tournament date before setting event times." };
  if ((!endsAt || endsAt === startsAt) && schedule.startTime && schedule.endTime && schedule.endTime <= schedule.startTime)
    return { error: "The finish time must be after the start time. For an overnight event, choose the next end date." };
  for (const key of ["groupStartAt", "knockoutStartAt"] as const) {
    const value = get(key);
    if (value && !parseUKDateTime(value)) return { error: "Choose a valid UK stage start time, outside the clock-change hour." };
    if (value && (!startsAt || value.slice(0, 10) < startsAt || value.slice(0, 10) > (endsAt || startsAt)))
      return { error: "Group and knockout starts must fall within the tournament dates." };
    schedule[key] = value;
  }
  for (const key of ["groupMatchMinutes", "groupGapMinutes", "knockoutMatchMinutes", "knockoutGapMinutes"] as const) {
    const raw = get(key), value = Number(raw);
    if (!raw || !Number.isInteger(value) || value < (key.includes("Match") ? 1 : 0) || value > 1440)
      return { error: "Use whole minutes: match lengths must be positive and gaps cannot be negative (maximum 1440 minutes)." };
    schedule[key] = value;
  }
  return { error: null, data: { startsAt: startsAt || null, endsAt: endsAt || null, schedule } };
}

export function tournamentDateLabel(start?: string | null, end?: string | null): string {
  const format = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London",
  });
  if (!start || !validDate(start)) return "Date to be announced";
  return end && end !== start && validDate(end) ? `${format(start)} – ${format(end)}` : format(start);
}

export function tournamentTimeLabel(schedule: TournamentSchedule, multiDay = false): string {
  const { startTime: start, endTime: end } = schedule;
  if (start && end) return multiDay ? `Starts ${start} · Ends ${end}` : `${start} – ${end}`;
  return start ? `From ${start}` : end ? `Until ${end}` : "Times to be confirmed";
}
