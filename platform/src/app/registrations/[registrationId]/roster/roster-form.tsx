"use client";

import { useActionState, useRef, useState } from "react";
import { saveRoster, type RosterActionState } from "./actions";
import type { RosterPlayer } from "@/lib/rosters";

const initialState: RosterActionState = { error: null };

type Row = { key: number; playerName: string; shirtNumber: string };

function rowsFromRoster(roster: RosterPlayer[]): Row[] {
  const rows = roster.map((p, i) => ({
    key: i,
    playerName: p.playerName,
    shirtNumber: p.shirtNumber != null ? String(p.shirtNumber) : "",
  }));
  // Pad with a handful of blank rows so there's somewhere to type a new
  // squad straight away, same as the old app's fixed set of name boxes —
  // but these can keep growing via "+ Add player" instead of a hard cap.
  while (rows.length < 12)
    rows.push({ key: rows.length, playerName: "", shirtNumber: "" });
  return rows;
}

export function RosterForm({
  registrationId,
  roster,
}: {
  registrationId: string;
  roster: RosterPlayer[];
}) {
  const boundAction = saveRoster.bind(null, registrationId);
  const [state, formAction, pending] = useActionState(
    boundAction,
    initialState,
  );
  const [rows, setRows] = useState<Row[]>(() => rowsFromRoster(roster));
  const nextKey = useRef(rows.length);

  function updateRow(
    key: number,
    field: "playerName" | "shirtNumber",
    value: string,
  ) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  }

  function removeRow(key: number) {
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function addRow() {
    const key = nextKey.current++;
    setRows((prev) => [...prev, { key, playerName: "", shirtNumber: "" }]);
  }

  return (
    <form action={formAction} className="roster-form flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-2">
            <input
              name="playerName"
              aria-label={`Player ${row.key + 1} name`}
              type="text"
              placeholder="Player name"
              value={row.playerName}
              onChange={(e) => updateRow(row.key, "playerName", e.target.value)}
              className="flex-1 rounded border border-zinc-300 px-2 py-1 text-sm"
            />
            <input
              name="shirtNumber"
              aria-label={`Player ${row.key + 1} shirt number`}
              type="number"
              min={0}
              placeholder="#"
              value={row.shirtNumber}
              onChange={(e) =>
                updateRow(row.key, "shirtNumber", e.target.value)
              }
              className="w-14 rounded border border-zinc-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              onClick={() => removeRow(row.key)}
              aria-label={`Remove player ${row.playerName || row.key + 1}`}
              className="text-xs text-zinc-400 underline"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addRow}
        className="w-fit text-sm underline"
      >
        + Add player
      </button>

      <button
        type="submit"
        disabled={pending}
        className="w-fit rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save team sheet"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
