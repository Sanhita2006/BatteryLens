// Loads .env.local first, then .env (dotenv never overrides a variable that is already set, so real environment
// variables win, then .env.local, then .env). `import "dotenv/config"` alone reads only `.env`, which made the
// documented `.env.local` setup silently ineffective.
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });
