// Stadtkarte als Canvas: einmal aus den Zellbeschreibungen gezeichnet (Bezirke, Straßen, Gebäude, Parks, Wasser,
// feste Orte). Minimap und Weltkarte schneiden daraus nur noch aus – keine eigene Kartenlogik.
import { CITY } from '../shared/config.js'
import { DISTRICTS, LANDMARKS } from '../shared/districts.js'

export const MAP_PAD = 64 // Kulissenring
export const MAP_SCALE = 2 // Pixel je Meter

const GROUND = {
  asphalt: '#2c2f36',
  sidewalk: '#4a4d55',
  plaza: '#4c4c52',
  grass: '#2f4a2d',
  lawn: '#30502f',
  'lawn-worn': '#3d4630',
  meadow: '#2c4429',
  path: '#57534a',
  paving: '#59564e',
  concrete: '#43444a',
  yard: '#3d3e44',
  lot: '#2a2c31',
  dirt: '#4a3f33',
  sand: '#7a6c50',
  shoulder: '#3a3d33',
  quay: '#4a4a4c',
  drive: '#55565a',
  deck: '#5a4a3a',
}

/** Karte zeichnen. Gibt { canvas, toPx(x, z) } zurück. */
export function renderCityMap(city) {
  const size = (CITY.size + MAP_PAD * 2) * MAP_SCALE
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const g = canvas.getContext('2d')
  const px = (v) => (v + MAP_PAD) * MAP_SCALE
  g.fillStyle = '#163845'
  g.fillRect(0, 0, size, size)
  // Umland (wie im Spiel: Wasser im Süden/Osten hinter den Kais)
  g.fillStyle = '#1f2d1d'
  g.fillRect(0, 0, px(CITY.size + 6), px(CITY.size + 6))
  for (const d of city.cells.values()) {
    for (const r of d.ground) {
      g.fillStyle = GROUND[r.kind] ?? '#3a3a40'
      g.fillRect(px(r.x0), px(r.z0), (r.x1 - r.x0) * MAP_SCALE, (r.z1 - r.z0) * MAP_SCALE)
    }
    if (d.edge === 'sea') {
      g.fillStyle = '#163845'
      const q = d.ground.find((r) => r.kind === 'quay')
      const z0 = q && d.roads.n ? q.z1 : d.oz
      const x0 = q && !d.roads.n && d.roads.w ? q.x1 : d.ox
      g.fillRect(
        px(x0),
        px(z0),
        (d.ox + CITY.cell - x0) * MAP_SCALE,
        (d.oz + CITY.cell - z0) * MAP_SCALE,
      )
      if (q) {
        g.fillStyle = GROUND.quay
        g.fillRect(px(q.x0), px(q.z0), (q.x1 - q.x0) * MAP_SCALE, (q.z1 - q.z0) * MAP_SCALE)
      }
    }
    for (const f of d.features) {
      if (f.kind === 'pool' || f.kind === 'fountain') g.fillStyle = '#3a8fb0'
      else if (f.kind === 'container') g.fillStyle = f.colors[0]
      else if (f.kind === 'hedge') g.fillStyle = '#2c4a26'
      else continue
      g.fillRect(px(f.x0), px(f.z0), (f.x1 - f.x0) * MAP_SCALE, (f.z1 - f.z0) * MAP_SCALE)
    }
    for (const b of d.buildings) {
      const tall = Math.min(1, b.h / 80)
      const base = DISTRICTS[b.district]?.map ?? '#888'
      g.fillStyle = mix('#5b5f69', base, 0.25 + tall * 0.25)
      g.fillRect(px(b.x0), px(b.z0), (b.x1 - b.x0) * MAP_SCALE, (b.z1 - b.z0) * MAP_SCALE)
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillRect(px(b.x0) + 2, px(b.z1), (b.x1 - b.x0) * MAP_SCALE, 2)
    }
    for (const p of d.props) {
      if (p.type !== 'tree' && p.type !== 'oak' && p.type !== 'pine' && p.type !== 'palm') continue
      g.fillStyle = 'rgba(70,120,60,0.85)'
      g.beginPath()
      g.arc(px(p.x), px(p.z), p.type === 'oak' ? 5 : 3.5, 0, Math.PI * 2)
      g.fill()
    }
  }
  return { canvas, size, toPx: (x, z) => [px(x), px(z)] }
}

/** Bezirksflächen als Overlay (Weltkarte) */
export function districtOverlay(city) {
  const out = []
  for (const d of city.cells.values()) {
    if (d.edge) continue
    out.push({ i: d.i, j: d.j, district: d.district, color: DISTRICTS[d.district].map })
  }
  return out
}

/** Feste Orte mit Weltposition (Tür des Gebäudes) */
export function landmarkPoints(city) {
  return LANDMARKS.map((l) => {
    const cell = city.get(l.cell[0], l.cell[1])
    const b = cell?.buildings.find((x) => x.landmark === l.id)
    return b ? { id: l.id, name: l.name, x: b.door.x, z: b.door.z } : null
  }).filter(Boolean)
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const c = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t)
  return `rgb(${c(16)},${c(8)},${c(0)})`
}
