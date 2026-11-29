"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { generateGroupFixtures, type FormState } from "../../actions";
import type { Competition } from "@/lib/tournaments";
const initialState: FormState = { error: null };
export function GenerateFixturesForm({ tournamentId, orgSlug, tournamentSlug, competitions, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    competitions: Competition[];
}) {
    const boundAction = generateGroupFixtures.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    if (competitions.length === 0) {
        return <p className="text-xs text-zinc-500"><Text>{"Add a competition first."}</Text></p>;
    }
    return (<form action={formAction} className="flex items-end gap-2">
      <label className="flex flex-col gap-1 text-sm"><Text>{"Competition"}</Text><select name="competitionId" required className="rounded border border-zinc-300 px-2 py-1">
          {competitions.map((c) => (<option key={c.id} value={c.id}>
              {c.name}
            </option>))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Groups"}</Text><input name="groupCount" type="number" min={1} defaultValue={1} className="w-16 rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Legs"}</Text><select name="legs" defaultValue="1" className="rounded border border-zinc-300 px-2 py-1">
          <option value="1"><Text>{"Once (single round-robin)"}</Text></option>
          <option value="2"><Text>{"Home & away (double round-robin)"}</Text></option>
        </select>
      </label>
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-1 text-sm text-white">
        {pending ? <Text>{"Generating\u2026"}</Text> : <Text>{"Generate round-robin fixtures"}</Text>}
      </button>
      {state.error && (<p role="alert" className="text-xs text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
    </form>);
}
