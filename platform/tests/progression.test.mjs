import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { BracketsManager } from "brackets-manager";
import { InMemoryDatabase } from "brackets-memory-db";

// Exercise the actual server-only library modules without opening a request
// or database connection. Real role/SQL verification runs separately.
function loadModule(name, dependencies) {
  const exports = {};
  const source = readFileSync(
    new URL(`../src/lib/${name}.ts`, import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  vm.runInNewContext(outputText, {
    exports,
    console,
    require: (name) => {
      if (name === "server-only") return {};
      assert(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}
const fixtureLibrary = loadModule("fixtures", { "./supabase/server": {} });
const { allGroupsComplete } = loadModule("progression", {
  "./fixtures": fixtureLibrary,
});
const confirmed = { score1: 0, score2: 0, status: "confirmed" };
function group(label = "A") {
  return [
    [1, 2],
    [1, 3],
    [1, 4],
    [2, 3],
    [2, 4],
    [3, 4],
  ].map(([a, b], index) => ({
    id: `${label}-${index}`,
    groupLabel: label,
    isKnockout: false,
    team1RegistrationId: `${label}${a}`,
    team2RegistrationId: `${label}${b}`,
    team1Name: `${label} team ${a}`,
    team2Name: `${label} team ${b}`,
    score: null,
  }));
}
function complete(label = "A") {
  return group(label).map((f) => ({ ...f, score: { ...confirmed } }));
}

test("one confirmed game cannot finish a four-team group", () => {
  const fixtures = group();
  fixtures[0].score = { ...confirmed };
  assert.equal(allGroupsComplete(fixtures), false);
});
test("every group game must be confirmed before knockout seeding", () => {
  const fixtures = [...complete("A"), ...complete("B")];
  fixtures.at(-1).score = null;
  assert.equal(allGroupsComplete(fixtures), false);
  fixtures.at(-1).score = { ...confirmed };
  assert.equal(allGroupsComplete(fixtures), true);
});
for (const status of ["pending", "disputed"]) {
  test(`${status} results do not finish a group`, () => {
    const fixtures = complete();
    fixtures[0].score.status = status;
    assert.equal(allGroupsComplete(fixtures), false);
  });
}
test("missing and duplicate round-robin fixtures cannot seed a knockout", () => {
  assert.equal(allGroupsComplete(complete().slice(1)), false);
  const duplicate = complete();
  duplicate[5] = { ...duplicate[0], id: "duplicate" };
  assert.equal(allGroupsComplete(duplicate), false);
});
test("unresolved opponents and incomplete scores cannot finish a group", () => {
  const fixtures = complete();
  fixtures[0].team1RegistrationId = null;
  assert.equal(allGroupsComplete(fixtures), false);
  const missingScore = complete();
  missingScore[0].score.score1 = null;
  assert.equal(allGroupsComplete(missingScore), false);
});
test("valid two-team groups and confirmed draws are supported", () => {
  assert.equal(allGroupsComplete([complete()[0]]), true);
  assert.equal(allGroupsComplete(complete()), true);
  assert.equal(allGroupsComplete([]), false);
});
test("knockout fixtures never affect group completion", () => {
  assert.equal(
    allGroupsComplete([
      ...complete(),
      { ...group()[0], id: "knockout", isKnockout: true },
    ]),
    true,
  );
});

function reader({ signedIn = false, backend = false } = {}) {
  let selected = "";
  const row = {
    id: "fixture",
    competition_id: "cup",
    competition: { name: "Cup" },
    bracket_match_id: null,
    group_label: "A",
    round: "Round 1",
    pitch_id: "pitch",
    scheduled_at: null,
    team1: { id: "entry", team_id: "team", team: { name: "Team" } },
    team2: null,
    pitch: backend ? undefined : { name: "Pitch 1", colour: "blue" },
    scores: [
      {
        ...confirmed,
        submitted_by: "private-user",
        dispute_note: "Private note",
        scorers1: [],
        scorers2: [],
      },
    ],
  };
  const query = {
    select(value) {
      selected = value;
      return query;
    },
    eq() {
      return query;
    },
    order() {
      return query;
    },
    overrideTypes() {
      return query;
    },
    then(resolve) {
      // Reproduce the real backend role's missing pitch-table grant.
      const error =
        backend && selected.includes("pitch:pitches")
          ? { code: "42501" }
          : null;
      return Promise.resolve({ data: error ? null : [row], error }).then(
        resolve,
      );
    },
  };
  const client = {
    from: () => query,
    rpc: async (name, args) => { assert.equal(name, "get_fixture_scorers"); assert.equal(args.p_fixture_ids[0], "fixture"); return {data:[{fixture_id:"fixture", scorers1:["Alex"], scorers2:[]}], error:null}; },
    ...(!backend
      ? {
          auth: {
            getUser: async () => ({
              data: { user: signedIn ? { id: "manager" } : null },
            }),
          },
        }
      : {}),
  };
  const fixtureReader = loadModule("fixtures", {
    "./supabase/server": { createClient: async () => client },
  });
  return { fixtureReader, client, selection: () => selected };
}
test("bracket reads work without permission to read pitch labels", async () => {
  const { fixtureReader, client, selection } = reader({ backend: true });
  const fixtures = await fixtureReader.getFixtures("tournament", client);
  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].pitchName, null);
  assert.equal(selection().includes("pitch:pitches"), false);
});
test("public reads omit internal score identities and dispute notes", async () => {
  const { fixtureReader, selection } = reader();
  const [fixture] = await fixtureReader.getFixtures("tournament");
  assert.equal(fixture.score.submittedBy, null);
  assert.equal(fixture.score.disputeNote, null);
  assert.equal(selection().includes("scorers1"), false);
  assert.equal(fixture.score.scorers1[0], "Alex");
  assert.equal(selection().includes("submitted_by"), false);
  assert.equal(selection().includes("dispute_note"), false);
  assert.equal(fixture.pitchName, "Pitch 1");
});
test("signed-in display reads retain pitch labels and existing score metadata", async () => {
  const { fixtureReader } = reader({ signedIn: true });
  const [fixture] = await fixtureReader.getFixtures("tournament");
  assert.equal(fixture.pitchName, "Pitch 1");
  assert.equal(fixture.score.disputeNote, "Private note");
});

test("home-and-away leagues wait for the second leg", async () => {
  const scheduling = loadModule("scheduling", {
    "./tournament-schedule": loadModule("tournament-schedule", {}),
    "brackets-manager": { BracketsManager },
    "brackets-memory-db": { InMemoryDatabase },
  });
  const generated = await scheduling.generateRoundRobinFixtures(
    "A",
    ["A1", "A2", "A3", "A4"],
    2,
  );
  assert.equal(generated.length, 12);
  const fixtures = generated.map((fixture, index) => ({
    ...fixture,
    id: `league-${index}`,
    isKnockout: false,
    team1Name: fixture.team1RegistrationId,
    team2Name: fixture.team2RegistrationId,
    score: index < 6 ? { ...confirmed } : null,
  }));
  assert.equal(allGroupsComplete(fixtures), false);
  assert.equal(
    allGroupsComplete(
      fixtures.map((fixture) => ({ ...fixture, score: { ...confirmed } })),
    ),
    true,
  );
});

test("junior scorer leaderboard uses first names without merging different players or changing saved names", () => {
  const { getTopScorers } = loadModule("progression", { "./fixtures": fixtureLibrary });
  const junior = { isJunior: true, score: { status: "confirmed", scorers1: ["Alex One", "Alex One", "Alex Two"], scorers2: [] } };
  const open = { isJunior: false, score: { status: "confirmed", scorers1: ["Alex One"], scorers2: [] } };
  const rows = getTopScorers([junior, open]);
  assert.equal(rows.filter((r) => r.name === "Alex").length, 2);
  assert.equal(rows.find((r) => r.name === "Alex" && r.goals === 2)?.goals, 2);
  assert.equal(rows.find((r) => r.name === "Alex One")?.goals, 1);
  assert.equal(junior.score.scorers1[0], "Alex One");
});

test("protected first-name arrays keep equally named juniors separate using opaque IDs", () => {
  const {getTopScorers}=loadModule("progression", {"./fixtures":fixtureLibrary});
  const fixture={isJunior:true,score:{status:"confirmed",scorers1:["Alex","Alex","Alex"],scorers2:[],scorerIds1:["opaque-one","opaque-one","opaque-two"]}};
  const rows=getTopScorers([fixture]);assert.equal(rows.length,2);assert.equal(rows[0].goals,2);assert.equal(rows[1].goals,1);assert.equal(rows[0].name,"Alex");
});
