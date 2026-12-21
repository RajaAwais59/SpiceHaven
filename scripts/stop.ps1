# Stop SpiceHaven (your data is kept)
Set-Location (Split-Path -Parent $PSScriptRoot)
docker compose down
