"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { generateGroupFixtures, type FormState } from "../../actions";
import { LeagueSetupFields } from "@/components/league-setup-fields";
import type { LeagueSetup } from "@/lib/league-setup";
import type { ConfirmedEntrant } from "@/lib/tournaments";
import type { Competition } from "@/lib/tournaments";
const initialState: FormState = { error: null };
export function GenerateFixturesForm({ tournamentId, orgSlug, tournamentSlug, competitions, weekly = false, leagueSetup, entrants = [], }: {
    weekly?: boolean;
    leagueSetup?: LeagueSetup;
    entrants?: ConfirmedEntrant[];
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    competitions: Competition[];
}) {
    const boundAction = generateGroupFixtures.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    const eligible = competitions.filter(c=>c.format !== "knockout");
    if (eligible.length === 0) {
        return <p className="text-xs text-zinc-500"><Text>{"Add a league or round-robin competition first."}</Text></p>;
    }
    return (<form action={formAction} className="stack">
      <label className="flex flex-col gap-1 text-sm"><Text>{"Competition"}</Text><select name="competitionId" required className="rounded border border-zinc-300 px-2 py-1">
          {eligible.map((c) => (<option key={c.id} value={c.id}>
              {c.name}
            </option>))}
        </select>
      </label>
      {weekly ? <LeagueSetupFields initial={leagueSetup}>{setup => setup.count > 1 ? <fieldset className="stack"><legend className="font-semibold"><Text>{"Assign teams"}</Text></legend>
        <p className="text-xs muted"><Text>{"Choose a group or division for each confirmed team. Each must contain at least two teams."}</Text></p>
        {entrants.map(team=><label key={team.id}>{team.name}<select name={`leagueTeam:${team.id}`} required defaultValue=""><option value=""><Text>{"Choose…"}</Text></option>{setup.names.slice(0,setup.count).map((name,i)=><option value={String(i)} key={i}>{setup.kind === "groups" ? name : name}</option>)}</select></label>)}
      </fieldset> : null}</LeagueSetupFields> : <label className="flex flex-col gap-1 text-sm"><Text>{"Groups"}</Text><input name="groupCount" type="number" min={1} max={26} defaultValue={1} className="w-16 rounded border border-zinc-300 px-2 py-1"/></label>}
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
