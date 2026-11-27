// Integrationstest: Freunde, Chats (Direkt + Gruppe), Lobby-Einladungen und Anrufe (server/social.mjs).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { createArenaServer } from '../../server/warfare-server.mjs'
import { createSocialService } from '../../server/social.mjs'
import { createAccountService } from '../../server/accounts.mjs'

let server
before(async () => {
  server = await createArenaServer({ port: 0, log: () => {}, db: ':memory:' })
})
after(async () => {
  await server.close()
})

async function register(username) {
  const res = await fetch(`http://127.0.0.1:${server.port}/arcade-api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: 'geheim1234' }),
  })
  return (await res.json()).token
}

/** Verbindung mit Warteschlange: next(t, pred?) wartet auf die nächste passende Nachricht. */
function connect(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/social-ws`)
    const queue = []
    const waiting = []
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString())
      const i = waiting.findIndex((w) => w.t === m.t && w.pred(m))
      if (i > -1) waiting.splice(i, 1)[0].resolve(m)
      else queue.push(m)
    })
    const c = {
      ws,
      send: (m) => ws.send(JSON.stringify(m)),
      next(t, pred = () => true) {
        const i = queue.findIndex((m) => m.t === t && pred(m))
        if (i > -1) return Promise.resolve(queue.splice(i, 1)[0])
        return new Promise((r, j) => {
          const timer = setTimeout(() => j(new Error(`Timeout: ${t} ${pred} queue=${JSON.stringify(queue.map((m) => m.t + ":" + (m.message?.text ?? "")))}`)), 2000)
          waiting.push({ t, pred, resolve: (m) => (clearTimeout(timer), r(m)) })
        })
      },
      drain: () => (queue.length = 0),
    }
    ws.on('open', () => {
      c.send({ t: 'hello', auth: token })
      resolve(c)
    })
    ws.on('error', reject)
  })
}

async function user(name) {
  const c = await connect(await register(name))
  c.me = (await c.next('welcome')).user
  await c.next('state')
  return c
}

async function befriend(a, b) {
  a.send({ t: 'friend.request', username: b.me.username })
  await a.next('notice')
  await b.next('state', (s) => s.incoming.some((r) => r.id === a.me.id))
  b.send({ t: 'friend.accept', id: a.me.id })
  await a.next('state', (s) => s.friends.some((f) => f.id === b.me.id))
}

test('ohne gültiges Login kein Zugang', async () => {
  const c = await connect('kaputt-kaputt-kaputt-kaputt')
  assert.equal((await c.next('error')).code, 'auth')
})

test('Direktchat, Gruppe, Lobby-Einladung', async () => {
  const [a, b, c] = await Promise.all([user('anna'), user('ben'), user('cleo')])
  a.send({ t: 'friend.request', username: 'niemand' })
  assert.match((await a.next('error')).message, /niemand/)
  await befriend(a, b)
  await befriend(a, c)

  // Direktchat öffnen und schreiben
  a.send({ t: 'dm.open', friend: b.me.id, nonce: 'o1' })
  const dm = (await a.next('opened')).id
  a.send({ t: 'send', id: dm, text: '  hi ben  ', nonce: 'n1' })
  assert.equal((await a.next('msg', (m) => m.nonce === 'n1')).message.text, 'hi ben')
  const got = await b.next('msg')
  assert.equal(got.message.from, a.me.id)
  assert.equal(got.conversation.unread, 1)
  assert.equal(got.conversation.kind, 'dm')
  b.send({ t: 'read', id: dm, upTo: got.message.id })
  assert.equal((await a.next('read')).user, b.me.id)
  b.send({ t: 'history', id: dm })
  assert.equal((await b.next('history')).messages.length, 1)

  // Gruppe: nur mit Freunden
  b.send({ t: 'group.create', members: [c.me.id] })
  assert.match((await b.next('error')).message, /Freunde/)
  a.send({ t: 'group.create', members: [b.me.id, c.me.id], name: 'Squad', nonce: 'g1' })
  const group = (await a.next('opened', (m) => m.nonce === 'g1')).id
  const sc = await c.next('state', (s) => s.conversations.some((x) => x.id === group))
  assert.equal(sc.conversations.find((x) => x.id === group).members.length, 3)
  c.send({ t: 'send', id: group, text: 'yo' })
  assert.equal((await b.next('msg', (m) => m.message.text === 'yo')).conversation.name, 'Squad')

  // Einladung in die Lobby (wie Steam): nur mit Lobby, als Karte im Direktchat + Banner
  a.send({ t: 'invite', friend: b.me.id, game: 'omgo-racing' })
  assert.match((await a.next('error')).message, /Lobby/)
  a.send({ t: 'invite', friend: b.me.id, game: 'omgo-racing', lobby: 'abcde' })
  const inv = await b.next('invite')
  assert.equal(inv.lobby, 'ABCDE')
  assert.equal(inv.conversationId, dm)
  const card = await b.next('msg', (m) => m.message.kind === 'invite')
  assert.deepEqual(card.message.data, { game: 'omgo-racing', lobby: 'ABCDE' })

  // Gruppe verlassen
  c.send({ t: 'group.leave', id: group })
  const left = await a.next('msg', (m) => m.message.kind === 'system' && /verlassen/.test(m.message.text))
  assert.equal(left.conversation.members.length, 2)

  // Entfernter Freund: Direktchat bleibt, schreiben geht nicht mehr
  b.send({ t: 'friend.remove', id: a.me.id })
  await a.next('state', (s) => !s.friends.some((f) => f.id === b.me.id))
  a.send({ t: 'send', id: dm, text: 'hallo?' })
  assert.match((await a.next('error')).message, /nicht mehr/)
  for (const x of [a, b, c]) x.ws.close()
})

test('Anrufe: klingeln, annehmen, Signalisierung, Gruppenanruf aus 1:1, Ende im Chat', async () => {
  const [a, b, c] = await Promise.all([user('dora'), user('emil'), user('finn')])
  await befriend(a, b)
  await befriend(a, c)
  a.send({ t: 'dm.open', friend: b.me.id, nonce: 'x' })
  const dm = (await a.next('opened')).id

  a.send({ t: 'call.start', id: dm })
  const joined = await a.next('call.joined')
  assert.deepEqual(joined.peers, [])
  const ringing = await b.next('call', (m) => m.call.ringing?.includes(b.me.id))
  const callId = ringing.call.id
  await b.next('msg', (m) => m.message.data?.call === 'start')

  // Annehmen: Neuer schickt Angebote an alle, die schon drin sind
  b.send({ t: 'call.join', callId })
  assert.deepEqual((await b.next('call.joined')).peers, [a.me.id])
  b.send({ t: 'rtc', callId, to: a.me.id, data: { kind: 'offer', sdp: { type: 'offer', sdp: 'x' } } })
  const offer = await a.next('rtc')
  assert.equal(offer.from, b.me.id)
  // Unbeteiligte bekommen nichts weitergeleitet
  c.send({ t: 'rtc', callId, to: a.me.id, data: { kind: 'offer', sdp: {} } })

  // Während des Anrufs im selben Chat schreiben
  b.send({ t: 'send', id: dm, text: 'hörst du mich?' })
  await a.next('msg', (m) => m.message.text === 'hörst du mich?')

  // finn dazuholen → aus dem Direktchat wird eine Gruppe, der Anruf zieht mit
  a.send({ t: 'call.add', callId, users: [c.me.id] })
  const moved = await b.next('call.moved')
  assert.equal(moved.from, dm)
  const group = moved.to
  const ringC = await c.next('call', (m) => m.call.conversationId === group && m.call.ringing.includes(c.me.id))
  assert.equal(ringC.call.participants.length, 2)
  c.send({ t: 'call.join', callId })
  assert.equal((await c.next('call.joined')).peers.length, 2)
  b.send({ t: 'call.mute', callId, muted: true })
  const muted = await a.next('call', (m) => m.call.participants?.find((p) => p.id === b.me.id)?.muted)
  assert.equal(muted.call.conversationId, group)

  // Gruppe: Anruf läuft weiter, bis der Letzte auflegt
  a.send({ t: 'call.leave', callId })
  b.send({ t: 'call.leave', callId })
  await c.next('call', (m) => m.call.participants?.length === 1)
  c.send({ t: 'call.leave', callId })
  await a.next('call', (m) => m.call.ended && m.call.id === callId)
  const end = await a.next('msg', (m) => m.message.data?.call === 'end')
  assert.match(end.message.text, /Anruf beendet · \d\d:\d\d/)

  // 1:1 ablehnen
  a.send({ t: 'call.start', id: dm })
  const r2 = await b.next('call', (m) => !m.call.ended && m.call.id !== callId && m.call.conversationId === dm)
  b.send({ t: 'call.decline', callId: r2.call.id })
  await a.next('msg', (m) => m.message.data?.call === 'declined')
  for (const x of [a, b, c]) x.ws.close()
})

test('alte 1:1-Nachrichten werden in Direktchats übernommen', async () => {
  const accounts = createAccountService({ dbPath: ':memory:', log: () => {} })
  const { db } = accounts
  db.exec("INSERT INTO users (username, pass_hash, created_at) VALUES ('a1', 'x', 0), ('b1', 'x', 0)")
  db.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY, from_id INTEGER, to_id INTEGER, body TEXT, created_at INTEGER, read_at INTEGER);
           INSERT INTO messages (from_id, to_id, body, created_at) VALUES (1, 2, 'alt', 5), (2, 1, 'antwort', 6);`)
  const social = createSocialService({ accounts, log: () => {} })
  const rows = db.prepare('SELECT body FROM chat_messages ORDER BY id').all()
  assert.deepEqual(rows.map((r) => r.body), ['alt', 'antwort'])
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE kind = 'dm'").get().n, 1)
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'messages'").get(), undefined)
  social.close()
  accounts.close()
})
