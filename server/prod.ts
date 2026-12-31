// Production-mode rules in one place: where links may point, whether email can be delivered, and a configuration checklist.
import type { Request } from "express";

export const isProd = () => process.env.NODE_ENV === "production";
export const smtpConfigured = () => !!(process.env.SMTP_HOST || "").trim();

/** APP_URL as an origin without trailing slash, or null when unset or not a valid http(s) URL. */
export function appUrl(): string | null {
  const raw = (process.env.APP_URL || "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/**
 * Base for links put in emails. Never derived from the request's Host header in production (a forged Host would let an attacker
 * poison reset links). In production it must be an https APP_URL; in development it falls back to the request's own host.
 */
export function linkBase(req: Request): string | null {
  const configured = appUrl();
  if (isProd()) return configured && configured.startsWith("https://") ? configured : null;
  return configured ?? `${req.protocol}://${req.get("host")}`;
}

/** Can this server deliver account emails safely? In production that needs SMTP and an https APP_URL. */
export const emailDeliveryAvailable = (): boolean => !isProd() || (smtpConfigured() && !!appUrl()?.startsWith("https://"));

/** Email verification is enforced when explicitly requested, or by default whenever SMTP is configured. */
export function verificationRequired(): boolean {
  const v = (process.env.REQUIRE_EMAIL_VERIFICATION || "").trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return smtpConfigured();
}

/** MFA secrets are encrypted with a key derived from APP_SECRET, so MFA is only offered when it is set. */
export const mfaAvailable = (): boolean => (process.env.APP_SECRET || "").length >= 32;

export interface Issue { level: "error" | "warn" | "ok"; code: string; message: string }

/** Checklist used by `npm run check:config` and logged (warnings only) at start-up in production. Reads only the given env. */
export function configIssues(env: NodeJS.ProcessEnv = process.env): Issue[] {
  const out: Issue[] = [];
  const add = (level: Issue["level"], code: string, message: string) => out.push({ level, code, message });
  const prod = env.NODE_ENV === "production";
  prod ? add("ok", "node_env", "NODE_ENV=production") : add("warn", "node_env", "NODE_ENV is not 'production' (development mode: reset links may be shown, no HTTPS-only cookies, no CSP).");
  let appOk = false;
  try { const u = new URL((env.APP_URL || "").trim()); appOk = u.protocol === "https:"; } catch { /* unset */ }
  appOk ? add("ok", "app_url", "APP_URL is an https URL") : add(prod ? "error" : "warn", "app_url", "APP_URL must be your public https address (for example https://batterylens.example.com). Without it password-reset and verification emails are disabled in production.");
  env.TRUST_PROXY ? add("ok", "trust_proxy", `TRUST_PROXY=${env.TRUST_PROXY}`) : add("warn", "trust_proxy", "TRUST_PROXY is not set. Behind a reverse proxy set it to 1 (otherwise every visitor shares the proxy's address for rate limits and the HTTPS redirect is off). Leave unset only if Node is exposed directly.");
  const host = (env.SMTP_HOST || "").trim();
  if (!host) add(prod ? "error" : "warn", "smtp", "SMTP_HOST is not set: password reset and email verification are unavailable in production.");
  else {
    add("ok", "smtp", `SMTP_HOST is set (${host})`);
    if (!!env.SMTP_USER !== !!env.SMTP_PASS) add("error", "smtp_auth", "SMTP_USER and SMTP_PASS must be set together.");
    if (!(env.SMTP_FROM || env.SMTP_USER)) add("warn", "smtp_from", "SMTP_FROM is not set; most providers reject a sender they do not know.");
  }
  const key = (env.GEMINI_API_KEY || "").trim();
  key && key !== "MY_GEMINI_API_KEY" && key !== "your_gemini_api_key_here" ? add("ok", "gemini", "GEMINI_API_KEY is set (verify it with npm run check:gemini)") : add("warn", "gemini", "GEMINI_API_KEY is not set: listing extraction, AI summaries and the assistant fall back to offline behaviour or 503.");
  for (const [name, label] of [["DATABASE_PATH", "database"], ["REPORTS_DIR", "report files"]] as const) {
    env[name] ? add("ok", name.toLowerCase(), `${name} is set (${label} location is explicit; confirm it is on a persistent, backed-up disk)`) : add(prod ? "warn" : "warn", name.toLowerCase(), `${name} is not set: the default folder inside the application directory is used. On hosting with an ephemeral filesystem this data is LOST on redeploy.`);
  }
  (env.APP_SECRET || "").length >= 32 ? add("ok", "app_secret", "APP_SECRET is set (two-factor authentication available)") : add("warn", "app_secret", "APP_SECRET (32+ random characters) is not set: two-factor authentication is disabled. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"");
  if (env.COOKIE_SECURE === "false" && prod) add("error", "cookie_secure", "COOKIE_SECURE=false in production: session cookies would travel over plain http.");
  if (env.DEV_RETURN_RESET_LINK === "true" && prod) add("warn", "dev_reset", "DEV_RETURN_RESET_LINK=true is ignored in production; remove it.");
  if ((env.CORS_ORIGINS || "").includes("*")) add("error", "cors", "CORS_ORIGINS must list explicit origins, not '*'.");
  return out;
}
