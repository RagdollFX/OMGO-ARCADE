// Admin-Recht für einen Arcade-Account setzen oder entziehen (Spalte users.is_admin, server/accounts.mjs).
// Admins sehen in der Arcade das Admin-Panel mit Cheats für alle Spiele (src/components/arcade/core/admin.js).
//
//   npm run arcade:admin -- <Benutzername>            Admin-Recht geben
//   npm run arcade:admin -- <Benutzername> --revoke   Admin-Recht entziehen
//   npm run arcade:admin -- --list                    alle Admins anzeigen
//
// Datenbank: wie der Server (ARCADE_DB oder data/arcade.db). Darf laufen, während der Server läuft –
// das Recht gilt beim nächsten Laden der Arcade (Seite neu laden).
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import { defaultDbPath, ensureAdminColumn } from '../server/accounts.mjs'

const args = process.argv.slice(2)
const dbPath = defaultDbPath()
if (!fs.existsSync(dbPath)) {
  console.error(`Datenbank nicht gefunden: ${dbPath}`)
  process.exit(1)
}
const db = new DatabaseSync(dbPath)
db.exec('PRAGMA busy_timeout = 5000')
ensureAdminColumn(db)

if (args.includes('--list') || !args.length) {
  const admins = db.prepare('SELECT username FROM users WHERE is_admin = 1 ORDER BY username').all()
  console.log(admins.length ? `Admins: ${admins.map((a) => a.username).join(', ')}` : 'Keine Admins.')
  if (!args.length) console.log('Benutzung: npm run arcade:admin -- <Benutzername> [--revoke]')
  process.exit(0)
}

const username = args.find((a) => !a.startsWith('--'))
const on = !args.includes('--revoke')
const row = db.prepare('SELECT id, username FROM users WHERE username = ?').get(username)
if (!row) {
  console.error(`Benutzer „${username}“ gibt es nicht.`)
  process.exit(1)
}
db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(on ? 1 : 0, row.id)
console.log(on ? `${row.username} ist jetzt Admin.` : `${row.username} ist kein Admin mehr.`)
db.close()
