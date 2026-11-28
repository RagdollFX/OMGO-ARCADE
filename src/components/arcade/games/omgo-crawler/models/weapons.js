// OMGO CRAWLER: Waffen und Hände für die Ego-Ansicht (Kante 1/64 m – nah an der Kamera, viel Detail).
// Koordinaten: Lauf/Klinge zeigt nach -z (von der Kamera weg), y oben. Ursprung = Griffpunkt der rechten Hand.
import { VoxelModel, GLOSS, METAL, FLAME } from '../voxels.js'
import { hash3 } from '../../omgo-farm/shared/rng.js'
import { shade } from '../../omgo-farm/voxel/colors.js'

export const VIEW_VOXEL = 1 / 64

const tag = (m, set, extra = {}) => ((m.meta = { set, ...extra }), m)

/** Axt. blood 0…1 färbt die Klinge (von der Schneide her) und den Stiel ein. */
export function axe(blood = 0) {
  const m = new VoxelModel(10, 60, 30, { origin: [5, 12, 20] })
  const woods = ['#6e4524', '#5e3a1e', '#7c5030', '#53321a']
  const cx = 5
  const cz = 20
  // Stiel: leicht gebogen, Maserung entlang der Länge
  for (let y = 0; y < 52; y++) {
    const bend = Math.sin((y / 52) * Math.PI) * 1.2
    m.cylinder(cx, cz + bend, y, y, y < 8 ? 2.4 : 2.0, (x, yy, z) => {
      const grain = Math.floor((z + x * 0.3 + Math.sin(yy * 0.2) * 1.5) / 1.5) % 4
      let c = woods[(grain + 4) % 4]
      if (y > 2 && y < 20) c = (yy % 3 === 0 ? '#2a1a10' : '#3d2616') // Lederwicklung
      if (blood > 0.2 && hash3(x, yy, z, 7) < blood * 0.25 * (yy / 52)) return m.pal('#6a0a10', GLOSS)
      return m.pal(c)
    })
  }
  // Knauf
  m.ellipsoid(cx, 0.5, cz, 2.8, 1.4, 2.8, m.pal('#3a2a1c'))
  // Kopf: Öhr + Klinge nach -z, Dorn nach +z
  const steel = (x, y, z, edge) => {
    if (edge) return m.pal('#e8edf3', METAL)
    const k = hash3(x, y >> 2, z >> 2, 3)
    return m.pal(k < 0.6 ? '#8799ae' : k < 0.85 ? '#657389' : '#b1c2cf', METAL)
  }
  m.box(cx - 2, 44, cz - 3, cx + 2, 55, cz + 3, (x, y, z) => m.pal('#454a52', METAL))
  for (let y = 38; y < 60; y++) {
    const t = (y - 49) / 11
    const reach = Math.round(13 - t * 3 + (1 - t * t) * 3) // Bart: unten länger
    for (let z = cz - 3 - reach; z < cz - 2; z++) {
      const fromEdge = z - (cz - 3 - reach)
      const thick = fromEdge < 3 ? 0 : fromEdge < 8 ? 1 : 2
      if (y < 44 + Math.max(0, fromEdge - 8) * 0.5 - 6 && fromEdge > 4) continue // Bartausschnitt
      for (let x = cx - thick; x <= cx + thick; x++) {
        let c = steel(x, y, z, fromEdge < 2)
        if (blood > 0 && hash3(x, y, z, 11) < blood * (1.25 - fromEdge / 18)) c = m.pal(hash3(z, x, y) < 0.5 ? '#7a0a12' : '#a8141c', GLOSS)
        m.set(x, y, z, c)
      }
    }
  }
  for (let y = 46; y < 53; y++) {
    const len = 7 - Math.abs(y - 49.5) * 1.6
    for (let z = cz + 3; z < cz + 3 + len; z++) m.box(cx - 1, y, z, cx + 1, y, z, steel(cx, y, z, false))
  }
  // Nieten
  for (const y of [46, 52]) (m.set(cx - 3, y, cz, m.pal('#c9ced6', METAL)), m.set(cx + 3, y, cz, m.pal('#c9ced6', METAL)))
  return tag(m, 'wood')
}

const BLUE = (x, y, z, m) => m.pal(hash3(x, y, z, 5) < 0.7 ? '#4a5262' : '#5a6272', METAL)

/** Doppelflinte ohne Läufe (Schaft + Verschluss) */
export function shotgunStock() {
  const m = new VoxelModel(14, 22, 64, { origin: [7, 14, 18] })
  const woods = ['#7a4622', '#8a5228', '#6a3c1a']
  // Kolben (nach +z zur Kamera), Griff
  for (let z = 22; z < 64; z++) {
    const t = (z - 22) / 42
    const h = 6 + t * 7
    const w = 3.4 + t * 1.2
    m.box(Math.round(7 - w), Math.round(13 - h), z, Math.round(6 + w), 13, z, (x, y) => m.pal(woods[Math.floor((y + z * 0.15) / 2) % 3]))
  }
  m.box(2, 0, 60, 11, 13, 63, m.pal('#1e1410')) // Schaftkappe
  // Verschluss (Metall mit Gravur)
  m.box(3, 8, 8, 10, 16, 23, (x, y, z) => (y === 12 && (z % 3 === 0) ? m.pal('#b8bcc4', METAL) : m.pal('#4a4e58', METAL)))
  // Abzugsbügel und Abzug
  m.line([7, 7, 16], [7, 3, 18], m.pal('#2a2e36', METAL))
  m.line([7, 3, 18], [7, 3, 24], m.pal('#2a2e36', METAL))
  m.line([7, 7, 21], [7, 4, 20], m.pal('#c9a040', METAL))
  return tag(m, 'wood')
}

/** Laufbündel (klappt zum Nachladen am Scharnier ab). Ursprung = Scharnier. */
export function shotgunBarrels() {
  const m = new VoxelModel(14, 12, 70, { origin: [7, 4, 66] })
  for (const bx of [4, 10]) {
    for (let z = 0; z < 66; z++)
      for (let x = bx - 3; x <= bx + 3; x++)
        for (let y = 2; y <= 8; y++) {
          const d = Math.hypot(x + 0.5 - (bx + 0.5), y + 0.5 - 5.5)
          if (d > 3.3) continue
          if ((z < 2 || z >= 60) && d < 2.2) continue // Mündung offen
          m.set(x, y, z, BLUE(x, y, z, m))
        }
  }
  // Laufschiene oben, Korn
  m.box(6, 8, 0, 8, 9, 64, m.pal('#3a3e48', METAL))
  m.set(7, 10, 2, m.pal('#d8c070', METAL))
  // Vorderschaft (Holz) mit Fischhaut
  m.box(1, 0, 30, 13, 4, 60, (x, y, z) => m.pal((x + z) % 3 === 0 ? '#3e2210' : '#5a3418'))
  return tag(m, 'metal')
}

export function shell() {
  const m = new VoxelModel(5, 5, 14, { origin: [2.5, 2.5, 7] })
  m.box(0, 0, 0, 4, 4, 9, (x, y, z) => m.pal(hash3(x, y, z) < 0.8 ? '#b0141a' : '#8a1014', GLOSS))
  m.box(0, 0, 10, 4, 4, 13, m.pal('#d8b048', METAL))
  m.set(2, 2, 13, m.pal('#8a6a20', METAL))
  return tag(m, 'metal')
}

/** Nagler ohne Laufgruppe */
export function nailgunBody() {
  const m = new VoxelModel(20, 30, 50, { origin: [10, 16, 26] })
  const yellow = (x, y, z) => m.pal(hash3(x, y, z) < 0.8 ? '#e2b21c' : '#c99a14')
  m.box(3, 10, 4, 16, 24, 40, yellow)
  // Warnstreifen
  m.box(3, 10, 4, 16, 13, 40, (x, y, z) => m.pal((Math.floor((z + y) / 3) % 2) ? '#141414' : '#e2b21c'))
  // Druckluft-Trommel
  m.cylinderAxis('x', 0, 19, 18, 30, 6, (x) => (x === 0 || x === 19 ? m.pal('#8a1a14', METAL) : m.pal('#a8261c', METAL)))
  // Griff
  m.box(7, 0, 28, 12, 12, 36, m.pal('#1e2024'))
  for (let y = 1; y < 11; y += 2) m.box(7, y, 36, 12, y, 36, m.pal('#2c2f35'))
  // Kühlrippen
  for (let z = 6; z < 22; z += 3) m.box(2, 14, z, 17, 22, z, m.pal('#4a4e58', METAL))
  return tag(m, 'metal')
}

export function nailStrip() {
  const m = new VoxelModel(20, 30, 50, { origin: [10, 16, 26] })
  m.box(16, 4, 12, 18, 10, 24, (x, y, z) => m.pal(z % 2 ? '#c9ced6' : '#9aa0a8', METAL))
  return tag(m, 'metal')
}

export function nailgunBarrels() {
  const m = new VoxelModel(14, 14, 26, { origin: [7, 7, 26] })
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const bx = 7 + Math.cos(a) * 3.6
    const by = 7 + Math.sin(a) * 3.6
    for (let z = 0; z < 26; z++)
      for (let x = Math.floor(bx - 2); x <= Math.ceil(bx + 2); x++)
        for (let y = Math.floor(by - 2); y <= Math.ceil(by + 2); y++) {
          const d = Math.hypot(x + 0.5 - bx, y + 0.5 - by)
          if (d > 1.9 || (z < 2 && d < 0.9)) continue
          m.set(x, y, z, m.pal(z % 6 === 0 ? '#5a606a' : '#3a3e46', METAL))
        }
  }
  m.cylinderAxis('z', 22, 25, 7, 7, 6, m.pal('#2a2e36', METAL))
  return tag(m, 'metal')
}

/** Behandschuhte Hand + Ärmel. grip: 'fist' (umgreift einen Stiel entlang y) | 'pistol' (Griff vorne) */
export function hand(grip = 'fist', side = 1, sleeve = true) {
  const m = new VoxelModel(16, 16, 40, { origin: [8, 8, 8] })
  const glove = (x, y, z) => m.pal(hash3(x, y, z, 2) < 0.75 ? '#3a2a1e' : '#2e2016')
  const stitch = m.pal('#8a6a40')
  // Handfläche
  m.ellipsoid(8, 8, 9, 4.4, 4.6, 4, glove)
  // Finger um den Griff gebogen (vier Ringe vor der Handfläche)
  for (let f = 0; f < 4; f++) {
    const y = 5 + f * 2
    m.cylinderAxis('x', 4, 11, y, 4, 2.1, (x, yy, z) => (z < 3 ? glove(x, yy, z) : glove(x, yy, z)))
    m.set(4 + ((f * 2) % 7), y, 2, stitch)
  }
  // Daumen
  m.capsule([8 - side * 4, 11, 9], [8 - side * 3, 12, 3], 1.6, 1.4, glove)
  // Handgelenk, Ärmel mit Saum (ohne Ärmel nur die Stulpe – den Arm baut dann das Ego-Rig)
  m.cylinderAxis('z', 12, sleeve ? 39 : 15, 8, 8, sleeve ? 4.6 : 3.6, (x, y, z) => {
    if (z < 15) return m.pal('#2a1e14')
    if (z < 17) return m.pal('#5a4a3a')
    return m.pal(hash3(x, y, z, 4) < 0.7 ? '#3b3346' : '#332c3d')
  })
  return tag(m, grip === 'fist' ? 'fabric' : 'fabric')
}

export function muzzleFlash() {
  const m = new VoxelModel(16, 16, 16, { origin: [8, 8, 16] })
  m.ellipsoid(8, 8, 9, 5, 5, 7, (x, y, z, nx, ny, nz, d) => (d < 0.5 ? m.pal('#fff4c0', FLAME) : hash3(x, y, z) < 0.6 ? m.pal('#ffb03a', FLAME) : null))
  return tag(m, 'metal')
}

export { shade }
