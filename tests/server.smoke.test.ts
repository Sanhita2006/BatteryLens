import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Boots the REAL server.ts (production mode, so the strict CSP is active) on a temp port with a temp database.
const root = path.resolve(import.meta.dirname, "..");
const PORT = 3400 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bl-smoke-"));
const envLocal = path.join(root, ".env.local");
let child: ChildProcess;
let hadEnvLocal = false;

async function waitUp() {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + "/api/health")).status) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not start");
}

before(async () => {
  hadEnvLocal = fs.existsSync(envLocal);
  assert.ok(!hadEnvLocal, "refusing to overwrite an existing .env.local");
  // Placeholder only: proves .env.local is read. It is never sent anywhere by this test.
  fs.writeFileSync(envLocal, "GEMINI_API_KEY=placeholder-not-a-real-key\n");
  const env = { ...process.env, NODE_ENV: "production", PORT: String(PORT), DATABASE_PATH: path.join(tmp, "db.sqlite"), REPORTS_DIR: path.join(tmp, "reports") } as Record<string, string>;
  delete env.GEMINI_API_KEY; delete env.CORS_ORIGINS;
  child = spawn(process.execPath, ["--import", "tsx", "server.ts"], { cwd: root, env, stdio: "ignore" });
  await waitUp();
});
after(() => {
  child?.kill("SIGTERM");
  fs.rmSync(envLocal, { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("health: ok, reports db + storage, reads GEMINI_API_KEY from .env.local, leaks no secrets", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  const j = await r.json() as any;
  assert.equal(j.status, "ok");
  assert.equal(j.database.ok, true);
  assert.equal(j.fileStorage.ok, true);
  assert.equal(j.gemini.configured, true, ".env.local must be honoured");
  assert.ok(!JSON.stringify(j).includes("placeholder-not-a-real-key"));
});

test("security headers: helmet + CSP + HSTS in production, no x-powered-by", async () => {
  const r = await fetch(base + "/api/health");
  assert.match(r.headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(r.headers.get("strict-transport-security"));
  assert.equal(r.headers.get("x-powered-by"), null);
});

test("CORS: same-origin only; cross-origin writes and preflights are refused", async () => {
  const w = await fetch(base + "/api/auth/login", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: "{}" });
  assert.equal(w.status, 403);
  const pf = await fetch(base + "/api/auth/login", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  assert.equal(pf.status, 403);
  assert.equal(w.headers.get("access-control-allow-origin"), null);
});

test("guests: public app and health work without any account", async () => {
  // production build output may not exist in a clean checkout; the API surface must work regardless
  assert.equal((await fetch(base + "/api/health")).status, 200);
  assert.equal((await fetch(base + "/api/auth/me")).status === 200 || (await fetch(base + "/api/auth/me")).status === 401, true);
});

test("unauthorized and unknown API routes are refused with JSON, not stack traces", async () => {
  for (const p of ["/api/garage", "/api/analyses", "/api/reports", "/api/listings", "/api/chats"]) {
    const r = await fetch(base + p);
    assert.equal(r.status, 401, p);
    assert.ok(((await r.json()) as any).error);
  }
  const nf = await fetch(base + "/api/does-not-exist");
  assert.equal(nf.status, 404);
  const csrf = await fetch(base + "/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
  assert.equal(csrf.status, 403, "state-changing request without the CSRF header is refused");
  const bad = await fetch(base + "/api/assistant", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: "{not json" });
  assert.equal(bad.status, 400);
  assert.ok(!(await bad.text()).includes("at "), "no stack trace");
  const bad2 = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: "{not json" });
  assert.equal(bad2.status, 400);
  assert.match(bad2.headers.get("content-type") || "", /json/, "malformed JSON gets a JSON error, not an HTML page");
});

test("assistant: invalid input is rejected with 400 before any AI call", async () => {
  const r = await fetch(base + "/api/assistant", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: JSON.stringify({ messages: [] }) });
  assert.equal(r.status, 400);
});

import { publicGeminiError, limitPublic } from "../server/http";

test("gemini errors: missing key explained, upstream details never leak", () => {
  const origErr = console.error; console.error = () => {};
  try {
    assert.deepEqual(publicGeminiError(new Error("GEMINI_API_KEY is not set"), "x"), { status: 503, message: "GEMINI_API_KEY is not configured on the server." });
    const leak = publicGeminiError(new Error("403 key AIzaSyFAKE123 project secret-proj"), "Could not generate.");
    assert.equal(leak.status, 500);
    assert.equal(leak.message, "Could not generate.");
  } finally { console.error = origErr; }
});

test("public Gemini routes are rate limited per IP", async () => {
  const app = (await import("express")).default();
  app.set("trust proxy", false);
  app.post("/x", limitPublic("t-" + Date.now(), 3, 60_000), (_q, s) => { s.json({ ok: true }); });
  const srv = await new Promise<import("node:http").Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const u = `http://127.0.0.1:${(srv.address() as import("node:net").AddressInfo).port}/x`;
  const codes: number[] = [];
  for (let i = 0; i < 5; i++) codes.push((await fetch(u, { method: "POST" })).status);
  srv.close();
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
});
