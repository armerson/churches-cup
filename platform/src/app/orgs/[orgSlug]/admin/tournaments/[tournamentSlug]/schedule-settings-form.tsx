"use client";
import { useActionState } from "react";
import { saveTournamentSchedule } from "../../actions";
import { DEFAULT_SCHEDULE, type TournamentSchedule } from "@/lib/tournament-schedule";

export function ScheduleSettingsForm({ tournamentId, orgSlug, tournamentSlug, startsAt, endsAt, schedule = DEFAULT_SCHEDULE }: {
  tournamentId: string; orgSlug: string; tournamentSlug: string;
  startsAt: string | null; endsAt: string | null; schedule?: TournamentSchedule;
}) {
  const [state, action, pending] = useActionState(saveTournamentSchedule.bind(null, tournamentId, orgSlug, tournamentSlug), { error: null, saved: false });
  return (
    <form action={action} className="stack">
      <p className="text-sm muted">Set the event window and plan each stage before generating fixtures. All times are UK time.</p>
      <fieldset className="stack">
        <legend className="font-semibold mb-3">Tournament date &amp; overall times</legend>
        <div className="admin-form-grid">
          <label>Start date<input name="startsAt" type="date" defaultValue={startsAt ?? ""} /></label>
          <label>End date<input name="endsAt" type="date" defaultValue={endsAt ?? ""} /><span className="text-xs muted">Leave blank for a one-day event.</span></label>
          <label>Event start time<input name="startTime" type="time" defaultValue={schedule.startTime} /></label>
          <label>Event finish time<input name="endTime" type="time" defaultValue={schedule.endTime} /></label>
        </div>
      </fieldset>
      <div className="stage-settings-grid">
        {([ ["Groups", "group", schedule.groupStartAt, schedule.groupMatchMinutes, schedule.groupGapMinutes],
            ["Knockouts", "knockout", schedule.knockoutStartAt, schedule.knockoutMatchMinutes, schedule.knockoutGapMinutes] ] as const).map(([title, prefix, start, minutes, gap]) => (
          <fieldset key={prefix} className="stage-settings stack">
            <legend className="font-semibold">{title}</legend>
            <label>Planned start date &amp; time<input name={`${prefix}StartAt`} type="datetime-local" defaultValue={start} /></label>
            <div className="admin-form-grid">
              <label>Match length (min)<input name={`${prefix}MatchMinutes`} type="number" min={1} max={1440} required defaultValue={minutes} /></label>
              <label>Time between matches (min)<input name={`${prefix}GapMinutes`} type="number" min={0} max={1440} required defaultValue={gap} /></label>
            </div>
          </fieldset>
        ))}
      </div>
      <p className="notice text-sm">Saving this plan updates the tournament information and scheduling defaults. Use the group and knockout scheduling tools below to apply times to generated fixtures.</p>
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p role="status" className="text-sm text-green-700">Date and timings saved. Apply fixture times in Fixtures &amp; scheduling.</p>}
      <button type="submit" className="button self-start" disabled={pending}>{pending ? "Saving…" : "Save date & timings"}</button>
    </form>
  );
}
