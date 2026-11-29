// Baut die statische Version der Arcade für ein Claude-Artifact (öffentlich teilbare Seite ohne eigenen Server):
//
//   npm run build:artifact   -> dist-artifact/
//
// Modus "artifact" (siehe vite.config.js und core/hosting.js):
//   - Start direkt als Gast (Fortschritt im localStorage), kein Login – ein Artifact darf keine fremden Server erreichen
//   - Multiplayer, Freunde/Chat und YouTube-Suche funktionieren daher nicht
//   - öffentliche Version: nur freigegebene Menü-Songs, keine Memory-Thumbnails (ohne Server: Platzhalter)
// Relative Pfade (base './'), und index.html ohne <html>/<head>/<body> – das Artifact ergänzt das Gerüst selbst.
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'dist-artifact')

await build({ root, mode: 'artifact', logLevel: 'warn', build: { outDir, emptyOutDir: true } })

const file = path.join(outDir, 'index.html')
const html = fs
  .readFileSync(file, 'utf8')
  .replace(/<!doctype html>/i, '')
  .replace(/<\/?(html|head|body)[^>]*>/gi, '')
  .replace(/<meta charset[^>]*>|<meta name="viewport"[^>]*>/gi, '')
  .replace(/\n\s*\n+/g, '\n')
  .trim()
fs.writeFileSync(file, html + '\n')

// .eot (nur alter Internet Explorer) nimmt das Artifact nicht an
for (const f of fs.readdirSync(path.join(outDir, 'assets'))) {
  if (f.endsWith('.eot')) fs.rmSync(path.join(outDir, 'assets', f))
}

const files = fs.readdirSync(outDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
const size = files.reduce((s, e) => s + fs.statSync(path.join(e.parentPath, e.name)).size, 0)
console.log(`Fertig: dist-artifact/ (${files.length} Dateien, ${(size / 1024 / 1024).toFixed(1)} MB)`)
