# BatteryLens deployment guide (single server)

No hosting provider has been chosen, so **nothing here has been deployed** and no URL exists. This guide is generic. Examples for Caddy, nginx and
systemd are standard configurations that were **not run** in the build environment. Tell me your provider (VPS, Windows server, Render, Railway, Fly.io,
a home server behind a tunnel, ...) and I can tailor the steps and test what can be tested.

## 0. What you need

| Requirement | Why |
|---|---|
| Node.js **22.13 or newer** (`node -v`) | uses the built-in `node:sqlite` |
| A machine with a **persistent disk** | SQLite file + PDF files live on disk. Hosts with ephemeral filesystems lose them on every deploy |
| A domain name and HTTPS | secure cookies, HSTS, email links |
| SMTP account | password-reset and verification emails |
| Gemini API key (optional) | listing extraction, AI summaries, assistant |
| Python 3.10+ (only for retraining) | not needed to run the site |

## 1. Install

```bash
unzip BatteryLens-Final-Production-Ready.zip && cd BatteryLens
npm install --legacy-peer-deps      # or: bun install --frozen-lockfile
npm run build                       # creates dist/
```

## 2. Configure (`.env.local` in the project folder, never committed)

```
NODE_ENV=production            # npm start sets this for you (cross-env), harmless to repeat
PORT=3000
APP_URL=https://batterylens.example.com
TRUST_PROXY=1
DATABASE_PATH=/var/lib/batterylens/batterylens.db
REPORTS_DIR=/var/lib/batterylens/reports
GEMINI_API_KEY=...
GEMINI_SERVER_MODEL=...        # only after `npm run check:gemini` tells you which models your key can use
SMTP_HOST=...  SMTP_PORT=587  SMTP_SECURE=false  SMTP_USER=...  SMTP_PASS=...  SMTP_FROM="BatteryLens <no-reply@example.com>"
APP_SECRET=...                 # 32+ random characters, enables two-factor authentication
```

Create the data folder and make it writable only by the service user: `sudo install -d -o batterylens -m 700 /var/lib/batterylens`.

Run the checks, in this order. Each prints exactly what is wrong:

```bash
npm run check:config      # production checklist (exit 1 on blocking errors)
npm run check:gemini      # calls Gemini with your key and model
npm run check:smtp        # verifies the SMTP login; add an address to also send a real test email:  npm run check:smtp -- you@example.com
npm run db:migrate        # optional, the server migrates on start
```

## 3. Run

```bash
npm start                 # production mode; Windows PowerShell and Linux alike
```
`GET /api/health` must answer `{"status":"ok", ...}`.

### Keep it running (Linux, systemd) - example, not tested here
```ini
# /etc/systemd/system/batterylens.service
[Unit]
Description=BatteryLens
After=network.target
[Service]
User=batterylens
WorkingDirectory=/srv/batterylens
ExecStart=/usr/bin/npm start
Restart=on-failure
Environment=PORT=3000
[Install]
WantedBy=multi-user.target
```
`sudo systemctl enable --now batterylens`. On Windows use Task Scheduler ("at startup", run `npm start` in the project folder) or a service wrapper such as NSSM.

## 4. HTTPS and the reverse proxy

Node listens on plain http; a reverse proxy terminates TLS. Set `TRUST_PROXY=1` (one proxy in front). Then the app:
reads the real client address (for rate limits) from `X-Forwarded-For` as appended by your proxy, treats `X-Forwarded-Proto: https` as secure,
and redirects plain-http requests to `https://<APP_URL host>` (except `/api/health`). **The proxy must overwrite, not append to, forwarded headers
sent by clients**, and Node's port must not be reachable from the internet except through the proxy (firewall it to localhost).

Caddy (automatic certificates) - example, not tested here:
```
batterylens.example.com {
    reverse_proxy 127.0.0.1:3000
}
```
nginx - example, not tested here:
```
server {
  listen 443 ssl http2;  server_name batterylens.example.com;
  # ssl_certificate / ssl_certificate_key (for example from certbot)
  client_max_body_size 11m;                      # photo upload route allows 10 MB
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;   # overwrite, do not append client-supplied values
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
server { listen 80; server_name batterylens.example.com; return 301 https://$host$request_uri; }
```
If Node is exposed directly with no proxy, leave `TRUST_PROXY` unset (and terminate TLS some other way; cookies require https in production).

## 5. After going live: verify (these cannot be done for you)

1. `https://your-domain/api/health` shows `status: ok`, `gemini.configured: true`.
2. Create an account: you receive a verification email whose link starts with your `https://` address; open it; sign in.
3. "Forgot password" delivers an email; the link works once; other devices are signed out.
4. Enable two-factor authentication in My Profile; sign out and in again.
5. Save an analysis, a vehicle and a PDF; **restart the service**; confirm they are still there (`npm run db:verify`).
6. Run one backup and one restore drill (see README, "Backup and restore") before you rely on backups.
7. Browser dev-tools console shows no Content-Security-Policy errors on the pages you use.

## 6. Recovery after a server failure

1. New machine: install Node 22.13+, unzip the same release, `npm install`, `npm run build`, recreate `.env.local` (keep a copy of it in a password manager, **including `APP_SECRET`**; without the same `APP_SECRET`, enabled two-factor setups cannot be decrypted).
2. Restore the latest backup: `npm run db:restore -- <backup.db> <backup-reports-folder> --force`, which checks the backup, moves old data aside, restores, and verifies every PDF's SHA-256.
3. `npm start`, then check `/api/health` and `npm run db:verify`.
