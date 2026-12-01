<# .SYNOPSIS Backs up, pulls the latest code from GitHub, rebuilds and restarts. #>
Import-Module (Join-Path $PSScriptRoot 'ErpShop.psm1') -Force
Assert-ErpPrerequisites
if (-not (Test-Path (Get-ErpEnvFile))) {
  throw 'The shop server is not installed on this PC yet (deploy/.env is missing), so there is nothing to upgrade. Install it once with install.ps1: see docs/DEPLOY_WINDOWS.md, section 2. Nothing was changed.'
}
# New settings first: the code may already have been pulled by hand (git pull before this script).
$early = Update-ErpEnvFile
if ($early.Count -gt 0) { Write-ErpStep "Added new settings to deploy/.env: $($early -join ', '). Back up deploy/.env again." }
Write-ErpStep 'Backing up before upgrade'
Invoke-ErpBackupNow
Write-ErpStep 'Fetching the latest version'
& git -C (Get-ErpRepoRoot) pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'git pull failed (local changes or diverged history). Nothing was changed.' }
$added = Update-ErpEnvFile
if ($added.Count -gt 0) { Write-ErpStep "Added new settings to deploy/.env: $($added -join ', '). Back up deploy/.env again." }
Write-ErpStep "Rebuilding version $(Set-ErpAppVersion) and restarting (database migrations run automatically)"
Invoke-ErpCompose up -d --build --wait --wait-timeout 900
Write-ErpStep 'Configuring the sign-in server for staff onboarding'
Invoke-ErpEnsureKeycloakClients

Write-Host 'Upgrade finished.' -ForegroundColor Green
