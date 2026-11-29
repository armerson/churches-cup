"use client";

import { useState, useSyncExternalStore } from "react";
import { Text } from "@/components/language-provider";
import { MAX_WEEKLY_NIGHTS, WEEKDAYS, type TournamentType } from "@/lib/playing-sessions";

type Row = { key: string; start: string; end: string };

const EMPTY: Row = { key: "", start: "19:00", end: "21:00" };

// Persisted to sessionStorage for the same reason as the rest of the
// create form (see new-tournament-form.tsx): a failed submission can
// remount this component and would otherwise drop every row typed.
// Read through useSyncExternalStore (server snapshot = nothing saved) so
// a restored draft doesn't cause a hydration mismatch.
function storageKey(orgSlug: string, type: TournamentType) {
  return `new-tournament-sessions:${orgSlug}:${type}`;
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function readSaved(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSaved(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // storage unavailable — the in-memory fallback below still works
  }
  listeners.forEach((l) => l());
}

export function SessionsFieldset({
  orgSlug,
  tournamentType,
}: {
  orgSlug: string;
  tournamentType: Exclude<TournamentType, "single_day">;
}) {
  const isWeekly = tournamentType === "weekly";
  const defaultRows = isWeekly
    ? [{ ...EMPTY }]
    : [
        { ...EMPTY, start: "09:00", end: "17:00" },
        { ...EMPTY, start: "09:00", end: "17:00" },
      ];
  const key = storageKey(orgSlug, tournamentType);
  const saved = useSyncExternalStore(subscribe, () => readSaved(key), () => null);
  const [localRows, setLocalRows] = useState<Row[]>(defaultRows);
  let rows = localRows;
  if (saved) {
    try {
      rows = JSON.parse(saved) as Row[];
    } catch {
      // corrupt draft — fall back to in-memory rows
    }
  }

  function update(next: Row[]) {
    setLocalRows(next);
    writeSaved(key, JSON.stringify(next));
  }

  const maxRows = isWeekly ? MAX_WEEKLY_NIGHTS : 14;
  const minRows = isWeekly ? 1 : 2;

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        {isWeekly ? <Text>{"Playing nights"}</Text> : <Text>{"Playing days"}</Text>}
      </legend>
      <p className="text-xs text-zinc-500">
        {isWeekly ? (
          <Text>{"Pick every day of the week games are played, each with its own times."}</Text>
        ) : (
          <Text>{"List each day of the tournament and the hours you have the pitches."}</Text>
        )}
      </p>
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {isWeekly ? <Text>{"Night"}</Text> : <Text>{"Date"}</Text>}
            {isWeekly ? (
              <select
                name="sessionWeekday"
                value={row.key}
                onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))}
                className="rounded border border-zinc-300 px-2 py-2"
              >
                <option value=""><Text>{"Choose…"}</Text></option>
                {WEEKDAYS.map((w) => (
                  <option key={w.value} value={w.value}>
                    <Text>{w.label}</Text>
                  </option>
                ))}
              </select>
            ) : (
              <input
                name="sessionDate"
                type="date"
                value={row.key}
                onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))}
                className="rounded border border-zinc-300 px-2 py-2"
              />
            )}
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <Text>{"From"}</Text>
            <input
              name="sessionStart"
              type="time"
              value={row.start}
              onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, start: e.target.value } : r)))}
              className="rounded border border-zinc-300 px-2 py-2"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <Text>{"Until"}</Text>
            <input
              name="sessionEnd"
              type="time"
              value={row.end}
              onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, end: e.target.value } : r)))}
              className="rounded border border-zinc-300 px-2 py-2"
            />
          </label>
          {rows.length > minRows && (
            <button
              type="button"
              onClick={() => update(rows.filter((_, j) => j !== i))}
              className="pb-2 text-xs text-red-600 underline"
            >
              <Text>{"Remove"}</Text>
            </button>
          )}
        </div>
      ))}
      {rows.length < maxRows && (
        <button
          type="button"
          onClick={() => update([...rows, { ...rows[rows.length - 1], key: "" }])}
          className="self-start text-sm underline"
        >
          {isWeekly ? <Text>{"+ Add another night"}</Text> : <Text>{"+ Add another day"}</Text>}
        </button>
      )}
    </fieldset>
  );
}
