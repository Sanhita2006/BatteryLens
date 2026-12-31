# BatteryLens

Used-EV battery intelligence. Enter (or import from a listing) a vehicle's age, odometer,
charging habits and climate, and BatteryLens estimates **battery State of Health (SoH)** with
calibrated uncertainty, converts it to a **realistic driving range**, compares it with the
dashboard claim (the **Range Reality Gap**), explains the estimate with **Shapley attribution**,
and produces an AI buyer summary, seller checklist and one-page PDF.

> Important limitation: models are trained on public laboratory battery-aging data
> (NASA PCoE 18650 cells) mapped to buyer-visible EV proxies. They are **not validated on real
> electric vehicles**.

## Features

- **Battery Estimator** - scenario presets, vehicle inputs, driving-condition controls, SoH with 80%/90%
  conformal bands, realistic range, adjusted Wh/km, Range Reality Gap, shrinking-uncertainty chart,
  Shapley feature contributions, AI buyer summary, seller checklist, PDF export.
- **Model Validation** - Ridge baseline vs. XGBoost, train/test/LOBO-CV metrics, conformal
  calibration (80% and 90%), per-battery held-out table. All numbers read from `src/data/modelBundle.json`.
- **Formula & Assumptions** - lab-to-buyer feature mapping, range formula, assumptions, limitation.
- **Listing import** - paste listing text and/or a dashboard photo; Gemini extracts fields, with an offline
  regex fallback when Gemini is unavailable.
- **Numeric hallucination guard** - Gemini buyer reports are rejected (and replaced by a deterministic
  model-generated summary) if they contain numbers not present in the computed facts.

The SoH model runs **in the browser** from the exported bundle (`src/lib/batteryEngine.ts`). The Node server provides the
optional account backend (SQLite + report files), the assistant, and the Gemini routes, so no secret ever reaches the client.

## Tech stack

React 19 + TypeScript, Vite, Tailwind CSS 4, lucide-react, jsPDF - Express + `@google/genai` (Node) -
Python (pandas, scikit-learn, XGBoost, joblib) for the training pipeline.

## Quick start on Windows (PowerShell)

Prerequisites: **Node.js 22.13 or newer** (https://nodejs.org, check with `node --version`) and Python 3.10+ only if you want the Python tests/pipeline.
Unzip `BatteryLens-Final.zip` (a `.npmrc` with `legacy-peer-deps=true` is included so plain `npm install` works), open the `BatteryLens` folder in VS Code, and open a terminal (PowerShell) there.

```powershell
# 1. Install dependencies
npm install

# 2. Configure environment variables (the app also runs with no keys)
Copy-Item .env.example .env.local
code .env.local        # optional: set GEMINI_API_KEY=... ; leave the rest for local testing

# 3. Create / update the database (also runs automatically on server start)
npm run db:migrate

# 4. Check everything
npm run typecheck
npm test

# 5. Build the frontend
npm run build

# 6. Start the application (production mode, serves dist/ and /api)
npm start

# 7. Open it in the browser
Start-Process http://localhost:3000
```

For day-to-day development use `npm run dev` instead of steps 5-6 (same address, http://localhost:3000, hot reload).
Stop the server with `Ctrl+C`. Optional checks: `npm run check:config`, `npm run check:gemini`, `npm run check:smtp`, `npm run db:backup`, `npm run db:verify`.

**Local-testing notes.** `npm start` runs in production mode. Without `APP_URL` (https) and SMTP configured, production mode refuses to send password-reset email and prints
configuration warnings at start; that is intended. To test sign-up, verification and password reset locally, use `npm run dev` (the verification/reset links are printed in the
terminal in development only) or set `DEV_RETURN_RESET_LINK=true`. Email verification is only *enforced* once email delivery is configured, so local sign-up works immediately.
If `npm start` shows `NODE_ENV` problems, make sure you used `npm start` (it uses `cross-env`) and not `node server.ts`.
If PowerShell blocks `npm.ps1` ("running scripts is disabled"), run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `npm.cmd` instead of `npm`.
`bun install` also works (`bun.lock` is included).
To run Python tests: `python -m pip install -r requirements.txt` then `npm run test:py`.

Sessions work over http://localhost in production mode (tested in Chromium; the cookie is marked Secure, which Chrome, Edge and Firefox accept on localhost).

**Windows was not available while this release was built; the commands above were run on Linux** (see TEST_REPORT.md).

The app works without a Gemini key: listing extraction falls back to offline parsing and the buyer
summary falls back to the deterministic model summary.

## Gemini setup

1. Create a key at <https://aistudio.google.com/apikey>.
2. Put it in `.env.local` as `GEMINI_API_KEY=...` (never commit it; `.env*` is git-ignored).
3. The Node server defaults to the model id `gemini-4-hydrogen` carried over from the original code. If that id
   is not available to your key, set `GEMINI_SERVER_MODEL` to a model you can use. The Python layer uses
   `GEMINI_MODEL` (default `gemini-2.5-flash`).

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | server.ts, Python genai_layer | Gemini access (optional) |
| `GEMINI_SERVER_MODEL` | server.ts | Override Node-side model id |
| `GEMINI_MODEL` | Python | Override Python-side model id |
| `PORT` | server.ts | Server port (default 3000) |
| `DATABASE_PATH` | accounts | SQLite file (default `data/batterylens.db`, created automatically) |
| `REPORTS_DIR` | accounts | Directory for saved PDF reports (default `data/reports`). Back it up with the database |
| `CORS_ORIGINS` | server | Comma-separated cross-origin allowlist (default: same-origin only) |
| `BATTERYLENS_ROOT` | Python | Run the Python pipeline in another directory (used by tests) |
| `APP_URL` | accounts | Public site address, used in password-reset links |
| `COOKIE_SECURE` | accounts | `true`/`false`. Defaults to true when `NODE_ENV=production` |
| `TRUST_PROXY` | accounts | Hop count or `loopback` when behind a reverse proxy (so rate limits see real IPs) |
| `SESSION_DAYS` | accounts | Sliding session lifetime in days (default 14) |
| `SMTP_HOST` `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASS` `SMTP_FROM` | accounts | Password-reset email. If `SMTP_HOST` is empty the link is printed to the server console |
| `DEV_RETURN_RESET_LINK` | accounts | Dev/testing only: return the reset link in the API response. Ignored when `NODE_ENV=production` |

## Accounts (optional login, garage, history, reports)

Accounts are an **optional add-on**. Guests keep full access to the opening sequence, estimator, presets,
validation, methodology, Gemini and PDF export. Signing in only adds: My Profile, My EV Garage, My Battery
History, My Reports, Saved EV Listings, plus "Save analysis", "Save PDF", "Save listing" and a garage picker
inside the estimator (these appear only when signed in). Prediction code and formulas are unchanged.

Routes: `#/login`, `#/signup`, `#/forgot`, `#/reset/<token>`, `#/account/<profile|garage|history|reports|listings>`.

### Database setup

**What is connected:** SQLite through Node's built-in `node:sqlite` (Node 22.13 or newer; Node prints an ExperimentalWarning). Nothing to install:
the first `npm run dev` creates `data/batterylens.db` and applies every file in `server/migrations/` in order (tracked in `schema_migrations`).
`GET /api/health` reports `database.ok` truthfully; if the file cannot be opened the server refuses to start rather than pretend.

**Why not PostgreSQL + Prisma:** the existing database is persistent, migrated, constrained and tested, so it was audited and improved instead of replaced
(see `AUDIT.md`, section 4). It is single-server. If you need several app instances, port `server/db.ts` and the SQL in `server/accountApi.ts` and `server/assistant.ts` to Postgres.

**Migrations**

- Apply by hand: `npm run db:migrate` (also moves any legacy PDF BLOBs from older databases into file storage and prints how many).
- Add one: create `server/migrations/005_<name>.sql`; it runs once, in order, inside a transaction, on next start. Never edit an applied migration.
- Current set: `001_init`, `002_reports_file_storage` (PDFs leave the DB), `003_analysis_model_metadata` (SHAP, model metadata, narrative source), `004_assistant_chats`.

**Where data lives**

| Data | Location |
|---|---|
| Users, sessions, vehicles, analyses, listings, chats, report metadata | SQLite file (`DATABASE_PATH`) |
| PDF report files | `REPORTS_DIR/u<userId>/<random>.pdf` (mode 0600). The DB row holds filename, size, SHA-256 and the storage key only |

**Backup and restore.** Back up the database **and** the report files together (a database without its report files leaves reports that answer `410 Gone`).

| Command | What it does |
|---|---|
| `npm run db:backup [dir]` | consistent database copy (safe while the server runs, uses `VACUUM INTO`) + copy of the report files into `backup/` |
| `npm run db:verify` | SQLite integrity check, foreign keys, and size + SHA-256 of **every** report file against the database; lists orphan files |
| `npm run db:restore -- <backup.db> <backup-reports-folder> [--force]` | checks the backup first, moves current data aside (never deletes), restores, re-verifies |

*Windows (PowerShell), from the project folder:*
```powershell
npm run db:backup                                               # manual backup into .\backup
powershell -ExecutionPolicy Bypass -File scripts\windows\schedule-backup.ps1   # once: daily 03:00 Task Scheduler job (keeps 30 days)
# restore (stop the server first; names come from the backup folder)
npm run db:restore -- backup\batterylens-2026-12-28T03-00-00-000Z.db backup\reports-2026-12-28T03-00-00-000Z --force
npm run db:verify
```
*Linux hosting:* `./scripts/backup.sh` (cron: `0 3 * * * cd /srv/batterylens && ./scripts/backup.sh >> backup.log 2>&1`), then **copy `backup/` off the machine** (rsync, rclone, object storage); a backup on the same disk does not survive disk loss.
A backup is only trusted after a restore drill: restore into a spare folder (`DATABASE_PATH`/`REPORTS_DIR` pointing there) and run `npm run db:verify`.
Recovery after a server failure is in `DEPLOYMENT.md`. Back up `.env.local` separately (it holds `APP_SECRET`; losing it disables saved two-factor setups).

`data/` is git-ignored and excluded from the release ZIP. On a host, put `DATABASE_PATH` and `REPORTS_DIR` on a persistent disk.

### Going to production (what you must set)

1. `NODE_ENV=production` (cookies become `Secure`; serve over HTTPS).
2. `APP_URL=https://your-domain`.
3. `TRUST_PROXY=1` if behind a proxy/load balancer.
4. `SMTP_*` so password-reset emails are really sent. Without it the reset link only appears in the server log.
5. A persistent `DATABASE_PATH` and `REPORTS_DIR` (backed up).
6. `GEMINI_API_KEY` if you want Gemini features (everything else works without it).
7. Optional `CORS_ORIGINS` only if a different origin must call the API.

### Security design

- Passwords: Argon2id (`@node-rs/argon2`, 19 MiB / 2 iterations), unique salt per hash; plain passwords are never stored or logged.
  Rules: 10 to 128 characters, at least one letter and one number, not equal to the email.
- Sessions: random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). Only its SHA-256 is stored.
  Sliding 14-day expiry; logout deletes the server-side session; password reset / change ends other sessions.
- CSRF: every state-changing request must carry `X-Requested-With: BatteryLens` and, if an `Origin` is sent, it must match the host.
- Per-user isolation: every query is scoped by `user_id`; other users' ids return 404.
- Rate limits (in memory, per process): sign-in per IP and per email, sign-up, password reset requests.
- Password reset: single-use token, 30-minute expiry, stored hashed; the request endpoint answers identically whether or not the email exists.
- Input validation on every field; SQL uses bound parameters only; PDFs must start with `%PDF-` and be at most 3 MB.
- No keys or database credentials exist in frontend code.
- Helmet security headers on every response; in production also a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self'`) and HSTS.
- CORS: same-origin only by default; cross-origin writes and preflights get 403 unless the origin is in `CORS_ORIGINS` (no credentials are ever allowed cross-origin).
- Gemini routes (public for guests) are rate limited per IP and return generic errors; upstream details are logged server-side only.
- Writes that touch several rows (sign-up, password reset, quotas, report save, chat save) run in `BEGIN IMMEDIATE` transactions.
- Report files: random names, contained root, mode 0600, SHA-256 recorded; a failed insert removes the file.

## AI Assistant (BATTERYLENS AI)

A floating green button (bottom-right, dashboard and account pages; not on the opening sequence or Welcome page) opens
a chat panel. It is optional and independent: close it and nothing else changes.

- **Server-side Gemini.** `POST /api/assistant` (`server/assistant.ts`) reuses the same `getGeminiClient()`, `GEMINI_API_KEY`
  and `GEMINI_SERVER_MODEL` as the other Gemini routes. The key never reaches the browser. No new environment variables.
- **Grounded.** The system prompt (`server/assistantKnowledge.ts`) is built from the project's own sources: the five model
  inputs, the range formula from the Formula page, the three presets, and the validation numbers read from
  `src/data/modelBundle.json` at start-up. It is told to answer BatteryLens-specific questions only from that knowledge,
  to separate general explanations from BatteryLens results, to never invent or calculate predictions, and never to call an
  estimate a certified inspection.
- **Context-aware.** The page (estimator / validation / methodology / account) selects the page guide and the suggested
  questions. On the estimator the page also sends the figures currently on screen (selected preset, inputs, SoH and range
  with their bands, which inputs are marked known, top SHAP drivers). Only whitelisted, numeric, bounded fields are accepted;
  the assistant may quote prediction numbers only from that block.
- **Privacy.** Guests: nothing is stored or logged. Signed-in users: each successful question and answer is saved to their account
  (`chat_sessions` / `chat_messages`, owner-scoped, at most 100 chats and 200 messages per chat). The panel shows "This chat is saved to your
  account", and **My Profile -> Delete my saved assistant chats** deletes them. Deleting the account deletes them too. This replaces the earlier
  "not stored" behaviour of v11. A failed AI call stores nothing.
- **Failure behaviour.** Missing key (503), upstream error (502), rate limit (429, 40 messages / 10 min / IP) and an unreachable
  server each show a specific message in the chat. A small block of fixed, clearly labelled "Built-in help (not AI)" notes is
  shown alongside; it is never presented as an AI answer.
- Not a guarantee: language models can be wrong. The panel says so, and there is no automatic fact-checking of the reply text.

## Gemini setup check

`npm run check:gemini` calls the real Gemini API with **your** key and model id, using the same SDK calls as the server (`models.get`, then `interactions.create`).
It prints success or the exact error, and on failure lists the models your key can see so you can set `GEMINI_SERVER_MODEL`. It never prints the key.
The default model id `gemini-4-hydrogen` could not be verified when this release was built (no key, no outbound access), so run this once before relying on Gemini.
Steps: create a key at https://aistudio.google.com/apikey, put `GEMINI_API_KEY=...` in `.env.local`, run the command, then check `GET /api/health` shows `gemini.configured: true`.
A key still set to the example placeholder counts as not configured.

## Account security (v13)

- **Email verification:** after sign-up the user gets a single-use link (24 h). Login is refused until it is used. Enforced automatically when SMTP is configured and `APP_URL` is https
  (force with `REQUIRE_EMAIL_VERIFICATION=true/false`). If email cannot be delivered, verification is not enforced, so nobody is locked out. Accounts created before this version count as verified.
- **Two-factor authentication (optional, TOTP):** My Profile -> Two-factor authentication. Needs `APP_SECRET` (32+ random characters). Works with any authenticator app; 10 one-time recovery codes are shown once.
- **Devices:** My Profile lists signed-in devices; sign out one or all others. Changing the email needs the current password.
- Routes: `#/verify/<token>` shows the confirmation page. No existing page was redesigned; the new pieces reuse the same components.
- API: `POST /api/auth/verify`, `/auth/resend-verification`, `/auth/mfa`; `GET /api/account/security`; `POST /api/account/mfa/setup|enable|disable`; `DELETE /api/account/sessions/:ref`; `POST /api/account/sessions/revoke-others`.
  `POST /api/auth/login` may answer `{mfaRequired, mfaToken}` and `POST /api/auth/register` may answer `{verificationRequired}` instead of a user; clients that ignore these still work because both are only returned when the features are active.
- See `SECURITY.md` for the full list and the limits.

## Password-reset email (SMTP)

Flow: `#/forgot` -> email with a single-use link valid 30 minutes -> `#/reset/<token>` -> new password; all other sessions end.
In **development** without `SMTP_HOST` the link is printed to the console. In **production** without SMTP (or without an https `APP_URL`) the request is refused with a generic 503 and no token is created or logged.
To send real email set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` and `APP_URL`:

| Provider type | `SMTP_PORT` | `SMTP_SECURE` |
|---|---|---|
| STARTTLS (most providers, e.g. 587) | 587 | `false` |
| Implicit TLS | 465 | `true` |

Use your provider's SMTP credentials (for Gmail an app password, for services like SES/SendGrid/Mailgun their SMTP user and key), and a `SMTP_FROM` address your provider allows.
Verify with `npm run check:smtp` (login only) or `npm run check:smtp -- you@example.com` (sends one real test email). The mail code path is tested against a local SMTP sink only; delivery through a real provider has **not** been tested.

## Rate limiting

Counters are stored in the SQLite database (`rate_limits` table), so **they survive restarts** and are shared by every process that opens the same database file. No Redis is needed for a single server.
Keys are client IPs (IPv4-mapped IPv6 collapses to IPv4; other IPv6 addresses are reduced to their /64, so rotating inside one subscriber's range does not reset a limit) and, for sign-in, reset, verification and MFA, also the email or user.
The address comes from Express's `req.ip`; `X-Forwarded-For` is honoured **only** when `TRUST_PROXY` is set, and then only the hop(s) your proxy appended.

| Endpoint group | Limit |
|---|---|
| Sign-in | 30 / 15 min per IP, 10 / 15 min per email |
| Second step (MFA) | 30 / 15 min per IP, 10 / 15 min per user, 5 tries per challenge |
| Sign-up | 10 / hour per IP |
| Password reset request | 10 / hour per IP, 3 / hour per email; submit 20 / hour per IP |
| Verification resend | 10 / hour per IP, 3 / hour per email |
| Assistant | 40 / 10 min per IP |
| Listing extraction / buyer report (Gemini) | 20 / 30 per 10 min per IP |

Limits that remain: one server only (SQLite), weak against attackers with many addresses (use your proxy/WAF), and a wrong `TRUST_PROXY` breaks per-user accuracy (too low: everyone shares the proxy's address; too high: clients can spoof). If the database is unavailable the limiter falls back to memory and logs a line, so limiting never silently turns off.

## Architecture

```
Browser (React)  --  TypeScript evaluator over src/data/modelBundle.json  -> SoH, bands, range, SHAP (guests and users)
      |  fetch /api/*  (same origin, HttpOnly session cookie, X-Requested-With header)
Express (server.ts) -- helmet / CORS / body limits / rate limits / health
   |- server/accountApi.ts  auth, profile, garage, analyses, reports, listings, chats   -> SQLite + report files
   |- server/assistant.ts   grounded assistant -> Gemini (server-side key); saves chats for signed-in users
   |- /api/extract-listing, /api/buyer-report -> Gemini (public, rate limited, numeric guard, fallbacks)
   `- server/db.ts, storage.ts   migrations, transactions, file storage driver (swap point for S3-style storage)
Python pipeline (offline)  --  trains XGBoost + conformal bands -> exports modelBundle.json
```

## API reference

All state-changing requests need `X-Requested-With: BatteryLens` and a same-origin `Origin`. "Auth" means a valid session cookie; ids that belong to someone else answer 404.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | no | `{status, version, uptimeSeconds, database, fileStorage, gemini.configured}`; 503 if degraded; no secrets |
| `POST /api/auth/register` `login` `logout` | no / no / yes | Create account + session, sign in, sign out (server session destroyed) |
| `GET /api/auth/me` | no | Current user or `{user:null}` |
| `POST /api/auth/forgot`, `POST /api/auth/reset` | no | Request a single-use reset link (same answer whether or not the email exists); set a new password |
| `PATCH /api/account/profile`, `POST /api/account/password`, `DELETE /api/account` | yes | Profile, change password (ends other sessions), delete account and all its data and files |
| `GET POST /api/garage`, `PUT DELETE /api/garage/:id` | yes | Vehicles |
| `GET POST /api/analyses`, `GET DELETE /api/analyses/:id` | yes | Saved predictions: inputs, known mask, conditions, SoH + bands, range + bands, optional `shap {base, contributions[<=8]}`, `narrativeSource` (`gemini`/`template`); the server stamps `modelMeta` |
| `GET POST /api/reports`, `GET /api/reports/:id/download`, `DELETE /api/reports/:id` | yes | PDF reports (base64 `%PDF-`, <= 3 MB) stored as files; download streams the file (410 if the file is missing) |
| `GET POST /api/listings`, `PUT DELETE /api/listings/:id` | yes | Saved EV listings |
| `GET /api/chats`, `GET DELETE /api/chats/:id`, `DELETE /api/chats` | yes | Saved assistant conversations |
| `POST /api/assistant` | optional | Ask the assistant (`messages`, `context`, optional `chatId`); saved only when signed in; 503 no key, 502 upstream error, 429 limit |
| `POST /api/extract-listing`, `POST /api/buyer-report` | no | Gemini helpers for guests and users; rate limited; deterministic fallbacks in the client |

Errors are `{ "error": "..." }` with a suitable status; stack traces and upstream messages are never returned.

## Windows (PowerShell) and Node version

Requires **Node.js 22.13 or newer** (`engines` in `package.json`). `npm start`, `npm run check:config` use `cross-env`, so `NODE_ENV` is set correctly in PowerShell, cmd and Linux shells.
Scripts: `dev`, `build`, `start`, `typecheck`, `test`, `test:py`, `db:migrate`, `db:backup`, `db:verify`, `db:restore`, `check:gemini`, `check:smtp`, `check:config`.
Windows notes: use `npm install`; set variables in `.env.local` rather than in the shell; `npm run test:py` needs `python` on PATH (install requirements first).
**These scripts were run on Linux only; they were not run on Windows** (see the test report).

## Tests

```bash
npm test             # 76 tests (incl. v13 security, rate-limit, production-policy and ops tests): engine, accounts/auth, assistant, backend (DB, migrations, storage, reports, analyses, chats), live-server smoke, SMTP + backup/restore
npm run typecheck    # tsc --noEmit
npm run build        # production build
npm run test:py      # 19 Python tests (pipeline on a SYNTHETIC fixture + GenAI numeric guard)
```

Results of the run that produced this release (Node 22, Python 3.12, no Gemini key, no SMTP):

| Check | Result |
|---|---|
| `npm test` | 76 / 76 pass |
| `tsc --noEmit` | clean |
| `vite build` | succeeds |
| `npm run test:py` (GenAI guard, pipeline on synthetic fixture, bundle TS-vs-Python consistency) | 19 / 19 pass |
| Browser, real server + real SQLite (Playwright): guest path, sign-up, login, wrong password, logout, reset, garage, history, reports, listings, user isolation, cookies | 55 / 55 pass |
| Browser, signed-in assistant chat saved, follow-ups share one chat, delete from Profile, guest not saved | 8 / 8 pass (fake Gemini client) |
| Production mode in Chromium: CSP header present, no CSP violations, PDF export works, `/api/health` works | pass |

What each backend test covers: fresh migrations and idempotence; CHECK/UNIQUE/FK enforcement; legacy BLOB-to-file migration with matching SHA-256;
rollback; path-traversal-proof storage; PDFs not in DB rows, download, 410 on missing file, delete, account deletion removing files, no orphan on failure;
analyses with SHAP/model metadata and invalid-input 400s; chat persistence, guest exclusion, cross-user isolation, caps; the real server booting with
`.env.local`, `/api/health`, Helmet/CSP/HSTS, CORS refusal, 401 on every protected route, CSRF 403, safe Gemini errors, rate limits (429).

Also verified in the final pass: data, session and PDF all survive a real server restart; reset email delivered to a local SMTP sink; backup then restore reproduces the database and report files (SHA-256 match); malformed JSON returns a JSON error.

**Not tested:** a real Gemini call (answers, default model id `gemini-4-hydrogen`), real SMTP delivery, audible sound, multi-instance deployments,
and the Python pipeline on the real NASA data (the dataset was unreachable; the Python tests use a labelled synthetic fixture and prove code paths, not accuracy).

## Python ML pipeline

Order: `data_download` -> `data_loader` -> `features` -> `baseline_model` -> `train_soh_model` -> `uncertainty` -> `range_model` -> `explain` -> `web_bundle`
(`python run_pipeline.py`, or one stage at a time with `python -m src.<stage>`).

**Training on the real NASA data (you must do this; it was not possible in the build environment):**
1. Download the NASA PCoE *Li-ion Battery Aging Datasets* (https://data.nasa.gov/dataset/li-ion-battery-aging-datasets) and place the 29 files `B0005.mat ... B0056.mat` (names in `src/config.py`) in `data/raw/nasa_pcoe/`.
   (`python -m src.data_download` tries the mirror configured in `src/config.py`; it stops with instructions if it cannot reach it and never fabricates data.)
2. `pip install -r requirements.txt`
3. `python scripts/check_dataset.py` - confirms every file has the structure the loader expects and shows each cell's capacity fade.
4. `python run_pipeline.py --skip-download` - runs all stages and prints metrics from the saved JSON files.
5. Compare the new `models/*.json` metrics with the Model Validation page **before** exporting. `python -m src.web_bundle` (part of the run) **overwrites `src/data/modelBundle.json`**; keep a copy of the shipped file first (`copy src\data\modelBundle.json modelBundle.shipped.json`).

What is established: the loader's field names match NASA's published description (`cycle[].type / ambient_temperature / time / data`, discharge `Capacity` in Ah, 2 Ah nominal capacity, MATLAB date-vector times); the shipped browser bundle evaluates identically in Python and TypeScript (`tests/test_bundle_consistency.py`).
What is **not** established: that the reconstructed `features.py` reproduces the original features (one constant is assumed, see `AUDIT.md` section 7a), and any accuracy number from a retrained model. The Python tests use clearly labelled synthetic files and prove code paths only.

- Seven modules were missing from the original upload and were reconstructed (`__init__`, `data_download`, `data_loader`, `features`, `range_model`, `explain`, `predictor`).
- `src.web_bundle` dataset statistics now come from counts the loader measures (`data/processed/nasa_load_stats.json`), not from an assumed constant.
- `BATTERYLENS_ROOT=/some/dir` runs everything in another directory (this is how the tests avoid touching real files).
- The website never calls Python: inference runs in the browser from the exported bundle.

## Project structure

```
index.html            Vite entry
server.ts             Express API (/api/extract-listing, /api/buyer-report) + static/Vite serving
src/main.tsx, App.tsx App shell, hash routing, nav
src/index.css         Design system tokens + component classes
src/components/       ui.tsx (primitives, PageHero), BatteryViz.tsx (ring + cell gauge, range bars), Shell.tsx (pill nav, footer), fx.tsx (motion components)
src/pages/            EstimatorPage, ValidationPage, MethodologyPage
src/hooks/            useEstimator.ts (state + Gemini/fallback logic)
src/lib/              batteryEngine.ts, genaiGuard.ts, pdfExport.ts, presets.ts, syntheticSample.ts, fx.ts
src/data/             modelBundle.json (exported XGBoost + conformal model)
src/*.py, run_pipeline.py, check_outputs.py, scripts/   Python ML pipeline
tests/                genaiGuard.test.ts, test_genai_guard.py
```

## Interaction design (v2–v3)

Cursor and motion effects are implemented with CSS transitions and transforms plus one passive,
rAF-throttled `pointermove` listener (`src/lib/fx.ts`). No animation loops run while idle.

- **Cursor spotlight + lit grid** - a soft green light and a brighter grid follow the pointer.
- **Interactive cards** - panels lift, their border turns neon where the cursor is, and an inner light tracks it;
  preset cards also tilt slightly and reveal their input snapshot on hover.
- **Pill navigation** - a sliding hover indicator and an active indicator, plus cursor light inside the bar.
- **Animated typography** - word-by-word headline entrance; footer wordmark that lights up under the cursor.
- **Scroll reveal** - sections fade, rise and un-blur into place; charts grow in when scrolled into view.
- **Animated battery** - 270-degree ring gauge, staggered cell charging, light sweep, per-cell hover readout, count-up numbers.
- **Chart hover** - hovering a Shapley / uncertainty / validation row dims the others and reveals a detail line.
- **Micro-interactions** - button light sweep, magnetic CTAs, animated input focus line, springy switches, expandable import panel,
  PDF button busy/done state, shimmer while the AI summary is refining.
- **Safety** - cursor effects are disabled on touch / coarse pointers; `prefers-reduced-motion` shows everything static;
  effect layers never intercept clicks.

Extra files: `src/lib/fx.ts` (cursor engine), `src/components/fx.tsx` (Reveal, CountUp, SplitHeading, Marquee, FxLayers).

## Design system

"Wasteland EV": near-black green surfaces (`#050806`, `#0A100D`, `#101813`, `#151F19`), neon green
`#39FF88` / `#00D68F`, text `#E8F5EC` / `#8FA397`. Barlow Condensed (display), IBM Plex Sans / Mono (loaded
from Google Fonts), technical grid backdrop, corner-tick panels, restrained glow. Tokens live in
`src/index.css`.

### v3 interaction polish
- Floating chart tooltips (`data-tip`) on SHAP bars, battery cells, range bars, shrinking-uncertainty rows, MAE bars and calibration bars; hovered rows get a green edge marker and glow, siblings dim.
- Card contents drift against the card tilt (parallax); tilt also applies to the KPI tiles.
- Staggered reveals for preset cards and KPI tiles.
- Hero: slow grid drift, breathing green glow, drifting diagonal beams, pulsing orbit battery.
- Footer: autonomous light sweep across the BATTERYLENS wordmark; links animate an arrow on hover.
- Animated arrow icons on buttons, press feedback, stronger slider focus states.
- Touch devices get tap feedback only; cursor, tilt and tooltips are desktop-only and all motion respects `prefers-reduced-motion`.

### v4 fix
- Hero orbit battery no longer drifts downward: the cursor-parallax `translate` was overriding the Tailwind `-translate-y-1/2` centring on the same element. It is now anchored with `top` and has no parallax.

### v5: cursor plasma trail
- `src/lib/plasma.ts`: a canvas-based green/emerald/cyan energy smoke that follows the pointer. Half-resolution canvas, pre-rendered sprites, additive blending; the loop runs only while particles exist and stops itself when the trail has faded.
- Desktop (fine pointer) only; no canvas on touch devices or with `prefers-reduced-motion`. The normal cursor is untouched and the canvas ignores pointer events.

### v6: Welcome page
- The bare URL (no hash) now opens `src/pages/WelcomePage.tsx`; "Launch BatteryLens" opens `#/estimator` with a green light transition (skipped with reduced motion).
- Dashboard routes (`#/estimator`, `#/validation`, `#/methodology`) are unchanged, deep links and refresh stay on the dashboard, browser Back returns to the welcome page. Unknown hashes show the welcome page.

### v8: scroll-driven opening
- `src/components/Opening.tsx`: a pinned, giant BATTERYLENS title. Scroll progress (not a timer) zooms the camera into the stem of a letter (off-white to neon to dark), then reveals the Welcome page; scrolling up reverses it. Native scrolling only, nothing is locked; keyboard, wheel, touch and the on-screen "Scroll" button all work.
- With `prefers-reduced-motion` the title is a normal static section above the Welcome page (no pinning or zoom).
- The Welcome page is unchanged apart from two optional props (`live`, `autoFocus`) that start its typing and entrance animations when the camera arrives.

### v9: Doomsday intro (updated)
- `src/components/DoomsdayIntro.tsx`: a separate ~13 s cinematic intro (fog canvas, static, glitch, flicker, invented warning seals, countdown) that plays before the opening sequence: WARNING: SYSTEM COLLAPSE DETECTED, ENERGY RESERVES CRITICAL, DOOMSDAY IS COMING... (countdown), THE FUTURE NEEDS POWER., then the giant BATTERYLENS screen.
- Plays once per page load and only when the page opens on the welcome route (refresh replays it; Back from the dashboard and deep links do not). `SKIP INTRO` button or Esc skips it. Page scroll is locked only while it plays.
- Optional synthesized sound, off by default (`SOUND: OFF/ON` button; browsers require a click to allow audio).
- With reduced motion: no glitch, flicker, flood or animated fog; a calm text sequence only.
- Update: the countdown caption now reads `BATTERYLENS SYSTEM INITIALIZING...`. Intro sound attempts to start the moment the page opens (slow fade-in, low volume); if the browser blocks audible autoplay the toggle shows `SOUND: OFF` with a soft pulse and the first click, key press or touch starts it. Turning sound OFF is remembered for the browser session (`sessionStorage`) and is never overridden. No audio files are used, so there is nothing to fail to load; if audio is unsupported the intro simply runs silently.
- Sound autoplay fix: the preference defaults to ON on every page load and audio is attempted immediately. If the browser blocks it, the toggle reads `SOUND: CLICK ANYWHERE` (or `TAP ANYWHERE` on touch) and the first click, tap or key press anywhere starts it; the label only says `SOUND: ON` while the audio context is really running. An explicit OFF is kept for the rest of that page load and is never overridden; a fresh load starts at ON again. Audio fades out when the intro ends or is skipped.

### v10: Personalized accounts (what was actually tested)

Run against the real server with a real SQLite file, driven by a real Chromium browser (Playwright), plus 16 API tests (`npm test`):

- Registration, valid login, wrong-password login, logout (server session destroyed, old cookie rejected), session survives reload.
- Password validation (too short, no number, no letter, too long, mismatch, equals email); Argon2id hash in DB, only the session-token hash stored.
- Save vehicles (several), edit/delete, prefill the estimator from the garage.
- Save a prediction, list it, reopen it into the estimator; save a PDF report and download it (valid `%PDF-` file).
- Saved data still present after logout and a fresh login.
- Two-user isolation (user B gets 404 on user A's ids; lists empty) and 401 for every data route without a session.
- Password reset end to end (single use, expiry, old sessions ended, no account enumeration) using the dev reset link.
- CSRF header/origin guard, rate limiting for sign-in and sign-up, SQL-injection-looking input stored as data.
- Guest path: doomsday intro appears first with its sound label and Skip, no login wall, scroll opening, Welcome page, LAUNCH, all three dashboard pages, presets, guest PDF download.
- Production mode: cookie carries `Secure`, reset link is not returned in the API response.
- Mobile (390 px) and tablet (768 px): no horizontal overflow.

**Not tested:** real SMTP delivery of reset emails (nodemailer code path is untested; without SMTP the link goes to the console),
audible sound playback and the look of the cursor effect (a headless browser cannot judge those; code is unchanged from v9),
multi-process deployments (rate limits are in-memory per process), and Postgres (not implemented).
The hosted preview artifact has no backend, so account pages there show an "unavailable" message instead of working.


### v11: AI Assistant (what was actually tested)

- 9 server tests (`tests/assistant.test.ts`): grounding (real bundle numbers appear in the prompt), context whitelisting and bounds,
  header requirement, input validation, history/length caps, `store:false` and system prompt passed to the model client,
  503 / 502 / empty-answer handling without leaking upstream text or keys, rate limiting, prompt layout. These use a **fake Gemini client**.
- 41 browser checks (Playwright/Chromium) of the real UI against the real assistant route with a **fake Gemini client**: button position,
  open / minimize / reopen / Esc / close-clears, exact welcome text, the six estimator suggestions, suggestions and context label
  changing on Model Validation and Formula & Assumptions, typing indicator, Enter / Shift+Enter, history kept across pages,
  the on-screen SoH reaching the model prompt, error bubble + recovery, mobile 390 px / tablet 768 px layout, reduced motion, no console errors.
- Real server with no Gemini key: the 503 path and message in the UI, no key material in responses, chat wiped on sign-in and sign-out.
- The 55 account/guest/intro/dashboard checks from v10 were re-run and still pass.

**Not tested:** a real Gemini call (no API key or outbound access in the build sandbox), so answer quality and the default model id
`gemini-4-hydrogen` against your key are unverified. Add your key, then try the six suggested questions yourself.

### v12: Backend and database audit (what changed)

See `AUDIT.md` for the full report. Short version: PDFs moved out of the database into file storage; analyses keep SHAP, narrative source and model metadata;
signed-in assistant chats are saved and deletable; Helmet, CORS policy, health endpoint, transactions, scoped body limits, rate-limited Gemini routes with safe errors;
`.env.local` now actually loads; SHAP additivity and XGBoost export defects fixed; seven missing Python modules reconstructed and tested on synthetic data.
No UI redesign. Intro, audio, theme, login/sign-up design, assistant button and animations are unchanged.

**Remaining external setup:** Gemini API key (and confirm the model id), SMTP for reset emails, HTTPS + `NODE_ENV=production` + `APP_URL` + `TRUST_PROXY`,
persistent disks for `DATABASE_PATH` and `REPORTS_DIR` with backups, and the NASA `.mat` files if you want to retrain.
