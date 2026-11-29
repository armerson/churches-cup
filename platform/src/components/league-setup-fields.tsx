"use client";
import { useState, useSyncExternalStore } from "react";
import { Text, useT } from "./language-provider";
import { DEFAULT_LEAGUE_SETUP, type LeagueSetup } from "@/lib/league-setup";
const listeners = new Set<() => void>();
function subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
function read(key: string) { try {
    return sessionStorage.getItem(key);
}
catch {
    return null;
} }
function write(key: string, value: string) { try {
    sessionStorage.setItem(key, value);
}
catch { } listeners.forEach(fn => fn()); }
export function resetLeagueDraft(orgSlug: string) { write(`new-tournament-league:${orgSlug}`, JSON.stringify(DEFAULT_LEAGUE_SETUP)); }
export function LeagueSetupFields({ initial = DEFAULT_LEAGUE_SETUP, orgSlug, children }: {
    initial?: LeagueSetup;
    orgSlug?: string;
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
            if (["single", "groups", "divisions"].includes(value.kind) && Number.isInteger(value.count) && value.count >= 1 && value.count <= 26 && Array.isArray(value.names) && value.names.every((n: unknown) => typeof n === "string"))
                setup = value;
        }
        catch { }
    }
    function change(p: Partial<LeagueSetup>) { const next = { ...setup, ...p }; changeLocal(next); if (key)
        write(key, JSON.stringify(next)); }
    return <fieldset className="stack league-setup-fields"><legend className="font-semibold"><Text>{"League structure"}</Text></legend>
 <label><Text>{"Structure"}</Text><select aria-label={t("Structure")} name="leagueKind" value={setup.kind} onChange={e => { const kind = e.target.value as LeagueSetup["kind"]; const count = kind === "single" ? 1 : Math.max(2, setup.count); change({ kind, count, names: Array.from({ length: count }, (_, i) => kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i)) }); }}>
 <option value="single"><Text>{"One league"}</Text></option><option value="groups"><Text>{"Multiple groups"}</Text></option><option value="divisions"><Text>{"Named divisions"}</Text></option></select></label>
 {setup.kind !== "single" && <><label><Text>{"Number of groups or divisions"}</Text><input name="leagueCount" type="number" min={2} max={26} value={setup.count} onChange={e => { const count = Math.min(26, Math.max(0, Number(e.target.value) || 0)); change({ count, names: Array.from({ length: count }, (_, i) => setup.names[i] ?? (setup.kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i))) }); }}/></label>
 <label><Text>{"Names, one per line"}</Text><textarea aria-label={t("Names, one per line")} name="leagueNames" rows={Math.min(6, setup.count)} value={setup.names.join("\n")} onChange={e => change({ names: e.target.value.split("\n") })}/></label><p className="text-xs muted"><Text>{"Each group or division has its own fixtures and standings. Assign teams before generating fixtures."}</Text></p></>}
 {setup.kind === "single" && <><input type="hidden" name="leagueCount" value="1"/><input type="hidden" name="leagueNames" value={setup.names[0] ?? "A"}/></>}
 {children?.(setup)}
 </fieldset>;
}
