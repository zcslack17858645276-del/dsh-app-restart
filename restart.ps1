# Restart helper for the DeepSeek Harness desktop app.
#
# Invoked detached by the app-restart plugin's host half (index.js). Steps:
#   1. wait briefly, so the HTTP 202 can leave the Host process first;
#   2. terminate the Electron main process (the Host's parent); the Host child
#      shuts itself down when its IPC channel disconnects;
#   3. wait until both pids are gone (single-instance lock released);
#   4. start the app executable again.
param(
  [Parameter(Mandatory = $true)][int]$ElectronPid,
  [Parameter(Mandatory = $true)][int]$HostPid,
  [Parameter(Mandatory = $true)][string]$ExePath,
  [Parameter(Mandatory = $true)][string]$WorkDir,
  [string]$LogPath = '',
  [int]$DelayMs = 900,
  [int]$TimeoutMs = 45000
)

$ErrorActionPreference = 'Continue'

function Write-Log([string]$Message) {
  if ([string]::IsNullOrEmpty($LogPath)) { return }
  try {
    $stamp = (Get-Date).ToString('o')
    Add-Content -LiteralPath $LogPath -Value ('[' + $stamp + '] ' + $Message) -Encoding UTF8
  } catch {
    # logging is best-effort
  }
}

Write-Log ('helper start electron=' + $ElectronPid + ' host=' + $HostPid + ' exe=' + $ExePath)
Start-Sleep -Milliseconds $DelayMs

try {
  Stop-Process -Id $ElectronPid -Force -ErrorAction Stop
  Write-Log 'electron main stopped'
} catch {
  Write-Log ('electron stop failed: ' + $_.Exception.Message)
}

$deadline = (Get-Date).AddMilliseconds($TimeoutMs)
while ((Get-Date) -lt $deadline) {
  $alive = @(Get-Process -Id @($ElectronPid, $HostPid) -ErrorAction SilentlyContinue)
  if ($alive.Count -eq 0) { break }
  Start-Sleep -Milliseconds 250
}

$stillAlive = @(Get-Process -Id @($ElectronPid, $HostPid) -ErrorAction SilentlyContinue)
if ($stillAlive.Count -gt 0) {
  Write-Log ('timed out waiting for old processes; alive=' + (($stillAlive | ForEach-Object { $_.Id }) -join ','))
  # The Host normally exits on its own once the Electron main process is gone
  # (it listens for the IPC channel disconnect). If it lingers, force it down so
  # the new instance does not race a stale Host.
  try {
    Stop-Process -Id $HostPid -Force -ErrorAction Stop
    Write-Log 'host stopped after timeout'
  } catch {
    Write-Log ('host stop failed: ' + $_.Exception.Message)
  }
} else {
  Write-Log 'old processes are gone'
}

# Let the single-instance lock release before starting the new instance.
Start-Sleep -Milliseconds 500

# The helper was spawned by the Host, which the desktop shell starts as a plain
# Node process: its environment contains ELECTRON_RUN_AS_NODE=1 plus the shell's
# own DSH_* / NODE_* overrides. The relaunched Electron app must start the way an
# Explorer launch would, so strip those variables from the inherited environment
# before starting it.
try {
  Get-ChildItem Env: | Where-Object { $_.Name -match '^(ELECTRON_|NODE_|DSH_)' } | ForEach-Object {
    Remove-Item -LiteralPath ('Env:' + $_.Name) -ErrorAction SilentlyContinue
  }
  Write-Log 'inherited environment sanitized'
} catch {
  Write-Log ('environment sanitize failed: ' + $_.Exception.Message)
}

Write-Log ('relaunching ' + $ExePath)
try {
  $launched = Start-Process -FilePath $ExePath -WorkingDirectory $WorkDir -PassThru
  Write-Log ('relaunch requested pid=' + $launched.Id)
  exit 0
} catch {
  Write-Log ('relaunch failed: ' + $_.Exception.Message)
  exit 1
}
