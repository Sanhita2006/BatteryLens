import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, migrate, finishStorageMigration, tx } from "../server/db";
import { localStorageDriver } from "../server/storage";
import { mountAccountApi } from "../server/accountApi";
import { mountAssistantApi, type AssistantClient } from "../server/assistant";
import { resetAllLimits } from "../server/security";

/* ---------------- migrations & schema ---------------- */

test("migrations: fresh database applies every migration once, with FKs on, and is idempotent", () => {
  const db = openDatabase(":memory:");
  const names = (db.prepare("SELECT name FROM schema_migrations ORDER BY name").all() as Array<{ name: string }>).map((r) => r.name);
  assert.deepEqual(names, ["001_init.sql", "002_reports_file_storage.sql", "003_analysis_model_metadata.sql", "004_assistant_chats.sql", "005_rate_limits.sql", "006_account_security.sql"]);
  assert.deepEqual(migrate(db), [], "second run applies nothing");
  assert.equal((db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number }).foreign_keys, 1);
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
  for (const t of ["users", "sessions", "password_resets", "vehicles", "analyses", "reports", "listings", "chat_sessions", "chat_messages"]) assert.ok(tables.includes(t), t);
  const reportCols = (db.prepare("PRAGMA table_info(reports)").all() as Array<{ name: string }>).map((c) => c.name);
  assert.ok(!reportCols.includes("pdf"), "no PDF bytes in database rows");
  assert.ok(reportCols.includes("storage_key") && reportCols.includes("sha256"));
  const idx = (db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as Array<{ name: string }>).map((i) => i.name);
  for (const i of ["idx_vehicles_user", "idx_analyses_user", "idx_reports_user", "idx_listings_user", "idx_chat_sessions_user", "idx_chat_messages_session", "idx_sessions_expires"]) assert.ok(idx.includes(i), i);
  // every user-owned table carries user_id
  for (const t of ["vehicles", "analyses", "reports", "listings", "chat_sessions", "chat_messages"]) {
    assert.ok((db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).some((c) => c.name === "user_id"), `${t}.user_id`);
  }
  db.close();
});

test("migrations: constraints reject bad rows (CHECKs, UNIQUE, FK)", () => {
  const db = openDatabase(":memory:");
  db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('a','a@x.io','h')").run();
  assert.throws(() => db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('b','A@X.IO','h')").run(), /UNIQUE/);
  assert.throws(() => db.prepare("INSERT INTO chat_messages (session_id,user_id,role,content) VALUES (1,1,'user','x')").run(), /FOREIGN KEY/);
  assert.throws(() => db.prepare("INSERT INTO vehicles (user_id,name,model,year,battery_kwh) VALUES (999,'n','m',2020,40)").run(), /FOREIGN KEY/);
  db.close();
});

test("migrations: legacy BLOB reports move to file storage without loss", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-legacy-"));
  const dbFile = path.join(dir, "old.db");
  // build an "old" database that stopped at migration 001 and holds a PDF BLOB
  const old = new DatabaseSync(dbFile);
  old.exec("PRAGMA foreign_keys = ON");
  migrate(old as never, { upTo: 1 });
  old.prepare("INSERT INTO users (name,email,password_hash) VALUES ('a','a@x.io','h')").run();
  const pdf = Buffer.from("%PDF-1.4\nlegacy report bytes\n%%EOF\n");
  old.prepare("INSERT INTO reports (user_id,title,filename,size_bytes,pdf) VALUES (1,'Old report','old.pdf',?,?)").run(pdf.length, pdf);
  old.close();

  const db = openDatabase(dbFile); // applies 002..004
  const storage = localStorageDriver(path.join(dir, "reports"));
  assert.deepEqual(finishStorageMigration(db, storage), { moved: 1, failed: 0 });
  const row = db.prepare("SELECT * FROM reports WHERE id = 1").get() as { storage_key: string; sha256: string; size_bytes: number; title: string };
  assert.equal(row.title, "Old report");
  assert.equal(row.sha256, crypto.createHash("sha256").update(pdf).digest("hex"));
  assert.deepEqual(storage.get(row.storage_key), pdf);
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='reports_legacy'").get(), undefined, "legacy table dropped once empty");
  assert.deepEqual(finishStorageMigration(db, storage), { moved: 0, failed: 0 }, "idempotent");
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("transactions: tx() rolls back every statement when one fails", () => {
  const db = openDatabase(":memory:");
  assert.throws(() => tx(db, () => {
    db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('a','a@x.io','h')").run();
    db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('b','a@x.io','h')").run(); // UNIQUE violation
  }));
  assert.equal((db.prepare("SELECT COUNT(*) c FROM users").get() as { c: number }).c, 0);
  db.close();
});

test("storage: keys cannot escape the storage root", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-st-"));
  const st = localStorageDriver(dir);
  fs.writeFileSync(path.join(dir, "..", "secret.txt"), "x");
  for (const k of ["../secret.txt", "u1/../../secret.txt", "/etc/passwd", "u1/abc.pdf", "u1/" + "g".repeat(32) + ".pdf"]) assert.equal(st.get(k), null, k);
  const { key } = st.put(7, Buffer.from("%PDF-1.4 x"));
  assert.match(key, /^u7\/[0-9a-f]{32}\.pdf$/);
  assert.ok(st.check().ok);
  st.remove("../secret.txt"); // ignored, not thrown
  assert.ok(fs.existsSync(path.join(dir, "..", "secret.txt")));
  fs.rmSync(path.join(dir, "..", "secret.txt"));
  fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------------- API: reports as files, analyses metadata, chats ---------------- */

let server: Server;
let base = "";
let db: ReturnType<typeof openDatabase>;
let reportsDir = "";
let mode: "ok" | "fail" = "ok";
const fake: AssistantClient = {
  interactions: {
    async create() {
      if (mode === "fail") throw new Error("upstream down");
      return { output_text: "Plain answer." };
    },
  },
};

class Client {
  cookie = "";
  async call(method: string, p: string, body?: unknown) {
    const headers: Record<string, string> = { "x-requested-with": "BatteryLens" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookie) headers.cookie = this.cookie;
    const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.getSetCookie();
    if (sc.length) this.cookie = sc[0].split(";")[0].endsWith("=") ? "" : sc[0].split(";")[0];
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, data: (ct.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer())) as any };
  }
}
const PW = "Sup3rSecretPass";
async function signup(email: string) {
  resetAllLimits();
  const c = new Client();
  assert.equal((await c.call("POST", "/api/auth/register", { name: "T", email, password: PW })).status, 201);
  return c;
}
const pdfB64 = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n").toString("base64");
const analysis = (extra: Record<string, unknown> = {}) => ({
  title: "t",
  inputs: { vehicle_age_years: 5, odometer_km: 62000, dc_fast_charge_share: 0.3, pct_charges_to_100: 0.4, avg_climate_temp_c: 24, rated_capacity_kwh: 40, chemistry: "NMC", dashboard_claimed_km: 210 },
  known: { vehicle_age_years: true, pct_charges_to_100: false },
  conditions: { driving_temp_c: 25, speed_kmh: 80, ac_on: true },
  result: { sohPointPct: 86.2, sohLowPct: 82.1, sohHighPct: 89.9, rangePointKm: 171, rangeLowKm: 150, rangeHighKm: 190, dashboardClaimedKm: 210 },
  ...extra,
});
const filesIn = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).filter((f) => String(f).endsWith(".pdf")).length : 0);

before(async () => {
  db = openDatabase(":memory:");
  reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-rep-"));
  const storage = localStorageDriver(reportsDir);
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  const holder: { f?: (req: express.Request, res: express.Response) => { id: number } | null } = {};
  mountAssistantApi(app, { getClient: () => fake, model: "m", persist: { db, sessionUser: (rq, rs) => holder.f?.(rq, rs) ?? null } });
  holder.f = mountAccountApi(app, db, storage).sessionUser;
  server = await new Promise<Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(reportsDir, { recursive: true, force: true }); });

test("reports: bytes live in file storage, not the database; delete and account deletion remove the files", async () => {
  const c = await signup("files@x.io");
  const r = await c.call("POST", "/api/reports", { title: "My report", pdf: pdfB64 });
  assert.equal(r.status, 201);
  const row = db.prepare("SELECT storage_key, sha256, size_bytes FROM reports WHERE id = ?").get(r.data.report.id) as { storage_key: string; sha256: string; size_bytes: number };
  assert.equal(filesIn(reportsDir), 1);
  assert.ok(fs.existsSync(path.join(reportsDir, row.storage_key)));
  assert.equal(row.sha256, crypto.createHash("sha256").update(Buffer.from(pdfB64, "base64")).digest("hex"));
  const dl = await c.call("GET", `/api/reports/${r.data.report.id}/download`);
  assert.deepEqual(dl.data, Buffer.from(pdfB64, "base64"));
  // file removed behind our back -> clear 410, not a crash
  const r2 = await c.call("POST", "/api/reports", { title: "Second", pdf: pdfB64 });
  const key2 = (db.prepare("SELECT storage_key k FROM reports WHERE id = ?").get(r2.data.report.id) as { k: string }).k;
  fs.unlinkSync(path.join(reportsDir, key2));
  assert.equal((await c.call("GET", `/api/reports/${r2.data.report.id}/download`)).status, 410);
  assert.equal((await c.call("DELETE", `/api/reports/${r.data.report.id}`)).status, 200);
  assert.equal(filesIn(reportsDir), 0);
  const r3 = await c.call("POST", "/api/reports", { title: "Third", pdf: pdfB64 });
  assert.equal(filesIn(reportsDir), 1);
  assert.equal((await c.call("DELETE", "/api/account", { password: PW })).status, 200);
  assert.equal(filesIn(reportsDir), 0, "account deletion removes stored PDFs");
  assert.ok(r3.status === 201);
});

test("reports: a failed insert leaves no orphan file and no row", async () => {
  const c = await signup("orphan@x.io");
  const before = filesIn(reportsDir);
  const bad = await c.call("POST", "/api/reports", { title: "x", pdf: pdfB64, analysisId: 987654 });
  assert.equal(bad.status, 400);
  assert.equal(filesIn(reportsDir), before);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM reports WHERE title = 'x'").get() as { c: number }).c, 0);
});

test("analyses: SHAP, narrative source and server-stamped model metadata are stored and returned", async () => {
  const c = await signup("meta@x.io");
  const shap = { base: 68.2, contributions: [{ feature: "odometer_km", label: "Odometer (km)", valueDisplay: "62,000 km", shapPct: -3.4 }, { feature: "vehicle_age_years", label: "Vehicle age (years)", valueDisplay: "5.0 yrs", shapPct: -1.1 }] };
  const r = await c.call("POST", "/api/analyses", analysis({ shap, narrativeSource: "template", modelMeta: { modelSource: "FORGED" } }));
  assert.equal(r.status, 201);
  const full = (await c.call("GET", `/api/analyses/${r.data.analysis.id}`)).data.analysis;
  assert.equal(full.shap.base, 68.2);
  assert.equal(full.shap.contributions[0].feature, "odometer_km");
  assert.equal(full.narrativeSource, "template");
  assert.equal(full.modelMeta.modelSource, "python_pipeline_xgboost_lobo");
  assert.match(full.modelMeta.inference, /browser/);
  assert.match(full.modelMeta.appVersion, /^\d+\.\d+\.\d+/);
  assert.equal(full.sohPct, 86.2);
  // old clients that send no shap still work
  assert.equal((await c.call("POST", "/api/analyses", analysis())).status, 201);
  assert.equal((await c.call("POST", "/api/analyses", analysis({ narrativeSource: "magic" }))).status, 400);
  assert.equal((await c.call("POST", "/api/analyses", analysis({ shap: { base: 1, contributions: new Array(9).fill({ feature: "a", label: "a", valueDisplay: "", shapPct: 1 }) } }))).status, 400);
  assert.equal((await c.call("POST", "/api/analyses", analysis({ shap: { base: "x", contributions: [] } }))).status, 400);
});

test("assistant chats: saved for signed-in users only, appendable, listable, deletable, private", async () => {
  const A = await signup("chatA@x.io"), B = await signup("chatB@x.io");
  mode = "ok";
  const post = (c: Client | null, body: unknown) => fetch(base + "/api/assistant", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens", ...(c?.cookie ? { cookie: c.cookie } : {}) }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, data: (await r.json()) as any }));
  const turn = (q: string, extra: Record<string, unknown> = {}) => ({ messages: [{ role: "user", content: q }], context: { page: "estimator" }, ...extra });

  resetAllLimits();
  const guest = await post(null, turn("guest question"));
  assert.equal(guest.status, 200); assert.equal(guest.data.saved, false); assert.equal(guest.data.chatId, undefined);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM chat_messages").get() as { c: number }).c, 0, "guests are never stored");

  const first = await post(A, turn("What is SoH in a sentence?"));
  assert.equal(first.data.saved, true);
  const chatId = first.data.chatId as number;
  const second = await post(A, turn("And range?", { chatId }));
  assert.equal(second.data.chatId, chatId);
  const detail = await A.call("GET", `/api/chats/${chatId}`);
  assert.deepEqual(detail.data.chat.messages.map((m: any) => m.role), ["user", "assistant", "user", "assistant"]);
  assert.equal(detail.data.chat.title, "What is SoH in a sentence?");
  assert.equal((await A.call("GET", "/api/chats")).data.chats.length, 1);

  // B cannot read, delete, or append to A's chat
  assert.equal((await B.call("GET", `/api/chats/${chatId}`)).status, 404);
  assert.equal((await B.call("DELETE", `/api/chats/${chatId}`)).status, 404);
  const hijack = await post(B, turn("hijack", { chatId }));
  assert.equal(hijack.data.saved, true); assert.notEqual(hijack.data.chatId, chatId);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM chat_messages WHERE session_id = ?").get(chatId) as { c: number }).c, 4, "A's chat unchanged");
  assert.equal((await new Client().call("GET", "/api/chats")).status, 401);

  // upstream failure stores nothing
  mode = "fail";
  const origErr = console.error; console.error = () => {};
  const bad = await post(A, turn("will fail", { chatId }));
  console.error = origErr;
  assert.equal(bad.status, 502);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM chat_messages WHERE session_id = ?").get(chatId) as { c: number }).c, 4);
  mode = "ok";

  assert.equal((await A.call("DELETE", `/api/chats/${chatId}`)).status, 200);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM chat_messages WHERE session_id = ?").get(chatId) as { c: number }).c, 0, "messages cascade");
  await post(A, turn("one more")); await post(A, turn("and another"));
  assert.equal((await A.call("DELETE", "/api/chats")).data.deleted, 2);
  assert.equal((await B.call("GET", "/api/chats")).data.chats.length, 1, "B's chat survives A's bulk delete");
});
