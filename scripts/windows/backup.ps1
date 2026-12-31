# BatteryLens backup for Windows (PowerShell). Run from the project folder:  powershell -ExecutionPolicy Bypass -File scripts\windows\backup.ps1
# Creates backup\batterylens-<time>.db and backup\reports-<time>\ using `npm run db:backup`, then deletes backups older than 30 days.
# Schedule it daily with: scripts\windows\schedule-backup.ps1
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")
npm run db:backup
if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
$limit = (Get-Date).AddDays(-30)
Get-ChildItem backup -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $limit } | Remove-Item -Recurse -Force
Write-Host "Backup finished. Copy the 'backup' folder to another drive or cloud storage: a backup on the same disk does not protect against disk failure."
