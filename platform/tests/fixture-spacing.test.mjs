import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { BracketsManager } from "brackets-manager";
import { InMemoryDatabase } from "brackets-memory-db";
const timing = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/tournament-schedule.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: timing, Date, Intl });
const engine = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/scheduling.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: engine, Date, console, require: (name) => ({ "./tournament-schedule": timing, "brackets-manager": { BracketsManager }, "brackets-memory-db": { InMemoryDatabase } })[name] ?? {} });
const start = new Date("2027-06-12T09:00:00Z");
function assertSafe(input, rows, length, gap, rest, existing = []) {
  assert.equal(new Set(rows.map((r) => r.id)).size, input.length);
  const placed = [...existing, ...rows.map((row) => ({ ...input.find((f) => f.id === row.id), ...row }))];
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const [a, b] = [placed[i], placed[j]].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
    const free = (Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt)) / 60000 - a.durationMinutes;
    if (a.pitchId === b.pitchId) assert(free >= gap, `Pitch conflict ${a.id}/${b.id}: ${free}`);
    const teamsA = [a.team1RegistrationId, a.team2RegistrationId].filter(Boolean);
    if ([b.team1RegistrationId, b.team2RegistrationId].some((t) => t && teamsA.includes(t))) assert(free >= rest, `Team rest ${a.id}/${b.id}: ${free}`);
  }
  assert(rows.every((r) => r.durationMinutes === length));
}
test("actual round robins with 2–9 teams never give a team consecutive slots", async () => {
  for (let n = 2; n <= 9; n++) for (const legs of [1, 2]) {
    const fixtures = (await engine.generateRoundRobinFixtures("A", Array.from({ length: n }, (_, i) => `t${i}`), legs)).map((f, i) => ({ ...f, id: `f${i}` }));
    const rows = engine.scheduleGroupFixtures(fixtures, { A: "p1" }, start, 20, 5, { restMinutes: 20 });
    assertSafe(fixtures, rows, 20, 5, 20);
  }
});
test("shared pitches interleave groups while disjoint pitches run in parallel", () => {
  const fixtures = ["A", "B"].flatMap((groupLabel) => [
    { id: `${groupLabel}1`, groupLabel, round: "round-1", team1RegistrationId: `${groupLabel}a`, team2RegistrationId: `${groupLabel}b` },
    { id: `${groupLabel}2`, groupLabel, round: "round-2", team1RegistrationId: `${groupLabel}a`, team2RegistrationId: `${groupLabel}c` },
  ]);
  const shared = engine.scheduleGroupFixtures(fixtures, { A: "p1", B: "p1" }, start, 20, 5);
  assertSafe(fixtures, shared, 20, 5, 20);
  assert.deepEqual(Array.from(shared, (f) => f.id), ["A1", "B1", "A2", "B2"]);
  const parallel = engine.scheduleGroupFixtures(fixtures, { A: "p1", B: "p2" }, start, 20, 5);
  assert.equal(parallel.filter((r) => r.scheduledAt === start.toISOString()).length, 2);
  assertSafe(fixtures, parallel, 20, 5, 20);
});
test("cross-pitch team conflicts and previously scheduled competitions reserve recovery time", () => {
  const input = [{ id: "new", groupLabel: "B", team1RegistrationId: "t1", team2RegistrationId: "t3" }];
  const existing = [{ id: "old", pitchId: "p1", scheduledAt: start.toISOString(), durationMinutes: 20, team1RegistrationId: "t1", team2RegistrationId: "t2" }];
  const rows = engine.scheduleGroupFixtures(input, { B: "p2" }, start, 20, 5, { restMinutes: 30, existingFixtures: existing });
  assertSafe(input, rows, 20, 5, 30, existing);
  assert.equal(rows[0].scheduledAt, "2027-06-12T09:50:00.000Z");
  assert.equal(existing[0].scheduledAt, start.toISOString());
});
test("knockout rounds wait for all feeder games and recovery even with TBD teams and excess pitches", () => {
  const input = [
    ...Array.from({ length: 4 }, (_, i) => ({ id: `q${i}`, competitionId: "cup", bracketMatchId: i, round: "Quarter-final" })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `s${i}`, competitionId: "cup", bracketMatchId: 4 + i, round: "Semi-final" })),
    { id: "final", competitionId: "cup", bracketMatchId: 6, round: "Final" },
  ];
  const rows = engine.scheduleKnockoutFixtures(input, ["cup"], ["p1", "p2", "p3", "p4"], start, 20, 5, { restMinutes: 20 });
  assert.equal(rows.find((r) => r.id === "s0").scheduledAt, "2027-06-12T09:50:00.000Z");
  assert.equal(rows.find((r) => r.id === "final").scheduledAt, "2027-06-12T10:40:00.000Z");
  assertSafe(input, rows, 20, 5, 20);
});
test("adding Shield respects pitch bookings left by Cup without moving Cup", () => {
  const input = [{ id: "shield", competitionId: "shield", round: "Final", bracketMatchId: 0, team1RegistrationId: "t1" }];
  const booked = [{ id: "cup", competitionId: "cup", pitchId: "p1", scheduledAt: start.toISOString(), durationMinutes: 20, team1RegistrationId: "t1" }];
  const rows = engine.scheduleKnockoutFixtures(input, ["shield"], ["p1", "p2"], start, 20, 5, { restMinutes: 20, existingFixtures: booked, notBefore: new Date("2027-06-12T10:00:00Z") });
  assertSafe(input, rows, 20, 5, 20, booked);
  assert(Date.parse(rows[0].scheduledAt) >= Date.parse("2027-06-12T10:00:00Z"));
});
test("league rounds and re-scheduling selected fixtures preserve rest without reserving their obsolete times", () => {
  const input = [1, 2].map((n) => ({ id: `f${n}`, round: `round-${n}`, team1RegistrationId: "a", team2RegistrationId: "b" }));
  const rows = engine.scheduleLeagueFixtures(input, ["p1"], start, 7, 20, 5, { restMinutes: 20, existingFixtures: input.map((f) => ({ ...f, pitchId: "p1", durationMinutes: 20, scheduledAt: start.toISOString() })) });
  assert.equal(rows[0].scheduledAt, start.toISOString());
  assert.equal(rows[1].scheduledAt, "2027-06-19T09:00:00.000Z");
  assertSafe(input, rows, 20, 5, 20);
});
test("unsafe timing values and unknown booked match lengths are rejected before writing", () => {
  const input = [{ id: "a", groupLabel: "A" }];
  for (const restMinutes of [-1, 1.5, Infinity]) assert.throws(() => engine.scheduleGroupFixtures(input, { A: "p1" }, start, 20, 5, { restMinutes }));
  assert.throws(() => engine.scheduleGroupFixtures(input, { A: "p1" }, start, 20, 5, { existingFixtures: [{ id: "old", pitchId: "p1", scheduledAt: start.toISOString(), durationMinutes: null }] }), /match lengths/);
});
test("manual edits reject overlapping pitches, insufficient recovery and missing lengths", () => {
  const existing = [{ id: "old", pitchId: "p1", scheduledAt: start.toISOString(), durationMinutes: 20, team1RegistrationId: "a" }];
  const proposed = { id: "new", pitchId: "p2", scheduledAt: "2027-06-12T09:25:00Z", durationMinutes: 20, team1RegistrationId: "a" };
  assert.match(engine.scheduleConflict(proposed, existing, 5, 20), /rest/);
  assert.match(engine.scheduleConflict({ ...proposed, pitchId: "p1", scheduledAt: "2027-06-12T09:10:00Z" }, existing, 5, 20), /pitch/);
  assert.equal(engine.scheduleConflict({ ...proposed, scheduledAt: "2027-06-12T09:40:00Z" }, existing, 5, 20), null);
  assert.match(engine.scheduleConflict({ ...proposed, durationMinutes: null }, existing, 5, 20), /match length/);
  assert.equal(engine.scheduleConflict({ ...proposed, scheduledAt: null }, existing, 5, 20), null);
});

test("weekly league kickoff stays at local 10:00 across a DST change", () => {
  const fixtures = [1, 2].map((n) => ({ id: `f${n}`, round: `round-${n}`, team1RegistrationId: "a" }));
  const rows = engine.scheduleLeagueFixtures(fixtures, ["p1"], new Date("2027-03-21T09:00:00Z"), 7, 20, 5, { timeZone: "Europe/Madrid" });
  assert.equal(rows[0].scheduledAt, "2027-03-21T09:00:00.000Z");
  assert.equal(rows[1].scheduledAt, "2027-03-28T08:00:00.000Z");
});
test("scheduling server actions reject cross-org access and out-of-window plans before any writes", async () => {
  let allowed = false, writes = 0;
  const tournament = { id: "t1", startsAt: "2027-06-12", endsAt: null, schedule: { ...timing.DEFAULT_SCHEDULE, startTime: "09:00", endTime: "09:30" } };
  const fixtures = [
    { id: "f1", groupLabel: "A", round: "round-1", team1RegistrationId: "a", team2RegistrationId: "b", score: null, scheduledAt: null, durationMinutes: null },
    { id: "f2", groupLabel: "A", round: "round-2", team1RegistrationId: "a", team2RegistrationId: "c", score: null, scheduledAt: null, durationMinutes: null },
  ];
  const actions = {};
  const deps = {
    "@/lib/orgs": { isOrgAdmin: async () => allowed }, "@/lib/scheduling": engine,
    "@/lib/tournament-schedule": timing,
    "@/lib/tournaments": { getTournamentBySlug: async () => tournament, listPitches: async () => [{ id: "p1" }] },
    "@/lib/fixtures": { getFixtures: async () => fixtures },
    "@/lib/supabase/server": { createClient: async () => ({ from: () => ({ update: () => { writes++; return { eq: () => ({ select: () => ({ single: async () => ({ error: null }) }) }) }; } }) }) },
    "next/navigation": { redirect: () => { throw new Error("redirect"); } },
  };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/app/orgs/[orgSlug]/admin/actions.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports: actions, Date, FormData, console, require: (name) => deps[name] ?? {} });
  const form = new FormData();
  for (const [key, value] of Object.entries({ matchMinutes: "20", gapMinutes: "5", restMinutes: "20", startAt: "2027-06-12T09:00", pitch_A: "p1" })) form.set(key, value);
  const run = (id = "t1") => actions.bulkScheduleGroups(id, "org", "cup", {}, form);
  assert.match((await run()).error, /authorised/); assert.equal(writes, 0);
  allowed = true;
  assert.match((await run("other-org-tournament")).error, /authorised/); assert.equal(writes, 0);
  assert.match((await run()).error, /after the planned finish/); assert.equal(writes, 0);
  tournament.schedule.endTime = "12:00";
  form.set("pitch_A", "foreign-pitch"); assert.match((await run()).error, /pitches from this tournament/); assert.equal(writes, 0);
  form.set("pitch_A", "p1");
  await assert.rejects(run(), /redirect/); assert.equal(writes, 2);
});
