import crypto from "crypto";
import { hash, verify } from "@node-rs/argon2";
import type { Request, Response } from "express";
import type { DatabaseSync, StatementSync } from "node:sqlite";

/* ---------- passwords: Argon2id (OWASP-recommended parameters), unique salt per hash ---------- */
const ARGON = { algorithm: 2 /* Argon2id */, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string) => hash(pw, ARGON);
export const verifyPassword = async (phc: string, pw: string) => {
  try {
    return await verify(phc, pw);
  } catch {
    return false;
  }
};
// Verified against when the email is unknown, so "no such user" costs the same time as "wrong password".
let dummy: Promise<string> | null = null;
export const dummyVerify = async (pw: string) => {
  dummy ??= hashPassword("not-a-real-password-" + crypto.randomBytes(8).toString("hex"));
  await verifyPassword(await dummy, pw);
};

/* ---------- tokens ---------- */
export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/* ---------- validation ---------- */
export class ValidationError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function vEmail(v: unknown): string {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!s || s.length > 254 || !EMAIL.test(s)) throw new ValidationError("email", "Enter a valid email address.");
  return s;
}
export function vName(v: unknown): string {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (s.length < 1 || s.length > 80) throw new ValidationError("name", "Enter your name (1-80 characters).");
  if (/[<>\u0000-\u001f]/.test(s)) throw new ValidationError("name", "Name contains characters that are not allowed.");
  return s;
}
/** At least 10 characters, a letter and a number, not the email itself. Max 128 (Argon2 DoS guard). */
export function vNewPassword(v: unknown, email?: string): string {
  const s = typeof v === "string" ? v : "";
  if (s.length < 10) throw new ValidationError("password", "Password must be at least 10 characters.");
  if (s.length > 128) throw new ValidationError("password", "Password must be at most 128 characters.");
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) throw new ValidationError("password", "Password must contain at least one letter and one number.");
  if (email && s.toLowerCase() === email.toLowerCase()) throw new ValidationError("password", "Password must not be your email address.");
  return s;
}
export function vText(v: unknown, field: string, max: number, required = false): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : null;
  if (s === null) throw new ValidationError(field, `${field} must be text.`);
  if (required && !s) throw new ValidationError(field, `${field} is required.`);
  if (s.length > max) throw new ValidationError(field, `${field} must be at most ${max} characters.`);
  return s.replace(/\u0000/g, "");
}
export function vNum(v: unknown, field: string, min: number, max: number, opts: { nullable?: boolean; int?: boolean } = {}): number | null {
  if (v == null || v === "") {
    if (opts.nullable) return null;
    throw new ValidationError(field, `${field} is required.`);
  }
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new ValidationError(field, `${field} must be a number between ${min} and ${max}.`);
  if (opts.int && !Number.isInteger(n)) throw new ValidationError(field, `${field} must be a whole number.`);
  return n;
}

/* ---------- client address ---------- */
/** Expands an IPv6 text address to 8 groups of 4 hex digits (handles "::" and a trailing IPv4 part). */
function expandIPv6(addr: string): string[] {
  let a = addr.toLowerCase().split("%")[0];
  const v4 = a.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [x, y, z, w] = v4.slice(1).map(Number);
    a = a.replace(v4[0], `${((x << 8) | y).toString(16)}:${((z << 8) | w).toString(16)}`);
  }
  const [head, tail] = a.split("::");
  const h = head ? head.split(":") : [];
  const tl = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const fill = tail !== undefined ? new Array(Math.max(0, 8 - h.length - tl.length)).fill("0") : [];
  return [...h, ...fill, ...tl].map((g) => g.padStart(4, "0")).slice(0, 8);
}

/**
 * The key used to rate-limit a caller. IPv4-mapped IPv6 collapses to IPv4; any other IPv6 address is reduced to its /64 prefix
 * (one subscriber is normally given a whole /64, so rotating inside it must not reset the limit).
 * `raw` should be Express's `req.ip`: Express only reads X-Forwarded-For when TRUST_PROXY is configured, so client-supplied
 * headers are ignored otherwise.
 */
export function normalizeIp(raw: string | undefined): string {
  let a = (raw || "").trim();
  if (!a) return "unknown";
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (a.includes(":")) {
    const g = expandIPv6(a);
    if (g.length < 4) return a;
    return `v6:${g.slice(0, 4).join(":")}::/64`;
  }
  return a;
}
export const clientIp = (req: Request): string => normalizeIp(req.ip || req.socket.remoteAddress);

/* ---------- rate limiting ---------- */
// Counters are kept in the SQLite database when one is bound (so limits survive restarts and are shared by every process that
// opens the same file). Without a bound database (or if it errors) an in-memory map is used so limiting never silently turns off.
type Bucket = { n: number; reset: number };
const buckets = new Map<string, Bucket>();
let rl: { upsert: StatementSync; clear: StatementSync; clearAll: StatementSync; sweep: StatementSync } | null = null;
let hitsSinceSweep = 0;

export function bindRateLimitStore(db: DatabaseSync | null) {
  if (!db) { rl = null; return; }
  rl = {
    upsert: db.prepare(
      `INSERT INTO rate_limits (key, n, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END,
         reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END
       RETURNING n, reset_at`,
    ),
    clear: db.prepare("DELETE FROM rate_limits WHERE substr(key, 1, length(?1)) = ?1"),
    clearAll: db.prepare("DELETE FROM rate_limits"),
    sweep: db.prepare("DELETE FROM rate_limits WHERE reset_at < ?1"),
  };
}

export function hit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  if (rl) {
    try {
      if (++hitsSinceSweep >= 200) { hitsSinceSweep = 0; rl.sweep.run(now); }
      const r = rl.upsert.get(key, now + windowMs, now) as { n: number; reset_at: number };
      return { ok: r.n <= limit, retryAfter: Math.max(1, Math.ceil((r.reset_at - now) / 1000)) };
    } catch (e) {
      console.error("[BatteryLens] rate-limit store error, using memory:", (e as Error).message);
      rl = null;
    }
  }
  if (buckets.size > 5000) for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  let b = buckets.get(key);
  if (!b || b.reset < now) b = { n: 0, reset: now + windowMs };
  b.n++;
  buckets.set(key, b);
  return { ok: b.n <= limit, retryAfter: Math.ceil((b.reset - now) / 1000) };
}
export const clearHits = (prefix: string) => {
  for (const k of buckets.keys()) if (k.startsWith(prefix)) buckets.delete(k);
  try { rl?.clear.run(prefix); } catch { /* store unavailable */ }
};
export const resetAllLimits = () => {
  buckets.clear();
  try { rl?.clearAll.run(); } catch { /* store unavailable */ }
};

/* ---------- cookies ---------- */
export const SESSION_COOKIE = "bl_session";
export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* ignore malformed cookie */
    }
  }
  return out;
}
export const cookieSecure = () => process.env.COOKIE_SECURE === "true" || (process.env.COOKIE_SECURE !== "false" && process.env.NODE_ENV === "production");
export function setSessionCookie(res: Response, token: string, maxAgeSec: number) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${cookieSecure() ? "; Secure" : ""}`);
}
export function clearSessionCookie(res: Response) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cookieSecure() ? "; Secure" : ""}`);
}
