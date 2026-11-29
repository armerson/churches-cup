import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

function load(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports, Date, Intl, console, require: (name) => deps[name] ?? {} },
  );
  return exports;
}
const timing = load("lib/tournament-schedule.ts");
const scheduling = load("lib/scheduling.ts", { "./tournament-schedule": timing });
const engine = load("lib/session-scheduler.ts", { "./tournament-schedule": timing, "./scheduling": scheduling });
const plain = (v) => JSON.parse(JSON.stringify(v));

const tue = { id: "tue", sessionDate: null, weekday: 2, startTime: "19:00", endTime: "21:00", pitchIds: ["p1"] };
const thu = { id: "thu", sessionDate: null, weekday: 4, startTime: "19:00", endTime: "21:00", pitchIds: ["p1"] };
const base = {
  matchMinutes: 50, gapMinutes: 10, restMinutes: 30, maxMatchesPerTeamPerWindow: 1,
  mode: "flexible", allowedSessionIds: [], groupSessions: {}, existingFixtures: [], notBefore: null,
};
const local = (iso) => timing.formatUKDateTime(iso, "Europe/London");

test("weekly sessions repeat on their weekday across the season, skipping excluded dates", () => {
  // Sept 2027: Tuesdays 7, 14, 21, 28; Thursdays 2, 9, 16, 23, 30.
  const w = engine.expandSessions([tue, thu], "2027-09-01", "2027-09-30", "Europe/London", ["2027-09-14"]);
  assert.deepEqual(plain(w.map((x) => `${x.sessionId}:${x.date}`)),
    ["thu:2027-09-02", "tue:2027-09-07", "thu:2027-09-09", "thu:2027-09-16", "tue:2027-09-21", "thu:2027-09-23", "tue:2027-09-28", "thu:2027-09-30"]);
  assert.equal(local(new Date(w[0].start).toISOString()), "2027-09-02T19:00"); // BST handled
});

test("dated (multi-day) sessions are used on their own dates", () => {
  const days = [
    { id: "d2", sessionDate: "2027-06-13", weekday: null, startTime: "10:00", endTime: "16:00", pitchIds: ["p1"] },
    { id: "d1", sessionDate: "2027-06-12", weekday: null, startTime: "09:00", endTime: "17:00", pitchIds: ["p1"] },
  ];
  assert.deepEqual(plain(engine.expandSessions(days, null, null, "Europe/London").map((x) => x.date)), ["2027-06-12", "2027-06-13"]);
});

// A 4-team round robin: 3 rounds of 2 matches.
function league(group = "A", ids = ["a", "b", "c", "d"], competitionId = "league") {
  const [a, b, c, d] = ids;
  const pairs = [[1, a, b], [1, c, d], [2, a, c], [2, b, d], [3, a, d], [3, b, c]];
  return pairs.map(([round, t1, t2], i) => ({
    id: `${group}${i}`, round: `group-round-${round}`, groupLabel: group, competitionId,
    team1RegistrationId: t1, team2RegistrationId: t2, isKnockout: false, bracketMatchId: null,
  }));
}

test("with one game per team per night, a weekly league plays one round per night in order", () => {
  const windows = engine.expandSessions([{ ...tue, pitchIds: ["p1", "p2"] }], "2027-09-01", "2027-09-30", "Europe/London");
  const r = engine.scheduleAcrossSessions(league(), windows, base);
  assert.equal(r.unscheduled.length, 0);
  const byRound = {};
  for (const s of r.scheduled) {
    const f = league().find((x) => x.id === s.id);
    (byRound[f.round] ??= new Set()).add(local(s.scheduledAt).slice(0, 10));
  }
  assert.deepEqual(plain(Object.values(byRound).map((d) => [...d])), [["2027-09-07"], ["2027-09-14"], ["2027-09-21"]]);
});

test("fixed group nights keep each group on its own night", () => {
  const windows = engine.expandSessions([tue, thu], "2027-09-01", "2027-09-30", "Europe/London");
  const fixtures = [...league("A", ["a", "b", "c", "d"]), ...league("B", ["e", "f", "g", "h"])];
  const r = engine.scheduleAcrossSessions(fixtures, windows, { ...base, mode: "fixed", groupSessions: { A: "tue", B: "thu" } });
  assert.equal(r.unscheduled.length, 0);
  for (const s of r.scheduled) {
    const day = new Date(s.scheduledAt).getUTCDay();
    assert.equal(day, s.id.startsWith("A") ? 2 : 4, s.id);
  }
});

test("rotating group nights alternate each group between nights round by round", () => {
  const windows = engine.expandSessions([tue, thu], "2027-09-01", "2027-10-31", "Europe/London");
  const fixtures = [...league("A", ["a", "b", "c", "d"]), ...league("B", ["e", "f", "g", "h"])];
  const r = engine.scheduleAcrossSessions(fixtures, windows, { ...base, mode: "rotating" });
  assert.equal(r.unscheduled.length, 0);
  const night = (id) => new Date(r.scheduled.find((s) => s.id === id).scheduledAt).getUTCDay();
  // Rotation order is sorted session ids: "thu", "tue". Group A starts on
  // Thursday, B on Tuesday, then they swap each round.
  assert.equal(night("A0"), 4); assert.equal(night("A2"), 2); assert.equal(night("A4"), 4);
  assert.equal(night("B0"), 2); assert.equal(night("B2"), 4); assert.equal(night("B4"), 2);
});

test("without a per-night limit, a 1-day window packs games and still respects team recovery", () => {
  const day = engine.expandSessions(
    [{ id: "day", sessionDate: "2027-06-12", weekday: null, startTime: "09:00", endTime: "17:00", pitchIds: ["p1", "p2"] }],
    null, null, "Europe/London");
  const r = engine.scheduleAcrossSessions(league(), day, { ...base, maxMatchesPerTeamPerWindow: null });
  assert.equal(r.unscheduled.length, 0);
  const fixtures = league();
  for (const team of ["a", "b", "c", "d"]) {
    const games = r.scheduled.filter((s) => {
      const f = fixtures.find((x) => x.id === s.id);
      return f.team1RegistrationId === team || f.team2RegistrationId === team;
    }).map((s) => Date.parse(s.scheduledAt)).sort((x, y) => x - y);
    for (let i = 1; i < games.length; i++) assert(games[i] - games[i - 1] >= (50 + 30) * 60_000, `team ${team} rested`);
  }
});

test("knockout rounds wait for the previous round plus recovery, and a stage can be limited to its own night", () => {
  const finalsNight = { id: "finals", sessionDate: "2027-10-05", weekday: null, startTime: "19:00", endTime: "23:00", pitchIds: ["p1"] };
  const windows = engine.expandSessions([tue, finalsNight], "2027-09-01", "2027-10-31", "Europe/London");
  const ko = [
    { id: "sf1", round: "Semi-final", competitionId: "cup", bracketMatchId: 1, isKnockout: true, team1RegistrationId: "a", team2RegistrationId: "b" },
    { id: "sf2", round: "Semi-final", competitionId: "cup", bracketMatchId: 2, isKnockout: true, team1RegistrationId: "c", team2RegistrationId: "d" },
    { id: "f", round: "Final", competitionId: "cup", bracketMatchId: 3, isKnockout: true, team1RegistrationId: null, team2RegistrationId: null },
  ];
  const r = engine.scheduleAcrossSessions(ko, windows, { ...base, allowedSessionIds: ["finals"], maxMatchesPerTeamPerWindow: null });
  assert.equal(r.unscheduled.length, 0);
  const at = (id) => local(r.scheduled.find((s) => s.id === id).scheduledAt);
  // Only the finals night is allowed, even though Tuesdays come first.
  assert.equal(at("sf1"), "2027-10-05T19:00");
  assert.equal(at("sf2"), "2027-10-05T20:00");
  // The final waits for the later semi to finish (20:50) plus 30 minutes'
  // recovery (21:20), so it takes the next slot on the grid: 22:00.
  assert.equal(at("f"), "2027-10-05T22:00");

  // With the night ending at 22:00 there's no slot left, and it says so.
  const short = engine.expandSessions([{ ...finalsNight, endTime: "22:00" }], null, null, "Europe/London");
  const r2 = engine.scheduleAcrossSessions(ko, short, { ...base, maxMatchesPerTeamPerWindow: null });
  assert.equal(r2.scheduled.length, 2);
  assert.match(r2.unscheduled.find((u) => u.id === "f").reason, /No free slot/);
});

test("fixtures that can't fit are reported, and later rounds of the same group are held back", () => {
  const oneNight = engine.expandSessions([tue], "2027-09-01", "2027-09-08", "Europe/London"); // only 7 Sept
  const r = engine.scheduleAcrossSessions(league(), oneNight, base);
  // One pitch, 19:00–21:00: both round-1 games fit (19:00, 20:00).
  assert.equal(r.scheduled.length, 2);
  // Round 2 has no night left (one game per team per night)...
  assert(r.unscheduled.filter((u) => /No free slot/.test(u.reason)).length === 2);
  // ...so round 3 is held back rather than played before round 2.
  assert(r.unscheduled.filter((u) => /earlier round/.test(u.reason)).length === 2);
});

test("manual stages are left alone and invalid settings are rejected", () => {
  assert.equal(engine.scheduleAcrossSessions(league(), [], { ...base, mode: "manual" }).scheduled.length, 0);
  assert.throws(() => engine.scheduleAcrossSessions(league(), [], { ...base, matchMinutes: 0 }), /Match length/);
  assert.throws(() => engine.scheduleAcrossSessions(league(), [], { ...base, maxMatchesPerTeamPerWindow: 0 }), /at least 1/);
});

test("remaining knockout rounds wait for fixed earlier rounds with actual match lengths and recovery", () => {
  const qf={id:"qf",competitionId:"cup",round:"Quarter-final",isKnockout:true,bracketMatchId:0,team1RegistrationId:"a",team2RegistrationId:"b",pitchId:"p1",scheduledAt:"2027-06-12T12:00:00Z",durationMinutes:50};
  const sf={id:"sf",competitionId:"cup",round:"Semi-final",isKnockout:true,bracketMatchId:4,team1RegistrationId:null,team2RegistrationId:null};
  const window={sessionId:"day",date:"2027-06-12",start:Date.parse("2027-06-12T09:00:00Z"),end:Date.parse("2027-06-12T16:00:00Z"),pitchIds:["p2"]};
  const result=engine.scheduleAcrossSessions([sf],[window],{...base,matchMinutes:20,gapMinutes:5,restMinutes:20,existingFixtures:[qf]});
  assert.equal(result.unscheduled.length,0);
  assert(Date.parse(result.scheduled[0].scheduledAt)>=Date.parse(qf.scheduledAt)+70*60000);
  assert.equal(qf.scheduledAt,"2027-06-12T12:00:00Z");
});
test("backfilling a knockout round cannot place it after an existing later round", () => {
  const qf={id:"qf",competitionId:"cup",round:"Quarter-final",isKnockout:true,bracketMatchId:0,team1RegistrationId:null,team2RegistrationId:null};
  const sf={...qf,id:"sf",round:"Semi-final",bracketMatchId:4,pitchId:"p1",scheduledAt:"2027-06-12T10:00:00Z",durationMinutes:20};
  const window={sessionId:"day",date:"2027-06-12",start:Date.parse("2027-06-12T12:00:00Z"),end:Date.parse("2027-06-12T16:00:00Z"),pitchIds:["p2"]};
  const result=engine.scheduleAcrossSessions([qf],[window],{...base,matchMinutes:20,gapMinutes:5,restMinutes:20,existingFixtures:[sf]});
  assert.equal(result.scheduled.length,0);assert.equal(result.unscheduled.length,1);
});
