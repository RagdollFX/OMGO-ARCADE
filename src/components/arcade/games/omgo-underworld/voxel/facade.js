// Fassaden-Bausteine für alle Gebäudetypen (Seitenkoordinaten u/v/d in Voxeln, siehe brush.sideFrame).
//
//   window()       Fensteröffnung: Laibungen, Glas (nachts zufällig beleuchtet), Rahmen, Sprossen, Sims, Sturz
//   punched()      Lochfassade je Geschoss: Wandflächen um die Öffnungen herum (keine Überlappungen), Geschossbänder
//   parapet()      Brüstung um das Flachdach mit Abdeckung
//   roofClutter()  Klimageräte, Lüfter, Wassertank, Treppenhaus, Satellitenschüssel, Antennen
//   neonSign()     Leuchtschrift aus Pixelschrift (Fassade, Ausleger, Dach) mit Trägerplatte
//   fireEscape()   Feuertreppe: Podeste, Geländer, Treppenläufe aus Voxelstufen
import { L_IN, L_DOWN, L_UP, L_LEFT, L_RIGHT, NY, PY } from './brush.js'
import { textRuns } from './font.js'
import { VPM } from '../shared/config.js'
import { shade } from '../../omgo-farm/voxel/colors.js'

export const M = (v) => Math.round(v * VPM) // Meter → Voxel

/** Fensterfarben bei Nacht (Glühlampe, Halogen, Neon, Fernseher) */
const LIGHTS = ['#ffc98a', '#ffd9a6', '#ffe6c4', '#ffbf70', '#cfe6ff', '#a9c8ff', '#ffb0d6']

/** Glasmaterial einer Fensterfarbe (Farbe = Licht bei Nacht; tagsüber spiegelt das Glas) */
export function glassMat(brush, rng) {
  const c = LIGHTS[Math.floor(rng() * rng() * LIGHTS.length)]
  return brush.mat(c, { rough: 0.06, metal: 0, group: 'glass' })
}

/**
 * Fensteröffnung bei (u0, v0) mit Breite w und Höhe h. o: { depth, reveal, frame, glass, lit, sill, lintel,
 * mullion: 'cross' | 'v' | 'h' | 'grid' | null, sillMat, lintelMat, ac: Klimagerät, shutters }
 */
export function window(F, u0, v0, w, h, o) {
  const D = o.depth ?? 3
  const rv = o.reveal
  F.face('u', 1, u0, v0, v0 + h, -D, 0, rv)
  F.face('u', -1, u0 + w, v0, v0 + h, -D, 0, rv)
  F.face('v', -1, v0 + h, u0, u0 + w, -D, 0, rv, { tint: 0.72 })
  F.face('v', 1, v0, u0, u0 + w, -D, 0, o.sillMat ?? rv)
  F.wall(u0, v0, u0 + w, v0 + h, o.glass, -D, { lit: o.lit })
  if (o.frame != null) {
    const f = o.frame
    const t = o.frameT ?? 1
    const d0 = -D
    const d1 = -D + 1
    F.box(u0, v0, d0, u0 + t, v0 + h, d1, f, { lskip: L_IN | L_LEFT })
    F.box(u0 + w - t, v0, d0, u0 + w, v0 + h, d1, f, { lskip: L_IN | L_RIGHT })
    F.box(u0 + t, v0 + h - t, d0, u0 + w - t, v0 + h, d1, f, { lskip: L_IN | L_UP })
    F.box(u0 + t, v0, d0, u0 + w - t, v0 + t, d1, f, { lskip: L_IN | L_DOWN })
    const mu = o.mullion
    if (mu === 'cross' || mu === 'v' || mu === 'grid') {
      const um = u0 + Math.floor(w / 2)
      F.box(um, v0 + t, d0, um + 1, v0 + h - t, d1, f, { lskip: L_IN })
    }
    if (mu === 'cross' || mu === 'h' || mu === 'grid') {
      const vm = v0 + Math.floor(h * 0.62)
      F.box(u0 + t, vm, d0, u0 + w - t, vm + 1, d1, f, { lskip: L_IN })
    }
    if (mu === 'grid') {
      for (const k of [0.25, 0.75]) {
        const um = u0 + Math.floor(w * k)
        F.box(um, v0 + t, d0, um + 1, v0 + h - t, d1, f, { lskip: L_IN })
      }
      const vm = v0 + Math.floor(h * 0.3)
      F.box(u0 + t, vm, d0, u0 + w - t, vm + 1, d1, f, { lskip: L_IN })
    }
  }
  if (o.sill) F.box(u0 - 1, v0 - 2, 0, u0 + w + 1, v0, 2, o.sill, { lskip: L_IN })
  if (o.lintel) F.box(u0 - 1, v0 + h, 0, u0 + w + 1, v0 + h + 2, 1, o.lintel, { lskip: L_IN })
  if (o.shutters) {
    const sw = Math.max(4, Math.round(w * 0.42))
    for (const [a, b] of [
      [u0 - sw - 1, u0 - 1],
      [u0 + w + 1, u0 + w + sw + 1],
    ]) {
      F.box(a, v0, 0, b, v0 + h, 1, o.shutters, { lskip: L_IN })
      for (let v = v0 + 3; v < v0 + h - 2; v += 4)
        F.box(a + 1, v, 1, b - 1, v + 1, 2, o.shutters, { lskip: L_IN, tint: 0.85 })
    }
  }
  if (o.ac) {
    // Fensterklimagerät unten im Fenster, ragt nach außen
    const aw = Math.min(w - 4, 12)
    const au = u0 + Math.floor((w - aw) / 2)
    F.box(au, v0, -2, au + aw, v0 + 8, 5, o.ac, { lskip: L_IN })
    for (let v = v0 + 2; v < v0 + 7; v += 2)
      F.box(au + 1, v, 5, au + aw - 1, v + 1, 6, o.ac, { lskip: L_IN, tint: 0.7 })
  }
}

/** Rechteck [u0, v0, u1, v1] minus Aussparungen (Türen, Tore) → Liste nicht überlappender Rechtecke */
export function subtractCuts(rect, cuts) {
  let list = [rect]
  for (const [cu0, cv0, cu1, cv1] of cuts ?? []) {
    const next = []
    for (const r of list) {
      const [u0, v0, u1, v1] = r
      if (cu1 <= u0 || cu0 >= u1 || cv1 <= v0 || cv0 >= v1) {
        next.push(r)
        continue
      }
      if (cu0 > u0) next.push([u0, v0, cu0, v1])
      if (cu1 < u1) next.push([cu1, v0, u1, v1])
      const a = Math.max(u0, cu0)
      const b = Math.min(u1, cu1)
      if (cv1 < v1) next.push([a, cv1, b, v1])
      if (cv0 > v0) next.push([a, v0, b, cv0])
    }
    list = next
  }
  return list
}

/** Wandfläche mit Aussparungen (opt wie F.wall) */
export function wallCut(F, u0, v0, u1, v1, mi, cuts, opt) {
  for (const [a, b, c, d] of subtractCuts([u0, v0, u1, v1], cuts)) F.wall(a, b, c, d, mi, 0, opt)
}

/** Wandrechteck, optional in waagerechte Streifen zerlegt (Holzverkleidung), ohne die Aussparungen o.cuts */
function wallRect(F, u0, v0, u1, v1, o) {
  if (u1 <= u0 || v1 <= v0) return
  if (o.cuts?.length) {
    const parts = subtractCuts([u0, v0, u1, v1], o.cuts)
    if (
      parts.length !== 1 ||
      parts[0][0] !== u0 ||
      parts[0][1] !== v0 ||
      parts[0][2] !== u1 ||
      parts[0][3] !== v1
    ) {
      for (const [a, b, c, d] of parts) wallRect(F, a, b, c, d, { ...o, cuts: null })
      return
    }
  }
  if (!o.stripes)
    return F.wall(u0, v0, u1, v1, o.wall, 0, o.yao ? { yao: o.yao(v0, v1) } : undefined)
  const step = o.stripes
  for (let v = v0; v < v1;) {
    const e = Math.min(v1, (Math.floor(v / step) + 1) * step)
    F.wall(u0, v, u1, e, o.wall, 0, { tint: Math.floor(v / step) % 2 ? 0.93 : 1 })
    v = e
  }
}

/**
 * Lochfassade eines Geschosses [v0, v1): Fenster im Raster 'bay', Wandflächen dazwischen.
 * o: { bay, winW, winH, winY (Brüstungshöhe), margin, wall, stripes, …window-Optionen, litP, rng, glassOf, acP,
 *      skipBay(k): Feld auslassen (z. B. für Tür), special(k, u0, v0, w, h): eigenes Element statt Fenster,
 *      cuts: [[u0, v0, u1, v1]] Aussparungen in den Wandflächen (Türöffnungen) }
 * Gibt die Fensterpositionen zurück.
 */
export function punched(F, v0, v1, o) {
  const len = F.len
  const margin = o.margin ?? 0
  const n = Math.max(1, Math.floor((len - 2 * margin) / o.bay))
  const off = Math.floor((len - n * o.bay) / 2)
  const wy0 = v0 + o.winY
  const wy1 = Math.min(v1 - 2, wy0 + o.winH)
  const holes = []
  for (let k = 0; k < n; k++) {
    const u = off + k * o.bay + Math.floor((o.bay - o.winW) / 2)
    holes.push([u, u + o.winW, k])
  }
  // Wand unter und über dem Fensterband, Pfeiler dazwischen; ausgelassene Felder werden zu Wand
  wallRect(F, 0, v0, len, wy0, o)
  wallRect(F, 0, wy1, len, v1, o)
  let prev = 0
  for (const [a, b, k] of holes) {
    wallRect(F, prev, wy0, a, wy1, o)
    prev = b
    if (o.skipBay?.(k)) {
      wallRect(F, a, wy0, b, wy1, o)
      continue
    }
    const lit = o.rng() < o.litP ? 0.55 + o.rng() * 0.45 : 0
    if (o.special?.(k, a, wy0, b - a, wy1 - wy0)) continue
    window(F, a, wy0, b - a, wy1 - wy0, {
      ...o,
      glass: o.glassOf(),
      lit,
      ac: o.acP && o.rng() < o.acP ? o.ac : null,
    })
  }
  wallRect(F, prev, wy0, len, wy1, o)
  return holes
}

/** Geschossband (Gesims) über die ganze Seite. ext: Überstand an den Enden (nur auf zwei Seiten, keine Überlappung) */
export function band(F, v, h, d, mi, ext = 0) {
  F.box(-ext, v, 0, F.len + ext, v + h, d, mi, { lskip: L_IN })
}

/** Brüstung um ein Flachdach. X0…Z1 Dachkanten, y = Dachhöhe (Voxel). */
export function parapet(brush, X0, Z0, X1, Z1, y, h, t, wallMat, capMat) {
  const cap = (x0, z0, x1, z1) => {
    brush.box(x0, y, z0, x1, y + h, z1, wallMat, { skip: NY, top: capMat })
  }
  cap(X0, Z0, X1, Z0 + t)
  cap(X0, Z1 - t, X1, Z1)
  cap(X0, Z0 + t, X0 + t, Z1 - t)
  cap(X1 - t, Z0 + t, X1, Z1 - t)
}

/** Dachaufbauten auf der Dachfläche [X0, X1] × [Z0, Z1] in Höhe y */
export function roofClutter(brush, rng, X0, Z0, X1, Z1, y, o = {}) {
  const w = X1 - X0
  const d = Z1 - Z0
  const metal = brush.mat('#8e9499', { rough: 0.45, metal: 0.7 })
  const dark = brush.mat('#3a3d41', { rough: 0.7 })
  const light = brush.mat('#b9bcbf', { rough: 0.5, metal: 0.3 })
  const placed = []
  const free = (x0, z0, x1, z1) =>
    !placed.some(([a, b, c, e]) => x0 < c + 4 && x1 > a - 4 && z0 < e + 4 && z1 > b - 4)
  const tryPlace = (sw, sd, fn) => {
    for (let t = 0; t < 8; t++) {
      if (w - 16 < sw || d - 16 < sd) return false
      const x = X0 + 8 + Math.floor(rng() * (w - 16 - sw))
      const z = Z0 + 8 + Math.floor(rng() * (d - 16 - sd))
      if (!free(x, z, x + sw, z + sd)) continue
      placed.push([x, z, x + sw, z + sd])
      fn(x, z)
      return true
    }
    return false
  }
  // Treppenhaus mit Tür
  if (o.stairs !== false && w > 60 && d > 60)
    tryPlace(40, 48, (x, z) => {
      const wall = o.wallMat ?? light
      brush.box(x, y, z, x + 40, y + 44, z + 48, wall, { gao: 0.6, top: dark })
      brush.box(
        x + 14,
        y,
        z + 48,
        x + 28,
        y + 34,
        z + 49,
        brush.mat('#4a4f55', { rough: 0.5, metal: 0.6 }),
      )
      brush.box(x - 1, y + 44, z - 1, x + 41, y + 46, z + 49, dark)
    })
  // Klimageräte
  const nAC = o.ac ?? 2 + Math.floor(rng() * 4)
  for (let k = 0; k < nAC; k++)
    tryPlace(20, 16, (x, z) => {
      brush.box(x, y, z, x + 20, y + 14, z + 16, light, { gao: 0.65, gaoH: 4 })
      brush.box(x + 2, y + 14, z + 2, x + 18, y + 15, z + 14, dark)
      for (let gx = x + 3; gx < x + 18; gx += 3)
        brush.box(gx, y + 3, z + 16, gx + 1, y + 12, z + 17, dark)
    })
  // Lüftungsrohre
  for (let k = 0; k < 3; k++)
    tryPlace(6, 6, (x, z) => {
      brush.box(x, y, z, x + 6, y + 10 + Math.floor(rng() * 10), z + 6, metal, {
        gao: 0.7,
        gaoH: 3,
      })
    })
  // Wassertank auf Stelzen (klassisch für Wohnblöcke)
  if (o.tank)
    tryPlace(40, 40, (x, z) => {
      const wood = brush.mat('#6b5440', { rough: 0.9 })
      for (const [a, b] of [
        [x + 4, z + 4],
        [x + 34, z + 4],
        [x + 4, z + 34],
        [x + 34, z + 34],
      ])
        brush.box(a, y, b, a + 2, y + 28, b + 2, dark)
      brush.box(x + 2, y + 28, z + 2, x + 38, y + 30, z + 38, dark)
      // runder Tank aus Scheiben
      for (let zz = 0; zz < 32; zz += 2) {
        const r = 16
        const c = zz + 1 - 16
        const half = Math.floor(Math.sqrt(Math.max(0, r * r - c * c)))
        brush.box(x + 20 - half, y + 30, z + 4 + zz, x + 20 + half, y + 62, z + 6 + zz, wood, {
          tint: 0.92 + (zz % 4) * 0.03,
        })
      }
      for (let zz = 0; zz < 28; zz += 4) {
        const c = zz + 2 - 14
        const half = Math.floor(Math.sqrt(Math.max(0, 14 * 14 - c * c)))
        brush.box(
          x + 20 - half,
          y + 62,
          z + 6 + zz,
          x + 20 + half,
          y + 68 - Math.floor(Math.abs(c) / 3),
          z + 10 + zz,
          dark,
        )
      }
    })
  // Satellitenschüssel
  if (rng() < 0.5)
    tryPlace(10, 10, (x, z) => {
      brush.box(x + 4, y, z + 4, x + 6, y + 8, z + 6, metal)
      brush.box(x, y + 8, z + 2, x + 10, y + 16, z + 4, light)
    })
  // Antennen
  if (o.antenna)
    tryPlace(4, 4, (x, z) => {
      brush.box(x + 1, y, z + 1, x + 3, y + o.antenna, z + 3, metal)
      brush.box(
        x,
        y + o.antenna,
        z,
        x + 4,
        y + o.antenna + 3,
        z + 4,
        brush.mat('#ff2a1f', { group: 'emissive', lit: 1 }),
      )
    })
}

/**
 * Leuchtschrift. sign: { text, color, kind: 'facade' | 'blade' | 'roof', side, u (m), y (m) }.
 * px = Größe eines Schriftpixels in Voxeln.
 */
export function neonSign(brush, sideFrameOf, sign) {
  const F = sideFrameOf(sign.side)
  const glow = brush.mat(sign.color, { group: 'emissive', lit: 1 })
  const tube = brush.mat(shade(sign.color, 0.55), { rough: 0.4 })
  const board = brush.mat('#16171b', { rough: 0.55, metal: 0.3 })
  const text = sign.text
  if (sign.kind === 'blade') {
    // Ausleger senkrecht zur Fassade, Buchstaben untereinander (auf beiden Seiten lesbar)
    const px = 2
    const chars = [...text]
    const u = M(sign.u)
    const v0 = M(sign.y)
    const H = chars.length * 8 * px + 4
    const out = 14
    F.box(u - 2, v0, 0, u + 2, v0 + H, out + 2, board, { lskip: L_IN })
    F.box(u - 1, v0 - 2, 0, u + 1, v0 + 1, out + 4, board, { lskip: L_IN })
    chars.forEach((ch, n) => {
      const vTop = v0 + H - 4 - n * 8 * px
      textRuns(ch, (x, y, w) => {
        const d0 = 1 + x * px
        const vv = vTop - (7 - y) * px
        for (const s of [-1, 1]) {
          const ua = s < 0 ? u - 3 : u + 2
          F.box(ua, vv, d0, ua + 1, vv + px, d0 + w * px, glow)
        }
      })
    })
    return
  }
  const px = sign.kind === 'roof' ? 4 : 2
  const width = ([...text].length * 6 - 1) * px
  const u0 = M(sign.u) - Math.floor(width / 2)
  const v0 = M(sign.y)
  const H = 7 * px
  const dBoard = sign.kind === 'roof' ? 0 : 1
  // Trägerplatte (Fassade) bzw. Gerüst (Dach)
  if (sign.kind === 'roof') {
    for (let u = u0; u < u0 + width; u += 24)
      F.box(u, v0 - 6, -8, u + 2, v0 + H, -6, board, { lskip: 0 })
    F.box(u0 - 2, v0 - 6, -8, u0 + width + 2, v0 - 4, -2, board, { lskip: 0 })
  } else F.box(u0 - 3, v0 - 3, 0, u0 + width + 3, v0 + H + 3, dBoard, board, { lskip: L_IN })
  const d0 = sign.kind === 'roof' ? -4 : dBoard
  textRuns(text, (x, y, w) => {
    const ua = u0 + x * px
    const va = v0 + y * px
    F.box(ua, va, d0, ua + w * px, va + px, d0 + px, glow, { lskip: L_IN })
    F.box(ua, va, d0 - 1, ua + w * px, va + px, d0, tube, { lskip: L_IN | L_DOWN | L_UP })
  })
}

/**
 * Feuertreppe an einer Seite: Podeste je Geschoss vor dem Fensterfeld u0…u1, Treppen dazwischen.
 * floors: Liste der Geschossböden (Voxel) ab dem 1. OG.
 */
export function fireEscape(F, u0, u1, floors, mat) {
  const deep = 18
  const rail = 14
  for (let n = 0; n < floors.length; n++) {
    const v = floors[n]
    // Podest (Gitterrost)
    F.box(u0, v - 1, 0, u1, v + 1, deep, mat, { lskip: L_IN })
    // Geländer: Pfosten + Handlauf
    for (let u = u0; u <= u1 - 1; u += 12)
      F.box(u, v + 1, deep - 1, u + 1, v + rail, deep, mat, { lskip: L_IN | L_DOWN })
    F.box(u0, v + rail, deep - 1, u1, v + rail + 1, deep, mat, { lskip: L_IN })
    F.box(u0, v + rail, 0, u0 + 1, v + rail + 1, deep - 1, mat, { lskip: L_IN })
    F.box(u1 - 1, v + rail, 0, u1, v + rail + 1, deep - 1, mat, { lskip: L_IN })
    F.box(u0, v + 6, deep - 1, u1, v + 7, deep, mat, { lskip: L_IN })
    // Treppenlauf zum nächsten Podest (Stufen)
    if (n + 1 < floors.length) {
      const top = floors[n + 1]
      const rise = top - v
      const steps = Math.max(4, Math.floor(rise / 4))
      const run = Math.floor((u1 - u0 - 10) / steps)
      const dir = n % 2 === 0
      for (let s = 0; s < steps; s++) {
        const uu = dir ? u0 + 4 + s * run : u1 - 4 - (s + 1) * run
        const vv = v + 1 + Math.floor((s * rise) / steps)
        F.box(uu, vv, deep - 8, uu + run, vv + 2, deep - 2, mat, { lskip: L_IN })
      }
    }
  }
  // Leiter zum Boden (hochgeklappt)
  const v = floors[0]
  F.box(u1 - 8, v - 30, deep - 6, u1 - 7, v, deep - 5, mat, { lskip: L_IN })
  F.box(u1 - 3, v - 30, deep - 6, u1 - 2, v, deep - 5, mat, { lskip: L_IN })
  for (let vv = v - 28; vv < v; vv += 5)
    F.box(u1 - 7, vv, deep - 6, u1 - 3, vv + 1, deep - 5, mat, { lskip: L_IN })
}

export { NY, PY }
