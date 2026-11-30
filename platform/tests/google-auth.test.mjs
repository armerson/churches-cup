import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

function safeNext() {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/safe-next.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, URL, encodeURIComponent });
  return exports;
}
function cookieJar(initial = {}) {
  const values = { ...initial };
  return { values, get: (n) => (n in values ? { value: values[n] } : undefined), set: (n, v) => { values[n] = v; }, delete: (n) => { delete values[n]; } };
}
function load(file, { auth = {}, env = {}, jar = cookieJar(), fetch = async () => ({ ok: true, json: async () => ({ external: { google: true } }) }) } = {}) {
  const exports = {};
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    exports, URL, fetch, FormData,
    process: { env: {
      NEXT_PUBLIC_SITE_URL: "https://events.ambassadorsfc.org",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-test-key",
      ...env,
    } },
    console: { error() {} },
    require: (name) => {
      if (name === "next/navigation") return { redirect: (url) => { throw new Error(`REDIRECT:${url}`); } };
      if (name === "@/lib/supabase/server") return { createClient: async () => ({ auth }) };
      if (name === "next/headers") return { cookies: async () => jar };
      if (name === "@/lib/safe-next") return safeNext();
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

test("Google sign-in uses the configured production callback and the SSR OAuth client", async () => {
  let options;
  const { signInWithGoogle } = load("app/(auth)/actions.ts", { auth: {
    signInWithOAuth: async (input) => { options = input; return { data: { url: "https://example.supabase.co/auth/v1/authorize?provider=google" }, error: null }; },
  } });
  await assert.rejects(signInWithGoogle(), /REDIRECT:https:\/\/example.supabase.co\/auth\/v1\/authorize/);
  assert.equal(options.provider, "google");
  assert.equal(options.options.redirectTo, "https://events.ambassadorsfc.org/auth/callback");
  assert.equal(options.options.skipBrowserRedirect, true);
});

test("disabled Google provider stays on the usable email form", async () => {
  const { signInWithGoogle } = load("app/(auth)/actions.ts", { fetch: async () => ({ ok: true, json: async () => ({ external: { google: false } }) }) });
  assert.match((await signInWithGoogle()).error, /use email and password/);
});

test("provider settings outages and missing site configuration fail safely", async () => {
  const outage = load("app/(auth)/actions.ts", { fetch: async () => { throw new Error("offline"); } });
  assert.match((await outage.signInWithGoogle()).error, /temporarily unavailable/);
  const unconfigured = load("app/(auth)/actions.ts", { env: { NEXT_PUBLIC_SITE_URL: "" } });
  assert.match((await unconfigured.signInWithGoogle()).error, /temporarily unavailable/);
});

test("OAuth initiation errors show a safe message without leaking provider diagnostics", async () => {
  const { signInWithGoogle } = load("app/(auth)/actions.ts", { auth: { signInWithOAuth: async () => ({ data: { url: null }, error: { code: "bad-provider", message: "private diagnostics" } }) } });
  const result = await signInWithGoogle();
  assert.match(result.error, /use email and password/);
  assert(!result.error.includes("private diagnostics"));
});

test("Google callback exchanges the PKCE code and ignores external redirect destinations", async () => {
  let received;
  const { GET } = load("app/auth/callback/route.ts", { auth: { exchangeCodeForSession: async (code) => { received = code; return { error: null }; } } });
  await assert.rejects(GET({ url: "https://events.ambassadorsfc.org/auth/callback?code=test-code&next=https://evil.example" }), /^Error: REDIRECT:\/$/);
  assert.equal(received, "test-code");
});

test("cancelled, missing and expired OAuth codes return to sign-in with a fixed error", async () => {
  const { GET } = load("app/auth/callback/route.ts", { auth: { exchangeCodeForSession: async () => ({ error: { message: "expired" } }) } });
  for (const query of ["", "?error=access_denied&code=ignored", "?code=expired"]) {
    await assert.rejects(GET({ url: `https://events.ambassadorsfc.org/auth/callback${query}` }), /REDIRECT:\/sign-in\?error=google-sign-in-failed/);
  }
});

test("Google sign-in started from an invite link returns there, and a tampered cookie can't send anyone off-site", async () => {
  const jar = cookieJar();
  const auth = { signInWithOAuth: async () => ({ data: { url: "https://example.supabase.co/auth/v1/authorize" }, error: null }), exchangeCodeForSession: async () => ({ error: null }) };
  const form = new FormData(); form.set("next", "/invite/tok123");
  await assert.rejects(load("app/(auth)/actions.ts", { auth, jar }).signInWithGoogle(undefined, form), /REDIRECT:https:\/\/example/);
  assert.equal(jar.values.auth_next, "/invite/tok123");
  const { GET } = load("app/auth/callback/route.ts", { auth, jar });
  await assert.rejects(GET({ url: "https://events.ambassadorsfc.org/auth/callback?code=c" }), /^Error: REDIRECT:\/invite\/tok123$/);
  assert.equal(jar.values.auth_next, undefined);
  const tampered = cookieJar({ auth_next: "//evil.example" });
  await assert.rejects(load("app/auth/callback/route.ts", { auth, jar: tampered }).GET({ url: "https://events.ambassadorsfc.org/auth/callback?code=c" }), /^Error: REDIRECT:\/$/);
});

test("password sign-in returns to a safe next path only", async () => {
  const auth = { signInWithPassword: async () => ({ error: null }) };
  const { signIn } = load("app/(auth)/actions.ts", { auth });
  const form = (next) => { const f = new FormData(); f.set("email", "a@b.c"); f.set("password", "pw"); if (next) f.set("next", next); return f; };
  await assert.rejects(signIn({ error: null }, form("/invite/tok")), /^Error: REDIRECT:\/invite\/tok$/);
  await assert.rejects(signIn({ error: null }, form("https://evil.example")), /^Error: REDIRECT:\/$/);
  await assert.rejects(signIn({ error: null }, form(null)), /^Error: REDIRECT:\/$/);
});
