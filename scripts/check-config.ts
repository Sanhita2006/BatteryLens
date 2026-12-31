// `npm run check:config` prints a production-readiness checklist for the current environment (.env.local / .env / real env vars).
// Run it on the server with NODE_ENV=production. Exit code 1 means at least one blocking error.
import "../server/env";
import { configIssues } from "../server/prod";

const issues = configIssues();
for (const i of issues) console.log(`${i.level === "ok" ? "[ ok ]" : i.level === "warn" ? "[warn]" : "[FAIL]"} ${i.message}`);
const errors = issues.filter((i) => i.level === "error").length, warns = issues.filter((i) => i.level === "warn").length;
console.log(`\n${errors} error(s), ${warns} warning(s). This checks configuration only; it does not prove the deployment is reachable, backed up or secure.`);
process.exit(errors ? 1 : 0);
