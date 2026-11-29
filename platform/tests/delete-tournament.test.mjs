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
    { exports, Date, Intl, FormData, console, Promise, require: (name) => deps[name] ?? {} },
  );
  return exports;
}

function setup({ status = "draft", registrations = [], admin = true, deleteRows = [{ id: "t1" }] } = {}) {
  const deletes = [];
  const tournament = { id: "t1", name: "Summer Cup", status };
  const from = (table) => {
    const q = {
      filters: [],
      select() { return q; },
      eq(col, val) { q.filters.push([col, val]); return q; },
      in(col, val) { q.filters.push([col, val]); return q; },
      delete() { q.deleting = true; return q; },
      then(resolve) {
        if (q.deleting) {
          deletes.push({ table, filters: q.filters });
          return resolve({ data: table === "tournaments" ? deleteRows : [], error: null });
        }
        return resolve({ data: table === "registrations" ? registrations : [], error: null });
      },
    };
    return q;
  };
  const actions = load("app/orgs/[orgSlug]/admin/actions.ts", {
    "next/navigation": { redirect: (to) => { throw new Error(`redirect:${to}`); } },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/orgs": { isOrgAdmin: async () => admin },
    "@/lib/tournaments": { getTournamentBySlug: async () => tournament },
    "@/lib/supabase/server": { createClient: async () => ({ from }) },
  });
  return { actions, deletes };
}
const confirm = (name = "Summer Cup") => {
  const f = new FormData();
  f.set("confirmName", name);
  return f;
};

test("a draft with only preview test teams is deleted, along with those test teams", async () => {
  const { actions, deletes } = setup({ registrations: [{ team_id: "test1", teams: { is_test: true } }] });
  await assert.rejects(actions.deleteDraftTournament("t1", "org", "summer-cup", { error: null }, confirm()), /redirect:\/orgs\/org\/admin/);
  assert.deepEqual(deletes.map((d) => d.table), ["tournaments", "teams"]);
  assert.ok(JSON.stringify(deletes[1].filters).includes('"is_test",true'), "only test teams are removed");
});

test("published tournaments, real entries, a wrong name or no permission never delete anything", async () => {
  for (const [opts, name, message] of [
    [{ status: "registration_open" }, "Summer Cup", /Only a draft/],
    [{ registrations: [{ team_id: "real", teams: { is_test: false } }] }, "Summer Cup", /Real teams/],
    [{}, "summer cup", /exactly/],
    [{ admin: false }, "Summer Cup", /permission/],
  ]) {
    const { actions, deletes } = setup(opts);
    const result = await actions.deleteDraftTournament("t1", "org", "summer-cup", { error: null }, confirm(name));
    assert.match(result.error, message);
    assert.equal(deletes.length, 0, String(message));
  }
});

test("a delete the database silently refused is reported, not treated as done", async () => {
  const { actions, deletes } = setup({ deleteRows: [] });
  const result = await actions.deleteDraftTournament("t1", "org", "summer-cup", { error: null }, confirm());
  assert.match(result.error, /Could not delete/);
  assert.deepEqual(deletes.map((d) => d.table), ["tournaments"]);
});
