#!/usr/bin/env bash
# Fester öffentlicher Link für den Heim-Server per Tailscale Funnel (statt wechselndem trycloudflare-Link).
# Einmal nach setup-home.sh ausführen:
#
#   sudo bash ~/omgo-arcade/setup-funnel.sh
#
# Dabei zwei Links im Browser bestätigen (Tailscale-Login, Funnel freischalten).
# Danach bleibt der Link über Neustarts gleich (https://<name>.<tailnet>.ts.net) und startet von selbst.
# Der Cloudflare-Quick-Tunnel (omgo-tunnel) wird abgeschaltet; setup-home.sh lässt ihn danach aus.
set -euo pipefail

PORT=3101
NAME=omgo
MARKER=/etc/omgo-arcade.funnel

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Bitte mit sudo starten: sudo bash $0"
  exit 1
fi

if ! curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Der OMGO-Server antwortet nicht auf Port $PORT. Erst setup-home.sh ausführen."
  exit 1
fi

# ---------- Tailscale ----------
if ! command -v tailscale >/dev/null; then
  say "Installiere Tailscale ..."
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable --now tailscaled >/dev/null 2>&1

if ! tailscale status >/dev/null 2>&1; then
  say "Tailscale-Anmeldung: den folgenden Link im Browser öffnen und bestätigen ..."
  tailscale up --hostname="$NAME"
fi

# ---------- Funnel (öffentlich, HTTPS, bleibt über Neustarts aktiv) ----------
say "Schalte Funnel ein ..."
echo "  Falls ein Link erscheint: im Browser öffnen und HTTPS/Funnel freigeben, dann geht es hier weiter."
tailscale funnel --bg "$PORT"

host="$(tailscale status --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s).Self.DNSName.replace(/\.$/,"")))')"
link="https://$host"
echo "$link" >"$MARKER"

# ---------- Quick-Tunnel abschalten ----------
systemctl disable --now omgo-tunnel >/dev/null 2>&1 || true

cat >/usr/local/bin/omgo-link <<'CMD'
#!/usr/bin/env bash
cat /etc/omgo-arcade.funnel
CMD
chmod 755 /usr/local/bin/omgo-link

say "Prüfe den Link (der erste Abruf kann bis zu einer Minute dauern, das Zertifikat wird erstellt) ..."
ok=0
for i in $(seq 1 30); do
  if curl -fsS --max-time 10 "$link/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done

say "Fertig."
echo "  Fester Link:  $link"
[ "$ok" = 1 ] || echo "  (antwortet noch nicht - in ein paar Minuten erneut probieren: curl $link/health)"
echo "  Diesen Link auf GitHub als Repository-Variable ARENA_SERVER eintragen."
