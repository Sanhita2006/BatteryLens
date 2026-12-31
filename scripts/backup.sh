#!/usr/bin/env bash
# Linux/macOS backup. Run from the project folder (cron example: 0 3 * * * cd /srv/batterylens && ./scripts/backup.sh >> backup.log 2>&1)
set -euo pipefail
cd "$(dirname "$0")/.."
npm run --silent db:backup
find backup -mindepth 1 -maxdepth 1 -mtime +30 -exec rm -rf {} +
echo "Backup finished. Copy ./backup off this machine (rsync, rclone, object storage)."
