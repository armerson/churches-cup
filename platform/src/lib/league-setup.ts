export type LeagueSetup = {
    kind: "single" | "groups" | "divisions";
    count: number;
    names: string[];
};
export const DEFAULT_LEAGUE_SETUP: LeagueSetup = { kind: "single", count: 1, names: ["A"] };
export function parseLeagueSetup(form: FormData): {
    data: LeagueSetup;
    error: null;
} | {
    error: string;
    data?: never;
} {
    const kind = String(form.get("leagueKind") ?? "single");
    if (!["single", "groups", "divisions"].includes(kind))
        return { error: "Choose one league, multiple groups or divisions." };
    const count = kind === "single" ? 1 : Number(form.get("leagueCount") ?? "2");
    if (!Number.isInteger(count) || count < 1 || count > 26 || (kind !== "single" && count < 2))
        return { error: "Choose between 2 and 26 groups or divisions, or select one league." };
    const raw = String(form.get("leagueNames") ?? "").trim();
    const names = raw ? raw.split(/\r?\n/).map(n => n.trim()).filter(Boolean) : Array.from({ length: count }, (_, i) => kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i));
    if (names.length !== count || names.some(n => n.length > 60) || new Set(names.map(n => n.toLocaleLowerCase("en"))).size !== count)
        return { error: "Enter one unique name per group or division, up to 60 characters each." };
    return { error: null, data: { kind: kind as LeagueSetup["kind"], count, names } };
}
export function readLeagueSetup(settings: unknown): LeagueSetup {
    const setup = settings && typeof settings === "object" && "leagueSetup" in settings ? settings.leagueSetup : null;
    if (!setup || typeof setup !== "object")
        return DEFAULT_LEAGUE_SETUP;
    const s = setup as Partial<LeagueSetup>, f = new FormData();
    f.set("leagueKind", s.kind ?? "single");
    f.set("leagueCount", String(s.count ?? 1));
    f.set("leagueNames", Array.isArray(s.names) ? s.names.join("\n") : "");
    const parsed = parseLeagueSetup(f);
    return parsed.error !== null ? DEFAULT_LEAGUE_SETUP : parsed.data;
}
export function assignLeagueTeams(ids: string[], setup: LeagueSetup, form: FormData): {
    groups: string[][];
    error: null;
} | {
    error: string;
    groups?: never;
} {
    const groups = Array.from({ length: setup.count }, () => [] as string[]);
    for (const id of ids) {
        const raw = setup.count === 1 ? "0" : String(form.get(`leagueTeam:${id}`) ?? "");
        const index = raw === "" ? NaN : Number(raw);
        if (!Number.isInteger(index) || index < 0 || index >= setup.count)
            return { error: "Choose a group or division for every confirmed team." };
        groups[index].push(id);
    }
    if (groups.some(g => g.length < 2))
        return { error: "Every group or division needs at least two confirmed teams." };
    return { error: null, groups };
}
