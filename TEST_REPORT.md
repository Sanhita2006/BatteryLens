# BatteryLens v13 - test report

Everything below was run in a Linux sandbox (Node 22, Python 3.12) on 2026-12-31. Nothing is claimed that was not run.

## Passed (actually run)
(Clean-room: the ZIP was extracted into an empty folder, then `npm install`, typecheck, 76/76 tests, 19/19 Python tests, build, `db:migrate` and `npm start` all succeeded.)
| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm test` (node:test) | 76 / 76 pass |
| `npm run test:py` | 19 / 19 pass (synthetic NASA-shaped fixture, GenAI numeric guard, shipped model bundle: Python vs TypeScript agree to <1e-9 on presets + 36-point grid) |
| `vite build` | succeeds |
| Browser (Chromium/Playwright, real server + SQLite): guest path, sign-up, login, reset, garage, history, reports, listings, isolation, responsive widths | 55 / 55 pass, no console errors |
| Browser: email verification, unverified login refused + resend, reused link rejected, 2FA setup, recovery codes, MFA login | 13 / 13 pass (real server, local SMTP sink, https `APP_URL`) |
| Production mode in Chromium: CSP header, no CSP violations, PDF download, `/api/health` | pass |
| `npm start` (cross-env, NODE_ENV=production) on http://localhost: register + session works in Chromium | pass |
| Restart persistence (data, session, PDF) | pass (earlier phase, real server restart) |
| Backup -> restore -> `db:verify` (SHA-256 of every report) incl. tamper/missing/orphan detection | pass (ops tests) |
| Production safeguards: no SMTP => reset refused with generic 503, no token or link in logs; http `APP_URL` rejected; Secure cookie; Host header never used for links | pass (security/prod tests) |
| Persistent rate limits (survive restart; IPv4/IPv6 normalisation; X-Forwarded-For ignored unless `TRUST_PROXY`) | pass |
| Gemini without a key: extract / buyer-report / assistant return safe 503; offline fallbacks work; `check:gemini`, `check:smtp` exit 2 with exact instructions; `check:config` prints the checklist | pass |
| Secrets scan of the ZIP and of `dist/` (`AIza...`, `PRIVATE KEY`), only `.env.example` present | pass |

Signed-in assistant chat persistence (8 browser checks, fake Gemini client) passed in the previous phase; it was not re-run after the v13 changes (no assistant code changed).

## Failed
Nothing failed in the final runs. Earlier failures were fixed (listed in AUDIT.md).

## Blocked by missing credentials / external services
- Real Gemini call and model id (`gemini-4-hydrogen` is unverified): needs `GEMINI_API_KEY`. Run `npm run check:gemini`.
- Real SMTP delivery: needs SMTP credentials. Run `npm run check:smtp -- you@example.com`.
- Real HTTPS, DNS, reverse proxy, persistent hosting disk: no hosting provider chosen. Caddy/nginx/systemd examples in DEPLOYMENT.md are untested.
- Training/validation on the real NASA PCoE data: files not available. Place them as described in README "Python ML pipeline".

## Could not be performed
- Windows / PowerShell execution (all scripts, `.ps1` backup and scheduler). Scripts use `cross-env` and the commands are Windows-safe by construction but were not run on Windows.
- Audible intro sound, real mobile devices, multi-instance deployment.
- Any claim of real-world battery accuracy: models are trained on lab cells, not validated on EVs.

## Production readiness
Not claimed. The code supports it; it becomes true only after you configure and verify: https `APP_URL`, SMTP, `APP_SECRET`, `TRUST_PROXY`, a persistent disk for `DATABASE_PATH`/`REPORTS_DIR`, off-machine backups, and a Gemini key (see DEPLOYMENT.md and `npm run check:config`).
