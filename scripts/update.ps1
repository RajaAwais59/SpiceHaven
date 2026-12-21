# Get the latest code from GitHub and rebuild. Your orders, menu and settings are kept.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
& "$PSScriptRoot\backup.ps1"
if (Test-Path .git) { git pull }
docker compose up -d --build
Write-Host 'Updated.' -ForegroundColor Green
