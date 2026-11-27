// Integrationstest: echter Arena-Server + zwei WebSocket-Clients.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { createArenaServer } from '../../server/warfare-server.mjs'
import { NET } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { encodeInput, decodeSnapshot, toView, encodeSnapshot, decodeInput, quantizeInput } from '../../src/components/arcade/games/omgo-warfare/shared/protocol.js'
import { createMatch } from '../../src/components/arcade/games/omgo-warfare/shared/match.js'
import { BTN } from '../../src/components/arcade/games/omgo-warfare/shared/movement.js'

let server
before(async () => {
  server = await createArenaServer({ port: 0, log: () => {}, db: ':memory:', requireAccount: false })
})
after(async () => {
  await server.close()
})

function connect(name, token) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}${NET.path}`)
  const inbox = []
  const snaps = []
  const waiters = []
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      snaps.push(decodeSnapshot(toView(data)))
      return
    }
    const msg = JSON.parse(data.toString())
    inbox.push(msg)
    for (const w of [...waiters]) {
      if (w.pred(msg)) {
        waiters.splice(waiters.indexOf(w), 1)
        w.resolve(msg)
      }
    }
  })
  const c = {
    ws,
    inbox,
    snaps,
    send: (m) => ws.send(JSON.stringify(m)),
    wait(pred, ms = 3000) {
      const found = inbox.find(pred)
      if (found) {
        inbox.splice(inbox.indexOf(found), 1)
        return Promise.resolve(found)
      }
      return new Promise((resolve, reject) => {
        const w = { pred, resolve: (m) => (inbox.splice(inbox.indexOf(m), 1), clearTimeout(timer), resolve(m)) }
        const timer = setTimeout(() => reject(new Error('Timeout beim Warten auf Nachricht')), ms)
        waiters.push(w)
      })
    },
  }
  return new Promise((resolve) =>
    ws.on('open', () => {
      c.send({ t: 'hello', name, version: NET.protocolVersion, token, skins: { ar: 'ar-midas', evil: '<script>' } })
      resolve(c)
    }),
  )
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('Protokoll: Eingabe und Snapshot überstehen die Kodierung', () => {
  const cmd = quantizeInput({ seq: 77, viewTick: 1234, fwd: 1, right: -0.5, yaw: 1.2345, pitch: -0.3, buttons: BTN.JUMP | BTN.FIRE, weapon: 4 })
  const back = decodeInput(toView(encodeInput(cmd)))
  assert.deepEqual(back, cmd, 'quantisierte Eingabe ist verlustfrei')
  const m = createMatch({ seed: 1, countdown: 0 })
  const p = m.addPlayer({ name: 'A' })
  m.addPlayer({ name: 'B', isBot: true })
  for (let i = 0; i < 30; i++) m.step()
  const snap = decodeSnapshot(toView(encodeSnapshot(m, p)))
  assert.equal(snap.tick, m.tick)
  assert.equal(snap.players.length, 2)
  assert.equal(snap.self.x, p.s.x, 'eigener Zustand exakt (Float64)')
  const other = snap.players.find((x) => x.id !== p.id)
  const real = [...m.players.values()].find((x) => x.id !== p.id)
  assert.ok(Math.abs(other.x - real.s.x) < 1e-4)
})

test('Lobby erstellen, per Code beitreten, Match mit Bots starten, bewegen, beenden', async () => {
  const host = await connect('Host')
  const welcome = await host.wait((m) => m.t === 'welcome')
  assert.ok(welcome.token && Array.isArray(welcome.lan))
  host.send({ t: 'create', settings: { bots: 2, difficulty: 'easy', duration: 60, killLimit: 10, map: 'foundry' } })
  const lobby = (await host.wait((m) => m.t === 'lobby')).lobby
  assert.match(lobby.code, /^[A-Z2-9]{5}$/)

  const guest = await connect('Gast')
  await guest.wait((m) => m.t === 'welcome')
  guest.send({ t: 'join', code: 'XXXXX' })
  assert.equal((await guest.wait((m) => m.t === 'error')).code, 'notFound')
  guest.send({ t: 'join', code: lobby.code.toLowerCase() })
  const joined = (await guest.wait((m) => m.t === 'lobby' && m.lobby.members.length === 2)).lobby
  assert.equal(joined.hostId, welcome.clientId)

  // Gast darf nicht starten oder Einstellungen ändern
  guest.send({ t: 'settings', settings: { bots: 11 } })
  guest.send({ t: 'start' })
  await sleep(150)
  assert.ok(!guest.inbox.some((m) => m.t === 'start'))

  host.send({ t: 'start' })
  const start = await guest.wait((m) => m.t === 'start')
  assert.equal(start.players.length, 4, '2 Menschen + 2 Bots')
  const me = start.players.find((p) => p.id === start.you)
  assert.equal(me.name, 'Gast')
  assert.ok(start.players.find((p) => p.name === 'Host').skins.ar === 'ar-midas')
  assert.equal(start.players.find((p) => p.name === 'Host').skins.evil, undefined, 'unbekannte Felder werden verworfen')

  // Countdown abwarten, dann 1 Sekunde vorwärts laufen
  await sleep(3300)
  const before = guest.snaps.at(-1).self
  assert.equal(guest.snaps.at(-1).phase, 'playing')
  let seq = 1
  for (let i = 0; i < 60; i++) {
    guest.ws.send(encodeInput({ seq: seq++, viewTick: 0, fwd: 1, right: 0, yaw: before.yaw, pitch: 0, buttons: 0, weapon: 0 }))
    await sleep(16)
  }
  await sleep(250)
  const last = guest.snaps.at(-1)
  assert.ok(last.ackSeq >= 55, `bestätigte Eingaben: ${last.ackSeq}`)
  const moved = Math.hypot(last.self.x - before.x, last.self.z - before.z)
  assert.ok(moved > 2 && moved < 8, `Strecke ${moved.toFixed(2)} m`)
  assert.ok(guest.snaps.length > 80, `Snapshots: ${guest.snaps.length}`)

  host.send({ t: 'endMatch' })
  const end = await guest.wait((m) => m.t === 'end')
  assert.equal(end.results.length, 4)
  assert.ok(end.reward.total >= 0)
  const back = await guest.wait((m) => m.t === 'lobby' && m.lobby.state === 'lobby')
  assert.equal(back.lobby.match, null)

  host.ws.close()
  guest.ws.close()
})

test('Verbindungsabbruch: Host-Wechsel und Wiederverbindung mit Token', async () => {
  const a = await connect('A')
  const wa = await a.wait((m) => m.t === 'welcome')
  a.send({ t: 'create', settings: { bots: 0 } })
  const lobby = (await a.wait((m) => m.t === 'lobby')).lobby
  const b = await connect('B')
  const wb = await b.wait((m) => m.t === 'welcome')
  b.send({ t: 'join', code: lobby.code })
  await b.wait((m) => m.t === 'lobby' && m.lobby.members.length === 2)

  a.ws.close()
  const migrated = await b.wait((m) => m.t === 'lobby' && m.lobby.hostId === wb.clientId)
  assert.equal(migrated.lobby.members.find((x) => x.name === 'A').connected, false)

  const a2 = await connect('A', wa.token)
  const w2 = await a2.wait((m) => m.t === 'welcome')
  assert.equal(w2.clientId, wa.clientId, 'gleiche Identität nach Wiederverbindung')
  const l2 = await a2.wait((m) => m.t === 'lobby')
  assert.equal(l2.lobby.code, lobby.code)
  assert.equal(l2.lobby.members.find((x) => x.name === 'A').connected, true)
  a2.ws.close()
  b.ws.close()
})

test('Server-Browser: öffentliche Lobbys auflisten, private ausblenden, nur der Leader schaltet um', async () => {
  const a = await connect('Host')
  await a.wait((m) => m.t === 'welcome')
  a.send({ t: 'create', settings: { bots: 3, map: 'maple' } })
  const lobby = (await a.wait((m) => m.t === 'lobby')).lobby
  assert.equal(lobby.public, true, 'neue Lobbys sind standardmäßig öffentlich')

  const b = await connect('Gast')
  await b.wait((m) => m.t === 'welcome')
  b.send({ t: 'list' })
  const entry = (await b.wait((m) => m.t === 'lobbies')).list.find((l) => l.code === lobby.code)
  assert.ok(entry, 'Lobby erscheint im Browser')
  assert.equal(entry.host, 'Host')
  assert.equal(entry.players, 1)
  assert.equal(entry.bots, 3)
  assert.equal(entry.map, 'maple')
  assert.equal(entry.state, 'lobby')
  assert.equal(entry.hostId, undefined, 'keine internen IDs im Browser')

  b.send({ t: 'join', code: lobby.code })
  await b.wait((m) => m.t === 'lobby' && m.lobby.members.length === 2)
  b.send({ t: 'visibility', public: false })
  a.send({ t: 'visibility', public: false })
  const priv = await a.wait((m) => m.t === 'lobby' && m.lobby.public === false)
  assert.equal(priv.lobby.code, lobby.code)

  const c = await connect('Dritter')
  await c.wait((m) => m.t === 'welcome')
  c.send({ t: 'list' })
  const list = (await c.wait((m) => m.t === 'lobbies')).list
  assert.ok(!list.some((l) => l.code === lobby.code), 'private Lobby ist versteckt')
  c.send({ t: 'join', code: lobby.code })
  await c.wait((m) => m.t === 'lobby' && m.lobby.code === lobby.code)
  a.ws.close()
  b.ws.close()
  c.ws.close()
})

test('Server-Browser: private Lobby direkt beim Erstellen', async () => {
  const a = await connect('Heimlich')
  await a.wait((m) => m.t === 'welcome')
  a.send({ t: 'create', public: false, settings: { bots: 0 } })
  const lobby = (await a.wait((m) => m.t === 'lobby')).lobby
  assert.equal(lobby.public, false)
  a.send({ t: 'list' })
  const list = (await a.wait((m) => m.t === 'lobbies')).list
  assert.ok(!list.some((l) => l.code === lobby.code))
  a.ws.close()
})
