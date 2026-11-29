"use client";
import { Text } from "@/components/language-provider";
import { useActionState, useState } from "react";
import { generateGroupFixtures, type FormState } from "../../actions";
import { LeagueSetupFields } from "@/components/league-setup-fields";
import { leagueWorkload, type LeagueSetup } from "@/lib/league-setup";
import type { Competition, ConfirmedEntrant } from "@/lib/tournaments";
const initialState: FormState = { error: null };
export function GenerateFixturesForm({ tournamentId, orgSlug, tournamentSlug, competitions, leagueSetup, entrants = [] }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    competitions: Competition[];
    weekly?: boolean;
    leagueSetup?: LeagueSetup;
    entrants?: ConfirmedEntrant[];
}) {
    const [state, formAction, pending] = useActionState(generateGroupFixtures.bind(null, tournamentId, orgSlug, tournamentSlug), initialState);
    const [legs, setLegs] = useState<1 | 2>(1);
    const [allocation, setAllocation] = useState<"balanced" | "manual">("balanced");
    const [assigned, setAssigned] = useState<Record<string, string>>({});
    const eligible = competitions.filter(c => c.format !== "knockout");
    if (!eligible.length)
        return <p className="text-sm muted"><Text>{"Add a league or round-robin competition first."}</Text></p>;
    return <form action={formAction} className="stack">
 <label><Text>{"Competition"}</Text><select name="competitionId" required>{eligible.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label><Text>{"Legs"}</Text><select name="legs" value={legs} onChange={e => setLegs(e.target.value === "2" ? 2 : 1)}><option value="1"><Text>{"Once (single round-robin)"}</Text></option><option value="2"><Text>{"Home & away (double round-robin)"}</Text></option></select></label>
 <LeagueSetupFields initial={leagueSetup} confirmedTeamCount={entrants.length} legs={legs}>{setup => {
            const manual = setup.kind === "divisions" || allocation === "manual";
            const counts = Array.from({ length: setup.count }, () => 0);
            let complete = true;
            for (const [index, team] of entrants.entries()) {
                const raw = setup.count === 1 ? "0" : manual ? (assigned[team.id] ?? "") : String(index % setup.count);
                const group = raw === "" ? NaN : Number(raw);
                if (!Number.isInteger(group) || group < 0 || group >= setup.count)
                    complete = false;
                else
                    counts[group]++;
            }
            const workload = complete && setup.kind !== "undecided" ? leagueWorkload(counts, legs) : null;
            return <>
   {setup.count > 1 && <>
    {setup.kind === "divisions" ? <input type="hidden" name="leagueAllocation" value="manual"/> : <label><Text>{"Team allocation"}</Text><select name="leagueAllocation" value={allocation} onChange={e => setAllocation(e.target.value === "manual" ? "manual" : "balanced")}><option value="balanced"><Text>{"Balance groups automatically"}</Text></option><option value="manual"><Text>{"Assign teams myself"}</Text></option></select></label>}
    {manual && <fieldset className="stack"><legend className="font-semibold"><Text>{"Assign teams"}</Text></legend><p className="text-xs muted"><Text>{"Choose a group or division for each confirmed team. Each must contain at least two teams."}</Text></p>
     {entrants.map(team => <label key={team.id}>{team.name}<select name={`leagueTeam:${team.id}`} required value={Number(assigned[team.id]) < setup.count ? assigned[team.id] ?? "" : ""} onChange={e => setAssigned(current => ({ ...current, [team.id]: e.target.value }))}><option value=""><Text>{"Choose…"}</Text></option>{setup.names.slice(0, setup.count).map((name, i) => <option key={i} value={String(i)}>{name}</option>)}</select></label>)}
    </fieldset>}
   </>}
   {setup.kind !== "undecided" && <section className="notice stack"><h3><Text>{"Fixture workload preview"}</Text></h3>
    {workload ? <><p><Text values={[workload.matches]}>{"{0} matches"}</Text> · <Text values={[workload.minGamesPerTeam === workload.maxGamesPerTeam ? workload.minGamesPerTeam : `${workload.minGamesPerTeam}–${workload.maxGamesPerTeam}`]}>{"{0} games per team"}</Text></p><p><Text values={[workload.sizes.join(" / ")]}>{"Teams: {0}"}</Text></p></> : <p><Text>{"Assign every team and ensure each group has at least two teams to preview the fixtures."}</Text></p>}
    <p className="text-xs"><Text>{"Round-robin matches only. Knockouts are additional. Final dates depend on pitches and playing sessions."}</Text></p>
   </section>}
   <button type="submit" className="button self-start" disabled={pending || !workload}>{pending ? <Text>{"Generating…"}</Text> : <Text>{"Confirm structure & generate fixtures"}</Text>}</button>
  </>;
        }}</LeagueSetupFields>
 {state.error && <p role="alert" className="text-sm text-red-600"><Text>{state.error}</Text></p>}
 </form>;
}
