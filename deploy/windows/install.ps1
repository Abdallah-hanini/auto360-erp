<#
.SYNOPSIS
  First-time installation (or re-start) of the shop server on this Windows PC.
.EXAMPLE
  .\deploy\windows\install.ps1
  Finds this PC's address on the shop network and backs up to C:\ERP-Backups.
.EXAMPLE
  .\deploy\windows\install.ps1 -SiteHost 192.168.1.50 -BackupDir E:\ERP-Backups
#>
param(
  # This PC's address on the shop network; found automatically when omitted.
  [string]$SiteHost,
  # Backup folder, ideally on a second disk or USB drive; C:\ERP-Backups when omitted.
  [string]$BackupDir = 'C:\ERP-Backups',
  [int]$HttpsPort = 443,
  # Use a host name or an address that is not (yet) on this PC, e.g. a DHCP reservation still to come.
  [switch]$SkipAddressCheck
)
Import-Module (Join-Path $PSScriptRoot 'ErpShop.psm1') -Force

Write-ErpStep 'Checking Docker Desktop'
Assert-ErpPrerequisites

if (-not $SiteHost) {
  $found = @(Get-ErpDefaultIPv4)
  if ($found.Count -ne 1) {
    $all = @(Get-ErpLocalIPv4) -join ', '
    throw "Could not tell which address staff should use (found: $(if ($found.Count) { $found -join ', ' } else { 'none' }); all addresses: $all). Connect the PC to the shop Wi-Fi or network, or give the address yourself, for example:  .\deploy\windows\install.ps1 -SiteHost 192.168.1.50   (no < > brackets). Nothing was changed."
  }
  $SiteHost = $found[0]
  Write-ErpStep "Using this PC's address on the shop network: $SiteHost"
}
if ($BackupDir -like 'C:*') {
  Write-Host "Backups go to $BackupDir on the system drive. Copy that folder to a USB drive regularly, or re-run with -BackupDir on a second drive." -ForegroundColor Yellow
}

# Check the address and the backup folder before writing anything.
$site = Get-ErpSiteValues -SiteHost $SiteHost -BackupDir $BackupDir -HttpsPort $HttpsPort
$ipv4 = $null
if ([System.Net.IPAddress]::TryParse($SiteHost, [ref]$ipv4) -and -not $SkipAddressCheck) {
  $mine = @(Get-ErpLocalIPv4)
  if ($mine.Count -gt 0 -and $mine -notcontains $SiteHost) {
    throw "$SiteHost is not an address of this PC (its addresses: $($mine -join ', ')). Run ipconfig and use the IPv4 address of the Wi-Fi or Ethernet adapter. Nothing was changed."
  }
}
if (-not (Test-ErpBackupDrive $BackupDir)) {
  $drives = (Get-PSDrive -PSProvider FileSystem | ForEach-Object { "$($_.Name):" }) -join ', '
  throw "The drive for the backup folder '$BackupDir' does not exist on this PC (drives: $drives). Choose a folder on one of them, ideally a second disk or a USB drive. Nothing was changed."
}

$envFile = Get-ErpEnvFile
if (Test-Path $envFile) {
  Write-ErpStep 'deploy/.env already exists; keeping its secrets and setting the address and backup folder'
  $text = [System.IO.File]::ReadAllText($envFile)
  [System.IO.File]::WriteAllText($envFile, (Set-ErpEnvValues -Content $text -Values $site), (New-Object System.Text.UTF8Encoding $false))
  $added = Update-ErpEnvFile
  if ($added.Count -gt 0) { Write-ErpStep "Added new settings to deploy/.env: $($added -join ', '). Back up deploy/.env again." }
} else {
  Write-ErpStep 'Creating deploy/.env with new random secrets'
  $content = New-ErpEnvContent -SiteHost $SiteHost -BackupDir $BackupDir -HttpsPort $HttpsPort
  [System.IO.File]::WriteAllText($envFile, $content + "`n", (New-Object System.Text.UTF8Encoding $false))
}

if (-not (Test-Path $BackupDir)) {
  Write-ErpStep "Creating backup folder $BackupDir"
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

Write-ErpStep "Building and starting version $(Set-ErpAppVersion) (first run takes several minutes)"
Invoke-ErpCompose up -d --build --wait --wait-timeout 900

Write-ErpStep 'Configuring the sign-in server for staff onboarding'
Invoke-ErpEnsureKeycloakClients

Write-ErpStep 'Exporting the shop certificate authority'
& (Join-Path $PSScriptRoot 'export-ca.ps1')

$cfg = Read-ErpEnv
Write-Host ''
Write-Host "Server is running at $($cfg.ERP_PUBLIC_URL)" -ForegroundColor Green
Write-Host 'Next steps (docs/DEPLOY_WINDOWS.md):'
Write-Host '  1. Trust deploy\erp-root-ca.crt on this PC (export-ca.ps1 -Install, as Administrator) and on staff devices.'
Write-Host '  2. Create the first administrator: .\deploy\windows\add-admin.ps1 -Username owner -Email you@example.com -FirstName ... -LastName ...'
Write-Host '  3. Copy deploy\.env to a safe offline place (USB key in a drawer). Without it, backups cannot be restored on a new PC.'
