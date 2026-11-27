// Fußgänger (reine Logik): Zustandsautomat je Person, Wege über die Gehwege und Zebrastreifen.
//
//   walk    läuft den Gehwegring eines Blocks entlang (eigene Spur, eigenes Tempo), weicht Hindernissen aus
//   idle    bleibt kurz stehen (Schaufenster, Telefon)
//   wait    wartet an der Ecke auf Fußgänger-Grün (= Rot für die Autos dieser Straße)
//   cross   quert auf dem Zebrastreifen zum Nachbarblock
//   flee    rennt vor einer Gefahr weg (Auto auf dem Gehweg, Zusammenstoß), danach zurück zum Gehweg
//   down    angefahren/niedergeschlagen: liegt kurz am Boden, steht auf und flieht
//   dead    ausgeschaltet: bleibt liegen, bis er außer Reichweite verschwindet
//   deal    bleibt beim Spieler stehen (Verkaufsgespräch)
// Tagesablauf vereinfacht über Dichte: Geschäftsviertel tagsüber voll, Ausgehviertel abends, nachts fast leer;
// bei Regen weniger Menschen, die es eilig haben. Nur im Umkreis des Spielers aktiv (Ring wie beim Verkehr).
import { CITY } from './config.js'
import { cellDistrict, districtAt } from './districts.js'
import { HR, walkAllowed } from './roads.js'
import { createRng } from '../../omgo-farm/shared/rng.js'

const C = CITY.cell
export const OUTFIT_COUNT = 8

export const CROWD = {
  inset: HR + 2, // Laufspur: 2 m vom Bordstein
  radiusSpawn: [18, 58],
  radiusDrop: 72,
  max: 62,
  walk: [1.15, 1.6],
  run: 4.6,
}

const DAY = {
  downtown: [0.25, 1, 0.45],
  entertainment: [0.2, 0.6, 1],
  park: [0.1, 0.9, 0.3],
  projects: [0.25, 0.6, 0.6],
  suburbs: [0.1, 0.5, 0.35],
  industrial: [0.08, 0.5, 0.12],
  harbor: [0.05, 0.35, 0.1],
  hills: [0.05, 0.3, 0.15],
}

/** Dichte (0 … 1) nach Bezirk und Stunde: [Nacht, Tag, Abend] */
export function crowdFactor(district, hour) {
  const t = DAY[district]
  if (!t) return 0
  const h = ((hour % 24) + 24) % 24
  if (h < 6) return t[0]
  if (h < 18) return t[1]
  if (h < 23) return t[2]
  return (t[0] + t[2]) / 2
}

/** Hat die Zelle Gehwege? */
export const walkable = (i, j) => {
  const d = cellDistrict(i, j)
  return d !== 'edge' && d !== 'outskirts'
}

const sideLen = (a) => C - 2 * a

/** Punkt auf dem Gehwegring der Zelle (i, j) bei Umfangsposition t (Ecke 0 = NW, im Uhrzeigersinn) */
export function ringPoint(i, j, t, a, out = {}) {
  const L = sideLen(a)
  const P = 4 * L
  t = ((t % P) + P) % P
  const side = Math.floor(t / L)
  const u = t - side * L
  const x0 = i * C + a
  const z0 = j * C + a
  const x1 = (i + 1) * C - a
  const z1 = (j + 1) * C - a
  if (side === 0) [out.x, out.z] = [x0 + u, z0]
  else if (side === 1) [out.x, out.z] = [x1, z0 + u]
  else if (side === 2) [out.x, out.z] = [x1 - u, z1]
  else [out.x, out.z] = [x0, z1 - u]
  return out
}

/** Nächste Umfangsposition auf dem Ring zu einem Punkt */
export function ringNearest(i, j, x, z, a) {
  const L = sideLen(a)
  const lx = Math.min(L, Math.max(0, x - (i * C + a)))
  const lz = Math.min(L, Math.max(0, z - (j * C + a)))
  const d = [z - (j * C + a), (i + 1) * C - a - x, (j + 1) * C - a - z, x - (i * C + a)].map(
    Math.abs,
  )
  const side = d.indexOf(Math.min(...d))
  // auf [0, 4L) halten: an der Nordwestecke ergäbe Seite 3 sonst genau 4L (eine „fünfte“ Ecke)
  return [lx, L + lz, 2 * L + (L - lx), 3 * L + (L - lz)][side] % (4 * L)
}

// Querungen je Ecke: [Nachbar di, dj, Zielecke, Straßenachse, Knoten-Versatz gx, gz]
const CROSS = [
  [
    [0, -1, 3, 'ew', 0, 0],
    [-1, 0, 1, 'ns', 0, 0],
  ],
  [
    [0, -1, 2, 'ew', 1, 0],
    [1, 0, 0, 'ns', 1, 0],
  ],
  [
    [0, 1, 1, 'ew', 1, 1],
    [1, 0, 3, 'ns', 1, 1],
  ],
  [
    [0, 1, 0, 'ew', 0, 1],
    [-1, 0, 2, 'ns', 0, 1],
  ],
]

export function createCrowd({ seed = CITY.seed } = {}) {
  const rng = createRng((seed ^ 0x5e11) >>> 0)
  const peds = []
  let nextId = 1
  let spawnT = 0
  const pt = {}

  function make(i, j, t, extra = {}) {
    const a = CROWD.inset + (rng() - 0.5) * 1.2
    ringPoint(i, j, t, a, pt)
    const p = {
      id: nextId++,
      outfit: Math.floor(rng() * OUTFIT_COUNT),
      i,
      j,
      a,
      t,
      dir: rng() < 0.5 ? 1 : -1,
      x: pt.x,
      z: pt.z,
      yaw: 0,
      v: 0,
      pace: CROWD.walk[0] + rng() * (CROWD.walk[1] - CROWD.walk[0]),
      mode: 'walk',
      timer: 2 + rng() * 8,
      cross: null,
      threat: null,
      phase: rng() * 10,
      stuck: 0,
      ...extra,
    }
    peds.push(p)
    return p
  }

  function spawn(focus, hour, rain) {
    for (let tries = 0; tries < 6; tries++) {
      const i = Math.floor(focus.x / C) + Math.floor(rng() * 3) - 1
      const j = Math.floor(focus.z / C) + Math.floor(rng() * 3) - 1
      if (!walkable(i, j)) continue
      if (rng() > crowdFactor(cellDistrict(i, j), hour) * (1 - rain * 0.6)) continue
      const t = rng() * 4 * sideLen(CROWD.inset)
      ringPoint(i, j, t, CROWD.inset, pt)
      const d = Math.hypot(pt.x - focus.x, pt.z - focus.z)
      if (d < CROWD.radiusSpawn[0] || d > CROWD.radiusSpawn[1]) continue
      return make(i, j, t)
    }
    return null
  }

  /** Gefahr melden: alle in Reichweite fliehen (z. B. Auto auf dem Gehweg) */
  function scare(x, z, radius) {
    for (const p of peds) {
      if (p.mode === 'down' || p.mode === 'clerk' || p.mode === 'dead') continue
      if (Math.hypot(p.x - x, p.z - z) < radius) {
        p.mode = 'flee'
        p.threat = { x, z }
        p.timer = 3 + rng() * 2
      }
    }
  }

  /** Angefahren: zu Boden, danach Flucht */
  function knock(p, nx, nz, speed) {
    if (p.mode === 'clerk' || p.mode === 'dead') return
    p.mode = 'down'
    p.timer = 2.6 + Math.min(2, speed * 0.1)
    p.v = 0
    p.yaw = Math.atan2(-nx, -nz)
    p.x += nx * Math.min(2.5, speed * 0.15)
    p.z += nz * Math.min(2.5, speed * 0.15)
    p.threat = { x: p.x - nx * 3, z: p.z - nz * 3 }
  }

  /**
   * Treffer (Schlag, Schuss): Lebenspunkte abziehen. Rückgabe 'dead' | 'hurt'. Wer überlebt, geht kurz zu Boden
   * (bei Schlägen) bzw. flieht sofort.
   */
  function hurt(p, dmg, nx, nz, melee = false) {
    if (p.mode === 'dead') return 'dead'
    p.hp = (p.hp ?? 40) - dmg
    if (p.hp <= 0) {
      p.mode = 'dead'
      p.v = 0
      p.yaw = Math.atan2(-nx, -nz)
      return 'dead'
    }
    if (melee && p.mode !== 'clerk') knock(p, nx, nz, 4)
    else if (p.mode !== 'clerk') {
      p.mode = 'flee'
      p.threat = { x: p.x - nx * 3, z: p.z - nz * 3 }
      p.timer = 5
    }
    return 'hurt'
  }

  function moveTo(p, tx, tz, speed, dt, world) {
    const dx = tx - p.x
    const dz = tz - p.z
    const d = Math.hypot(dx, dz)
    if (d < 0.02) return d
    const st = Math.min(d, speed * dt)
    const nx = p.x + (dx / d) * st
    const nz = p.z + (dz / d) * st
    const res = world ? world.collide(nx, nz, 0.28, pt) : { x: nx, z: nz }
    const moved = Math.hypot(res.x - p.x, res.z - p.z)
    p.stuck = moved < st * 0.25 ? p.stuck + dt : 0
    p.x = res.x
    p.z = res.z
    p.v = moved / dt
    const want = Math.atan2(dx, dz)
    let dy = want - p.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    p.yaw += dy * Math.min(1, dt * 9)
    return d
  }

  /**
   * Ein Schritt. ctx: { time (Ampeltakt), hour, rain, focus, player: { x, z }, density, world (Kollision) }
   */
  function step(dt, ctx) {
    spawnT -= dt
    if (spawnT <= 0) {
      spawnT = 0.25
      const local = crowdFactor(districtAt(ctx.focus.x, ctx.focus.z), ctx.hour)
      const want = Math.round(
        CROWD.max * (ctx.density ?? 1) * Math.max(0.15, local) * (1 - ctx.rain * 0.5),
      )
      // weit unter dem Soll (nach Laden/Teleport): mehrere auf einmal
      let have = peds.filter((p) => p.mode !== 'clerk').length
      for (let n = 0; n < 5 && have < want; n++) if (spawn(ctx.focus, ctx.hour, ctx.rain)) have++
      for (let k = peds.length - 1; k >= 0; k--) {
        const p = peds[k]
        if (p.mode === 'clerk') continue
        if (Math.hypot(p.x - ctx.focus.x, p.z - ctx.focus.z) > CROWD.radiusDrop) peds.splice(k, 1)
      }
    }
    const hurry = ctx.rain > 0.5 ? 1.7 : 1
    for (const p of peds) {
      p.phase += p.v * dt
      if (p.mode === 'clerk' || p.mode === 'dead') {
        p.v = 0
        continue
      }
      if (p.mode === 'deal') {
        p.v = 0
        if ((p.timer -= dt) <= 0) {
          p.mode = 'walk'
          p.timer = 4
        }
        continue
      }
      // Spieler ausweichen (kurz zur Seite, nicht hindurch)
      if (ctx.player && p.mode !== 'down') {
        const dx = p.x - ctx.player.x
        const dz = p.z - ctx.player.z
        const d = Math.hypot(dx, dz)
        if (d < 0.62 && d > 1e-4) {
          p.x += (dx / d) * (0.62 - d)
          p.z += (dz / d) * (0.62 - d)
        }
      }
      if (p.mode === 'down') {
        p.v = 0
        if ((p.timer -= dt) <= 0) {
          p.mode = 'flee'
          p.timer = 4
        }
        continue
      }
      if (p.mode === 'flee') {
        const dx = p.x - p.threat.x
        const dz = p.z - p.threat.z
        const d = Math.hypot(dx, dz) || 1
        moveTo(p, p.x + (dx / d) * 3, p.z + (dz / d) * 3, CROWD.run, dt, ctx.world)
        if ((p.timer -= dt) <= 0) {
          // zurück zum nächsten Gehweg
          const i = Math.floor(p.x / C)
          const j = Math.floor(p.z / C)
          if (!walkable(i, j)) {
            p.timer = 1
            continue
          }
          p.i = i
          p.j = j
          p.t = ringNearest(i, j, p.x, p.z, p.a)
          p.mode = 'return'
        }
        continue
      }
      if (p.mode === 'return') {
        ringPoint(p.i, p.j, p.t, p.a, pt)
        if (moveTo(p, pt.x, pt.z, p.pace * 1.3, dt, ctx.world) < 0.3) p.mode = 'walk'
        continue
      }
      if (p.mode === 'idle') {
        p.v = 0
        if ((p.timer -= dt) <= 0) {
          p.mode = 'walk'
          p.timer = 6 + rng() * 14
        }
        continue
      }
      if (p.mode === 'wait') {
        p.v = 0
        const c = p.cross
        if (walkAllowed(c.gx, c.gz, c.axis, ctx.time)) p.mode = 'cross'
        else if ((p.timer -= dt) <= -25) p.mode = 'walk' // gibt auf und läuft weiter
        continue
      }
      if (p.mode === 'cross') {
        const c = p.cross
        if (moveTo(p, c.tx, c.tz, p.pace * 1.25 * hurry, dt, null) < 0.25) {
          p.i = c.i
          p.j = c.j
          p.t = c.t
          p.cross = null
          p.mode = 'walk'
          p.dir = rng() < 0.5 ? 1 : -1
        }
        continue
      }
      // walk: Ziel etwas voraus auf dem Ring
      const L = sideLen(p.a)
      const before = Math.floor(p.t / L)
      p.t += p.dir * p.pace * hurry * dt
      const P = 4 * L
      p.t = ((p.t % P) + P) % P
      const after = Math.floor(p.t / L)
      ringPoint(p.i, p.j, p.t + p.dir * 1.2, p.a, pt)
      moveTo(p, pt.x, pt.z, p.pace * hurry, dt, ctx.world)
      if (p.stuck > 1.5) {
        p.dir = -p.dir
        p.stuck = 0
      }
      // Ecke erreicht: evtl. Straße queren
      if (before !== after) {
        const corner = (p.dir > 0 ? after : before) & 3
        const opts = CROSS[corner].filter(([di, dj]) => walkable(p.i + di, p.j + dj))
        if (opts.length && rng() < 0.4) {
          const [di, dj, tc, axis, ngx, ngz] = opts[Math.floor(rng() * opts.length)]
          const ni = p.i + di
          const nj = p.j + dj
          const tt = tc * L
          ringPoint(ni, nj, tt, p.a, pt)
          p.cross = { i: ni, j: nj, t: tt, tx: pt.x, tz: pt.z, axis, gx: p.i + ngx, gz: p.j + ngz }
          p.mode = 'wait'
          p.timer = 0
          ringPoint(p.i, p.j, corner * L, p.a, pt)
          p.x = pt.x
          p.z = pt.z
          p.yaw = Math.atan2(p.cross.tx - p.x, p.cross.tz - p.z)
          continue
        }
      }
      if ((p.timer -= dt) <= 0) {
        p.timer = 8 + rng() * 16
        if (rng() < 0.35 && hurry === 1) {
          p.mode = 'idle'
          p.timer = 2 + rng() * 4
        }
      }
    }
  }

  /** Feste Person (Verkäufer im Laden): steht, bleibt beim Entfernen bestehen */
  function addClerk(x, z, yaw, outfit) {
    return make(0, 0, 0, { x, z, yaw, mode: 'clerk', outfit, v: 0 })
  }
  function removeClerks() {
    for (let k = peds.length - 1; k >= 0; k--) if (peds[k].mode === 'clerk') peds.splice(k, 1)
  }

  return {
    peds,
    step,
    scare,
    knock,
    hurt,
    addClerk,
    removeClerks,
    make,
    clear: () => (peds.length = 0),
  }
}
