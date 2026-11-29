# OMGO Arcade

Eigenständige Website mit dem OMGO-Arcade-Automaten und allen Spielen:
OMGO-DASH, OMGO ZOMBIES, OMGO MEMORY, OMGO SLICE, OMGO WARFARE, OMGO RACING, OMGO PETS, OMGO FARM, OMGO CRAWLER
(und OMGO UNDERWORLD im Code).

Ursprünglich Teil des Creative Managers, jetzt ein eigenes Projekt mit eigenem Repository.

## Voraussetzungen

Node.js `^22.18.0 || >=24.12.0` (der Server nutzt `node:sqlite`).

```sh
npm install
```

## Entwicklung

| Befehl | Was passiert |
| --- | --- |
| `npm run dev` | Vite-Dev-Server, nur Einzelspieler (ohne Accounts/Multiplayer) |
| `npm run arena` | Arena-Server (Port 3101) + Vite im LAN – Accounts, Multiplayer, Freunde/Chat |
| `npm run arena:server` | nur der Arena-Server |
| `npm run arena:serve` | bauen und die fertige Seite direkt vom Arena-Server ausliefern |
| `npm run build` | Produktions-Build nach `dist/` |
| `npm run build:pages` | statische Version für GitHub Pages nach `dist-pages/` |
| `npm run build:artifact` | statische Version für ein Claude-Artifact nach `dist-artifact/` (immer Gast-Modus) |
| `npm run deploy:build` | Deploy-Paket für eine eigene VM nach `deploy/omgo-arcade/` |
| `npm run crawler:report` | Spielanalyse OMGO CRAWLER: wo Spieler sterben, was hakt (aus `data/arcade.db`, siehe `docs/crawler-itemsystem.md`) |
| `npm run arcade:admin -- <Name>` | Admin-Recht geben (`--revoke` entzieht es, `--list` zeigt alle Admins) |
| `npm run thumbs:public` | Thumbnail-Auswahl für OMGO MEMORY neu erzeugen (`thumbs-public/`, nur lokal) |
| `npm test` | alle Tests (`npm run test:<spiel>` für einzelne Spiele) |

`OMGO-Arena-online.bat` (Windows, Doppelklick): baut die Seite, startet den Arena-Server und öffnet einen
Cloudflare-Tunnel mit öffentlichem Link.

## Öffentlich vs. lokal

Öffentliche Versionen (GitHub Pages, Artifact, Deploy-Paket) enthalten nur Inhalte, die öffentlich sein dürfen
(Schalter `VITE_PUBLIC_BUILD`, siehe `vite.config.js` und `src/components/arcade/core/hosting.js`):

- **Menü-Musik:** nur `menu-music.mp3` und `neon-velocity.mp3`. Weitere Songs in
  `src/components/arcade/menu-music/` laufen nur lokal; kommerzielle Songs sind per `.gitignore` aus dem
  Repository ausgeschlossen.
- **OMGO MEMORY:** Die Creative-Thumbnails stecken in **keinem** Build und nicht im Repository. Der Arena-Server
  liefert sie unter `/thumbs/` aus, standardmäßig die 200er-Auswahl aus `thumbs-public/` (liegt nur lokal, per
  `.gitignore` ausgeschlossen). Mit `--thumbs <ordner>` kann der Server einen anderen Ordner nutzen, z. B.
  `node server/warfare-server.mjs --static dist --thumbs public/thumbs` für alle Thumbnails. Ist der Server
  nicht erreichbar oder hat er keine Thumbnails (Artifact, GitHub Pages ohne Server, VM ohne Ordner), spielt
  Memory mit Platzhalter-Karten. Im Vite-Dev-Server kommen die Bilder aus `public/thumbs/` bzw. `thumbs-public/`.

## GitHub Pages

Der Workflow `.github/workflows/pages.yml` baut bei jedem Push auf `main` und veröffentlicht die Seite unter
`https://<account>.github.io/<repository>/`.

1. Repository auf GitHub anlegen und pushen.
2. **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
3. Ohne weitere Einstellung startet die Seite im Gast-Modus (alle Einzelspieler-Spiele, Fortschritt im Browser).

### Mit Login, Multiplayer und Freunden

GitHub Pages liefert nur die Seite aus. Für Accounts, Spielstände, Multiplayer und Chat braucht es zusätzlich den
Arena-Server, erreichbar über **HTTPS** (Pages läuft über HTTPS, der Browser blockt unverschlüsselte Verbindungen):

1. Arena-Server auf einer VM installieren (siehe unten). `setup.sh` richtet HTTPS automatisch ein und nennt am
   Ende die Adresse, z. B. `https://1-2-3-4.sslip.io`.
2. Auf GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable**
   - Name: `ARENA_SERVER`
   - Wert: `wss://<adresse-ohne-https>/warfare-ws`, z. B. `wss://1-2-3-4.sslip.io/warfare-ws`
3. **Actions → GitHub Pages → Run workflow**. Danach zeigt die Seite den Login.

**Ohne feste Adresse (Cloudflare-Quick-Tunnel):** Auf der Pages-Seite hat der Login ein Feld **SERVER**. Dort den
Link aus `OMGO-Arena-online.bat` eintragen (z. B. `https://abc-def.trycloudflare.com`). Die Adresse wird im Browser
gemerkt, hat Vorrang vor `ARENA_SERVER` und kann bei einem neuen Tunnel-Link einfach überschrieben werden (auch im
Fenster „SERVER OFFLINE“). Einladungslinks enthalten die Adresse automatisch (`?server=…`), Eingeladene müssen
nichts eintragen. Die Variable `ARENA_SERVER` ist dafür nicht nötig.

Der Server erlaubt Anfragen von fremden Adressen (CORS) und nutzt Tokens statt Cookies, daher ist auf
Server-Seite nichts weiter einzustellen. Für eine feste Adresse
(Variable `ARENA_SERVER`) eignet sich ein Quick-Tunnel nicht, weil sich seine Adresse bei jedem Start ändert.

## Deployment auf eine VM

```sh
npm run deploy:build              # -> deploy/omgo-arcade/
npm run deploy:build -- --with-db # zusätzlich data/arcade.db mitnehmen
scp -r deploy/omgo-arcade ubuntu@<ip>:~
ssh ubuntu@<ip> "bash ~/omgo-arcade/setup.sh"
```

Die VM liefert die Seite und den Arena-Server unter derselben Adresse aus. Details stehen im Kopf von
`scripts/arcade-deploy/setup.sh`.

## Aufbau

```
index.html                     Einstieg
src/main.js                    Vue + Pinia + Vuetify, startet ArcadeStandalone.vue
src/components/arcade/         Automat, Menü, Handy (Freunde/Chat/Musik), Kern (Accounts, Loot, Musik)
src/components/arcade/games/   ein Ordner pro Spiel, registriert in games.js
src/stores/arcade.js           gemeinsamer Store: Credits, Cases, Inventar, Statistiken
src/shared/softbody/           Softbody-Physik (OMGO SLICE)
server/                        Arena-Server: Warfare, Racing-Lobby, Accounts, Social, YouTube-Suche
scripts/                       Dev-Start, Builds (Pages, Artifact, Deploy), Thumbnail-Auswahl, Icon-Konverter
thumbs-public/                 Thumbnail-Auswahl für OMGO MEMORY (nur lokal, vom Arena-Server ausgeliefert)
tests/                         node --test, pro Spiel ein Ordner
```

Accounts und Spielstände liegen lokal in `data/arcade.db` (nicht im Repository).

Admins (`users.is_admin`, vergeben mit `npm run arcade:admin -- <Name>`) sehen im Automaten oben rechts den
Knopf **ADMIN** (oder Taste **F9**, auch mitten im Spiel): Credits, alle Items/Skins und spielspezifische Cheats
(Farm-Taler und -Level, Pet-Bedürfnisse, Crawler-Freischaltungen, Rekorde …), siehe
`src/components/arcade/core/admin.js`. Das Recht steuert nur die Sichtbarkeit – der Server prüft Spielstände nicht.
