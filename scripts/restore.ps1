<#
  Restore a backup made by backup.ps1. This REPLACES the current data.
      powershell -ExecutionPolicy Bypass -File .\scripts\restore.ps1 -Backup backups\2026-12-21_1030
#>
param([Parameter(Mandatory = $true)][string]$Backup)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$full = (Resolve-Path $Backup).Path
if (-not (Test-Path (Join-Path $full 'db.json'))) { Write-Host "No db.json in $full" -ForegroundColor Red; exit 1 }
$answer = Read-Host "This replaces ALL current data with $full. Type YES to continue"
if ($answer -ne 'YES') { Write-Host 'Cancelled.'; exit 0 }
docker compose stop spicehaven
docker compose run --rm --no-deps --user node -v "${full}:/restore:ro" --entrypoint node spicehaven -e "require('fs').cpSync('/restore','/data',{recursive:true,force:true});console.log('restored')"
docker compose start spicehaven
Write-Host 'Restore finished.' -ForegroundColor Green
