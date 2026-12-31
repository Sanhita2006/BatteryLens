// Database and report-file consistency check, and a safe restore.
//   npm run db:verify                                   checks integrity + every report file's size and SHA-256
//   npm run db:restore -- <backup.db> <reports-dir> [--force]
// Stop the server before restoring. Existing data is moved aside (never deleted), including stale -wal/-shm files.
import "./env";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "./db";
import { localStorageDriver, type FileStorage } from "./storage";

export interface VerifyReport {
  ok: boolean;
  integrity: string;
  foreignKeyViolations: number;
  reports: number;
  problems: string[];
  orphanFiles: string[];
}

export function verifyConsistency(db: DatabaseSync, storage: FileStorage, reportsRoot?: string): VerifyReport {
  const problems: string[] = [];
  const integrity = (db.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
  if (integrity !== "ok") problems.push(`SQLite integrity_check: ${integrity}`);
  const fk = (db.prepare("PRAGMA foreign_key_check").all() as unknown[]).length;
  if (fk) problems.push(`${fk} foreign-key violation(s)`);
  const rows = db.prepare("SELECT id, user_id, storage_key, size_bytes, sha256 FROM reports").all() as Array<{ id: number; user_id: number; storage_key: string; size_bytes: number; sha256: string }>;
  const known = new Set<string>();
  for (const r of rows) {
    known.add(r.storage_key);
    const buf = storage.get(r.storage_key);
    if (!buf) { problems.push(`report ${r.id}: file ${r.storage_key} is missing`); continue; }
    if (buf.length !== r.size_bytes) problems.push(`report ${r.id}: size ${buf.length} != recorded ${r.size_bytes}`);
    if (crypto.createHash("sha256").update(buf).digest("hex") !== r.sha256) problems.push(`report ${r.id}: SHA-256 does not match the recorded value`);
  }
  const orphanFiles: string[] = [];
  if (reportsRoot && fs.existsSync(reportsRoot)) {
    for (const f of fs.readdirSync(reportsRoot, { recursive: true })) {
      const rel = String(f).split(path.sep).join("/");
      if (rel.endsWith(".pdf") && !known.has(rel)) orphanFiles.push(rel);
    }
  }
  return { ok: problems.length === 0, integrity, foreignKeyViolations: fk, reports: rows.length, problems, orphanFiles };
}

const sidecars = (f: string) => [f, `${f}-wal`, `${f}-shm`];

export function restoreBackup(backupDb: string, backupReports: string, dbPath: string, reportsDir: string, force: boolean): { movedAside: string[]; verify: VerifyReport } {
  if (!fs.existsSync(backupDb)) throw new Error(`Backup database not found: ${backupDb}`);
  if (!fs.existsSync(backupReports)) throw new Error(`Backup reports folder not found: ${backupReports}`);
  // 1) the backup must itself be healthy before anything is touched
  const probe = new DatabaseSync(backupDb, { readOnly: true });
  const ic = (probe.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
  probe.close();
  if (ic !== "ok") throw new Error(`The backup database failed its integrity check (${ic}). Nothing was changed.`);
  // 2) move existing data aside
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const movedAside: string[] = [];
  const exists = sidecars(dbPath).some((f) => fs.existsSync(f)) || fs.existsSync(reportsDir);
  if (exists && !force) throw new Error("Live data already exists. Stop the server and re-run with --force (existing data is moved aside, not deleted).");
  for (const f of sidecars(dbPath)) if (fs.existsSync(f)) { fs.renameSync(f, `${f}.before-restore-${stamp}`); movedAside.push(`${f}.before-restore-${stamp}`); }
  if (fs.existsSync(reportsDir)) { fs.renameSync(reportsDir, `${reportsDir}.before-restore-${stamp}`); movedAside.push(`${reportsDir}.before-restore-${stamp}`); }
  // 3) copy, then verify the result
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.copyFileSync(backupDb, dbPath);
  fs.cpSync(backupReports, reportsDir, { recursive: true });
  const db = openDatabase(dbPath); // also applies any newer migrations
  try {
    return { movedAside, verify: verifyConsistency(db, localStorageDriver(reportsDir), reportsDir) };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(import.meta.dirname, "..");
  const dbPath = path.resolve(process.env.DATABASE_PATH || path.join(root, "data", "batterylens.db"));
  const reportsDir = path.resolve(process.env.REPORTS_DIR || path.join(root, "data", "reports"));
  const [cmd, ...rest] = process.argv.slice(2);
  const print = (v: VerifyReport) => {
    console.log(`Integrity: ${v.integrity}; foreign-key violations: ${v.foreignKeyViolations}; reports checked: ${v.reports}`);
    for (const p of v.problems) console.log(`  PROBLEM: ${p}`);
    if (v.orphanFiles.length) console.log(`  NOTE: ${v.orphanFiles.length} report file(s) have no database row (harmless, can be deleted): ${v.orphanFiles.slice(0, 5).join(", ")}`);
    console.log(v.ok ? "Database and report files are consistent." : "INCONSISTENT. See the problems above.");
  };
  try {
    if (cmd === "verify") {
      if (!fs.existsSync(dbPath)) throw new Error(`No database at ${dbPath}`);
      const db = openDatabase(dbPath);
      const v = verifyConsistency(db, localStorageDriver(reportsDir), reportsDir);
      db.close(); print(v); process.exit(v.ok ? 0 : 1);
    } else if (cmd === "restore") {
      const args = rest.filter((a) => !a.startsWith("--"));
      if (args.length !== 2) throw new Error("Usage: npm run db:restore -- <backup.db> <backup-reports-folder> [--force]");
      const r = restoreBackup(path.resolve(args[0]), path.resolve(args[1]), dbPath, reportsDir, rest.includes("--force"));
      for (const m of r.movedAside) console.log(`Moved aside: ${m}`);
      print(r.verify); process.exit(r.verify.ok ? 0 : 1);
    } else throw new Error("Commands: verify | restore <backup.db> <backup-reports-folder> [--force]");
  } catch (e) {
    console.error((e as Error).message);
    process.exit(2);
  }
}
