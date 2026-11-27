#!/usr/bin/env bash
# OMGO Arcade auf einer Ubuntu-VM (z. B. Oracle Cloud Free) installieren oder aktualisieren.
#
#   bash ~/omgo-arcade/setup.sh                    -> Adresse https://<ip-mit-bindestrichen>.sslip.io
#   bash ~/omgo-arcade/setup.sh arcade.deine.de    -> eigene Domain (A-Record muss auf die VM zeigen)
#
# Mehrfach ausführbar: Beim Update werden nur App und Server ersetzt, die Account-Datenbank bleibt erhalten.
# Installiert: Node.js 24, Caddy (HTTPS per Let's Encrypt), systemd-Dienst "omgo-arcade".
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/omgo-arcade
DATA=/var/lib/omgo-arcade
PORT=3101

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }

if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi

# ---------- Domain ----------
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ] && [ -f /etc/omgo-arcade.domain ]; then DOMAIN="$(cat /etc/omgo-arcade.domain)"; fi
if [ -z "$DOMAIN" ]; then
  IP="$(curl -fsS4 https://api.ipify.org || true)"
  [ -n "$IP" ] || { echo "Öffentliche IP nicht ermittelbar - Domain als Parameter angeben."; exit 1; }
  DOMAIN="${IP//./-}.sslip.io"
fi
echo "$DOMAIN" | $SUDO tee /etc/omgo-arcade.domain >/dev/null

# ---------- Node.js 24 (node:sqlite braucht >= 22.5) ----------
need_node=1
if command -v node >/dev/null; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 23 ] && need_node=0
fi
if [ "$need_node" = 1 ]; then
  say "Installiere Node.js 24 ..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | $SUDO bash -
  $SUDO apt-get install -y nodejs
fi

# ---------- Caddy ----------
if ! command -v caddy >/dev/null; then
  say "Installiere Caddy ..."
  $SUDO apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | $SUDO gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | $SUDO tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  $SUDO apt-get update
  $SUDO apt-get install -y caddy
fi

# ---------- Firewall der VM (Oracle-Images blocken alles außer SSH per iptables) ----------
say "Öffne Ports 80 und 443 ..."
for p in 80 443; do
  if ! $SUDO iptables -C INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT 2>/dev/null; then
    # vor der ersten REJECT-Regel einfügen, sonst greift sie nie
    pos="$($SUDO iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')"
    $SUDO iptables -I INPUT "${pos:-1}" -p tcp --dport "$p" -m state --state NEW -j ACCEPT
  fi
done
if command -v netfilter-persistent >/dev/null; then $SUDO netfilter-persistent save >/dev/null; fi

# ---------- App kopieren ----------
say "Installiere App nach $APP ..."
$SUDO id -u omgo >/dev/null 2>&1 || $SUDO useradd --system --home "$DATA" --shell /usr/sbin/nologin omgo
$SUDO mkdir -p "$APP" "$DATA"
$SUDO rm -rf "$APP/public"
$SUDO cp -r "$SRC/public" "$SRC/server.mjs" "$SRC/package.json" "$APP/"
if [ -f "$SRC/arcade.db" ] && [ ! -f "$DATA/arcade.db" ]; then
  say "Übernehme mitgelieferte Account-Datenbank ..."
  $SUDO cp "$SRC/arcade.db" "$DATA/arcade.db"
fi
(cd "$APP" && $SUDO npm install --omit=dev --no-audit --no-fund)
$SUDO chown -R omgo:omgo "$DATA"

# Optional: YouTube-Suche im Musik-Player -> Schlüssel in /etc/omgo-arcade.env eintragen (YOUTUBE_API_KEY=...)
$SUDO touch /etc/omgo-arcade.env

$SUDO tee /etc/systemd/system/omgo-arcade.service >/dev/null <<UNIT
[Unit]
Description=OMGO Arcade (Arena-Server + Arcade-Seite)
After=network-online.target
Wants=network-online.target

[Service]
User=omgo
WorkingDirectory=$APP
EnvironmentFile=/etc/omgo-arcade.env
ExecStart=/usr/bin/node $APP/server.mjs --host 127.0.0.1 --port $PORT --static $APP/public --db $DATA/arcade.db
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

$SUDO tee /etc/caddy/Caddyfile >/dev/null <<CADDY
$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:$PORT
}
CADDY

say "Starte Dienste ..."
$SUDO systemctl daemon-reload
$SUDO systemctl enable omgo-arcade >/dev/null 2>&1
$SUDO systemctl restart omgo-arcade
$SUDO systemctl reload caddy 2>/dev/null || $SUDO systemctl restart caddy

for i in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && break
  sleep 1
done
if ! curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Server antwortet nicht. Log: sudo journalctl -u omgo-arcade -n 50"
  exit 1
fi

say "Fertig: https://$DOMAIN"
echo "  (Das HTTPS-Zertifikat holt Caddy beim ersten Aufruf, das dauert ein paar Sekunden.)"
echo "  Logs:      sudo journalctl -u omgo-arcade -f"
echo "  Neustart:  sudo systemctl restart omgo-arcade"
