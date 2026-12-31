// `npm run db:backup [dir]` — consistent copy of the SQLite database (works while the server runs) plus the report files.
// Needs no sqlite3 CLI. Restore: stop the server, copy the .db back to DATABASE_PATH and the reports folder to REPORTS_DIR.
import "./env";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

export function backup(destDir: string, dbPath: string, reportsDir: string): { db: string; reports: string; files: number } {
  fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDb = path.join(destDir, `batterylens-${stamp}.db`);
  const src = new DatabaseSync(dbPath, { readOnly: true });
  try {
    src.exec(`VACUUM INTO '${outDb.replace(/'/g, "''")}'`);
  } finally {
    src.close();
  }
  const outReports = path.join(destDir, `reports-${stamp}`);
  let files = 0;
  if (fs.existsSync(reportsDir)) {
    fs.cpSync(reportsDir, outReports, { recursive: true });
    files = fs.readdirSync(outReports, { recursive: true }).filter((f) => String(f).endsWith(".pdf")).length;
  } else fs.mkdirSync(outReports);
  return { db: outDb, reports: outReports, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(import.meta.dirname, "..");
  const dbPath = path.resolve(process.env.DATABASE_PATH || path.join(root, "data", "batterylens.db"));
  const reportsDir = path.resolve(process.env.REPORTS_DIR || path.join(root, "data", "reports"));
  const r = backup(path.resolve(process.argv[2] || path.join(root, "backup")), dbPath, reportsDir);
  console.log(`Database copy: ${r.db}\nReports copy:  ${r.reports} (${r.files} PDF files)`);
}
