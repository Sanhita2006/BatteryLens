import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Binary file storage for saved PDF reports. The database holds only the key, size and SHA-256. */
export interface FileStorage {
  put(userId: number, data: Buffer): { key: string; sha256: string };
  get(key: string): Buffer | null;
  remove(key: string): void;
  /** Cheap writability probe used by /api/health. */
  check(): { ok: boolean; detail?: string };
}

const KEY_RE = /^u\d{1,12}\/[0-9a-f]{32}\.pdf$/;

export function localStorageDriver(root = process.env.REPORTS_DIR || path.resolve(here, "..", "data", "reports")): FileStorage {
  const base = path.resolve(root);
  const resolve = (key: string) => {
    if (!KEY_RE.test(key)) throw new Error("invalid storage key");
    const full = path.resolve(base, key);
    if (!full.startsWith(base + path.sep)) throw new Error("invalid storage key");
    return full;
  };
  return {
    put(userId, data) {
      const key = `u${userId}/${crypto.randomBytes(16).toString("hex")}.pdf`;
      const full = resolve(key);
      fs.mkdirSync(path.dirname(full), { recursive: true, mode: 0o700 });
      fs.writeFileSync(full, data, { mode: 0o600, flag: "wx" });
      return { key, sha256: crypto.createHash("sha256").update(data).digest("hex") };
    },
    get(key) {
      try {
        return fs.readFileSync(resolve(key));
      } catch {
        return null;
      }
    },
    remove(key) {
      try {
        fs.unlinkSync(resolve(key));
      } catch {
        /* already gone */
      }
    },
    check() {
      try {
        fs.mkdirSync(base, { recursive: true, mode: 0o700 });
        fs.accessSync(base, fs.constants.W_OK);
        return { ok: true };
      } catch (e) {
        return { ok: false, detail: (e as NodeJS.ErrnoException).code || "not writable" };
      }
    },
  };
}
