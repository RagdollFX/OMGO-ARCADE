// Streckenbau: aus wenigen Kontrollpunkten wird eine befahrbare Strecke.
//
// Eine Strecke besteht aus einer geschlossenen Hauptlinie (main) und optionalen Abzweigungen (Abkürzungen,
// alternative Routen). Jede Linie ist ein zentripetaler Catmull-Rom-Spline, der in gleichmäßigen Abständen
// abgetastet wird (Samples). Je Sample: Position, Richtung, halbe Fahrbahnbreite, Randstreifen (Offroad),
// Randtyp (Wand oder Abgrund), Belag, Tunneldach, Lücke.
//
// track.query(x, y, z) beantwortet für Physik, KI und Rennlogik: Auf welcher Linie bin ich, wo (s, seitlich),
// welcher Boden, wie hoch, wo ist die Wand? Mehrere Ebenen (Brücken, Überführungen) werden über die Höhe
// unterschieden. Reines JavaScript – läuft im Browser und auf dem Server.
import { SURFACES, WORLD } from '../config.js'
import { clamp, lerp, smooth } from '../math.js'

const SAMPLE_STEP = 1.5 // Abstand der Samples in Metern
const CELL = 24 // Rastergröße für die räumliche Suche (5×5 Zellen ≥ Abstand Mitte → Wand)
const STICKY = ['edge', 'surf', 'off', 'roof', 'gap', 'w', 'm', 'water']
const DEFAULT_PROPS = { w: 16, m: 6, edge: 'wall', surf: 'asphalt', off: 'grass', roof: false, gap: false, water: false }

/** Kontrollpunkt [x, z, y, props] → { x, y, z, ...props }, fehlende Eigenschaften vom Vorgänger übernehmen. */
function normalizePoints(raw, base) {
  let prev = { ...DEFAULT_PROPS, ...base }
  return raw.map((p) => {
    const [x, z, y = 0, props = {}] = p
    const out = { x, y, z }
    for (const k of STICKY) out[k] = props[k] ?? prev[k]
    prev = out
    return out
  })
}

function catmull(p0, p1, p2, p3, t) {
  // Zentripetal (alpha = 0.5) nach Barry & Goldman: keine Schleifen oder Spitzen bei ungleichen Abständen
  const d = (a, b) => Math.max(1e-4, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) ** 0.5)
  const t0 = 0
  const t1 = t0 + d(p0, p1)
  const t2 = t1 + d(p1, p2)
  const t3 = t2 + d(p2, p3)
  const tt = lerp(t1, t2, t)
  const mix = (a, b, ta, tb) => {
    const w = (tt - ta) / (tb - ta)
    return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w }
  }
  const a1 = mix(p0, p1, t0, t1)
  const a2 = mix(p1, p2, t1, t2)
  const a3 = mix(p2, p3, t2, t3)
  const b1 = mix(a1, a2, t0, t2)
  const b2 = mix(a2, a3, t1, t3)
  return mix(b1, b2, t1, t2)
}

/**
 * Tastet einen Spline ab. pts: Kontrollpunkte; closed: geschlossen; ends: [vorher, nachher] für offene Linien.
 * Ergebnis: gleichmäßig verteilte Samples mit Parameter t (Segmentindex + Anteil).
 */
function sampleSpline(pts, closed, ends) {
  const n = pts.length
  const get = (i) => {
    if (closed) return pts[((i % n) + n) % n]
    if (i < 0) return ends[0]
    if (i >= n) return ends[1]
    return pts[i]
  }
  const segs = closed ? n : n - 1
  const dense = []
  const SUB = 48
  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < SUB; k++) {
      const f = k / SUB
      const p = catmull(get(i - 1), get(i), get(i + 1), get(i + 2), f)
      dense.push({ ...p, t: i + f })
    }
  }
  if (!closed) dense.push({ ...pts[n - 1], t: n - 1 })
  else dense.push({ ...pts[0], t: n })
  // Bogenlänge
  const cum = [0]
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1]
    const b = dense[i]
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
  }
  const total = cum[cum.length - 1]
  const count = Math.max(4, Math.round(total / SAMPLE_STEP))
  const step = total / count
  const out = []
  let j = 0
  const last = closed ? count : count + 1
  for (let i = 0; i < last; i++) {
    const target = i * step
    while (j < cum.length - 2 && cum[j + 1] < target) j++
    const span = cum[j + 1] - cum[j] || 1
    const w = clamp((target - cum[j]) / span, 0, 1)
    const a = dense[j]
    const b = dense[j + 1]
    out.push({ x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w), t: lerp(a.t, b.t, w), s: target })
  }
  return { samples: out, length: total, step }
}

/** Eigenschaften an Parameter t (Zahlen weich interpoliert, Typen vom Segmentanfang). */
function propsAt(pts, t, closed) {
  const n = pts.length
  let i = Math.floor(t)
  const f = t - i
  i = closed ? ((i % n) + n) % n : clamp(i, 0, n - 1)
  const a = pts[i]
  const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]
  const e = smooth(f)
  return { ...a, w: lerp(a.w, b.w, e), m: lerp(a.m, b.m, e) }
}

const SURF_IDS = Object.keys(SURFACES)

function buildPath(id, kind, pts, closed, ends, index) {
  const { samples, length, step } = sampleSpline(pts, closed, ends)
  const n = samples.length
  const path = {
    id, kind, index, closed, n, length, step,
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
    tx: new Float32Array(n), tz: new Float32Array(n),
    hw: new Float32Array(n), mg: new Float32Array(n), s: new Float32Array(n), t: new Float32Array(n),
    edge: new Uint8Array(n), surf: new Uint8Array(n), off: new Uint8Array(n),
    roof: new Uint8Array(n), gap: new Uint8Array(n), water: new Uint8Array(n),
    curv: new Float32Array(n),
  }
  for (let i = 0; i < n; i++) {
    const p = samples[i]
    path.x[i] = p.x
    path.y[i] = p.y
    path.z[i] = p.z
    path.s[i] = p.s
    path.t[i] = p.t
    const pr = propsAt(pts, p.t, closed)
    path.hw[i] = pr.w / 2
    path.mg[i] = pr.m
    path.edge[i] = pr.edge === 'void' ? 1 : 0
    path.surf[i] = Math.max(0, SURF_IDS.indexOf(pr.surf))
    path.off[i] = Math.max(0, SURF_IDS.indexOf(pr.off))
    path.roof[i] = pr.roof ? 1 : 0
    path.gap[i] = pr.gap ? 1 : 0
    path.water[i] = pr.water ? 1 : 0
  }
  // Richtung (horizontal) aus den Nachbarn
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 1 + n) % n : Math.max(0, i - 1)
    const b = closed ? (i + 1) % n : Math.min(n - 1, i + 1)
    let dx = path.x[b] - path.x[a]
    let dz = path.z[b] - path.z[a]
    const l = Math.hypot(dx, dz) || 1
    path.tx[i] = dx / l
    path.tz[i] = dz / l
  }
  // Krümmung (für KI-Geschwindigkeitsprofile und Deko)
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 3 + n) % n : Math.max(0, i - 3)
    const b = closed ? (i + 3) % n : Math.min(n - 1, i + 3)
    const cross = path.tx[a] * path.tz[b] - path.tz[a] * path.tx[b]
    const dot = path.tx[a] * path.tx[b] + path.tz[a] * path.tz[b]
    const ang = Math.atan2(cross, dot)
    const dist = Math.max(step, ((b - a + n) % n || 6) * step)
    path.curv[i] = ang / dist
  }
  return path
}

/** Index des Samples mit Parameter t (binäre Suche). */
function indexAtT(path, t) {
  let lo = 0
  let hi = path.n - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (path.t[mid] < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * Baut aus einer Streckendefinition (tracks/*.js) die Laufzeit-Strecke.
 */
export function buildTrack(def) {
  const mainPts = normalizePoints(def.points, def.defaults)
  const main = buildPath('main', 'main', mainPts, true, null, 0)
  const L = main.length
  const paths = [main]

  const mainPointAt = (s) => {
    const p = pointAt(main, s)
    return { ...p }
  }

  // ---------- Abzweigungen ----------
  for (const br of def.branches ?? []) {
    const s0 = main.s[indexAtT(main, br.from)]
    const s1 = main.s[indexAtT(main, br.to)]
    const start = mainPointAt(s0)
    const end = mainPointAt(s1)
    const before = mainPointAt(s0 - 12)
    const after = mainPointAt(s1 + 12)
    const raw = [[start.x, start.z, start.y], ...br.points, [end.x, end.z, end.y]]
    const pts = normalizePoints(raw, { ...def.defaults, ...br.props })
    // Anfang und Ende übernehmen Breite der Hauptlinie, damit die Gabelung nahtlos ist
    pts[0].w = pts[pts.length - 1].w = (br.props?.w ?? pts[1].w)
    const path = buildPath(br.id, br.kind ?? 'shortcut', pts, false, [before, after], paths.length)
    path.mainS0 = s0
    path.mainS1 = s1 < s0 ? s1 + L : s1
    path.name = br.name
    path.hidden = !!br.hidden
    // Abschnitte ohne Boden (Sprünge über Schluchten): bt-Bereiche
    for (const [a, b] of br.gaps ?? []) {
      for (let i = 0; i < path.n; i++) {
        const u = path.s[i] / path.length
        if (u >= a && u <= b) path.gap[i] = 1
      }
    }
    paths.push(path)
  }

  // ---------- Räumliches Raster ----------
  const grid = new Map()
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of paths) {
    for (let i = 0; i < p.n; i++) {
      const key = `${Math.floor(p.x[i] / CELL)},${Math.floor(p.z[i] / CELL)}`
      let list = grid.get(key)
      if (!list) grid.set(key, (list = []))
      list.push(p.index * 100000 + i)
      minX = Math.min(minX, p.x[i])
      maxX = Math.max(maxX, p.x[i])
      minZ = Math.min(minZ, p.z[i])
      maxZ = Math.max(maxZ, p.z[i])
      minY = Math.min(minY, p.y[i])
      maxY = Math.max(maxY, p.y[i])
    }
  }

  // ---------- Abfragen ----------
  function segInfo(p, i, x, z) {
    // Projektion auf das Segment i → i+1 (oder i-1 → i)
    const n = p.n
    const nxt = p.closed ? (i + 1) % n : Math.min(n - 1, i + 1)
    const prv = p.closed ? (i - 1 + n) % n : Math.max(0, i - 1)
    const dx = x - p.x[i]
    const dz = z - p.z[i]
    const along = dx * p.tx[i] + dz * p.tz[i]
    let a = i
    let b = nxt
    if (along < 0 && (p.closed || i > 0)) {
      a = prv
      b = i
    }
    const sx = p.x[b] - p.x[a]
    const sz = p.z[b] - p.z[a]
    const len2 = sx * sx + sz * sz || 1
    const f = clamp(((x - p.x[a]) * sx + (z - p.z[a]) * sz) / len2, 0, 1)
    const cx = p.x[a] + sx * f
    const cz = p.z[a] + sz * f
    const tx = lerp(p.tx[a], p.tx[b], f)
    const tz = lerp(p.tz[a], p.tz[b], f)
    const tl = Math.hypot(tx, tz) || 1
    // rechts = (-tz, tx)
    const rx = -tz / tl
    const rz = tx / tl
    const lateral = (x - cx) * rx + (z - cz) * rz
    let s = p.s[a] + f * Math.sqrt(len2)
    if (p.closed && b === 0 && a === n - 1) s = p.s[a] + f * (p.length - p.s[a])
    return {
      a, b, f, s, lateral,
      cx, cz, tx: tx / tl, tz: tz / tl, rx, rz,
      groundY: lerp(p.y[a], p.y[b], f),
      hw: lerp(p.hw[a], p.hw[b], f),
      mg: lerp(p.mg[a], p.mg[b], f),
      d2: (x - cx) ** 2 + (z - cz) ** 2,
    }
  }

  function candidates(x, z) {
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    const found = []
    for (let gx = cx - 2; gx <= cx + 2; gx++) {
      for (let gz = cz - 2; gz <= cz + 2; gz++) {
        const list = grid.get(`${gx},${gz}`)
        if (list) for (const v of list) found.push(v)
      }
    }
    return found
  }

  /** Nächstes Sample je zusammenhängendem Abschnitt (eine Linie kann dieselbe Stelle mehrfach passieren). */
  function localBest(x, z, list) {
    const best = new Map() // key path:group → { p, i, d2 }
    list.sort((u, v) => u - v)
    let lastPath = -1
    let lastI = -10
    let group = 0
    for (const v of list) {
      const pi = Math.floor(v / 100000)
      const i = v % 100000
      if (pi !== lastPath || i - lastI > 6) group++
      lastPath = pi
      lastI = i
      const p = paths[pi]
      const d2 = (x - p.x[i]) ** 2 + (z - p.z[i]) ** 2
      const key = group
      const cur = best.get(key)
      if (!cur || d2 < cur.d2) best.set(key, { p, i, d2, group })
    }
    // Geschlossene Linie: Gruppe am Ende und am Anfang gehören zusammen
    const out = [...best.values()]
    for (const a of out) {
      if (!a.p.closed) continue
      for (const b of out) {
        if (a === b || b.p !== a.p || a.dead || b.dead) continue
        const di = Math.abs(a.i - b.i)
        if (a.p.n - di <= 8) {
          const loser = a.d2 <= b.d2 ? b : a
          loser.dead = true
        }
      }
    }
    return out.filter((c) => !c.dead)
  }

  function globalNearest(x, z) {
    let best = null
    for (const p of paths) {
      for (let i = 0; i < p.n; i += 2) {
        const d2 = (x - p.x[i]) ** 2 + (z - p.z[i]) ** 2
        if (!best || d2 < best.d2) best = { p, i, d2 }
      }
    }
    return [best]
  }

  const SURF = SURF_IDS

  /**
   * Wo befindet sich ein Punkt? out wird befüllt und zurückgegeben.
   *   path, s (auf der Linie), mainS (Fortschritt auf der Hauptlinie), lateral (rechts +), hw, wall
   *   ground (Boden vorhanden), groundY, surface (Belag-ID), offroad, outside (hinter der Wand/Kante)
   *   edgeVoid, roof, water, tx/tz (Fahrtrichtung der Strecke), rx/rz (rechts)
   */
  function query(x, y, z, out = {}) {
    let list = localBest(x, z, candidates(x, z))
    if (!list.length) list = globalNearest(x, z)
    let infos = list.map((c) => ({ c, info: segInfo(c.p, c.i, x, z) }))
    // Nur Ebenen unterhalb (bzw. knapp über) dem Kart kommen als Boden in Frage
    let eligible = infos.filter((e) => e.info.groundY <= y + 1.6)
    if (!eligible.length) eligible = infos.slice().sort((u, v) => u.info.groundY - v.info.groundY).slice(0, 1)
    const top = Math.max(...eligible.map((e) => e.info.groundY))
    const level = eligible.filter((e) => e.info.groundY >= top - 4)
    // Innerhalb der Wände → kleinste relative Seitenlage gewinnt, sonst die nächste Linie (Wandkontakt)
    let pick = null
    let pickScore = Infinity
    for (const e of level) {
      const i = e.info
      const wall = i.hw + i.mg
      const inside = Math.abs(i.lateral) <= wall
      const score = (inside ? 0 : 1000) + Math.abs(i.lateral) / Math.max(1, i.hw) + (e.c.p.kind === 'main' ? 0 : 0.02)
      if (score < pickScore) {
        pickScore = score
        pick = e
      }
    }
    const p = pick.c.p
    const i = pick.info
    const idx = i.f < 0.5 ? i.a : i.b
    const wall = i.hw + i.mg
    const absLat = Math.abs(i.lateral)
    const edgeVoid = p.edge[idx] === 1
    const gap = p.gap[idx] === 1
    out.path = p
    out.pathIndex = p.index
    out.idx = idx
    out.s = i.s
    out.mainS = mainSOf(p, i.s)
    out.lateral = i.lateral
    out.hw = i.hw
    out.wall = wall
    out.tx = i.tx
    out.tz = i.tz
    out.rx = i.rx
    out.rz = i.rz
    out.cx = i.cx
    out.cz = i.cz
    out.groundY = i.groundY
    out.onRoad = absLat <= i.hw
    out.offroad = absLat > i.hw && absLat <= wall
    out.outside = absLat > wall
    out.edgeVoid = edgeVoid
    out.gap = gap
    out.ground = !gap && !(edgeVoid && absLat > wall)
    out.surface = out.onRoad ? SURF[p.surf[idx]] : SURF[p.off[idx]]
    out.roof = p.roof[idx] === 1
    out.water = p.water[idx] === 1 && !out.onRoad
    out.curv = p.curv[idx]
    return out
  }

  /** Fortschritt auf der Hauptlinie (Abzweigungen werden linear auf ihren Hauptabschnitt abgebildet). */
  function mainSOf(p, s) {
    if (p.kind === 'main') return s
    const u = clamp(s / p.length, 0, 1)
    return (p.mainS0 + u * (p.mainS1 - p.mainS0)) % L
  }

  function pointAt(p, s) {
    if (p.closed) s = ((s % p.length) + p.length) % p.length
    else s = clamp(s, 0, p.length)
    const f = s / p.step
    let a = Math.floor(f)
    const w = f - a
    const n = p.n
    a = p.closed ? a % n : Math.min(n - 1, a)
    const b = p.closed ? (a + 1) % n : Math.min(n - 1, a + 1)
    const tx = lerp(p.tx[a], p.tx[b], w)
    const tz = lerp(p.tz[a], p.tz[b], w)
    const tl = Math.hypot(tx, tz) || 1
    return {
      x: lerp(p.x[a], p.x[b], w),
      y: lerp(p.y[a], p.y[b], w),
      z: lerp(p.z[a], p.z[b], w),
      tx: tx / tl,
      tz: tz / tl,
      hw: lerp(p.hw[a], p.hw[b], w),
      mg: lerp(p.mg[a], p.mg[b], w),
      idx: a,
      curv: p.curv[a],
    }
  }

  const sAtT = (path, t) => path.s[indexAtT(path, t)]
  const pathById = Object.fromEntries(paths.map((p) => [p.id, p]))

  /** Ort eines Streckenelements: { t } auf der Hauptlinie oder { branch, u } auf einer Abzweigung. */
  function resolve(feat) {
    const p = feat.branch ? pathById[feat.branch] : main
    const s = feat.branch ? (feat.u ?? 0.5) * p.length : sAtT(main, feat.t)
    return { p, s }
  }

  // ---------- Checkpoints ----------
  const K = def.checkpoints ?? Math.max(6, Math.round(L / 95))
  const checkpoints = []
  for (let k = 0; k < K; k++) {
    const s = (k / K) * L
    const pt = pointAt(main, s)
    checkpoints.push({ index: k, s, x: pt.x, y: pt.y, z: pt.z, tx: pt.tx, tz: pt.tz, hw: pt.hw })
  }

  // ---------- Boost-Pads, Rampen, Item-Boxen ----------
  function zone(feat, len, width) {
    const { p, s } = resolve(feat)
    const pt = pointAt(p, s)
    const lat = (feat.l ?? 0) * pt.hw
    return {
      path: p.index, s0: s - len / 2, s1: s + len / 2, l0: lat - width / 2, l1: lat + width / 2,
      x: pt.x - pt.tz * lat, y: pt.y, z: pt.z + pt.tx * lat, tx: pt.tx, tz: pt.tz, len, width,
    }
  }
  const pads = (def.pads ?? []).map((f) => zone(f, f.len ?? 7, f.w ?? 6))
  const ramps = (def.ramps ?? []).map((f) => ({ ...zone(f, f.len ?? 5, f.w ?? 9), power: f.power ?? 10, height: f.height ?? 1.4 }))
  const boxes = []
  for (const row of def.items ?? []) {
    const { p, s } = resolve(row)
    const pt = pointAt(p, s)
    const count = row.count ?? 4
    for (let k = 0; k < count; k++) {
      const lat = count === 1 ? 0 : lerp(-0.7, 0.7, k / (count - 1)) * pt.hw
      boxes.push({ id: boxes.length, path: p.index, s, x: pt.x - pt.tz * lat, y: pt.y + 1.4, z: pt.z + pt.tx * lat })
    }
  }

  /** Startaufstellung: Platz i (0 = Pole) hinter der Ziellinie, zwei Spalten versetzt. */
  function gridSlot(i) {
    const row = Math.floor(i / 2)
    const col = i % 2
    const F = WORLD.featureScale
    const s = L - 9 * F - row * 7.5 * F - col * 2.5 * F
    const pt = pointAt(main, s)
    const lat = (col === 0 ? -0.42 : 0.42) * pt.hw
    return { x: pt.x - pt.tz * lat, y: pt.y, z: pt.z + pt.tx * lat, yaw: Math.atan2(pt.tx, pt.tz), s }
  }

  /** Rücksetzpunkt auf der Hauptlinie bei Fortschritt s (Mitte der Fahrbahn, in Fahrtrichtung). */
  function resetPoint(s, lateralHint = 0) {
    const pt = pointAt(main, s)
    const lat = clamp(lateralHint, -pt.hw * 0.5, pt.hw * 0.5)
    return { x: pt.x - pt.tz * lat, y: pt.y + 0.3, z: pt.z + pt.tx * lat, yaw: Math.atan2(pt.tx, pt.tz), s }
  }

  return {
    id: def.id,
    def,
    name: def.name,
    L,
    main,
    paths,
    pathById,
    checkpoints,
    pads,
    ramps,
    boxes,
    bounds: { minX, maxX, minZ, maxZ, minY, maxY },
    query,
    pointAt,
    mainSOf,
    gridSlot,
    resetPoint,
    sAtT: (t) => sAtT(main, t),
    resolve,
  }
}
