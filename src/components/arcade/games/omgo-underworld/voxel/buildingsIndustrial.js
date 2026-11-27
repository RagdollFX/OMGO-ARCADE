// Industriebauten: Lagerhallen und Fabriken, dazu runde Bauteile (Schornstein, Tanks) als echte Voxelmodelle.
//
//   warehouse  Wellblech (senkrechte Rippen), Betonsockel, Rolltore mit waagerechten Lamellen, Laderampe,
//              Oberlichtband, Wandleuchten, flaches Satteldach mit Lichtbändern
//   factory    Ziegel, hohe Sprossenfenster, Lisenen, Sheddach-Aufsätze, runder Schornstein mit Bändern
import { VoxelModel } from '../../omgo-farm/voxel/model.js'
import { meshModel } from '../../omgo-farm/voxel/mesher.js'
import { shade } from '../../omgo-farm/voxel/colors.js'
import { L_IN, L_DOWN, NY } from './brush.js'
import { M, window, punched, band, roofClutter, neonSign, glassMat, wallCut } from './facade.js'
import { setup, gableRoof } from './buildings.js'
import { SIDES } from '../shared/geometry.js'
import { VOXEL } from '../shared/config.js'

const meshCache = new Map()

/**
 * Senkrechter Voxelzylinder (Schornstein, Tank) – einmal vernetzt, mehrfach eingesetzt. r, h in Modellvoxeln;
 * scale = Modellvoxel in Grundvoxeln (2 = doppelt so grob, für große glatte Körper). Einheitliche Farben je Band,
 * damit der Greedy Mesher die Mantelflächen zusammenfassen kann (Voxel-Nuancen kommen aus dem Shader).
 */
export function cylinderMesh(r, h, colors, { bands = 0, cap = null, scale = 1 } = {}) {
  const k = `cyl:${r}:${h}:${colors.join(',')}:${bands}:${cap}:${scale}`
  let m = meshCache.get(k)
  if (m) return m
  const size = r * 2 + 2
  const model = new VoxelModel(size, h, size, { origin: [size / 2, 0, size / 2] })
  const body = model.pal(colors[0])
  const band = model.pal(colors[1] ?? colors[0])
  const capPal = cap ? model.pal(cap, 8) : 0
  model.cylinder(size / 2, size / 2, 0, h - 1, r, (x, y) => (bands && y % bands < 2 ? band : body))
  if (cap) model.cylinder(size / 2, size / 2, h - 2, h - 1, r + 1, capPal)
  m = meshModel(model, VOXEL * scale)
  meshCache.set(k, m)
  return m
}

// ---------- Lagerhalle ----------

export function warehouse(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, top } = setup(brush, b)
  const st = b.style
  const sheet = brush.mat(st.wall, { rough: 0.55, metal: 0.55 })
  const rib = brush.mat(shade(st.wall, 0.86), { rough: 0.5, metal: 0.6 })
  const plinth = brush.mat('#7d7a74', { rough: 0.95 })
  const doorM = brush.mat(st.door, { rough: 0.5, metal: 0.6 })
  const dark = brush.mat('#2a2c30', { rough: 0.7 })
  const trim = brush.mat(st.trim, { rough: 0.7 })
  const lamp = brush.mat('#ffd9a0', { group: 'emissive' })
  const base = Y0 + 16
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    // Rolltore an der Vorderseite (Breite 4 m, Höhe 4,5 m) im Abstand von ~7 m
    const doors = []
    if (front) {
      const n = Math.max(1, Math.floor(F.len / 112))
      const step = F.len / n
      for (let k = 0; k < n; k++) doors.push(Math.floor(step * k + step / 2 - 32))
    } else if (rng() < 0.5) doors.push(Math.floor(F.len / 2 - 24))
    const dw = front ? 64 : 48
    const dh = front ? 72 : 56
    const cuts = doors.map((u) => [u, Y0, u + dw, Y0 + dh])
    // Sockel und Wellblech mit Rippen (um die Tore herum)
    wallCut(F, 0, Y0, F.len, base, plinth, cuts, { yao: [0.5, 1] })
    const winV0 = top - 30
    const winV1 = top - 14
    const hasWin = side !== b.front
    wallCut(F, 0, base, F.len, top, sheet, [
      ...cuts,
      ...(hasWin ? [[8, winV0, F.len - 8, winV1]] : []),
    ])
    for (let u = 3; u < F.len - 3; u += 6) {
      const inDoor = doors.some((d) => u + 2 > d - 2 && u < d + dw + 2)
      const v0 = inDoor ? Y0 + dh + 2 : base
      if (hasWin) {
        F.box(u, v0, 0, u + 2, winV0, 1, rib, { lskip: L_IN })
        F.box(u, winV1, 0, u + 2, top, 1, rib, { lskip: L_IN })
      } else F.box(u, v0, 0, u + 2, top, 1, rib, { lskip: L_IN })
    }
    // Oberlichtband
    if (hasWin) {
      const n = Math.floor((F.len - 16) / 40)
      for (let k = 0; k < n; k++) {
        const a = 8 + k * 40
        window(F, a, winV0, 40, winV1 - winV0, {
          depth: 2,
          reveal: dark,
          frame: trim,
          glass: glassMat(brush, rng),
          lit: rng() < 0.3 ? 0.7 : 0,
          mullion: 'v',
        })
      }
      if (8 + n * 40 < F.len - 8) F.wall(8 + n * 40, winV0, F.len - 8, winV1, sheet)
    }
    // Tore mit Lamellen, Rahmen, Leuchte, Rampe
    for (const u of doors) {
      F.face('u', 1, u, Y0, Y0 + dh, -4, 0, dark)
      F.face('u', -1, u + dw, Y0, Y0 + dh, -4, 0, dark)
      F.face('v', -1, Y0 + dh, u, u + dw, -4, 0, dark)
      F.wall(u, Y0, u + dw, Y0 + dh, doorM, -4)
      for (let v = Y0 + 4; v < Y0 + dh; v += 4)
        F.box(u, v, -4, u + dw, v + 1, -3, doorM, { lskip: L_IN, tint: 0.78 })
      F.box(u - 3, Y0, 0, u, Y0 + dh + 3, 2, trim, { lskip: L_IN })
      F.box(u + dw, Y0, 0, u + dw + 3, Y0 + dh + 3, 2, trim, { lskip: L_IN })
      F.box(u - 3, Y0 + dh, 0, u + dw + 3, Y0 + dh + 3, 2, trim, { lskip: L_IN })
      F.box(u + dw / 2 - 4, Y0 + dh + 6, 0, u + dw / 2 + 4, Y0 + dh + 9, 4, lamp, { lskip: L_IN })
      F.box(u + dw / 2 - 5, Y0 + dh + 9, 0, u + dw / 2 + 5, Y0 + dh + 10, 5, dark, { lskip: L_IN })
      if (front && !b.landmark) {
        // Laderampe mit Puffern
        F.box(u - 6, Y0, 0, u + dw + 6, Y0 + 18, 24, plinth, { lskip: L_IN, gao: 0.6, gaoH: 6 })
        for (const pu of [u + 2, u + dw - 8])
          F.box(pu, Y0 + 6, 24, pu + 6, Y0 + 16, 27, dark, { lskip: L_IN })
      }
    }
  }
  // Dach: flaches Satteldach aus Blech mit Lichtbändern
  const roofM = brush.mat(shade(st.wall, 0.75), { rough: 0.5, metal: 0.6 })
  const ridge = X1 - X0 >= Z1 - Z0 ? 'x' : 'z'
  gableRoof(brush, X0, Z0, X1, Z1, top, 24, ridge, roofM, sheet, { over: 3, gable: 1, step: 2 })
  const sky = brush.mat('#9fb4c0', { rough: 0.1, group: 'glass' })
  const span = ridge === 'x' ? Z1 - Z0 : X1 - X0
  const len = ridge === 'x' ? X1 - X0 : Z1 - Z0
  for (let t = 24; t < len - 40; t += 64) {
    const a = Math.floor(span * 0.22)
    if (ridge === 'x') brush.box(X0 + t, top + 6, Z0 + a, X0 + t + 32, top + 9, Z0 + a + 12, sky)
    else brush.box(X0 + a, top + 6, Z0 + t, X0 + a + 12, top + 9, Z0 + t + 32, sky)
  }
  if (b.sign) neonSign(brush, frame, b.sign)
}

// ---------- Fabrik ----------

export function factory(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const wall = brush.mat(st.wall, { rough: 0.92 })
  const reveal = brush.mat(shade(st.wall, 0.7), { rough: 0.92 })
  const trim = brush.mat(st.trim, { rough: 0.85 })
  const frameM = brush.mat('#2b2e33', { rough: 0.5, metal: 0.6 })
  const bay = 64
  for (const side of SIDES) {
    const F = frame(side)
    for (let f = 0; f < b.floors; f++) {
      const v0 = f === 0 ? Y0 : Y0 + gH + (f - 1) * fH
      const v1 = f === 0 ? Y0 + gH : v0 + fH
      punched(F, v0, v1, {
        bay,
        winW: 40,
        winH: v1 - v0 - 22,
        winY: 12,
        depth: 4,
        reveal,
        frame: frameM,
        mullion: 'grid',
        sill: trim,
        lintel: trim,
        wall,
        rng,
        litP: 0.35,
        glassOf: () => glassMat(brush, rng),
        yao: (a) => (a === Y0 ? [0.5, 1] : null),
      })
    }
    const n = Math.max(1, Math.floor(F.len / bay))
    const off = Math.floor((F.len - n * bay) / 2)
    for (let k = 0; k <= n; k++) {
      const u = off + k * bay - 4
      if (u >= 0 && u + 8 <= F.len)
        F.box(u, Y0, 0, u + 8, top, 3, wall, { lskip: L_IN, tint: 0.95, gao: 0.6 })
    }
    band(F, top - 6, 6, 4, trim, side === 'n' || side === 's' ? 4 : 0)
  }
  const roof = brush.mat('#4b4a48', { rough: 0.95 })
  brush.quad(1, 1, top, Z0, X0, Z1, X1, roof)
  // Sheddach-Aufsätze (Glas nach Norden)
  const glassS = brush.mat('#8aa3b3', { rough: 0.1, group: 'glass' })
  const metal = brush.mat('#6c7277', { rough: 0.5, metal: 0.6 })
  for (let z = Z0 + 16; z + 40 < Z1 - 8; z += 56) {
    for (let s = 0; s < 8; s++)
      brush.box(X0 + 12, top + s * 3, z + s * 4, X1 - 12, top + s * 3 + 3, z + 32, metal, {
        skip: s ? NY : 0,
      })
    brush.quad(2, -1, z, X0 + 12, top, X1 - 12, top + 24, glassS)
  }
  // Schornstein
  if (b.chimney) {
    const r = 18
    const h = M(b.chimney.h)
    const mesh = cylinderMesh(r, h, ['#7d4a3a', '#5e3a2f', '#8a5442'], {
      bands: 48,
      cap: '#3a3836',
    })
    const cx = X0 + M(b.chimney.u)
    const cz = Z1 - 28
    brush.stamp(mesh, [cx, Y0, cz])
  }
  roofClutter(brush, rng, X0 + 6, Z0 + 6, X1 - 6, Z1 - 6, top, { stairs: false, ac: 2 })
}
