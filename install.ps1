# Windows. All the work is in install.mjs.
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Error 'Node.js 20 or later is needed: winget install OpenJS.NodeJS.LTS'; exit 1 }
& node (Join-Path $PSScriptRoot 'install.mjs') @args
exit $LASTEXITCODE
