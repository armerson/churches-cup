"use client";

import { useActionState } from "react";
import { addPlayingSession, type FormState } from "../../actions";
import { WEEKDAYS, type TournamentType } from "@/lib/playing-sessions";

const initialState: FormState = { error: null };

export function AddPlayingSessionForm({
  tournamentId,
  tournamentType,
  orgSlug,
  tournamentSlug,
}: {
  tournamentId: string;
  tournamentType: Exclude<TournamentType, "single_day">;
  orgSlug: string;
  tournamentSlug: string;
}) {
  const bound = addPlayingSession.bind(null, tournamentId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(bound, initialState);
  const isWeekly = tournamentType === "weekly";

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-2">
      <label className="flex flex-col gap-1 text-sm">
        {isWeekly ? "Night" : "Date"}
        {isWeekly ? (
          <select name="sessionWeekday" required defaultValue="" className="rounded border border-zinc-300 px-2 py-1">
            <option value="">Choose…</option>
            {WEEKDAYS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </select>
        ) : (
          <input name="sessionDate" type="date" required className="rounded border border-zinc-300 px-2 py-1" />
        )}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        From
        <input name="sessionStart" type="time" required defaultValue={isWeekly ? "19:00" : "09:00"} className="rounded border border-zinc-300 px-2 py-1" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Until
        <input name="sessionEnd" type="time" required defaultValue={isWeekly ? "21:00" : "17:00"} className="rounded border border-zinc-300 px-2 py-1" />
      </label>
      <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-3 py-1 text-sm">
        {pending ? "Adding…" : isWeekly ? "Add night" : "Add day"}
      </button>
      {state.error && <p className="w-full text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
