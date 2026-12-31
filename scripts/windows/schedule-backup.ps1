# Registers a daily 03:00 Windows Task Scheduler job that runs scripts\windows\backup.ps1. Run once, in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\windows\schedule-backup.ps1
$project = (Resolve-Path "$PSScriptRoot\..\..").Path
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$project\scripts\windows\backup.ps1`"" -WorkingDirectory $project
$trigger = New-ScheduledTaskTrigger -Daily -At 3am
Register-ScheduledTask -TaskName "BatteryLens daily backup" -Action $action -Trigger $trigger -Description "Backs up the BatteryLens database and reports" -Force
Write-Host "Scheduled. Verify with: Get-ScheduledTask 'BatteryLens daily backup'"
