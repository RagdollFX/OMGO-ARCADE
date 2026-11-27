// Wählt die öffentlich freigegebenen Creative-Thumbnails für OMGO MEMORY aus und schreibt sie nach thumbs-public/
// (im Repository; genutzt von GitHub Pages, Artifact und Deploy-Paket, siehe vite.config.js).
//
//   npm run thumbs:public              -> 200 Thumbnails aus public/thumbs
//   npm run thumbs:public -- --count 300
//
// Quelle ist public/thumbs (aus dem Creative Manager kopiert, nicht im Repository). Die Auswahl ist gleichmäßig
// über alle Creatives verteilt und bei jedem Lauf dieselbe. Aussortiert werden Formate, die Memory nicht annimmt
// (vgl. usable/loadThumb in games/omgo-memory/cards.js), leere Vorschaubilder und doppelte Motive.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = path.resolve(import.meta.dirname, '..')
const src = path.join(root, 'public', 'thumbs')
const out = path.join(root, 'thumbs-public')
const countArg = process.argv.indexOf('--count')
const COUNT = countArg > -1 ? Number(process.argv[countArg + 1]) : 200

if (!fs.existsSync(path.join(src, 'index.json'))) {
  console.error('public/thumbs/index.json fehlt – zuerst die Thumbnails aus dem Creative Manager nach public/thumbs kopieren.')
  process.exit(1)
}

const all = JSON.parse(fs.readFileSync(path.join(src, 'index.json'), 'utf8')).sort((a, b) => a.id.localeCompare(b.id))
const candidates = []
for (const t of all) {
  const ratio = t.w / t.h
  if (!(ratio >= 0.3 && ratio <= 2.6)) continue
  const file = path.join(src, 'm', `${t.id}.webp`)
  if (fs.existsSync(file)) candidates.push({ t, file, ratio })
}

const picked = []
const seen = new Set() // Inhalts-Hashes: gleiche Bilder unter verschiedenen IDs wären zwei Paare mit demselben Motiv
const step = candidates.length / COUNT
for (let k = 0; k < COUNT; k++) {
  // gleichmäßig verteilt; passt ein Bild nicht, wird der nächste Kandidat dahinter genommen
  for (let j = Math.floor(k * step); j < candidates.length; j++) {
    const c = candidates[j]
    if (picked.includes(c)) continue
    const bytes = fs.readFileSync(c.file)
    if (bytes.length < 1024) continue // leere/einfarbige Vorschau
    const hash = crypto.createHash('sha1').update(bytes).digest('hex')
    if (seen.has(hash)) continue
    const { width, height } = await sharp(bytes).metadata()
    if (Math.abs(width / height - c.ratio) / c.ratio >= 0.15) continue // Bild passt nicht zum Format
    seen.add(hash)
    picked.push(c)
    break
  }
}

fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(path.join(out, 'm'), { recursive: true })
for (const c of picked) fs.copyFileSync(c.file, path.join(out, 'm', path.basename(c.file)))
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(picked.map((c) => c.t)))
console.log(`thumbs-public/: ${picked.length} von ${all.length} Thumbnails`)
