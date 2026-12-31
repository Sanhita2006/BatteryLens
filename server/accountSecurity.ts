// Email verification, TOTP two-factor authentication (with recovery codes) and session management.
import type { NextFunction, Request, Response, Router } from "express";
import type { Db } from "./db";
import { tx } from "./db";
import { ValidationError, hit, newToken, sha256, verifyPassword, vEmail } from "./security";
import { sendVerificationEmail } from "./mailer";
import { emailDeliveryAvailable, isProd, linkBase, mfaAvailable, verificationRequired } from "./prod";
import { decryptSecret, encryptSecret, hashRecoveryCode, newRecoveryCodes, normalizeRecoveryCode } from "./secrets";
import { generateSecret, otpauthUri, verifyTotp } from "./totp";

export const VERIFY_HOURS = 24;
export const MFA_CHALLENGE_MIN = 5;
const iso = (ms: number) => new Date(ms).toISOString();

/** Verification is enforced only when it is requested AND emails can actually be delivered (so nobody is locked out). */
export const verificationEnforced = () => verificationRequired() && emailDeliveryAvailable();

export interface SecurityCtx {
  router: Router;
  db: Db;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  uid: (req: Request) => number;
  sessionIdOf: (req: Request) => string;
  wrap: (fn: (req: Request, res: Response) => Promise<void> | void) => (req: Request, res: Response, next: NextFunction) => void;
  ip: (req: Request) => string;
  startSession: (req: Request, res: Response, userId: number) => void;
  publicUser: (u: never) => unknown;
  userById: { get: (id: number) => unknown };
}

/** Creates a fresh single-use verification token (older unused ones are voided) and emails it. Returns the link (dev only use). */
export function issueVerification(db: Db, req: Request, user: { id: number; name: string; email: string }): string | null {
  const base = linkBase(req);
  if (!base) return null;
  const token = newToken();
  tx(db, () => {
    db.prepare("UPDATE email_verifications SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(iso(Date.now()), user.id);
    db.prepare("INSERT INTO email_verifications (user_id, token_hash, expires_at) VALUES (?, ?, ?)").run(user.id, sha256(token), iso(Date.now() + VERIFY_HOURS * 3600_000));
  });
  const link = `${base}/#/verify/${token}`;
  void sendVerificationEmail(user.email, user.name, link).catch((e: Error) => console.error("[BatteryLens] verification email failed:", e.message));
  return link;
}

/** Consumes one recovery code for the user (atomic). */
export function consumeRecoveryCode(db: Db, userId: number, code: string): boolean {
  if (normalizeRecoveryCode(code).length !== 10) return false;
  const r = db.prepare("UPDATE mfa_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL").run(iso(Date.now()), userId, hashRecoveryCode(code));
  return Number(r.changes) === 1;
}

/** Validates a TOTP code for the user and records the step so it cannot be replayed. */
export function consumeTotp(db: Db, userId: number, code: string): boolean {
  const u = db.prepare("SELECT mfa_secret_enc, mfa_last_step FROM users WHERE id = ?").get(userId) as { mfa_secret_enc: string | null; mfa_last_step: number | null } | undefined;
  if (!u?.mfa_secret_enc) return false;
  let secret: string;
  try { secret = decryptSecret(u.mfa_secret_enc); } catch { return false; }
  const step = verifyTotp(secret, code, u.mfa_last_step);
  if (step == null) return false;
  // compare-and-set: two parallel requests with the same code cannot both succeed
  const r = db.prepare("UPDATE users SET mfa_last_step = ? WHERE id = ? AND (mfa_last_step IS NULL OR mfa_last_step < ?)").run(step, userId, step);
  return Number(r.changes) === 1;
}

export function mountAccountSecurity(c: SecurityCtx) {
  const { router, db, requireAuth, uid, wrap, ip } = c;
  const tooMany = (res: Response, retryAfter: number, msg = "Too many attempts. Please wait a few minutes and try again.") => {
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({ error: msg });
  };

  /* ---------- email verification ---------- */
  router.post("/auth/verify", wrap((req, res) => {
    const lim = hit(`verify-ip:${ip(req)}`, 30, 3600_000);
    if (!lim.ok) return tooMany(res, lim.retryAfter);
    const token = typeof req.body?.token === "string" ? req.body.token.slice(0, 200) : "";
    const ok = token && tx(db, () => {
      const row = db.prepare("SELECT id, user_id FROM email_verifications WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?").get(sha256(token), iso(Date.now())) as { id: number; user_id: number } | undefined;
      if (!row) return false;
      const claimed = db.prepare("UPDATE email_verifications SET used_at = ? WHERE id = ? AND used_at IS NULL").run(iso(Date.now()), row.id);
      if (!Number(claimed.changes)) return false;
      db.prepare("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?").run(iso(Date.now()), iso(Date.now()), row.user_id);
      return true;
    });
    if (!ok) { res.status(400).json({ error: "This verification link is invalid or has expired." }); return; }
    res.json({ ok: true });
  }));

  router.post("/auth/resend-verification", wrap((req, res) => {
    if (!emailDeliveryAvailable()) { res.status(503).json({ error: "Email is not available on this server. Contact the site administrator." }); return; }
    const generic = { ok: true, message: "If that account exists and is not verified yet, a new verification link has been sent." };
    const email = (() => { try { return vEmail(req.body?.email); } catch { return null; } })();
    const a = hit(`resend-ip:${ip(req)}`, 10, 3600_000);
    const b = email ? hit(`resend-email:${email}`, 3, 3600_000) : { ok: true, retryAfter: 0 };
    if (!a.ok || !b.ok) { res.json(generic); return; }
    let devLink: string | undefined;
    const user = email ? (db.prepare("SELECT id, name, email, email_verified_at FROM users WHERE email = ?").get(email) as { id: number; name: string; email: string; email_verified_at: string | null } | undefined) : undefined;
    if (user && !user.email_verified_at) {
      const link = issueVerification(db, req, user);
      if (link && process.env.DEV_RETURN_RESET_LINK === "true" && !isProd()) devLink = link;
    }
    res.json(devLink ? { ...generic, devVerifyLink: devLink } : generic);
  }));

  /* ---------- second step of sign-in ---------- */
  router.post("/auth/mfa", wrap((req, res) => {
    const a = hit(`mfa-ip:${ip(req)}`, 30, 15 * 60_000);
    if (!a.ok) return tooMany(res, a.retryAfter);
    const token = typeof req.body?.mfaToken === "string" ? req.body.mfaToken.slice(0, 200) : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim().slice(0, 32) : "";
    const ch = token ? (db.prepare("SELECT id, user_id, expires_at, attempts FROM mfa_challenges WHERE id = ?").get(sha256(token)) as { id: string; user_id: number; expires_at: string; attempts: number } | undefined) : undefined;
    const fail = () => res.status(401).json({ error: "That code is not valid. Check the code and try again.", code: "mfa_invalid" });
    if (!ch || ch.expires_at < iso(Date.now())) { if (ch) db.prepare("DELETE FROM mfa_challenges WHERE id = ?").run(ch.id); res.status(401).json({ error: "This sign-in step expired. Please sign in again.", code: "mfa_expired" }); return; }
    const b = hit(`mfa-user:${ch.user_id}`, 10, 15 * 60_000);
    if (!b.ok) return tooMany(res, b.retryAfter);
    const used = db.prepare("UPDATE mfa_challenges SET attempts = attempts + 1 WHERE id = ? RETURNING attempts").get(ch.id) as { attempts: number };
    if (used.attempts > 5) { db.prepare("DELETE FROM mfa_challenges WHERE id = ?").run(ch.id); res.status(401).json({ error: "Too many wrong codes. Please sign in again.", code: "mfa_expired" }); return; }
    const isTotp = /^\d{6}$/.test(code);
    const ok = isTotp ? consumeTotp(db, ch.user_id, code) : consumeRecoveryCode(db, ch.user_id, code);
    if (!ok) return void fail();
    db.prepare("DELETE FROM mfa_challenges WHERE user_id = ?").run(ch.user_id);
    c.startSession(req, res, ch.user_id);
    res.json({ user: c.publicUser(c.userById.get(ch.user_id) as never), usedRecoveryCode: !isTotp });
  }));

  /* ---------- security overview, sessions ---------- */
  router.get("/account/security", requireAuth, wrap((req, res) => {
    const u = db.prepare("SELECT email_verified_at, mfa_enabled FROM users WHERE id = ?").get(uid(req)) as { email_verified_at: string | null; mfa_enabled: number };
    const left = (db.prepare("SELECT COUNT(*) c FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL").get(uid(req)) as { c: number }).c;
    const cur = c.sessionIdOf(req);
    const sessions = (db.prepare("SELECT id, created_at, last_seen, user_agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen DESC").all(uid(req), iso(Date.now())) as Array<{ id: string; created_at: string; last_seen: string; user_agent: string | null }>)
      .map((s) => ({ ref: s.id.slice(0, 12), createdAt: s.created_at, lastSeen: s.last_seen, userAgent: s.user_agent || "", current: s.id === cur }));
    res.json({
      emailVerified: !!u.email_verified_at,
      verificationEnforced: verificationEnforced(),
      mfa: { available: mfaAvailable(), enabled: !!u.mfa_enabled, recoveryCodesRemaining: left },
      sessions,
    });
  }));

  router.delete("/account/sessions/:ref", requireAuth, wrap((req, res) => {
    const ref = String(req.params.ref);
    if (!/^[0-9a-f]{12}$/.test(ref)) throw new ValidationError("ref", "Invalid session reference.");
    const r = db.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(id, 1, 12) = ? AND id <> ?").run(uid(req), ref, c.sessionIdOf(req));
    if (!Number(r.changes)) { res.status(404).json({ error: "Not found." }); return; }
    res.json({ ok: true });
  }));

  router.post("/account/sessions/revoke-others", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM sessions WHERE user_id = ? AND id <> ?").run(uid(req), c.sessionIdOf(req));
    res.json({ ok: true, revoked: Number(r.changes) });
  }));

  /* ---------- MFA management ---------- */
  const needMfa = (res: Response) => {
    if (mfaAvailable()) return true;
    res.status(503).json({ error: "Two-factor authentication is not enabled on this server (APP_SECRET is not configured)." });
    return false;
  };
  const passwordOk = async (req: Request, res: Response): Promise<boolean> => {
    const lim = hit(`mfa-manage:${uid(req)}`, 10, 15 * 60_000);
    if (!lim.ok) { tooMany(res, lim.retryAfter); return false; }
    const cur = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(uid(req)) as { password_hash: string };
    const pw = typeof req.body?.password === "string" ? req.body.password.slice(0, 128) : "";
    if (!(await verifyPassword(cur.password_hash, pw))) { res.status(403).json({ error: "Password is incorrect.", field: "password" }); return false; }
    return true;
  };

  router.post("/account/mfa/setup", requireAuth, wrap(async (req, res) => {
    if (!needMfa(res) || !(await passwordOk(req, res))) return;
    const u = db.prepare("SELECT email, mfa_enabled FROM users WHERE id = ?").get(uid(req)) as { email: string; mfa_enabled: number };
    if (u.mfa_enabled) { res.status(409).json({ error: "Two-factor authentication is already on." }); return; }
    const secret = generateSecret();
    db.prepare("UPDATE users SET mfa_secret_enc = ?, mfa_last_step = NULL WHERE id = ?").run(encryptSecret(secret), uid(req));
    res.json({ secret, otpauthUri: otpauthUri("BatteryLens", u.email, secret) });
  }));

  router.post("/account/mfa/enable", requireAuth, wrap((req, res) => {
    if (!needMfa(res)) return;
    const lim = hit(`mfa-manage:${uid(req)}`, 10, 15 * 60_000);
    if (!lim.ok) return tooMany(res, lim.retryAfter);
    const u = db.prepare("SELECT mfa_enabled, mfa_secret_enc FROM users WHERE id = ?").get(uid(req)) as { mfa_enabled: number; mfa_secret_enc: string | null };
    if (u.mfa_enabled) { res.status(409).json({ error: "Two-factor authentication is already on." }); return; }
    if (!u.mfa_secret_enc) { res.status(400).json({ error: "Start setup first." }); return; }
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!consumeTotp(db, uid(req), code)) { res.status(400).json({ error: "That code is not valid. Check your authenticator app and try again.", field: "code" }); return; }
    const codes = newRecoveryCodes(10);
    tx(db, () => {
      db.prepare("UPDATE users SET mfa_enabled = 1, updated_at = ? WHERE id = ?").run(iso(Date.now()), uid(req));
      db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(uid(req));
      const ins = db.prepare("INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (?, ?)");
      for (const k of codes) ins.run(uid(req), hashRecoveryCode(k));
    });
    res.json({ ok: true, recoveryCodes: codes });
  }));

  router.post("/account/mfa/disable", requireAuth, wrap(async (req, res) => {
    if (!needMfa(res) || !(await passwordOk(req, res))) return;
    const code = typeof req.body?.code === "string" ? req.body.code.trim().slice(0, 32) : "";
    const ok = /^\d{6}$/.test(code) ? consumeTotp(db, uid(req), code) : consumeRecoveryCode(db, uid(req), code);
    if (!ok) { res.status(400).json({ error: "That code is not valid.", field: "code" }); return; }
    tx(db, () => {
      db.prepare("UPDATE users SET mfa_enabled = 0, mfa_secret_enc = NULL, mfa_last_step = NULL, updated_at = ? WHERE id = ?").run(iso(Date.now()), uid(req));
      db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(uid(req));
    });
    res.json({ ok: true });
  }));
}
