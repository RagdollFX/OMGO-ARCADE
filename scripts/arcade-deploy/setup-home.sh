#!/usr/bin/env bash
# OMGO Arcade auf einem eigenen Rechner zuhause (alter PC/Laptop mit Ubuntu Server) installieren oder aktualisieren.
# Erreichbar von außen über einen Cloudflare-Quick-Tunnel: keine Portfreigabe im Router, keine Domain nötig.
#
#   sudo bash ~/omgo-arcade/setup-home.sh
#
# Danach:
#   omgo-link                               aktuellen öffentlichen Link anzeigen (ändert sich bei jedem Neustart)
#   sudo journalctl -u omgo-arcade -f       Server-Log
#   sudo systemctl restart omgo-arcade      Server neu starten
#
# Mehrfach ausführbar: Beim Update werden nur App, Server und Thumbnails ersetzt, die Account-Datenbank bleibt.
# Installiert: Node.js 24, cloudflared, systemd-Dienste "omgo-arcade" und "omgo-tunnel".
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/omgo-arcade
DATA=/var/lib/omgo-arcade
PORT=3101

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Bitte mit sudo starten: sudo bash $0"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg >/dev/null

# ---------- Node.js 24 (node:sqlite braucht >= 22.5) ----------
need_node=1
if command -v node >/dev/null; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 23 ] && need_node=0
fi
if [ "$need_node" = 1 ]; then
  say "Installiere Node.js 24 ..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

# ---------- cloudflared ----------
if ! command -v cloudflared >/dev/null; then
  say "Installiere cloudflared ..."
  mkdir -p --mode=0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' \
    >/etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq
  apt-get install -y -qq cloudflared >/dev/null
fi

# ---------- Laptop: beim Zuklappen nicht schlafen gehen ----------
mkdir -p /etc/systemd/logind.conf.d
cat >/etc/systemd/logind.conf.d/omgo-arcade.conf <<'CONF'
[Login]
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
CONF
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true

# ---------- App kopieren ----------
say "Installiere App nach $APP ..."
id -u omgo >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin omgo
mkdir -p "$APP" "$DATA"
rm -rf "$APP/public" "$APP/thumbs"
cp -r "$SRC/public" "$SRC/server.mjs" "$SRC/package.json" "$APP/"
THUMBS_ARG=""
if [ -d "$SRC/thumbs" ]; then
  cp -r "$SRC/thumbs" "$APP/thumbs"
  THUMBS_ARG="--thumbs $APP/thumbs"
  echo "  Memory-Thumbnails: $(find "$APP/thumbs" -name '*.webp' | wc -l) Bilder"
else
  echo "  Keine Memory-Thumbnails im Paket - Memory nutzt Platzhalter."
fi
if [ -f "$SRC/arcade.db" ] && [ ! -f "$DATA/arcade.db" ]; then
  say "Übernehme mitgelieferte Account-Datenbank ..."
  cp "$SRC/arcade.db" "$DATA/arcade.db"
fi
(cd "$APP" && npm install --omit=dev --no-audit --no-fund --loglevel=error)
chown -R omgo:omgo "$DATA"

# Optional: YouTube-Suche im Musik-Player -> Schlüssel in /etc/omgo-arcade.env eintragen (YOUTUBE_API_KEY=...)
touch /etc/omgo-arcade.env

cat >/etc/systemd/system/omgo-arcade.service <<UNIT
[Unit]
Description=OMGO Arcade (Arena-Server + Arcade-Seite)
After=network-online.target
Wants=network-online.target

[Service]
User=omgo
WorkingDirectory=$APP
EnvironmentFile=/etc/omgo-arcade.env
ExecStart=/usr/bin/node $APP/server.mjs --host 127.0.0.1 --port $PORT --static $APP/public --db $DATA/arcade.db $THUMBS_ARG
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

cat >/etc/systemd/system/omgo-tunnel.service <<UNIT
[Unit]
Description=OMGO Arcade - Cloudflare-Quick-Tunnel (öffentlicher Link)
After=network-online.target omgo-arcade.service
Wants=network-online.target

[Service]
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$PORT
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT

# Fester Link per Tailscale Funnel eingerichtet (setup-funnel.sh)? Dann Quick-Tunnel aus lassen.
FUNNEL=/etc/omgo-arcade.funnel
if [ -f "$FUNNEL" ]; then
  systemctl daemon-reload
  systemctl disable --now omgo-tunnel >/dev/null 2>&1 || true
  systemctl enable omgo-arcade >/dev/null 2>&1
  systemctl restart omgo-arcade
  for i in $(seq 1 20); do
    curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && break
    sleep 1
  done
  say "Fertig."
  echo "  Fester Link:  $(cat "$FUNNEL")   (Tailscale Funnel)"
  echo "  Logs:         sudo journalctl -u omgo-arcade -f"
  exit 0
fi

# Kurzbefehl: aktuellen Link des Tunnels anzeigen
cat >/usr/local/bin/omgo-link <<'CMD'
#!/usr/bin/env bash
link="$(journalctl -u omgo-tunnel -o cat --no-pager 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1)"
if [ -n "$link" ]; then echo "$link"; else echo "Noch kein Link - Tunnel startet gerade (sudo journalctl -u omgo-tunnel -f)"; exit 1; fi
CMD
chmod 755 /usr/local/bin/omgo-link

say "Starte Dienste ..."
systemctl daemon-reload
systemctl restart systemd-logind 2>/dev/null || true
systemctl enable omgo-arcade omgo-tunnel >/dev/null 2>&1
systemctl restart omgo-arcade

for i in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && break
  sleep 1
done
if ! curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Server antwortet nicht. Log: sudo journalctl -u omgo-arcade -n 50"
  exit 1
fi

systemctl restart omgo-tunnel
link=""
for i in $(seq 1 40); do
  link="$(journalctl -u omgo-tunnel -o cat --no-pager --since '-2min' | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1 || true)"
  [ -n "$link" ] && break
  sleep 1
done

say "Fertig."
if [ -n "$link" ]; then
  echo "  Öffentlicher Link:  $link"
  echo "  (für GitHub Pages ins Feld SERVER im Login eintragen, oder direkt öffnen)"
else
  echo "  Der Tunnel startet noch - Link gleich mit: omgo-link"
fi
echo "  Link später:        omgo-link   (ändert sich bei jedem Neustart des Rechners)"
echo "  Logs:               sudo journalctl -u omgo-arcade -f"
