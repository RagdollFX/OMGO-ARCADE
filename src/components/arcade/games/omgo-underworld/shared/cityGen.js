// Deterministische Stadtgenerierung: aus Seed + Zellkoordinate entsteht die Beschreibung eines Chunks.
//
// Ablauf je Zelle (= Block + halbe Straßen ringsum):
//   1. Straßen   Fahrbahnhälften an allen vier Rändern, Kreuzungsviertel, Markierungen (Mittellinie, Spuren,
//                Zebrastreifen, Haltelinien), Gullydeckel, Flicken, Ölflecken
//   2. Gehwege   Ring zwischen Fahrbahn und Grundstücken (Bordstein 2 Voxel hoch)
//   3. Grundstücke  Bezirksvorlage (lots.js): Gebäude, Höfe, Parks, Parkplätze, Zäune, Pools, Container …
//   4. Straßenmöbel Laternen, Ampeln, Bäume, Hydranten, Mülleimer, Bänke, Haltestellen (ohne Einfahrten zu blockieren)
//   5. Parkende Autos auf der äußeren Spur
//   6. Kollisionen und Lichtquellen aus allem Platzierten
//
// Das Ergebnis ist reine Daten (keine Geometrie). Der Haupt-Thread nutzt es für Kollision, Minimap und Spiellogik,
// die Web Worker erzeugen daraus dieselbe Beschreibung erneut und bauen das Mesh (voxel/chunkMesh.js).
// Gleiche Eingabe → gleiches Ergebnis, auf jedem Rechner.
import { CITY } from './config.js'
import { cellDistrict, edgeKind } from './districts.js'
import { createRng, hash2 } from '../../omgo-farm/shared/rng.js'
import { VEHICLE_TYPES } from './vehicles.js'
import { buildLots, parkedCar, URBAN } from './lots.js'

const C = CITY.cell
const HR = CITY.halfRoad
const L0 = CITY.lot0
const CURB = CITY.curb

export const isCity = (i, j) => cellDistrict(i, j) !== 'edge'
const isRural = (i, j) => {
  const d = cellDistrict(i, j)
  return d === 'edge' || d === 'outskirts'
}

/** Kollisionsformen der Props (r = Kreis, w/d = Rechteck bei rot 0) */
export const PROP_SHAPES = {
  lamp: { r: 0.18 },
  signal: { r: 0.18 },
  hydrant: { r: 0.22 },
  bin: { r: 0.32 },
  bench: { w: 1.9, d: 0.62 },
  newsbox: { w: 0.55, d: 0.5 },
  tree: { r: 0.32 },
  oak: { r: 0.45 },
  pine: { r: 0.4 },
  palm: { r: 0.3 },
  busstop: { w: 3.8, d: 1.5 },
  dumpster: { w: 2.0, d: 1.15 },
  barrel: { r: 0.34 },
  pallet: { w: 1.25, d: 1.25 },
  mailbox: { r: 0.2 },
  hoop: { r: 0.22 },
  planter: { w: 1.5, d: 1.5 },
  bollard: { r: 0.14 },
  phone: { w: 0.9, d: 0.9 },
  crate: { w: 1.1, d: 1.1 },
}

/** Lichtquellen der Props (Position relativ zum Prop, rot 0 = Ausleger Richtung +z) */
const PROP_LIGHTS = {
  lamp: { x: 0, y: 6.05, z: 1.55, color: '#ffbf7a', i: 1, range: 13 },
  busstop: { x: 0, y: 2.4, z: 0, color: '#d8ecff', i: 0.45, range: 6 },
  phone: { x: 0, y: 2.1, z: 0, color: '#bfe4ff', i: 0.3, range: 4 },
}

const rot2 = (x, z, rot) => {
  const c = Math.round(Math.cos(rot))
  const s = Math.round(Math.sin(rot))
  return [x * c + z * s, -x * s + z * c]
}

/** Zufallsgenerator einer Zelle (für jeden Zweck eigener Strom, damit Änderungen sich nicht fortpflanzen) */
export function cellRng(i, j, seed, salt = 0) {
  return createRng((hash2(i * 7 + salt, j * 13 - salt, seed) * 4294967296) >>> 0)
}

/** Zelle beschreiben. Koordinaten in Metern (Welt), Höhe y = Oberkante. */
export function generateCell(i, j, seed = CITY.seed) {
  const district = cellDistrict(i, j)
  const d = {
    i,
    j,
    key: `${i},${j}`,
    district,
    edge: district === 'edge' ? edgeKind(i, j) : null,
    ox: i * C,
    oz: j * C,
    base: district === 'edge' || district === 'outskirts' ? 0 : CURB,
    ground: [], // { x0, z0, x1, z1, y, kind, lift? } Böden; lift (Voxel) = erhabene Fläche mit Kanten
    marks: [], // { x0, z0, x1, z1, color } Fahrbahnmarkierungen
    features: [], // Sonderbauten: Brunnen, Pools, Zäune, Hecken, Mauern, Container, Kräne, Felder …
    buildings: [],
    props: [], // { type, x, y, z, rot, v }
    parked: [], // { id, type, paint, x, z, yaw }
    lights: [], // { x, y, z, color, i, range, kind }
    colliders: [], // { x0, z0, x1, z1, h, tag, id } | { x, z, r, tag, id }
    blocked: { n: [], s: [], w: [], e: [] }, // Gehweg-Abschnitte, die frei bleiben müssen (Einfahrten, Türen)
    roads: null,
  }
  roads(d, seed)
  if (d.edge) edgeCell(d, cellRng(i, j, seed, 1))
  else {
    sidewalks(d)
    buildLots(d, cellRng(i, j, seed, 2))
    streetProps(d, cellRng(i, j, seed, 3))
    parkedCars(d, cellRng(i, j, seed, 4))
  }
  finalize(d)
  return d
}

// ---------- 1. Straßen ----------

/** Fläche einer Fahrbahnhälfte: a = Abstand von der Straßenmitte (0 … HR), t = entlang der Straße */
function bandRect(d, side, a0, a1, t0, t1) {
  const { ox, oz } = d
  if (side === 'w') return [ox + a0, t0, ox + a1, t1]
  if (side === 'e') return [ox + C - a1, t0, ox + C - a0, t1]
  if (side === 'n') return [t0, oz + a0, t1, oz + a1]
  return [t0, oz + C - a1, t1, oz + C - a0]
}

function mark(d, r, color) {
  d.marks.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], color })
}

/** Gehört an einer Kreuzung (Gitterpunkt) ein Zebrastreifen hin? Für alle vier Nachbarzellen gleich. */
function crosswalkAt(gx, gz, seed) {
  const around = [
    cellDistrict(gx - 1, gz - 1),
    cellDistrict(gx, gz - 1),
    cellDistrict(gx - 1, gz),
    cellDistrict(gx, gz),
  ]
  if (around.some((x) => x === 'downtown' || x === 'entertainment')) return true
  if (!around.some((x) => URBAN.has(x))) return false
  return hash2(gx, gz, seed + 5) < 0.7
}

function roads(d, seed) {
  const { i, j, ox, oz } = d
  const has = {
    w: isCity(i, j) || isCity(i - 1, j),
    e: isCity(i, j) || isCity(i + 1, j),
    n: isCity(i, j) || isCity(i, j - 1),
    s: isCity(i, j) || isCity(i, j + 1),
  }
  d.roads = has
  // ländliche Straße: beide Seiten Außenbezirk/Kulisse → einfache Mittellinie, keine Parkspur
  const rural = {
    w: isRural(i, j) && isRural(i - 1, j),
    e: isRural(i, j) && isRural(i + 1, j),
    n: isRural(i, j) && isRural(i, j - 1),
    s: isRural(i, j) && isRural(i, j + 1),
  }
  d.rural = rural
  const t0x = ox + HR
  const t1x = ox + C - HR
  const t0z = oz + HR
  const t1z = oz + C - HR
  const along = { w: [t0z, t1z], e: [t0z, t1z], n: [t0x, t1x], s: [t0x, t1x] }
  // Kreuzungsgitterpunkte an den Enden jedes Streifens
  const ends = {
    w: [
      [i, j],
      [i, j + 1],
    ],
    e: [
      [i + 1, j],
      [i + 1, j + 1],
    ],
    n: [
      [i, j],
      [i + 1, j],
    ],
    s: [
      [i, j + 1],
      [i + 1, j + 1],
    ],
  }
  // Fahrtrichtung der Hälfte (Rechtsverkehr): an welchem Ende liegt die Haltelinie
  const stopEnd = { w: 0, e: 1, n: 1, s: 0 }
  const rng = cellRng(i, j, seed, 9)
  for (const side of ['n', 's', 'w', 'e']) {
    if (!has[side]) continue
    const [t0, t1] = along[side]
    const r = bandRect(d, side, 0, HR, t0, t1)
    d.ground.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y: 0, kind: 'asphalt' })
    if (rural[side]) {
      // gestrichelte gelbe Mittellinie
      for (let t = t0 + 2; t + 3 <= t1 - 1; t += 7)
        mark(d, bandRect(d, side, 0, 0.0625, t, t + 3), 'yellow')
      continue
    }
    mark(d, bandRect(d, side, 0.0625, 0.1875, t0, t1), 'yellow') // doppelte Mittellinie (eigene Hälfte)
    for (let t = t0 + 6; t + 3 <= t1 - 6; t += 9)
      mark(d, bandRect(d, side, 2.9375, 3.0625, t, t + 3), 'white')
    // Zebrastreifen und Haltelinie an den Kreuzungen
    for (let e = 0; e < 2; e++) {
      const [gx, gz] = ends[side][e]
      if (!crosswalkAt(gx, gz, seed)) continue
      const tA = e === 0 ? t0 + 0.5 : t1 - 3.5
      for (let k = 0; k < 6; k++)
        mark(d, bandRect(d, side, 0.25 + k, 0.75 + k, tA, tA + 3), 'white')
      if (stopEnd[side] === e) {
        const ts = e === 0 ? t0 + 4 : t1 - 4.375
        mark(d, bandRect(d, side, 0.25, HR - 0.25, ts, ts + 0.375), 'white')
      }
    }
    // Gullydeckel, Flicken, Ölflecken (Details auf der Fahrbahn)
    const len = t1 - t0
    if (rng() < 0.7) {
      const t = t0 + 10 + Math.floor(rng() * (len - 20))
      const [x, , , z] = bandRect(d, side, 1.25, 1.25, t, t)
      d.features.push({ kind: 'manhole', x: Math.round(x * 4) / 4, z: Math.round(z * 4) / 4 })
    }
    for (let n = 0; n < 2; n++) {
      if (rng() < 0.5) continue
      const t = t0 + 8 + Math.floor(rng() * (len - 16))
      const a = rng() < 0.5 ? 1 : 3.75
      const w = 1 + Math.floor(rng() * 3) * 0.5
      const rr = bandRect(d, side, a, a + 1.25, t, t + w)
      d.marks.push({
        x0: rr[0],
        z0: rr[1],
        x1: rr[2],
        z1: rr[3],
        color: rng() < 0.6 ? 'stain' : 'patch',
      })
    }
  }
  // Kreuzungsviertel (an jeder Ecke, sobald eine angrenzende Zelle zur Stadt gehört)
  const corners = [
    [ox, oz, i - 1, j - 1],
    [ox + C - HR, oz, i + 1, j - 1],
    [ox, oz + C - HR, i - 1, j + 1],
    [ox + C - HR, oz + C - HR, i + 1, j + 1],
  ]
  for (const [x, z, ni, nj] of corners) {
    if (!(isCity(i, j) || isCity(ni, j) || isCity(i, nj) || isCity(ni, nj))) continue
    d.ground.push({ x0: x, z0: z, x1: x + HR, z1: z + HR, y: 0, kind: 'asphalt' })
  }
}

// ---------- 2. Gehwege ----------

function sidewalks(d) {
  const { ox, oz, base } = d
  const rural = d.district === 'outskirts'
  const kind = rural ? 'shoulder' : 'sidewalk'
  const y = rural ? 0 : base
  const s = [
    [ox + HR, oz + HR, ox + C - HR, oz + L0, 'n'],
    [ox + HR, oz + C - L0, ox + C - HR, oz + C - HR, 's'],
    [ox + HR, oz + L0, ox + L0, oz + C - L0, 'w'],
    [ox + C - L0, oz + L0, ox + C - HR, oz + C - L0, 'e'],
  ]
  for (const [x0, z0, x1, z1, side] of s) d.ground.push({ x0, z0, x1, z1, y, kind, side })
}

// ---------- 4. Straßenmöbel ----------

const blockedAt = (d, side, t, r) => d.blocked[side].some(([a, b]) => t + r > a && t - r < b)

/** Punkt am Gehweg: a = Abstand vom Bordstein, t = Lage entlang der Zellseite (0 … C) */
function walkPoint(d, side, a, t) {
  const { ox, oz } = d
  if (side === 'n') return [ox + t, oz + HR + a, Math.PI] // Blick (+z-Achse des Props) zur Straße: -z
  if (side === 's') return [ox + t, oz + C - HR - a, 0]
  if (side === 'w') return [ox + HR + a, oz + t, -Math.PI / 2]
  return [ox + C - HR - a, oz + t, Math.PI / 2]
}

function prop(d, type, x, z, rot = 0, v = 0, y = d.base) {
  d.props.push({ type, x, y, z, rot, v })
}

function streetProps(d, rng) {
  const dist = d.district
  const rural = dist === 'outskirts'
  const treeKind = {
    downtown: 'tree',
    suburbs: 'tree',
    hills: 'palm',
    park: 'oak',
    entertainment: 'palm',
  }[dist]
  for (const side of ['n', 's', 'w', 'e']) {
    if (rural) {
      // Landstraße: nur vereinzelte Masten
      for (const t of [16, 48]) {
        if (rng() < 0.55 || blockedAt(d, side, t, 1.5)) continue
        const [x, z, rot] = walkPoint(d, side, 0.6, t)
        prop(d, 'lamp', x, z, rot, 1, 0)
      }
      continue
    }
    // Laternen am Bordstein
    for (const t of [14, 32, 50]) {
      if (blockedAt(d, side, t, 1)) continue
      const [x, z, rot] = walkPoint(d, side, 0.45, t)
      prop(d, 'lamp', x, z, rot)
    }
    // Bäume zwischen den Laternen
    if (treeKind && dist !== 'park') {
      for (const t of [23, 41]) {
        if (rng() < 0.25 || blockedAt(d, side, t, 1.4)) continue
        const [x, z] = walkPoint(d, side, 1.25, t)
        prop(d, treeKind, x, z, rng() * 4, Math.floor(rng() * 3))
      }
    }
    // Kleinkram
    const pick = (n) => {
      for (let k = 0; k < n; k++) {
        const t = 9 + Math.floor(rng() * 46)
        if (blockedAt(d, side, t, 1.2) || [14, 32, 50, 23, 41].some((q) => Math.abs(q - t) < 2.2))
          continue
        const r = rng()
        const [x, z, rot] = walkPoint(d, side, r < 0.35 ? 0.55 : 3.1, t)
        if (r < 0.2) prop(d, 'hydrant', x, z, rot)
        else if (r < 0.35) prop(d, 'bin', x, z, rot)
        else if (r < 0.55 && dist !== 'industrial') prop(d, 'bench', x, z, rot + Math.PI)
        else if (r < 0.7 && (dist === 'downtown' || dist === 'entertainment'))
          prop(d, 'newsbox', x, z, rot + Math.PI, Math.floor(rng() * 3))
        else if (r < 0.8 && dist === 'projects') prop(d, 'phone', x, z, rot + Math.PI)
        else if (r < 0.85) prop(d, 'bin', x, z, rot)
      }
    }
    pick(dist === 'downtown' || dist === 'entertainment' ? 4 : 2)
    // Bushaltestelle an manchen Seiten
    if (
      (dist === 'downtown' || dist === 'projects' || dist === 'suburbs') &&
      rng() < 0.22 &&
      !blockedAt(d, side, 37, 3)
    ) {
      const [x, z, rot] = walkPoint(d, side, 2.6, 37)
      prop(d, 'busstop', x, z, rot + Math.PI)
    }
  }
  // Ampeln an den Gehwegecken (je Kreuzung vier Masten aus den vier Nachbarzellen). Der Ausleger ragt über die
  // Fahrbahn; Ausleger in x-Richtung regeln die Nord-Süd-Straße (grün), in z-Richtung die Ost-West-Straße (rot).
  {
    const { ox, oz } = d
    const a = HR + 0.5
    for (const [x, z, rot, v] of [
      [ox + a, oz + a, -Math.PI / 2, 0],
      [ox + C - a, oz + a, Math.PI, 1],
      [ox + a, oz + C - a, 0, 1],
      [ox + C - a, oz + C - a, Math.PI / 2, 0],
    ])
      prop(d, 'signal', x, z, rot, v)
  }
}

// ---------- 5. Parkende Autos ----------

const PARK_DENSITY = {
  downtown: 0.5,
  entertainment: 0.58,
  projects: 0.45,
  suburbs: 0.32,
  industrial: 0.28,
  hills: 0.2,
  harbor: 0.26,
  outskirts: 0,
  park: 0.38,
}

function parkedCars(d, rng) {
  const p = PARK_DENSITY[d.district] ?? 0
  if (!p) return
  const lane = HR - 1.3
  const yawOf = { w: Math.PI, e: 0, n: Math.PI / 2, s: -Math.PI / 2 }
  for (const side of ['n', 's', 'w', 'e']) {
    if (!d.roads[side] || d.rural[side]) continue
    for (let t = HR + 10; t <= C - HR - 10; t += 6.5) {
      if (rng() > p || blockedAt(d, side, t, 3)) continue
      const r = bandRect(d, side, lane, lane, t, t)
      const x = side === 'w' || side === 'e' ? r[0] : t + d.ox
      const z = side === 'w' || side === 'e' ? t + d.oz : r[1]
      parkedCar(d, rng, x, z, yawOf[side])
    }
  }
}

// ---------- Kulisse außerhalb der Stadt ----------

function edgeCell(d, rng) {
  const { ox, oz, edge } = d
  const has = d.roads
  // Fläche ohne Straßenstreifen
  const x0 = ox + (has.w ? HR : 0)
  const x1 = ox + C - (has.e ? HR : 0)
  const z0 = oz + (has.n ? HR : 0)
  const z1 = oz + C - (has.s ? HR : 0)
  if (edge === 'sea') {
    // Kaimauer an der Stadtseite, dahinter Wasser
    const quay = 3
    const q = { x0, z0, x1, z1 }
    if (has.n) q.z1 = z0 + quay
    else if (has.w) q.x1 = x0 + quay
    else q.x1 = q.x0 // ohne Stadtkontakt kein Kai
    if (q.x1 > q.x0 && q.z1 > q.z0) {
      d.ground.push({ ...q, y: 0, kind: 'quay' })
      for (let t = 4; t < C - 4; t += 8) {
        const px = has.n ? ox + t : q.x1 - 0.6
        const pz = has.n ? q.z1 - 0.6 : oz + t
        prop(d, 'bollard', px, pz, 0, 0, 0)
      }
    }
    d.features.push({ kind: 'sea', x0: ox, z0: oz, x1: ox + C, z1: oz + C })
    return
  }
  d.ground.push({ x0, z0, x1, z1, y: 0, kind: edge === 'shore' ? 'sand' : 'meadow' })
  // Waldgürtel: dichte Bäume, an der Stadtseite etwas lichter
  const n = edge === 'shore' ? 6 : 34
  for (let k = 0; k < n; k++) {
    const x = x0 + 2 + rng() * (x1 - x0 - 4)
    const z = z0 + 2 + rng() * (z1 - z0 - 4)
    const type = edge === 'shore' ? 'palm' : rng() < 0.65 ? 'pine' : 'oak'
    prop(
      d,
      type,
      Math.round(x * 4) / 4,
      Math.round(z * 4) / 4,
      rng() * 6.28,
      Math.floor(rng() * 3),
      0,
    )
  }
}

// ---------- 6. Kollisionen und Lichter ----------

function finalize(d) {
  for (const b of d.buildings)
    d.colliders.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, h: b.h, tag: 'building', id: b.id })
  for (const f of d.features) {
    if (f.solid)
      d.colliders.push({ x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, h: f.h ?? 1, tag: f.kind })
  }
  for (const p of d.props) {
    const s = PROP_SHAPES[p.type]
    if (s?.r) d.colliders.push({ x: p.x, z: p.z, r: s.r, tag: 'prop' })
    else if (s) {
      const q = Math.round(p.rot / (Math.PI / 2))
      const swap = Math.abs(q) % 2 === 1
      const w = (swap ? s.d : s.w) / 2
      const dd = (swap ? s.w : s.d) / 2
      d.colliders.push({ x0: p.x - w, z0: p.z - dd, x1: p.x + w, z1: p.z + dd, h: 1, tag: 'prop' })
    }
    const l = PROP_LIGHTS[p.type]
    if (l) {
      const [lx, lz] = rot2(l.x, l.z, p.rot)
      d.lights.push({
        x: p.x + lx,
        y: p.y + l.y,
        z: p.z + lz,
        color: l.color,
        i: l.i,
        range: l.range,
        kind: p.type,
      })
    }
  }
  for (const c of d.parked) {
    const s = Math.abs(Math.sin(c.yaw)) > 0.5
    const T = VEHICLE_TYPES[c.type]
    const hl = (s ? T.len : T.wid) / 2
    const hd = (s ? T.wid : T.len) / 2
    d.colliders.push({
      x0: c.x - hl,
      z0: c.z - hd,
      x1: c.x + hl,
      z1: c.z + hd,
      h: 1.5,
      tag: 'parked',
      id: c.id,
    })
  }
  for (const b of d.buildings) {
    if (!b.sign) continue
    const s = b.sign
    d.lights.push({ x: s.lx, y: s.ly, z: s.lz, color: s.color, i: 1.4, range: 11, kind: 'neon' })
  }
}

// ---------- Stadt gesamt ----------

/** Alle Zellen inklusive Kulissenring (für Kollision, Karte, Spawn) – einmal beim Start. */
export function generateCity(seed = CITY.seed) {
  const cells = new Map()
  for (let j = -1; j <= CITY.grid; j++)
    for (let i = -1; i <= CITY.grid; i++) cells.set(`${i},${j}`, generateCell(i, j, seed))
  return { seed, cells, get: (i, j) => cells.get(`${i},${j}`) ?? null }
}

const cityCache = new Map()
/** Stadt eines Seeds (einmal erzeugt und geteilt – Store, Engine und Karte nutzen dieselbe Beschreibung) */
export function getCity(seed = CITY.seed) {
  if (!cityCache.has(seed)) cityCache.set(seed, generateCity(seed))
  return cityCache.get(seed)
}

/** Höhe des Bodens (Fahrbahn 0, Gehweg/Grundstück = Bordstein) */
export function groundHeight(city, x, z) {
  const i = Math.floor(x / C)
  const j = Math.floor(z / C)
  const c = city.get(i, j)
  if (!c || !c.base) return 0
  const lx = x - c.ox
  const lz = z - c.oz
  return lx >= HR && lx <= C - HR && lz >= HR && lz <= C - HR ? c.base : 0
}
