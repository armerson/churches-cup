import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const exports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL("../src/lib/safe-next.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports, URL, encodeURIComponent },
);
const { safeNextPath, withNext } = exports;

test("a path on this site is kept, including its query", () => {
  assert.equal(safeNextPath("/invite/abc_DEF-123"), "/invite/abc_DEF-123");
  assert.equal(safeNextPath(" /teams/1?tab=x "), "/teams/1?tab=x");
});

test("anything that could leave the site is refused", () => {
  for (const bad of [
    "https://evil.example/", "//evil.example", "/\\evil.example", "\\\\evil.example", "javascript:alert(1)",
    "/a\nb", "", null, undefined, 42, "invite/abc", "/" + "a".repeat(600),
  ]) assert.equal(safeNextPath(bad), null, String(bad));
});

test("returning to a sign-in page is refused so it can't loop", () => {
  for (const loop of ["/sign-in", "/sign-up?next=/x", "/auth/callback", "/reset-password"]) assert.equal(safeNextPath(loop), null, loop);
});

test("links carry the return path encoded, or none", () => {
  assert.equal(withNext("/sign-in", "/invite/abc"), "/sign-in?next=%2Finvite%2Fabc");
  assert.equal(withNext("/sign-up", null), "/sign-up");
});
