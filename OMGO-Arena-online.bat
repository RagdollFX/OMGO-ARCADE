<# :
@echo off
rem ============================================================================
rem  OMGO Arena online: App bauen, Arena-Server starten (Warfare + Racing),
rem  Cloudflare-Tunnel oeffnen und den oeffentlichen Link in die Zwischenablage
rem  kopieren. Einfach doppelklicken. Zum Beenden: Enter druecken oder Fenster
rem  schliessen.
rem
rem  (Diese Datei ist Batch und PowerShell zugleich: der Batch-Teil startet
rem   unten stehenden PowerShell-Code.)
rem ============================================================================
title OMGO Arena online
set "ARENA_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ([IO.File]::ReadAllText($env:ARENA_BAT))"
echo.
pause
exit /b
#>

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Wichtig: 127.0.0.1 statt localhost - Windows loest localhost zuerst als IPv6 (::1) auf,
# der Server lauscht aber auf IPv4, dann laeuft jede Anfrage in den Timeout.
$local = '127.0.0.1'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent $env:ARENA_BAT
Set-Location -LiteralPath $root
$port = 3101
$server = $null
$tunnel = $null

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Fail($text) { Say "`n  FEHLER: $text" 'Red'; exit 1 }

# ---------- Voraussetzungen ----------
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Fail 'Node.js ist nicht installiert (https://nodejs.org).'
}

function Find-Cloudflared {
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($p in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
    if (Test-Path -LiteralPath $p) { return $p }
  }
  return $null
}

$cf = Find-Cloudflared
if (-not $cf) {
  Say 'cloudflared fehlt - wird einmalig ueber winget installiert ...' 'Yellow'
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $cf = Find-Cloudflared
  if (-not $cf) { Fail 'cloudflared konnte nicht installiert werden. Manuell: winget install --id Cloudflare.cloudflared' }
}

if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
  Fail "Port $port ist schon belegt. Laeuft der Server bereits (anderes Fenster)?"
}

try {
  # ---------- App bauen ----------
  if (-not (Test-Path -LiteralPath 'node_modules')) {
    Say 'Installiere Abhaengigkeiten (npm install) ...' 'Cyan'
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) { Fail 'npm install ist fehlgeschlagen.' }
  }
  Say 'Baue die App (vite build) ...' 'Cyan'
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { Fail 'Build fehlgeschlagen - siehe Ausgabe oben.' }

  # ---------- Arena-Server ----------
  Say "`nStarte Arena-Server auf Port $port ..." 'Cyan'
  $server = Start-Process node -ArgumentList 'server/warfare-server.mjs', '--static', 'dist', '--port', $port -PassThru -NoNewWindow
  $ok = $false
  for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
    if ($server.HasExited) { Fail 'Der Arena-Server hat sich beendet - siehe Ausgabe oben.' }
    try { Invoke-WebRequest "http://${local}:$port/health" -UseBasicParsing -TimeoutSec 2 | Out-Null; $ok = $true } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $ok) { Fail 'Der Arena-Server antwortet nicht.' }

  # ---------- Cloudflare-Tunnel ----------
  Say 'Oeffne Cloudflare-Tunnel ...' 'Cyan'
  $log = Join-Path $env:TEMP 'omgo-arena-tunnel.log'
  $logOut = Join-Path $env:TEMP 'omgo-arena-tunnel.out.log'
  Remove-Item -LiteralPath $log, $logOut -ErrorAction SilentlyContinue
  $tunnel = Start-Process $cf -ArgumentList 'tunnel', '--no-autoupdate', '--url', "http://${local}:$port" -PassThru -NoNewWindow -RedirectStandardError $log -RedirectStandardOutput $logOut

  $url = $null
  for ($i = 0; $i -lt 120 -and -not $url; $i++) {
    if ($tunnel.HasExited) { Fail "cloudflared hat sich beendet. Log: $log" }
    Start-Sleep -Milliseconds 500
    foreach ($f in @($log, $logOut)) {
      if (Test-Path -LiteralPath $f) {
        $m = Select-String -LiteralPath $f -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($m) { $url = $m.Matches[0].Value }
      }
    }
  }
  if (-not $url) { Fail "Keine Tunnel-Adresse erhalten. Log: $log" }

  Set-Clipboard -Value $url

  # Warten, bis die neue Adresse weltweit erreichbar ist (DNS braucht ein paar Sekunden)
  Say 'Warte, bis der Link erreichbar ist ...' 'Cyan'
  $reachable = $false
  for ($i = 0; $i -lt 40 -and -not $reachable; $i++) {
    try { Invoke-WebRequest "$url/health" -UseBasicParsing -TimeoutSec 4 | Out-Null; $reachable = $true } catch { Start-Sleep -Seconds 1 }
  }

  Say ''
  Say '  ============================================================' 'Green'
  Say '   OMGO ARENA ist online  (Warfare + Racing)' 'Green'
  Say ''
  Say "   $url" 'Yellow'
  Say ''
  Say '   Der Link ist in der Zwischenablage - einfach an alle schicken.' 'Green'
  Say '   Oeffne ihn auch selbst (nicht localhost), damit Einladungs-' 'Green'
  Say '   links funktionieren.' 'Green'
  Say '  ============================================================' 'Green'
  if (-not $reachable) { Say '   (Der Link antwortet noch nicht - in ein paar Sekunden erneut versuchen.)' 'Yellow' }
  Say ''

  Start-Process $url
  Say 'Server laeuft. Dieses Fenster offen lassen.' 'Gray'
  Say 'Zum Beenden Enter druecken (oder Fenster schliessen).' 'Gray'
  Say ''
  [void](Read-Host)
}
finally {
  Say 'Beende Tunnel und Server ...' 'Cyan'
  foreach ($p in @($tunnel, $server)) {
    if ($p -and -not $p.HasExited) { try { Stop-Process -Id $p.Id -Force } catch {} }
  }
}
