param(
  [ValidateSet("start", "stop", "status")]
  [string]$Action = "start",
  [int]$Port = 5434
)

$ErrorActionPreference = "Stop"
$pgBin = @("C:\Program Files\PostgreSQL\19\bin", "C:\Program Files\PostgreSQL\18\bin") |
  Where-Object { Test-Path $_ } |
  Select-Object -First 1

if (-not $pgBin) {
  throw "PostgreSQL binaries not found in C:\Program Files\PostgreSQL\{18,19}\bin. Use Docker Compose instead."
}

$dataDir = Join-Path $PSScriptRoot "..\.postgres\data"
$logFile = Join-Path $PSScriptRoot "..\.postgres\postgres.log"
$initdb = Join-Path $pgBin "initdb.exe"
$pgCtl = Join-Path $pgBin "pg_ctl.exe"
$createdb = Join-Path $pgBin "createdb.exe"

if ($Action -eq "status") {
  if (Test-Path $dataDir) {
    & $pgCtl -D $dataDir status
  } else {
    Write-Host "Local PostgreSQL data directory not initialized."
  }
  exit 0
}

if ($Action -eq "stop") {
  if (Test-Path $dataDir) {
    & $pgCtl -D $dataDir stop -m fast
  }
  exit 0
}

if (-not (Test-Path $dataDir)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $dataDir) | Out-Null
  & $initdb -D $dataDir -U postgres --auth=trust -E UTF8 | Out-Null
}

$status = & $pgCtl -D $dataDir status 2>&1
if ($LASTEXITCODE -ne 0) {
  & $pgCtl -D $dataDir -l $logFile -o "-p $Port" start
  Start-Sleep -Seconds 2
}

$dbCheck = & (Join-Path $pgBin "psql.exe") -h 127.0.0.1 -p $Port -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='twiggy_genie'"
if ("$dbCheck".Trim() -ne "1") {
  & $createdb -h 127.0.0.1 -p $Port -U postgres twiggy_genie
}

Write-Host "Local PostgreSQL is running on 127.0.0.1:$Port (database: twiggy_genie)"
