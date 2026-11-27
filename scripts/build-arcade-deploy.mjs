// Baut das Deploy-Paket für einen eigenständigen OMGO-Arcade-Server (z. B. Oracle Cloud Free):
//
//   npm run deploy:build              -> deploy/omgo-arcade/
//   npm run deploy:build -- --with-db -> zusätzlich eine Kopie von data/arcade.db (Accounts übernehmen)
//
// Inhalt von deploy/omgo-arcade/:
//   public/       die gebaute Arcade-Seite (vite build -> dist/)
//   server.mjs    Arena-Server als eine Datei (Spiellogik eingebaut), braucht nur das Paket "ws"
//   package.json  Abhängigkeiten des Servers
//   setup.sh      Installation/Update auf der VM (Node, Caddy/HTTPS, systemd), siehe Kopf der Datei
//
// Vor dem Schreiben wird geprüft, dass keine internen Adressen oder Creative-Daten im Paket landen
// (Sicherheitsnetz aus der Zeit, als die Arcade noch Teil des Creative Managers war).
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'deploy', 'omgo-arcade')
const withDb = process.argv.includes('--with-db')

// Darf nicht im öffentlichen Paket stehen (interne Creative-Manager-API). OMGO MEMORY nutzt nur die freigegebene
// Thumbnail-Auswahl aus thumbs-public/ (öffentlicher Build, siehe vite.config.js).
const FORBIDDEN = [/united-it\.net/i, /creativeManagerAPI/i]

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p) : [p]
  })
}

function assertClean(dir) {
  const hits = []
  for (const file of walk(dir)) {
    if (!/\.(m?js|html|css|json)$/.test(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const re of FORBIDDEN) if (re.test(text)) hits.push(`${path.relative(root, file)}: ${re}`)
  }
  if (hits.length) {
    console.error('\nAbbruch: interne Daten im Paket gefunden:\n  ' + hits.join('\n  '))
    process.exit(1)
  }
}

// ---------- 1. Arcade-Seite ----------
console.log('\n[1/3] Baue Arcade-Seite (vite build) ...')
process.env.VITE_PUBLIC_BUILD = '1' // nur freigegebene Songs und Thumbnails (vite.config.js)
await build({ root, logLevel: 'warn' })
const page = path.join(root, 'dist')

// ---------- 2. Server als eine Datei ----------
console.log('[2/3] Bündle Arena-Server ...')
const serverTmp = path.join(root, 'dist-arcade-server')
await build({
  root,
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true, external: ['ws'] },
  build: {
    ssr: path.join(root, 'server', 'warfare-server.mjs'),
    outDir: serverTmp,
    emptyOutDir: true,
    minify: false,
    rollupOptions: { output: { entryFileNames: 'server.mjs', codeSplitting: false } },
  },
})

// ---------- 3. Paket zusammenstellen ----------
console.log('[3/3] Stelle deploy/omgo-arcade zusammen ...')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.cpSync(page, path.join(out, 'public'), { recursive: true })
fs.copyFileSync(path.join(serverTmp, 'server.mjs'), path.join(out, 'server.mjs'))
fs.rmSync(serverTmp, { recursive: true, force: true })

const wsVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'ws', 'package.json'), 'utf8')).version
fs.writeFileSync(
  path.join(out, 'package.json'),
  JSON.stringify(
    { name: 'omgo-arcade-server', private: true, type: 'module', engines: { node: '>=22.5' }, dependencies: { ws: `^${wsVersion}` } },
    null,
    2,
  ) + '\n',
)

// Shell-Skript immer mit LF (git auf Windows checkt evtl. mit CRLF aus, das bricht bash)
const setup = fs.readFileSync(path.join(root, 'scripts', 'arcade-deploy', 'setup.sh'), 'utf8').replace(/\r\n/g, '\n')
fs.writeFileSync(path.join(out, 'setup.sh'), setup, { mode: 0o755 })

if (withDb) {
  const src = path.join(root, 'data', 'arcade.db')
  if (!fs.existsSync(src)) {
    console.warn('  --with-db: data/arcade.db nicht gefunden, übersprungen.')
  } else {
    // Konsistente Kopie inkl. WAL-Inhalt, funktioniert auch bei laufendem Server
    const db = new DatabaseSync(src, { readOnly: true })
    db.exec(`VACUUM INTO '${path.join(out, 'arcade.db').replace(/'/g, "''")}'`)
    db.close()
    console.log('  Account-Datenbank beigelegt (wird auf der VM nur übernommen, wenn dort noch keine existiert).')
  }
}

assertClean(out)

const size = walk(out).reduce((s, f) => s + fs.statSync(f).size, 0)
console.log(`\nFertig: ${path.relative(root, out)} (${(size / 1024 / 1024).toFixed(1)} MB)`)
console.log('Hochladen und installieren (Beispiel):')
console.log('  scp -i <schluessel> -r deploy/omgo-arcade ubuntu@<ip>:~')
console.log('  ssh -i <schluessel> ubuntu@<ip> "bash ~/omgo-arcade/setup.sh"\n')
