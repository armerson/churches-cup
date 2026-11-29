"use client";
import { useState, useSyncExternalStore } from "react";
import { Text, useT } from "./language-provider";
import { DEFAULT_LEAGUE_SETUP, suggestLeagueStructures, type LeagueSetup } from "@/lib/league-setup";
const listeners = new Set<() => void>();
function subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
function read(key: string) {
    try {
        return sessionStorage.getItem(key);
    }
    catch {
        return null;
    }
}
function write(key: string, value: string) {
    try {
        sessionStorage.setItem(key, value);
    }
    catch { }
    listeners.forEach(fn => fn());
}
export function resetLeagueDraft(orgSlug: string) { write(`new-tournament-league:${orgSlug}`, JSON.stringify(DEFAULT_LEAGUE_SETUP)); }
export function LeagueSetupFields({ initial = DEFAULT_LEAGUE_SETUP, orgSlug, confirmedTeamCount, legs = 1, children }: {
    initial?: LeagueSetup;
    orgSlug?: string;
    confirmedTeamCount?: number;
    legs?: 1 | 2;
    children?: (setup: LeagueSetup) => React.ReactNode;
}) {
    const t = useT();
    const key = orgSlug ? `new-tournament-league:${orgSlug}` : "";
    const saved = useSyncExternalStore(subscribe, () => key ? read(key) : null, () => null);
    const [localSetup, changeLocal] = useState(initial);
    let setup = localSetup;
    if (saved) {
        try {
            const value = JSON.parse(saved);
            if (["undecided", "single", "groups", "divisions"].includes(value.kind) && Number.isInteger(value.count) && value.count >= 0 && value.count <= 26 && Array.isArray(value.names) && value.names.every((n: unknown) => typeof n === "string"))
                setup = value;
        }
        catch { }
    }
    function change(p: Partial<LeagueSetup>) {
        const next = { ...setup, ...p };
        changeLocal(next);
        if (key)
            write(key, JSON.stringify(next));
    }
    return <fieldset className="stack league-setup-fields"><legend className="font-semibold"><Text>{"League structure"}</Text></legend>
 <label><Text>{"Structure"}</Text><select aria-label={t("Structure")} name="leagueKind" value={setup.kind} onChange={e => { const kind = e.target.value as LeagueSetup["kind"]; const count = kind === "undecided" ? 0 : kind === "single" ? 1 : Math.max(2, setup.count); change({ kind, count, names: Array.from({ length: count }, (_, i) => kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i)) }); }}>
 <option value="undecided"><Text>{"Decide after registration"}</Text></option><option value="single"><Text>{"One league"}</Text></option><option value="groups"><Text>{"Multiple groups"}</Text></option><option value="divisions"><Text>{"Named divisions"}</Text></option></select></label>
 {(setup.kind === "groups" || setup.kind === "divisions") && <><label><Text>{"Number of groups or divisions"}</Text><input name="leagueCount" type="number" min={2} max={26} value={setup.count} onChange={e => { const count = Math.min(26, Math.max(0, Number(e.target.value) || 0)); change({ count, names: Array.from({ length: count }, (_, i) => setup.names[i] ?? (setup.kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i))) }); }}/></label>
 <label><Text>{"Names, one per line"}</Text><textarea aria-label={t("Names, one per line")} name="leagueNames" rows={Math.min(6, setup.count)} value={setup.names.join("\n")} onChange={e => change({ names: e.target.value.split("\n") })}/></label><p className="text-xs muted"><Text>{"Each group or division has its own fixtures and standings. Assign teams before generating fixtures."}</Text></p></>}
 {orgSlug && setup.kind !== "undecided" && <p className="text-xs muted"><Text>{"This is a provisional choice. You can finalise it after registration, before generating fixtures."}</Text></p>}
 {setup.kind === "undecided" && <p className="notice text-sm"><Text>{"Competition structure to be confirmed. Open registration first, then choose a format once team numbers are known."}</Text></p>}
 {confirmedTeamCount !== undefined && <section className="stack" aria-label={t("Format suggestions")}>
 <h3><Text values={[confirmedTeamCount]}>{"Plan with {0} confirmed teams"}</Text></h3>
 {confirmedTeamCount < 2 ? <p className="text-sm muted"><Text>{"Format suggestions appear once at least two teams are confirmed."}</Text></p> : <>
 <p className="text-sm muted"><Text>{"These are possible formats, not an automatic draw. Choose based on pitch availability, playing time and games per team. Assign ability-based divisions yourself."}</Text></p>
 <div className="format-suggestions">{suggestLeagueStructures(confirmedTeamCount, legs).map(option => <button className="format-suggestion" type="button" aria-pressed={setup.kind !== "undecided" && setup.count === option.count} key={option.count} onClick={() => change({ kind: option.count === 1 ? "single" : setup.kind === "divisions" ? "divisions" : "groups", count: option.count, names: Array.from({ length: option.count }, (_, i) => setup.kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i)) })}>
 <strong><Text values={[option.count]}>{option.count === 1 ? "One league" : "{0} groups or divisions"}</Text></strong>
 <span><Text values={[option.sizes.join(" / ")]}>{"Teams: {0}"}</Text></span>
 <span><Text values={[option.matches]}>{"{0} matches"}</Text></span>
 <span><Text values={[option.minGamesPerTeam === option.maxGamesPerTeam ? option.minGamesPerTeam : `${option.minGamesPerTeam}–${option.maxGamesPerTeam}`]}>{"{0} games per team"}</Text></span>
 </button>)}</div>
 </>}
 </section>}
 {setup.kind === "single" && <><input type="hidden" name="leagueCount" value="1"/><input type="hidden" name="leagueNames" value={setup.names[0] ?? "A"}/></>}
 {children?.(setup)}
 </fieldset>;
}
