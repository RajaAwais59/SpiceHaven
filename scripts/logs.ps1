# Show live server logs (Ctrl+C to stop watching)
Set-Location (Split-Path -Parent $PSScriptRoot)
docker compose logs -f --tail 100 spicehaven
