<#
  Put this project on GitHub as a PUBLIC repository.
      powershell -ExecutionPolicy Bypass -File .\scripts\publish-to-github.ps1
  Uses GitHub CLI (gh) if installed and signed in; otherwise prints the two commands to finish by hand.
#>
param([string]$User = 'RajaAwais59', [string]$Repo = 'SpiceHaven')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Write-Host 'Git is not installed. Get it from https://git-scm.com/download/win and run this again.' -ForegroundColor Red; exit 1 }

if (-not (Test-Path .git)) { git init -b main | Out-Null }
if (-not (git config user.name))  { git config user.name  'Hafiz Awais Nadeem' }
if (-not (git config user.email)) { git config user.email 'awaisnad2@gmail.com' }

# Safety: secrets and data must never be uploaded
foreach ($p in '.env', 'data', 'backups', 'node_modules') {
    if ((Test-Path $p) -and -not (git check-ignore $p)) { Write-Host "STOP: $p is not ignored by .gitignore" -ForegroundColor Red; exit 1 }
}
git add -A
$ErrorActionPreference = 'Continue'
git diff --cached --quiet
$hasChanges = ($LASTEXITCODE -ne 0)
$ErrorActionPreference = 'Stop'
if ($hasChanges) { git commit -m 'SpiceHaven v2.0.0: ordering website, staff roles, Docker deployment' | Out-Null }

$ErrorActionPreference = 'Continue'
$ghOk = $false
if (Get-Command gh -ErrorAction SilentlyContinue) { gh auth status *> $null; $ghOk = ($LASTEXITCODE -eq 0) }
$ErrorActionPreference = 'Stop'

if ($ghOk) {
    gh repo create "$User/$Repo" --public --source . --remote origin --push --description 'SpiceHaven: online ordering website + staff dashboard with roles, Docker-ready (Northampton, UK)'
    Write-Host "Done: https://github.com/$User/$Repo" -ForegroundColor Green
} else {
    Write-Host ''
    Write-Host '1) Open https://github.com/new and create an EMPTY public repository named' $Repo '(no README, no .gitignore, no licence).' -ForegroundColor Yellow
    Write-Host '2) Then run:' -ForegroundColor Yellow
    Write-Host "   git remote add origin https://github.com/$User/$Repo.git"
    Write-Host '   git push -u origin main'
}
