// Tests für die Spielanalyse von OMGO CRAWLER (Protokoll, Bereinigung, Auswertung, Server-Endpunkt)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { analyzeRuns, createRunLog, enemySource, formatReport, sanitizeRun } from '../../src/components/arcade/games/omgo-crawler/telemetry.js'
import { createCrawlerTelemetry } from '../../server/crawler-telemetry.mjs'

let seq = 0
/** synthetischer Run: stirbt auf Ebene `die` durch `cause`, nimmt Items unterwegs */
function fakeRun({ die = 3, cause = 'ghoul', weapon = 'axe', items = [], left = [], client = 'c1', quit = false, rooms = ['treasure'], enter = true } = {}) {
  const log = createRunLog({ id: `run-${++seq}-abcdef`, client, seed: seq, weapon, unlocked: 23 })
  for (let n = 1; n <= die; n++) {
    log.floorStart(n, { hp: 100, maxHp: 100, rooms })
    log.tick(60 + n * 5)
    log.damage('ghoul', 20)
    log.damage(enemySource({ type: 'brute', elite: true }), n === die ? 40 : 5)
    log.kill('ghoul', 'axe')
    if (enter) for (const r of rooms) log.event('room', { role: r, state: 'entered' })
    if (n === 1) for (const id of items) log.event('item', { id, src: 'schatz' })
    if (n === 1) for (const id of left) log.event('left', { id, src: 'schatz' })
    log.event('teeth', { n: 3 })
    log.event('key', {})
    if (n < die) log.floorEnd({ hp: 60, maxHp: 100, exit: true })
  }
  return log.finish({ reason: quit ? 'quit' : 'death', floor: die, score: die * 1000, time: die * 70, cause: quit ? null : cause, items, kills: die })
}

test('Protokoll: Ebenen, Schaden je Quelle, Ereignisse, Ende', () => {
  const r = fakeRun({ die: 2, cause: 'brute:elite', items: ['wetzstein'] })
  assert.equal(r.floors.length, 2)
  assert.equal(r.floors[0].exit, true)
  assert.equal(r.floors[1].exit, false)
  assert.equal(r.floors[0].dmg.ghoul, 20)
  assert.equal(r.floors[0].dmg['brute:elite'], 5)
  assert.equal(r.floors[0].hits.ghoul, 1)
  assert.deepEqual(r.floors[0].items, [{ id: 'wetzstein', src: 'schatz' }])
  assert.equal(r.floors[0].rooms.treasure.e, 1)
  assert.equal(r.end.cause, 'brute:elite')
  assert.equal(enemySource({ type: 'spitter' }, 'spit'), 'spitter:spit')
})

test('Bereinigung: gültige Runs bleiben, Unsinn fliegt raus', () => {
  const r = fakeRun()
  const clean = sanitizeRun(JSON.parse(JSON.stringify(r)))
  assert.deepEqual(clean.floors[0].dmg, r.floors[0].dmg)
  assert.equal(clean.end.floor, 3)
  assert.equal(sanitizeRun(null), null)
  assert.equal(sanitizeRun({ v: 99, floors: [], end: {} }), null)
  assert.equal(sanitizeRun({ ...r, id: '<script>' }), null)
  const evil = sanitizeRun({ ...r, floors: [{ ...r.floors[0], dmg: { '<b>x</b>': 5, ok: 1e99 } }] })
  assert.deepEqual(evil.floors[0].dmg, { ok: 1e7 })
})

test('Auswertung: Engstellen, Todesursachen, Items, Räume', () => {
  const runs = []
  // 20 Runs sterben auf Ebene 3 durch Elite-Brutalos, 10 kommen bis Ebene 8
  for (let i = 0; i < 20; i++) runs.push(fakeRun({ die: 3, cause: 'brute:elite', client: `p${i % 7}`, left: ['bleigewicht'], rooms: ['treasure', 'secret'], enter: false }))
  for (let i = 0; i < 10; i++) runs.push(fakeRun({ die: 8, cause: 'ghoul', items: ['wetzstein'], left: [], rooms: ['treasure'] }))
  runs.push(fakeRun({ die: 2, quit: true }))
  const r = analyzeRuns(runs, { enemies: { brute: 'BRUTALO', ghoul: 'GHUL' }, items: { bleigewicht: 'Bleigewicht im Griff', wetzstein: 'Wetzstein' } })
  assert.equal(r.runs, 31)
  assert.equal(r.quits, 1)
  assert.equal(r.players, 8)
  const f3 = r.byFloor.find((f) => f.n === 3)
  assert.equal(f3.reached, 30)
  assert.equal(f3.died, 20)
  assert.equal(r.causes['brute:elite'], 20)
  assert.equal(r.items.bleigewicht.pickRate, 0)
  assert.ok(r.items.wetzstein.delta > 3)
  assert.equal(r.rooms.secret.enteredRate, 0)
  const texts = r.hints.map((h) => h.text).join('\n')
  assert.match(texts, /Ebene 3 ist eine Engstelle/)
  assert.match(texts, /Elite-BRUTALO verursacht/)
  assert.match(texts, /Bleigewicht im Griff wird oft liegen gelassen/)
  assert.match(texts, /Geheimkammer: nur in 0 %/)
  assert.match(texts, /Wetzstein kommen im Schnitt/)
  const md = formatReport(r, { items: {}, enemies: {} })
  assert.match(md, /# OMGO CRAWLER – Spielanalyse/)
  assert.match(md, /\| 3 \| 30 \| 20 \|/)
  assert.equal(formatReport(analyzeRuns([])).includes('Noch keine Runs'), true)
})

test('Server: nimmt Runs an, speichert bereinigt, ignoriert Doppelte und Unsinn', async () => {
  const db = new DatabaseSync(':memory:')
  const tel = createCrawlerTelemetry({ db, log: () => {} })
  const server = http.createServer((req, res) => {
    if (!tel.handleHttp(req, res, new URL(req.url, 'http://x'))) res.end('x')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const post = (body) => fetch(`${base}/crawler-api/runs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  try {
    const run = fakeRun({ die: 4 })
    assert.equal((await post(run)).status, 200)
    assert.equal((await post(run)).status, 200) // doppelt → ignoriert
    assert.equal((await post('kein json')).status, 400)
    assert.equal((await post({ v: 1 })).status, 400)
    assert.equal((await fetch(`${base}/crawler-api/report`)).status, 404)
    const rows = db.prepare('SELECT floor, reason, data FROM crawler_runs').all()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].floor, 4)
    assert.equal(JSON.parse(rows[0].data).floors.length, 4)
  } finally {
    server.close()
    db.close()
  }
})
