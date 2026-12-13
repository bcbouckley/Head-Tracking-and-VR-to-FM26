# Starts the head tracker for FM26:
#  1. Starts the local web server (serve.ps1), if it does not run yet.
#  2. Opens the tracker page in game mode, in its own Edge window and profile.
#
# Edge normally slows down or stops pages that are hidden behind another window.
# The flags below stop that, so tracking continues while FM26 is in front.
# A separate Edge profile is used, because these flags only work when Edge starts with them.
# Run:  powershell -ExecutionPolicy Bypass -File start-for-game.ps1
param([int]$Port = 8080)

$here = $PSScriptRoot

# 1. Web server
$listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if (-not $listening) {
  Write-Host "Starting the web server on port $Port..."
  Start-Process powershell -WindowStyle Minimized -ArgumentList @('-ExecutionPolicy', 'Bypass', '-File', "`"$here\serve.ps1`"", '-Port', $Port)
  for ($i = 0; $i -lt 20 -and -not (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 250 }
}

# 2. Edge in app mode with a separate profile
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Error "Microsoft Edge not found."; exit 1 }

$profileDir = Join-Path $env:LOCALAPPDATA 'FM26HeadTracker\edge-profile'
$edgeArgs = @(
  "--user-data-dir=`"$profileDir`"",
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling',
  '--no-first-run',
  '--window-size=460,560',
  "--app=http://localhost:$Port/?game=1"
)
Start-Process $edge -ArgumentList $edgeArgs
Write-Host "Tracker started. Keep its window open (do not minimise it), then start FM26."
