import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { FileStorage } from "./storage";

const here = path.dirname(fileURLToPath(import.meta.url));

export type Db = DatabaseSync;

/** Opens (and creates) the SQLite database, applies pending migrations, returns the handle. */
export function openDatabase(file = process.env.DATABASE_PATH || path.resolve(here, "..", "data", "batterylens.db")): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

/** Applies server/migrations/NNN_name.sql files in order, once each. */
export function migrate(db: Db, opts: { upTo?: number } = {}): string[] {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))");
  const dir = path.join(here, "migrations");
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f) && (opts.upTo === undefined || parseInt(f, 10) <= opts.upTo)).sort();
  const done = new Set((db.prepare("SELECT name FROM schema_migrations").all() as Array<{ name: string }>).map((r) => r.name));
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    db.exec("BEGIN");
    try {
      db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
      db.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(f);
      db.exec("COMMIT");
      applied.push(f);
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return applied;
}

/** Runs fn inside BEGIN IMMEDIATE ... COMMIT (ROLLBACK on throw). Use for any multi-statement write. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/**
 * Completes migration 002: moves PDF BLOBs from reports_legacy into file storage, one row per transaction.
 * Safe to run on every start; a no-op once reports_legacy is empty/absent. A row whose file cannot be written is
 * left in place (and reported) so no PDF is ever lost.
 */
export function finishStorageMigration(db: Db, storage: FileStorage): { moved: number; failed: number } {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reports_legacy'").get();
  if (!exists) return { moved: 0, failed: 0 };
  const rows = db.prepare("SELECT id, user_id, analysis_id, title, filename, created_at, pdf FROM reports_legacy").all() as Array<{
    id: number; user_id: number; analysis_id: number | null; title: string; filename: string; created_at: string; pdf: Uint8Array;
  }>;
  let moved = 0, failed = 0;
  for (const r of rows) {
    let key: string | null = null;
    try {
      const buf = Buffer.from(r.pdf);
      const put = storage.put(r.user_id, buf);
      key = put.key;
      tx(db, () => {
        db.prepare("INSERT INTO reports (id, user_id, analysis_id, title, filename, size_bytes, sha256, storage_key, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
          .run(r.id, r.user_id, r.analysis_id, r.title, r.filename, buf.length, put.sha256, put.key, r.created_at);
        db.prepare("DELETE FROM reports_legacy WHERE id = ?").run(r.id);
      });
      moved++;
    } catch (e) {
      if (key) storage.remove(key);
      failed++;
      console.error(`[BatteryLens] could not move legacy report ${r.id}:`, (e as Error).message);
    }
  }
  if ((db.prepare("SELECT COUNT(*) c FROM reports_legacy").get() as { c: number }).c === 0) db.exec("DROP TABLE reports_legacy");
  return { moved, failed };
}
