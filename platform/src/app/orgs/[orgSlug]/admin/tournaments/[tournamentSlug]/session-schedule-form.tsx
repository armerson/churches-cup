"use client";

import { useActionState } from "react";
import { Text } from "@/components/language-provider";
import { scheduleFromSessions, type SessionScheduleState } from "../../actions";

const initialState: SessionScheduleState = { error: null };

export function SessionScheduleForm({
  tournamentId,
  orgSlug,
  tournamentSlug,
  competitionId,
  defaults,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  competitionId: string;
  defaults: { matchMinutes: number; gapMinutes: number; maxPerTeam: number | null };
}) {
  const bound = scheduleFromSessions.bind(null, tournamentId, orgSlug, tournamentSlug, competitionId);
  const [state, formAction, pending] = useActionState(bound, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border border-zinc-200 p-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <Text>{"Match length (min)"}</Text>
          <input name="matchMinutes" type="number" min={1} max={1440} defaultValue={defaults.matchMinutes} className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          <Text>{"Pitch turnaround (min)"}</Text>
          <input name="gapMinutes" type="number" min={0} max={1440} defaultValue={defaults.gapMinutes} className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          <Text>{"Team recovery (min)"}</Text>
          <input name="restMinutes" type="number" min={0} max={1440} defaultValue={20} className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          <Text>{"Max games per team per session"}</Text>
          <input name="maxPerTeam" type="number" min={1} defaultValue={defaults.maxPerTeam ?? ""} placeholder="—" className="w-24 rounded border border-zinc-300 px-2 py-1" />
        </label>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="reschedule" />
        <Text>{"Reschedule games that already have a time (games with a result never move)"}</Text>
      </label>
      <div className="flex gap-2">
        <button type="submit" name="intent" value="preview" disabled={pending} className="rounded border border-zinc-300 px-3 py-1">
          {pending ? <Text>{"Working…"}</Text> : <Text>{"Preview schedule"}</Text>}
        </button>
        {state.preview && state.preview.length > 0 && (
          <button type="submit" name="intent" value="publish" disabled={pending} className="rounded bg-zinc-900 px-3 py-1 text-white">
            <Text>{"Publish this schedule"}</Text>
          </button>
        )}
      </div>
      {state.error && <p role="alert" className="text-xs text-red-600">{state.error}</p>}
      {state.unscheduled && state.unscheduled.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs">
          <p className="font-medium">
            <Text values={[state.unscheduled.length]}>{"{0} games couldn't be fitted:"}</Text>
          </p>
          <ul>
            {state.unscheduled.slice(0, 20).map((u, i) => (
              <li key={i}>{u.stage} · {u.match} — {u.reason}</li>
            ))}
          </ul>
        </div>
      )}
      {state.preview && state.preview.length > 0 && (
        <div className="overflow-x-auto">
          <p className="text-xs muted">
            <Text values={[state.preview.length]}>{"Preview — nothing is saved until you publish. {0} games:"}</Text>
          </p>
          <table className="w-full text-xs">
            <tbody>
              {state.preview.map((r) => (
                <tr key={r.fixtureId} className="border-t border-zinc-100">
                  <td className="py-1 pr-2 whitespace-nowrap">{r.when}</td>
                  <td className="pr-2">{r.pitch}</td>
                  <td className="pr-2">{r.match}</td>
                  <td className="muted">{r.stage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  );
}
