// OMGO CRAWLER – Spielanalyse auf dem Arena-Server: nimmt anonyme Run-Protokolle entgegen und speichert sie in der
// Arcade-Datenbank (Tabelle crawler_runs). Auswerten: npm run crawler:report (scripts/crawler-report.mjs).
//
//   POST /crawler-api/runs   Body: ein Run (src/components/arcade/games/omgo-crawler/telemetry.js)
//
// Kein Login nötig, keine persönlichen Daten: Der Client schickt nur eine zufällige Browser-ID. Gespeichert wird
// das bereinigte Protokoll (sanitizeRun); doppelte Runs (gleiche ID) werden ignoriert. Pro Adresse begrenzt.
import { sanitizeRun } from '../src/components/arcade/games/omgo-crawler/telemetry.js'

export const CRAWLER_API = '/crawler-api/'
const MAX_BODY = 256 * 1024
const LIMIT = { max: 120, windowMs: 60 * 60 * 1000 }
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
}

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS })
  res.end(JSON.stringify(body))
}

function clientIp(req) {
  const remote = req.socket.remoteAddress ?? ''
  const local = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  const forwarded = req.headers['cf-connecting-ip'] ?? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
  return local && forwarded ? String(forwarded) : remote
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Anfrage zu groß'), { status: 413 }))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** Tabelle anlegen (auch für das Bericht-Skript) */
export function ensureCrawlerTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS crawler_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL UNIQUE,
      client TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      floor INTEGER NOT NULL,
      reason TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crawler_runs_created ON crawler_runs (created_at);
  `)
}

/**
 * @param db  DatabaseSync (node:sqlite) – dieselbe Datei wie die Accounts
 */
export function createCrawlerTelemetry({ db, log = console.log }) {
  ensureCrawlerTable(db)
  const insert = db.prepare('INSERT OR IGNORE INTO crawler_runs (run_id, client, created_at, floor, reason, data) VALUES (?, ?, ?, ?, ?, ?)')
  const hits = new Map() // ip → [Zeitstempel]

  function limited(ip) {
    const now = Date.now()
    const list = (hits.get(ip) ?? []).filter((t) => now - t < LIMIT.windowMs)
    list.push(now)
    hits.set(ip, list)
    if (hits.size > 5000) hits.clear()
    return list.length > LIMIT.max
  }

  function handleHttp(req, res, url) {
    if (!url.pathname.startsWith(CRAWLER_API)) return false
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      res.end()
      return true
    }
    if (req.method !== 'POST' || url.pathname !== `${CRAWLER_API}runs`) {
      reply(res, 404, { error: 'Unbekannter Endpunkt' })
      return true
    }
    if (limited(clientIp(req))) {
      reply(res, 429, { error: 'Zu viele Runs' })
      return true
    }
    readBody(req)
      .then((text) => {
        let raw
        try {
          raw = JSON.parse(text)
        } catch {
          return reply(res, 400, { error: 'Ungültiges JSON' })
        }
        const run = sanitizeRun(raw)
        if (!run) return reply(res, 400, { error: 'Ungültiges Protokoll' })
        insert.run(run.id, run.client || 'anon', Date.now(), run.end.floor, run.end.reason, JSON.stringify(run))
        reply(res, 200, { ok: true })
      })
      .catch((err) => {
        if (!err.status) log(`[crawler] Fehler beim Speichern: ${err.message}`)
        if (!res.headersSent) reply(res, err.status ?? 500, { error: err.status ? err.message : 'Serverfehler' })
      })
    return true
  }

  return { handleHttp }
}
