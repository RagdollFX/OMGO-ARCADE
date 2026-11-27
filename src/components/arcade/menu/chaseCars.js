// Autos der Verfolgungsjagd im Arcade-Menü, im Micro-Voxel-Stil (5 cm Voxel → viele Details, trotzdem Voxel-Look).
//
//   Streifenwagen  amerikanischer Polizei-Sedan wie aus Filmen: schwarz-weiß (Türen und Dach weiß), Lichtbalken
//                  rot/blau, Rammschutz, Suchscheinwerfer, Stern und Schriftzug POLICE an den Türen, Stahlfelgen
//   Gangster-Auto  60er-Jahre-Lowrider: lang und tief, Candy-Lila mit Chrom-Zierleiste und Goldlinie, Hardtop
//                  ohne B-Säule, Doppelscheinwerfer, je drei runde Rückleuchten, Weißwandreifen mit Gold-Speichen
//
// Gebaut mit dem Voxel-Baukasten von OMGO FARM (VoxelModel + Greedy-Mesher mit Ambient Occlusion).
// Achsen wie OMGO RACING: +z vorn, +y oben, +x links. Ursprung = Mitte der Grundfläche.
import * as THREE from 'three'
import { VoxelModel, GLOW, GLOSS, METAL } from '../games/omgo-farm/voxel/model.js'
import { meshModel } from '../games/omgo-farm/voxel/mesher.js'

const VS = 0.05 // Voxelgröße (m)
const V = (m) => Math.round(m / VS)

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- Schrift für POLICE (3 × 5) ----------
const FONT = {
  P: ['111', '101', '111', '100', '100'],
  O: ['111', '101', '101', '101', '111'],
  L: ['100', '100', '100', '100', '111'],
  I: ['111', '010', '010', '010', '111'],
  C: ['111', '100', '100', '100', '111'],
  E: ['111', '100', '110', '100', '111'],
}

/** Ist (spalte, zeile) in einem Wort gesetzt? col 0 = erster Buchstabe links, row 0 = oben */
function wordPixel(word, col, row) {
  const letter = Math.floor(col / 4)
  const cx = col % 4
  if (letter < 0 || letter >= word.length || cx === 3 || row < 0 || row > 4) return false
  return FONT[word[letter]][row][cx] === '1'
}

// ---------- Limousinen-Baukasten ----------
/**
 * Karosserie als Funktion: liefert für einen Punkt (m) das Bauteil oder null.
 * Teile: lower (Unterbau), cabin (Kabine), well (Radhaus innen)
 */
function sedanShape(sp) {
  const hl = sp.L / 2
  const hw = sp.W / 2
  return (xm, ym, zm) => {
    const ax = Math.abs(xm)
    const endDist = hl - Math.abs(zm)
    if (endDist < 0 || ym < sp.clear) return null

    // Grundriss: gerundete Ecken
    let hwPlan = hw
    if (endDist < sp.corner) {
      const c = sp.corner - endDist
      hwPlan = hw - (sp.corner - Math.sqrt(Math.max(0, sp.corner * sp.corner - c * c)))
    }

    // Höhe des Unterbaus: Haube vorn, Kofferraum hinten, Gürtellinie dazwischen
    let top
    if (zm > sp.zA) top = sp.hoodH - sp.noseDrop * smooth(hl - sp.noseLen, hl, zm)
    else if (zm < sp.zC) top = sp.trunkH - sp.tailDrop * smooth(-hl + sp.tailLen, -hl, zm)
    else top = sp.belt
    if (sp.fins && zm < sp.zC && ax > hw - 0.14) top += sp.fins * smooth(sp.zC, -hl + 0.3, zm)

    // Schulter oben und Schweller unten etwas eingezogen
    let hwBody = hwPlan
    if (ym > top - 0.08) hwBody -= VS
    if (ym < sp.clear + 0.1) hwBody -= VS
    // Front- und Heckfläche unten leicht schräg
    if (endDist < 0.12 && ym < sp.clear + 0.16) hwBody -= VS

    if (ym <= top && ax <= hwBody) {
      // Radhäuser
      for (const zw of sp.wheels) {
        const d = Math.hypot(ym - sp.wr, zm - zw)
        if (d < sp.wr + 0.07) return ax > hw - 0.34 ? null : { part: 'well', top }
        if (d < sp.wr + 0.12 && ax > hwBody - 0.06) return { part: 'lower', top, arch: true, hwBody }
      }
      return { part: 'lower', top, hwBody, endDist }
    }

    // Kabine: Frontscheibe und Heckscheibe geneigt, Flanken nach oben eingezogen
    if (ym > sp.belt - 0.01 && ym <= sp.roofH) {
      const k = (ym - sp.belt) / (sp.roofH - sp.belt)
      const zFront = sp.zA + (sp.zRf - sp.zA) * k
      const zRear = sp.zC + (sp.zRr - sp.zC) * k
      let hwCab = hw - sp.cabInset - sp.tumble * k
      if (k > 0.82) hwCab -= ((k - 0.82) / 0.18) * 0.1 // runde Dachkante
      if (zm <= zFront && zm >= zRear && ax <= hwCab) return { part: 'cabin', k, zFront, zRear, hwCab }
    }
    return null
  }
}

function fillModel(model, shape, paint) {
  const { sx, sy, sz } = model
  const cache = new Map()
  const idx = (hex, flags = 0) => {
    const key = hex + flags
    let i = cache.get(key)
    if (i === undefined) cache.set(key, (i = model.pal(hex, flags)))
    return i
  }
  for (let z = 0; z < sz; z++) {
    const zm = (z + 0.5 - sz / 2) * VS
    for (let y = 0; y < sy; y++) {
      const ym = (y + 0.5) * VS
      for (let x = 0; x < sx; x++) {
        const xm = (x + 0.5 - sx / 2) * VS
        const info = shape(xm, ym, zm)
        if (!info) continue
        const c = paint(info, xm, ym, zm)
        if (c) model.set(x, y, z, idx(c[0], c[1] ?? 0))
      }
    }
  }
  return idx
}

/** Quader in Metern (Mittelpunkt, Halbmaße) – Anbauteile */
function addBox(model, idx, cx, cy, cz, hx, hy, hz, hex, flags = 0) {
  const { sx, sz } = model
  const c = idx(hex, flags)
  const x0 = Math.round((cx - hx) / VS + sx / 2)
  const x1 = Math.round((cx + hx) / VS + sx / 2) - 1
  const y0 = Math.round((cy - hy) / VS)
  const y1 = Math.round((cy + hy) / VS) - 1
  const z0 = Math.round((cz - hz) / VS + sz / 2)
  const z1 = Math.round((cz + hz) / VS + sz / 2) - 1
  model.box(x0, y0, z0, x1, y1, z1, c)
}

/** Kugel/Linse in Metern */
function addBall(model, idx, cx, cy, cz, r, hex, flags = 0) {
  const { sx, sz } = model
  model.sphere(cx / VS + sx / 2, cy / VS, cz / VS + sz / 2, r / VS, idx(hex, flags))
}

const GLASS = ['#0b1222', GLOSS]
const GLASS_EDGE = ['#18233d', GLOSS]

// ---------- Streifenwagen ----------
const POLICE = {
  L: 5.3, W: 2.0, clear: 0.22, wr: 0.36, wheels: [1.45, -1.48],
  hoodH: 0.98, trunkH: 1.0, belt: 1.02, noseDrop: 0.12, noseLen: 0.55, tailDrop: 0.06, tailLen: 0.35,
  zA: 0.95, zRf: 0.22, zRr: -0.95, zC: -1.55, roofH: 1.47, cabInset: 0.09, tumble: 0.2, corner: 0.3,
  doors: [0.88, -0.08, -1.05],
}

function policeModels() {
  const sp = POLICE
  const sx = V(sp.W) + 12
  const sy = V(1.75)
  const sz = V(sp.L) + 10
  const body = new VoxelModel(sx, sy, sz)
  const hl = sp.L / 2
  const hw = sp.W / 2
  const BLACK = '#101114'
  const WHITE = '#e9ecf2'
  const TRIM = '#1c1d21'
  const CHROME = ['#b8bec9', METAL]

  const paint = (info, xm, ym, zm) => {
    const ax = Math.abs(xm)
    if (info.part === 'well') return ['#060607']
    if (info.part === 'cabin') {
      const { k, zFront, zRear } = info
      if (k > 0.93) return [WHITE] // Dach weiß
      if (k < 0.07) return [BLACK]
      // Säulen schwarz, sonst getöntes Glas
      if (zm > zFront - 0.08 || zm < zRear + 0.2 || Math.abs(zm - (-0.12)) < 0.06) return [BLACK]
      if (zm > zFront - 0.12 || zm < zRear + 0.24) return GLASS_EDGE
      return GLASS
    }
    // Unterbau
    const side = ax > info.hwBody - 0.06
    const front = info.endDist < 0.07 && zm > 0
    const rear = info.endDist < 0.07 && zm < 0
    if (front) {
      // Scheinwerfer, Blinker, Kühlergrill
      if (ym > 0.62 && ym < 0.8 && ax > 0.42 && ax < 0.86) return ['#fff1cf', GLOW]
      if (ym > 0.5 && ym < 0.6 && ax > 0.6 && ax < 0.86) return ['#ffa834', GLOW]
      if (ym > 0.55 && ym < 0.82 && ax < 0.38) return (Math.round(ym / VS) % 2 ? ['#050506'] : [TRIM])
      return [BLACK]
    }
    if (rear) {
      if (ym > 0.74 && ym < 0.9 && ax > 0.5 && ax < 0.9) return ['#ff1d2b', GLOW]
      if (ym > 0.74 && ym < 0.9 && ax > 0.4 && ax <= 0.5) return ['#f2f2f2', GLOW] // Rückfahrlicht
      if (ym > 0.5 && ym < 0.68 && ax < 0.28) return ['#f4f4f0'] // Kennzeichen
      return [BLACK]
    }
    // Türen weiß, Kotflügel/Haube/Kofferraum schwarz
    const door = zm < sp.doors[0] && zm > sp.doors[2]
    if (side && door) {
      // Griffe
      if (ym > sp.belt - 0.17 && ym < sp.belt - 0.1 && (Math.abs(zm - 0.06) < 0.07 || Math.abs(zm + 0.92) < 0.07)) return ['#2a2b30']
      // Stern (gold) vorn an der Tür
      const sxm = (zm - 0.6) / VS
      const sym = (ym - 0.78) / VS
      const r = Math.hypot(sxm, sym)
      const ang = Math.atan2(sym, sxm)
      const star = 2.2 + 1.6 * Math.max(0, Math.cos(ang * 5 + Math.PI / 2))
      if (r < star) return ['#e6b628', METAL]
      // POLICE (an beiden Seiten von hinten nach vorn bzw. vorn nach hinten lesbar)
      const col = Math.round(((xm < 0 ? 1 : -1) * (zm + 0.12)) / VS + 11.5)
      const row = Math.round((0.62 - ym) / VS)
      if (wordPixel('POLICE', col, row)) return ['#0b0b0d']
      // Türfugen (unter der Schrift)
      for (const zd of sp.doors) if (Math.abs(zm - zd) < VS * 0.6 && ym < sp.belt - 0.02) return ['#3a3c42']
      return [WHITE]
    }
    if (info.arch) return [TRIM]
    // Schwarzer Schweller unten
    if (ym < sp.clear + 0.1) return [TRIM]
    return [BLACK]
  }
  const idx = fillModel(body, sedanShape(sp), paint)

  // Stoßstangen, Rammschutz, Spiegel, Suchscheinwerfer, Antenne, Auspuff
  addBox(body, idx, 0, 0.38, hl + 0.03, 0.96, 0.1, 0.06, '#18191c')
  addBox(body, idx, 0, 0.38, -hl - 0.03, 0.96, 0.1, 0.06, '#18191c')
  addBox(body, idx, 0, 0.36, hl + 0.2, 0.5, 0.06, 0.04, '#0d0d0f') // Rammschutz unten
  addBox(body, idx, 0, 0.74, hl + 0.2, 0.5, 0.05, 0.04, '#0d0d0f') // … oben
  for (const x of [-0.46, -0.16, 0.16, 0.46]) addBox(body, idx, x, 0.55, hl + 0.2, 0.04, 0.24, 0.04, '#0d0d0f')
  addBox(body, idx, 0, 0.47, hl + 0.11, 0.18, 0.08, 0.04, '#f4f4f0') // Kennzeichen vorn
  for (const s of [1, -1]) {
    addBox(body, idx, s * (hw + 0.06), sp.belt + 0.08, sp.zA - 0.12, 0.08, 0.06, 0.09, BLACK) // Spiegel
    addBox(body, idx, s * (hw - 0.5), 0.3, -hl - 0.05, 0.06, 0.04, 0.06, '#2b2c30') // Auspuff
  }
  addBox(body, idx, hw - 0.02, sp.belt + 0.16, sp.zA - 0.18, 0.06, 0.06, 0.1, ...CHROME) // Suchscheinwerfer (Fahrerseite)
  addBox(body, idx, hw - 0.04, sp.belt + 0.16, sp.zA - 0.07, 0.05, 0.05, 0.02, '#fffbe8', GLOW)
  addBox(body, idx, -0.3, sp.trunkH + 0.18, -hl + 0.45, 0.012, 0.18, 0.012, '#1a1a1a') // Antenne

  // Lichtbalken: Sockel im Auto, Linsen als eigene Modelle (blinken getrennt)
  const barZ = (sp.zRf + sp.zRr) / 2
  addBox(body, idx, 0, sp.roofH + 0.03, barZ, 0.66, 0.03, 0.15, '#26272c')
  addBox(body, idx, 0, sp.roofH + 0.1, barZ, 0.08, 0.05, 0.13, '#d8dde6', GLOW) // Mitte: weißes Arbeitslicht
  const red = new VoxelModel(sx, sy, sz)
  const blue = new VoxelModel(sx, sy, sz)
  const ri = (hex, f) => red.pal(hex, f)
  const bi = (hex, f) => blue.pal(hex, f)
  // rot links (Fahrerseite, +x), blau rechts
  addBox(red, ri, 0.37, sp.roofH + 0.1, barZ, 0.28, 0.05, 0.13, '#ff1428', GLOW)
  addBox(blue, bi, -0.37, sp.roofH + 0.1, barZ, 0.28, 0.05, 0.13, '#1e5bff', GLOW)
  return { body, red, blue, spec: sp }
}

// ---------- Gangster-Lowrider ----------
const GANGSTER = {
  L: 5.45, W: 2.0, clear: 0.12, wr: 0.34, wheels: [1.55, -1.5],
  hoodH: 0.86, trunkH: 0.9, belt: 0.9, noseDrop: 0.08, noseLen: 0.4, tailDrop: 0.02, tailLen: 0.25,
  zA: 0.75, zRf: 0.0, zRr: -1.05, zC: -1.6, roofH: 1.3, cabInset: 0.12, tumble: 0.18, corner: 0.25, fins: 0.05,
}

function gangsterModels() {
  const sp = GANGSTER
  const sx = V(sp.W) + 12
  const sy = V(1.5)
  const sz = V(sp.L) + 10
  const body = new VoxelModel(sx, sy, sz)
  const hl = sp.L / 2
  const hw = sp.W / 2
  const PAINT = ['#4a1468', METAL]
  const PAINT_DARK = ['#300c45', METAL]
  const PAINT_HI = ['#6c2290', METAL]
  const CHROME = ['#cfd5df', METAL]
  const GOLD = ['#e7b53a', METAL]

  const paint = (info, xm, ym, zm) => {
    const ax = Math.abs(xm)
    if (info.part === 'well') return ['#060607']
    if (info.part === 'cabin') {
      const { k, zFront, zRear } = info
      if (k > 0.93) return PAINT_DARK // Dach etwas dunkler
      if (k < 0.08) return CHROME // Chromleiste um die Scheiben
      if (zm > zFront - 0.07 || zm < zRear + 0.26) return PAINT // A- und breite C-Säule, keine B-Säule
      return GLASS
    }
    const side = ax > info.hwBody - 0.06
    const front = info.endDist < 0.07 && zm > 0
    const rear = info.endDist < 0.07 && zm < 0
    if (front) {
      // Doppelscheinwerfer rund, Chromgrill dazwischen
      for (const lx of [0.56, 0.8]) if (Math.hypot(ax - lx, ym - 0.66) < 0.085) return ['#fff2d2', GLOW]
      if (ym > 0.5 && ym < 0.78 && ax < 0.45) return Math.round(ym / VS) % 2 ? CHROME : ['#0a0a0c']
      return PAINT
    }
    if (rear) {
      // je drei runde Rückleuchten
      for (const lx of [0.36, 0.6, 0.84]) if (Math.hypot(ax - lx, ym - 0.72) < 0.075) return ['#ff1424', GLOW]
      if (ym > 0.48 && ym < 0.62 && ax < 0.26) return ['#f2efe2'] // Kennzeichen
      return PAINT
    }
    if (side) {
      if (Math.abs(ym - 0.62) < 0.03) return CHROME // Zierleiste über die ganze Länge
      if (Math.abs(ym - (info.top - 0.06)) < 0.02) return GOLD // Goldlinie unter der Gürtellinie
      if (ym < sp.clear + 0.09) return CHROME // Chrom-Schweller
      if (ym > 0.66 && ym < info.top - 0.09) return PAINT_HI // Licht auf der Flanke
      if (Math.abs(zm - 0.68) < VS * 0.6 && ym > 0.2 && ym < sp.belt - 0.02) return PAINT_DARK // Türfuge vorn
      if (Math.abs(zm + 0.5) < VS * 0.6 && ym > 0.2 && ym < sp.belt - 0.02) return PAINT_DARK // Türfuge hinten
      if (ym > sp.belt - 0.17 && ym < sp.belt - 0.11 && Math.abs(zm + 0.38) < 0.07) return CHROME // Griff
    }
    if (info.arch) return CHROME
    return PAINT
  }
  const idx = fillModel(body, sedanShape(sp), paint)

  // Chrom-Stoßstangen, Spiegel, Doppelauspuff, Kennzeichen vorn
  addBox(body, idx, 0, 0.34, hl + 0.04, 0.98, 0.07, 0.06, ...CHROME)
  addBox(body, idx, 0, 0.36, -hl - 0.04, 0.98, 0.07, 0.06, ...CHROME)
  addBox(body, idx, 0, 0.46, hl + 0.08, 0.17, 0.07, 0.03, '#f2efe2')
  for (const s of [1, -1]) {
    addBox(body, idx, s * (hw + 0.05), sp.belt + 0.07, sp.zA - 0.1, 0.06, 0.05, 0.08, ...CHROME)
    addBall(body, idx, s * 0.55, 0.24, -hl - 0.06, 0.055, '#9aa1ab', METAL)
  }
  return { body, spec: sp }
}

// ---------- Räder ----------
function wheelModel(r, w, style) {
  const n = V(r) * 2 + 2
  const wv = V(w)
  const m = new VoxelModel(wv, n, n, { origin: [wv / 2, n / 2, n / 2] })
  const tire = m.pal('#141416')
  const tread = m.pal('#0b0b0c')
  const c = n / 2
  const rV = r / VS
  for (let x = 0; x < wv; x++)
    for (let y = 0; y < n; y++)
      for (let z = 0; z < n; z++) {
        const dy = y + 0.5 - c
        const dz = z + 0.5 - c
        const d = Math.hypot(dy, dz)
        if (d > rV) continue
        const outer = x === 0 || x === wv - 1 // Außenseiten (Felge sichtbar)
        let col = d > rV - 1 ? ((Math.atan2(dy, dz) * 8) | 0) % 2 ? tread : tire : tire
        if (outer && d < rV - 1.6) {
          const rim = d / (rV - 1.6)
          if (style === 'gangster') {
            if (rim > 0.78) col = m.pal('#f3f1e8') // Weißwand
            else if (rim > 0.68) col = m.pal('#141416')
            else if (rim > 0.6) col = m.pal('#cfd5df', METAL)
            else if (rim < 0.22) col = m.pal('#dfe4ec', METAL) // Zentralverschluss
            else col = ((Math.atan2(dy, dz) * 4.5 + rim * 3) | 0) % 2 ? m.pal('#e7b53a', METAL) : m.pal('#2a2112')
          } else {
            if (rim > 0.74) col = tire
            else if (rim < 0.4) col = m.pal('#c2c7cf', METAL) // Radkappe
            else col = Math.abs(((Math.atan2(dy, dz) * 2.5) % 1)) < 0.25 ? m.pal('#26272b') : m.pal('#141518', METAL)
          }
        }
        m.set(x, y, z, col)
      }
  return m
}

// ---------- Sammelobjekte ----------
/** Münze: goldene Scheibe (stehend, dreht sich um die Hochachse) mit erhabenem Stern, leuchtet */
function coinModel() {
  const r = V(0.42)
  const n = r * 2 + 2
  const th = 3
  const m = new VoxelModel(n, n, th + 2, { origin: [n / 2, n / 2, (th + 2) / 2] })
  const rim = m.pal('#d9921c', GLOW)
  const face = m.pal('#ffcf3d', GLOW)
  const star = m.pal('#fff1a8', GLOW)
  const c = n / 2
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++) {
      const dx = x + 0.5 - c
      const dy = y + 0.5 - c
      const d = Math.hypot(dx, dy)
      if (d > r) continue
      const ang = Math.atan2(dy, dx)
      const starR = (2.6 + 2.6 * Math.max(0, Math.cos(ang * 5 - Math.PI / 2))) * (r / 9)
      for (let z = 1; z <= th; z++) m.set(x, y, z, d > r - 1.2 ? rim : face)
      if (d < starR) {
        m.set(x, y, 0, star)
        m.set(x, y, th + 1, star)
      }
    }
  return m
}

/** Medikoffer: weißer Koffer mit rotem Kreuz auf allen Seiten und Griff */
function healthModel() {
  const sx = V(0.7)
  const sy = V(0.52)
  const sz = V(0.5)
  const m = new VoxelModel(sx, sy + 3, sz, { origin: [sx / 2, 0, sz / 2] })
  const white = m.pal('#eef2f6')
  const edge = m.pal('#b9c2cc')
  const cross = m.pal('#ff2236', GLOW)
  const handle = m.pal('#2a2c33')
  const inCross = (a, b, A, B) => {
    const ca = Math.abs(a + 0.5 - A / 2)
    const cb = Math.abs(b + 0.5 - B / 2)
    const w = Math.min(A, B) * 0.12
    const l = Math.min(A, B) * 0.36
    return (ca < w && cb < l) || (cb < w && ca < l)
  }
  for (let x = 0; x < sx; x++)
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < sz; z++) {
        const shell = x === 0 || x === sx - 1 || y === sy - 1 || z === 0 || z === sz - 1
        let c = y === Math.round(sy * 0.62) ? edge : white
        if (shell) {
          if ((z === 0 || z === sz - 1) && inCross(x, y, sx, sy)) c = cross
          if ((x === 0 || x === sx - 1) && inCross(z, y, sz, sy)) c = cross
          if (y === sy - 1 && inCross(x, z, sx, sz)) c = cross
        }
        m.set(x, y, z, c)
      }
  // Griff
  const hx0 = Math.round(sx * 0.32)
  const hx1 = Math.round(sx * 0.68)
  const hz = Math.floor(sz / 2)
  m.box(hx0, sy, hz, hx0, sy + 2, hz, handle)
  m.box(hx1, sy, hz, hx1, sy + 2, hz, handle)
  m.box(hx0, sy + 2, hz, hx1, sy + 2, hz, handle)
  return m
}

// ---------- three.js ----------
let cache = null

function geometryOf(group) {
  if (!group) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(group.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(group.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(group.color, 3))
  g.setIndex(new THREE.BufferAttribute(group.index, 1))
  g.computeBoundingSphere()
  return g
}

const meshOf = (model) => {
  const r = meshModel(model, VS)
  return { solid: geometryOf(r.solid), glow: geometryOf(r.glow) }
}

/** Geometrien einmal bauen (dauert einen Moment) und für jedes weitere Öffnen behalten */
export function carGeometries() {
  if (cache) return cache
  const p = policeModels()
  const g = gangsterModels()
  cache = {
    police: { body: meshOf(p.body), red: meshOf(p.red), blue: meshOf(p.blue), spec: p.spec, wheel: meshOf(wheelModel(p.spec.wr, 0.26, 'police')) },
    gangster: { body: meshOf(g.body), spec: g.spec, wheel: meshOf(wheelModel(g.spec.wr, 0.24, 'gangster')) },
    coin: meshOf(coinModel()),
    health: meshOf(healthModel()),
  }
  return cache
}

/**
 * Materialien. Die Szene gibt Bildschirmfarben (sRGB) aus – srgbOut ist die GLSL-Zeile dafür.
 * Lack: Licht von der Sonne (vorn oben), Himmel/Boden-Umgebung im Neon-Ton, Glanzkante.
 */
export function carMaterials(srgbOut, fog) {
  const solid = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { uFog: { value: fog }, uDamage: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vDepth;
      void main() {
        vColor = color;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * world;
        vView = normalize(cameraPosition - world.xyz);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFog;
      uniform float uDamage; // 0 heil … 1 Wrack (verrußt)
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vDepth;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 sun = normalize(vec3(0.0, 0.45, -1.0));
        float diff = max(dot(n, sun), 0.0);
        vec3 sky = mix(vec3(0.16, 0.08, 0.32), vec3(0.32, 0.22, 0.6), n.y * 0.5 + 0.5); // Umgebung lila/blau
        vec3 lit = vColor * (sky * 1.4 + vec3(1.0, 0.6, 0.45) * diff * 1.1);
        // Glanzkante (Neon vom Himmel) und Reflex der Sonne
        float rim = pow(1.0 - max(dot(n, vView), 0.0), 3.0);
        vec3 h = normalize(sun + vView);
        float spec = pow(max(dot(n, h), 0.0), 48.0);
        lit += (vec3(1.0, 0.35, 0.8) * rim * 0.35 + vec3(1.0, 0.75, 0.55) * spec * 0.6) * (1.0 - uDamage * 0.8);
        lit = mix(lit, lit * vec3(0.28, 0.24, 0.26), uDamage);
        lit = mix(lit, uFog, smoothstep(40.0, 300.0, vDepth));
        gl_FragColor = vec4(lit, 1.0);
        ${srgbOut}
      }
    `,
  })
  const glow = () =>
    new THREE.ShaderMaterial({
      vertexColors: true,
      uniforms: { uIntensity: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          vColor = color;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor * (0.25 + 2.2 * uIntensity), 1.0);
          ${srgbOut}
        }
      `,
    })
  return { solid, glow }
}

/** Lichtfleck auf dem Boden (Scheinwerfer, Blaulicht) */
export function lightPoolMaterial(srgbOut) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float g = pow(max(1.0 - length(vUv), 0.0), 2.0) * uIntensity;
        gl_FragColor = vec4(uColor, g);
        ${srgbOut}
      }
    `,
  })
}
