<#
  SpiceHaven - one-step setup and start on Windows (Docker Desktop)
  Run from the project folder (D:\SpiceHaven):
      powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
Write-Host ''
Write-Host '  SpiceHaven setup' -ForegroundColor Yellow
Write-Host ''

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host 'Docker Desktop is not installed. Install it from https://www.docker.com/products/docker-desktop/ and run this again.' -ForegroundColor Red
    exit 1
}
$ErrorActionPreference = 'Continue'
docker info *> $null
$dockerOk = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $dockerOk) {
    Write-Host 'Docker Desktop is installed but not running. Open Docker Desktop, wait until it says "Engine running", then run this again.' -ForegroundColor Red
    exit 1
}

$envFile = Join-Path (Get-Location) '.env'
if (-not (Test-Path $envFile)) {
    do {
        $sec = Read-Host 'Choose the OWNER password for the staff dashboard (10 or more characters)' -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
        $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        if ($pw.Length -lt 10) { Write-Host 'Too short, please use 10 or more characters.' -ForegroundColor Red }
    } while ($pw.Length -lt 10)
    $port = Read-Host 'Port to use on this computer (press Enter for 3000)'
    if (-not $port) { $port = '3000' }
    $lines = Get-Content '.env.example' | ForEach-Object {
        if ($_ -like 'ADMIN_PASSWORD=*') { "ADMIN_PASSWORD=$pw" }
        elseif ($_ -like 'HOST_PORT=*') { "HOST_PORT=$port" }
        elseif ($_ -like 'PUBLIC_URL=*') { "PUBLIC_URL=http://localhost:$port" }
        else { $_ }
    }
    [IO.File]::WriteAllLines($envFile, [string[]]$lines)   # UTF-8 without BOM
    Write-Host '.env created (your settings file - never upload it to GitHub).' -ForegroundColor Green
} else {
    Write-Host '.env already exists - keeping your settings.'
}

$port = '3000'; $user = 'admin'
foreach ($l in Get-Content $envFile) {
    if ($l -match '^HOST_PORT=(.+)$') { $port = $Matches[1].Trim() }
    if ($l -match '^ADMIN_USERNAME=(.+)$') { $user = $Matches[1].Trim() }
}

Write-Host 'Building and starting SpiceHaven (the first time takes 1-3 minutes)...'
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host 'Docker could not start SpiceHaven. Read the messages above.' -ForegroundColor Red; exit 1 }

$url = "http://localhost:$port"
Write-Host 'Waiting for the website to be ready...'
$ready = $false
for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
    try { $r = Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $ready = $true } } catch { Start-Sleep -Seconds 2 }
}
Write-Host ''
if ($ready) { Write-Host '  SpiceHaven is running!' -ForegroundColor Green } else { Write-Host '  Started, but not answering yet. Check:  docker compose logs spicehaven' -ForegroundColor Yellow }
Write-Host "  Website:          $url"
Write-Host "  Staff dashboard:  $url/admin.html   (username: $user)"
Write-Host ''
if ($ready) { Start-Process $url }
