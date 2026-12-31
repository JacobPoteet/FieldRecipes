<#
.SYNOPSIS
    Build Field Recipes from this checkout and install it for the current user.

.DESCRIPTION
    Builds the installer and runs it silently, with no admin prompt. Run it again after
    pulling to pick up new changes; no version bump or release is involved.

    Settings and saved checks live in %APPDATA%\FieldRecipes, which this never touches.
    The script refuses to run while Field Recipes is open, since Windows locks a running exe.

.PARAMETER Launch
    Start Field Recipes once the install finishes.
#>
param([switch]$Launch)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$running = Get-Process -Name "Field Recipes" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "Field Recipes is open. Close it first." -ForegroundColor Yellow
    exit 1
}

npm ci
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run dist
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
$setup = Join-Path $root "dist\release\Field-Recipes-Setup-$version.exe"
$done = Start-Process -FilePath $setup -ArgumentList "/S" -Wait -PassThru
if ($done.ExitCode -ne 0) {
    Write-Host "The installer stopped with code $($done.ExitCode)." -ForegroundColor Red
    exit $done.ExitCode
}
Write-Host "Installed Field Recipes $version. It is in the Start menu." -ForegroundColor Green
if ($Launch) { Start-Process (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Field Recipes.lnk") }
