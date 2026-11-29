// OMGO CRAWLER – Spielanalyse: wertet die aufgezeichneten Runs aus und zeigt, wo Spieler gut durchkommen und wo es hakt.
//
//   npm run crawler:report                         Runs aus der Arena-Datenbank (data/arcade.db bzw. ARCADE_DB)
//   npm run crawler:report -- --days 7             nur die letzten 7 Tage
//   npm run crawler:report -- --file runs.json     Runs aus einer Datei (Export aus dem Spiel, Array oder { runs })
//   npm run crawler:report -- --out bericht.md     Bericht zusätzlich als Markdown-Datei speichern
//   npm run crawler:report -- --json               Rohdaten der Auswertung als JSON ausgeben
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { analyzeRuns, formatReport, sanitizeRun } from '../src/components/arcade/games/omgo-crawler/telemetry.js'
import { ITEMS } from '../src/components/arcade/games/omgo-crawler/items.js'
import { ENEMIES, MELEE } from '../src/components/arcade/games/omgo-crawler/config.js'
import { ATTACKS } from '../src/components/arcade/games/omgo-crawler/combat.js'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null
}

function fromDb(file, days) {
  if (!fs.existsSync(file)) {
    console.error(`Keine Datenbank gefunden: ${file}\nDer Arena-Server legt sie an (npm run arena). Oder: --file runs.json`)
    process.exit(1)
  }
  const db = new DatabaseSync(file, { readOnly: true })
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'crawler_runs'").get()
  if (!has) return []
  const since = days ? Date.now() - Number(days) * 86400000 : 0
  const rows = db.prepare('SELECT data FROM crawler_runs WHERE created_at >= ? ORDER BY created_at').all(since)
  db.close()
  return rows.map((r) => JSON.parse(r.data))
}

function fromFile(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  const list = Array.isArray(raw) ? raw : (raw.runs ?? [])
  return list.map(sanitizeRun).filter(Boolean)
}

const file = opt('file')
const dbPath = typeof opt('db') === 'string' ? opt('db') : (process.env.ARCADE_DB ?? path.resolve(import.meta.dirname, '..', 'data', 'arcade.db'))
const runs = typeof file === 'string' ? fromFile(file) : fromDb(dbPath, opt('days'))

const names = {
  items: { ...Object.fromEntries(Object.values(ITEMS).map((i) => [i.id, i.name])), ...Object.fromEntries(Object.values(MELEE).map((m) => [m.id, m.name])) },
  enemies: { ...Object.fromEntries(Object.entries(ENEMIES).map(([k, e]) => [k, e.name])), dornen: 'Dornenpforte', explosion: 'eigene Explosion', unbekannt: 'unbekannt' },
  attacks: Object.fromEntries(Object.entries(ATTACKS).flatMap(([type, list]) => Object.values(list).map((a) => [`${type}.${a.id}`, a.name]))),
  actives: new Set(Object.values(ITEMS).filter((i) => i.type === 'active').map((i) => i.id)),
}
const report = analyzeRuns(runs, names)

if (opt('json')) console.log(JSON.stringify(report, null, 2))
else {
  const md = formatReport(report, names)
  console.log(md)
  const out = opt('out')
  if (typeof out === 'string') {
    fs.writeFileSync(out, md + '\n')
    console.error(`\nBericht gespeichert: ${out}`)
  }
}
