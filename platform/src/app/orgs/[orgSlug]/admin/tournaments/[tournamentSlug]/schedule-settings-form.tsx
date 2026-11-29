"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import { saveTournamentSchedule } from "../../actions";
import { TIME_ZONES } from "@/lib/regions";
import { DEFAULT_SCHEDULE, type TournamentSchedule } from "@/lib/tournament-schedule";
export function ScheduleSettingsForm({ tournamentId, orgSlug, tournamentSlug, startsAt, endsAt, schedule = DEFAULT_SCHEDULE }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    startsAt: string | null;
    endsAt: string | null;
    schedule?: TournamentSchedule;
}) {
    const t = useT();
    const [state, action, pending] = useActionState(saveTournamentSchedule.bind(null, tournamentId, orgSlug, tournamentSlug), { error: null, saved: false });
    return (<form action={action} className="stack">
      <p className="text-sm muted"><Text>{"Set the event window and plan each stage before generating fixtures. All times use the tournament\u2019s chosen time zone."}</Text></p>
      <fieldset className="stack">
        <legend className="font-semibold mb-3"><Text>{"Tournament date & overall times"}</Text></legend>
        <div className="admin-form-grid">
          <label><Text>{"Time zone"}</Text><select aria-label={t("Time zone")} name="timeZone" defaultValue={schedule.timeZone}>{TIME_ZONES.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</select><span className="text-xs muted"><Text>{"Changing zone changes planned wall times. Reapply fixture schedules below to move existing kickoffs."}</Text></span></label>
          <label><Text>{"Start date"}</Text><input name="startsAt" type="date" defaultValue={startsAt ?? ""}/></label>
          <label><Text>{"End date"}</Text><input name="endsAt" type="date" defaultValue={endsAt ?? ""}/><span className="text-xs muted"><Text>{"Leave blank for a one-day event."}</Text></span></label>
          <label><Text>{"Event start time"}</Text><input name="startTime" type="time" defaultValue={schedule.startTime}/></label>
          <label><Text>{"Event finish time"}</Text><input name="endTime" type="time" defaultValue={schedule.endTime}/></label>
        </div>
      </fieldset>
      <div className="stage-settings-grid">
        {([["Groups", "group", schedule.groupStartAt, schedule.groupMatchMinutes, schedule.groupGapMinutes, schedule.groupRestMinutes],
            ["Knockouts", "knockout", schedule.knockoutStartAt, schedule.knockoutMatchMinutes, schedule.knockoutGapMinutes, schedule.knockoutRestMinutes]] as const).map(([title, prefix, start, minutes, gap, rest]) => (<fieldset key={prefix} className="stage-settings stack">
            <legend className="font-semibold">{title}</legend>
            <label><Text>{"Planned start date & time"}</Text><input name={`${prefix}StartAt`} type="datetime-local" defaultValue={start}/></label>
            <div className="admin-form-grid">
              <label><Text>{"Match length (min)"}</Text><input name={`${prefix}MatchMinutes`} type="number" min={1} max={1440} required defaultValue={minutes}/></label>
              <label><Text>{"Pitch turnaround (min)"}</Text><input name={`${prefix}GapMinutes`} type="number" min={0} max={1440} required defaultValue={gap}/></label>
              <label><Text>{"Minimum team rest (min)"}</Text><input name={`${prefix}RestMinutes`} type="number" min={0} max={1440} required defaultValue={rest}/></label>
            </div>
            <p className="text-sm muted"><Text>{"Rest runs from a team\u2019s final whistle to its next kickoff. The scheduler adds breaks instead of shortening recovery time."}</Text></p>
          </fieldset>))}
      </div>
      <p className="notice text-sm"><Text>{"Saving this plan updates the tournament information and scheduling defaults. Use the group and knockout scheduling tools below to apply times to generated fixtures."}</Text></p>
      {state.error && <p role="alert" className="text-sm text-red-600">{<Text>{state.error}</Text>}</p>}
      {state.saved && <p role="status" className="text-sm text-green-700"><Text>{"Date and timings saved. Apply fixture times in Fixtures & scheduling."}</Text></p>}
      <button type="submit" className="button self-start" disabled={pending}>{pending ? <Text>{"Saving\u2026"}</Text> : <Text>{"Save date & timings"}</Text>}</button>
    </form>);
}
