"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { createTestRegistrations, clearTestData, type FormState, } from "../../actions";
const initialState: FormState = { error: null };
export function PreviewSetupForm({ tournamentId, orgSlug, tournamentSlug, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
}) {
    const boundCreate = createTestRegistrations.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundCreate, initialState);
    const boundClear = clearTestData.bind(null, tournamentId, orgSlug, tournamentSlug);
    return (<div className="flex flex-col gap-2 rounded border border-zinc-200 p-3">
      <p className="text-sm font-medium"><Text>{"Preview tournament setup"}</Text></p>
      <p className="text-xs text-zinc-500"><Text>{"Generate dummy teams as confirmed registrations so you can run the real fixture/bracket generation and check the group counts and Championship/Plate/Shield options are right \u2014 before any real team has entered. Then use the normal fixture/bracket buttons above and view fixtures & standings as usual."}</Text></p>
      <form action={formAction} className="flex items-end gap-2">
        <label className="flex flex-col gap-1 text-sm"><Text>{"Number of test teams"}</Text><input name="count" type="number" min={2} max={128} defaultValue={32} className="w-24 rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-1 text-sm">
          {pending ? <Text>{"Generating\u2026"}</Text> : <Text>{"Generate test teams"}</Text>}
        </button>
        {state.error && (<p role="alert" className="text-xs text-red-600">
            {<Text>{state.error}</Text>}
          </p>)}
      </form>
      <form action={boundClear} onSubmit={(e) => {
            if (!confirm("Clear all test teams and ALL fixtures/bracket progress for this tournament? (Real registrations, if any, are left alone.)")) {
                e.preventDefault();
            }
        }}>
        <button type="submit" className="text-xs text-red-600 underline"><Text>{"Clear test data"}</Text></button>
      </form>
    </div>);
}
