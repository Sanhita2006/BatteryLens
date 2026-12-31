import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { tx, type Db } from "./db";
import type { FileStorage } from "./storage";
import bundle from "../src/data/modelBundle.json" with { type: "json" };
import pkg from "../package.json" with { type: "json" };
import {
  ValidationError, SESSION_COOKIE, parseCookies, setSessionCookie, clearSessionCookie,
  hashPassword, verifyPassword, dummyVerify, newToken, sha256, hit, clearHits, clientIp, bindRateLimitStore,
  vEmail, vName, vNewPassword, vText, vNum,
} from "./security";
import { sendResetEmail } from "./mailer";
import { emailDeliveryAvailable, isProd, linkBase } from "./prod";
import { issueVerification, mountAccountSecurity, verificationEnforced, MFA_CHALLENGE_MIN } from "./accountSecurity";

type AuthedReq = Request & { user: { id: number; name: string; email: string; created_at: string }; sessionId: string };

const SESSION_DAYS = () => Math.max(1, Number(process.env.SESSION_DAYS) || 14);
const RESET_MIN = 30;
const CAPS = { vehicles: 50, analyses: 500, reports: 100, listings: 200 };
const MAX_PDF = 3 * 1024 * 1024;
const CHEMISTRIES = ["NCA/LCO", "NMC", "LFP"];
const iso = (ms: number) => new Date(ms).toISOString();

const MODEL_META = {
  appVersion: (pkg as { version: string }).version,
  modelSource: (bundle as { source_of_truth?: string }).source_of_truth ?? "unknown",
  dataset: (bundle as { comparison?: { dataset?: string } }).comparison?.dataset ?? "unknown",
  randomSeed: (bundle as { comparison?: { random_seed?: number } }).comparison?.random_seed ?? null,
  inference: "browser (TypeScript tree-ensemble evaluator over src/data/modelBundle.json)",
  note: "Trained on NASA PCoE laboratory cells; not validated on real electric vehicles.",
};

const publicUser = (u: { id: number; name: string; email: string; created_at: string }) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.created_at });

const wrap = (fn: (req: Request, res: Response) => Promise<void> | void) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

/** Mounts /api/auth, /api/account, /api/garage, /api/analyses, /api/reports, /api/listings. Call after express.json(). */
export function mountAccountApi(app: Express, db: Db, storage: FileStorage) {
  const router = express.Router();
  const ip = clientIp;
  bindRateLimitStore(db);

  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  // CSRF: browsers cannot add a custom header cross-site without a CORS preflight, which we never grant.
  // We also reject a cross-origin Origin header outright.
  router.use((req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    if (req.get("x-requested-with") !== "BatteryLens") {
      res.status(403).json({ error: "Missing request header." });
      return;
    }
    const origin = req.get("origin");
    if (origin) {
      try {
        if (new URL(origin).host !== req.get("host")) {
          res.status(403).json({ error: "Cross-origin request blocked." });
          return;
        }
      } catch {
        res.status(403).json({ error: "Bad origin." });
        return;
      }
    }
    next();
  });

  /* ---------- sessions ---------- */
  const q = {
    userByEmail: db.prepare("SELECT * FROM users WHERE email = ?"),
    userById: db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?"),
    insertUser: db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)"),
    insertSession: db.prepare("INSERT INTO sessions (id, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)"),
    sessionJoin: db.prepare(
      "SELECT s.id AS sid, s.expires_at, u.id, u.name, u.email, u.created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?",
    ),
    touchSession: db.prepare("UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?"),
    delSession: db.prepare("DELETE FROM sessions WHERE id = ?"),
    delUserSessions: db.prepare("DELETE FROM sessions WHERE user_id = ?"),
    delOtherSessions: db.prepare("DELETE FROM sessions WHERE user_id = ? AND id <> ?"),
    purgeSessions: db.prepare("DELETE FROM sessions WHERE expires_at < ?"),
  };

  function startSession(req: Request, res: Response, userId: number) {
    const token = newToken();
    const days = SESSION_DAYS();
    q.insertSession.run(sha256(token), userId, iso(Date.now() + days * 86400000), (req.get("user-agent") || "").slice(0, 200));
    setSessionCookie(res, token, days * 86400);
    q.purgeSessions.run(iso(Date.now()));
  }

  function loadSession(req: Request, res: Response) {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (!token) return null;
    const row = q.sessionJoin.get(sha256(token)) as
      | { sid: string; expires_at: string; id: number; name: string; email: string; created_at: string }
      | undefined;
    if (!row) return null;
    if (row.expires_at < iso(Date.now())) {
      q.delSession.run(row.sid);
      clearSessionCookie(res);
      return null;
    }
    // sliding expiry, written at most once every 10 minutes
    const days = SESSION_DAYS();
    q.touchSession.run(iso(Date.now()), iso(Date.now() + days * 86400000), row.sid);
    return { sessionId: row.sid, user: { id: row.id, name: row.name, email: row.email, created_at: row.created_at } };
  }

  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    const s = loadSession(req, res);
    if (!s) {
      res.status(401).json({ error: "Please sign in." });
      return;
    }
    (req as AuthedReq).user = s.user;
    (req as AuthedReq).sessionId = s.sessionId;
    next();
  };
  const uid = (req: Request) => (req as AuthedReq).user.id;

  const idParam = (req: Request): number => {
    const n = Number(req.params.id);
    if (!Number.isInteger(n) || n < 1) throw new ValidationError("id", "Invalid id.");
    return n;
  };
  const notFound = (res: Response) => res.status(404).json({ error: "Not found." });
  const countOf = (table: string, userId: number) => (db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE user_id = ?`).get(userId) as { c: number }).c;

  /* ---------- auth ---------- */
  router.post("/auth/register", wrap(async (req, res) => {
    const lim = hit(`reg:${ip(req)}`, 10, 3600_000);
    if (!lim.ok) { res.setHeader("Retry-After", String(lim.retryAfter)); res.status(429).json({ error: "Too many sign-ups from this address. Try again later." }); return; }
    const body = req.body ?? {};
    const name = vName(body.name);
    const email = vEmail(body.email);
    const password = vNewPassword(body.password, email);
    if (typeof body.confirmPassword === "string" && body.confirmPassword !== password) throw new ValidationError("confirmPassword", "Passwords do not match.");
    if (q.userByEmail.get(email)) { res.status(409).json({ error: "An account with this email already exists.", field: "email" }); return; }
    const hash = await hashPassword(password);
    const mustVerify = verificationEnforced();
    let id: number;
    try {
      // user row and first session are created together or not at all (no session while the email is still unverified)
      id = tx(db, () => {
        const uid2 = Number(q.insertUser.run(name, email, hash).lastInsertRowid);
        if (!mustVerify) startSession(req, res, uid2);
        return uid2;
      });
    } catch {
      clearSessionCookie(res);
      res.status(409).json({ error: "An account with this email already exists.", field: "email" });
      return;
    }
    if (mustVerify) {
      const link = issueVerification(db, req, { id, name, email });
      const dev = link && process.env.DEV_RETURN_RESET_LINK === "true" && !isProd() ? { devVerifyLink: link } : {};
      res.status(201).json({ verificationRequired: true, message: "Account created. Check your email and open the link to verify your address, then sign in.", ...dev });
      return;
    }
    res.status(201).json({ user: publicUser(q.userById.get(id) as never) });
  }));

  router.post("/auth/login", wrap(async (req, res) => {
    const body = req.body ?? {};
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    const password = typeof body.password === "string" ? body.password.slice(0, 128) : "";
    const a = hit(`login-ip:${ip(req)}`, 30, 15 * 60_000);
    const b = hit(`login-email:${email}`, 10, 15 * 60_000);
    if (!a.ok || !b.ok) {
      res.setHeader("Retry-After", String(Math.max(a.retryAfter, b.retryAfter)));
      res.status(429).json({ error: "Too many sign-in attempts. Please wait a few minutes and try again." });
      return;
    }
    const user = email ? (q.userByEmail.get(email) as { id: number; password_hash: string } | undefined) : undefined;
    let ok = false;
    if (user) ok = await verifyPassword(user.password_hash, password);
    else await dummyVerify(password);
    if (!user || !ok) { res.status(401).json({ error: "Incorrect email or password." }); return; }
    const sec = db.prepare("SELECT email_verified_at, mfa_enabled FROM users WHERE id = ?").get(user.id) as { email_verified_at: string | null; mfa_enabled: number };
    if (verificationEnforced() && !sec.email_verified_at) {
      res.status(403).json({ error: "Please verify your email address first. Check your inbox for the link, or request a new one.", code: "email_not_verified" });
      return;
    }
    clearHits(`login-email:${email}`);
    if (sec.mfa_enabled) {
      // password was right: hand out a short-lived challenge, not a session
      const token = newToken();
      db.prepare("DELETE FROM mfa_challenges WHERE user_id = ? OR expires_at < ?").run(user.id, iso(Date.now()));
      db.prepare("INSERT INTO mfa_challenges (id, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), user.id, iso(Date.now() + MFA_CHALLENGE_MIN * 60_000));
      res.json({ mfaRequired: true, mfaToken: token });
      return;
    }
    startSession(req, res, user.id);
    res.json({ user: publicUser(q.userById.get(user.id) as never) });
  }));

  router.post("/auth/logout", wrap((req, res) => {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token) q.delSession.run(sha256(token));
    clearSessionCookie(res);
    res.json({ ok: true });
  }));

  router.get("/auth/me", wrap((req, res) => {
    const s = loadSession(req, res);
    res.json({ user: s ? publicUser(s.user) : null });
  }));

  router.post("/auth/forgot", wrap(async (req, res) => {
    // Same answer for every address, so availability never reveals whether an account exists.
    if (!emailDeliveryAvailable()) {
      res.status(503).json({ error: "Password reset by email is not available on this server. Contact the site administrator." });
      return;
    }
    const generic = { ok: true, message: "If an account exists for that email, a reset link has been sent." };
    const email = (() => { try { return vEmail(req.body?.email); } catch { return null; } })();
    const a = hit(`forgot-ip:${ip(req)}`, 10, 3600_000);
    const b = email ? hit(`forgot-email:${email}`, 3, 3600_000) : { ok: true, retryAfter: 0 };
    if (!a.ok || !b.ok) { res.json(generic); return; }
    let devLink: string | undefined;
    if (email) {
      const user = q.userByEmail.get(email) as { id: number; name: string } | undefined;
      const base = linkBase(req);
      if (user && base) {
        const token = newToken();
        db.prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)").run(user.id, sha256(token), iso(Date.now() + RESET_MIN * 60_000));
        const link = `${base}/#/reset/${token}`;
        // Not awaited: an SMTP round trip only happens for existing accounts, so awaiting it would let response time reveal which emails are registered.
        void sendResetEmail(email, user.name, link).catch((e: Error) => console.error("[BatteryLens] reset email failed:", e.message));
        if (process.env.DEV_RETURN_RESET_LINK === "true" && !isProd()) devLink = link;
      }
    }
    res.json(devLink ? { ...generic, devResetLink: devLink } : generic);
  }));

  router.post("/auth/reset", wrap(async (req, res) => {
    const lim = hit(`reset-ip:${ip(req)}`, 20, 3600_000);
    if (!lim.ok) { res.status(429).json({ error: "Too many attempts. Try again later." }); return; }
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const row = token
      ? (db.prepare("SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?").get(sha256(token)) as
          | { id: number; user_id: number; expires_at: string; used_at: string | null } | undefined)
      : undefined;
    if (!row || row.used_at || row.expires_at < iso(Date.now())) { res.status(400).json({ error: "This reset link is invalid or has expired." }); return; }
    const user = q.userById.get(row.user_id) as { id: number; email: string };
    const password = vNewPassword(req.body?.password, user.email);
    const hash = await hashPassword(password);
    const claimed = tx(db, () => {
      // claim the token atomically so two concurrent requests cannot both use it
      const c = db.prepare("UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL").run(iso(Date.now()), row.id);
      if (!c.changes) return false;
      db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hash, iso(Date.now()), user.id);
      db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(iso(Date.now()), user.id);
      q.delUserSessions.run(user.id);
      return true;
    });
    if (!claimed) { res.status(400).json({ error: "This reset link is invalid or has expired." }); return; }
    res.json({ ok: true });
  }));

  /* ---------- account ---------- */
  router.patch("/account/profile", requireAuth, wrap(async (req, res) => {
    const name = vName(req.body?.name);
    const email = vEmail(req.body?.email);
    const cur = db.prepare("SELECT email, password_hash FROM users WHERE id = ?").get(uid(req)) as { email: string; password_hash: string };
    const changing = email !== cur.email;
    if (changing) {
      // Changing the sign-in/reset address is a takeover primitive, so it needs the current password.
      const lim = hit(`pw-change:${uid(req)}`, 10, 15 * 60_000);
      if (!lim.ok) { res.status(429).json({ error: "Too many attempts. Try again later." }); return; }
      const pw = typeof req.body?.currentPassword === "string" ? req.body.currentPassword.slice(0, 128) : "";
      if (!(await verifyPassword(cur.password_hash, pw))) { res.status(403).json({ error: "Enter your current password to change your email address.", field: "currentPassword" }); return; }
    }
    const clash = q.userByEmail.get(email) as { id: number } | undefined;
    if (clash && clash.id !== uid(req)) { res.status(409).json({ error: "That email is already in use.", field: "email" }); return; }
    db.prepare("UPDATE users SET name = ?, email = ?, email_verified_at = CASE WHEN ? THEN NULL ELSE email_verified_at END, updated_at = ? WHERE id = ?").run(name, email, changing ? 1 : 0, iso(Date.now()), uid(req));
    if (changing) {
      q.delOtherSessions.run(uid(req), (req as AuthedReq).sessionId);
      if (verificationEnforced()) issueVerification(db, req, { id: uid(req), name, email });
    }
    res.json({ user: publicUser(q.userById.get(uid(req)) as never) });
  }));

  router.post("/account/password", requireAuth, wrap(async (req, res) => {
    const lim = hit(`pw-change:${uid(req)}`, 10, 15 * 60_000);
    if (!lim.ok) { res.status(429).json({ error: "Too many attempts. Try again later." }); return; }
    const cur = db.prepare("SELECT password_hash, email FROM users WHERE id = ?").get(uid(req)) as { password_hash: string; email: string };
    const current = typeof req.body?.currentPassword === "string" ? req.body.currentPassword.slice(0, 128) : "";
    if (!(await verifyPassword(cur.password_hash, current))) { res.status(403).json({ error: "Current password is incorrect.", field: "currentPassword" }); return; }
    const next = vNewPassword(req.body?.newPassword, cur.email);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(await hashPassword(next), iso(Date.now()), uid(req));
    q.delOtherSessions.run(uid(req), (req as AuthedReq).sessionId);
    res.json({ ok: true });
  }));

  router.delete("/account", requireAuth, wrap(async (req, res) => {
    const cur = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(uid(req)) as { password_hash: string };
    const pw = typeof req.body?.password === "string" ? req.body.password.slice(0, 128) : "";
    if (!(await verifyPassword(cur.password_hash, pw))) { res.status(403).json({ error: "Password is incorrect.", field: "password" }); return; }
    const keys = (db.prepare("SELECT storage_key FROM reports WHERE user_id = ?").all(uid(req)) as Array<{ storage_key: string }>).map((r) => r.storage_key);
    db.prepare("DELETE FROM users WHERE id = ?").run(uid(req)); // cascades to every owned row (incl. chats)
    for (const k of keys) storage.remove(k);
    clearSessionCookie(res);
    res.json({ ok: true });
  }));

  mountAccountSecurity({
    router, db, requireAuth, uid, wrap, ip, startSession,
    sessionIdOf: (req) => (req as AuthedReq).sessionId,
    publicUser: publicUser as never,
    userById: q.userById,
  });

  /* ---------- garage ---------- */
  const readVehicle = (b: Record<string, unknown>) => {
    const chem = b.chemistry == null || b.chemistry === "" ? null : String(b.chemistry);
    if (chem !== null && !CHEMISTRIES.includes(chem)) throw new ValidationError("chemistry", "Unknown battery chemistry.");
    return {
      name: vText(b.name, "name", 80, true),
      model: vText(b.model, "model", 80, true),
      year: vNum(b.year, "year", 1990, new Date().getFullYear() + 1, { int: true }) as number,
      battery_kwh: vNum(b.battery_kwh, "battery_kwh", 5, 300) as number,
      chemistry: chem,
      odometer_km: vNum(b.odometer_km, "odometer_km", 0, 2_000_000, { nullable: true }),
      notes: vText(b.notes, "notes", 1000),
    };
  };
  const vehicleOut = (r: Record<string, unknown>) => ({
    id: r.id, name: r.name, model: r.model, year: r.year, batteryKwh: r.battery_kwh, chemistry: r.chemistry,
    odometerKm: r.odometer_km, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at,
  });
  const toVehicleBody = (b: Record<string, unknown>) => ({ ...b, battery_kwh: b.batteryKwh ?? b.battery_kwh, odometer_km: b.odometerKm ?? b.odometer_km });

  router.get("/garage", requireAuth, wrap((req, res) => {
    const rows = db.prepare("SELECT * FROM vehicles WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(uid(req));
    res.json({ vehicles: rows.map(vehicleOut) });
  }));
  router.post("/garage", requireAuth, wrap((req, res) => {
    const v = readVehicle(toVehicleBody(req.body ?? {}));
    const id = tx(db, () => {
      if (countOf("vehicles", uid(req)) >= CAPS.vehicles) return null;
      return Number(db.prepare("INSERT INTO vehicles (user_id, name, model, year, battery_kwh, chemistry, odometer_km, notes) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(req), v.name, v.model, v.year, v.battery_kwh, v.chemistry, v.odometer_km, v.notes).lastInsertRowid);
    });
    if (id === null) { res.status(409).json({ error: `Garage is full (${CAPS.vehicles} vehicles).` }); return; }
    res.status(201).json({ vehicle: vehicleOut(db.prepare("SELECT * FROM vehicles WHERE id = ? AND user_id = ?").get(id, uid(req)) as never) });
  }));
  router.put("/garage/:id", requireAuth, wrap((req, res) => {
    const id = idParam(req);
    const v = readVehicle(toVehicleBody(req.body ?? {}));
    const r = db.prepare("UPDATE vehicles SET name=?, model=?, year=?, battery_kwh=?, chemistry=?, odometer_km=?, notes=?, updated_at=? WHERE id=? AND user_id=?")
      .run(v.name, v.model, v.year, v.battery_kwh, v.chemistry, v.odometer_km, v.notes, iso(Date.now()), id, uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ vehicle: vehicleOut(db.prepare("SELECT * FROM vehicles WHERE id = ? AND user_id = ?").get(id, uid(req)) as never) });
  }));
  router.delete("/garage/:id", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM vehicles WHERE id = ? AND user_id = ?").run(idParam(req), uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ ok: true });
  }));

  /* ---------- analyses ---------- */
  const INPUT_KEYS: Record<string, [number, number]> = {
    vehicle_age_years: [0, 40], odometer_km: [0, 2_000_000], dc_fast_charge_share: [0, 1],
    pct_charges_to_100: [0, 1], avg_climate_temp_c: [-60, 70], rated_capacity_kwh: [5, 300],
  };
  const readAnalysis = (b: Record<string, unknown>) => {
    const inp = b.inputs as Record<string, unknown> | undefined;
    if (!inp || typeof inp !== "object" || Array.isArray(inp)) throw new ValidationError("inputs", "inputs is required.");
    const inputs: Record<string, unknown> = {};
    for (const [k, [lo, hi]] of Object.entries(INPUT_KEYS)) inputs[k] = vNum(inp[k], k, lo, hi);
    if (!CHEMISTRIES.includes(String(inp.chemistry))) throw new ValidationError("chemistry", "Unknown battery chemistry.");
    inputs.chemistry = inp.chemistry;
    inputs.dashboard_claimed_km = vNum(inp.dashboard_claimed_km, "dashboard_claimed_km", 0, 2000, { nullable: true });

    const kn = (b.known ?? {}) as Record<string, unknown>;
    if (typeof kn !== "object" || Array.isArray(kn) || Object.keys(kn).length > 20) throw new ValidationError("known", "known is invalid.");
    const known: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(kn)) {
      if (!/^[a-z0-9_]{1,40}$/.test(k) || typeof v !== "boolean") throw new ValidationError("known", "known is invalid.");
      known[k] = v;
    }
    const co = b.conditions as Record<string, unknown> | undefined;
    if (!co || typeof co !== "object") throw new ValidationError("conditions", "conditions is required.");
    if (typeof co.ac_on !== "boolean") throw new ValidationError("ac_on", "ac_on must be true or false.");
    const conditions = {
      driving_temp_c: vNum(co.driving_temp_c, "driving_temp_c", -60, 80),
      speed_kmh: vNum(co.speed_kmh, "speed_kmh", 0, 250),
      ac_on: co.ac_on,
    };
    const res = (b.result ?? {}) as Record<string, unknown>;
    const r = {
      soh: vNum(res.sohPointPct, "sohPointPct", 0, 120) as number,
      sohLo: vNum(res.sohLowPct, "sohLowPct", 0, 120) as number,
      sohHi: vNum(res.sohHighPct, "sohHighPct", 0, 120) as number,
      rng: vNum(res.rangePointKm, "rangePointKm", 0, 3000) as number,
      rngLo: vNum(res.rangeLowKm, "rangeLowKm", 0, 3000) as number,
      rngHi: vNum(res.rangeHighKm, "rangeHighKm", 0, 3000) as number,
      claimed: vNum(res.dashboardClaimedKm, "dashboardClaimedKm", 0, 3000, { nullable: true }),
    };
    const shapRaw = b.shap as { base?: unknown; contributions?: unknown } | undefined;
    let shap: { base: number; contributions: Array<{ feature: string; label: string; valueDisplay: string; shapPct: number }> } | null = null;
    if (shapRaw && typeof shapRaw === "object") {
      const list = Array.isArray(shapRaw.contributions) ? shapRaw.contributions : null;
      if (!list || list.length > 8) throw new ValidationError("shap", "shap is invalid.");
      shap = {
        base: vNum(shapRaw.base, "shap.base", -200, 200) as number,
        contributions: list.map((c) => {
          const o = c as Record<string, unknown>;
          return {
            feature: vText(o.feature, "shap.feature", 40, true), label: vText(o.label, "shap.label", 80, true),
            valueDisplay: vText(o.valueDisplay, "shap.valueDisplay", 60), shapPct: vNum(o.shapPct, "shap.shapPct", -200, 200) as number,
          };
        }),
      };
    }
    const narrativeSource = b.narrativeSource == null ? null : String(b.narrativeSource);
    if (narrativeSource !== null && narrativeSource !== "gemini" && narrativeSource !== "template") throw new ValidationError("narrativeSource", "narrativeSource must be gemini or template.");
    return { inputs, known, conditions, r, shap, narrativeSource, title: vText(b.title, "title", 120), vehicleId: b.vehicleId == null ? null : (vNum(b.vehicleId, "vehicleId", 1, 1e12, { int: true }) as number) };
  };
  const analysisOut = (r: Record<string, unknown>, full = false) => ({
    id: r.id, vehicleId: r.vehicle_id, title: r.title, createdAt: r.created_at,
    sohPct: r.soh_pct, sohLowPct: r.soh_low_pct, sohHighPct: r.soh_high_pct,
    rangeKm: r.range_km, rangeLowKm: r.range_low_km, rangeHighKm: r.range_high_km, dashboardClaimedKm: r.dashboard_claimed_km,
    ...(full ? {
      inputs: JSON.parse(String(r.inputs_json)), known: JSON.parse(String(r.known_json)), conditions: JSON.parse(String(r.conditions_json)),
      shap: r.shap_json ? { base: r.shap_base_pct, contributions: JSON.parse(String(r.shap_json)) } : null,
      modelMeta: r.model_meta_json ? JSON.parse(String(r.model_meta_json)) : null,
      narrativeSource: r.narrative_source ?? null,
    } : {}),
  });

  router.get("/analyses", requireAuth, wrap((req, res) => {
    const rows = db.prepare("SELECT * FROM analyses WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(uid(req));
    res.json({ analyses: rows.map((r) => analysisOut(r)) });
  }));
  router.post("/analyses", requireAuth, wrap((req, res) => {
    const a = readAnalysis(req.body ?? {});
    const title = a.title || `Analysis ${new Date().toISOString().slice(0, 10)}`;
    // Provenance is stamped by the server from the shipped model bundle, never taken from the client.
    const meta = JSON.stringify(MODEL_META);
    const id = tx(db, () => {
      if (a.vehicleId != null && !db.prepare("SELECT 1 FROM vehicles WHERE id = ? AND user_id = ?").get(a.vehicleId, uid(req))) throw new ValidationError("vehicleId", "Unknown vehicle.");
      if (countOf("analyses", uid(req)) >= CAPS.analyses) return null;
      return Number(db.prepare(
        `INSERT INTO analyses (user_id, vehicle_id, title, inputs_json, known_json, conditions_json, soh_pct, soh_low_pct, soh_high_pct, range_km, range_low_km, range_high_km, dashboard_claimed_km, shap_json, shap_base_pct, model_meta_json, narrative_source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(uid(req), a.vehicleId, title, JSON.stringify(a.inputs), JSON.stringify(a.known), JSON.stringify(a.conditions), a.r.soh, a.r.sohLo, a.r.sohHi, a.r.rng, a.r.rngLo, a.r.rngHi, a.r.claimed,
        a.shap ? JSON.stringify(a.shap.contributions) : null, a.shap ? a.shap.base : null, meta, a.narrativeSource).lastInsertRowid);
    });
    if (id === null) { res.status(409).json({ error: `History is full (${CAPS.analyses} saved analyses). Delete some first.` }); return; }
    res.status(201).json({ analysis: analysisOut(db.prepare("SELECT * FROM analyses WHERE id = ? AND user_id = ?").get(id, uid(req)) as never, true) });
  }));
  router.get("/analyses/:id", requireAuth, wrap((req, res) => {
    const r = db.prepare("SELECT * FROM analyses WHERE id = ? AND user_id = ?").get(idParam(req), uid(req));
    if (!r) return void notFound(res);
    res.json({ analysis: analysisOut(r as never, true) });
  }));
  router.delete("/analyses/:id", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM analyses WHERE id = ? AND user_id = ?").run(idParam(req), uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ ok: true });
  }));

  /* ---------- reports (PDF blobs) ---------- */
  const reportOut = (r: Record<string, unknown>) => ({ id: r.id, analysisId: r.analysis_id, title: r.title, filename: r.filename, sizeBytes: r.size_bytes, createdAt: r.created_at });
  const safeName = (s: string) => (s.replace(/[^A-Za-z0-9._ -]+/g, "").trim().slice(0, 80) || "batterylens_report");
  const REPORT_COLS = "id, analysis_id, title, filename, size_bytes, created_at";

  router.get("/reports", requireAuth, wrap((req, res) => {
    const rows = db.prepare(`SELECT ${REPORT_COLS} FROM reports WHERE user_id = ? ORDER BY created_at DESC, id DESC`).all(uid(req));
    res.json({ reports: rows.map(reportOut) });
  }));
  router.post("/reports", requireAuth, wrap((req, res) => {
    const b = req.body ?? {};
    const title = vText(b.title, "title", 120) || "BatteryLens report";
    const b64 = typeof b.pdf === "string" ? b.pdf : "";
    if (!b64 || b64.length > Math.ceil((MAX_PDF * 4) / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new ValidationError("pdf", "PDF data is missing, invalid or larger than 3 MB.");
    const buf = Buffer.from(b64, "base64");
    if (buf.length > MAX_PDF || buf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ValidationError("pdf", "That is not a valid PDF file.");
    let analysisId: number | null = null;
    if (b.analysisId != null) analysisId = vNum(b.analysisId, "analysisId", 1, 1e12, { int: true }) as number;
    const filename = `${safeName(title).replace(/\s+/g, "_")}.pdf`;
    // File first, then the row inside a transaction; if the row cannot be written the file is removed again.
    const put = storage.put(uid(req), buf);
    let id: number | null;
    try {
      id = tx(db, () => {
        if (analysisId !== null && !db.prepare("SELECT 1 FROM analyses WHERE id = ? AND user_id = ?").get(analysisId, uid(req))) throw new ValidationError("analysisId", "Unknown analysis.");
        if (countOf("reports", uid(req)) >= CAPS.reports) return null;
        return Number(db.prepare("INSERT INTO reports (user_id, analysis_id, title, filename, size_bytes, sha256, storage_key) VALUES (?,?,?,?,?,?,?)")
          .run(uid(req), analysisId, title, filename, buf.length, put.sha256, put.key).lastInsertRowid);
      });
    } catch (e) {
      storage.remove(put.key);
      throw e;
    }
    if (id === null) { storage.remove(put.key); res.status(409).json({ error: `Report library is full (${CAPS.reports}). Delete some first.` }); return; }
    res.status(201).json({ report: reportOut(db.prepare(`SELECT ${REPORT_COLS} FROM reports WHERE id = ? AND user_id = ?`).get(id, uid(req)) as never) });
  }));
  router.get("/reports/:id/download", requireAuth, wrap((req, res) => {
    const r = db.prepare("SELECT filename, storage_key, sha256 FROM reports WHERE id = ? AND user_id = ?").get(idParam(req), uid(req)) as { filename: string; storage_key: string; sha256: string } | undefined;
    if (!r) return void notFound(res);
    const buf = storage.get(r.storage_key);
    if (!buf) { res.status(410).json({ error: "The stored file for this report is missing." }); return; }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName(r.filename)}"`);
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("ETag", `"${r.sha256}"`);
    res.end(buf);
  }));
  router.delete("/reports/:id", requireAuth, wrap((req, res) => {
    const row = db.prepare("SELECT storage_key FROM reports WHERE id = ? AND user_id = ?").get(idParam(req), uid(req)) as { storage_key: string } | undefined;
    if (!row) return void notFound(res);
    db.prepare("DELETE FROM reports WHERE id = ? AND user_id = ?").run(idParam(req), uid(req));
    storage.remove(row.storage_key);
    res.json({ ok: true });
  }));

  /* ---------- saved listings ---------- */
  const readListing = (b: Record<string, unknown>) => {
    const url = vText(b.url, "url", 500);
    if (url && !/^https?:\/\//i.test(url)) throw new ValidationError("url", "Link must start with http:// or https://");
    return {
      title: vText(b.title, "title", 120, true), url, price: vText(b.price, "price", 40),
      notes: vText(b.notes, "notes", 2000), listing_text: vText(b.listingText ?? b.listing_text, "listingText", 20000),
    };
  };
  const listingOut = (r: Record<string, unknown>) => ({ id: r.id, title: r.title, url: r.url, price: r.price, notes: r.notes, listingText: r.listing_text, createdAt: r.created_at, updatedAt: r.updated_at });

  router.get("/listings", requireAuth, wrap((req, res) => {
    res.json({ listings: db.prepare("SELECT * FROM listings WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(uid(req)).map(listingOut) });
  }));
  router.post("/listings", requireAuth, wrap((req, res) => {
    const l = readListing(req.body ?? {});
    const id = tx(db, () => countOf("listings", uid(req)) >= CAPS.listings ? null
      : Number(db.prepare("INSERT INTO listings (user_id, title, url, price, notes, listing_text) VALUES (?,?,?,?,?,?)").run(uid(req), l.title, l.url, l.price, l.notes, l.listing_text).lastInsertRowid));
    if (id === null) { res.status(409).json({ error: `Saved listings are full (${CAPS.listings}).` }); return; }
    res.status(201).json({ listing: listingOut(db.prepare("SELECT * FROM listings WHERE id = ? AND user_id = ?").get(id, uid(req)) as never) });
  }));
  router.put("/listings/:id", requireAuth, wrap((req, res) => {
    const id = idParam(req);
    const l = readListing(req.body ?? {});
    const r = db.prepare("UPDATE listings SET title=?, url=?, price=?, notes=?, listing_text=?, updated_at=? WHERE id=? AND user_id=?").run(l.title, l.url, l.price, l.notes, l.listing_text, iso(Date.now()), id, uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ listing: listingOut(db.prepare("SELECT * FROM listings WHERE id = ? AND user_id = ?").get(id, uid(req)) as never) });
  }));
  router.delete("/listings/:id", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM listings WHERE id = ? AND user_id = ?").run(idParam(req), uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ ok: true });
  }));

  /* ---------- assistant conversations (signed-in users only; written by POST /api/assistant) ---------- */
  const chatOut = (r: Record<string, unknown>) => ({ id: r.id, title: r.title, page: r.page, createdAt: r.created_at, updatedAt: r.updated_at, ...(r.messages ? { messages: r.messages } : {}) });
  router.get("/chats", requireAuth, wrap((req, res) => {
    const rows = db.prepare("SELECT id, title, page, created_at, updated_at FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC, id DESC").all(uid(req));
    res.json({ chats: rows.map(chatOut) });
  }));
  router.get("/chats/:id", requireAuth, wrap((req, res) => {
    const id = idParam(req);
    const c = db.prepare("SELECT id, title, page, created_at, updated_at FROM chat_sessions WHERE id = ? AND user_id = ?").get(id, uid(req)) as Record<string, unknown> | undefined;
    if (!c) return void notFound(res);
    const msgs = db.prepare("SELECT id, role, content, created_at FROM chat_messages WHERE session_id = ? AND user_id = ? ORDER BY id").all(id, uid(req));
    res.json({ chat: chatOut({ ...c, messages: msgs.map((m) => ({ id: (m as { id: number }).id, role: (m as { role: string }).role, content: (m as { content: string }).content, createdAt: (m as { created_at: string }).created_at })) }) });
  }));
  router.delete("/chats/:id", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM chat_sessions WHERE id = ? AND user_id = ?").run(idParam(req), uid(req));
    if (!r.changes) return void notFound(res);
    res.json({ ok: true });
  }));
  router.delete("/chats", requireAuth, wrap((req, res) => {
    const r = db.prepare("DELETE FROM chat_sessions WHERE user_id = ?").run(uid(req));
    res.json({ ok: true, deleted: Number(r.changes) });
  }));

  /* ---------- errors (JSON only, never stack traces) ---------- */
  router.use((_req, res) => { res.status(404).json({ error: "Not found." }); });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ValidationError) { res.status(400).json({ error: err.message, field: err.field }); return; }
    const e = err as { type?: string; status?: number };
    if (e?.type === "entity.parse.failed") { res.status(400).json({ error: "Malformed JSON." }); return; }
    if (e?.type === "entity.too.large") { res.status(413).json({ error: "Request too large." }); return; }
    console.error("[BatteryLens] API error:", err);
    res.status(500).json({ error: "Something went wrong." });
  });

  app.use("/api", router);

  /** Lets sibling modules (the assistant route) resolve the signed-in user without duplicating session logic. */
  return { sessionUser: (req: Request, res: Response) => loadSession(req, res)?.user ?? null };
}
