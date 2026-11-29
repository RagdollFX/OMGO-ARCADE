// OMGO CRAWLER – Spielanalyse im Browser: Run-Protokolle (telemetry.js) lokal ablegen und an den Arena-Server
// schicken (server/crawler-telemetry.mjs). Ohne Server (GitHub Pages, Artifact) bleiben sie nur lokal.
// Bewusst im normalen localStorage und nicht im Account-Fortschritt: die Protokolle sind anonym (zufällige
// Browser-ID) und gehören nicht zu den Spielständen.
import { apiBase } from '../../core/account.js'
import { HAS_ARENA_SERVER } from '../../core/hosting.js'
import { randomId } from './telemetry.js'

const RUNS_KEY = 'omg-crawler-runs'
const CLIENT_KEY = 'omg-crawler-client'
const KEEP = 40

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(RUNS_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
function write(list) {
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(list.slice(-KEEP)))
  } catch {
    // voller Speicher: Analyse ist Beiwerk
  }
}

/** zufällige, anonyme Browser-ID (zählt Spieler, ohne sie zu kennen) */
export function clientId() {
  try {
    let id = localStorage.getItem(CLIENT_KEY)
    if (!id) localStorage.setItem(CLIENT_KEY, (id = randomId()))
    return id
  } catch {
    return 'anon'
  }
}

async function send(run) {
  if (!HAS_ARENA_SERVER) return false
  try {
    const res = await fetch(`${apiBase()}/crawler-api/runs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(run), keepalive: true })
    return res.ok || res.status === 400 // 400: passt nicht (z. B. alte Version) – nicht ewig wiederholen
  } catch {
    return false
  }
}

function markSent(id) {
  const list = read()
  const r = list.find((x) => x.run.id === id)
  if (r) r.sent = true
  write(list)
}

/** Run speichern und verschicken */
export function storeRun(run) {
  const list = read()
  list.push({ run, sent: false })
  write(list)
  send(run).then((ok) => ok && markSent(run.id))
}

/** noch nicht verschickte Runs nachsenden (beim Start des Spiels) */
export function flushRuns() {
  for (const { run, sent } of read().slice(-10)) if (!sent) send(run).then((ok) => ok && markSent(run.id))
}

/** alle lokalen Runs (für den Export / npm run crawler:report -- --file) */
export const localRuns = () => read().map((x) => x.run)

export function downloadRuns() {
  const blob = new Blob([JSON.stringify(localRuns(), null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `crawler-runs-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
