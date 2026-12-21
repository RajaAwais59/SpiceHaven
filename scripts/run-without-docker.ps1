<#
  Run SpiceHaven directly with Node.js (no Docker). Needs Node.js 20+ from https://nodejs.org
      powershell -ExecutionPolicy Bypass -File .\scripts\run-without-docker.ps1
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Node.js is not installed. Get the LTS version from https://nodejs.org and run this again.' -ForegroundColor Red; exit 1 }
if (-not (Test-Path .env)) {
    do {
        $sec = Read-Host 'Choose the OWNER password for the staff dashboard (10 or more characters)' -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
        $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    } while ($pw.Length -lt 10)
    $lines = Get-Content '.env.example' | ForEach-Object { if ($_ -like 'ADMIN_PASSWORD=*') { "ADMIN_PASSWORD=$pw" } else { $_ } }
    [IO.File]::WriteAllLines((Join-Path (Get-Location) '.env'), [string[]]$lines)
}
npm ci --omit=dev
Write-Host 'Open http://localhost:3000 (staff: http://localhost:3000/admin.html). Press Ctrl+C to stop.' -ForegroundColor Green
npm start
