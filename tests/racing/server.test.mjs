// Integrationstest: OMGO RACING über den bestehenden Arena-Server (gleicher Prozess wie OMGO WARFARE).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { createArenaServer } from '../../server/warfare-server.mjs'
import { NET } from '../../src/components/arcade/games/omgo-racing/shared/config.js'
import { NET as WARFARE_NET } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { encodeInput, decodeSnapshot, toView } from '../../src/components/arcade/games/omgo-racing/shared/protocol.js'
import { BTN } from '../../src/components/arcade/games/omgo-racing/shared/physics.js'

let server
before(async () => {
  server = await createArenaServer({ port: 0, log: () => {}, db: ':memory:', requireAccount: false })
})
after(async () => {
  await server.close()
})

function connect(name, path = NET.path, hello = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}${path}`)
  const inbox = []
  const snaps = []
  const waiters = []
  ws.on('message', (data, isBinary) => {
    if (isBinary) return void snaps.push(decodeSnapshot(toView(data)))
    const msg = JSON.parse(data.toString())
    const w = waiters.find((x) => x.pred(msg))
    if (w) {
      waiters.splice(waiters.indexOf(w), 1)
      clearTimeout(w.timer)
      w.resolve(msg)
    } else inbox.push(msg)
  })
  const c = {
    ws, snaps,
    send: (m) => ws.send(JSON.stringify(m)),
    wait(pred, ms = 4000) {
      const i = inbox.findIndex(pred)
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0])
      return new Promise((resolve, reject) => {
        const w = { pred, resolve }
        w.timer = setTimeout(() => reject(new Error('Timeout')), ms)
        waiters.push(w)
      })
    },
  }
  return new Promise((resolve) =>
    ws.on('open', () => {
      c.send({ t: 'hello', name, version: hello.version ?? NET.protocolVersion, cosmetics: { body: 'body-gold', helmet: '<script>' } })
      resolve(c)
    }),
  )
}

test('Lobby, Start mit Bots, Eingaben, Snapshots, Abbruch durch den Leader', async () => {
  const a = await connect('Anna')
  await a.wait((m) => m.t === 'welcome')
  a.send({ t: 'create', settings: { track: 'valley', laps: 2, bots: 3, difficulty: 'hard', items: 'high' } })
  const lobby = (await a.wait((m) => m.t === 'lobby')).lobby
  assert.equal(lobby.settings.track, 'valley')
  assert.equal(lobby.settings.bots, 3)

  const b = await connect('Ben')
  await b.wait((m) => m.t === 'welcome')
  b.send({ t: 'join', code: lobby.code.toLowerCase() })
  const joined = await b.wait((m) => m.t === 'lobby' && m.lobby.members.length === 2)
  assert.equal(joined.lobby.hostId, lobby.hostId)

  // Nur der Leader darf starten
  b.send({ t: 'start' })
  a.send({ t: 'start' })
  const sa = await a.wait((m) => m.t === 'start')
  const sb = await b.wait((m) => m.t === 'start')
  assert.equal(sa.racers.length, 5)
  assert.ok(sa.you && sb.you && sa.you !== sb.you)
  const me = sa.racers.find((r) => r.id === sa.you)
  assert.deepEqual(me.cosmetics, { body: 'body-gold' }, 'ungültige Cosmetics werden verworfen')

  // Gas geben
  let seq = 0
  const timer = setInterval(() => a.ws.send(encodeInput(++seq, BTN.throttle, 0)), 16)
  await new Promise((r) => setTimeout(r, 6500))
  clearInterval(timer)
  assert.ok(a.snaps.length > 50)
  const last = a.snaps[a.snaps.length - 1]
  assert.equal(last.karts.length, 5)
  assert.ok(last.ack > 0, 'Server bestätigt verarbeitete Eingaben')
  assert.equal(last.phase, 'race')
  const status = await a.wait((m) => m.t === 'status')
  assert.equal(status.karts.length, 5)

  a.send({ t: 'abort' })
  const end = await a.wait((m) => m.t === 'end', 3000)
  assert.equal(end.results.length, 5)
  assert.ok(end.reward.total >= 0)
  await b.wait((m) => m.t === 'end')
  a.ws.close()
  b.ws.close()
})

test('Ungültiger Lobby-Code und falsche Version', async () => {
  const c = await connect('Cleo')
  await c.wait((m) => m.t === 'welcome')
  c.send({ t: 'join', code: 'ZZZZZ' })
  const err = await c.wait((m) => m.t === 'error')
  assert.equal(err.code, 'notFound')
  c.ws.close()
  const d = await connect('Dora', NET.path, { version: 999 })
  const err2 = await d.wait((m) => m.t === 'error')
  assert.equal(err2.code, 'version')
  d.ws.close()
})

test('Warfare-Pfad funktioniert weiterhin auf demselben Server', async () => {
  const w = await connect('Wanda', WARFARE_NET.path, { version: WARFARE_NET.protocolVersion })
  const welcome = await w.wait((m) => m.t === 'welcome')
  assert.ok(welcome.clientId)
  w.ws.close()
})

test('Server-Browser: Rennlobbys auflisten und auf privat schalten', async () => {
  const a = await connect('Rita')
  await a.wait((m) => m.t === 'welcome')
  a.send({ t: 'create', settings: { track: 'valley', laps: 3, bots: 2, items: 'normal' } })
  const lobby = (await a.wait((m) => m.t === 'lobby')).lobby
  assert.equal(lobby.public, true)

  const b = await connect('Rudi')
  await b.wait((m) => m.t === 'welcome')
  b.send({ t: 'list' })
  const entry = (await b.wait((m) => m.t === 'lobbies')).list.find((l) => l.code === lobby.code)
  assert.ok(entry)
  assert.equal(entry.host, 'Rita')
  assert.equal(entry.track, 'valley')
  assert.equal(entry.laps, 3)
  assert.equal(entry.bots, 2)
  assert.equal(entry.maxPlayers, 8)

  a.send({ t: 'visibility', public: false })
  await a.wait((m) => m.t === 'lobby' && m.lobby.public === false)
  b.send({ t: 'list' })
  const list = (await b.wait((m) => m.t === 'lobbies')).list
  assert.ok(!list.some((l) => l.code === lobby.code))

  // Warfare-Lobbys tauchen nicht im Racing-Browser auf (getrennte Dienste)
  const w = await connect('Wanda', WARFARE_NET.path, { version: WARFARE_NET.protocolVersion })
  await w.wait((m) => m.t === 'welcome')
  w.send({ t: 'create', settings: { bots: 0 } })
  const wl = (await w.wait((m) => m.t === 'lobby')).lobby
  b.send({ t: 'list' })
  const list2 = (await b.wait((m) => m.t === 'lobbies')).list
  assert.ok(!list2.some((l) => l.code === wl.code))
  a.ws.close()
  b.ws.close()
  w.ws.close()
})
