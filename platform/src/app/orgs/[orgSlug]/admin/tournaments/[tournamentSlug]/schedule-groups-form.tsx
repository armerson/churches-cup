"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { DEFAULT_SCHEDULE, type TournamentSchedule } from "@/lib/tournament-schedule";
import { bulkScheduleGroups, type FormState } from "../../actions";
import type { Pitch } from "@/lib/tournaments";
const initialState: FormState = { error: null };
export function ScheduleGroupsForm({ tournamentId, orgSlug, tournamentSlug, groupLabels, pitches, schedule = DEFAULT_SCHEDULE, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    groupLabels: string[];
    pitches: Pitch[];
    schedule?: TournamentSchedule;
}) {
    const boundAction = bulkScheduleGroups.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    if (groupLabels.length === 0) {
        return (<p className="text-xs text-zinc-500"><Text>{"Generate group fixtures first."}</Text></p>);
    }
    if (pitches.length === 0) {
        return <p className="text-xs text-zinc-500"><Text>{"Add a pitch first."}</Text></p>;
    }
    return (<form action={formAction} className="flex flex-col gap-3 rounded border border-zinc-200 p-3">
      <p className="text-sm font-medium"><Text>{"Schedule group games"}</Text></p>
      <p className="text-xs muted"><Text>{"Times are in "}</Text>{schedule.timeZone}<Text>{". Team rest is measured from the final whistle to the next kickoff. Matches may finish later to allow rest; confirmed results keep their times."}</Text></p>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1"><Text>{"Match length (min)"}</Text><input name="matchMinutes" type="number" min={1} defaultValue={schedule.groupMatchMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <label className="flex flex-col gap-1"><Text>{"Pitch turnaround (min)"}</Text><input name="gapMinutes" type="number" min={0} defaultValue={schedule.groupGapMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <label className="flex flex-col gap-1"><Text>{"Minimum team rest (min)"}</Text><input name="restMinutes" type="number" min={0} max={1440} defaultValue={schedule.groupRestMinutes} required className="w-24 rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <label className="flex flex-col gap-1"><Text>{"Group games start"}</Text><input name="startAt" type="datetime-local" defaultValue={schedule.groupStartAt} required className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs text-zinc-500"><Text>{"Which pitch does each group play on? Matches on a shared pitch interleave to give teams a break. Idle slots are added when needed."}</Text></p>
        {groupLabels.map((label) => (<label key={label} className="flex items-center gap-2 text-sm">
            <span className="w-24"><Text>{"Group "}</Text>{<Text>{label}</Text>}</span>
            <select name={`pitch_${label}`} defaultValue="" className="rounded border border-zinc-300 px-2 py-1">
              <option value=""><Text>{"\u2014 don't schedule \u2014"}</Text></option>
              {pitches.map((p) => (<option key={p.id} value={p.id}>
                  {p.name}
                </option>))}
            </select>
          </label>))}
      </div>

      <button type="submit" disabled={pending} className="w-fit rounded border border-zinc-300 px-2 py-1 text-sm">
        {pending ? <Text>{"Scheduling\u2026"}</Text> : <Text>{"Schedule all group fixtures"}</Text>}
      </button>
      {state.error && (<p role="alert" className="text-xs text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
    </form>);
}
