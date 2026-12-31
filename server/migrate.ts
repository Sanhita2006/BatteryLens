// `npm run db:migrate` — applies pending migrations to DATABASE_PATH (default data/batterylens.db) and moves any
// legacy PDF BLOBs (pre-v12 databases) into file storage (REPORTS_DIR, default data/reports).
import "./env";
import { finishStorageMigration, openDatabase } from "./db";
import { localStorageDriver } from "./storage";

const db = openDatabase();
const moved = finishStorageMigration(db, localStorageDriver());
console.log(`Database ready. Migrations are up to date. Legacy reports moved to file storage: ${moved.moved}, failed: ${moved.failed}.`);
db.close();
process.exit(moved.failed ? 1 : 0);
