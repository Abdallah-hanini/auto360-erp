<# .SYNOPSIS Shows service health and the latest backup. #>
Import-Module (Join-Path $PSScriptRoot 'ErpShop.psm1') -Force
$cfg = Read-ErpEnv
$running = @(& docker compose -f (Join-Path (Get-ErpRepoRoot) 'deploy/docker-compose.prod.yml') --env-file (Get-ErpEnvFile) ps --services)
if ($running.Count -eq 0) {
  Write-Host 'The shop server is not running (no services). Start it with .\deploy\windows\start.ps1, or finish the installation with install.ps1.' -ForegroundColor Yellow
} else {
  Invoke-ErpCompose ps --format 'table {{.Service}}\t{{.Status}}'
}
$dir = $cfg['ERP_BACKUP_DIR']
if (-not $dir -or -not (Test-ErpBackupDrive $dir)) {
  Write-Host "BACKUP FOLDER NOT AVAILABLE: '$dir' (drive missing). Connect the backup drive or run install.ps1 again with -BackupDir set to a folder on this PC." -ForegroundColor Red
} else {
  $last = Join-Path $dir 'LAST_SUCCESS.txt'
  $fail = Join-Path $dir 'LAST_FAILURE.txt'
  if (Test-Path $fail) { Write-Host "BACKUP FAILURE: $(Get-Content $fail)" -ForegroundColor Red }
  if (Test-Path $last) { Write-Host "Last successful backup (UTC): $(Get-Content $last)" } else { Write-Host 'No successful backup yet.' -ForegroundColor Yellow }
}
Write-Host "Open $($cfg['ERP_PUBLIC_URL']) in a browser."
