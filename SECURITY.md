# BatteryLens security summary

What is implemented (each item has an automated test unless marked otherwise):

| Area | Implementation |
|---|---|
| Passwords | Argon2id (19 MiB, 2 passes), unique salts, 10-128 chars with a letter and a number; equal-time check for unknown emails |
| Sessions | 256-bit random token in an HttpOnly, SameSite=Lax cookie (Secure in production); only SHA-256 stored; sliding 14-day expiry; logout, password reset/change and email change end other sessions; users can list and revoke their devices |
| CSRF | state-changing requests need `X-Requested-With: BatteryLens`; cross-origin `Origin` is refused (403) |
| CORS | same-origin by default; explicit allowlist via `CORS_ORIGINS`; cross-origin writes and preflights refused; wildcard flagged by `check:config` |
| Headers | Helmet; production CSP (`script-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`), HSTS, nosniff, no-referrer |
| HTTPS | behind a TLS proxy (`TRUST_PROXY` set) plain http is redirected using the configured APP_URL host (never the request Host header) |
| Email verification | single-use token (24 h), stored hashed; login refused until verified when SMTP + https APP_URL are configured; resend is generic and rate limited; changing the email requires the password and re-verifies |
| Password reset | single-use token (30 min), stored hashed, identical answer for unknown emails, links built only from `APP_URL` (forged Host headers ignored), emails sent without blocking the response, other sessions ended |
| Production without SMTP | reset and verification are refused with a generic 503; **no token or link is created or logged** |
| Two-factor (optional) | TOTP (RFC 6238), secrets AES-256-GCM encrypted with a key derived from `APP_SECRET`, replay protection, 10 single-use recovery codes stored as keyed hashes, challenge expires in 5 min and after 5 wrong tries, per-user and per-IP limits; disabling needs password + code |
| Brute force | persistent rate limits (SQLite) for sign-in (per IP and per email), sign-up, reset, verification, MFA, assistant, Gemini routes; IPv6 reduced to /64; `Retry-After` sent |
| Isolation | every owned query scoped by `user_id`; foreign ids answer 404 |
| Files | random names, contained root, 0600, SHA-256 recorded and verifiable (`npm run db:verify`) |
| Secrets | Gemini key, SMTP password, `APP_SECRET` only from the environment; none in the browser bundle (scanned); errors never echo upstream details |
| Errors | JSON only, no stack traces; unhandled errors logged server-side |

Known limits (be aware):
- Rate limits are persistent and shared by processes using the same database file, but SQLite means a **single server**; there is no cross-machine sharing.
- Per-IP limits do not stop a distributed attacker; use a proxy/WAF for that.
- `style-src` allows `'unsafe-inline'` (the UI uses inline styles).
- An `APP_SECRET` that leaks lets an attacker with the database decrypt MFA secrets; rotate by turning MFA off/on per user.
- There is no account lockout beyond rate limiting, no admin interface, no audit log, no breached-password check, no WebAuthn.
- Guests can use the Gemini routes within the rate limits (by design).
- `node:sqlite` is experimental in Node 22.
- No third-party penetration test has been done.
