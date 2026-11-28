// OMGO CRAWLER: Nahkampfwaffen als Voxel-Modelle (Kante 1/64 m, wie die übrigen Ego-Waffen).
// Gemeinsame Konvention: Ursprung = Griffpunkt der rechten Hand, Stiel entlang +y, Schneide/Spitze nach -z.
// meta.tip / meta.base: zwei Punkte der Schlagfläche (Voxel) – daraus entsteht der Waffen-Schleier beim Schlag.
// meta.hand2: Griffpunkt der linken Hand bei Zweihändern. blood (0…1) färbt die Schlagfläche nach Kills ein.
import { VoxelModel, GLOSS, GLOW, METAL } from '../voxels.js'
import { hash3 } from '../../omgo-farm/shared/rng.js'
import { axe as axeModel } from './weapons.js'

const tag = (m, extra) => ((m.meta = { set: 'wood', ...extra }), m)
const BLOOD = ['#6a0a10', '#8a0e16', '#a8141c', '#4e060a']

// Blut auf Klinge/Kopf: dichter nahe der Schlagfläche (edge 0 = Schneide)
function bloody(m, c, x, y, z, edge, blood, reach = 14) {
  if (blood > 0 && hash3(x, y, z, 11) < blood * (1.3 - edge / reach)) return m.pal(BLOOD[(hash3(z, x, y) * 4) | 0], GLOSS)
  return c
}

const steel = (m, x, y, z, edge, tone = 0) => {
  if (edge) return m.pal('#e8edf3', METAL)
  const k = hash3(x, y >> 1, z >> 1, 3 + tone)
  return m.pal(k < 0.6 ? '#8a929e' : k < 0.85 ? '#6c7480' : '#a8b0ba', METAL)
}

// Holzstiel mit Maserung, optional Wicklung zwischen wrap[0] und wrap[1]
function woodHandle(m, cx, cz, y0, y1, r, { wrap = null, woods = ['#6e4524', '#5e3a1e', '#7c5030', '#53321a'], blood = 0, wrapColors = ['#2a1a10', '#3d2616'] } = {}) {
  for (let y = y0; y < y1; y++) {
    m.cylinder(cx, cz, y, y, r, (x, yy, z) => {
      let c = woods[((Math.floor((z + x * 0.3 + Math.sin(yy * 0.2) * 1.5) / 1.5) % 4) + 4) % 4]
      if (wrap && y >= wrap[0] && y < wrap[1]) c = yy % 3 === 0 ? wrapColors[0] : wrapColors[1]
      if (blood > 0.25 && hash3(x, yy, z, 7) < blood * 0.22 * ((yy - y0) / (y1 - y0))) return m.pal('#6a0a10', GLOSS)
      return m.pal(c)
    })
  }
}

// ---------- Holzfälleraxt (Standard) ----------
export function axe(blood = 0) {
  const m = axeModel(blood)
  return tag(m, { tip: [5, 49, 4], base: [5, 49, 17] })
}

// ---------- Fleischerbeil ----------
export function cleaver(blood = 0) {
  const m = new VoxelModel(8, 46, 30, { origin: [4, 6, 22] })
  const cx = 4
  const cz = 22
  // Griff mit Nieten
  m.box(cx - 1, 0, cz - 2, cx + 1, 20, cz + 2, (x, y) => m.pal(y % 6 === 3 ? '#c9ced6' : '#2a1a12', y % 6 === 3 ? METAL : 0))
  // breite rechteckige Klinge nach vorn
  for (let y = 18; y < 45; y++)
    for (let z = 1; z < cz + 1; z++) {
      const edge = z - 1
      if (y > 40 && z < 6 + (y - 40) * 2) continue // abgerundete Ecke vorne oben
      const thick = edge < 2 ? 0 : 1
      for (let x = cx - thick; x <= cx + thick - (thick ? 1 : 0); x++) {
        let c = edge < 2 ? m.pal('#eef2f6', METAL) : steel(m, x, y, z, false, 1)
        if (Math.hypot(y - 38, z - 17) < 2.2) continue // Aufhängeloch
        c = bloody(m, c, x, y, z, edge, blood, 22)
        m.set(x, y, z, c)
      }
    }
  return tag(m, { tip: [4, 32, 1], base: [4, 32, 18] })
}

// ---------- Eisenrohr ----------
export function pipe(blood = 0) {
  const m = new VoxelModel(16, 62, 16, { origin: [8, 8, 8] })
  const rust = ['#7a4a2e', '#5a3420', '#8a5a3a']
  const iron = ['#55595f', '#4a4d52', '#62666c']
  for (let y = 0; y < 56; y++)
    m.cylinder(8, 8, y, y, 2.4, (x, yy, z) => {
      if (y < 16) return m.pal(yy % 4 === 0 ? '#1a1a1c' : '#2a2a2e') // Gewebeband
      const k = hash3(x, yy, z, 4)
      let c = noiseRust(x, yy, z) ? m.pal(rust[(k * 3) | 0], METAL) : m.pal(iron[(k * 3) | 0], METAL)
      return bloody(m, c, x, yy, z, 56 - yy, blood, 30)
    })
  // Muffe oben
  m.cylinder(8, 8, 52, 61, 3.6, (x, y, z) => bloody(m, m.pal(hash3(x, y, z) < 0.5 ? '#6a6e74' : '#7a4a2e', METAL), x, y, z, 61 - y, blood, 10))
  m.cylinder(8, 8, 55, 61, 1.6, 0)
  return tag(m, { set: 'metal', tip: [8, 60, 5], base: [8, 46, 8] })
}
const noiseRust = (x, y, z) => hash3(x >> 1, y >> 2, z >> 1, 9) < 0.35

// ---------- Machete ----------
export function machete(blood = 0) {
  const m = new VoxelModel(6, 82, 20, { origin: [3, 6, 12] })
  const cx = 3
  const cz = 12
  m.box(cx - 1, 0, cz - 2, cx + 1, 18, cz + 2, (x, y) => m.pal(y % 3 === 0 ? '#121214' : '#202024'))
  m.box(cx - 1, 18, cz - 4, cx + 1, 19, cz + 3, m.pal('#3a3c40', METAL))
  // lange, leicht gebogene Klinge; Schneide nach -z, Spitze schräg
  for (let y = 20; y < 81; y++) {
    const t = (y - 20) / 60
    const curve = Math.round(Math.sin(t * Math.PI * 0.9) * 3)
    const width = Math.round(7 - t * 1.5 + (t > 0.85 ? -(t - 0.85) * 40 : 0))
    for (let k = 0; k < width; k++) {
      const z = cz - 4 - curve + k + (t > 0.85 ? Math.round((t - 0.85) * 30) : 0)
      if (z < 0 || z >= 20) continue
      const edge = k
      const c = bloody(m, edge < 1 ? m.pal('#eef2f6', METAL) : steel(m, cx, y, z, false, 2), cx, y, z, edge, blood, 7)
      m.set(cx, y, z, c)
      if (k > 2) m.set(cx - 1, y, z, c)
    }
  }
  return tag(m, { set: 'metal', tip: [3, 76, 6], base: [3, 30, 8] })
}

// ---------- Spitzhacke ----------
export function pickaxe(blood = 0) {
  const m = new VoxelModel(8, 66, 46, { origin: [4, 8, 26] })
  const cx = 4
  const cz = 26
  woodHandle(m, cx, cz, 0, 60, 2, { wrap: [2, 16], blood })
  // Kopf: lange Spitze nach vorn, Meißel nach hinten
  for (let z = 1; z < 44; z++) {
    const front = z < cz
    const len = front ? cz - z : z - cz
    const half = front ? Math.max(0, Math.round(3 - len / 9)) : len < 14 ? 2 : 1
    const yc = 57 - (front ? Math.round(len * len * 0.004) : 0)
    for (let y = yc - half; y <= yc + half; y++)
      for (let x = cx - Math.min(1, half); x <= cx + Math.min(1, half); x++) {
        const edge = front ? 24 - len : 99
        m.set(x, y, z, bloody(m, front && len > 20 ? m.pal('#d8dde4', METAL) : steel(m, x, y, z, false, 3), x, y, z, Math.max(0, edge), front ? blood : 0, 24))
      }
  }
  m.box(cx - 2, 53, cz - 3, cx + 2, 61, cz + 3, m.pal('#3a3c42', METAL))
  return tag(m, { tip: [4, 54, 2], base: [4, 57, 22] })
}

// ---------- Morgenstern ----------
export function mace(blood = 0) {
  const m = new VoxelModel(26, 70, 26, { origin: [13, 8, 13] })
  woodHandle(m, 13, 13, 0, 50, 2.3, { wrap: [2, 16], blood, woods: ['#4a2e18', '#3e2614', '#56361c', '#36200f'] })
  for (const y of [20, 34, 46]) m.cylinder(13, 13, y, y + 1, 2.9, m.pal('#3a3c42', METAL))
  // Stachelkugel
  m.sphere(13, 57, 13, 7.5, (x, y, z) => bloody(m, steel(m, x, y, z, false, 4), x, y, z, 3, blood, 6))
  const spikes = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7], [0.7, -0.5, 0.5], [-0.7, -0.5, -0.5], [0.6, 0.2, -0.75], [-0.6, 0.2, 0.75]]
  for (const [dx, dy, dz] of spikes) {
    const l = Math.hypot(dx, dy, dz)
    for (let s = 6; s < 13; s++) {
      const x = Math.round(13 + (dx / l) * s)
      const y = Math.round(57 + (dy / l) * s)
      const z = Math.round(13 + (dz / l) * s)
      m.set(x, y, z, bloody(m, s > 10 ? m.pal('#d8dde4', METAL) : m.pal('#7a828c', METAL), x, y, z, 13 - s, blood, 8))
    }
  }
  return tag(m, { set: 'metal', tip: [13, 57, 1], base: [13, 57, 13] })
}

// ---------- Vorschlaghammer (beidhändig) ----------
export function sledge(blood = 0) {
  const m = new VoxelModel(18, 92, 34, { origin: [9, 6, 17] })
  woodHandle(m, 9, 17, 0, 80, 2.4, { wrap: [0, 12], blood, woods: ['#8a6038', '#7a5230', '#946a40', '#6e4a2a'] })
  // Kopf: schwerer Stahlblock quer zum Stiel (Schlagflächen vorn und hinten)
  for (let y = 74; y < 90; y++)
    for (let z = 1; z < 33; z++)
      for (let x = 2; x < 16; x++) {
        const face = z < 3 || z > 30
        const bevel = (x < 3 || x > 14) && (y < 75 || y > 88)
        if (bevel) continue
        const c = face ? m.pal('#a8b0ba', METAL) : m.pal(hash3(x, y >> 1, z >> 1) < 0.7 ? '#3e4248' : '#4a4e55', METAL)
        m.set(x, y, z, bloody(m, c, x, y, z, z, blood, 10))
      }
  return tag(m, { set: 'metal', tip: [9, 82, 1], base: [9, 82, 17], hand2: [9, 26, 17] })
}

// ---------- Zweihänder (beidhändig) ----------
export function greatsword(blood = 0) {
  const m = new VoxelModel(28, 122, 12, { origin: [14, 6, 6] })
  const cx = 14
  const cz = 6
  // Griff (lang, Leder), Knauf
  m.box(cx - 1, 0, cz - 1, cx + 1, 28, cz + 1, (x, y) => m.pal(y % 4 === 0 ? '#2a1a12' : '#3e2618'))
  m.sphere(cx, -1, cz, 2.6, m.pal('#8a7a3a', METAL))
  // Parierstange
  m.box(cx - 13, 28, cz - 1, cx + 13, 30, cz + 1, (x) => m.pal(Math.abs(x - cx) > 11 ? '#b8963a' : '#6a6e76', METAL))
  // Klinge: breit, zweischneidig (Schneiden nach ±x), Hohlkehle in der Mitte
  for (let y = 31; y < 121; y++) {
    const t = (y - 31) / 90
    const half = t > 0.9 ? Math.round(4 * (1 - (t - 0.9) * 10)) : 4
    for (let x = cx - half; x <= cx + half; x++) {
      const edge = half - Math.abs(x - cx)
      const fuller = Math.abs(x - cx) < 1 && t < 0.75
      for (let z = cz - (edge < 1 ? 0 : 1); z <= cz + (edge < 1 ? 0 : 1); z++) {
        let c = edge < 1 ? m.pal('#f0f4f8', METAL) : fuller ? m.pal('#5a626c', METAL) : steel(m, x, y, z, false, 5)
        m.set(x, y, z, bloody(m, c, x, y, z, edge * 2 + (1 - t) * 4, blood, 10))
      }
    }
  }
  // Schwert wird mit der Schneide nach vorn geführt: Modell um y gedreht gedacht – Schneide = ±x
  return tag(m, { set: 'metal', tip: [14, 116, 6], base: [14, 50, 6], hand2: [14, 20, 6], edgeX: true })
}

// ---------- Henkersaxt (beidhändig, Legendary) ----------
export function executioner(blood = 0) {
  const m = new VoxelModel(12, 96, 52, { origin: [6, 6, 34] })
  const cx = 6
  const cz = 34
  // dunkler Stiel mit glühenden Runen
  for (let y = 0; y < 86; y++)
    m.cylinder(cx, cz, y, y, 2.4, (x, yy, z) => {
      if (y > 26 && y < 70 && yy % 7 === 0 && hash3(x, yy, z, 2) < 0.6) return m.pal('#ff3a14', GLOW)
      if (y < 14) return m.pal(yy % 3 === 0 ? '#1a0e0a' : '#2a1610')
      return m.pal(hash3(x, yy, z) < 0.6 ? '#2a1812' : '#1e100c')
    })
  // riesige Halbmond-Klinge nach vorn
  for (let y = 54; y < 95; y++) {
    const t = (y - 74.5) / 20.5
    const reach = Math.round(30 * Math.sqrt(Math.max(0, 1 - t * t)) + 4)
    for (let z = cz - 3 - reach; z < cz - 2; z++) {
      if (z < 0) continue
      const edge = z - (cz - 3 - reach)
      const thick = edge < 3 ? 0 : edge < 10 ? 1 : 2
      for (let x = cx - thick; x <= cx + thick; x++) {
        let c = edge < 2 ? m.pal('#ffd2b0', METAL) : steel(m, x, y, z, false, 6)
        // Runen in der Klinge
        if (edge > 8 && x === cx - thick && hash3(Math.floor(y / 3), Math.floor(z / 3), 7) < 0.18) c = m.pal('#ff4a1a', GLOW)
        m.set(x, y, z, bloody(m, c, x, y, z, edge, blood, 18))
      }
    }
  }
  // Rückendorn
  for (let y = 70; y < 80; y++) {
    const len = 12 - Math.abs(y - 75) * 2
    for (let z = cz + 3; z < cz + 3 + len && z < 52; z++) m.box(cx - 1, y, z, cx + 1, y, z, m.pal('#3a2a28', METAL))
  }
  m.box(cx - 3, 66, cz - 3, cx + 3, 84, cz + 3, m.pal('#2a2026', METAL))
  return tag(m, { set: 'metal', tip: [6, 75, 1], base: [6, 75, 28], hand2: [6, 36, 34] })
}

export const MELEE_MODELS = { axe, cleaver, pipe, machete, pickaxe, mace, sledge, greatsword, executioner }
