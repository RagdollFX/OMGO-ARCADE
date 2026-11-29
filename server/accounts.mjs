// OMGO ARCADE – Accounts und Spielstände (SQLite über das in Node eingebaute node:sqlite).
//
// Hängt sich an den Arena-Server (server/warfare-server.mjs), gleicher Prozess und Port:
//   POST /arcade-api/register   { username, password }  → { token, user }
//   POST /arcade-api/login      { username, password }  → { token, user }
//   POST /arcade-api/logout     (Authorization: Bearer)  → { ok }
//   GET  /arcade-api/me                                  → { user }   (user.admin = true bei Admins)
//   GET  /arcade-api/saves                               → { user, saves: { key: string } }
//   PUT  /arcade-api/saves      { changes: { key: string | null } } → { ok }
//
// Gespeichert wird der Fortschritt der Arcade-Spiele: je Benutzer und Schlüssel ein Text (wie im
// localStorage). Einstellungen (Grafik, Tasten …) bleiben im Browser.
//
// Passwörter: scrypt mit zufälligem Salt (asynchron, damit laufende Matches nicht ruckeln).
// Sessions: zufälliges Token, in der Datenbank nur als SHA-256-Hash. 30 Tage gültig, verlängert sich bei Nutzung.
//
// Admins (users.is_admin = 1) sehen in der Arcade das Admin-Panel (core/admin.js) mit Cheats für alle Spiele.
// Vergeben wird das Recht nur über die Kommandozeile: npm run arcade:admin -- <Benutzername> [--revoke]
//
// Die Datenbank ist eine einzelne Datei (Standard: data/arcade.db). Backup = Datei kopieren (am besten bei
// gestopptem Server), Umzug auf einen anderen Server = Datei mitnehmen.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'

const scrypt = promisify(crypto.scrypt)

export const API_PREFIX = '/arcade-api/'
export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,16}$/
export const PASSWORD_MIN = 8
const PASSWORD_MAX = 128
const SESSION_DAYS = 30
const DAY = 24 * 60 * 60 * 1000
const KEY_RE = /^omg-[a-z0-9-]{1,60}(:[a-z0-9-]{1,20})?$/
const MAX_VALUE = 4 * 1024 * 1024 // je Schlüssel (Underworld-Spielstände können groß werden)
const MAX_KEYS = 60 // je Benutzer
const MAX_BODY = 10 * 1024 * 1024
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

// ---------- Passwörter ----------
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(password, stored) {
  const [kind, N, r, p, salt, hash] = String(stored).split('$')
  if (kind !== 'scrypt') return false
  const expected = Buffer.from(hash, 'base64')
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p })
  return crypto.timingSafeEqual(actual, expected)
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')

/** Öffentliches Benutzerobjekt (admin nur, wenn gesetzt). */
const publicUser = (id, username, isAdmin) => (isAdmin ? { id, username, admin: true } : { id, username })

/** Spalte users.is_admin nachrüsten (ältere Datenbanken). Auch von scripts/arcade-admin.mjs genutzt. */
export function ensureAdminColumn(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all()
  if (!cols.some((c) => c.name === 'is_admin')) db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0')
}

// ---------- Schutz gegen Durchprobieren ----------
function createLimiter({ max, windowMs }) {
  const hits = new Map()
  return {
    blocked(key) {
      const h = hits.get(key)
      if (!h || Date.now() - h.start > windowMs) return false
      return h.count >= max
    },
    hit(key) {
      const h = hits.get(key)
      if (!h || Date.now() - h.start > windowMs) hits.set(key, { start: Date.now(), count: 1 })
      else h.count++
      if (hits.size > 5000) hits.clear()
    },
    reset: (key) => hits.delete(key),
  }
}

/** Echte Client-Adresse – hinter dem Cloudflare-Tunnel kommt alles von 127.0.0.1. */
function clientIp(req) {
  const remote = req.socket.remoteAddress ?? ''
  const local = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  const forwarded = req.headers['cf-connecting-ip'] ?? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
  return local && forwarded ? String(forwarded) : remote
}

// ---------- HTTP-Hilfen ----------
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
}

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS })
  res.end(JSON.stringify(body))
}

function readJson(req) {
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
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(Object.assign(new Error('Ungültiges JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

const bearer = (req) => /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? null

// ---------- Dienst ----------
export function defaultDbPath() {
  return process.env.ARCADE_DB ?? path.resolve(import.meta.dirname, '..', 'data', 'arcade.db')
}

/**
 * @param dbPath  Pfad der SQLite-Datei oder ':memory:' (Tests)
 * @returns { handleHttp(req, res, url) → boolean, userForToken(token), close() }
 */
export function createAccountService({ dbPath = defaultDbPath(), log = console.log } = {}) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id          INTEGER PRIMARY KEY,
      username    TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash   TEXT NOT NULL,
      created_at  INTEGER NOT NULL,
      last_login  INTEGER,
      is_admin    INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash  TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      expires_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS saves (
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key         TEXT NOT NULL,
      data        TEXT NOT NULL,
      updated_at  INTEGER NOT NULL,
      PRIMARY KEY (user_id, key)
    );
  `)
  ensureAdminColumn(db)
  if (dbPath !== ':memory:') log(`[accounts] Datenbank: ${dbPath}`)

  const q = {
    userByName: db.prepare('SELECT id, username, pass_hash, is_admin FROM users WHERE username = ?'),
    insertUser: db.prepare('INSERT INTO users (username, pass_hash, created_at, last_login) VALUES (?, ?, ?, ?)'),
    touchLogin: db.prepare('UPDATE users SET last_login = ? WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare(
      'SELECT s.user_id AS id, u.username, u.is_admin, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    ),
    extendSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    saves: db.prepare('SELECT key, data FROM saves WHERE user_id = ?'),
    saveCount: db.prepare('SELECT COUNT(*) AS n FROM saves WHERE user_id = ?'),
    saveExists: db.prepare('SELECT 1 FROM saves WHERE user_id = ? AND key = ?'),
    upsertSave: db.prepare(
      'INSERT INTO saves (user_id, key, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
    ),
    deleteSave: db.prepare('DELETE FROM saves WHERE user_id = ? AND key = ?'),
  }

  q.purgeSessions.run(Date.now())
  const purgeTimer = setInterval(() => q.purgeSessions.run(Date.now()), 6 * 60 * 60 * 1000)
  purgeTimer.unref?.()

  const loginLimiter = createLimiter({ max: 8, windowMs: 10 * 60 * 1000 })
  const registerLimiter = createLimiter({ max: 10, windowMs: 60 * 60 * 1000 })

  function createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url')
    const now = Date.now()
    q.insertSession.run(sha256(token), userId, now, now + SESSION_DAYS * DAY)
    return token
  }

  /** Benutzer zu einem Session-Token (oder null). Verlängert die Session bei Nutzung. */
  function userForToken(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
    const h = sha256(token)
    const row = q.session.get(h)
    if (!row) return null
    const now = Date.now()
    if (row.expires_at < now) {
      q.deleteSession.run(h)
      return null
    }
    // Höchstens einmal am Tag in die Datenbank schreiben
    if (row.expires_at - now < (SESSION_DAYS - 1) * DAY) q.extendSession.run(now + SESSION_DAYS * DAY, h)
    return publicUser(row.id, row.username, row.is_admin)
  }

  function checkCredentials(body) {
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    return { username, password }
  }

  const routes = {
    async 'POST register'(req, res) {
      const ip = clientIp(req)
      if (registerLimiter.blocked(ip)) return reply(res, 429, { error: 'Zu viele neue Accounts von dieser Adresse. Bitte später erneut versuchen.' })
      const { username, password } = checkCredentials(await readJson(req))
      if (!USERNAME_RE.test(username)) {
        return reply(res, 400, { error: 'Benutzername: 3–16 Zeichen, nur Buchstaben, Ziffern, Punkt, Unter- und Bindestrich.' })
      }
      if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
        return reply(res, 400, { error: `Das Passwort muss mindestens ${PASSWORD_MIN} Zeichen lang sein.` })
      }
      if (q.userByName.get(username)) return reply(res, 409, { error: 'Dieser Benutzername ist schon vergeben.' })
      const hash = await hashPassword(password)
      let id
      try {
        const now = Date.now()
        id = Number(q.insertUser.run(username, hash, now, now).lastInsertRowid)
      } catch {
        // Gleichzeitige Registrierung mit demselben Namen
        return reply(res, 409, { error: 'Dieser Benutzername ist schon vergeben.' })
      }
      registerLimiter.hit(ip)
      log(`[accounts] Neuer Account: ${username}`)
      return reply(res, 200, { token: createSession(id), user: { id, username } })
    },

    async 'POST login'(req, res) {
      const { username, password } = checkCredentials(await readJson(req))
      const key = `${clientIp(req)}|${username.toLowerCase()}`
      if (loginLimiter.blocked(key)) return reply(res, 429, { error: 'Zu viele Fehlversuche. Bitte in ein paar Minuten erneut versuchen.' })
      const row = username && password ? q.userByName.get(username) : null
      // Auch bei unbekanntem Namen hashen, damit die Antwortzeit nichts verrät
      const ok = row ? await verifyPassword(password, row.pass_hash) : (await hashPassword(password || 'x'), false)
      if (!ok) {
        loginLimiter.hit(key)
        return reply(res, 401, { error: 'Benutzername oder Passwort ist falsch.' })
      }
      loginLimiter.reset(key)
      q.touchLogin.run(Date.now(), row.id)
      return reply(res, 200, { token: createSession(row.id), user: publicUser(row.id, row.username, row.is_admin) })
    },

    async 'POST logout'(req, res) {
      const token = bearer(req)
      if (token) q.deleteSession.run(sha256(token))
      return reply(res, 200, { ok: true })
    },

    async 'GET me'(req, res, user) {
      return reply(res, 200, { user })
    },

    async 'GET saves'(req, res, user) {
      const saves = {}
      for (const r of q.saves.all(user.id)) saves[r.key] = r.data
      return reply(res, 200, { user, saves })
    },

    async 'PUT saves'(req, res, user) {
      const body = await readJson(req)
      const changes = body?.changes
      if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return reply(res, 400, { error: 'changes fehlt' })
      const entries = Object.entries(changes)
      for (const [key, value] of entries) {
        if (!KEY_RE.test(key)) return reply(res, 400, { error: `Ungültiger Schlüssel: ${key}` })
        if (value !== null && typeof value !== 'string') return reply(res, 400, { error: `Ungültiger Wert für ${key}` })
        if (typeof value === 'string' && value.length > MAX_VALUE) return reply(res, 413, { error: `Spielstand ${key} ist zu groß` })
      }
      let count = q.saveCount.get(user.id).n
      const now = Date.now()
      db.exec('BEGIN')
      try {
        for (const [key, value] of entries) {
          if (value === null) {
            q.deleteSave.run(user.id, key)
            continue
          }
          if (!q.saveExists.get(user.id, key)) {
            if (count >= MAX_KEYS) throw Object.assign(new Error('Zu viele Spielstände'), { status: 413 })
            count++
          }
          q.upsertSave.run(user.id, key, value, now)
        }
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      return reply(res, 200, { ok: true })
    },
  }

  const PUBLIC = new Set(['POST register', 'POST login', 'POST logout'])

  /** true, wenn die Anfrage zur Account-API gehört (und beantwortet wurde). */
  function handleHttp(req, res, url) {
    if (!url.pathname.startsWith(API_PREFIX)) return false
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      res.end()
      return true
    }
    const name = `${req.method} ${url.pathname.slice(API_PREFIX.length)}`
    const route = routes[name]
    if (!route) {
      reply(res, 404, { error: 'Unbekannter Endpunkt' })
      return true
    }
    let user = null
    if (!PUBLIC.has(name)) {
      user = userForToken(bearer(req))
      if (!user) {
        reply(res, 401, { error: 'Nicht angemeldet', code: 'auth' })
        return true
      }
    }
    Promise.resolve(route(req, res, user)).catch((err) => {
      if (!err.status) log(`[accounts] Fehler bei ${name}: ${err.message}`)
      if (!res.headersSent) reply(res, err.status ?? 500, { error: err.status ? err.message : 'Serverfehler' })
    })
    return true
  }

  /** Admin-Recht setzen/entziehen. true, wenn es den Benutzer gibt. */
  function setAdmin(username, on = true) {
    return db.prepare('UPDATE users SET is_admin = ? WHERE username = ?').run(on ? 1 : 0, username).changes > 0
  }

  return {
    handleHttp,
    userForToken,
    setAdmin,
    db, // für weitere Dienste mit eigenen Tabellen (server/social.mjs)
    close() {
      clearInterval(purgeTimer)
      db.close()
    },
  }
}
