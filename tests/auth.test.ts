import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../server/db";
import { localStorageDriver } from "../server/storage";
import { mountAccountApi } from "../server/accountApi";
import { resetAllLimits } from "../server/security";

process.env.DEV_RETURN_RESET_LINK = "true";
process.env.NODE_ENV = "test";

let server: Server;
let base = "";
let db: ReturnType<typeof openDatabase>;
let reportsDir = "";

/** Tiny fetch client with its own cookie jar, i.e. one "browser". */
class Client {
  cookie = "";
  rawSetCookie: string[] = [];
  async call(method: string, path: string, body?: unknown, opts: { csrf?: boolean } = {}) {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (opts.csrf !== false) headers["x-requested-with"] = "BatteryLens";
    if (this.cookie) headers.cookie = this.cookie;
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.getSetCookie();
    if (sc.length) {
      this.rawSetCookie = sc;
      const first = sc[0].split(";")[0];
      this.cookie = first.endsWith("=") ? "" : first;
    }
    const ct = r.headers.get("content-type") || "";
    const data = ct.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data: data as any, headers: r.headers };
  }
}

const PW = "Sup3rSecretPass";
const analysisBody = (title = "Nissan Leaf test") => ({
  title,
  inputs: { vehicle_age_years: 5, odometer_km: 62000, dc_fast_charge_share: 0.3, pct_charges_to_100: 0.4, avg_climate_temp_c: 24, rated_capacity_kwh: 40, chemistry: "NMC", dashboard_claimed_km: 210 },
  known: { vehicle_age_years: true, odometer_km: true, avg_climate_temp_c: true, pct_charges_to_100: false, dc_fast_charge_share: false },
  conditions: { driving_temp_c: 25, speed_kmh: 80, ac_on: true },
  result: { sohPointPct: 86.2, sohLowPct: 82.1, sohHighPct: 89.9, rangePointKm: 171, rangeLowKm: 150, rangeHighKm: 190, dashboardClaimedKm: 210 },
});
const vehicleBody = { name: "Daily", model: "Nissan Leaf", year: 2020, batteryKwh: 40, chemistry: "NMC", odometerKm: 62000, notes: "" };
const tinyPdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");

async function signup(email: string, name = "Test User") {
  resetAllLimits(); // the sign-up limiter is covered separately in test 16
  const c = new Client();
  const r = await c.call("POST", "/api/auth/register", { name, email, password: PW, confirmPassword: PW });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return c;
}

before(async () => {
  db = openDatabase(":memory:");
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-reports-"));
  mountAccountApi(app, db, localStorageDriver(reportsDir));
  server = await new Promise<Server>((res) => { const s = app.listen(0, "127.0.0.1", () => res(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(reportsDir, { recursive: true, force: true }); });

test("1. registration creates a user, a session cookie, and never stores the plain password", async () => {
  const c = new Client();
  const r = await c.call("POST", "/api/auth/register", { name: "Asha Rao", email: "Asha@Example.com", password: PW, confirmPassword: PW });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.email, "asha@example.com");
  assert.equal(r.data.user.password_hash, undefined);
  assert.ok(!JSON.stringify(r.data).includes("argon2"));
  const row = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("asha@example.com") as { password_hash: string };
  assert.match(row.password_hash, /^\$argon2id\$/);
  assert.ok(!row.password_hash.includes(PW));
  const cookie = c.rawSetCookie[0];
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/); assert.match(cookie, /Path=\//);
  // the DB holds only a hash of the session token
  const token = decodeURIComponent(cookie.split(";")[0].split("=")[1]);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM sessions WHERE id = ?").get(token) as any).c, 0); // raw token is not stored
  assert.equal((db.prepare("SELECT COUNT(*) c FROM sessions WHERE id = ?").get(createHash("sha256").update(token).digest("hex")) as any).c, 1); // only its SHA-256 is
  assert.equal((await c.call("GET", "/api/auth/me")).data.user.email, "asha@example.com");
  // duplicate email (case-insensitive)
  const dup = await new Client().call("POST", "/api/auth/register", { name: "X", email: "ASHA@example.com", password: PW, confirmPassword: PW });
  assert.equal(dup.status, 409);
});

test("2. valid login works; 3. wrong credentials are rejected without revealing which part was wrong", async () => {
  await signup("login@example.com");
  const ok = new Client();
  const r = await ok.call("POST", "/api/auth/login", { email: "LOGIN@example.com", password: PW });
  assert.equal(r.status, 200);
  assert.equal((await ok.call("GET", "/api/auth/me")).data.user.email, "login@example.com");
  const badClient = new Client();
  const badPw = await badClient.call("POST", "/api/auth/login", { email: "login@example.com", password: "WrongPass123" });
  const noUser = await new Client().call("POST", "/api/auth/login", { email: "nobody@example.com", password: PW });
  assert.equal(badPw.status, 401); assert.equal(noUser.status, 401);
  assert.equal(badPw.data.error, noUser.data.error);
  assert.equal(badClient.cookie, ""); // no session cookie issued on failure
  const bad = new Client(); await bad.call("POST", "/api/auth/login", { email: "login@example.com", password: "nope" });
  assert.equal((await bad.call("GET", "/api/auth/me")).data.user, null);
});

test("3b. repeated failed logins are rate limited (429)", async () => {
  resetAllLimits();
  await signup("limit@example.com");
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await new Client().call("POST", "/api/auth/login", { email: "limit@example.com", password: "bad" + i })).status;
  assert.equal(last, 429);
  resetAllLimits();
});

test("4. logout destroys the session server-side", async () => {
  const c = await signup("logout@example.com");
  const saved = c.cookie;
  assert.equal((await c.call("POST", "/api/auth/logout", {})).status, 200);
  assert.equal((await c.call("GET", "/api/auth/me")).data.user, null);
  assert.equal((await c.call("GET", "/api/garage")).status, 401);
  // replaying the old cookie must not work either
  const replay = new Client(); replay.cookie = saved;
  assert.equal((await replay.call("GET", "/api/garage")).status, 401);
});

test("5. password validation", async () => {
  const bad: Array<[string, string]> = [["short1", "too short"], ["onlyletterslong", "no number"], ["1234567890123", "no letter"], ["a".repeat(129) + "1", "too long"]];
  for (const [pw] of bad) {
    const r = await new Client().call("POST", "/api/auth/register", { name: "N", email: `pw${Math.random()}@example.com`, password: pw, confirmPassword: pw });
    assert.equal(r.status, 400, pw.slice(0, 12)); assert.equal(r.data.field, "password");
  }
  const mismatch = await new Client().call("POST", "/api/auth/register", { name: "N", email: "mm@example.com", password: PW, confirmPassword: PW + "x" });
  assert.equal(mismatch.status, 400); assert.equal(mismatch.data.field, "confirmPassword");
  assert.equal((await new Client().call("POST", "/api/auth/register", { name: "N", email: "not-an-email", password: PW })).status, 400);
  assert.equal((await new Client().call("POST", "/api/auth/register", { name: "", email: "e@example.com", password: PW })).status, 400);
  const same = await new Client().call("POST", "/api/auth/register", { name: "N", email: "sameas1234@example.com", password: "sameas1234@example.com" });
  assert.equal(same.status, 400); // password equal to the email is refused
  assert.equal(same.data.field, "password");
});

test("6. vehicles: create, list, update, delete, validation", async () => {
  const c = await signup("garage@example.com");
  const created = await c.call("POST", "/api/garage", vehicleBody);
  assert.equal(created.status, 201);
  assert.equal(created.data.vehicle.batteryKwh, 40);
  const id = created.data.vehicle.id;
  assert.equal((await c.call("GET", "/api/garage")).data.vehicles.length, 1);
  const upd = await c.call("PUT", `/api/garage/${id}`, { ...vehicleBody, name: "Weekend", batteryKwh: 62 });
  assert.equal(upd.data.vehicle.name, "Weekend"); assert.equal(upd.data.vehicle.batteryKwh, 62);
  assert.equal((await c.call("POST", "/api/garage", { ...vehicleBody, batteryKwh: -3 })).status, 400);
  assert.equal((await c.call("POST", "/api/garage", { ...vehicleBody, year: 1800 })).status, 400);
  assert.equal((await c.call("POST", "/api/garage", { ...vehicleBody, chemistry: "Zinc" })).status, 400);
  assert.equal((await c.call("DELETE", `/api/garage/${id}`)).status, 200);
  assert.equal((await c.call("GET", "/api/garage")).data.vehicles.length, 0);
});

test("7. predictions: save, list, reopen; bad input rejected", async () => {
  const c = await signup("pred@example.com");
  const veh = (await c.call("POST", "/api/garage", vehicleBody)).data.vehicle;
  const r = await c.call("POST", "/api/analyses", { ...analysisBody(), vehicleId: veh.id });
  assert.equal(r.status, 201);
  assert.equal(r.data.analysis.sohPct, 86.2);
  const open = await c.call("GET", `/api/analyses/${r.data.analysis.id}`);
  assert.equal(open.data.analysis.inputs.rated_capacity_kwh, 40);
  assert.equal(open.data.analysis.conditions.ac_on, true);
  assert.equal(open.data.analysis.vehicleId, veh.id);
  assert.equal((await c.call("GET", "/api/analyses")).data.analyses.length, 1);
  const badChem = analysisBody(); (badChem.inputs as any).chemistry = "X";
  assert.equal((await c.call("POST", "/api/analyses", badChem)).status, 400);
  const badTemp = analysisBody(); (badTemp.conditions as any).driving_temp_c = 999;
  assert.equal((await c.call("POST", "/api/analyses", badTemp)).status, 400);
  assert.equal((await c.call("POST", "/api/analyses", { ...analysisBody(), vehicleId: 99999 })).status, 400);
  assert.equal((await c.call("DELETE", `/api/analyses/${r.data.analysis.id}`)).status, 200);
});

test("8. PDF reports: save, list, download identical bytes, reject non-PDF", async () => {
  const c = await signup("pdf@example.com");
  const a = (await c.call("POST", "/api/analyses", analysisBody())).data.analysis;
  const r = await c.call("POST", "/api/reports", { title: "Leaf <report>", analysisId: a.id, pdf: tinyPdf });
  assert.equal(r.status, 201);
  assert.equal((await c.call("GET", "/api/reports")).data.reports.length, 1);
  const dl = await c.call("GET", `/api/reports/${r.data.report.id}/download`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "application/pdf");
  assert.match(dl.headers.get("content-disposition") || "", /^attachment; filename="[A-Za-z0-9._ -]+\.pdf"$/);
  assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(dl.data, Buffer.from(tinyPdf, "base64"));
  assert.equal((await c.call("POST", "/api/reports", { title: "x", pdf: Buffer.from("<html>nope").toString("base64") })).status, 400);
  assert.equal((await c.call("POST", "/api/reports", { title: "x", pdf: "!!!" })).status, 400);
  assert.equal((await c.call("DELETE", `/api/reports/${r.data.report.id}`)).status, 200);
});

test("9. saved data survives logout and a fresh login", async () => {
  const first = await signup("persist@example.com");
  await first.call("POST", "/api/garage", vehicleBody);
  const a = (await first.call("POST", "/api/analyses", analysisBody("Persisted"))).data.analysis;
  await first.call("POST", "/api/reports", { title: "Persisted report", analysisId: a.id, pdf: tinyPdf });
  await first.call("POST", "/api/listings", { title: "Listing", url: "https://example.com/car", price: "9,00,000", notes: "n", listingText: "text" });
  await first.call("POST", "/api/auth/logout", {});
  const again = new Client();
  assert.equal((await again.call("POST", "/api/auth/login", { email: "persist@example.com", password: PW })).status, 200);
  assert.equal((await again.call("GET", "/api/garage")).data.vehicles.length, 1);
  const hist = (await again.call("GET", "/api/analyses")).data.analyses;
  assert.equal(hist.length, 1); assert.equal(hist[0].title, "Persisted");
  assert.equal((await again.call("GET", "/api/reports")).data.reports.length, 1);
  assert.equal((await again.call("GET", "/api/listings")).data.listings.length, 1);
});

test("10. user isolation: user B cannot read, change or delete user A's data", async () => {
  const A = await signup("a@example.com"), B = await signup("b@example.com");
  const v = (await A.call("POST", "/api/garage", vehicleBody)).data.vehicle;
  const an = (await A.call("POST", "/api/analyses", analysisBody())).data.analysis;
  const rp = (await A.call("POST", "/api/reports", { title: "A report", pdf: tinyPdf })).data.report;
  const li = (await A.call("POST", "/api/listings", { title: "A listing" })).data.listing;
  assert.equal((await B.call("GET", `/api/analyses/${an.id}`)).status, 404);
  assert.equal((await B.call("GET", `/api/reports/${rp.id}/download`)).status, 404);
  assert.equal((await B.call("PUT", `/api/garage/${v.id}`, vehicleBody)).status, 404);
  assert.equal((await B.call("PUT", `/api/listings/${li.id}`, { title: "hijack" })).status, 404);
  for (const p of [`/api/garage/${v.id}`, `/api/analyses/${an.id}`, `/api/reports/${rp.id}`, `/api/listings/${li.id}`]) assert.equal((await B.call("DELETE", p)).status, 404, p);
  for (const p of ["garage", "analyses", "reports", "listings"]) assert.equal((await B.call("GET", `/api/${p}`)).data[p === "garage" ? "vehicles" : p].length, 0, p);
  // B cannot attach their records to A's vehicle/analysis
  assert.equal((await B.call("POST", "/api/analyses", { ...analysisBody(), vehicleId: v.id })).status, 400);
  assert.equal((await B.call("POST", "/api/reports", { title: "x", analysisId: an.id, pdf: tinyPdf })).status, 400);
  // A's data is untouched
  assert.equal((await A.call("GET", "/api/garage")).data.vehicles[0].name, "Daily");
  assert.equal((await A.call("GET", "/api/listings")).data.listings[0].title, "A listing");
  // all data routes need a session
  for (const p of ["garage", "analyses", "reports", "listings"]) assert.equal((await new Client().call("GET", `/api/${p}`)).status, 401, p);
});

test("11. CSRF guard: state-changing calls without the custom header or from another origin are refused", async () => {
  const c = await signup("csrf@example.com");
  assert.equal((await c.call("POST", "/api/garage", vehicleBody, { csrf: false })).status, 403);
  const r = await fetch(base + "/api/garage", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens", origin: "https://evil.example", cookie: c.cookie }, body: JSON.stringify(vehicleBody) });
  assert.equal(r.status, 403);
});

test("12. password reset: single use, expires, ends old sessions, no account enumeration", async () => {
  const c = await signup("reset@example.com");
  const unknown = await new Client().call("POST", "/api/auth/forgot", { email: "ghost@example.com" });
  const known = await new Client().call("POST", "/api/auth/forgot", { email: "reset@example.com" });
  assert.equal(unknown.status, 200); assert.equal(known.status, 200);
  assert.equal(unknown.data.message, known.data.message);
  assert.equal(unknown.data.devResetLink, undefined);
  const token = String(known.data.devResetLink).split("/#/reset/")[1];
  assert.ok(token && token.length > 30);
  const stored = db.prepare("SELECT token_hash FROM password_resets").all() as Array<{ token_hash: string }>;
  assert.ok(stored.every((s) => s.token_hash !== token));
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: "short" })).status, 400);
  const NEW = "BrandNewPass99";
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: NEW })).status, 200);
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token, password: NEW })).status, 400); // single use
  assert.equal((await c.call("GET", "/api/garage")).status, 401); // old session gone
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "reset@example.com", password: PW })).status, 401);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "reset@example.com", password: NEW })).status, 200);
  // expiry
  const t2 = String((await new Client().call("POST", "/api/auth/forgot", { email: "reset@example.com" })).data.devResetLink).split("/#/reset/")[1];
  db.prepare("UPDATE password_resets SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token: t2, password: NEW + "x" })).status, 400);
  assert.equal((await new Client().call("POST", "/api/auth/reset", { token: "garbage", password: NEW })).status, 400);
});

test("13. dev reset link is withheld in production", async () => {
  await signup("prod@example.com");
  process.env.NODE_ENV = "production";
  try {
    const r = await new Client().call("POST", "/api/auth/forgot", { email: "prod@example.com" });
    assert.equal(r.data.devResetLink, undefined);
  } finally { process.env.NODE_ENV = "test"; }
});

test("14. profile update, password change and account deletion", async () => {
  const c = await signup("prof@example.com", "Old Name");
  const p = await c.call("PATCH", "/api/account/profile", { name: "New Name", email: "prof2@example.com", currentPassword: PW });
  assert.equal(p.data.user.name, "New Name");
  assert.equal((await signup("taken@example.com") && await c.call("PATCH", "/api/account/profile", { name: "N", email: "taken@example.com", currentPassword: PW })).status, 409);
  assert.equal((await c.call("POST", "/api/account/password", { currentPassword: "wrong", newPassword: "AnotherPass123" })).status, 403);
  assert.equal((await c.call("POST", "/api/account/password", { currentPassword: PW, newPassword: "AnotherPass123" })).status, 200);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "prof2@example.com", password: "AnotherPass123" })).status, 200);
  await c.call("POST", "/api/garage", vehicleBody);
  assert.equal((await c.call("DELETE", "/api/account", { password: "bad" })).status, 403);
  assert.equal((await c.call("DELETE", "/api/account", { password: "AnotherPass123" })).status, 200);
  assert.equal((await db.prepare("SELECT COUNT(*) c FROM vehicles WHERE user_id NOT IN (SELECT id FROM users)").get() as any).c, 0);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "prof2@example.com", password: "AnotherPass123" })).status, 401);
});

test("15. SQL-injection-looking input is treated as data", async () => {
  const c = await signup("sqli@example.com");
  const r = await c.call("POST", "/api/listings", { title: "'); DROP TABLE users;--" });
  assert.equal(r.status, 201);
  assert.equal(r.data.listing.title, "'); DROP TABLE users;--");
  assert.ok((db.prepare("SELECT COUNT(*) c FROM users").get() as any).c > 0);
  assert.equal((await new Client().call("POST", "/api/auth/login", { email: "' OR 1=1 --", password: "x" })).status, 401);
});

test("16. sign-up is rate limited per address", async () => {
  resetAllLimits();
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await new Client().call("POST", "/api/auth/register", { name: "R", email: `rl${i}@example.com`, password: PW })).status;
  assert.equal(last, 429);
  resetAllLimits();
});
