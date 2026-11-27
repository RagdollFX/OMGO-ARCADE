// Fahrzeuge in Detailstufe 2 (1/32 m), aus einem Seitenprofil je Typ voxelisiert:
//   Unterbau (Motorhaube, Gürtellinie, Kofferraum) + Kabine (Frontscheibe, Dach, Heckscheibe) mit eingezogenen
//   Flanken, abgerundeten Ecken, Radhäusern, Scheinwerfern, Rückleuchten, Kühlergrill, Kennzeichen, Türfugen,
//   Griffen, Spiegeln und typischen Anbauten (Spoiler, Dachreling, Schiebetür).
// Lack ist ein Palettentausch: das Volumen eines Typs wird einmal gebaut, je Farbe nur die Palette ersetzt.
// Modell-Achsen wie OMGO RACING: +z vorn, +y oben, +x links. Ursprung = Mitte der Grundfläche (Boden).
import { VoxelModel, GLOSS, METAL, GLOW, FLAME } from '../../omgo-farm/voxel/model.js'
import { shade } from '../../omgo-farm/voxel/colors.js'
import { FINE } from '../shared/config.js'
import { PAINTS } from '../shared/vehicles.js'

const V = (m) => Math.round(m / FINE)

/** Seitenprofile (Meter, t = 0 Heck … 1 Front) */
export const BODY = {
  compact: {
    L: 3.9,
    W: 1.72,
    clear: 0.16,
    wb: 2.45,
    nose: 0.78,
    belt: 0.9,
    tail: 0.9,
    cabin: [0.05, 0.68],
    roof: [0.13, 0.52],
    top: 1.45,
    bumper: '#2a2b2e',
    hatch: true,
  },
  sedan: {
    L: 4.7,
    W: 1.84,
    clear: 0.17,
    wb: 2.8,
    nose: 0.78,
    belt: 0.94,
    tail: 0.9,
    cabin: [0.2, 0.72],
    roof: [0.36, 0.6],
    top: 1.42,
    bumper: null,
  },
  sports: {
    L: 4.5,
    W: 1.92,
    clear: 0.11,
    wb: 2.65,
    nose: 0.55,
    belt: 0.74,
    tail: 0.76,
    cabin: [0.27, 0.66],
    roof: [0.39, 0.53],
    top: 1.16,
    bumper: null,
    spoiler: true,
  },
  suv: {
    L: 4.8,
    W: 1.96,
    clear: 0.27,
    wb: 2.85,
    nose: 1.0,
    belt: 1.12,
    tail: 1.1,
    cabin: [0.06, 0.7],
    roof: [0.11, 0.6],
    top: 1.8,
    bumper: '#2a2b2e',
    rails: true,
  },
  van: {
    L: 5.2,
    W: 2.0,
    clear: 0.2,
    wb: 3.2,
    nose: 0.95,
    belt: 1.06,
    tail: 1.06,
    cabin: [0.02, 0.82],
    roof: [0.04, 0.74],
    top: 2.14,
    bumper: '#2a2b2e',
    cargo: true,
  },
  // Luxuslimousine: lang, flach, langer Vorderwagen, Chromleisten
  luxury: {
    L: 5.1,
    W: 1.96,
    clear: 0.15,
    wb: 3.1,
    nose: 0.8,
    belt: 0.95,
    tail: 0.92,
    cabin: [0.22, 0.68],
    roof: [0.34, 0.58],
    top: 1.44,
    bumper: null,
    chrome: true,
  },
  // Lieferwagen: kurzes Fahrerhaus, hoher Kofferaufbau
  delivery: {
    L: 5.8,
    W: 2.1,
    clear: 0.24,
    wb: 3.5,
    nose: 1.05,
    belt: 1.12,
    tail: 1.1,
    cabin: [0.02, 0.84],
    roof: [0.02, 0.7],
    top: 2.6,
    bumper: '#2a2b2e',
    cargo: true,
    box: true,
  },
  // Streifenwagen: Limousinen-Profil, schwarz-weiße Lackierung, Lichtbalken auf dem Dach
  police: {
    L: 4.7,
    W: 1.84,
    clear: 0.17,
    wb: 2.8,
    nose: 0.78,
    belt: 0.94,
    tail: 0.9,
    cabin: [0.2, 0.72],
    roof: [0.36, 0.6],
    top: 1.42,
    bumper: '#1b1c20',
    police: true,
  },
}
export const WHEEL = { r: 11, w: 8 } // Voxel

/** Radpositionen (Voxel, relativ zum Ursprung) */
export function wheelPositions(type) {
  const T = BODY[type]
  const hw = V(T.W) / 2
  const x = hw - WHEEL.w / 2 - 1
  const zf = V(T.wb / 2) + V(0.05)
  const zr = -V(T.wb / 2) + V(0.05)
  const y = WHEEL.r + 0.5 // Reifen steht genau auf dem Boden
  return [
    [x, y, zf, true],
    [-x, y, zf, true],
    [x, y, zr, false],
    [-x, y, zr, false],
  ]
}

const lerp = (a, b, t) => a + (b - a) * t

function profile(T, t) {
  const [c0, c1] = T.cabin
  const [r0, r1] = T.roof
  let low
  if (t < 0.04) low = lerp(T.tail - 0.12, T.tail, t / 0.04)
  else if (t < c0) low = T.tail
  else if (t <= c1) low = lerp(T.tail, T.belt, Math.min(1, (t - c0) / 0.06))
  else low = lerp(T.belt, T.nose, Math.pow((t - c1) / (1 - c1), 1.3))
  if (t > 0.97) low -= (t - 0.97) * 3
  let cab = 0
  if (t >= c0 && t < r0)
    cab = lerp(low, T.top, Math.pow((t - c0) / (r0 - c0), T.hatch || T.cargo ? 0.35 : 0.8))
  else if (t >= r0 && t <= r1) cab = T.top
  else if (t > r1 && t <= c1) cab = lerp(T.top, low, Math.pow((t - r1) / (c1 - r1), 1.15))
  return { low, cab }
}

const cache = new Map()

/** Volumen eines Typs (Lack als Platzhalterfarbe '#ff00ff' … wird später getauscht) */
function bodyModel(type) {
  if (cache.has(type)) return cache.get(type)
  const T = BODY[type]
  const L = V(T.L)
  const W = V(T.W)
  const H = V(T.top) + 4
  const m = new VoxelModel(W, H, L, { origin: [W / 2, 0, L / 2] })
  const paint = m.pal('#ff00ff', GLOSS)
  const paintD = m.pal('#ff00fe', GLOSS)
  const glass = m.pal('#1a2128', GLOW)
  const black = m.pal('#18191b')
  const trim = m.pal('#c9ccd0', METAL)
  const bump = T.bumper ? m.pal(T.bumper) : paint
  const liner = m.pal('#0f1012')
  const head = m.pal('#fff2d6', FLAME)
  const tail = m.pal('#ff2a24', FLAME)
  const amber = m.pal('#ff9a1f', FLAME)
  const plate = m.pal('#e6e4dd')
  const grille = m.pal('#141517', METAL)
  const hw = W / 2
  const clear = V(T.clear)
  const rc = 7
  const wheels = wheelPositions(type)
  const [c0, c1] = T.cabin
  // Säulen (z-Bereiche in t)
  const pillarB = lerp(c0, c1, T.cargo ? 0.78 : 0.48)
  for (let z = 0; z < L; z++) {
    const t = (z + 0.5) / L
    const { low, cab } = profile(T, t)
    const yLow = V(low)
    const yCab = cab ? V(cab) : 0
    // Grundriss abrunden
    const dz = Math.min(z, L - 1 - z)
    const cornerIn = dz < rc ? rc - Math.sqrt(Math.max(0, rc * rc - (rc - dz) ** 2)) : 0
    for (let y = clear; y < Math.max(yLow, yCab); y++) {
      const inCab = y >= yLow
      let half = hw - cornerIn
      if (!inCab) {
        if (y >= yLow - 2) half -= 1
        if (y < clear + 2) half -= 1
      } else half = hw - 3 - Math.floor((y - yLow) * 0.28) - (dz < 10 ? 1 : 0)
      for (let x = 0; x < W; x++) {
        const cx = x + 0.5 - hw
        if (Math.abs(cx) > half) continue
        let c = paint
        if (!inCab) {
          if (y < clear + 4) c = y < clear + 2 ? black : paintD
          if ((z < 3 || z > L - 4) && y < clear + 7) c = bump
        } else {
          const roofSkin = y >= yCab - 2
          const pillar =
            Math.abs(t - pillarB) < 0.018 || // B-Säule
            (t < c0 + 0.03 && !T.hatch && !T.cargo) || // C-Säule
            (T.cargo && t < lerp(c0, c1, 0.7) && Math.abs(cx) > half - 2) // Laderaum ohne Seitenfenster
          c = roofSkin ? paint : pillar ? (Math.abs(t - pillarB) < 0.018 ? black : paint) : glass
          if (y === yLow && !roofSkin) c = trim // Fensterleiste
        }
        m.set(x, y, z, c)
      }
    }
  }
  // Radhäuser ausschneiden, Innenseite dunkel
  for (const [wx, wy, wz] of wheels) {
    const R = WHEEL.r + 2
    const xo = hw + wx
    for (let z = Math.floor(wz + L / 2 - R - 1); z <= wz + L / 2 + R + 1; z++)
      for (let y = 0; y <= wy + R + 1; y++) {
        const d = Math.hypot(z + 0.5 - (wz + L / 2), y + 0.5 - wy)
        if (d > R + 0.5) continue
        for (let x = 0; x < W; x++) {
          const cx = x + 0.5 - xo
          if (Math.abs(cx) > WHEEL.w / 2 + 2) continue
          if (!m.get(x, y, z)) continue
          m.set(x, y, z, d > R - 0.6 && Math.abs(cx) < WHEEL.w / 2 + 1 ? liner : 0)
        }
      }
  }
  // Front: Scheinwerfer, Grill, Kennzeichen, Blinker
  const frontAt = (x, y) => m.front(x, y)
  const setFront = (x0, x1, y0, y1, c) => {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const z = frontAt(x, y)
        if (z > L * 0.7) m.set(x, y, z, c)
      }
  }
  const setRear = (x0, x1, y0, y1, c) => {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = 0; z < L * 0.3; z++)
          if (m.get(x, y, z)) {
            m.set(x, y, z, c)
            break
          }
  }
  const nose = V(T.nose)
  const tailY = V(T.tail)
  const lw = T.cargo ? 9 : 8
  setFront(2, 2 + lw, nose - 6, nose - 3, head)
  setFront(W - 3 - lw, W - 3, nose - 6, nose - 3, head)
  setFront(2, 3, nose - 8, nose - 7, amber)
  setFront(W - 4, W - 3, nose - 8, nose - 7, amber)
  setFront(Math.floor(hw) - 8, Math.floor(hw) + 7, nose - 9, nose - 4, grille)
  setFront(Math.floor(hw) - 5, Math.floor(hw) + 4, clear + 3, clear + 6, plate)
  setRear(2, 9, tailY - 7, tailY - 3, tail)
  setRear(W - 10, W - 3, tailY - 7, tailY - 3, tail)
  setRear(Math.floor(hw) - 5, Math.floor(hw) + 4, clear + 6, clear + 10, plate)
  // Türfugen und Griffe an beiden Seiten
  const doors = T.cargo
    ? [lerp(c0, c1, 0.78), lerp(c0, c1, 0.98), lerp(c0, c1, 0.35)]
    : [lerp(c0, c1, 0.92), pillarB, T.hatch ? lerp(c0, c1, 0.15) : lerp(c0, c1, 0.08)]
  for (const t of doors) {
    const z = Math.round(t * L)
    for (let y = clear + 4; y < V(profile(T, t).low); y++)
      for (const x of [0, 1, W - 2, W - 1])
        if (m.get(x, y, z) && (x <= 1 ? !m.get(x - 1, y, z) : !m.get(x + 1, y, z)))
          m.set(x, y, z, black)
  }
  for (const t of [lerp(c0, c1, 0.62), lerp(c0, c1, 0.3)]) {
    const z = Math.round(t * L) - 3
    const y = V(T.belt) - 4
    for (let x = 0; x < W; x++) {
      if (m.get(x, y, z)) {
        m.set(x, y, z, trim).set(x, y, z + 1, trim)
        break
      }
    }
    for (let x = W - 1; x >= 0; x--) {
      if (m.get(x, y, z)) {
        m.set(x, y, z, trim).set(x, y, z + 1, trim)
        break
      }
    }
  }
  // Spiegel am Fuß der Frontscheibe
  {
    const z = Math.round(c1 * L) - 4
    const y = V(T.belt) + 2
    m.box(0, y, z, 2, y + 3, z + 2, paint)
    m.box(W - 3, y, z, W - 1, y + 3, z + 2, paint)
  }
  if (T.spoiler) {
    const y = V(T.tail)
    m.box(6, y, 2, 7, y + 4, 4, black)
    m.box(W - 8, y, 2, W - 7, y + 4, 4, black)
    m.box(3, y + 5, 0, W - 4, y + 6, 6, paint)
  }
  if (T.rails) {
    const y = V(T.top)
    const [r0, r1] = T.roof
    for (let z = Math.round(r0 * L) + 2; z < Math.round(r1 * L) - 2; z++) {
      m.set(Math.floor(hw - 14), y, z, trim)
      m.set(Math.floor(hw + 13), y, z, trim)
    }
  }
  if (T.chrome) {
    // Chromleiste unter den Fenstern und an den Schwellern
    for (let z = 4; z < L - 4; z++)
      for (const x of [0, 1, W - 2, W - 1]) {
        for (const y of [V(T.belt) - 1, clear + 4]) {
          const c = m.get(x, y, z)
          if ((c === paint || c === paintD) && (x <= 1 ? !m.get(x - 1, y, z) : !m.get(x + 1, y, z)))
            m.set(x, y, z, trim)
        }
      }
  }
  if (T.box) {
    // Kofferaufbau hell und ohne Fenster, Trennfuge zum Fahrerhaus
    const boxC = m.pal('#e8e6df')
    const zEnd = Math.round(lerp(T.cabin[0], T.cabin[1], 0.7) * L)
    for (let z = 0; z < zEnd; z++)
      for (let y = clear + 2; y < H; y++)
        for (let x = 0; x < W; x++) {
          const c = m.get(x, y, z)
          if (c && c !== tail && c !== plate && c !== liner && c !== black)
            m.set(x, y, z, z === zEnd - 1 ? black : boxC)
        }
  }
  if (T.police) {
    // Türen und Dach weiß, Lichtbalken (die Blinklichter setzt die Darstellung darüber)
    const white = m.pal('#ecebe6', GLOSS)
    const z0 = Math.round(lerp(c0, c1, 0.1) * L)
    const z1 = Math.round(lerp(c0, c1, 0.9) * L)
    for (let z = z0; z <= z1; z++)
      for (let y = clear + 4; y < V(T.belt); y++)
        for (let x = 0; x < W; x++) {
          const c = m.get(x, y, z)
          if ((c === paint || c === paintD) && (!m.get(x - 1, y, z) || !m.get(x + 1, y, z)))
            m.set(x, y, z, white)
        }
    const yTop = V(T.top)
    for (let z = Math.round(T.roof[0] * L); z <= Math.round(T.roof[1] * L); z++)
      for (let x = 0; x < W; x++) if (m.get(x, yTop - 1, z) === paint) m.set(x, yTop - 1, z, white)
    const zm = Math.round(((T.roof[0] + T.roof[1]) / 2) * L)
    const red = m.pal('#a3161c', GLOSS)
    const blue = m.pal('#1c3aa3', GLOSS)
    m.box(Math.floor(hw) - 11, yTop, zm - 2, Math.floor(hw) - 2, yTop + 1, zm + 2, red)
    m.box(Math.floor(hw) - 1, yTop, zm - 2, Math.floor(hw), yTop + 1, zm + 2, black)
    m.box(Math.floor(hw) + 1, yTop, zm - 2, Math.floor(hw) + 10, yTop + 1, zm + 2, blue)
  }
  cache.set(type, m)
  return m
}

/** Lack einsetzen: Kopie mit getauschter Palette */
function painted(type, paintIndex) {
  const base = bodyModel(type)
  const hex = PAINTS[paintIndex] ?? PAINTS[0]
  const m = new VoxelModel(base.sx, base.sy, base.sz, { origin: base.origin })
  m.data.set(base.data)
  m.palette = base.palette.map((p) => (p ? { ...p } : null))
  m.paletteKey = new Map(base.paletteKey)
  for (const p of m.palette) {
    if (!p) continue
    if (p.hex === '#ff00ff') p.hex = hex
    else if (p.hex === '#ff00fe') p.hex = shade(hex, 0.78)
  }
  return m
}

/** Rad: Reifen mit Profil, Felge mit fünf Speichen, Nabe. Ursprung = Radmitte. */
export function wheelModel(style = 0) {
  const { r, w } = WHEEL
  const m = new VoxelModel(w, r * 2 + 1, r * 2 + 1, { origin: [w / 2, r + 0.5, r + 0.5] })
  const tire = m.pal('#19191b')
  const side = m.pal('#232326')
  const rim = m.pal(style === 1 ? '#2a2b2e' : '#b7bcc2', METAL)
  const rimD = m.pal('#6f747a', METAL)
  const hub = m.pal('#d9dce0', METAL)
  m.cylinderAxis('x', 0, w - 1, r + 0.5, r + 0.5, r, (x, y, z, t, d) => {
    const ang = Math.atan2(y - r, z - r)
    if (d > 0.72) return (x === 0 || x === w - 1) && d < 0.9 ? side : tire
    if (x > 1 && x < w - 2) return rimD
    if (d < 0.2) return hub
    const spoke = ((ang / (Math.PI * 2)) * 5 + 5) % 1
    return spoke < 0.34 ? rim : d > 0.62 ? rim : rimD
  })
  return m
}

/** Rig eines fahrbaren Autos: Karosserie + vier Räder (eigene Teile für Federung, Lenkung, Raddrehung) */
export function buildVehicle(type, paint) {
  const body = painted(type, paint)
  const parts = { body: { model: body, pos: [0, 0, 0] } }
  wheelPositions(type).forEach(([x, y, z], n) => {
    parts[`wheel${n}`] = {
      model: wheelModel(type === 'sports' ? 1 : 0),
      pos: [x, y, z],
      parent: 'body',
    }
  })
  return {
    parts,
    meta: {
      type,
      wheels: wheelPositions(type).map(([x, y, z, front]) => ({
        x: x * FINE,
        y: y * FINE,
        z: z * FINE,
        front,
      })),
    },
  }
}

/** Geparktes Auto als ein einziges Modell (Räder eingesetzt) – für Instancing */
export function buildStaticVehicle(type, paint) {
  const body = painted(type, paint)
  const wheel = wheelModel(type === 'sports' ? 1 : 0)
  for (const [x, y, z] of wheelPositions(type)) {
    const ox = Math.round(x + body.origin[0] - wheel.origin[0])
    const oy = Math.round(y - wheel.origin[1])
    const oz = Math.round(z + body.origin[2] - wheel.origin[2])
    body.stamp(wheel, ox, oy, oz)
  }
  return body
}
