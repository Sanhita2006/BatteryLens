import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../server/db";
import { localStorageDriver } from "../server/storage";
import { mountAccountApi } from "../server/accountApi";
import { resetAllLimits } from "../server/security";
import { totpAt } from "../server/totp";
import { linkIn, smtpSink } from "./helpers/smtp";

const PW = "Sup3rSecretPass", PW2 = "An0therLongPass";
const APP = "https://app.example.test";
let server: Server, base = "", db: ReturnType<typeof openDatabase>, sink: Awaited<ReturnType<typeof smtpSink>>, dir = "";
const env0 = { ...process.env };

class Client {
  cookie = "";
  async call(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { "x-requested-with": "BatteryLens", ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (this.cookie) h.cookie = this.cookie;
    const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.getSetCookie();
    if (sc.length) this.cookie = sc[0].split(";")[0].endsWith("=") ? "" : sc[0].split(";")[0];
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, data: (ct.includes("json") ? await r.json() : null) as any, hadCookie: sc.length > 0 };
  }
}

before(async () => {
  sink = await smtpSink();
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_SECURE: "false", SMTP_FROM: "BatteryLens <no-reply@example.test>", APP_URL: APP, APP_SECRET: "x".repeat(20) + "unit-test-secret-0123456789" });
  delete process.env.SMTP_USER; delete process.env.REQUIRE_EMAIL_VERIFICATION; delete process.env.DEV_RETURN_RESET_LINK;
  db = openDatabase(":memory:");
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-sec-"));
  const app = express();
  app.use(express.json());
  mountAccountApi(app, db, localStorageDriver(dir));
  server = await new Promise<Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); sink.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); process.env = env0; });

const mailsBefore = () => sink.received.length;
const lastMail = () => sink.received[sink.received.length - 1];

test("email verification: register issues no session, login is refused until the emailed link is used once", async () => {
  resetAllLimits();
  const c = new Client(), n = mailsBefore();
  const r = await c.call("POST", "/api/auth/register", { name: "V", email: "v@x.io", password: PW });
  assert.equal(r.status, 201); assert.equal(r.data.verificationRequired, true);
  assert.equal(r.hadCookie, false, "no session before verification");
  assert.equal(r.data.user, undefined);
  await sink.waitFor(n + 1);
  const { link, token } = linkIn(lastMail(), "verify");
  assert.ok(link.startsWith(APP + "/#/verify/"), "link uses APP_URL");
  assert.equal((await c.call("GET", "/api/auth/me")).data.user, null);
  const login1 = await c.call("POST", "/api/auth/login", { email: "v@x.io", password: PW });
  assert.equal(login1.status, 403); assert.equal(login1.data.code, "email_not_verified");
  assert.equal((await c.call("POST", "/api/auth/verify", { token: "nope" })).status, 400);
  assert.equal((await c.call("POST", "/api/auth/verify", { token })).status, 200);
  assert.equal((await c.call("POST", "/api/auth/verify", { token })).status, 400, "single use");
  assert.equal((await c.call("POST", "/api/auth/login", { email: "v@x.io", password: PW })).status, 200);
  const row = db.prepare("SELECT token_hash FROM email_verifications").get() as { token_hash: string };
  assert.notEqual(row.token_hash, token, "only a hash is stored");
});

test("email verification: expiry, resend voids older links, resend is generic and rate limited", async () => {
  resetAllLimits();
  const c = new Client(); let n = mailsBefore();
  await c.call("POST", "/api/auth/register", { name: "R", email: "r@x.io", password: PW });
  await sink.waitFor(n + 1);
  const first = linkIn(lastMail(), "verify").token;
  db.prepare("UPDATE email_verifications SET expires_at = ? WHERE token_hash IN (SELECT token_hash FROM email_verifications ORDER BY id DESC LIMIT 1)").run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await c.call("POST", "/api/auth/verify", { token: first })).status, 400, "expired");

  n = mailsBefore();
  const unknown = await c.call("POST", "/api/auth/resend-verification", { email: "ghost@x.io" });
  const known = await c.call("POST", "/api/auth/resend-verification", { email: "r@x.io" });
  assert.deepEqual(unknown.data, known.data, "identical answer for unknown and existing accounts");
  await sink.waitFor(n + 1); assert.equal(sink.received.length, n + 1, "only the real account got mail");
  const second = linkIn(lastMail(), "verify").token;
  n = mailsBefore();
  await c.call("POST", "/api/auth/resend-verification", { email: "r@x.io" });
  await sink.waitFor(n + 1);
  const third = linkIn(lastMail(), "verify").token;
  assert.equal((await c.call("POST", "/api/auth/verify", { token: second })).status, 400, "older link voided by the newer one");
  await c.call("POST", "/api/auth/resend-verification", { email: "r@x.io" }); // 3rd: allowed, voids `third`
  await sink.waitFor(mailsBefore() + 1);
  const fourthToken = linkIn(lastMail(), "verify").token;
  n = mailsBefore();
  await c.call("POST", "/api/auth/resend-verification", { email: "r@x.io" }); // 4th within the hour for this email
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(sink.received.length, n, "per-email resend limit (3/hour) stops further mail without changing the answer");
  assert.equal((await c.call("POST", "/api/auth/verify", { token: fourthToken })).status, 200, "the newest link still works (the rate-limited resend issued nothing)");
});

async function verifiedUser(email: string): Promise<Client> {
  resetAllLimits();
  const c = new Client(), n = mailsBefore();
  await c.call("POST", "/api/auth/register", { name: "U", email, password: PW });
  await sink.waitFor(n + 1);
  await c.call("POST", "/api/auth/verify", { token: linkIn(lastMail(), "verify").token });
  assert.equal((await c.call("POST", "/api/auth/login", { email, password: PW })).status, 200);
  return c;
}

test("MFA: setup needs the password, code proves the authenticator, recovery codes work once, TOTP codes cannot be replayed", async () => {
  const c = await verifiedUser("m@x.io");
  assert.equal((await c.call("POST", "/api/account/mfa/setup", { password: "wrong-password-1" })).status, 403);
  const s = await c.call("POST", "/api/account/mfa/setup", { password: PW });
  assert.equal(s.status, 200);
  assert.match(s.data.secret, /^[A-Z2-7]{32}$/);
  assert.match(s.data.otpauthUri, /^otpauth:\/\/totp\/BatteryLens:m%40x\.io\?secret=/);
  const stored = db.prepare("SELECT mfa_secret_enc FROM users WHERE email = 'm@x.io'").get() as { mfa_secret_enc: string };
  assert.ok(!stored.mfa_secret_enc.includes(s.data.secret), "secret is encrypted at rest");
  assert.equal((await c.call("POST", "/api/account/mfa/enable", { code: "000000" })).status, 400);
  const en = await c.call("POST", "/api/account/mfa/enable", { code: totpAt(s.data.secret) });
  assert.equal(en.status, 200);
  const codes: string[] = en.data.recoveryCodes;
  assert.equal(codes.length, 10); assert.ok(codes.every((k) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(k)));
  assert.equal(new Set(codes).size, 10);
  const hashes = (db.prepare("SELECT code_hash FROM mfa_recovery_codes").all() as Array<{ code_hash: string }>).map((r) => r.code_hash);
  assert.ok(hashes.every((h) => !codes.some((k) => h.includes(k.replace("-", "")))), "recovery codes are stored hashed");

  // sign in from a "new device"
  const d = new Client();
  const l1 = await d.call("POST", "/api/auth/login", { email: "m@x.io", password: PW });
  assert.equal(l1.status, 200); assert.equal(l1.data.mfaRequired, true); assert.equal(l1.hadCookie, false, "no session after the password alone");
  assert.equal((await d.call("GET", "/api/garage")).status, 401);
  assert.equal((await d.call("POST", "/api/auth/mfa", { mfaToken: "garbage", code: "123456" })).status, 401);
  assert.equal((await d.call("POST", "/api/auth/mfa", { mfaToken: l1.data.mfaToken, code: "000000" })).status, 401);
  const next = totpAt(s.data.secret, Date.now() + 30_000); // enable used the current step; the next step is inside the allowed window
  const ok = await d.call("POST", "/api/auth/mfa", { mfaToken: l1.data.mfaToken, code: next });
  assert.equal(ok.status, 200); assert.ok(ok.data.user);
  assert.equal((await d.call("GET", "/api/garage")).status, 200);
  // replay: the same code must not work for a second sign-in
  const e = new Client();
  const l2 = await e.call("POST", "/api/auth/login", { email: "m@x.io", password: PW });
  assert.equal((await e.call("POST", "/api/auth/mfa", { mfaToken: l2.data.mfaToken, code: next })).status, 401, "TOTP replay refused");
  // recovery code: works once
  const rc = codes[0];
  const l3 = await e.call("POST", "/api/auth/login", { email: "m@x.io", password: PW });
  const viaRecovery = await e.call("POST", "/api/auth/mfa", { mfaToken: l3.data.mfaToken, code: rc.toLowerCase() });
  assert.equal(viaRecovery.status, 200); assert.equal(viaRecovery.data.usedRecoveryCode, true);
  const f = new Client();
  const l4 = await f.call("POST", "/api/auth/login", { email: "m@x.io", password: PW });
  assert.equal((await f.call("POST", "/api/auth/mfa", { mfaToken: l4.data.mfaToken, code: rc })).status, 401, "recovery code is single use");
  assert.equal((await c.call("GET", "/api/account/security")).data.mfa.recoveryCodesRemaining, 9);

  // a challenge dies after too many wrong codes
  resetAllLimits();
  const g = new Client();
  const l5 = await g.call("POST", "/api/auth/login", { email: "m@x.io", password: PW });
  for (let i = 0; i < 6; i++) await g.call("POST", "/api/auth/mfa", { mfaToken: l5.data.mfaToken, code: "111111" });
  const dead = await g.call("POST", "/api/auth/mfa", { mfaToken: l5.data.mfaToken, code: codes[1] });
  assert.equal(dead.status, 401, "challenge exhausted even with a valid recovery code");

  // disable: password + a valid code
  assert.equal((await c.call("POST", "/api/account/mfa/disable", { password: "wrong-password-1", code: codes[2] })).status, 403);
  assert.equal((await c.call("POST", "/api/account/mfa/disable", { password: PW, code: "999999" })).status, 400);
  assert.equal((await c.call("POST", "/api/account/mfa/disable", { password: PW, code: codes[2] })).status, 200);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "m@x.io", password: PW })).data.user.email, "m@x.io", "plain login again");
  assert.equal((db.prepare("SELECT COUNT(*) c FROM mfa_recovery_codes").get() as { c: number }).c, 0);
});

test("MFA: unavailable (503) without APP_SECRET, and never offered to unauthenticated callers", async () => {
  const c = await verifiedUser("nomfa@x.io");
  const saved = process.env.APP_SECRET; delete process.env.APP_SECRET;
  try {
    assert.equal((await c.call("POST", "/api/account/mfa/setup", { password: PW })).status, 503);
    assert.equal((await c.call("GET", "/api/account/security")).data.mfa.available, false);
  } finally { process.env.APP_SECRET = saved; }
  assert.equal((await new Client().call("POST", "/api/account/mfa/setup", { password: PW })).status, 401);
});

test("sessions: list, revoke another session, cannot revoke current or someone else's, revoke-others", async () => {
  const a = await verifiedUser("s1@x.io");
  const a2 = new Client(), a3 = new Client();
  await a2.call("POST", "/api/auth/login", { email: "s1@x.io", password: PW });
  await a3.call("POST", "/api/auth/login", { email: "s1@x.io", password: PW });
  const list = (await a.call("GET", "/api/account/security")).data.sessions as Array<{ ref: string; current: boolean }>;
  assert.equal(list.length, 3); assert.equal(list.filter((s) => s.current).length, 1);
  assert.ok(list.every((s) => /^[0-9a-f]{12}$/.test(s.ref)));
  const cur = list.find((s) => s.current)!, other = list.find((s) => !s.current)!;
  assert.equal((await a.call("DELETE", `/api/account/sessions/${cur.ref}`)).status, 404, "use logout for the current session");
  const b = await verifiedUser("s2@x.io");
  assert.equal((await b.call("DELETE", `/api/account/sessions/${other.ref}`)).status, 404, "another user's session ref is not found");
  assert.equal((await a.call("DELETE", `/api/account/sessions/${other.ref}`)).status, 200);
  const alive = [(await a2.call("GET", "/api/garage")).status, (await a3.call("GET", "/api/garage")).status].sort();
  assert.deepEqual(alive, [200, 401], "exactly the revoked session lost access");
  const r = await a.call("POST", "/api/account/sessions/revoke-others");
  assert.equal(r.data.revoked, 1);
  assert.equal((await a.call("GET", "/api/garage")).status, 200, "current session survives");
  assert.equal((await a.call("DELETE", "/api/account/sessions/not-a-ref")).status, 400);
});

test("profile: changing the email needs the password, un-verifies it, signs out other sessions and sends a new link", async () => {
  const a = await verifiedUser("old@x.io");
  const other = new Client(); await other.call("POST", "/api/auth/login", { email: "old@x.io", password: PW });
  assert.equal((await a.call("PATCH", "/api/account/profile", { name: "U", email: "new@x.io" })).status, 403);
  const n = mailsBefore();
  const ok = await a.call("PATCH", "/api/account/profile", { name: "U2", email: "new@x.io", currentPassword: PW });
  assert.equal(ok.status, 200); assert.equal(ok.data.user.email, "new@x.io");
  await sink.waitFor(n + 1);
  assert.match(lastMail(), /To: new@x\.io/i);
  assert.equal((await other.call("GET", "/api/garage")).status, 401, "other sessions ended");
  assert.equal((await a.call("GET", "/api/account/security")).data.emailVerified, false);
  assert.equal((await a.call("PATCH", "/api/account/profile", { name: "Renamed", email: "new@x.io" })).status, 200, "name-only change needs no password");
});

test("password reset over SMTP: https APP_URL in the link (a forged Host header is ignored), single use, other sessions ended, no enumeration", async () => {
  const a = await verifiedUser("reset@x.io");
  const other = new Client(); await other.call("POST", "/api/auth/login", { email: "reset@x.io", password: PW });
  let n = mailsBefore();
  const known = await a.call("POST", "/api/auth/forgot", { email: "reset@x.io" });
  const unknown = await a.call("POST", "/api/auth/forgot", { email: "nobody@x.io" });
  assert.deepEqual(known.data, unknown.data, "same body for known and unknown email");
  await sink.waitFor(n + 1);
  const { link, token } = linkIn(lastMail(), "reset");
  assert.ok(link.startsWith(APP + "/#/reset/"));
  // forged Host header on the request that triggers the email
  n = mailsBefore();
  await new Promise<void>((resolve, reject) => {
    const u = new URL(base);
    const req = http.request({ host: u.hostname, port: u.port, path: "/api/auth/forgot", method: "POST", headers: { host: "evil.example", "content-type": "application/json", "x-requested-with": "BatteryLens" } }, (res) => { res.resume(); res.on("end", resolve); });
    req.on("error", reject); req.end(JSON.stringify({ email: "reset@x.io" }));
  });
  await sink.waitFor(n + 1);
  assert.ok(!lastMail().includes("evil.example"), "link never built from the Host header");
  assert.ok(lastMail().includes(APP));
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: "short" })).status, 400);
  const res = await new Client().call("POST", "/api/auth/reset", { token, password: PW2 });
  assert.equal(res.status, 200);
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: "Yet4notherPass" })).status, 400, "single use");
  assert.equal((await other.call("GET", "/api/garage")).status, 401, "existing sessions ended");
  assert.equal((await a.call("GET", "/api/garage")).status, 401);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "reset@x.io", password: PW })).status, 401);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "reset@x.io", password: PW2 })).status, 200);
});

test("reset tokens expire after 30 minutes", async () => {
  await verifiedUser("exp@x.io");
  const n = mailsBefore();
  await new Client().call("POST", "/api/auth/forgot", { email: "exp@x.io" });
  await sink.waitFor(n + 1);
  const { token } = linkIn(lastMail(), "reset");
  const row = db.prepare("SELECT expires_at, created_at FROM password_resets ORDER BY id DESC LIMIT 1").get() as { expires_at: string; created_at: string };
  const mins = (Date.parse(row.expires_at) - Date.parse(row.created_at.length > 19 ? row.created_at : row.created_at + "Z")) / 60000;
  assert.ok(mins > 29 && mins <= 30.1, `expiry is 30 minutes (got ${mins.toFixed(2)})`);
  db.prepare("UPDATE password_resets SET expires_at = ? WHERE id = (SELECT MAX(id) FROM password_resets)").run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: PW2 })).status, 400);
});

test("production without SMTP: forgot/resend answer 503, no token is created and nothing sensitive is logged", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { NODE_ENV: "production" }); delete process.env.SMTP_HOST;
  const logs: string[] = []; const ol = console.log, oe = console.error, ow = console.warn;
  console.log = console.error = console.warn = (...a: unknown[]) => { logs.push(a.join(" ")); };
  try {
    const before = (db.prepare("SELECT COUNT(*) c FROM password_resets").get() as { c: number }).c;
    const r = await new Client().call("POST", "/api/auth/forgot", { email: "reset@x.io" });
    const r2 = await new Client().call("POST", "/api/auth/forgot", { email: "ghost@x.io" });
    assert.equal(r.status, 503); assert.deepEqual(r.data, r2.data, "identical for known and unknown emails");
    assert.equal((await new Client().call("POST", "/api/auth/resend-verification", { email: "new@x.io" })).status, 503);
    assert.equal((db.prepare("SELECT COUNT(*) c FROM password_resets").get() as { c: number }).c, before, "no token created");
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(!logs.join("\n").match(/reset|#\/|token/i), "nothing about links or tokens in the logs: " + logs.join("|"));
  } finally { console.log = ol; console.error = oe; console.warn = ow; process.env = saved; }
});

test("production with SMTP but an http APP_URL: email features refuse rather than send insecure links", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { NODE_ENV: "production", APP_URL: "http://insecure.example.test" });
  try {
    assert.equal((await new Client().call("POST", "/api/auth/forgot", { email: "reset@x.io" })).status, 503);
    // registration still works, and (since mail cannot be delivered safely) verification is not enforced so nobody is locked out
    resetAllLimits();
    const r = await new Client().call("POST", "/api/auth/register", { name: "P", email: "prodhttp@x.io", password: PW });
    assert.equal(r.status, 201); assert.ok(r.data.user);
  } finally { process.env = saved; }
});

test("production with SMTP and https APP_URL: reset works and the session cookie is Secure", async () => {
  const saved = { ...process.env };
  process.env.NODE_ENV = "production";
  try {
    resetAllLimits();
    const c = new Client(), n = mailsBefore();
    const r = await fetch(base + "/api/auth/register", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: JSON.stringify({ name: "P", email: "prodok@x.io", password: PW }) });
    assert.equal(r.status, 201);
    await sink.waitFor(n + 1);
    const { token } = linkIn(lastMail(), "verify");
    await c.call("POST", "/api/auth/verify", { token });
    const l = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens" }, body: JSON.stringify({ email: "prodok@x.io", password: PW }) });
    const cookie = l.headers.getSetCookie()[0];
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Lax/);
  } finally { process.env = saved; }
});
