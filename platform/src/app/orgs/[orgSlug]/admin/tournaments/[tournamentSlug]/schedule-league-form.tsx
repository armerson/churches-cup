"use client";

import { useActionState } from "react";
import { DEFAULT_SCHEDULE, type TournamentSchedule } from "@/lib/tournament-schedule";
import { bulkScheduleLeague, type FormState } from "../../actions";
import type { Pitch } from "@/lib/tournaments";

const initialState: FormState = { error: null };

// For a league running over weeks rather than one tournament day:
// spreads each round-robin round onto its own matchday (see
// scheduleLeagueFixtures in lib/scheduling.ts), packing that round's
// fixtures across whichever pitches are ticked. Separate from
// ScheduleGroupsForm, which is built for a single-day group stage and
// assigns one pitch per GROUP rather than rotating several pitches
// across a round.
export function ScheduleLeagueForm({
  tournamentId,
  orgSlug,
  tournamentSlug,
  hasLeagueFixtures,
  pitches,
  schedule = DEFAULT_SCHEDULE,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  hasLeagueFixtures: boolean;
  pitches: Pitch[];
  schedule?: TournamentSchedule;
}) {
  const boundAction = bulkScheduleLeague.bind(null, tournamentId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(boundAction, initialState);

  if (!hasLeagueFixtures) {
    return <p className="text-xs text-zinc-500">Generate league (group) fixtures first.</p>;
  }
  if (pitches.length === 0) {
    return <p className="text-xs text-zinc-500">Add a pitch first.</p>;
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded border border-zinc-200 p-3">
      <p className="text-sm font-medium">Schedule league fixtures across matchdays</p>
      <p className="text-xs muted">Times are in {schedule.timeZone}. Team rest is measured from the final whistle to the next kickoff. Matches may finish later to allow rest; confirmed results keep their times.</p>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          Match length (min)
          <input name="matchMinutes" type="number" min={1} defaultValue={schedule.groupMatchMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          Pitch turnaround (min)
          <input name="gapMinutes" type="number" min={0} defaultValue={schedule.groupGapMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          Minimum team rest (min)
          <input name="restMinutes" type="number" min={0} max={1440} defaultValue={schedule.groupRestMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          Days between matchdays
          <input name="matchdayIntervalDays" type="number" min={1} defaultValue={7} required className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          First matchday kickoff
          <input name="startAt" type="datetime-local"
            defaultValue={schedule.groupStartAt} required className="rounded border border-zinc-300 px-2 py-1" />
        </label>
      </div>

      <div className="flex flex-col gap-1">
        <p className="text-xs text-zinc-500">
          Which pitches are available each matchday? A round&apos;s fixtures are spread across all of them.
        </p>
        {pitches.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="pitchIds" value={p.id} defaultChecked />
            {p.name}
          </label>
        ))}
      </div>

      <button type="submit" disabled={pending} className="w-fit rounded border border-zinc-300 px-2 py-1 text-sm">
        {pending ? "Scheduling…" : "Schedule league fixtures"}
      </button>
      {state.error && <p className="text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
