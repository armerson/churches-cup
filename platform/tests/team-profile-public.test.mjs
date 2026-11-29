import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";
test("public team profiles avoid private owner columns and keep manager edit controls", async () => {
  let user = null, projection;
  const db = { auth: { getUser: async () => ({ data: { user } }) }, rpc: async () => ({ data: 4 }), from: (table) => {
    let columns;
    const query = { select: (value) => { columns = value; if (table === "teams") projection = value; return query; }, eq: () => query,
      maybeSingle: async () => {
        if (table === "teams") return columns.includes("created_by") && !user ? { data: null, error: { code: "42501" } } : { data: { id: "team1", name: "Hope United", ...(user ? { created_by: "owner" } : {}) } };
        if (table === "team_profiles") return { data: { bio: "Football together" } };
        return { data: null };
      } };
    return query;
  } };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/team-profile.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, console, require: (name) => name === "./supabase/server" ? { createClient: async () => db } : {} });
  const publicProfile = await exports.getTeamProfile("team1");
  assert.equal(publicProfile.name, "Hope United"); assert.equal(projection, "id, name"); assert.equal(publicProfile.canEdit, false); assert.equal(publicProfile.followerCount, 4);
  user = { id: "owner" };
  assert.equal((await exports.getTeamProfile("team1")).canEdit, true);
  assert.equal(projection, "id, name, created_by");
  user = { id: "outsider" };
  assert.equal((await exports.getTeamProfile("team1")).canEdit, false);
});
