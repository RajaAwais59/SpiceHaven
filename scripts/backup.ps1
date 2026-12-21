# Copy all SpiceHaven data (orders, menu, settings, staff, photos) to backups\<date-time>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$dest = Join-Path 'backups' (Get-Date -Format 'yyyy-MM-dd_HHmm')
New-Item -ItemType Directory -Force -Path $dest | Out-Null
docker compose cp spicehaven:/data/. $dest
if ($LASTEXITCODE -ne 0) { Write-Host 'Backup failed. Is SpiceHaven running?  (scripts\setup.ps1)' -ForegroundColor Red; exit 1 }
Write-Host "Backup saved to $dest" -ForegroundColor Green
