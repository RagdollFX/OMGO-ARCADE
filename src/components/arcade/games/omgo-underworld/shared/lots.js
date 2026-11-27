// Bezirksvorlagen: wie die 44 × 44 m Grundstücksfläche eines Blocks bebaut wird.
//
// Jede Vorlage platziert Gebäude (mit Typ, Stockwerken, Stil, Tür, Leuchtschrift), Böden, Sonderbauten (features),
// Props und Autos auf Grundstücken. Gebäude bekommen ihre Stilwerte (Farben, Varianten) bereits hier – der Mesher
// liest sie nur. Feste Orte (LANDMARKS) belegen immer dasselbe Grundstück ihrer Zelle.
import { CITY } from './config.js'
import { LANDMARK_BY_CELL } from './districts.js'
import { PARK_MIX, TYPE_PAINTS } from './vehicles.js'
import { facePoint, faceLen, FACE_NORMAL, snap } from './geometry.js'
import { FOOD_SIGNS } from './interiors.js'

const C = CITY.cell
const L0 = CITY.lot0

/** Bezirke mit städtischer Straßengestaltung (Zebrastreifen, Möbel) */
export const URBAN = new Set(['downtown', 'entertainment', 'projects', 'suburbs', 'park', 'hills'])

// ---------- Paletten ----------
const PAL = {
  brick: ['#8a4a3a', '#9c6449', '#6f463b', '#a5735a', '#7b5a4c', '#5e4a46'],
  concrete: ['#a7a196', '#8c8984', '#b5ad9d', '#76797a'],
  stucco: ['#cdbb9b', '#b58d6e', '#d8cfbd', '#8fa0a6', '#a8786a', '#c6a77f', '#6e8076', '#9b7f8f'],
  stone: ['#bdb4a4', '#a39c90', '#cfc8b8', '#8d8780', '#b7a58c'],
  glass: ['#2b3d4f', '#34424d', '#2f4a4a', '#3e3a33', '#28323e', '#3a4a5c'],
  mullion: ['#c2c6ca', '#25272b', '#b39d72', '#7f878f'],
  metal: ['#7b858c', '#5f6e78', '#8f765a', '#6d7d64', '#9ea4a7', '#9a5436', '#4f6070'],
  siding: ['#ddd6c6', '#b9c6cc', '#cdb791', '#a3b69d', '#e4cba9', '#a9abb0', '#c7a9a2'],
  roof: ['#5b3c33', '#3e4348', '#6c4b3b', '#4b5661', '#5e5a52'],
  awning: ['#9e2338', '#1d5d78', '#2b6a3e', '#c28a1c', '#58307a', '#23262b'],
  neon: ['#ff3fa4', '#38e1ff', '#ffd23f', '#7cff5a', '#ff6a3d', '#b36bff', '#ff4d4d'],
  container: ['#9b3b2a', '#2d5b8a', '#2f7a52', '#c98a2b', '#d8d5cc', '#7a3f6b', '#3f4b55'],
}
const NIGHT_SIGNS = [
  'BAR',
  'CLUB',
  'LIVE',
  'JAZZ',
  'LOUNGE',
  'DISCO',
  'POOL',
  'HOTEL',
  'MOTEL',
  'BEER',
  'KARAOKE',
  'GIRLS',
  'SHOTS',
  '24H',
  'TATTOO',
  'GAMES',
  // Imbisse bis spät in die Nacht (begehbar)
  'PIZZA',
  'KEBAB',
  'NOODLE',
  'BURGER',
  'TACOS',
]
const DAY_SIGNS = [
  'PIZZA',
  'LIQUOR',
  'DINER',
  'DELI',
  'NOODLE',
  'KEBAB',
  'SUSHI',
  'BURGER',
  'DONUTS',
  'PHONE',
  'CASH',
  'GOLD',
  'VIDEO',
  'WASH',
  'CHECKS',
  'MARKET',
  'TAXI',
  '24H',
  'TACOS',
  'BOOKS',
]

const pick = (rng, list) => list[Math.floor(rng() * list.length)]
const between = (rng, a, b) => a + Math.floor(rng() * (b - a + 1))

/** Grundstücksfläche der Zelle */
export function lotArea(d) {
  return { x0: d.ox + L0, z0: d.oz + L0, x1: d.ox + C - L0, z1: d.oz + C - L0 }
}

function frontOf(d, x0, z0, x1, z1) {
  const A = lotArea(d)
  const dist = [
    ['n', z0 - A.z0],
    ['s', A.z1 - z1],
    ['w', x0 - A.x0],
    ['e', A.x1 - x1],
  ]
  dist.sort((a, b) => a[1] - b[1])
  return dist[0][0]
}

/** Gehwegabschnitt freihalten (Einfahrt, Tür): side = Zellseite, Weltkoordinate entlang der Seite */
function block(d, side, w0, w1) {
  const o = side === 'n' || side === 's' ? d.ox : d.oz
  d.blocked[side].push([w0 - o, w1 - o])
}

function ground(d, x0, z0, x1, z1, kind, extra = {}) {
  d.ground.push({
    x0: snap(x0),
    z0: snap(z0),
    x1: snap(x1),
    z1: snap(z1),
    y: d.base,
    kind,
    ...extra,
  })
}

function feature(d, f) {
  d.features.push(f)
  return f
}

function prop(d, type, x, z, rot = 0, v = 0) {
  d.props.push({ type, x: snap(x), y: d.base, z: snap(z), rot, v })
}

function weighted(rng, table) {
  const entries = Object.entries(table)
  let sum = 0
  for (const [, w] of entries) sum += w
  let r = rng() * sum
  for (const [k, w] of entries) if ((r -= w) <= 0) return k
  return entries[0][0]
}

/** Geparktes Auto (Straße, Einfahrt oder Parkplatz) */
export function parkedCar(d, rng, x, z, yaw, type = null) {
  const t = type ?? weighted(rng, PARK_MIX[d.district] ?? PARK_MIX.suburbs)
  const paints = TYPE_PAINTS[t]
  const paint = paints[Math.floor(rng() * paints.length)]
  d.parked.push({ id: `pk:${d.i}:${d.j}:${d.parked.length}`, type: t, paint, x, z, yaw })
}

/**
 * Gebäude anlegen. o: { floors, floorH, groundH, roofH, front, style, sign, name, landmark, door, … }
 * Höhe h = Erdgeschoss + weitere Etagen + Dach (für Kollision/Sichtlinien und das Mesh).
 */
function building(d, rng, type, x0, z0, x1, z1, o = {}) {
  const b = {
    id: `${d.key}:b${d.buildings.length}`,
    type,
    x0: snap(x0),
    z0: snap(z0),
    x1: snap(x1),
    z1: snap(z1),
    y0: d.base,
    floors: o.floors ?? 3,
    floorH: o.floorH ?? 3.25,
    groundH: o.groundH ?? o.floorH ?? 3.25,
    roofH: o.roofH ?? 0,
    front: o.front ?? frontOf(d, x0, z0, x1, z1),
    seed: Math.floor(rng() * 2 ** 31),
    style: o.style ?? {},
    district: d.district,
  }
  b.h = b.groundH + (b.floors - 1) * b.floorH + b.roofH
  for (const k of ['name', 'landmark', 'podium', 'upper', 'chimney'])
    if (o[k] !== undefined) b[k] = o[k]
  // Tür auf der Vorderseite
  const len = faceLen(b, b.front)
  const du = snap(o.doorU ?? len / 2)
  const [dx, dz] = facePoint(b, b.front, du, 0)
  const [nx, nz] = FACE_NORMAL[b.front]
  b.door = { u: du, x: dx, z: dz, nx, nz, w: o.doorW ?? 1.5 }
  // Liegt die Vorderseite an der Straße, bleibt der Gehweg davor frei
  const A = lotArea(d)
  const atStreet = {
    n: b.z0 - A.z0 < 3,
    s: A.z1 - b.z1 < 3,
    w: b.x0 - A.x0 < 3,
    e: A.x1 - b.x1 < 3,
  }[b.front]
  if (atStreet) {
    const w = b.front === 'n' || b.front === 's' ? dx : dz
    block(d, b.front, w - 1.6, w + 1.6)
  }
  if (o.sign) b.sign = placeSign(b, o.sign)
  // begehbar: eigenes Apartment, Pfandhaus, Läden mit Essens-Schild
  if (b.landmark === 'home') b.enter = 'home'
  else if (b.landmark === 'pawn') b.enter = 'pawn'
  else if (b.landmark === 'bank')
    b.enter = 'bank' // nur während eines Überfalls (client/heist.js)
  else if (type === 'shops' && o.sign && FOOD_SIGNS.has(o.sign.text)) b.enter = 'food'
  d.buildings.push(b)
  return b
}

/** Leuchtschrift positionieren (Lage bestimmt der Mesher, die Lichtquelle braucht hier schon die Weltposition) */
function placeSign(b, s) {
  const side = s.side ?? b.front
  const len = faceLen(b, side)
  const sign = { text: s.text, color: s.color, kind: s.kind ?? 'facade', side }
  if (sign.kind === 'blade') {
    sign.u = snap(s.u ?? Math.min(len - 1, 1.5))
    sign.y = b.y0 + b.groundH + 0.5
    sign.h = Math.min(b.h - b.groundH - 0.5, 1.1 * sign.text.length + 0.6)
  } else if (sign.kind === 'roof') {
    sign.u = snap(len / 2)
    sign.y = b.y0 + b.h + 0.4
    sign.h = 2.2
  } else {
    // Fassade: in der Blende über dem Erdgeschoss (Läden) bzw. über dem Vordach
    sign.u = snap(s.u ?? len / 2)
    sign.y = b.y0 + b.groundH - (b.type === 'shops' ? 1.125 : 0.9375)
    sign.h = 0.875
  }
  // Lichtquelle mit Abstand zur Fassade (sonst überstrahlt das Punktlicht die Wand direkt dahinter)
  const out = sign.kind === 'blade' ? 2.2 : 2.6
  const [lx, lz] = facePoint(b, side, sign.u, out)
  sign.lx = lx
  sign.lz = lz
  sign.ly = sign.y + (sign.kind === 'blade' ? sign.h / 2 : sign.h * 0.5)
  return sign
}

// ---------- Bezirke ----------

function downtown(d, rng, lm) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'plaza')
  const r = lm ? 0.1 : rng()
  let lots
  if (r < 0.3) lots = [A]
  else if (r < 0.7) {
    lots =
      rng() < 0.5
        ? [
            { ...A, z1: A.z0 + 21.5 },
            { ...A, z0: A.z0 + 22.5 },
          ]
        : [
            { ...A, x1: A.x0 + 21.5 },
            { ...A, x0: A.x0 + 22.5 },
          ]
  } else {
    const m = 21.5
    lots = [
      { x0: A.x0, z0: A.z0, x1: A.x0 + m, z1: A.z0 + m },
      { x0: A.x1 - m, z0: A.z0, x1: A.x1, z1: A.z0 + m },
      { x0: A.x0, z0: A.z1 - m, x1: A.x0 + m, z1: A.z1 },
      { x0: A.x1 - m, z0: A.z1 - m, x1: A.x1, z1: A.z1 },
    ]
  }
  lots.forEach((L, idx) => {
    const isLm = lm && lm.slot === idx
    const area = (L.x1 - L.x0) * (L.z1 - L.z0)
    const style = {
      stone: pick(rng, PAL.stone),
      glass: pick(rng, PAL.glass),
      mullion: pick(rng, PAL.mullion),
      variant: between(rng, 0, 2),
    }
    const towerLike = isLm ? lm.kind === 'tower' : area > 700 && rng() < 0.7
    if (towerLike) {
      const inset = isLm ? 2 : between(rng, 2, 4)
      const x0 = L.x0 + inset
      const z0 = L.z0 + inset
      const x1 = L.x1 - inset
      const z1 = L.z1 - inset
      const podFloors = between(rng, 2, 3)
      const shaft = Math.min(x1 - x0, z1 - z0) > 24 ? between(rng, 3, 5) : between(rng, 1, 3)
      const floors = isLm ? lm.floors : between(rng, 14, area > 1500 ? 36 : 26)
      building(d, rng, 'tower', x0, z0, x1, z1, {
        floors,
        floorH: 3.6,
        groundH: 5.2,
        roofH: 2.5,
        style,
        podium: { floors: podFloors, inset: shaft },
        name: isLm ? lm.name : undefined,
        landmark: isLm ? lm.id : undefined,
        sign: isLm && lm.sign ? { text: lm.sign, color: '#9fe3ff', kind: 'facade' } : null,
        doorW: 3,
      })
      // Pflanzkübel und Bänke auf dem Platz
      for (const [px, pz] of [
        [x0 - inset / 2, z0 - inset / 2],
        [x1 + inset / 2, z0 - inset / 2],
        [x0 - inset / 2, z1 + inset / 2],
        [x1 + inset / 2, z1 + inset / 2],
      ])
        if (inset >= 2 && rng() < 0.75) prop(d, 'planter', px, pz, 0, between(rng, 0, 1))
    } else {
      const inset = rng() < 0.5 ? 0.5 : 1.5
      building(d, rng, 'office', L.x0 + inset, L.z0 + inset, L.x1 - inset, L.z1 - inset, {
        floors: isLm ? lm.floors : between(rng, 5, 13),
        floorH: 3.5,
        groundH: 4.5,
        roofH: 1.2,
        style,
        name: isLm ? lm.name : undefined,
        landmark: isLm ? lm.id : undefined,
        sign:
          isLm && lm.sign
            ? { text: lm.sign, color: lm.id === 'police' ? '#5aa8ff' : '#ffffff', kind: 'facade' }
            : null,
        doorW: 2.5,
      })
    }
  })
}

function park(d, rng) {
  const A = lotArea(d)
  const cx = (A.x0 + A.x1) / 2
  const cz = (A.z0 + A.z1) / 2
  ground(d, A.x0, A.z0, A.x1, A.z1, 'grass')
  // Wege: Nord-Süd durchgehend, Ost-West in zwei Hälften (keine überlappenden Flächen), Platz in der Mitte
  ground(d, cx - 1.5, A.z0, cx + 1.5, cz - 7, 'path', { lift: 1 })
  ground(d, cx - 1.5, cz + 7, cx + 1.5, A.z1, 'path', { lift: 1 })
  ground(d, A.x0, cz - 1.5, cx - 7, cz + 1.5, 'path', { lift: 1 })
  ground(d, cx + 7, cz - 1.5, A.x1, cz + 1.5, 'path', { lift: 1 })
  ground(d, cx - 7, cz - 7, cx + 7, cz + 7, 'paving', { lift: 1 })
  feature(d, {
    kind: 'fountain',
    x: cx,
    z: cz,
    r: 3.5,
    x0: cx - 3.5,
    z0: cz - 3.5,
    x1: cx + 3.5,
    z1: cz + 3.5,
    h: 1,
    solid: true,
  })
  for (const t of [-14, 14]) {
    prop(d, 'bench', cx + 2.4, cz + t, -Math.PI / 2)
    prop(d, 'bench', cx + t, cz - 2.4, Math.PI)
    prop(d, 'lamp', cx - 2.2, cz + t, Math.PI / 2, 2)
    prop(d, 'lamp', cx + t, cz + 2.2, 0, 2)
  }
  for (const [x, z] of [
    [cx - 6.5, cz - 6.5],
    [cx + 6.5, cz - 6.5],
    [cx - 6.5, cz + 6.5],
    [cx + 6.5, cz + 6.5],
  ])
    prop(d, 'bench', x, z, Math.atan2(x - cx, z - cz) > 0 ? Math.PI / 2 : -Math.PI / 2)
  // Bäume in den vier Rasenvierteln
  for (const [qx, qz] of [
    [A.x0, A.z0],
    [cx + 1.5, A.z0],
    [A.x0, cz + 1.5],
    [cx + 1.5, cz + 1.5],
  ]) {
    for (let k = 0; k < 6; k++) {
      const x = qx + 2.5 + rng() * 15
      const z = qz + 2.5 + rng() * 15
      if (Math.abs(x - cx) < 9 && Math.abs(z - cz) < 9) continue
      prop(d, rng() < 0.75 ? 'oak' : 'tree', x, z, rng() * 6.28, between(rng, 0, 2))
    }
    if (rng() < 0.7)
      feature(d, {
        kind: 'hedge',
        x0: qx + 4,
        z0: qz + 9,
        x1: qx + 4 + 1.25,
        z1: qz + 14,
        h: 1.1,
        solid: true,
      })
  }
}

function shopStyle(rng, night) {
  return {
    wall: pick(
      rng,
      night ? [...PAL.stucco, ...PAL.brick] : [...PAL.stucco, ...PAL.brick, ...PAL.siding],
    ),
    trim: pick(rng, ['#e6dcc8', '#3b3f45', '#cfc4ae', '#2f3a3f', '#d9d0bd']),
    awning: pick(rng, PAL.awning),
    variant: between(rng, 0, 3),
    fireEscape: rng() < 0.35,
    ac: rng() < 0.6,
  }
}

/** Reihe aus Geschäftshäusern entlang einer Seite (Entertainment, Läden in anderen Bezirken) */
function shopRow(d, rng, side, t0, t1, depth, o) {
  const A = lotArea(d)
  let t = t0
  let n = 0
  while (t < t1 - 0.5) {
    let w = Math.min(t1 - t, snap(o.minW + rng() * (o.maxW - o.minW)))
    if (t1 - (t + w) < o.minW) w = t1 - t
    // fester Ort an Position lm.slot der ersten Reihe (z. B. Pfandhaus als zweiter Laden)
    const lmHere = o.lm && o.first && n === o.lm.slot
    if (lmHere) w = Math.min(t1 - t, 22)
    if (o.alley && t <= o.alley && t + w > o.alley) {
      // Durchfahrt zum Hinterhof
      const a0 = Math.max(t, o.alley - 2)
      if (a0 - t >= 6) w = a0 - t
      else {
        t = o.alley + 2
        continue
      }
    }
    let x0, z0, x1, z1
    if (side === 'n') [x0, z0, x1, z1] = [t, A.z0, t + w, A.z0 + depth]
    else if (side === 's') [x0, z0, x1, z1] = [t, A.z1 - depth, t + w, A.z1]
    else if (side === 'w') [x0, z0, x1, z1] = [A.x0, t, A.x0 + depth, t + w]
    else [x0, z0, x1, z1] = [A.x1 - depth, t, A.x1, t + w]
    const night = o.night
    const signText = lmHere ? o.lm.sign : pick(rng, night ? NIGHT_SIGNS : DAY_SIGNS)
    const color = lmHere ? (o.lm.id === 'casino' ? '#ffd23f' : '#ff3fa4') : pick(rng, PAL.neon)
    const signed = lmHere || rng() < (night ? 0.85 : 0.55)
    const floors = lmHere ? o.lm.floors : between(rng, o.floors[0], o.floors[1])
    const blade = !lmHere && signed && floors >= 3 && rng() < 0.4
    building(d, rng, 'shops', x0, z0, x1, z1, {
      floors,
      floorH: 3.1,
      groundH: 4.25,
      roofH: 0.9,
      front: side,
      style: shopStyle(rng, night),
      name: lmHere ? o.lm.name : undefined,
      landmark: lmHere ? o.lm.id : undefined,
      sign: signed
        ? {
            text: signText,
            color,
            kind: lmHere && o.lm.id === 'casino' ? 'roof' : blade ? 'blade' : 'facade',
            u: blade ? 1.2 : undefined,
          }
        : null,
      doorU: w > 10 ? snap(w * 0.3) : undefined,
    })
    t += w
    n++
  }
}

function entertainment(d, rng, lm) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'concrete')
  const depth = 13
  const opt = { minW: 8, maxW: 15, floors: [2, 6], night: true, lm }
  shopRow(d, rng, 'n', A.x0, A.x1, depth, { ...opt, first: true })
  shopRow(d, rng, 's', A.x0, A.x1, depth, opt)
  shopRow(d, rng, 'w', A.z0 + depth, A.z1 - depth, depth, opt)
  shopRow(d, rng, 'e', A.z0 + depth, A.z1 - depth, depth, { ...opt, alley: (A.z0 + A.z1) / 2 })
  // Hinterhof mit Müllcontainern
  const yx0 = A.x0 + depth
  const yz0 = A.z0 + depth
  ground(d, yx0, yz0, A.x1 - depth, A.z1 - depth, 'yard')
  ground(d, A.x1 - depth, (A.z0 + A.z1) / 2 - 2, A.x1, (A.z0 + A.z1) / 2 + 2, 'yard')
  block(d, 'e', (A.z0 + A.z1) / 2 - 2.5, (A.z0 + A.z1) / 2 + 2.5)
  prop(d, 'dumpster', yx0 + 2, yz0 + 1.2, 0, between(rng, 0, 2))
  prop(d, 'dumpster', yx0 + 5, yz0 + 1.2, 0, between(rng, 0, 2))
  if (rng() < 0.6) prop(d, 'crate', yx0 + 1.2, yz0 + 15, 0)
  if (rng() < 0.7) parkedCar(d, rng, A.x1 - depth - 3, (A.z0 + A.z1) / 2 + 4, 0)
}

function aptStyle(rng) {
  const brick = rng() < 0.7
  return {
    wall: brick ? pick(rng, PAL.brick) : pick(rng, PAL.concrete),
    trim: pick(rng, ['#b9b3a6', '#cfc8b8', '#8c8984', '#d8d2c4']),
    frame: rng() < 0.5 ? '#2c2e31' : '#d6d2c6',
    fireEscape: rng() < 0.75,
    balconies: !brick && rng() < 0.7,
    ac: rng() < 0.8,
    boarded: rng() < 0.5,
    variant: between(rng, 0, 2),
  }
}

function projects(d, rng, lm) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'lawn-worn')
  if (lm?.kind === 'shops') {
    // Ladenzeile an der Nordseite (mit dem festen Ort), dahinter ein Wohnblock und Parkplatz
    shopRow(d, rng, 'n', A.x0, A.x1, 13, {
      minW: 8,
      maxW: 13,
      floors: [2, 4],
      night: false,
      lm,
      first: true,
    })
    building(d, rng, 'apartment', A.x0 + 1, A.z0 + 16, A.x0 + 16, A.z1 - 1, {
      floors: between(rng, 5, 8),
      floorH: 3.0,
      groundH: 3.4,
      roofH: 1.0,
      front: 'w',
      style: aptStyle(rng),
    })
    parkingLot(d, rng, A.x0 + 19, A.z0 + 16, A.x1 - 1, A.z1 - 1, 'e')
    return
  }
  const layout = lm ? 0 : Math.floor(rng() * 3)
  const isHome = lm?.id === 'home'
  if (layout === 0) {
    building(d, rng, 'apartment', A.x0 + 2, A.z0 + 1.5, A.x1 - 2, A.z0 + 15.5, {
      floors: lm && lm.slot === 0 ? lm.floors : between(rng, 5, 8),
      floorH: 3.0,
      groundH: 3.4,
      roofH: 1.0,
      front: 'n',
      style: aptStyle(rng),
      name: lm && lm.slot === 0 ? lm.name : undefined,
      landmark: lm && lm.slot === 0 ? lm.id : undefined,
      doorU: isHome ? 12 : undefined,
    })
    building(d, rng, 'apartment', A.x0 + 5, A.z1 - 15.5, A.x1 - 7, A.z1 - 1.5, {
      floors: between(rng, 4, 9),
      floorH: 3.0,
      groundH: 3.4,
      roofH: 1.0,
      front: 's',
      style: aptStyle(rng),
    })
    // Basketballplatz im Hof
    const cz = (A.z0 + A.z1) / 2
    feature(d, { kind: 'court', x0: A.x0 + 6, z0: cz - 4.5, x1: A.x0 + 22, z1: cz + 4.5 })
    for (const x of [A.x0 + 6.75, A.x0 + 21.25])
      prop(d, 'hoop', x, cz, x < A.x0 + 10 ? Math.PI / 2 : -Math.PI / 2)
    feature(d, {
      kind: 'fence',
      style: 'chain',
      x0: A.x0 + 5.5,
      z0: cz - 5,
      x1: A.x0 + 22.5,
      z1: cz - 4.875,
      h: 2.6,
      solid: true,
    })
    feature(d, {
      kind: 'fence',
      style: 'chain',
      x0: A.x0 + 5.5,
      z0: cz + 4.875,
      x1: A.x0 + 22.5,
      z1: cz + 5,
      h: 2.6,
      solid: true,
    })
    prop(d, 'bench', A.x0 + 28, cz - 2, 0)
    prop(d, 'bin', A.x0 + 30, cz - 2.2, 0)
    if (rng() < 0.6) prop(d, 'tree', A.x1 - 6, cz, 0, between(rng, 0, 2))
    return
  }
  if (layout === 1) {
    building(d, rng, 'apartment', A.x0 + 2, A.z0 + 2, A.x0 + 20, A.z0 + 20, {
      floors: between(rng, 9, 12),
      floorH: 3.0,
      groundH: 3.4,
      roofH: 1.0,
      front: rng() < 0.5 ? 'n' : 'w',
      style: aptStyle(rng),
    })
    parkingLot(d, rng, A.x0 + 1, A.z0 + 24, A.x1 - 1, A.z1 - 1, 's')
    const cz = A.z0 + 11
    feature(d, { kind: 'court', x0: A.x0 + 24, z0: cz - 4.5, x1: A.x0 + 40, z1: cz + 4.5 })
    for (const x of [A.x0 + 24.75, A.x0 + 39.25])
      prop(d, 'hoop', x, cz, x < A.x0 + 30 ? Math.PI / 2 : -Math.PI / 2)
    feature(d, {
      kind: 'fence',
      style: 'chain',
      x0: A.x0 + 23.5,
      z0: cz - 5,
      x1: A.x0 + 40.5,
      z1: cz - 4.875,
      h: 2.6,
      solid: true,
    })
    return
  }
  building(d, rng, 'apartment', A.x0 + 1, A.z0 + 1, A.x1 - 1, A.z0 + 14, {
    floors: between(rng, 5, 8),
    floorH: 3.0,
    groundH: 3.4,
    roofH: 1.0,
    front: 'n',
    style: aptStyle(rng),
  })
  building(d, rng, 'apartment', A.x0 + 1, A.z0 + 16, A.x0 + 14, A.z1 - 1, {
    floors: between(rng, 4, 7),
    floorH: 3.0,
    groundH: 3.4,
    roofH: 1.0,
    front: 'w',
    style: aptStyle(rng),
  })
  parkingLot(d, rng, A.x0 + 17, A.z0 + 17, A.x1 - 1, A.z1 - 1, 'e')
}

/** Parkplatz mit Markierungen und einigen Autos; access = Seite der Zufahrt */
function parkingLot(d, rng, x0, z0, x1, z1, access) {
  ground(d, x0, z0, x1, z1, 'lot')
  const y = d.base
  const rows = []
  const horizontal = x1 - x0 >= z1 - z0
  if (horizontal) {
    for (let x = x0 + 1; x + 2.75 <= x1 - 1; x += 2.75) rows.push(x)
    for (const x of rows) {
      d.marks.push({ x0: x, z0: z0 + 0.5, x1: x + 0.125, z1: z0 + 5.5, color: 'white', y })
      d.marks.push({ x0: x, z0: z1 - 5.5, x1: x + 0.125, z1: z1 - 0.5, color: 'white', y })
      if (rng() < 0.4) parkedCar(d, rng, x + 1.375, z0 + 3, 0)
      if (rng() < 0.35) parkedCar(d, rng, x + 1.375, z1 - 3, Math.PI)
    }
  } else {
    for (let z = z0 + 1; z + 2.75 <= z1 - 1; z += 2.75) rows.push(z)
    for (const z of rows) {
      d.marks.push({ x0: x0 + 0.5, z0: z, x1: x0 + 5.5, z1: z + 0.125, color: 'white', y })
      d.marks.push({ x0: x1 - 5.5, z0: z, x1: x1 - 0.5, z1: z + 0.125, color: 'white', y })
      if (rng() < 0.4) parkedCar(d, rng, x0 + 3, z + 1.375, Math.PI / 2)
      if (rng() < 0.35) parkedCar(d, rng, x1 - 3, z + 1.375, -Math.PI / 2)
    }
  }
  const mid = access === 'n' || access === 's' ? (x0 + x1) / 2 : (z0 + z1) / 2
  block(d, access, mid - 3, mid + 3)
}

function industrial(d, rng, lm) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'concrete')
  const style = () => ({
    wall: pick(rng, PAL.metal),
    trim: pick(rng, ['#d8d2c4', '#3a3d40', '#c9a33a', '#8c8984']),
    door: pick(rng, ['#9ea4a7', '#c9a33a', '#6d7d64', '#a8553a']),
    variant: between(rng, 0, 2),
  })
  const layout = lm ? 0 : Math.floor(rng() * 3)
  if (layout === 0) {
    building(d, rng, 'warehouse', A.x0 + 2, A.z0 + 2, A.x1 - 2, A.z0 + 26, {
      floors: 1,
      groundH: between(rng, 8, 11),
      roofH: 1.5,
      front: 's',
      style: style(),
      name: lm?.name,
      landmark: lm?.id,
      sign: lm?.sign
        ? { text: lm.sign, color: '#ffb347', kind: 'facade' }
        : rng() < 0.3
          ? {
              text: pick(rng, ['TOOLS', 'STEEL', 'AUTO', 'PARTS', 'CARGO']),
              color: pick(rng, PAL.neon),
              kind: 'facade',
            }
          : null,
      doorW: 4,
    })
    yard(d, rng, A.x0 + 2, A.z0 + 28, A.x1 - 2, A.z1 - 1)
    return
  }
  if (layout === 1) {
    for (const [x0, x1] of [
      [A.x0 + 1, A.x0 + 20],
      [A.x1 - 20, A.x1 - 1],
    ])
      building(d, rng, 'warehouse', x0, A.z0 + 2, x1, A.z1 - 12, {
        floors: 1,
        groundH: between(rng, 7, 10),
        roofH: 1.5,
        front: 'n',
        style: style(),
        doorW: 4,
      })
    yard(d, rng, A.x0 + 1, A.z1 - 10, A.x1 - 1, A.z1 - 1)
    return
  }
  // Fabrik (Ziegel, Schornstein) und Tanks
  building(d, rng, 'factory', A.x0 + 2, A.z0 + 2, A.x0 + 28, A.z0 + 22, {
    floors: between(rng, 2, 3),
    floorH: 4.2,
    groundH: 5,
    roofH: 1.2,
    front: 'n',
    style: { wall: pick(rng, PAL.brick), trim: '#b9b3a6', variant: between(rng, 0, 2) },
    chimney: { u: 6, h: between(rng, 18, 26) },
  })
  for (const [x, z] of [
    [A.x0 + 34, A.z0 + 7],
    [A.x0 + 34, A.z0 + 16],
  ])
    feature(d, {
      kind: 'tank',
      x,
      z,
      r: 3.25,
      h: between(rng, 7, 10),
      x0: x - 3.25,
      z0: z - 3.25,
      x1: x + 3.25,
      z1: z + 3.25,
      solid: true,
      color: pick(rng, ['#c9c6bd', '#9ea4a7', '#7a8a7c']),
    })
  yard(d, rng, A.x0 + 2, A.z0 + 25, A.x1 - 2, A.z1 - 1)
}

/** Werkhof: Container, Paletten, Fässer, Zaun mit Tor */
function yard(d, rng, x0, z0, x1, z1) {
  ground(d, x0, z0, x1, z1, 'yard')
  const n = between(rng, 1, 3)
  for (let k = 0; k < n; k++) {
    const x = x0 + 2 + k * 14
    if (x + 12.25 > x1 - 2) break
    container(d, rng, x, z0 + 1, between(rng, 1, 2), 'x')
  }
  for (let k = 0; k < 5; k++) {
    const x = x0 + 1 + rng() * (x1 - x0 - 2)
    const z = z1 - 1 - rng() * 3
    prop(d, rng() < 0.5 ? 'pallet' : 'barrel', x, z, 0, between(rng, 0, 2))
  }
  if (rng() < 0.6) parkedCar(d, rng, x1 - 5, z1 - 6, Math.PI / 2, 'van')
}

function container(d, rng, x, z, stack, axis) {
  const L = 12.25
  const W = 2.5
  const [x1, z1] = axis === 'x' ? [x + L, z + W] : [x + W, z + L]
  const colors = Array.from({ length: stack }, () => pick(rng, PAL.container))
  feature(d, {
    kind: 'container',
    x0: snap(x),
    z0: snap(z),
    x1: snap(x1),
    z1: snap(z1),
    stack,
    colors,
    axis,
    h: stack * 2.625,
    solid: true,
  })
}

function harbor(d, rng, lm) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'yard')
  const atSea = d.j === CITY.grid - 1 || d.i === CITY.grid - 1
  let zStart = A.z0
  if (lm || rng() < 0.45) {
    building(d, rng, 'warehouse', A.x0 + 1, A.z0 + 1, A.x1 - 1, A.z0 + 18, {
      floors: 1,
      groundH: between(rng, 9, 12),
      roofH: 1.5,
      front: 's',
      style: {
        wall: pick(rng, PAL.metal),
        trim: '#d8d2c4',
        door: '#c9a33a',
        variant: between(rng, 0, 2),
      },
      name: lm?.name,
      landmark: lm?.id,
      sign: lm?.sign ? { text: lm.sign, color: '#38e1ff', kind: 'facade' } : null,
      doorW: 5,
    })
    zStart = A.z0 + 21
  }
  // Containerreihen
  for (let z = zStart + 1; z + 2.5 <= A.z1 - 1; z += 3.5) {
    for (let x = A.x0 + 1; x + 12.25 <= A.x1 - 1; x += 14.5) {
      if (rng() < 0.22) continue
      container(d, rng, x, z, between(rng, 1, 3), 'x')
    }
  }
  if (atSea) {
    const sx = d.i === CITY.grid - 1 ? A.x1 - 3 : (A.x0 + A.x1) / 2
    const sz = d.j === CITY.grid - 1 ? A.z1 - 3 : (A.z0 + A.z1) / 2
    feature(d, {
      kind: 'crane',
      x: snap(sx),
      z: snap(sz),
      rot: d.j === CITY.grid - 1 ? 0 : Math.PI / 2,
      h: 24,
      color: pick(rng, ['#c9a33a', '#b8402e', '#2d5b8a']),
    })
  }
}

function houseStyle(rng) {
  return {
    wall: pick(rng, PAL.siding),
    roof: pick(rng, PAL.roof),
    trim: '#f2efe8',
    door: pick(rng, ['#7a2e2e', '#2d4a6a', '#3d5a3a', '#2b2b2b', '#8a6a3a']),
    shutters: rng() < 0.5 ? pick(rng, ['#2d4a6a', '#3d5a3a', '#4a3a32', '#2b2b2b']) : null,
    porch: rng() < 0.6,
    garage: rng() < 0.5,
    variant: between(rng, 0, 2),
  }
}

function suburbs(d, rng) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'lawn')
  const widths = [14.5, 15, 14.5]
  const shopLot = rng() < 0.25 ? between(rng, 0, 5) : -1
  let n = 0
  for (const row of ['n', 's']) {
    let x = A.x0
    for (const w of widths) {
      const lot =
        row === 'n'
          ? { x0: x, z0: A.z0, x1: x + w, z1: A.z0 + 22 }
          : { x0: x, z0: A.z0 + 22, x1: x + w, z1: A.z1 }
      if (n === shopLot) {
        building(
          d,
          rng,
          'shops',
          lot.x0 + 0.5,
          row === 'n' ? lot.z0 : lot.z1 - 12,
          lot.x1 - 0.5,
          row === 'n' ? lot.z0 + 12 : lot.z1,
          {
            floors: between(rng, 1, 2),
            floorH: 3.1,
            groundH: 4.0,
            roofH: 0.9,
            front: row,
            style: shopStyle(rng, false),
            sign: { text: pick(rng, DAY_SIGNS), color: pick(rng, PAL.neon), kind: 'facade' },
          },
        )
      } else house(d, rng, lot, row)
      x += w
      n++
    }
  }
  // Gartenzaun zwischen den Reihen
  feature(d, {
    kind: 'fence',
    style: 'wood',
    x0: A.x0,
    z0: A.z0 + 21.875,
    x1: A.x1,
    z1: A.z0 + 22.125,
    h: 1.6,
    solid: true,
  })
}

function house(d, rng, lot, row) {
  const w = snap(9 + rng() * 2)
  const depth = snap(8.5 + rng() * 1.5)
  const set = snap(5 + rng() * 1.5)
  const driveLeft = rng() < 0.5
  const drive = 3.25
  const hx0 = driveLeft ? lot.x0 + drive + 0.75 : lot.x0 + 1
  const hx1 = Math.min(hx0 + w, lot.x1 - (driveLeft ? 1 : drive + 0.75))
  const hz0 = row === 'n' ? lot.z0 + set : lot.z1 - set - depth
  const hz1 = hz0 + depth
  const style = houseStyle(rng)
  building(d, rng, 'house', hx0, hz0, hx1, hz1, {
    floors: rng() < 0.55 ? 2 : 1,
    floorH: 2.9,
    groundH: 3.0,
    roofH: snap(2.25 + rng()),
    front: row,
    style,
    doorU: snap((hx1 - hx0) * (driveLeft ? 0.62 : 0.38)),
  })
  // Einfahrt
  const dx0 = driveLeft ? lot.x0 + 0.5 : lot.x1 - drive - 0.5
  const dz0 = row === 'n' ? lot.z0 : hz0 + 1
  const dz1 = row === 'n' ? hz1 - 1 : lot.z1
  ground(d, dx0, dz0, dx0 + drive, dz1, 'drive', { flat: true })
  block(d, row, dx0 - 0.5, dx0 + drive + 0.5)
  if (rng() < 0.6)
    parkedCar(
      d,
      rng,
      dx0 + drive / 2,
      row === 'n' ? lot.z0 + 3.2 : lot.z1 - 3.2,
      row === 'n' ? 0 : Math.PI,
    )
  // Weg zur Haustür
  const doorX = hx0 + (hx1 - hx0) * (driveLeft ? 0.62 : 0.38)
  ground(
    d,
    doorX - 0.625,
    row === 'n' ? lot.z0 : hz1,
    doorX + 0.625,
    row === 'n' ? hz0 : lot.z1,
    'drive',
    { flat: true },
  )
  block(d, row, doorX - 1, doorX + 1)
  // Briefkasten, Hecke, Bäume
  prop(
    d,
    'mailbox',
    driveLeft ? dx0 + drive + 0.5 : dx0 - 0.5,
    row === 'n' ? lot.z0 + 0.5 : lot.z1 - 0.5,
    row === 'n' ? Math.PI : 0,
  )
  if (rng() < 0.6) {
    const hz = row === 'n' ? lot.z0 + 0.25 : lot.z1 - 1.25
    const a = driveLeft ? doorX + 1 : lot.x0 + 0.5
    const b = driveLeft ? lot.x1 - 0.5 : doorX - 1
    if (b - a > 1.5)
      feature(d, {
        kind: 'hedge',
        x0: snap(a),
        z0: snap(hz),
        x1: snap(b),
        z1: snap(hz + 1),
        h: 0.9,
        solid: true,
      })
  }
  const back = row === 'n' ? lot.z0 + 19 : lot.z1 - 19
  if (rng() < 0.8)
    prop(
      d,
      rng() < 0.6 ? 'oak' : 'tree',
      lot.x0 + 3 + rng() * (lot.x1 - lot.x0 - 6),
      back,
      rng() * 6.28,
      between(rng, 0, 2),
    )
  if (rng() < 0.5)
    prop(
      d,
      'tree',
      driveLeft ? lot.x1 - 2 : lot.x0 + 2,
      row === 'n' ? lot.z0 + 2.5 : lot.z1 - 2.5,
      rng() * 6.28,
      between(rng, 0, 2),
    )
}

function hills(d, rng) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'lawn')
  const lots =
    rng() < 0.5
      ? [{ ...A, row: 'n' }]
      : [
          { ...A, z1: A.z0 + 22, row: 'n' },
          { ...A, z0: A.z0 + 22, row: 's' },
        ]
  for (const L of lots) {
    const big = L.z1 - L.z0 > 30
    const w = snap(big ? 20 + rng() * 6 : 16 + rng() * 5)
    const dep = snap(big ? 13 + rng() * 3 : 10 + rng() * 2)
    const x0 = snap(L.x0 + (L.x1 - L.x0 - w) / 2 + (rng() - 0.5) * 6)
    const z0 = L.row === 'n' ? L.z0 + (big ? 7 : 4) : L.z1 - (big ? 7 : 4) - dep
    const style = {
      wall: pick(rng, ['#ecebe6', '#e2ddd2', '#d9d2c3', '#f1efe9']),
      wood: pick(rng, ['#8a5a3a', '#6e4a32', '#a4724a']),
      stone: pick(rng, ['#8d8780', '#b7a58c', '#5e5a55']),
      variant: between(rng, 0, 2),
    }
    const off = snap((rng() < 0.5 ? -1 : 1) * (2 + rng() * 2))
    building(d, rng, 'villa', x0, z0, x0 + w, z0 + dep, {
      floors: 2,
      floorH: 3.4,
      groundH: 3.6,
      roofH: 0.5,
      front: L.row,
      style,
      upper: { dx: off, inset: snap(1 + rng() * 2) },
    })
    // Pool hinter dem Haus
    const pz0 = L.row === 'n' ? z0 + dep + 1.5 : z0 - 1.5 - 4.5
    if ((L.row === 'n' ? L.z1 - (pz0 + 4.5) : pz0 - L.z0) > 0.5) {
      ground(d, x0 + 1, pz0 - 1, x0 + 14, pz0 + 5.5, 'deck', { flat: true })
      feature(d, {
        kind: 'pool',
        x0: x0 + 2,
        z0: pz0,
        x1: x0 + 12,
        z1: pz0 + 4.5,
        h: 0.2,
        solid: true,
      })
    }
    for (let k = 0; k < 3; k++)
      prop(
        d,
        'palm',
        L.x0 + 1.5 + rng() * (L.x1 - L.x0 - 3),
        L.row === 'n' ? L.z0 + 1.5 + rng() * 3 : L.z1 - 1.5 - rng() * 3,
        rng() * 6.28,
        between(rng, 0, 2),
      )
    // Einfahrt + Auto
    const dx = x0 + w + 1 < L.x1 - 4 ? x0 + w + 1 : x0 - 4.5
    ground(d, dx, L.row === 'n' ? L.z0 : z0, dx + 3.5, L.row === 'n' ? z0 + dep : L.z1, 'drive', {
      flat: true,
    })
    block(d, L.row, dx - 0.5, dx + 4)
    if (rng() < 0.75)
      parkedCar(
        d,
        rng,
        dx + 1.75,
        L.row === 'n' ? z0 + 2.5 : z0 + dep - 2.5,
        L.row === 'n' ? 0 : Math.PI,
        rng() < 0.6 ? 'sports' : 'suv',
      )
    // Grundstücksmauer zur Straße (mit Lücke für die Einfahrt)
    const wz = L.row === 'n' ? L.z0 : L.z1 - 0.375
    if (dx - L.x0 > 1)
      feature(d, {
        kind: 'wall',
        x0: L.x0,
        z0: wz,
        x1: snap(dx - 0.5),
        z1: wz + 0.375,
        h: 1.5,
        solid: true,
        color: style.wall,
      })
    if (L.x1 - (dx + 4) > 1)
      feature(d, {
        kind: 'wall',
        x0: snap(dx + 4),
        z0: wz,
        x1: L.x1,
        z1: wz + 0.375,
        h: 1.5,
        solid: true,
        color: style.wall,
      })
  }
}

function outskirts(d, rng) {
  const A = lotArea(d)
  ground(d, A.x0, A.z0, A.x1, A.z1, 'meadow')
  const busy = []
  if (rng() < 0.45) {
    const x0 = A.x0 + 4 + rng() * 14
    const z0 = A.z0 + 4 + rng() * 14
    building(d, rng, 'shed', x0, z0, x0 + snap(7 + rng() * 4), z0 + snap(5.5 + rng() * 3), {
      floors: 1,
      groundH: 3.2,
      roofH: 2.25,
      style: {
        wall: pick(rng, ['#7a4a32', '#8a6a4a', '#6a5a4a', '#9a3b2e']),
        roof: pick(rng, ['#5a5f63', '#4a3a32']),
        variant: between(rng, 0, 1),
      },
    })
    busy.push([x0 - 3, z0 - 3, x0 + 14, z0 + 12])
    ground(d, x0 - 2, z0 - 2, x0 + 12, z0 + 11, 'dirt', { flat: true })
    if (rng() < 0.5) parkedCar(d, rng, x0 + 13, z0 + 4, Math.PI / 2, rng() < 0.5 ? 'suv' : 'van')
  }
  if (rng() < 0.4) {
    const fx0 = A.x0 + 22
    const fz0 = A.z0 + 2
    feature(d, { kind: 'field', x0: fx0, z0: fz0, x1: A.x1 - 2, z1: A.z0 + 24 })
    busy.push([fx0 - 1, fz0 - 1, A.x1, A.z0 + 25])
  }
  const n = between(rng, 14, 26)
  for (let k = 0; k < n; k++) {
    const x = A.x0 + 1 + rng() * (A.x1 - A.x0 - 2)
    const z = A.z0 + 1 + rng() * (A.z1 - A.z0 - 2)
    if (busy.some(([a, b, c, e]) => x > a && x < c && z > b && z < e)) continue
    prop(d, rng() < 0.55 ? 'pine' : 'oak', x, z, rng() * 6.28, between(rng, 0, 2))
  }
}

const TEMPLATES = {
  downtown,
  park,
  entertainment,
  projects,
  industrial,
  harbor,
  suburbs,
  hills,
  outskirts,
}

/** Grundstücke einer Stadtzelle bebauen */
export function buildLots(d, rng) {
  const lm = LANDMARK_BY_CELL.get(d.key) ?? null
  TEMPLATES[d.district]?.(d, rng, lm)
}
