export type LeagueSetup = {
    kind: "undecided" | "single" | "groups" | "divisions";
    count: number;
    names: string[];
    status?: "provisional" | "confirmed";
};
export const DEFAULT_LEAGUE_SETUP: LeagueSetup = { kind: "undecided", count: 0, names: [], status: "provisional" };
export function parseLeagueSetup(form: FormData): {
    data: LeagueSetup;
    error: null;
} | {
    error: string;
    data?: never;
} {
    const kind = String(form.get("leagueKind") ?? "undecided");
    if (kind === "undecided")
        return { error: null, data: { kind: "undecided", count: 0, names: [], status: "provisional" } };
    if (!["single", "groups", "divisions"].includes(kind))
        return { error: "Choose one league, multiple groups or divisions." };
    const count = kind === "single" ? 1 : Number(form.get("leagueCount") ?? "2");
    if (!Number.isInteger(count) || count < 1 || count > 26 || (kind !== "single" && count < 2))
        return { error: "Choose between 2 and 26 groups or divisions, or select one league." };
    const raw = String(form.get("leagueNames") ?? "").trim();
    const names = raw ? raw.split(/\r?\n/).map(n => n.trim()).filter(Boolean) : Array.from({ length: count }, (_, i) => kind === "divisions" ? `Division ${i + 1}` : String.fromCharCode(65 + i));
    if (names.length !== count || names.some(n => n.length > 60) || new Set(names.map(n => n.toLocaleLowerCase("en"))).size !== count)
        return { error: "Enter one unique name per group or division, up to 60 characters each." };
    return { error: null, data: { kind: kind as LeagueSetup["kind"], count, names, status: "provisional" } };
}
export function readLeagueSetup(settings: unknown): LeagueSetup {
    const setup = settings && typeof settings === "object" && "leagueSetup" in settings ? settings.leagueSetup : null;
    if (!setup || typeof setup !== "object")
        return DEFAULT_LEAGUE_SETUP;
    const s = setup as Partial<LeagueSetup>, f = new FormData();
    f.set("leagueKind", s.kind ?? "undecided");
    f.set("leagueCount", String(s.count ?? 1));
    f.set("leagueNames", Array.isArray(s.names) ? s.names.join("\n") : "");
    const parsed = parseLeagueSetup(f);
    return parsed.error !== null ? DEFAULT_LEAGUE_SETUP : { ...parsed.data, status: s.status === "confirmed" ? "confirmed" : s.status === "provisional" ? "provisional" : undefined };
}
export function assignLeagueTeams(ids: string[], setup: LeagueSetup, form: FormData): {
    groups: string[][];
    error: null;
} | {
    error: string;
    groups?: never;
} {
    if (setup.kind === "undecided")
        return { error: "Choose a competition structure after reviewing the confirmed teams." };
    const groups = Array.from({ length: setup.count }, () => [] as string[]);
    for (const [teamIndex, id] of ids.entries()) {
        const balanced = setup.kind !== "divisions" && form.get("leagueAllocation") === "balanced";
        const raw = setup.count === 1 ? "0" : balanced ? String(teamIndex % setup.count) : String(form.get(`leagueTeam:${id}`) ?? "");
        const index = raw === "" ? NaN : Number(raw);
        if (!Number.isInteger(index) || index < 0 || index >= setup.count)
            return { error: "Choose a group or division for every confirmed team." };
        groups[index].push(id);
    }
    if (groups.some(g => g.length < 2))
        return { error: "Every group or division needs at least two confirmed teams." };
    return { error: null, groups };
}
export type LeagueWorkload = {
    sizes: number[];
    matches: number;
    minGamesPerTeam: number;
    maxGamesPerTeam: number;
};
export function leagueWorkload(sizes: number[], legs: 1 | 2 = 1): LeagueWorkload | null {
    if (!sizes.length || sizes.some(n => !Number.isInteger(n) || n < 2) || (legs !== 1 && legs !== 2))
        return null;
    const games = sizes.map(n => (n - 1) * legs);
    return { sizes, matches: sizes.reduce((n, size) => n + size * (size - 1) / 2 * legs, 0), minGamesPerTeam: Math.min(...games), maxGamesPerTeam: Math.max(...games) };
}
export function suggestLeagueStructures(teamCount: number, legs: 1 | 2 = 1): (LeagueWorkload & {
    count: number;
})[] {
    if (!Number.isInteger(teamCount) || teamCount < 2)
        return [];
    const max = Math.min(26, Math.floor(teamCount / 2));
    const counts = [...new Set([1, Math.max(2, Math.ceil(teamCount / 6)), Math.max(2, Math.ceil(teamCount / 4))])].filter(n => n <= max);
    return counts.map(count => { const sizes = Array.from({ length: count }, (_, i) => Math.floor(teamCount / count) + (i < teamCount % count ? 1 : 0)); return { ...leagueWorkload(sizes, legs)!, count }; });
}
