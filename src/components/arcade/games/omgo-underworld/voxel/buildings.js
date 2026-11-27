// Gebäude: Grundlagen, Wohngebäude und die vereinfachte Fernansicht (LOD 1).
//
// Jedes Gebäude ist eine Funktion (brush, b) des Beschreibungsobjekts aus shared/lots.js. Alle Maße liegen auf dem
// 1/16-m-Raster; Zufallsdetails (beleuchtete Fenster, Klimageräte …) kommen aus dem Seed des Gebäudes.
//   apartment  Wohnblock (Ziegel/Beton): Lochfassade, Feuertreppen, Balkone, Klimageräte, Wassertank auf dem Dach
//   house      Einfamilienhaus: Holzverkleidung, Fensterläden, Veranda, Garage, Satteldach in Voxelstufen
//   villa      Moderne Villa: zwei versetzte Kuben, raumhohe Verglasung, Holzpaneele, auskragendes Dach
//   shed       Schuppen/Scheune am Stadtrand
import { createRng } from '../../omgo-farm/shared/rng.js'
import { shade } from '../../omgo-farm/voxel/colors.js'
import { sideFrame, L_IN, L_DOWN, NY, PY } from './brush.js'
import {
  M,
  window,
  punched,
  band,
  parapet,
  roofClutter,
  neonSign,
  fireEscape,
  glassMat,
  wallCut,
} from './facade.js'
import { SIDES } from '../shared/geometry.js'

export const FRONT_SIDES = SIDES

/** Gemeinsame Vorbereitung: Kanten in Voxeln, Zufall, Seitenrahmen */
export function setup(brush, b) {
  const X0 = M(b.x0)
  const Z0 = M(b.z0)
  const X1 = M(b.x1)
  const Z1 = M(b.z1)
  const Y0 = M(b.y0)
  const rng = createRng(b.seed)
  const frames = {}
  const frame = (side) => (frames[side] ??= sideFrame(brush, X0, Z0, X1, Z1, side))
  const gH = M(b.groundH)
  const fH = M(b.floorH)
  const top = Y0 + gH + (b.floors - 1) * fH
  return { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top }
}

/** Beginn (u, Voxel) des Felds k bei Feldbreite bay */
export function bayStart(F, bay, k) {
  const n = Math.max(1, Math.floor(F.len / bay))
  return Math.floor((F.len - n * bay) / 2) + k * bay
}

/** Feld (bay) einer Seite, in dem die Tür liegt */
export function doorBay(F, bay, u) {
  const n = Math.max(1, Math.floor(F.len / bay))
  const off = Math.floor((F.len - n * bay) / 2)
  return Math.max(0, Math.min(n - 1, Math.floor((M(u) - off) / bay)))
}

/** Eingangstür mit Laibung, Rahmen, Vordach und Leuchte */
export function door(brush, F, u, v0, w, h, o) {
  const D = o.depth ?? 4
  F.face('u', 1, u, v0, v0 + h, -D, 0, o.reveal)
  F.face('u', -1, u + w, v0, v0 + h, -D, 0, o.reveal)
  F.face('v', -1, v0 + h, u, u + w, -D, 0, o.reveal, { tint: 0.7 })
  F.face('v', 1, v0, u, u + w, -D, 0, o.reveal)
  if (o.glassDoor) {
    F.wall(u, v0, u + w, v0 + h, glassMat(brush, o.rng), -D, { lit: 0.9 })
    const fr = o.frame
    F.box(u, v0, -D, u + 2, v0 + h, -D + 1, fr, { lskip: L_IN })
    F.box(u + w - 2, v0, -D, u + w, v0 + h, -D + 1, fr, { lskip: L_IN })
    F.box(u + 2, v0 + h - 2, -D, u + w - 2, v0 + h, -D + 1, fr, { lskip: L_IN })
    F.box(u + Math.floor(w / 2), v0, -D, u + Math.floor(w / 2) + 1, v0 + h - 2, -D + 1, fr, {
      lskip: L_IN,
    })
  } else {
    F.wall(u, v0, u + w, v0 + h, o.panel, -D)
    F.box(
      u + w - 5,
      v0 + Math.floor(h * 0.45),
      -D,
      u + w - 3,
      v0 + Math.floor(h * 0.45) + 2,
      -D + 1,
      brush.mat('#c9b26a', { rough: 0.3, metal: 0.9 }),
    )
    F.box(u + 3, v0 + Math.floor(h * 0.6), -D, u + w - 3, v0 + h - 4, -D + 1, o.panel, {
      lskip: L_IN,
      tint: 0.85,
    })
  }
  if (o.canopy) {
    F.box(u - 6, v0 + h + 3, 0, u + w + 6, v0 + h + 6, o.canopyD ?? 16, o.canopy, {
      lskip: L_IN,
      gao: 1,
    })
    F.box(
      u + Math.floor(w / 2) - 2,
      v0 + h + 1,
      0,
      u + Math.floor(w / 2) + 2,
      v0 + h + 3,
      3,
      brush.mat('#ffd9a0', { group: 'emissive' }),
    )
  }
  if (o.step) F.box(u - 4, v0, 0, u + w + 4, v0 + 2, 6, o.step, { lskip: L_IN })
}

/**
 * Satteldach in Voxelstufen über [X0, X1] × [Z0, Z1] ab Traufhöhe y. ridge = 'x' | 'z' (Firstrichtung).
 * Giebeldreiecke in Wandfarbe, Dachplatten mit Überstand an Traufe (over) und Giebel (gable).
 */
export function gableRoof(
  brush,
  X0,
  Z0,
  X1,
  Z1,
  y,
  rise,
  ridge,
  roofMat,
  wallMat,
  { over = 5, gable = 3, step = 2 } = {},
) {
  const span = ridge === 'x' ? Z1 - Z0 : X1 - X0
  const half = span / 2 + over
  const steps = Math.max(2, Math.floor(rise / step))
  const inset = half / steps
  for (let k = 0; k < steps; k++) {
    const a = Math.round(k * inset)
    const yy = y + k * step
    const tint = 1 - (k % 2) * 0.05
    if (ridge === 'x') {
      brush.box(X0 - gable, yy, Z0 - over + a, X1 + gable, yy + step, Z1 + over - a, roofMat, {
        skip: k ? NY : 0,
        tint,
      })
      // Giebelfläche (Wandfarbe) unter dem Dach
      const w0 = Z0 + Math.max(0, a - over)
      const w1 = Z1 - Math.max(0, a - over)
      if (w1 > w0) {
        brush.quad(0, 1, X1, yy, w0, yy + step, w1, wallMat)
        brush.quad(0, -1, X0, yy, w0, yy + step, w1, wallMat)
      }
    } else {
      brush.box(X0 - over + a, yy, Z0 - gable, X1 + over - a, yy + step, Z1 + gable, roofMat, {
        skip: k ? NY : 0,
        tint,
      })
      const w0 = X0 + Math.max(0, a - over)
      const w1 = X1 - Math.max(0, a - over)
      if (w1 > w0) {
        brush.quad(2, 1, Z1, w0, yy, w1, yy + step, wallMat)
        brush.quad(2, -1, Z0, w0, yy, w1, yy + step, wallMat)
      }
    }
  }
  // First
  const ry = y + steps * step
  const ridgeMat = brush.mat('#3a3434', { rough: 0.8 })
  const mid = Math.round(span / 2)
  if (ridge === 'x')
    brush.box(X0 - gable, ry, Z0 + mid - 2, X1 + gable, ry + 2, Z0 + mid + 2, ridgeMat)
  else brush.box(X0 + mid - 2, ry, Z0 - gable, X0 + mid + 2, ry + 2, Z1 + gable, ridgeMat)
  return ry
}

/** Flachdach: Dachfläche + Brüstung */
function flatRoof(brush, X0, Z0, X1, Z1, top, parH, wall, cap) {
  const roof = brush.mat('#4b4a48', { rough: 0.95 })
  brush.quad(1, 1, top, Z0, X0, Z1, X1, roof)
  if (parH > 0) parapet(brush, X0, Z0, X1, Z1, top, parH, 4, wall, cap)
}

// ---------- Wohnblock ----------

export function apartment(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const wall = brush.mat(st.wall, { rough: 0.92 })
  const reveal = brush.mat(shade(st.wall, 0.7), { rough: 0.92 })
  const trim = brush.mat(st.trim, { rough: 0.85 })
  const frameM = brush.mat(st.frame, { rough: 0.5, metal: st.frame === '#2c2e31' ? 0.4 : 0 })
  const iron = brush.mat('#2b2d31', { rough: 0.55, metal: 0.75 })
  const acM = brush.mat('#c4c7c9', { rough: 0.5, metal: 0.35 })
  const board = brush.mat('#8a6e4e', { rough: 0.95 })
  const doorM = brush.mat('#3b4148', { rough: 0.45, metal: 0.6 })
  const bay = 48
  const brick = !st.balconies
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    const dBay = front ? doorBay(F, bay, b.door.u) : -1
    const du = front ? bayStart(F, bay, dBay) + 12 : 0
    const common = {
      bay,
      depth: 3,
      reveal,
      frame: frameM,
      sill: trim,
      lintel: brick ? trim : null,
      mullion: st.variant === 2 ? 'cross' : 'v',
      wall,
      rng,
      glassOf: () => glassMat(brush, rng),
    }
    // Erdgeschoss
    punched(F, Y0, Y0 + gH, {
      ...common,
      winW: 20,
      winH: 22,
      winY: 16,
      litP: 0.3,
      yao: (v0) => (v0 === Y0 ? [0.5, 1] : null),
      skipBay: (k) => k === dBay,
      cuts: front ? [[du, Y0, du + 24, Y0 + 38]] : null,
      special: (k, a, v, w, h) => {
        if (!st.boarded || rng() > 0.3) return false
        F.face('u', 1, a, v, v + h, -2, 0, reveal)
        F.face('u', -1, a + w, v, v + h, -2, 0, reveal)
        F.face('v', -1, v + h, a, a + w, -2, 0, reveal)
        F.face('v', 1, v, a, a + w, -2, 0, reveal)
        F.wall(a, v, a + w, v + h, board, -2)
        for (const t of [0.3, 0.7])
          F.box(a - 1, v + Math.floor(h * t), -2, a + w + 1, v + Math.floor(h * t) + 2, 0, board, {
            lskip: L_IN,
            tint: 0.8,
          })
        return true
      },
    })
    if (front)
      door(brush, F, du, Y0, 24, 38, {
        reveal,
        panel: doorM,
        frame: frameM,
        canopy: trim,
        canopyD: 18,
        step: trim,
        rng,
      })
    // Obergeschosse
    const floorsV = []
    for (let f = 1; f < b.floors; f++) {
      const v0 = Y0 + gH + (f - 1) * fH
      floorsV.push(v0)
      punched(F, v0, v0 + fH, {
        ...common,
        winW: 20,
        winH: 24,
        winY: 12,
        litP: 0.42,
        acP: st.ac ? 0.16 : 0,
        ac: acM,
      })
      if (!brick) band(F, v0 - 1, 3, 1, trim, side === 'n' || side === 's' ? 1 : 0)
    }
    // Balkone (Betonblöcke) an den Längsseiten
    if (st.balconies && (side === 'n' || side === 's') && !front) {
      const n = Math.max(1, Math.floor(F.len / bay))
      const off = Math.floor((F.len - n * bay) / 2)
      for (const v0 of floorsV)
        for (let k = 0; k < n; k += 2) {
          const a = off + k * bay + 6
          const e = a + bay - 12
          F.box(a, v0 - 2, 0, e, v0, 20, trim, { lskip: L_IN, gao: 1 })
          F.box(a, v0, 19, e, v0 + 14, 20, trim, { lskip: L_IN | L_DOWN })
          F.box(a, v0, 0, a + 1, v0 + 14, 19, trim, { lskip: L_IN | L_DOWN })
          F.box(e - 1, v0, 0, e, v0 + 14, 19, trim, { lskip: L_IN | L_DOWN })
        }
    }
    // Feuertreppe an der Straßenseite (oder der Rückseite)
    if (
      st.fireEscape &&
      floorsV.length >= 2 &&
      (front || side === (b.front === 'n' ? 's' : b.front === 's' ? 'n' : null))
    ) {
      const n = Math.max(1, Math.floor(F.len / bay))
      const off = Math.floor((F.len - n * bay) / 2)
      const k = front ? (dBay > n / 2 ? 0 : n - 2) : 1
      if (k >= 0 && k + 2 <= n)
        fireEscape(F, off + k * bay + 4, off + (k + 2) * bay - 4, floorsV, iron)
    }
  }
  flatRoof(brush, X0, Z0, X1, Z1, top, M(b.roofH), wall, trim)
  roofClutter(brush, rng, X0 + 4, Z0 + 4, X1 - 4, Z1 - 4, top, {
    tank: rng() < 0.65,
    wallMat: wall,
  })
}

// ---------- Einfamilienhaus ----------

export function house(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const wall = brush.mat(st.wall, { rough: 0.85 })
  const reveal = brush.mat(shade(st.wall, 0.75), { rough: 0.85 })
  const trim = brush.mat(st.trim, { rough: 0.7 })
  const roof = brush.mat(st.roof, { rough: 0.9 })
  const doorM = brush.mat(st.door, { rough: 0.55 })
  const shutters = st.shutters ? brush.mat(st.shutters, { rough: 0.7 }) : null
  const found = brush.mat('#8f8a82', { rough: 0.95 })
  const bay = 44
  // Sockel
  brush.box(X0 - 1, Y0, Z0 - 1, X1 + 1, Y0 + 4, Z1 + 1, found, { gao: 0.6, gaoH: 3 })
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    const dBay = front ? doorBay(F, bay, b.door.u) : -1
    const garageBay =
      front && st.garage ? (dBay === 0 ? Math.max(1, Math.floor(F.len / bay) - 1) : 0) : -1
    const du = front ? bayStart(F, bay, dBay) + 12 : 0
    const gu = garageBay >= 0 ? bayStart(F, bay, garageBay) + 4 : 0
    const gw = bay - 8
    const cuts = []
    if (front) cuts.push([du, Y0 + 4, du + 18, Y0 + 38])
    if (garageBay >= 0) cuts.push([gu, Y0 + 4, gu + gw, Y0 + 40])
    for (let f = 0; f < b.floors; f++) {
      const v0 = f === 0 ? Y0 + 4 : Y0 + gH + (f - 1) * fH
      const v1 = f === 0 ? Y0 + gH : v0 + fH
      punched(F, v0, v1, {
        bay,
        winW: 18,
        winH: f === 0 ? 22 : 20,
        winY: f === 0 ? 10 : 9,
        depth: 2,
        reveal,
        frame: trim,
        frameT: 2,
        sill: trim,
        mullion: 'cross',
        shutters,
        wall,
        stripes: 4,
        rng,
        litP: 0.45,
        glassOf: () => glassMat(brush, rng),
        skipBay: (k) => f === 0 && (k === dBay || k === garageBay),
        cuts: f === 0 ? cuts : null,
      })
    }
    if (front) {
      const u = du
      door(brush, F, u, Y0 + 4, 18, 34, { reveal, panel: doorM, frame: trim, depth: 2, rng })
      if (st.porch) {
        // Veranda: Boden, zwei Pfosten, Dach
        F.box(u - 14, Y0, 0, u + 32, Y0 + 4, 26, trim, { lskip: L_IN })
        for (const pu of [u - 13, u + 29])
          F.box(pu, Y0 + 4, 22, pu + 3, Y0 + 44, 25, trim, { lskip: L_IN | L_DOWN })
        F.box(u - 16, Y0 + 44, 0, u + 34, Y0 + 47, 28, roof, { lskip: L_IN })
      } else F.box(u - 4, Y0, 0, u + 22, Y0 + 3, 10, found, { lskip: L_IN })
      if (garageBay >= 0) {
        const gm = brush.mat(shade(st.trim, 0.92), { rough: 0.6 })
        F.face('u', 1, gu, Y0 + 4, Y0 + 40, -2, 0, reveal)
        F.face('u', -1, gu + gw, Y0 + 4, Y0 + 40, -2, 0, reveal)
        F.face('v', -1, Y0 + 40, gu, gu + gw, -2, 0, reveal)
        F.wall(gu, Y0 + 4, gu + gw, Y0 + 40, gm, -2)
        for (let v = Y0 + 9; v < Y0 + 40; v += 6)
          F.box(gu, v, -2, gu + gw, v + 1, -1, gm, { lskip: L_IN, tint: 0.82 })
      }
    }
  }
  // Satteldach: First parallel zur Straßenseite
  const ridge = b.front === 'n' || b.front === 's' ? 'x' : 'z'
  const ry = gableRoof(brush, X0, Z0, X1, Z1, top, M(b.roofH), ridge, roof, wall)
  // Schornstein
  const brickM = brush.mat('#7d4a3a', { rough: 0.9 })
  const cx = X0 + Math.floor((X1 - X0) * (rng() < 0.5 ? 0.25 : 0.75))
  const cz = Z0 + Math.floor((Z1 - Z0) * 0.4)
  brush.box(cx, top, cz, cx + 10, ry + 10, cz + 10, brickM, { skip: NY })
  brush.box(
    cx - 1,
    ry + 10,
    cz - 1,
    cx + 11,
    ry + 12,
    cz + 11,
    brush.mat('#5a5f63', { rough: 0.7 }),
  )
}

// ---------- Villa ----------

export function villa(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH } = setup(brush, b)
  const st = b.style
  const wall = brush.mat(st.wall, { rough: 0.75 })
  const reveal = brush.mat(shade(st.wall, 0.8), { rough: 0.75 })
  const wood = brush.mat(st.wood, { rough: 0.8 })
  const dark = brush.mat('#2a2c30', { rough: 0.4, metal: 0.6 })
  const slab = brush.mat('#efeee9', { rough: 0.6 })
  const stone = brush.mat(st.stone, { rough: 0.9 })
  const lower = Y0 + gH
  // Sockel aus Naturstein
  brush.box(X0 - 2, Y0, Z0 - 2, X1 + 2, Y0 + 3, Z1 + 2, stone, { gao: 0.6, gaoH: 3 })
  const floorOpts = (v) => ({
    bay: 64,
    winW: 52,
    winH: v - 8,
    winY: 3,
    depth: 3,
    reveal,
    frame: dark,
    mullion: 'v',
    wall,
    rng,
    litP: 0.6,
    glassOf: () => glassMat(brush, rng),
  })
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    const dBay = front ? doorBay(F, 64, b.door.u) : -1
    const du = front ? bayStart(F, 64, dBay) + 18 : 0
    punched(F, Y0 + 3, lower, {
      ...floorOpts(gH - 3),
      skipBay: (k) => k === dBay,
      cuts: front ? [[du, Y0 + 3, du + 28, Y0 + 43]] : null,
      special: (k, a, v, w, h) => {
        if (rng() > 0.25) return false
        // Holzpaneele statt Glas
        F.wall(a, v, a + w, v + h, wood, 0)
        for (let u = a + 4; u < a + w; u += 6)
          F.box(u, v, 0, u + 1, v + h, 1, wood, { lskip: L_IN, tint: 0.8 })
        return true
      },
    })
    if (front) {
      door(brush, F, du, Y0 + 3, 28, 40, {
        reveal,
        panel: wood,
        frame: dark,
        glassDoor: false,
        canopy: slab,
        canopyD: 30,
        depth: 5,
        rng,
      })
    }
  }
  brush.quad(1, 1, lower, Z0, X0, Z1, X1, slab)
  // Obergeschoss: versetzter Kubus
  const inset = M(b.upper.inset)
  const dx = M(b.upper.dx)
  const horiz = b.front === 'n' || b.front === 's'
  let ux0 = X0 + inset + (horiz ? dx : 0)
  let ux1 = X1 - inset + (horiz ? dx : 0)
  let uz0 = Z0 + inset + (horiz ? 0 : dx)
  let uz1 = Z1 - inset + (horiz ? 0 : dx)
  ux0 = Math.max(ux0, X0 - 16)
  ux1 = Math.min(ux1, X1 + 16)
  uz0 = Math.max(uz0, Z0 - 16)
  uz1 = Math.min(uz1, Z1 + 16)
  const top = lower + fH
  for (const side of SIDES) {
    const F = sideFrame(brush, ux0, uz0, ux1, uz1, side)
    punched(F, lower, top, floorOpts(fH - 6))
  }
  // Unterseite der Auskragung
  if (ux0 < X0) brush.quad(1, -1, lower, uz0, ux0, uz1, X0, slab)
  if (ux1 > X1) brush.quad(1, -1, lower, uz0, X1, uz1, ux1, slab)
  if (uz0 < Z0) brush.quad(1, -1, lower, uz0, Math.max(ux0, X0), Z0, Math.min(ux1, X1), slab)
  if (uz1 > Z1) brush.quad(1, -1, lower, Z1, Math.max(ux0, X0), uz1, Math.min(ux1, X1), slab)
  // Glasbrüstung der Terrasse auf dem unteren Dach
  const railGlass = brush.mat('#9fb8c4', { rough: 0.05, group: 'glass' })
  const rails = [
    [X0, Z0, X1, Z0 + 1],
    [X0, Z1 - 1, X1, Z1],
    [X0, Z0, X0 + 1, Z1],
    [X1 - 1, Z0, X1, Z1],
  ]
  for (const [a, c, e, f] of rails)
    brush.box(a, lower, c, e, lower + 15, f, railGlass, { skip: NY })
  // Auskragendes Flachdach
  brush.box(ux0 - 8, top, uz0 - 8, ux1 + 8, top + 4, uz1 + 8, slab, { skip: 0 })
  roofClutter(brush, rng, ux0, uz0, ux1, uz1, top + 4, { stairs: false, ac: 2 })
}

// ---------- Schuppen ----------

export function shed(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH } = setup(brush, b)
  const st = b.style
  const plank = brush.mat(st.wall, { rough: 0.95 })
  const roof = brush.mat(st.roof, { rough: 0.6, metal: 0.5 })
  const dark = brush.mat('#2a2522', { rough: 0.9 })
  for (const side of SIDES) {
    const F = frame(side)
    const wu = Math.floor(F.len / 2) - 8
    const win = side !== b.front && rng() < 0.5
    wallCut(F, 0, Y0, F.len, Y0 + gH, plank, win ? [[wu, Y0 + 20, wu + 16, Y0 + 34]] : null, {
      yao: [0.55, 1],
    })
    for (let u = 3; u < F.len - 1; u += 5)
      if (!win || u + 1 <= wu || u >= wu + 16)
        F.box(u, Y0, 0, u + 1, Y0 + gH, 1, plank, { lskip: L_IN, tint: 0.78 })
    if (side === b.front) {
      const u = Math.floor(F.len / 2) - 16
      F.wall(u, Y0, u + 32, Y0 + 40, dark, 1)
      F.box(u, Y0 + 19, 1, u + 32, Y0 + 21, 2, plank, { lskip: L_IN })
    } else if (win)
      window(F, wu, Y0 + 20, 16, 14, {
        reveal: dark,
        glass: glassMat(brush, rng),
        lit: rng() < 0.3 ? 0.8 : 0,
        frame: plank,
        mullion: 'cross',
      })
  }
  const ridge = X1 - X0 >= Z1 - Z0 ? 'x' : 'z'
  gableRoof(brush, X0, Z0, X1, Z1, Y0 + gH, M(b.roofH), ridge, roof, plank, { over: 4, gable: 2 })
}

// ---------- Fernansicht (LOD 1) ----------

/** Vereinfachter Baukörper: Masse, Fensterbänder je Geschoss (nachts beleuchtet), Dach */
export function mass(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const wallHex = st.wall ?? st.stone ?? '#9a948a'
  const wall = brush.mat(wallHex, { rough: 0.9 })
  const glass = () => glassMat(brush, rng)
  if (b.type === 'house' || b.type === 'shed') {
    brush.box(X0, Y0, Z0, X1, top, Z1, wall, { gao: 0.6 })
    const ridge = b.front === 'n' || b.front === 's' || b.type === 'shed' ? 'x' : 'z'
    gableRoof(
      brush,
      X0,
      Z0,
      X1,
      Z1,
      top,
      M(b.roofH),
      ridge,
      brush.mat(st.roof ?? '#4b4a48', { rough: 0.9 }),
      wall,
      { step: 8, over: 4, gable: 2 },
    )
    return
  }
  const tower = b.type === 'tower'
  const podTop = tower ? Y0 + gH + (b.podium.floors - 1) * fH : top
  const shaftIn = tower ? M(b.podium.inset) : 0
  const bodies = tower
    ? [
        [X0, Z0, X1, Z1, Y0, podTop, M(b.groundH), fH],
        [X0 + shaftIn, Z0 + shaftIn, X1 - shaftIn, Z1 - shaftIn, podTop, top, fH, fH],
      ]
    : [[X0, Z0, X1, Z1, Y0, top, gH, fH]]
  for (const [x0, z0, x1, z1, y0, y1, g, f] of bodies) {
    for (const side of SIDES) {
      const F = sideFrame(brush, x0, z0, x1, z1, side)
      const glassy = tower && y0 === podTop
      for (let v = y0; v < y1;) {
        const h = v === y0 ? g : f
        const e = Math.min(y1, v + h)
        const wy0 = v + Math.floor(h * (glassy ? 0.12 : 0.3))
        const wy1 = v + Math.floor(h * (glassy ? 0.95 : 0.8))
        F.wall(0, v, F.len, wy0, wall)
        F.wall(0, wy1, F.len, e, wall)
        const seg = glassy ? 24 : 48
        const n = Math.max(1, Math.floor(F.len / seg))
        for (let k = 0; k < n; k++) {
          const a = Math.floor((k * F.len) / n)
          const c = Math.floor(((k + 1) * F.len) / n)
          F.wall(a, wy0, c, wy1, glass(), 0, { lit: rng() < 0.45 ? 0.5 + rng() * 0.5 : 0 })
        }
        v = e
      }
    }
    brush.quad(1, 1, y1, z0, x0, z1, x1, brush.mat('#4b4a48', { rough: 0.95 }))
  }
  if (b.sign && b.sign.kind === 'roof') neonSign(brush, frame, b.sign)
}

export { PY, band, neonSign, flatRoof }
