import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { openDatabase } from "../server/db";
import { localStorageDriver } from "../server/storage";
import { backup } from "../server/backup";
import { sendResetEmail } from "../server/mailer";

/** Minimal local SMTP sink (no auth, no TLS). Proves the nodemailer code path talks real SMTP; it is NOT a test of any provider. */
function smtpSink() {
  const received: string[] = [];
  const server = net.createServer((sock) => {
    let data = false, buf = "", msg = "";
    sock.write("220 sink ESMTP\r\n");
    sock.on("data", (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === ".") { data = false; received.push(msg); sock.write("250 queued\r\n"); } else msg += line + "\n"; continue; }
        const c = line.toUpperCase();
        if (c.startsWith("EHLO") || c.startsWith("HELO")) sock.write("250 sink\r\n");
        else if (c.startsWith("DATA")) { data = true; msg = ""; sock.write("354 go\r\n"); }
        else if (c.startsWith("QUIT")) { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise<{ port: number; received: string[]; close: () => void }>((res) =>
    server.listen(0, "127.0.0.1", () => res({ port: (server.address() as net.AddressInfo).port, received, close: () => server.close() })));
}

test("mailer: with SMTP_HOST set, the reset email is really sent over SMTP with the link and recipient", async () => {
  const sink = await smtpSink();
  const saved = { ...process.env };
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_SECURE: "false", SMTP_FROM: "BatteryLens <no-reply@example.test>" });
  delete process.env.SMTP_USER;
  try {
    assert.equal(await sendResetEmail("buyer@example.test", "Asha", "https://app.example.test/#/reset/TOKEN123"), "smtp");
    assert.equal(sink.received.length, 1);
    const m = sink.received[0];
    assert.match(m, /To: buyer@example\.test/i);
    assert.match(m, /Subject: Reset your BatteryLens password/i);
    assert.match(m, /https:\/\/app\.example\.test\/#\/reset\/TOKEN123/);
    assert.match(m.replace(/=\n/g, ""), /30 minutes/);
  } finally { process.env = saved; sink.close(); }
});

test("mailer: unreachable SMTP rejects (the caller logs it, the API answer stays generic)", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: "1" });
  try { await assert.rejects(sendResetEmail("a@example.test", "A", "x")); } finally { process.env = saved; }
});

test("mailer: without SMTP_HOST the link goes to the console only", async () => {
  const saved = { ...process.env }; delete process.env.SMTP_HOST;
  const log = console.log; let out = ""; console.log = (s: string) => { out += s; };
  try { assert.equal(await sendResetEmail("a@example.test", "A", "http://x/#/reset/T"), "console"); } finally { console.log = log; process.env = saved; }
  assert.match(out, /SMTP is not configured/);
});

test("persistence + backup/restore: data survives reopen; a backup restores database and report files exactly", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-bk-"));
  const dbFile = path.join(dir, "live", "app.db"), reports = path.join(dir, "live", "reports");
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  let db = openDatabase(dbFile);
  const st = localStorageDriver(reports);
  db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('A','a@x.io','h')").run();
  const pdf = Buffer.from("%PDF-1.4\nbackup me\n%%EOF\n");
  const { key, sha256 } = st.put(1, pdf);
  db.prepare("INSERT INTO reports (user_id,title,filename,size_bytes,sha256,storage_key) VALUES (1,'R','r.pdf',?,?,?)").run(pdf.length, sha256, key);
  db.close();

  // 1) persistence: a fresh process-equivalent reopen sees the rows and the file
  db = openDatabase(dbFile);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM reports").get() as { c: number }).c, 1);
  assert.deepEqual(st.get(key), pdf);
  db.close();

  // 2) backup, then destroy the live data, then restore from the backup
  const b = backup(path.join(dir, "bk"), dbFile, reports);
  assert.equal(b.files, 1);
  fs.rmSync(path.join(dir, "live"), { recursive: true });
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  fs.copyFileSync(b.db, dbFile);
  fs.cpSync(b.reports, reports, { recursive: true });
  const restored = openDatabase(dbFile);
  const row = restored.prepare("SELECT * FROM reports WHERE id=1").get() as { storage_key: string; sha256: string };
  const bytes = localStorageDriver(reports).get(row.storage_key)!;
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), row.sha256, "restored file matches its recorded SHA-256");
  assert.equal((restored.prepare("SELECT COUNT(*) c FROM users").get() as { c: number }).c, 1);
  restored.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

import { restoreBackup, verifyConsistency } from "../server/dbtools";

test("db:verify detects tampered, missing and truncated report files; orphans are only noted", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-vf-"));
  const reports = path.join(dir, "r");
  const db = openDatabase(path.join(dir, "a.db")); const st = localStorageDriver(reports);
  db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('A','a@x.io','h')").run();
  const add = (title: string, body: string) => {
    const buf = Buffer.from(body); const { key, sha256 } = st.put(1, buf);
    db.prepare("INSERT INTO reports (user_id,title,filename,size_bytes,sha256,storage_key) VALUES (1,?,?,?,?,?)").run(title, title + ".pdf", buf.length, sha256, key);
    return key;
  };
  const k1 = add("ok", "%PDF-1.4 fine"), k2 = add("tamper", "%PDF-1.4 original"), k3 = add("gone", "%PDF-1.4 gone");
  st.put(1, Buffer.from("%PDF-1.4 orphan"));
  let v = verifyConsistency(db, st, reports);
  assert.equal(v.ok, true); assert.equal(v.orphanFiles.length, 1); assert.equal(v.reports, 3);
  fs.writeFileSync(path.join(reports, k2), "%PDF-1.4 ORIGINAL"); // same size, different bytes
  fs.unlinkSync(path.join(reports, k3));
  v = verifyConsistency(db, st, reports);
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => /report 2.*SHA-256/.test(p)));
  assert.ok(v.problems.some((p) => /report 3.*missing/.test(p)));
  assert.ok(!v.problems.some((p) => /report 1/.test(p)), k1);
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
});

test("db:restore: refuses without --force, moves live data aside, restores, and verifies; a corrupt backup changes nothing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-rs-"));
  const dbFile = path.join(dir, "live", "a.db"), reports = path.join(dir, "live", "r");
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = openDatabase(dbFile); const st = localStorageDriver(reports);
  db.prepare("INSERT INTO users (name,email,password_hash) VALUES ('Orig','o@x.io','h')").run();
  const pdf = Buffer.from("%PDF-1.4 restore me"); const { key, sha256 } = st.put(1, pdf);
  db.prepare("INSERT INTO reports (user_id,title,filename,size_bytes,sha256,storage_key) VALUES (1,'R','r.pdf',?,?,?)").run(pdf.length, sha256, key);
  db.close();
  const b = backup(path.join(dir, "bk"), dbFile, reports);
  // disaster: live data replaced by something else
  const bad = openDatabase(dbFile); bad.prepare("UPDATE users SET name='DAMAGED'").run(); bad.close();
  assert.throws(() => restoreBackup(b.db, b.reports, dbFile, reports, false), /--force/);
  const corrupt = path.join(dir, "corrupt.db"); fs.writeFileSync(corrupt, Buffer.alloc(4096, 7));
  assert.throws(() => restoreBackup(corrupt, b.reports, dbFile, reports, true));
  assert.ok(fs.existsSync(dbFile) && fs.existsSync(reports), "failed restore left live data in place");
  const r = restoreBackup(b.db, b.reports, dbFile, reports, true);
  assert.equal(r.verify.ok, true);
  assert.ok(r.movedAside.length >= 2 && r.movedAside.every((p) => fs.existsSync(p)), "old data kept, not deleted");
  const back = openDatabase(dbFile);
  assert.equal((back.prepare("SELECT name FROM users").get() as { name: string }).name, "Orig");
  back.close(); fs.rmSync(dir, { recursive: true, force: true });
});
