// OMGO ARCADE – Freunde, Chats (Direkt + Gruppe), Lobby-Einladungen und Sprachanrufe (1:1 und Gruppe).
//
// Hängt sich an den Arena-Server (server/warfare-server.mjs) wie OMGO RACING: gleicher Prozess, gleicher Port,
// WebSocket-Pfad '/social-ws'. Nutzt die SQLite-Datenbank der Accounts (server/accounts.mjs) mit eigenen Tabellen.
//
// Modell (ähnlich Discord):
//   Konversation   Direktchat zwischen zwei Freunden (kind 'dm', entsteht beim ersten Öffnen) oder Gruppe
//                  (kind 'group', 2–10 Mitglieder). Nachrichten: text | system | invite.
//   Anruf          gehört immer zu einer Konversation – Start und Ende stehen als Systemnachricht im Chat, während
//                  des Anrufs schreibt man im selben Chat weiter. Der Server verwaltet die Teilnehmer und reicht die
//                  WebRTC-Signalisierung weiter (Audio läuft direkt zwischen den Browsern, jeder mit jedem).
//                  Wer zu einem 1:1-Anruf weitere Freunde hinzufügt, macht daraus eine Gruppe; der Anruf zieht mit um.
//   Einladung      in die eigene Multiplayer-Lobby (wie bei Steam): als Karte im Direktchat bzw. der Gruppe gespeichert
//                  und live als Banner zugestellt.
//
// Client → Server
//   hello { auth } · ping · presence { game, lobby }
//   friend.request { username } · friend.accept/decline/cancel/remove { id }
//   dm.open { friend, nonce }                         → opened { id, nonce }
//   group.create { members: [id], name?, nonce }      → opened { id, nonce }
//   group.add { id, users: [id] } · group.leave { id } · group.rename { id, name }
//   send { id, text, nonce? } · history { id, before? } · read { id, upTo }
//   invite { friend? | id?, game, lobby }             Einladung in die Lobby (an einen Freund oder in einen Chat)
//   call.start { id } · call.join { callId } · call.decline { callId } · call.leave { callId }
//   call.mute { callId, muted } · call.add { callId, users: [id] } · rtc { callId, to, data }
//
// Server → Client
//   welcome { user } · state { friends, incoming, outgoing, conversations, calls }
//   conv { conversation } · msg { message, conversation, nonce? } · history { id, messages, done }
//   read { id, user, upTo } · opened { id, nonce } · call { call } · call.joined { callId, peers }
//   call.moved { callId, from, to } · rtc { callId, from, data } · invite { … } · notice { text } · error { message }
import { WebSocketServer } from 'ws'

export const SOCIAL_PATH = '/social-ws'
const MAX_TEXT = 500
const MAX_NAME = 32
const HISTORY_PAGE = 50
const MAX_FRIENDS = 200
export const MAX_GROUP = 10
const RING_TIMEOUT = 30000
const GAME_RE = /^[a-z0-9-]{1,40}$/
const LOBBY_RE = /^[A-Za-z0-9]{4,8}$/
const RTC_KINDS = new Set(['offer', 'answer', 'ice'])

/**
 * @param accounts  Account-Dienst (userForToken, db)
 * @returns { path, handleUpgrade(req, socket, head), stats(), close() }
 */
export function createSocialService({ accounts, log = console.log, ringTimeout = RING_TIMEOUT } = {}) {
  const db = accounts.db
  db.exec(`
    CREATE TABLE IF NOT EXISTS friendships (
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      friend_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      PRIMARY KEY (user_id, friend_id)
    );
    CREATE TABLE IF NOT EXISTS friend_requests (
      from_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      PRIMARY KEY (from_id, to_id)
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id          INTEGER PRIMARY KEY,
      kind        TEXT NOT NULL,
      name        TEXT,
      dm_key      TEXT UNIQUE,
      created_by  INTEGER,
      created_at  INTEGER NOT NULL,
      last_at     INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at       INTEGER NOT NULL,
      last_read       INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (conversation_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS conversation_members_user ON conversation_members(user_id);
    CREATE TABLE IF NOT EXISTS chat_messages (
      id              INTEGER PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      from_id         INTEGER,
      kind            TEXT NOT NULL,
      body            TEXT NOT NULL,
      data            TEXT,
      created_at      INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chat_messages_conv ON chat_messages(conversation_id, id);
  `)

  const q = {
    userByName: db.prepare('SELECT id, username FROM users WHERE username = ?'),
    userById: db.prepare('SELECT id, username FROM users WHERE id = ?'),
    friends: db.prepare(
      'SELECT u.id, u.username, f.created_at AS since FROM friendships f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY u.username COLLATE NOCASE',
    ),
    friendIds: db.prepare('SELECT friend_id AS id FROM friendships WHERE user_id = ?'),
    friendCount: db.prepare('SELECT COUNT(*) AS n FROM friendships WHERE user_id = ?'),
    isFriend: db.prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'),
    addFriend: db.prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'),
    removeFriend: db.prepare('DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'),
    incoming: db.prepare('SELECT u.id, u.username, r.created_at AS at FROM friend_requests r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC'),
    outgoing: db.prepare('SELECT u.id, u.username, r.created_at AS at FROM friend_requests r JOIN users u ON u.id = r.to_id WHERE r.from_id = ? ORDER BY r.created_at DESC'),
    request: db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?'),
    addRequest: db.prepare('INSERT OR IGNORE INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)'),
    deleteRequest: db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?'),

    conv: db.prepare('SELECT id, kind, name, created_by AS createdBy, created_at AS createdAt, last_at AS lastAt FROM conversations WHERE id = ?'),
    dmByKey: db.prepare('SELECT id FROM conversations WHERE dm_key = ?'),
    insertConv: db.prepare('INSERT INTO conversations (kind, name, dm_key, created_by, created_at, last_at) VALUES (?, ?, ?, ?, ?, ?)'),
    touchConv: db.prepare('UPDATE conversations SET last_at = ? WHERE id = ?'),
    renameConv: db.prepare('UPDATE conversations SET name = ? WHERE id = ?'),
    deleteConv: db.prepare('DELETE FROM conversations WHERE id = ?'),
    convsOf: db.prepare('SELECT conversation_id AS id FROM conversation_members WHERE user_id = ?'),
    members: db.prepare(
      'SELECT u.id, u.username, m.last_read AS lastRead FROM conversation_members m JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ? ORDER BY m.joined_at, u.id',
    ),
    memberCount: db.prepare('SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ?'),
    isMember: db.prepare('SELECT last_read AS lastRead FROM conversation_members WHERE conversation_id = ? AND user_id = ?'),
    addMember: db.prepare('INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, joined_at, last_read) VALUES (?, ?, ?, ?)'),
    removeMember: db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?'),
    setRead: db.prepare('UPDATE conversation_members SET last_read = ? WHERE conversation_id = ? AND user_id = ? AND last_read < ?'),

    insertMsg: db.prepare('INSERT INTO chat_messages (conversation_id, from_id, kind, body, data, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
    lastMsg: db.prepare(
      'SELECT id, from_id AS "from", kind, body AS text, data, created_at AS at FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1',
    ),
    maxMsg: db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM chat_messages WHERE conversation_id = ?'),
    history: db.prepare(
      'SELECT id, from_id AS "from", kind, body AS text, data, created_at AS at FROM chat_messages WHERE conversation_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
    ),
    unread: db.prepare('SELECT COUNT(*) AS n FROM chat_messages WHERE conversation_id = ? AND id > ? AND (from_id IS NULL OR from_id != ?)'),
  }

  /** Erste Version speicherte 1:1-Nachrichten in "messages" – in Direktchats übernehmen. */
  function migrateOldMessages() {
    const old = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'messages'").get()
    if (!old) return
    const rows = db.prepare('SELECT from_id, to_id, body, created_at FROM messages ORDER BY id').all()
    db.exec('BEGIN')
    try {
      for (const r of rows) {
        const id = dmFor(r.from_id, r.to_id, r.created_at)
        q.insertMsg.run(id, r.from_id, 'text', r.body, null, r.created_at)
        q.touchConv.run(r.created_at, id)
      }
      // Alles Übernommene gilt als gelesen
      db.exec('UPDATE conversation_members SET last_read = (SELECT COALESCE(MAX(id), 0) FROM chat_messages c WHERE c.conversation_id = conversation_members.conversation_id)')
      db.exec('DROP TABLE messages')
      db.exec('COMMIT')
      if (rows.length) log(`[social] ${rows.length} alte Nachrichten in Direktchats übernommen`)
    } catch (err) {
      db.exec('ROLLBACK')
      log(`[social] Übernahme alter Nachrichten fehlgeschlagen: ${err.message}`)
    }
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  const sockets = new Map() // userId → Set(conn)
  const calls = new Map() // callId → room
  const callOfConv = new Map() // conversationId → callId
  const callOfUser = new Map() // userId → callId (als Teilnehmer)
  let nextCallId = 1
  let closed = false

  // ---------- Senden ----------
  const send = (conn, msg) => conn.ws.readyState === 1 && conn.ws.send(JSON.stringify(msg))
  const sendUser = (userId, msg) => {
    const set = sockets.get(userId)
    if (!set?.size) return
    const data = JSON.stringify(msg)
    for (const c of set) if (c.ws.readyState === 1) c.ws.send(data)
  }
  const online = (userId) => (sockets.get(userId)?.size ?? 0) > 0
  const memberIds = (convId) => q.members.all(convId).map((m) => m.id)

  function presenceOf(userId) {
    let best = null
    for (const c of sockets.get(userId) ?? []) if (!best || c.presenceAt > best.presenceAt) best = c
    return best?.presence ?? null
  }

  // ---------- Konversationen ----------
  const dmKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`)

  function dmFor(a, b, now = Date.now()) {
    const key = dmKey(a, b)
    const row = q.dmByKey.get(key)
    if (row) return row.id
    const id = Number(q.insertConv.run('dm', null, key, a, now, now).lastInsertRowid)
    q.addMember.run(id, a, now, 0)
    q.addMember.run(id, b, now, 0)
    return id
  }

  function parseMsg(row, convId) {
    if (!row) return null
    let data = null
    if (row.data) {
      try {
        data = JSON.parse(row.data)
      } catch {
        data = null
      }
    }
    return { id: row.id, conversationId: convId, from: row.from, kind: row.kind, text: row.text, data, at: row.at }
  }

  /** Sicht eines Mitglieds auf eine Konversation (für Liste und Kopfzeile). */
  function convView(convId, userId) {
    const c = q.conv.get(convId)
    if (!c) return null
    const members = q.members.all(convId)
    const me = members.find((m) => m.id === userId)
    if (!me) return null
    const reads = {}
    for (const m of members) reads[m.id] = m.lastRead
    return {
      id: c.id,
      kind: c.kind,
      name: c.name,
      createdBy: c.createdBy,
      members: members.map((m) => ({ id: m.id, username: m.username })),
      reads,
      unread: q.unread.get(convId, me.lastRead, userId).n,
      last: parseMsg(q.lastMsg.get(convId), convId),
      lastAt: c.lastAt,
    }
  }

  function conversationsFor(userId) {
    const list = []
    for (const { id } of q.convsOf.all(userId)) {
      const v = convView(id, userId)
      // Direktchats erst zeigen, wenn darin etwas passiert ist
      if (v && (v.kind === 'group' || v.last || callOfConv.has(id))) list.push(v)
    }
    return list.sort((a, b) => b.lastAt - a.lastAt)
  }

  function callsFor(userId) {
    const list = []
    for (const { id } of q.convsOf.all(userId)) {
      const callId = callOfConv.get(id)
      if (callId) list.push(callView(calls.get(callId)))
    }
    return list
  }

  function stateFor(userId) {
    const friends = q.friends.all(userId).map((f) => ({
      id: f.id,
      username: f.username,
      since: f.since,
      online: online(f.id),
      presence: online(f.id) ? presenceOf(f.id) : null,
      inCall: callOfUser.has(f.id),
    }))
    return {
      t: 'state',
      friends,
      incoming: q.incoming.all(userId),
      outgoing: q.outgoing.all(userId),
      conversations: conversationsFor(userId),
      calls: callsFor(userId),
    }
  }

  const pushState = (userId) => online(userId) && sendUser(userId, stateFor(userId))
  const pushToFriends = (userId) => {
    for (const f of q.friendIds.all(userId)) pushState(f.id)
  }
  const pushConv = (convId) => {
    for (const id of memberIds(convId)) if (online(id)) sendUser(id, { t: 'conv', conversation: convView(convId, id) })
  }

  /** Nachricht speichern und an alle Mitglieder schicken (mit aktueller Sicht auf die Konversation). */
  function post(convId, fromId, kind, text, data = null, nonce) {
    const at = Date.now()
    const id = Number(q.insertMsg.run(convId, fromId, kind, text, data ? JSON.stringify(data) : null, at).lastInsertRowid)
    q.touchConv.run(at, convId)
    if (fromId) q.setRead.run(id, convId, fromId, id)
    const message = { id, conversationId: convId, from: fromId, kind, text, data, at }
    for (const m of memberIds(convId)) {
      if (!online(m)) continue
      sendUser(m, { t: 'msg', message, conversation: convView(convId, m), ...(m === fromId && nonce ? { nonce } : {}) })
    }
    return message
  }

  const areFriends = (a, b) => !!q.isFriend.get(a, b)

  function makeFriends(a, b) {
    const now = Date.now()
    db.exec('BEGIN')
    try {
      q.addFriend.run(a, b, now)
      q.addFriend.run(b, a, now)
      q.deleteRequest.run(a, b)
      q.deleteRequest.run(b, a)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  /** Darf me in dieser Konversation schreiben/anrufen? Direktchat nur, solange man befreundet ist. */
  function canTalk(convId, me) {
    const c = q.conv.get(convId)
    if (!c || !q.isMember.get(convId, me)) return null
    if (c.kind === 'dm') {
      const other = memberIds(convId).find((id) => id !== me)
      if (!other || !areFriends(me, other)) return null
    }
    return c
  }

  function createGroup(me, userIds, name) {
    const now = Date.now()
    const id = Number(q.insertConv.run('group', name || null, null, me.id, now, now).lastInsertRowid)
    q.addMember.run(id, me.id, now, 0)
    for (const u of userIds) q.addMember.run(id, u, now, 0)
    post(id, me.id, 'system', `${me.username} hat die Gruppe erstellt`)
    for (const m of memberIds(id)) pushState(m)
    return id
  }

  migrateOldMessages()

  // ---------- Anrufe ----------
  function callView(room) {
    return {
      id: room.id,
      conversationId: room.conversationId,
      startedAt: room.startedAt,
      participants: [...room.participants].map(([id, p]) => ({ id, username: p.username, muted: p.muted })),
      ringing: [...room.ringing.keys()],
    }
  }

  function pushCall(room, extraUsers = []) {
    const msg = { t: 'call', call: callView(room) }
    for (const id of new Set([...memberIds(room.conversationId), ...extraUsers])) sendUser(id, msg)
  }

  /** Freunde sehen, wer gerade telefoniert */
  const pushCallStatus = (userId) => pushToFriends(userId)

  function ring(room, userId) {
    if (room.participants.has(userId) || room.ringing.has(userId)) return
    const timer = setTimeout(() => {
      room.ringing.delete(userId)
      if (!checkEnd(room, 'missed')) pushCall(room)
    }, ringTimeout)
    timer.unref?.()
    room.ringing.set(userId, timer)
  }

  const duration = (ms) => {
    const s = Math.round(ms / 1000)
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }

  /**
   * Anruf beenden, wenn niemand mehr drin ist – im Direktchat auch, wenn nur noch einer da ist und es nirgends mehr klingelt.
   * @returns true, wenn der Anruf beendet wurde
   */
  function checkEnd(room, reason) {
    const c = q.conv.get(room.conversationId)
    const alone = room.participants.size === 1 && room.ringing.size === 0 && (c?.kind === 'dm' || !room.connectedOnce)
    if (room.participants.size > 0 && !alone) return false
    endCall(room, reason)
    return true
  }

  function endCall(room, reason) {
    if (!calls.has(room.id)) return
    for (const t of room.ringing.values()) clearTimeout(t)
    room.ringing.clear()
    const users = [...room.participants.keys()]
    for (const id of users) if (callOfUser.get(id) === room.id) callOfUser.delete(id)
    room.participants.clear()
    calls.delete(room.id)
    callOfConv.delete(room.conversationId)
    if (q.conv.get(room.conversationId)) {
      const starter = q.userById.get(room.startedBy)?.username ?? 'Jemand'
      if (room.connectedOnce) post(room.conversationId, null, 'system', `Anruf beendet · ${duration(Date.now() - room.startedAt)}`, { call: 'end' })
      else if (reason === 'declined') post(room.conversationId, null, 'system', 'Anruf abgelehnt', { call: 'declined' })
      else post(room.conversationId, room.startedBy, 'system', `Verpasster Anruf von ${starter}`, { call: 'missed' })
    }
    const msg = { t: 'call', call: { id: room.id, conversationId: room.conversationId, ended: true } }
    for (const id of new Set([...memberIds(room.conversationId), ...users])) sendUser(id, msg)
    for (const id of users) pushCallStatus(id)
  }

  function joinCall(room, conn) {
    const me = conn.user
    const current = callOfUser.get(me.id)
    if (current === room.id) {
      // Anderer Tab übernimmt: alter Tab ist raus
      const p = room.participants.get(me.id)
      if (p.conn === conn) return
      send(p.conn, { t: 'call', call: { id: room.id, conversationId: room.conversationId, ended: true, elsewhere: true } })
      p.conn = conn
    } else if (current) leaveCall(calls.get(current), me.id)
    clearTimeout(room.ringing.get(me.id))
    room.ringing.delete(me.id)
    const peers = [...room.participants.keys()].filter((id) => id !== me.id)
    room.participants.set(me.id, { conn, username: me.username, muted: false })
    callOfUser.set(me.id, room.id)
    if (room.participants.size > 1) room.connectedOnce = true
    send(conn, { t: 'call.joined', callId: room.id, conversationId: room.conversationId, peers })
    pushCall(room)
    pushCallStatus(me.id)
  }

  function leaveCall(room, userId) {
    if (!room || !room.participants.has(userId)) return
    room.participants.delete(userId)
    if (callOfUser.get(userId) === room.id) callOfUser.delete(userId)
    if (!checkEnd(room, 'left')) pushCall(room)
    pushCallStatus(userId)
  }

  // ---------- Prüfen ----------
  const cleanText = (s, max = MAX_TEXT) =>
    String(s ?? '')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .trim()
      .slice(0, max)

  const cleanName = (s) => cleanText(s, MAX_NAME).replace(/\s+/g, ' ')

  function cleanPresence(p) {
    if (!p || typeof p !== 'object' || !GAME_RE.test(p.game ?? '')) return null
    return { game: p.game, lobby: LOBBY_RE.test(p.lobby ?? '') ? String(p.lobby).toUpperCase() : null }
  }

  const id = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0)
  const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map(id).filter(Boolean))].slice(0, MAX_GROUP)
  const nonceOf = (msg) => (typeof msg.nonce === 'string' ? msg.nonce.slice(0, 40) : undefined)

  // ---------- Verbindungen ----------
  wss.on('connection', (ws) => {
    const conn = { ws, user: null, presence: null, presenceAt: 0, alive: true, rate: { start: Date.now(), n: 0 } }
    ws.on('pong', () => (conn.alive = true))

    ws.on('message', (data, binary) => {
      if (binary) return
      // Bremse gegen Fluten (ICE-Kandidaten kommen in Schüben, Gruppenanrufe brauchen mehr)
      const now = Date.now()
      if (now - conn.rate.start > 10000) conn.rate = { start: now, n: 0 }
      if (++conn.rate.n > 300) return
      let msg
      try {
        msg = JSON.parse(data.toString())
      } catch {
        return
      }
      if (!msg || typeof msg.t !== 'string') return
      try {
        handle(msg)
      } catch (err) {
        log(`[social] Fehler bei ${msg.t}: ${err.message}`)
        send(conn, { t: 'error', message: 'Serverfehler' })
      }
    })

    const fail = (message) => send(conn, { t: 'error', message })

    function handle(msg) {
      if (msg.t === 'ping') return send(conn, { t: 'pong' })
      if (msg.t === 'hello') {
        if (conn.user) return
        const user = accounts.userForToken(msg.auth)
        if (!user) {
          send(conn, { t: 'error', code: 'auth', message: 'Bitte zuerst im OMGO Arcade anmelden.' })
          return ws.close()
        }
        conn.user = user
        const first = !online(user.id)
        if (!sockets.has(user.id)) sockets.set(user.id, new Set())
        sockets.get(user.id).add(conn)
        send(conn, { t: 'welcome', user })
        send(conn, stateFor(user.id))
        if (first) pushToFriends(user.id)
        return
      }
      const me = conn.user
      if (!me) return send(conn, { t: 'error', code: 'auth', message: 'Nicht angemeldet' })

      switch (msg.t) {
        // ----- Freunde -----
        case 'friend.request': {
          const name = String(msg.username ?? '').trim()
          const other = name ? q.userByName.get(name) : null
          if (!other) return fail(`Spieler „${name.slice(0, 16)}“ gibt es nicht.`)
          if (other.id === me.id) return fail('Dich selbst kannst du nicht adden 😉')
          if (areFriends(me.id, other.id)) return send(conn, { t: 'notice', text: `${other.username} ist schon dein Freund.` })
          if (q.friendCount.get(me.id).n >= MAX_FRIENDS) return fail('Deine Freundesliste ist voll.')
          if (q.request.get(other.id, me.id)) {
            makeFriends(me.id, other.id)
            send(conn, { t: 'notice', text: `Du und ${other.username} seid jetzt Freunde!` })
          } else {
            q.addRequest.run(me.id, other.id, Date.now())
            send(conn, { t: 'notice', text: `Anfrage an ${other.username} gesendet.` })
          }
          pushState(me.id)
          pushState(other.id)
          return
        }
        case 'friend.accept': {
          const other = id(msg.id)
          if (!q.request.get(other, me.id)) return pushState(me.id)
          makeFriends(me.id, other)
          pushState(me.id)
          pushState(other)
          return
        }
        case 'friend.decline':
        case 'friend.cancel': {
          const other = id(msg.id)
          if (msg.t === 'friend.decline') q.deleteRequest.run(other, me.id)
          else q.deleteRequest.run(me.id, other)
          pushState(me.id)
          pushState(other)
          return
        }
        case 'friend.remove': {
          const other = id(msg.id)
          q.removeFriend.run(me.id, other, other, me.id)
          pushState(me.id)
          pushState(other)
          return
        }

        // ----- Konversationen -----
        case 'dm.open': {
          const other = id(msg.friend)
          if (!areFriends(me.id, other)) return fail('Direktnachrichten gehen nur an Freunde.')
          const convId = dmFor(me.id, other)
          send(conn, { t: 'conv', conversation: convView(convId, me.id) })
          return send(conn, { t: 'opened', id: convId, nonce: nonceOf(msg) })
        }
        case 'group.create': {
          const users = ids(msg.members).filter((u) => u !== me.id)
          if (users.length < 1) return fail('Wähle mindestens einen Freund aus.')
          if (users.length + 1 > MAX_GROUP) return fail(`Gruppen haben höchstens ${MAX_GROUP} Mitglieder.`)
          if (users.some((u) => !areFriends(me.id, u))) return fail('Du kannst nur Freunde hinzufügen.')
          const convId = createGroup(me, users, cleanName(msg.name))
          return send(conn, { t: 'opened', id: convId, nonce: nonceOf(msg) })
        }
        case 'group.add': {
          const convId = id(msg.id)
          const c = q.conv.get(convId)
          if (!c || c.kind !== 'group' || !q.isMember.get(convId, me.id)) return
          const current = new Set(memberIds(convId))
          const users = ids(msg.users).filter((u) => !current.has(u))
          if (users.some((u) => !areFriends(me.id, u))) return fail('Du kannst nur Freunde hinzufügen.')
          if (current.size + users.length > MAX_GROUP) return fail(`Gruppen haben höchstens ${MAX_GROUP} Mitglieder.`)
          if (!users.length) return
          const lastId = q.maxMsg.get(convId).id
          for (const u of users) q.addMember.run(convId, u, Date.now(), lastId)
          const names = users.map((u) => q.userById.get(u)?.username).filter(Boolean)
          post(convId, me.id, 'system', `${me.username} hat ${names.join(', ')} hinzugefügt`)
          for (const m of memberIds(convId)) pushState(m)
          return
        }
        case 'group.leave': {
          const convId = id(msg.id)
          const c = q.conv.get(convId)
          if (!c || c.kind !== 'group' || !q.isMember.get(convId, me.id)) return
          const callId = callOfConv.get(convId)
          if (callId && callOfUser.get(me.id) === callId) leaveCall(calls.get(callId), me.id)
          q.removeMember.run(convId, me.id)
          if (q.memberCount.get(convId).n === 0) {
            const room = calls.get(callOfConv.get(convId))
            if (room) endCall(room, 'left')
            q.deleteConv.run(convId)
          } else {
            post(convId, me.id, 'system', `${me.username} hat die Gruppe verlassen`)
            for (const m of memberIds(convId)) pushState(m)
          }
          pushState(me.id)
          return
        }
        case 'group.rename': {
          const convId = id(msg.id)
          const c = q.conv.get(convId)
          if (!c || c.kind !== 'group' || !q.isMember.get(convId, me.id)) return
          const name = cleanName(msg.name)
          q.renameConv.run(name || null, convId)
          post(convId, me.id, 'system', name ? `${me.username} hat die Gruppe in „${name}“ umbenannt` : `${me.username} hat den Gruppennamen entfernt`)
          pushConv(convId)
          return
        }
        case 'send': {
          const convId = id(msg.id)
          const text = cleanText(msg.text)
          if (!text) return
          if (!canTalk(convId, me.id)) return fail('In diesen Chat kannst du nicht mehr schreiben.')
          post(convId, me.id, 'text', text, null, nonceOf(msg))
          return
        }
        case 'history': {
          const convId = id(msg.id)
          if (!q.isMember.get(convId, me.id)) return
          const before = id(msg.before) || Number.MAX_SAFE_INTEGER
          const rows = q.history.all(convId, before, HISTORY_PAGE)
          return send(conn, { t: 'history', id: convId, messages: rows.reverse().map((r) => parseMsg(r, convId)), done: rows.length < HISTORY_PAGE })
        }
        case 'read': {
          const convId = id(msg.id)
          const upTo = Math.min(id(msg.upTo), q.maxMsg.get(convId).id)
          if (!upTo || !q.setRead.run(upTo, convId, me.id, upTo).changes) return
          for (const m of memberIds(convId)) sendUser(m, { t: 'read', id: convId, user: me.id, upTo })
          return
        }

        // ----- Einladung in die Lobby -----
        case 'presence': {
          conn.presence = cleanPresence(msg)
          conn.presenceAt = Date.now()
          pushToFriends(me.id)
          return
        }
        case 'invite': {
          const p = cleanPresence(msg)
          if (!p?.lobby) return fail('Du bist gerade in keiner Lobby.')
          let convId = id(msg.id)
          if (msg.friend != null) {
            const other = id(msg.friend)
            if (!areFriends(me.id, other)) return
            convId = dmFor(me.id, other)
          }
          if (!canTalk(convId, me.id)) return
          const message = post(convId, me.id, 'invite', `Einladung in Lobby ${p.lobby}`, p)
          for (const m of memberIds(convId)) {
            if (m !== me.id) sendUser(m, { t: 'invite', from: { id: me.id, username: me.username }, game: p.game, lobby: p.lobby, conversationId: convId, messageId: message.id, at: message.at })
          }
          return
        }

        // ----- Anrufe -----
        case 'call.start': {
          const convId = id(msg.id)
          if (!canTalk(convId, me.id)) return fail('Hier kannst du nicht anrufen.')
          const existing = calls.get(callOfConv.get(convId))
          if (existing) return joinCall(existing, conn)
          const room = {
            id: nextCallId++,
            conversationId: convId,
            startedBy: me.id,
            startedAt: Date.now(),
            participants: new Map(),
            ringing: new Map(),
            connectedOnce: false,
          }
          calls.set(room.id, room)
          callOfConv.set(convId, room.id)
          for (const m of memberIds(convId)) if (m !== me.id) ring(room, m)
          post(convId, me.id, 'system', `${me.username} hat einen Anruf gestartet`, { call: 'start' })
          joinCall(room, conn)
          return
        }
        case 'call.join': {
          const room = calls.get(id(msg.callId))
          if (!room || !canTalk(room.conversationId, me.id)) return fail('Dieser Anruf ist schon vorbei.')
          return joinCall(room, conn)
        }
        case 'call.decline': {
          const room = calls.get(id(msg.callId))
          if (!room || !room.ringing.has(me.id)) return
          clearTimeout(room.ringing.get(me.id))
          room.ringing.delete(me.id)
          if (!checkEnd(room, 'declined')) pushCall(room)
          return
        }
        case 'call.leave': {
          const room = calls.get(id(msg.callId))
          if (room?.participants.get(me.id)?.conn === conn) leaveCall(room, me.id)
          return
        }
        case 'call.mute': {
          const room = calls.get(id(msg.callId))
          const p = room?.participants.get(me.id)
          if (!p) return
          p.muted = !!msg.muted
          pushCall(room)
          return
        }
        case 'call.add': {
          const room = calls.get(id(msg.callId))
          if (!room?.participants.has(me.id)) return
          const users = ids(msg.users).filter((u) => u !== me.id)
          if (!users.length) return
          if (users.some((u) => !areFriends(me.id, u))) return fail('Du kannst nur Freunde hinzufügen.')
          const c = q.conv.get(room.conversationId)
          const current = memberIds(room.conversationId)
          const newcomers = users.filter((u) => !current.includes(u))
          if (current.length + newcomers.length > MAX_GROUP) return fail(`Höchstens ${MAX_GROUP} Personen pro Gruppe.`)
          if (c.kind === 'dm' && newcomers.length) {
            // Aus dem 1:1-Anruf wird ein Gruppenanruf in einer neuen Gruppe (wie bei Discord)
            const from = room.conversationId
            const groupId = createGroup(me, [...current.filter((u) => u !== me.id), ...newcomers], '')
            callOfConv.delete(from)
            room.conversationId = groupId
            callOfConv.set(groupId, room.id)
            post(groupId, me.id, 'system', `${me.username} hat einen Gruppenanruf gestartet`, { call: 'start' })
            // Alter Direktchat: Anruf ist dort vorbei, alle springen in die Gruppe
            for (const u of current) sendUser(u, { t: 'call', call: { id: room.id, conversationId: from, ended: true, moved: true } })
            for (const [uid, p] of room.participants) send(p.conn, { t: 'call.moved', callId: room.id, from, to: groupId, by: me.id === uid })
          } else if (newcomers.length) {
            const lastId = q.maxMsg.get(room.conversationId).id
            for (const u of newcomers) q.addMember.run(room.conversationId, u, Date.now(), lastId)
            const names = newcomers.map((u) => q.userById.get(u)?.username).filter(Boolean)
            post(room.conversationId, me.id, 'system', `${me.username} hat ${names.join(', ')} hinzugefügt`)
            for (const m of memberIds(room.conversationId)) pushState(m)
          }
          for (const u of users) ring(room, u)
          pushCall(room)
          return
        }
        case 'rtc': {
          const room = calls.get(id(msg.callId))
          const data = msg.data
          if (!room || !data || !RTC_KINDS.has(data.kind)) return
          const mine = room.participants.get(me.id)
          const target = room.participants.get(id(msg.to))
          if (!mine || mine.conn !== conn || !target) return
          if (JSON.stringify(data).length > 16 * 1024) return
          send(target.conn, { t: 'rtc', callId: room.id, from: me.id, data })
          return
        }
      }
    }

    ws.on('close', () => {
      const me = conn.user
      if (!me || closed) return
      // Aus dem Anruf, wenn diese Verbindung drin war
      const room = calls.get(callOfUser.get(me.id))
      if (room?.participants.get(me.id)?.conn === conn) leaveCall(room, me.id)
      const set = sockets.get(me.id)
      set?.delete(conn)
      if (set && !set.size) {
        sockets.delete(me.id)
        pushToFriends(me.id)
      } else if (conn.presence) pushToFriends(me.id)
    })
  })

  const heartbeat = setInterval(() => {
    for (const set of sockets.values()) {
      for (const c of set) {
        if (!c.alive) {
          c.ws.terminate()
          continue
        }
        c.alive = false
        c.ws.ping()
      }
    }
  }, 15000)
  heartbeat.unref?.()

  return {
    path: SOCIAL_PATH,
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    },
    stats: () => ({ online: sockets.size, calls: calls.size }),
    close() {
      closed = true
      clearInterval(heartbeat)
      for (const room of calls.values()) for (const t of room.ringing.values()) clearTimeout(t)
      for (const set of sockets.values()) for (const c of set) c.ws.terminate()
      wss.close()
    },
  }
}
