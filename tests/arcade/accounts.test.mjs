// Integrationstest: Arcade-Accounts (Registrieren, Login, Spielstände) und Login-Pflicht im Multiplayer.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { createArenaServer } from '../../server/warfare-server.mjs'
import { hashPassword, verifyPassword } from '../../server/accounts.mjs'
import { NET } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { NET as RACING_NET } from '../../src/components/arcade/games/omgo-racing/shared/config.js'

let server
let base
before(async () => {
  server = await createArenaServer({ port: 0, log: () => {}, db: ':memory:' })
  base = `http://127.0.0.1:${server.port}/arcade-api`
})
after(async () => {
  await server.close()
})

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json() }
}

function hello(path, msg) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}${path}`)
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', ...msg })))
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString())
      if (m.t === 'welcome' || m.t === 'error') {
        resolve({ ws, msg: m })
      }
    })
    ws.on('error', reject)
  })
}

test('Passwort-Hash: richtig/falsch, jedes Mal anderes Salt', async () => {
  const a = await hashPassword('geheim123')
  const b = await hashPassword('geheim123')
  assert.notEqual(a, b)
  assert.ok(!a.includes('geheim123'))
  assert.equal(await verifyPassword('geheim123', a), true)
  assert.equal(await verifyPassword('falsch!!', a), false)
})

test('Registrieren, doppelter Name, ungültige Eingaben', async () => {
  const r = await api('register', { method: 'POST', body: { username: 'Simon', password: 'supergeheim' } })
  assert.equal(r.status, 200)
  assert.equal(r.data.user.username, 'Simon')
  assert.ok(r.data.token.length > 30)

  const dup = await api('register', { method: 'POST', body: { username: 'simon', password: 'anderes123' } })
  assert.equal(dup.status, 409, 'Name ist unabhängig von Groß/Kleinschreibung vergeben')

  assert.equal((await api('register', { method: 'POST', body: { username: 'ab', password: 'supergeheim' } })).status, 400)
  assert.equal((await api('register', { method: 'POST', body: { username: '<script>', password: 'supergeheim' } })).status, 400)
  assert.equal((await api('register', { method: 'POST', body: { username: 'Kurz', password: '123' } })).status, 400)
})

test('Login, falsches Passwort, Logout macht das Token ungültig', async () => {
  await api('register', { method: 'POST', body: { username: 'Lena', password: 'passwort1' } })
  const bad = await api('login', { method: 'POST', body: { username: 'Lena', password: 'falsch123' } })
  assert.equal(bad.status, 401)
  const unknown = await api('login', { method: 'POST', body: { username: 'Niemand', password: 'passwort1' } })
  assert.equal(unknown.status, 401)

  const ok = await api('login', { method: 'POST', body: { username: 'lena', password: 'passwort1' } })
  assert.equal(ok.status, 200)
  assert.equal(ok.data.user.username, 'Lena', 'Schreibweise aus der Registrierung')
  const token = ok.data.token
  assert.equal((await api('me', { token })).data.user.username, 'Lena')

  await api('logout', { method: 'POST', body: {}, token })
  assert.equal((await api('me', { token })).status, 401)
  assert.equal((await api('me')).status, 401)
})

test('Spielstände: speichern, laden, löschen, je Benutzer getrennt, Grenzen', async () => {
  const a = (await api('register', { method: 'POST', body: { username: 'Anna', password: 'passwort1' } })).data.token
  const b = (await api('register', { method: 'POST', body: { username: 'Ben', password: 'passwort1' } })).data.token

  const store = JSON.stringify({ version: 1, credits: 500 })
  let r = await api('saves', { method: 'PUT', token: a, body: { changes: { 'omg-arcade-store': store, 'omg-run-best': '42' } } })
  assert.equal(r.status, 200)
  r = await api('saves', { method: 'PUT', token: a, body: { changes: { 'omg-underworld-omgo-underworld:main': '{"x":1}' } } })
  assert.equal(r.status, 200, 'Schlüssel mit Slot (Underworld)')

  const loaded = (await api('saves', { token: a })).data
  assert.equal(loaded.user.username, 'Anna')
  assert.equal(loaded.saves['omg-arcade-store'], store)
  assert.equal(loaded.saves['omg-run-best'], '42')
  assert.deepEqual((await api('saves', { token: b })).data.saves, {}, 'Ben sieht nichts von Anna')

  await api('saves', { method: 'PUT', token: a, body: { changes: { 'omg-run-best': null } } })
  assert.equal((await api('saves', { token: a })).data.saves['omg-run-best'], undefined)

  assert.equal((await api('saves', { method: 'PUT', token: a, body: { changes: { 'fremder-key': '1' } } })).status, 400)
  assert.equal((await api('saves', { method: 'PUT', token: a, body: { changes: { 'omg-x': 5 } } })).status, 400)
  assert.equal((await api('saves', { method: 'PUT', body: { changes: { 'omg-x': '5' } } })).status, 401)
})

test('Multiplayer nur mit Login, Name = Benutzername (Warfare und Racing)', async () => {
  const token = (await api('register', { method: 'POST', body: { username: 'Mia', password: 'passwort1' } })).data.token

  const anon = await hello(NET.path, { name: 'Hacker', version: NET.protocolVersion })
  assert.equal(anon.msg.t, 'error')
  assert.equal(anon.msg.code, 'auth')
  anon.ws.close()

  const w = await hello(NET.path, { name: 'Falscher Name', version: NET.protocolVersion, auth: token })
  assert.equal(w.msg.t, 'welcome')
  w.ws.send(JSON.stringify({ t: 'create', settings: { bots: 0 } }))
  const lobby = await new Promise((resolve) =>
    w.ws.on('message', (d) => {
      const m = JSON.parse(d.toString())
      if (m.t === 'lobby') resolve(m.lobby)
    }),
  )
  assert.equal(lobby.members[0].name, 'Mia')
  w.ws.close()

  const rAnon = await hello(RACING_NET.path, { name: 'X', version: RACING_NET.protocolVersion })
  assert.equal(rAnon.msg.code, 'auth')
  rAnon.ws.close()
  const r = await hello(RACING_NET.path, { name: 'X', version: RACING_NET.protocolVersion, auth: token })
  assert.equal(r.msg.t, 'welcome')
  r.ws.close()
})

test('Gäste im Multiplayer: „Gast“, mehrere Gäste einer Lobby werden durchnummeriert (Warfare und Racing)', async () => {
  // Nächste Lobby-Nachricht, die die Bedingung erfüllt
  const lobbyWhere = (ws, ok) =>
    new Promise((resolve) => {
      const on = (d) => {
        const m = JSON.parse(d.toString())
        if (m.t === 'lobby' && ok(m.lobby)) {
          ws.off('message', on)
          resolve(m.lobby)
        }
      }
      ws.on('message', on)
    })
  const names = (l) => l.members.map((m) => m.name).sort()

  for (const net of [NET, RACING_NET]) {
    const a = await hello(net.path, { name: 'Hacker', version: net.protocolVersion, guest: true })
    assert.equal(a.msg.t, 'welcome')
    const first = lobbyWhere(a.ws, () => true)
    a.ws.send(JSON.stringify({ t: 'create', settings: { bots: 0 } }))
    const lobby = await first
    assert.deepEqual(names(lobby), ['Gast'])

    const b = await hello(net.path, { name: 'Hacker', version: net.protocolVersion, guest: true })
    const both = lobbyWhere(a.ws, (l) => l.members.length === 2)
    b.ws.send(JSON.stringify({ t: 'join', code: lobby.code }))
    assert.deepEqual(names(await both), ['Gast 1', 'Gast 2'])

    const alone = lobbyWhere(a.ws, (l) => l.members.length === 1)
    b.ws.send(JSON.stringify({ t: 'leave' }))
    assert.deepEqual(names(await alone), ['Gast'])
    a.ws.close()
    b.ws.close()
  }
})

test('Zu viele Fehlversuche werden gebremst', async () => {
  await api('register', { method: 'POST', body: { username: 'Opfer', password: 'passwort1' } })
  let last
  for (let i = 0; i < 9; i++) last = await api('login', { method: 'POST', body: { username: 'Opfer', password: `falsch${i}xx` } })
  assert.equal(last.status, 429)
})
