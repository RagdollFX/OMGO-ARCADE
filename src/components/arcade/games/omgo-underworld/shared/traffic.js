// Straßenverkehr (reine Logik): Autos folgen den Fahrspuren des Straßennetzes (shared/roads.js).
//
//   • Fahren   Folgeregel: Zieltempo = Tempolimit, begrenzt durch die Lücke zum nächsten Hindernis voraus
//              (Autos, Fußgänger, Spieler, abgestellte Fahrzeuge, Haltelinie bei Rot/Gelb)
//   • Kreuzung geradeaus / rechts / links (Bézierbogen); Linksabbieger warten auf freien Gegenverkehr
//   • Reaktion gestoppt nach Zusammenstoß (Trotz-Hupe), Hupen bei Blockade, Spieler/Fußgänger werden angefahren,
//              wenn sie direkt vor ein fahrendes Auto springen
//   • Dichte   nach Bezirk und Tageszeit, nur im Umkreis des Spielers (Ring: außerhalb des Bildes erzeugen,
//              weit weg entfernen) – entfernte Straßen werden nicht simuliert
// Die Verkehrsautos sind kinematisch (kein Physik-Rig): günstig genug für viele gleichzeitig. Kapert der Spieler
// eines, übernimmt der Rig von OMGO RACING (client/actors.js).
import { CITY } from './config.js'
import { districtAt } from './districts.js'
import { PARK_MIX, TYPE_PAINTS, VEHICLE_TYPES } from './vehicles.js'
import {
  DIRS,
  HR,
  STOP,
  NODES,
  axisOf,
  bezier,
  lanePoint,
  signalState,
  speedLimit,
  turnPath,
  validNode,
} from './roads.js'
import { createRng } from '../../omgo-farm/shared/rng.js'

const C = CITY.cell

export const TRAFFIC = {
  radiusSpawn: [46, 100], // Erzeugung in diesem Abstand zum Spieler
  radiusDrop: 130,
  max: 40,
  lookahead: 7, // + Tempo × 2,2 s
  lateral: 1.6, // seitliche Breite, in der ein Hindernis "in der Spur" liegt
}

const DENSITY = {
  downtown: 1,
  entertainment: 0.9,
  park: 0.8,
  projects: 0.6,
  industrial: 0.6,
  suburbs: 0.5,
  harbor: 0.5,
  hills: 0.35,
  outskirts: 0.15,
  edge: 0.1,
}

/** Verkehrsaufkommen nach Uhrzeit (0 … 1): Berufsverkehr hoch, nachts wenig */
export function timeFactor(hour) {
  const h = ((hour % 24) + 24) % 24
  if (h < 5) return 0.22
  if (h < 7) return 0.35 + (h - 5) * 0.3
  if (h < 20) return 1
  return Math.max(0.3, 1 - (h - 20) * 0.17)
}

function weighted(rng, table) {
  let sum = 0
  for (const w of Object.values(table)) sum += w
  let r = rng() * sum
  for (const [k, w] of Object.entries(table)) if ((r -= w) <= 0) return k
  return Object.keys(table)[0]
}

/** Nächste Richtung an einer Kreuzung (kein Wenden, nicht aus dem Netz hinaus) */
function chooseNext(rng, gx, gz, d) {
  const opts = [
    [d, 0.55],
    [(d + 1) % 4, 0.25],
    [(d + 3) % 4, 0.2],
  ].filter(([nd]) => validNode(gx + DIRS[nd][0], gz + DIRS[nd][1]))
  if (!opts.length) return (d + 2) % 4
  let sum = 0
  for (const [, w] of opts) sum += w
  let r = rng() * sum
  for (const [nd, w] of opts) if ((r -= w) <= 0) return nd
  return opts[0][0]
}

export function createTraffic({ seed = CITY.seed } = {}) {
  const rng = createRng((seed ^ 0x7a1f) >>> 0)
  const agents = []
  let nextId = 1
  let spawnT = 0
  const tmp = {}

  /** Position und Richtung eines Autos aus seinem Fahrzustand */
  function place(a) {
    if (a.mode === 'turn')
      bezier(a.turn.p0, a.turn.p1, a.turn.p2, Math.min(1, a.tt / a.turn.len), tmp)
    else lanePoint(a.gx, a.gz, a.d, a.s, tmp)
    a.x = tmp.x + a.ox
    a.z = tmp.z + a.oz
    a.yaw = tmp.yaw
  }

  function spawn(focus, hour, opts) {
    const fgx = Math.round(focus.x / C)
    const fgz = Math.round(focus.z / C)
    for (let tries = 0; tries < 6; tries++) {
      const gx = fgx + Math.floor(rng() * 5) - 2
      const gz = fgz + Math.floor(rng() * 5) - 2
      const d = Math.floor(rng() * 4)
      if (!validNode(gx, gz) || !validNode(gx + DIRS[d][0], gz + DIRS[d][1])) continue
      const s = HR + 8 + rng() * (C - STOP - HR - 18)
      const p = lanePoint(gx, gz, d, s, {})
      const dist = Math.hypot(p.x - focus.x, p.z - focus.z)
      if (dist < TRAFFIC.radiusSpawn[0] || dist > TRAFFIC.radiusSpawn[1]) continue
      if (agents.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 12)) continue
      if (opts.blocked?.(p.x, p.z)) continue
      const district = districtAt(p.x, p.z)
      const type = weighted(rng, PARK_MIX[district] ?? PARK_MIX.suburbs)
      const paints = TYPE_PAINTS[type]
      const a = {
        id: nextId++,
        type,
        paint: paints[Math.floor(rng() * paints.length)],
        len: VEHICLE_TYPES[type].len,
        wid: VEHICLE_TYPES[type].wid,
        gx,
        gz,
        d,
        s,
        next: chooseNext(rng, gx + DIRS[d][0], gz + DIRS[d][1], d),
        v: speedLimit(gx, gz, d) * 0.8,
        mode: 'lane',
        turn: null,
        tt: 0,
        ox: 0,
        oz: 0,
        stun: 0,
        blockedT: 0,
        mood: 0.88 + rng() * 0.22, // Fahrstil: langsamer … flotter
        x: 0,
        z: 0,
        yaw: 0,
        brake: false,
      }
      place(a)
      agents.push(a)
      return a
    }
    return null
  }

  /** Lücke zum nächsten Hindernis in Fahrtrichtung (Meter bis zur eigenen Front), Infinity wenn frei */
  function gapAhead(a, obstacles, self) {
    const fx = Math.sin(a.yaw)
    const fz = Math.cos(a.yaw)
    const range = TRAFFIC.lookahead + a.v * 2.2
    let gap = Infinity
    let who = null
    const check = (x, z, half, kind) => {
      const dx = x - a.x
      const dz = z - a.z
      const along = dx * fx + dz * fz
      if (along <= 0 || along > range + half + a.len / 2) return
      const lat = Math.abs(dx * fz - dz * fx)
      if (lat > TRAFFIC.lateral + (kind === 'car' ? 0 : 0.3)) return
      const g = along - a.len / 2 - half
      if (g < gap) {
        gap = g
        who = kind
      }
    }
    for (const o of agents) if (o !== self) check(o.x, o.z, o.len / 2, 'car')
    for (const o of obstacles) check(o.x, o.z, o.half ?? o.r ?? 0.4, o.kind)
    return { gap, who }
  }

  /** Muss ein Linksabbieger warten? (Gegenverkehr nahe der Kreuzung) */
  function oncoming(a) {
    const ngx = a.gx + DIRS[a.d][0]
    const ngz = a.gz + DIRS[a.d][1]
    const opp = (a.d + 2) % 4
    return agents.some((o) => {
      if (o === a) return false
      // Gegenverkehr fährt auf dieselbe Kreuzung zu und ist nah an der Haltelinie
      const sameNode = o.gx + DIRS[opp][0] === ngx && o.gz + DIRS[opp][1] === ngz
      if (o.mode === 'lane' && o.d === opp && sameNode && o.s > C - STOP - 26 && o.v > 1)
        return true
      return (
        o.mode === 'turn' && o.turn.d === opp && o.turn.node[0] === ngx && o.turn.node[1] === ngz
      )
    })
  }

  /**
   * Ein Schritt. ctx: { time (s, Ampeltakt), focus, hour, obstacles: [{ x, z, r|half, kind }],
   * player: { x, z, r, onFoot } | null, density (0 … 1, Qualitätsfaktor), blocked(x, z) }
   * Rückgabe: Ereignisse [{ type: 'hitPlayer' | 'hitPed' | 'honk', … }]
   */
  function step(dt, ctx) {
    const events = []
    // Erzeugen / Entfernen
    spawnT -= dt
    if (spawnT <= 0) {
      spawnT = 0.35
      const want = Math.round(
        TRAFFIC.max *
          (ctx.density ?? 1) *
          timeFactor(ctx.hour) *
          (DENSITY[districtAt(ctx.focus.x, ctx.focus.z)] ?? 0.5),
      )
      for (let n = 0; n < 3 && agents.length < want; n++) spawn(ctx.focus, ctx.hour, ctx)
      for (let k = agents.length - 1; k >= 0; k--) {
        const a = agents[k]
        if (
          Math.hypot(a.x - ctx.focus.x, a.z - ctx.focus.z) > TRAFFIC.radiusDrop ||
          (agents.length > want + 4 &&
            Math.hypot(a.x - ctx.focus.x, a.z - ctx.focus.z) > TRAFFIC.radiusSpawn[0] + 20)
        )
          agents.splice(k, 1)
      }
    }
    for (const a of agents) {
      a.ox *= Math.exp(-3 * dt)
      a.oz *= Math.exp(-3 * dt)
      if (a.stun > 0) {
        a.stun -= dt
        a.v = Math.max(0, a.v - 14 * dt)
        a.brake = true
        place(a)
        continue
      }
      const limit = (a.mode === 'turn' ? 7 : speedLimit(a.gx, a.gz, a.d)) * a.mood
      let { gap, who } = gapAhead(a, ctx.obstacles, a)
      // Haltelinie
      if (a.mode === 'lane') {
        const ngx = a.gx + DIRS[a.d][0]
        const ngz = a.gz + DIRS[a.d][1]
        const toStop = C - STOP - (a.s + a.len / 2)
        if (toStop > -0.5) {
          const sig = signalState(ngx, ngz, axisOf(a.d), ctx.time)
          const mustStop =
            sig === 'red' ||
            (sig === 'yellow' && toStop > (a.v * a.v) / 12) ||
            (a.next === (a.d + 3) % 4 && oncoming(a))
          if (mustStop && toStop < gap) {
            gap = Math.max(0, toStop)
            who = 'signal'
          }
        }
      }
      const target = Math.min(limit, Math.max(0, (gap - 1.2) * 1.1))
      const acc = Math.max(-11, Math.min(3, (target - a.v) * 2.4))
      a.brake = acc < -1
      a.v = Math.max(0, a.v + acc * dt)
      // blockiert durch den Spieler → hupen
      if (who === 'player' && a.v < 0.5) {
        a.blockedT += dt
        if (a.blockedT > 2.2) {
          a.blockedT = -3
          events.push({ type: 'honk', x: a.x, z: a.z })
        }
      } else a.blockedT = Math.max(0, a.blockedT - dt)
      // vorwärts
      if (a.mode === 'lane') {
        a.s += a.v * dt
        if (a.s >= C - HR) {
          const ngx = a.gx + DIRS[a.d][0]
          const ngz = a.gz + DIRS[a.d][1]
          a.turn = { ...turnPath(ngx, ngz, a.d, a.next), node: [ngx, ngz] }
          a.tt = a.s - (C - HR)
          a.mode = 'turn'
          a.gx = ngx
          a.gz = ngz
        }
      } else {
        a.tt += a.v * dt
        if (a.tt >= a.turn.len) {
          a.d = a.turn.d2
          a.s = HR + (a.tt - a.turn.len)
          a.mode = 'lane'
          a.turn = null
          a.next = chooseNext(rng, a.gx + DIRS[a.d][0], a.gz + DIRS[a.d][1], a.d)
        }
      }
      place(a)
      // Zusammenstoß mit Spieler zu Fuß / Fußgängern (nur bei Tempo)
      if (a.v > 3) {
        const hit = (x, z, r) => {
          const fx = Math.sin(a.yaw)
          const fz = Math.cos(a.yaw)
          const dx = x - a.x
          const dz = z - a.z
          const along = dx * fx + dz * fz
          const lat = dx * fz - dz * fx
          return Math.abs(along) < a.len / 2 + r && Math.abs(lat) < a.wid / 2 + r
        }
        const p = ctx.player
        if (p?.onFoot && hit(p.x, p.z, p.r)) {
          events.push({
            type: 'hitPlayer',
            speed: a.v,
            nx: Math.sin(a.yaw),
            nz: Math.cos(a.yaw),
            agent: a,
          })
          a.stun = 2
          a.v *= 0.3
        }
        for (const o of ctx.obstacles)
          if (o.kind === 'ped' && hit(o.x, o.z, 0.3)) {
            events.push({
              type: 'hitPed',
              ref: o.ref,
              speed: a.v,
              nx: Math.sin(a.yaw),
              nz: Math.cos(a.yaw),
            })
            a.stun = 2
            a.v *= 0.4
          }
      }
    }
    return events
  }

  /** Spieler rammt ein Verkehrsauto: Auto wird gestoßen und hält an */
  function bump(a, nx, nz, strength) {
    a.ox += nx * Math.min(1.2, strength * 0.06)
    a.oz += nz * Math.min(1.2, strength * 0.06)
    a.stun = Math.max(a.stun, 2.5 + Math.min(3, strength * 0.15))
    a.v *= 0.2
  }

  /** Auto aus dem Verkehr nehmen (Spieler kapert es) */
  function remove(a) {
    const n = agents.indexOf(a)
    if (n >= 0) agents.splice(n, 1)
  }

  return { agents, step, bump, remove, spawn, clear: () => (agents.length = 0) }
}

export { NODES }
