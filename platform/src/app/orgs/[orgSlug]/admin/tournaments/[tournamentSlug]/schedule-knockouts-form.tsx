"use client";

import { useActionState } from "react";
import { DEFAULT_SCHEDULE, type TournamentSchedule } from "@/lib/tournament-schedule";
import { bulkScheduleKnockouts, type FormState } from "../../actions";
import type { Competition, Pitch } from "@/lib/tournaments";

const initialState: FormState = { error: null };

export function ScheduleKnockoutsForm({
  tournamentId,
  orgSlug,
  tournamentSlug,
  competitions,
  pitches,
  schedule = DEFAULT_SCHEDULE,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  competitions: Competition[];
  pitches: Pitch[];
  schedule?: TournamentSchedule;
}) {
  const boundAction = bulkScheduleKnockouts.bind(
    null,
    tournamentId,
    orgSlug,
    tournamentSlug,
  );
  const [state, formAction, pending] = useActionState(
    boundAction,
    initialState,
  );

  if (competitions.length === 0) {
    return <p className="text-xs text-zinc-500">Add a competition first.</p>;
  }
  if (pitches.length === 0) {
    return <p className="text-xs text-zinc-500">Add a pitch first.</p>;
  }

  return (
    <form
      action={formAction}
      className="flex flex-col gap-3 rounded border border-zinc-200 p-3"
    >
      <p className="text-sm font-medium">Schedule knockout games</p>
      <p className="text-xs muted">Times are in {schedule.timeZone}. Team rest is measured from the final whistle to the next kickoff. Matches may finish later to allow rest; confirmed results keep their times.</p>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          Match length (min)
          <input
            name="matchMinutes"
            type="number"
            min={1}
            defaultValue={schedule.knockoutMatchMinutes}
            required
            className="w-24 rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <label className="flex flex-col gap-1">
          Pitch turnaround (min)
          <input
            name="gapMinutes"
            type="number"
            min={0}
            defaultValue={schedule.knockoutGapMinutes}
            required
            className="w-24 rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <label className="flex flex-col gap-1">
          Minimum team rest (min)
          <input name="restMinutes" type="number" min={0} max={1440} defaultValue={schedule.knockoutRestMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          Knockout games start
          <input
            name="startAt"
            type="datetime-local"
            defaultValue={schedule.knockoutStartAt}
            required
            className="rounded border border-zinc-300 px-2 py-1"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs text-zinc-500">
          Which pitches run knockout games (used in parallel — one match per
          pitch per time slot)?
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          {pitches.map((p) => (
            <label key={p.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                name="pitchIds"
                value={p.id}
                defaultChecked
              />
              {p.name}
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs text-zinc-500">
          Which competition(s) does this scheduling pass cover? Uncheck one to
          leave its already-set times alone — useful once Shield fills in later
          and you want to schedule just that, without recomputing times for
          Championship/Plate matches already played.
        </p>
        {competitions.map((c, i) => (
          <div key={c.id} className="flex items-center gap-2 text-sm">
            <label className="flex w-40 items-center gap-2">
              <input
                type="checkbox"
                name="competitionIds"
                value={c.id}
                defaultChecked
              />
              {c.name}
            </label>
            {competitions.length > 1 && (
              <label className="flex items-center gap-1 text-xs text-zinc-500">
                Play order
                <input
                  name={`order_${c.id}`}
                  type="number"
                  min={1}
                  defaultValue={i + 1}
                  className="w-14 rounded border border-zinc-300 px-2 py-1"
                />
              </label>
            )}
          </div>
        ))}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-fit rounded border border-zinc-300 px-2 py-1 text-sm"
      >
        {pending ? "Scheduling…" : "Schedule all knockout fixtures"}
      </button>
      {state.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
