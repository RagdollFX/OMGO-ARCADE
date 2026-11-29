// Admin-Recht der Arcade-Accounts: Spalte users.is_admin, user.admin in Login/me/saves, nicht über HTTP setzbar.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createAccountService, ensureAdminColumn } from '../../server/accounts.mjs'

let accounts
let server
let base
before(async () => {
  accounts = createAccountService({ dbPath: ':memory:', log: () => {} })
  server = http.createServer((req, res) => {
    if (!accounts.handleHttp(req, res, new URL(req.url, 'http://x'))) res.writeHead(404).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/arcade-api`
})
after(() => {
  server.close()
  accounts.close()
})

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json() }
}

test('Admin-Recht: Standard aus, setAdmin schaltet user.admin in me/saves/login', async () => {
  const reg = await api('register', { method: 'POST', body: { username: 'Ragdoll', password: 'supergeheim' } })
  assert.equal(reg.status, 200)
  assert.equal(reg.data.user.admin, undefined)
  const { token } = reg.data

  assert.equal((await api('me', { token })).data.user.admin, undefined)
  assert.equal(accounts.setAdmin('ragdoll', true), true, 'Name unabhängig von Groß/Kleinschreibung')
  assert.equal(accounts.setAdmin('gibtsnicht', true), false)

  assert.equal((await api('me', { token })).data.user.admin, true, 'gilt sofort für bestehende Sessions')
  assert.equal((await api('saves', { token })).data.user.admin, true)
  const login = await api('login', { method: 'POST', body: { username: 'Ragdoll', password: 'supergeheim' } })
  assert.equal(login.data.user.admin, true)

  accounts.setAdmin('Ragdoll', false)
  assert.equal((await api('me', { token })).data.user.admin, undefined)
})

test('Admin-Recht lässt sich nicht über die API setzen', async () => {
  const reg = await api('register', { method: 'POST', body: { username: 'Mogler', password: 'supergeheim', admin: true, is_admin: 1 } })
  assert.equal(reg.data.user.admin, undefined)
  const r = await api('admin', { method: 'POST', token: reg.data.token, body: { username: 'Mogler' } })
  assert.equal(r.status, 404)
})

test('ensureAdminColumn rüstet ältere Datenbanken nach (idempotent)', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT NOT NULL, created_at INTEGER NOT NULL, last_login INTEGER)')
  db.exec("INSERT INTO users (username, pass_hash, created_at) VALUES ('alt', 'x', 0)")
  ensureAdminColumn(db)
  ensureAdminColumn(db)
  assert.equal(db.prepare('SELECT is_admin FROM users').get().is_admin, 0)
  db.close()
})
