// Geschäftsgebäude: Ladenzeilen, Bürohäuser und Hochhäuser.
//
//   shops   Erdgeschoss mit Schaufenstern (nachts hell), Glastür, Markise in Streifen, Leuchtschrift;
//           darüber Wohnungen mit Gesimsen, Feuertreppe, Klimageräten. Brandwände an den Seiten.
//   office  Naturstein, Lisenen über alle Geschosse, hohe Fenster oder Bandfenster, Lobby, Kranzgesims
//   tower   Sockelbau (Lobby + Stein) und Turm mit Vorhangfassade: Glasfelder je Geschoss, vertikale Profile,
//           Brüstungsbänder, beleuchtete Krone, Technikaufbau, Antenne mit Flugwarnlicht, Hubschrauberlandeplatz
import { shade } from '../../omgo-farm/voxel/colors.js'
import { sideFrame, L_IN, L_DOWN, L_UP, NY } from './brush.js'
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
import { setup, door, doorBay, bayStart } from './buildings.js'
import { SIDES, OPPOSITE } from '../shared/geometry.js'

// ---------- Ladenzeile ----------

export function shops(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const wall = brush.mat(st.wall, { rough: 0.88 })
  const reveal = brush.mat(shade(st.wall, 0.72), { rough: 0.88 })
  const trim = brush.mat(st.trim, { rough: 0.75 })
  const frameM = brush.mat('#1f2226', { rough: 0.4, metal: 0.7 })
  const tile = brush.mat(st.variant % 2 ? '#2a2d33' : '#5a2e2e', { rough: 0.35 })
  const iron = brush.mat('#2b2d31', { rough: 0.55, metal: 0.75 })
  const acM = brush.mat('#c4c7c9', { rough: 0.5, metal: 0.35 })
  const shutterM = brush.mat('#8d9196', { rough: 0.5, metal: 0.7 })
  const awn = brush.mat(st.awning, { rough: 0.8 })
  const awnB = brush.mat('#efe9dc', { rough: 0.8 })
  const back = OPPOSITE[b.front]
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    if (front)
      shopfront(brush, F, b, {
        Y0,
        gH,
        rng,
        wall,
        trim,
        frameM,
        tile,
        reveal,
        awn,
        awnB,
        shutterM,
        st,
      })
    else if (side === back) {
      // Rückseite: Hintertür, kleine Fenster
      punched(F, Y0, Y0 + gH, {
        bay: 52,
        winW: 14,
        winH: 14,
        winY: 30,
        depth: 2,
        reveal,
        frame: frameM,
        wall,
        rng,
        litP: 0.2,
        glassOf: () => glassMat(brush, rng),
        yao: (v0) => (v0 === Y0 ? [0.5, 1] : null),
        cuts: [[20, Y0, 36, Y0 + 36]],
      })
      door(brush, F, 20, Y0, 16, 36, { reveal, panel: shutterM, frame: frameM, depth: 2, rng })
    } else F.wall(0, Y0, F.len, Y0 + gH, wall, 0, { yao: [0.5, 1] })
    // Obergeschosse: Fenster an Vorder- und Rückseite, Brandwände seitlich
    const floorsV = []
    for (let f = 1; f < b.floors; f++) {
      const v0 = Y0 + gH + (f - 1) * fH
      floorsV.push(v0)
      if (front || side === back) {
        punched(F, v0, v0 + fH, {
          bay: 40,
          winW: 18,
          winH: 26,
          winY: 11,
          depth: 3,
          reveal,
          frame: brush.mat(st.variant === 1 ? '#e8e2d4' : '#2b2e33', { rough: 0.5 }),
          sill: trim,
          lintel: trim,
          mullion: st.variant === 2 ? 'grid' : 'cross',
          wall,
          rng,
          litP: 0.5,
          acP: st.ac ? 0.2 : 0,
          ac: acM,
          glassOf: () => glassMat(brush, rng),
        })
        if (st.variant !== 2) band(F, v0 - 2, 3, 2, trim, side === 'n' || side === 's' ? 2 : 0)
      } else F.wall(0, v0, F.len, v0 + fH, wall)
    }
    // Kranzgesims
    if (front || side === back) {
      band(F, top - 6, 6, 4, trim, 0)
      for (let u = 4; u < F.len - 4; u += 8)
        F.box(u, top - 9, 0, u + 3, top - 6, 3, trim, { lskip: L_IN })
    }
    if (
      st.fireEscape &&
      side === (b.floors >= 4 ? back : 'none') &&
      floorsV.length >= 2 &&
      F.len >= 100
    )
      fireEscape(F, 16, 96, floorsV, iron)
  }
  // Brandwände ragen etwas über das Dach
  const roof = brush.mat('#4b4a48', { rough: 0.95 })
  brush.quad(1, 1, top, Z0, X0, Z1, X1, roof)
  parapet(brush, X0, Z0, X1, Z1, top, M(b.roofH), 3, wall, trim)
  roofClutter(brush, rng, X0 + 3, Z0 + 3, X1 - 3, Z1 - 3, top, {
    stairs: X1 - X0 > 140,
    ac: 1 + Math.floor(rng() * 3),
    tank: b.floors >= 4 && rng() < 0.4,
  })
  if (b.sign) neonSign(brush, frame, b.sign)
}

/** Schaufensterfront im Erdgeschoss */
function shopfront(brush, F, b, c) {
  const { Y0, gH, rng, wall, trim, frameM, tile, reveal, awn, awnB, shutterM, st } = c
  const len = F.len
  const dU = M(b.door.u) - 10
  const doorW = 20
  const closed = rng() < 0.18 // Rollladen unten
  const top = Y0 + gH
  const winTop = Y0 + 48
  // Sockel (Fliesen), Blende über den Fenstern
  wallCut(F, 0, Y0, len, Y0 + 8, tile, [[dU, Y0, dU + doorW, Y0 + 8]], { yao: [0.55, 1] })
  wallCut(F, 0, winTop, len, top, trim, null)
  // Pfeiler und Schaufenster zwischen den Pfeilern (Tür ausgespart)
  const piers = []
  for (let u = 0; u <= len; u += 56) piers.push(Math.min(u, len - 4))
  if (piers[piers.length - 1] < len - 4) piers.push(len - 4)
  const segs = []
  for (let k = 0; k < piers.length - 1; k++) segs.push([piers[k] + 4, piers[k + 1]])
  for (const p of piers) F.wall(p, Y0 + 8, p + 4, winTop, wall)
  for (const [a, e] of segs) {
    const pieces = [[a, e]]
    if (dU < e && dU + doorW > a) {
      pieces.length = 0
      if (dU - a > 2) pieces.push([a, dU - 2])
      if (e - (dU + doorW + 2) > 2) pieces.push([dU + doorW + 2, e])
      // Wandstücke neben der Tür
      F.wall(Math.max(a, dU - 2), Y0 + 8, dU, winTop, wall)
      F.wall(dU + doorW, Y0 + 8, Math.min(e, dU + doorW + 2), winTop, wall)
      F.wall(dU, Y0 + 40, dU + doorW, winTop, wall)
    }
    for (const [pa, pe] of pieces) {
      if (pe - pa < 6) {
        F.wall(pa, Y0 + 8, pe, winTop, wall)
        continue
      }
      if (closed) {
        F.wall(pa, Y0 + 8, pe, winTop, shutterM, 0)
        for (let v = Y0 + 10; v < winTop; v += 3)
          F.box(pa, v, 0, pe, v + 1, 1, shutterM, { lskip: L_IN, tint: 0.8 })
        continue
      }
      window(F, pa, Y0 + 8, pe - pa, winTop - Y0 - 8, {
        depth: 2,
        reveal,
        frame: frameM,
        glass: glassMat(brush, rng),
        lit: 0.75 + rng() * 0.25,
        mullion: pe - pa > 40 ? 'v' : null,
      })
    }
  }
  door(brush, F, dU, Y0, doorW, 40, { reveal, frame: frameM, glassDoor: true, depth: 6, rng })
  // Markise (gestreift, abgetreppt)
  if (st.variant % 2 === 0 && b.sign?.kind !== 'facade') {
    for (let s = 0; s < 4; s++) {
      const v = winTop + 6 - s * 3
      for (let u = 2; u < len - 2; u += 8)
        F.box(
          u,
          v,
          s * 5,
          Math.min(u + 8, len - 2),
          v + 3,
          s * 5 + 5,
          Math.floor(u / 8) % 2 ? awnB : awn,
          { lskip: L_IN },
        )
    }
    F.box(2, winTop - 8, 19, len - 2, winTop - 6, 20, awn, { lskip: L_IN })
  }
}

// ---------- Bürohaus ----------

export function office(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const stone = brush.mat(st.stone, { rough: 0.82 })
  const reveal = brush.mat(shade(st.stone, 0.75), { rough: 0.85 })
  const dark = brush.mat(shade(st.stone, 0.62), { rough: 0.7 })
  const frameM = brush.mat(st.mullion, { rough: 0.35, metal: 0.8 })
  const ribbon = st.variant === 2
  const bay = 56
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    const dBay = front ? doorBay(F, bay, b.door.u) : -1
    const du = front ? bayStart(F, bay, dBay) + 8 : 0
    // Lobby: hohe Verglasung
    punched(F, Y0, Y0 + gH, {
      bay,
      winW: 48,
      winH: gH - 14,
      winY: 4,
      depth: 3,
      reveal,
      frame: frameM,
      mullion: 'grid',
      wall: stone,
      rng,
      litP: 0.8,
      glassOf: () => glassMat(brush, rng),
      yao: (v0) => (v0 === Y0 ? [0.5, 1] : null),
      skipBay: (k) => k === dBay,
      cuts: front ? [[du, Y0, du + 40, Y0 + 48]] : null,
    })
    if (front)
      door(brush, F, du, Y0, 40, 48, {
        reveal,
        frame: frameM,
        glassDoor: true,
        depth: 8,
        canopy: dark,
        canopyD: 28,
        rng,
      })
    band(F, Y0 + gH - 4, 4, 3, dark, side === 'n' || side === 's' ? 3 : 0)
    for (let f = 1; f < b.floors; f++) {
      const v0 = Y0 + gH + (f - 1) * fH
      punched(F, v0, v0 + fH, {
        bay,
        winW: ribbon ? bay - 6 : 30,
        winH: ribbon ? 30 : 36,
        winY: ribbon ? 16 : 12,
        depth: ribbon ? 2 : 4,
        reveal,
        frame: frameM,
        mullion: ribbon ? 'v' : 'h',
        sill: ribbon ? null : dark,
        wall: stone,
        rng,
        litP: 0.38,
        glassOf: () => glassMat(brush, rng),
      })
    }
    // Lisenen zwischen den Feldern über alle Obergeschosse
    if (!ribbon) {
      const n = Math.max(1, Math.floor(F.len / bay))
      for (let k = 0; k <= n; k++) {
        const u = bayStart(F, bay, k) - 3
        if (u < 0 || u + 6 > F.len) continue
        F.box(u, Y0 + gH, 0, u + 6, top - 8, 2, stone, { lskip: L_IN, tint: 1.04 })
      }
    }
    band(F, top - 8, 8, 5, dark, side === 'n' || side === 's' ? 5 : 0)
  }
  const roof = brush.mat('#4b4a48', { rough: 0.95 })
  brush.quad(1, 1, top, Z0, X0, Z1, X1, roof)
  parapet(brush, X0, Z0, X1, Z1, top, M(b.roofH), 4, stone, dark)
  roofClutter(brush, rng, X0 + 4, Z0 + 4, X1 - 4, Z1 - 4, top, {
    antenna: rng() < 0.5 ? 60 + Math.floor(rng() * 60) : 0,
    wallMat: stone,
  })
  if (b.sign) neonSign(brush, frame, b.sign)
}

// ---------- Hochhaus ----------

export function tower(brush, b) {
  const { X0, Z0, X1, Z1, Y0, rng, frame, gH, fH, top } = setup(brush, b)
  const st = b.style
  const stone = brush.mat(st.stone, { rough: 0.8 })
  const reveal = brush.mat(shade(st.stone, 0.75), { rough: 0.85 })
  const mull = brush.mat(st.mullion, { rough: 0.3, metal: 0.85 })
  const spandrel = brush.mat(shade(st.glass, 0.8), { rough: 0.25, metal: 0.6 })
  const crown = brush.mat('#bfe6ff', { group: 'emissive' })
  const pod = b.podium
  const podTop = Y0 + gH + (pod.floors - 1) * fH
  const bay = 64
  // Sockelbau
  for (const side of SIDES) {
    const F = frame(side)
    const front = side === b.front
    const dBay = front ? doorBay(F, bay, b.door.u) : -1
    const du = front ? bayStart(F, bay, dBay) + 8 : 0
    punched(F, Y0, Y0 + gH, {
      bay,
      winW: 56,
      winH: gH - 16,
      winY: 4,
      depth: 4,
      reveal,
      frame: mull,
      mullion: 'grid',
      wall: stone,
      rng,
      litP: 0.85,
      glassOf: () => glassMat(brush, rng),
      yao: (v0) => (v0 === Y0 ? [0.5, 1] : null),
      skipBay: (k) => k === dBay,
      cuts: front ? [[du, Y0, du + 48, Y0 + 56]] : null,
    })
    if (front)
      door(brush, F, du, Y0, 48, 56, {
        reveal,
        frame: mull,
        glassDoor: true,
        depth: 10,
        canopy: mull,
        canopyD: 40,
        rng,
      })
    for (let f = 1; f < pod.floors; f++) {
      const v0 = Y0 + gH + (f - 1) * fH
      punched(F, v0, v0 + fH, {
        bay: 32,
        winW: 24,
        winH: 36,
        winY: 12,
        depth: 4,
        reveal,
        frame: mull,
        wall: stone,
        rng,
        litP: 0.4,
        glassOf: () => glassMat(brush, rng),
      })
    }
    band(F, podTop - 6, 6, 4, stone, side === 'n' || side === 's' ? 4 : 0)
  }
  brush.quad(1, 1, podTop, Z0, X0, Z1, X1, brush.mat('#55524e', { rough: 0.9 }))
  // Turm mit Vorhangfassade
  const inset = M(pod.inset)
  const tx0 = X0 + inset
  const tz0 = Z0 + inset
  const tx1 = X1 - inset
  const tz1 = Z1 - inset
  const mod = 24
  const crownFloors = 2
  for (const side of SIDES) {
    const F = sideFrame(brush, tx0, tz0, tx1, tz1, side)
    const n = Math.max(1, Math.floor(F.len / mod))
    const cut = (k) => Math.floor((k * F.len) / n)
    for (let v = podTop; v < top; v += fH) {
      const e = Math.min(top, v + fH)
      const isCrown = e > top - crownFloors * fH
      // Brüstungsband und Glas je Modul
      F.wall(0, v, F.len, v + 10, isCrown ? crown : spandrel)
      for (let k = 0; k < n; k++) {
        const lit = rng() < 0.42 ? 0.5 + rng() * 0.5 : 0
        F.wall(cut(k), v + 10, cut(k + 1), e, glassMat(brush, rng), 0, { lit })
      }
    }
    // Vertikale Profile
    for (let k = 0; k <= n; k++) {
      const u = Math.min(F.len - 2, Math.max(0, cut(k) - 1))
      F.box(u, podTop, 0, u + 2, top, 3, mull, { lskip: L_IN | L_DOWN })
    }
    // Geschossprofile alle 4 Geschosse (Gliederung)
    for (let v = podTop + fH * 4; v < top - fH; v += fH * 4)
      band(F, v, 2, 2, mull, side === 'n' || side === 's' ? 2 : 0)
  }
  // Dach: Technikgeschoss, Antenne, ggf. Landeplatz
  const roofM = brush.mat('#3f4145', { rough: 0.9 })
  brush.quad(1, 1, top, tz0, tx0, tz1, tx1, roofM)
  parapet(brush, tx0, tz0, tx1, tz1, top, M(b.roofH), 4, spandrel, mull)
  const w = tx1 - tx0
  const d = tz1 - tz0
  const helipad = w > 200 && d > 200 && rng() < 0.6
  if (helipad) {
    const white = brush.mat('#e8e6df', { rough: 0.7 })
    const pad = brush.mat('#2f3134', { rough: 0.85 })
    const cx = tx0 + Math.floor(w / 2)
    const cz = tz0 + Math.floor(d / 2)
    brush.box(cx - 80, top, cz - 80, cx + 80, top + 3, cz + 80, pad)
    // "H"
    brush.box(cx - 30, top + 3, cz - 40, cx - 20, top + 4, cz + 40, white)
    brush.box(cx + 20, top + 3, cz - 40, cx + 30, top + 4, cz + 40, white)
    brush.box(cx - 20, top + 3, cz - 5, cx + 20, top + 4, cz + 5, white)
    for (const [x, z] of [
      [cx - 78, cz - 78],
      [cx + 74, cz - 78],
      [cx - 78, cz + 74],
      [cx + 74, cz + 74],
    ])
      brush.box(x, top + 3, z, x + 4, top + 6, z + 4, brush.mat('#ffcf5a', { group: 'emissive' }))
  } else {
    const mx0 = tx0 + Math.floor(w * 0.25)
    const mz0 = tz0 + Math.floor(d * 0.25)
    const mx1 = tx1 - Math.floor(w * 0.25)
    const mz1 = tz1 - Math.floor(d * 0.25)
    brush.box(mx0, top, mz0, mx1, top + 56, mz1, spandrel, { gao: 0.7, top: roofM })
    for (let u = mx0 + 4; u < mx1 - 2; u += 6)
      brush.box(u, top + 8, mz1, u + 2, top + 50, mz1 + 1, mull)
    const ax = Math.floor((mx0 + mx1) / 2)
    const az = Math.floor((mz0 + mz1) / 2)
    const ah = 120 + Math.floor(rng() * 160)
    brush.box(ax - 2, top + 56, az - 2, ax + 2, top + 56 + ah, az + 2, mull)
    brush.box(
      ax - 3,
      top + 56 + ah,
      az - 3,
      ax + 3,
      top + 62 + ah,
      az + 3,
      brush.mat('#ff2a1f', { group: 'emissive', lit: 1 }),
    )
  }
  if (b.sign) neonSign(brush, frame, b.sign)
}
