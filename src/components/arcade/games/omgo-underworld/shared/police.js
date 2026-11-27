// Bewaffnete Kräfte (reine Logik): Polizei (Streifen, Straßensperren, SWAT) und Gang-Einheiten (Gangster bei
// Aufträgen, eigene Leute, KI-Gangs – deren KI steht in shared/gangUnits.js).
//
// Einheiten zu Fuß – Zustandsautomat:
//   chase   läuft zum Spieler (Sichtkontakt) bzw. zur letzten bekannten Position
//   arrest  steht am Spieler und nimmt ihn fest (Fortschritt, solange er nicht wegrennt)
//   shoot   bleibt stehen, zielt und schießt (Trefferchance nach Abstand, Tempo des Ziels, Können)
//   search  kein Sichtkontakt: zur letzten bekannten Position, dann Umgebung absuchen
//   return  Fahndung vorbei: zurück zum Streifenwagen (verschwindet dort)
//   guard, follow, move, dealer, fight   Gang-Einheiten (shared/gangUnits.js)
//   dead    liegt am Boden (verschwindet nach einer Weile bzw. außer Sicht)
// Streifenwagen fahren kinematisch über das Straßenraster (Wegsuche über die Kreuzungen) und – sobald sie den
// Spieler sehen – direkt auf ihn zu. Am Ziel steigen die Beamten aus. Neue Wagen erscheinen nur weit weg und
// außerhalb des sichtbaren Bereichs (nie direkt neben dem Spieler). Straßensperren ab vier Sternen.
// Fahrzeuge von KI-Gangs (faction 'rival', z. B. ein Konvoi) fahren eine feste Route; zerschossen (hp ≤ 0)
// bleiben sie stehen und die Besatzung steigt kampfbereit aus.
import { CITY } from './config.js'
import { NODES, validNode } from './roads.js'
import { WEAPONS } from './weapons.js'
import { policeBudget } from './wanted.js'
import { stepGangUnit } from './gangUnits.js'

const C = CITY.cell

export const UNIT_TYPES = {
  police: {
    faction: 'police',
    hp: 100,
    armor: 0,
    weapon: 'pistol',
    speed: 4.3,
    accuracy: 0.5,
    damage: 8,
    rate: 1.3,
    sight: 55,
  },
  swat: {
    faction: 'police',
    hp: 100,
    armor: 70,
    weapon: 'smg',
    speed: 4.5,
    accuracy: 0.55,
    damage: 5,
    rate: 4.5,
    sight: 60,
  },
  thug: {
    faction: 'thug',
    hp: 70,
    armor: 0,
    weapon: 'pistol',
    speed: 4.1,
    accuracy: 0.42,
    damage: 7,
    rate: 1.1,
    sight: 18,
  },
  boss: {
    faction: 'thug',
    hp: 150,
    armor: 40,
    weapon: 'smg',
    speed: 3.9,
    accuracy: 0.45,
    damage: 5,
    rate: 3.5,
    sight: 18,
  },
  // eigene Leute (Werte je Mitglied werden beim Erscheinen aus Kampfkraft/Ausrüstung gesetzt)
  crew: {
    faction: 'crew',
    hp: 100,
    armor: 0,
    weapon: 'pistol',
    speed: 4.6,
    accuracy: 0.5,
    damage: 9,
    rate: 1.4,
    sight: 30,
  },
  crewHeavy: {
    faction: 'crew',
    hp: 100,
    armor: 0,
    weapon: 'smg',
    speed: 4.6,
    accuracy: 0.55,
    damage: 6,
    rate: 4.5,
    sight: 32,
  },
  dealer: {
    faction: 'crew',
    hp: 70,
    armor: 0,
    weapon: null,
    speed: 4.4,
    accuracy: 0,
    damage: 0,
    rate: 1,
    sight: 12,
  },
  // KI-Gangs
  rival: {
    faction: 'rival',
    hp: 80,
    armor: 0,
    weapon: 'pistol',
    speed: 4.3,
    accuracy: 0.45,
    damage: 8,
    rate: 1.2,
    sight: 28,
  },
  rivalHeavy: {
    faction: 'rival',
    hp: 110,
    armor: 30,
    weapon: 'smg',
    speed: 4.2,
    accuracy: 0.5,
    damage: 5,
    rate: 4,
    sight: 30,
  },
}

export const CAR = { len: 4.7, wid: 1.84, r: 0.92, max: 36, cruise: 26, accel: 10, brake: 16 }

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** Sichtlinie: world.sight (über Autos und dünne Masten hinweg), sonst die Schusslinie */
const sight = (world, x0, z0, x1, z1) => (world.sight ?? world.raycast)(x0, z0, x1, z1)

/** Nächster Kreuzungsknoten zu einem Punkt */
export const nearestNode = (x, z) => [
  Math.max(0, Math.min(NODES, Math.round(x / C))),
  Math.max(0, Math.min(NODES, Math.round(z / C))),
]

/** Weg über das Straßenraster (L-förmig, erst entlang der Achse, auf der das Fahrzeug schon fährt) */
export function roadPath(from, to, preferX = true) {
  const path = []
  let [gx, gz] = from
  const [tx, tz] = to
  const stepX = () => {
    while (gx !== tx) {
      gx += Math.sign(tx - gx)
      path.push([gx, gz])
    }
  }
  const stepZ = () => {
    while (gz !== tz) {
      gz += Math.sign(tz - gz)
      path.push([gx, gz])
    }
  }
  if (preferX) {
    stepX()
    stepZ()
  } else {
    stepZ()
    stepX()
  }
  return path
}

const inRect = (x, z, r, pad = 0) =>
  r && x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad

/**
 * Spawnpunkt für einen Streifenwagen: Kreuzung im Abstand [min, max] vom Spieler, außerhalb des Bildes.
 * toward: bevorzugte Richtung (letzte bekannte Position). Rückgabe [gx, gz] oder null
 */
export function pickSpawnNode(px, pz, view, rng, { min = 120, max = 230, toward = null } = {}) {
  let best = null
  let bs = -Infinity
  for (let n = 0; n < 40; n++) {
    const gx = Math.floor(rng() * (NODES + 1))
    const gz = Math.floor(rng() * (NODES + 1))
    const x = gx * C
    const z = gz * C
    const d = Math.hypot(x - px, z - pz)
    if (d < min || d > max || inRect(x, z, view, 12)) continue
    const score =
      -Math.abs(d - (min + 30)) -
      (toward ? Math.hypot(x - toward.x, z - toward.z) * 0.3 : 0) +
      rng() * 10
    if (score > bs) {
      bs = score
      best = [gx, gz]
    }
  }
  return best
}

export function createForces({ rng }) {
  const units = []
  const cars = []
  let nextId = 1
  let dispatchT = 0
  let roadblockT = 12

  function spawnUnit(type, x, z, extra = {}) {
    const T = UNIT_TYPES[type]
    const u = {
      id: nextId++,
      type,
      faction: T.faction,
      x,
      z,
      yaw: 0,
      v: 0,
      hp: T.hp,
      armor: T.armor,
      mode: T.faction === 'police' ? 'chase' : 'guard',
      timer: 0,
      fireT: 0.6 + rng() * 0.8,
      losT: rng() * 0.25,
      los: false,
      dist: Infinity,
      side: rng() < 0.5 ? -1 : 1,
      stuck: 0,
      dodge: 0,
      home: { x, z },
      car: null,
      aggro: false,
      phase: rng() * 10,
      aim: false,
      ...extra,
    }
    units.push(u)
    return u
  }

  function spawnCar(gx, gz, extra = {}) {
    const car = {
      id: nextId++,
      x: gx * C,
      z: gz * C,
      yaw: 0,
      v: 0,
      mode: 'drive',
      path: [],
      crew: 2,
      crewType: 'police',
      units: [],
      siren: true,
      stuckT: 0,
      revT: 0,
      ref: { x: gx * C, z: gz * C },
      repathT: 0,
      roadblock: false,
      faction: 'police',
      hp: 220,
      model: null, // Darstellung: null = Streifenwagen, sonst { type, paint }
      keep: false, // nicht automatisch aufräumen (Missionsfahrzeug)
      unitExtra: null, // zusätzliche Werte für die aussteigende Besatzung
      ...extra,
    }
    cars.push(car)
    return car
  }

  /** Schaden an einer Einheit. Rückgabe: true, wenn sie dadurch ausgeschaltet wurde */
  function damageUnit(u, dmg) {
    if (u.mode === 'dead') return false
    const absorbed = Math.min(u.armor, dmg * 0.7)
    u.armor -= absorbed
    u.hp -= dmg - absorbed
    u.aggro = true
    if (u.faction === 'thug' && u.mode === 'guard') u.mode = 'fight'
    if (u.hp <= 0) {
      u.mode = 'dead'
      u.v = 0
      u.timer = 40
      u.aim = false
      return true
    }
    return false
  }

  /** Schaden an einem Fahrzeug (Schüsse). Rückgabe: true, wenn es dadurch liegen bleibt */
  function damageCar(c, dmg) {
    if (c.mode === 'parked' || c.hp <= 0) return false
    c.hp -= dmg
    if (c.hp > 0) return false
    c.v = 0
    c.siren = false
    deploy(c)
    return true
  }

  /** Kreis aus den Streifenwagen schieben (Spieler, Spielerauto) */
  function pushOut(x, z, r, out) {
    for (const c of cars) {
      const fx = Math.sin(c.yaw)
      const fz = Math.cos(c.yaw)
      const off = CAR.len / 2 - CAR.r
      for (const t of [off, 0, -off]) {
        const cx = c.x + fx * t
        const cz = c.z + fz * t
        const dx = x - cx
        const dz = z - cz
        const d = Math.hypot(dx, dz)
        if (d >= r + CAR.r || d < 1e-6) continue
        const depth = r + CAR.r - d
        x += (dx / d) * depth
        z += (dz / d) * depth
        out.hit = true
        if (depth > (out.depth ?? 0)) {
          out.depth = depth
          out.nx = dx / d
          out.nz = dz / d
          out.tag = 'police'
        }
      }
    }
    out.x = x
    out.z = z
    return out
  }

  // ---------- Bewegung zu Fuß ----------
  const scratch = {}
  function walk(u, tx, tz, speed, dt, world) {
    const dx = tx - u.x
    const dz = tz - u.z
    const d = Math.hypot(dx, dz)
    if (d < 0.05) {
      u.v = 0
      return d
    }
    let ux = dx / d
    let uz = dz / d
    // festgefahren: kurz seitlich ausweichen (um Ecken herum)
    if (u.dodge > 0) {
      u.dodge -= dt
      const sx = -uz * u.side
      const sz = ux * u.side
      ux = ux * 0.35 + sx
      uz = uz * 0.35 + sz
      const l = Math.hypot(ux, uz)
      ux /= l
      uz /= l
    }
    const st = Math.min(d, speed * dt)
    const res = world.collide(u.x + ux * st, u.z + uz * st, 0.3, scratch)
    const moved = Math.hypot(res.x - u.x, res.z - u.z)
    u.stuck = moved < st * 0.3 ? u.stuck + dt : 0
    if (u.stuck > 0.5) {
      u.stuck = 0
      u.dodge = 0.9
      u.side = -u.side
    }
    u.x = res.x
    u.z = res.z
    u.v = moved / dt
    u.phase += u.v * dt
    turnTo(u, Math.atan2(ux, uz), dt)
    return d
  }
  function turnTo(u, yaw, dt) {
    u.yaw += wrap(yaw - u.yaw) * Math.min(1, dt * 10)
  }

  // ---------- Fahren ----------
  function drive(c, tx, tz, maxV, dt, world, stopAt = 0) {
    const dx = tx - c.x
    const dz = tz - c.z
    const d = Math.hypot(dx, dz)
    if (c.revT > 0) {
      // zurücksetzen und dabei eindrehen
      c.revT -= dt
      c.v = Math.max(-6, c.v - CAR.brake * dt)
      c.yaw = wrap(c.yaw - Math.sign(wrap(Math.atan2(dx, dz) - c.yaw)) * 1.2 * dt)
    } else {
      const want = Math.atan2(dx, dz)
      const dyaw = wrap(want - c.yaw)
      const rate = 0.9 + 2.4 / (1 + Math.abs(c.v) * 0.09)
      c.yaw = wrap(c.yaw + Math.max(-rate * dt, Math.min(rate * dt, dyaw)))
      let target = maxV * Math.max(0.25, 1 - Math.abs(dyaw) / 1.6)
      if (stopAt > 0) target = Math.min(target, Math.max(0, (d - stopAt) * 1.1))
      c.v += Math.max(-CAR.brake * dt, Math.min(CAR.accel * dt, target - c.v))
    }
    const ox = c.x
    const oz = c.z
    c.x += Math.sin(c.yaw) * c.v * dt
    c.z += Math.cos(c.yaw) * c.v * dt
    // Stützkreise gegen Gebäude, Verkehr, Spielerauto
    const fx = Math.sin(c.yaw)
    const fz = Math.cos(c.yaw)
    const off = CAR.len / 2 - CAR.r
    let px = 0
    let pz = 0
    let hit = false
    for (const t of [off, 0, -off]) {
      const cx = c.x + fx * t
      const cz = c.z + fz * t
      const res = world.collideCar(cx, cz, CAR.r, scratch)
      if (!res.hit) continue
      hit = true
      if (Math.abs(res.x - cx) > Math.abs(px)) px = res.x - cx
      if (Math.abs(res.z - cz) > Math.abs(pz)) pz = res.z - cz
    }
    if (hit) {
      c.x += px
      c.z += pz
      c.v *= 0.82
    }
    const moved = Math.hypot(c.x - ox, c.z - oz)
    if (c.revT <= 0 && maxV > 2 && moved < 0.6 * dt && d > stopAt + 2) c.stuckT += dt
    else c.stuckT = Math.max(0, c.stuckT - dt)
    if (c.stuckT > 1.1) {
      c.stuckT = 0
      c.revT = 1
    }
    return d
  }

  /** Neuen Weg zum Ziel planen */
  function plan(c, tx, tz) {
    const from = nearestNode(c.x, c.z)
    const to = nearestNode(tx, tz)
    const alongX = Math.abs(Math.sin(c.yaw)) > Math.abs(Math.cos(c.yaw))
    c.path = roadPath(from, to, alongX)
    // Startknoten selbst anfahren, wenn wir nicht schon darauf stehen
    if (Math.hypot(from[0] * C - c.x, from[1] * C - c.z) > 10) c.path.unshift(from)
  }

  function deploy(c) {
    c.mode = 'parked'
    c.v = 0
    const lx = Math.cos(c.yaw)
    const lz = -Math.sin(c.yaw)
    for (let n = 0; n < c.crew; n++) {
      const side = n % 2 === 0 ? 1 : -1
      const back = Math.floor(n / 2) * 1.6
      const u = spawnUnit(
        c.crewType,
        c.x + lx * side * 1.5 - Math.sin(c.yaw) * back,
        c.z + lz * side * 1.5 - Math.cos(c.yaw) * back,
        { car: c.id, yaw: c.yaw, ...(c.unitExtra ?? {}) },
      )
      c.units.push(u.id)
    }
    c.crew = 0
  }

  /** Straßensperre vor dem Spieler (Fahrtrichtung): zwei Wagen quer, je ein Beamter */
  function roadblock(px, pz, heading, view) {
    const ax = Math.abs(Math.sin(heading)) > Math.abs(Math.cos(heading))
    const dir = ax ? [Math.sign(Math.sin(heading)), 0] : [0, Math.sign(Math.cos(heading))]
    const [gx, gz] = nearestNode(px, pz)
    for (let k = 2; k <= 3; k++) {
      const nx = gx + dir[0] * k
      const nz = gz + dir[1] * k
      if (!validNode(nx, nz)) return null
      // auf der Kante vor dem Knoten, aus Sicht des Spielers
      const x = nx * C - dir[0] * 14
      const z = nz * C - dir[1] * 14
      const d = Math.hypot(x - px, z - pz)
      if (d < 85 || d > 200 || inRect(x, z, view, 6)) continue
      const yaw = ax ? 0 : Math.PI / 2 // quer zur Straße
      const out = []
      for (const s of [-2.6, 2.6]) {
        const c = spawnCar(0, 0, {
          x: x + (ax ? 0 : s),
          z: z + (ax ? s : 0),
          yaw: yaw + (s > 0 ? 0.25 : -0.25),
          mode: 'parked',
          roadblock: true,
          crew: 1,
        })
        deploy(c)
        for (const id of c.units) {
          const u = units.find((q) => q.id === id)
          u.x -= dir[0] * 2.5
          u.z -= dir[1] * 2.5
          u.mode = 'shoot'
          u.post = true // bleibt an der Sperre
        }
        out.push(c)
      }
      return out
    }
    return null
  }

  /**
   * Ein Schritt. ctx: {
   *   player: { x, z, vx, vz, speed, onFoot, driving, armed, down, hidden (drinnen) },
   *   wanted (shared/wanted.js), world: { collide, collideCar, raycast, sight? }, view (sichtbarer Bodenbereich),
   *   focus, hostileToPolice (Spieler hat auf Polizei geschossen)
   * }
   * Rückgabe: { events: [...], seen: bool, arrest: bool }
   */
  function step(dt, ctx) {
    const events = []
    stepDt = dt
    stepCtx = ctx
    stepEvents = events
    const P = ctx.player
    const w = ctx.wanted
    const level = w.level
    let seen = false
    let arrest = false

    // ---------- Disposition (1 Hz) ----------
    dispatchT -= dt
    if (dispatchT <= 0) {
      dispatchT = 1
      const budget = policeBudget(level)
      const active = cars.filter(
        (c) => c.faction === 'police' && !c.roadblock && c.mode !== 'leave',
      ).length
      if (level > 0 && active < budget.cars && !P.hidden) {
        const node = pickSpawnNode(P.x, P.z, ctx.view, rng, { toward: w.lastSeen })
        if (node) {
          const swat = budget.swat > 0 && active % 2 === 1
          const c = spawnCar(node[0], node[1], {
            crew: swat ? 3 : 2,
            crewType: swat ? 'swat' : 'police',
            swat,
          })
          const tgt = w.lastSeen ?? { x: P.x, z: P.z }
          c.yaw = Math.atan2(tgt.x - c.x, tgt.z - c.z)
          plan(c, tgt.x, tgt.z)
          events.push({ type: 'dispatch', car: c })
        }
      }
      if (budget.roadblock && P.driving && P.speed > 8) {
        roadblockT -= 1
        if (roadblockT <= 0 && !cars.some((c) => c.roadblock)) {
          if (roadblock(P.x, P.z, Math.atan2(P.vx, P.vz), ctx.view)) {
            roadblockT = 30
            events.push({ type: 'roadblock' })
          } else roadblockT = 3
        }
      }
      // aufräumen: weit weg und außer Sicht
      for (let n = cars.length - 1; n >= 0; n--) {
        const c = cars[n]
        if (c.keep) continue
        const d = Math.hypot(c.x - ctx.focus.x, c.z - ctx.focus.z)
        const gone = c.mode === 'leave' ? d > 140 : d > 260
        if (
          gone &&
          !inRect(c.x, c.z, ctx.view, 4) &&
          (c.mode === 'leave' || c.roadblock || level === 0 || d > 320)
        )
          removeCar(c)
      }
      for (let n = units.length - 1; n >= 0; n--) {
        const u = units[n]
        if (u.x < -1000 && u.mode !== 'dead') continue // in einem Innenraum (Bühne abseits der Stadt)
        const d = Math.hypot(u.x - ctx.focus.x, u.z - ctx.focus.z)
        if ((d > 200 || (u.mode === 'dead' && u.timer <= 0)) && !inRect(u.x, u.z, ctx.view, 4))
          units.splice(n, 1)
      }
    }

    // ---------- Fahrzeuge ----------
    for (const c of cars) {
      if (c.faction !== 'police') {
        // Gang-Fahrzeug: Route abfahren (hin und zurück), angehalten = stehen bleiben
        if (c.mode === 'parked') {
          c.v = 0
          continue
        }
        if (!c.path.length) c.path = (c.back = !c.back) ? [...c.route] : [...c.route].reverse()
        const [gx, gz] = c.path[0]
        if (drive(c, gx * C, gz * C, CAR.cruise * 0.7, dt, ctx.world) < 7) c.path.shift()
        continue
      }
      if (c.mode === 'parked') {
        c.v = 0
        // Fahndung vorbei, Besatzung zurück (oder ausgeschaltet) → wegfahren
        if (level === 0 && !c.roadblock) {
          const crew = units.filter((u) => u.car === c.id && u.mode !== 'dead')
          if (!crew.length) {
            c.mode = 'leave'
            c.siren = false
            const node = pickSpawnNode(c.x, c.z, null, rng, { min: 180, max: 400 })
            if (node) plan(c, node[0] * C, node[1] * C)
          }
        }
        continue
      }
      const d = Math.hypot(P.x - c.x, P.z - c.z)
      if (c.mode !== 'leave' && level === 0) {
        c.mode = 'leave'
        c.siren = false
        const node = pickSpawnNode(c.x, c.z, null, rng, { min: 180, max: 400 })
        if (node) plan(c, node[0] * C, node[1] * C)
      }
      if (c.mode === 'leave') {
        if (c.path.length) {
          const [gx, gz] = c.path[0]
          if (drive(c, gx * C, gz * C, CAR.cruise * 0.7, dt, ctx.world) < 7) c.path.shift()
        } else drive(c, c.x + Math.sin(c.yaw) * 20, c.z + Math.cos(c.yaw) * 20, 12, dt, ctx.world)
        continue
      }
      // Sichtkontakt (gedrosselt)
      c.losT = (c.losT ?? 0) - dt
      if (c.losT <= 0) {
        c.losT = 0.3
        c.los = !P.hidden && d < 48 && sight(ctx.world, c.x, c.z, P.x, P.z) >= d - 1.5
      }
      if (c.los) seen = true
      if (c.los && d < 60) {
        c.mode = 'pursue'
        // Stopp und Aussteigen: Spieler zu Fuß in der Nähe oder sein Auto steht
        const stop = P.onFoot ? 9 : 7
        if (d < stop + 3 && (P.onFoot || P.speed < 2)) {
          drive(c, P.x, P.z, CAR.max, dt, ctx.world, stop)
          if (Math.abs(c.v) < 0.8) deploy(c)
        } else {
          const lead = Math.min(1.2, d / 30)
          drive(c, P.x + P.vx * lead, P.z + P.vz * lead, CAR.max, dt, ctx.world)
        }
        c.ref = { x: P.x, z: P.z }
        continue
      }
      // über das Straßenraster zur letzten bekannten Position
      c.mode = 'drive'
      const tgt = w.lastSeen ?? c.ref
      c.repathT -= dt
      if (c.repathT <= 0 || !c.path.length) {
        c.repathT = 4
        plan(c, tgt.x, tgt.z)
      }
      if (c.path.length) {
        const [gx, gz] = c.path[0]
        const turn =
          c.path.length > 1 &&
          (c.path[1][0] - gx) * Math.sin(c.yaw) + (c.path[1][1] - gz) * Math.cos(c.yaw) < 0.5
        const dn = drive(c, gx * C, gz * C, turn ? 16 : CAR.cruise, dt, ctx.world)
        if (dn < 7) c.path.shift()
      } else if (Math.hypot(tgt.x - c.x, tgt.z - c.z) < 14) {
        // angekommen, kein Spieler zu sehen: aussteigen und suchen
        drive(c, tgt.x, tgt.z, 6, dt, ctx.world, 4)
        if (Math.abs(c.v) < 0.8) deploy(c)
      } else drive(c, tgt.x, tgt.z, 14, dt, ctx.world, 4)
    }

    // ---------- Einheiten zu Fuß ----------
    for (const u of units) {
      if (u.mode === 'dead') {
        u.timer -= dt
        u.v = 0
        continue
      }
      const T = UNIT_TYPES[u.type]
      const dx = P.x - u.x
      const dz = P.z - u.z
      const d = Math.hypot(dx, dz)
      u.dist = d
      u.losT -= dt
      if (u.losT <= 0) {
        u.losT = 0.25
        u.los = !P.hidden && d < T.sight && sight(ctx.world, u.x, u.z, P.x, P.z) >= d - 0.6
      }
      u.aim = false
      if (u.faction === 'police') {
        if (u.los && level > 0) seen = true
        if (level === 0) {
          u.mode = 'return'
          const car = cars.find((c) => c.id === u.car)
          if (!car || walk(u, car.x, car.z, T.speed * 0.5, dt, ctx.world) < 2.4) u.gone = true
          continue
        }
        const hostile = level >= 3 || (level >= 2 && P.armed) || ctx.hostileToPolice
        // ab drei Sternen: bewaffnete Leute des Spielers, die mitkämpfen, sind ebenfalls Ziel (näher = zuerst)
        if (level >= 3) {
          u.crewT = (u.crewT ?? 0) - dt
          if (u.crewT <= 0) {
            u.crewT = 0.5
            u.crewTarget = null
            let best = 25
            for (const o of units) {
              if (o.faction !== 'crew' || o.mode !== 'fight') continue
              const dc = Math.hypot(o.x - u.x, o.z - u.z)
              if (dc < best && sight(ctx.world, u.x, u.z, o.x, o.z) >= dc - 0.6) {
                best = dc
                u.crewTarget = o
              }
            }
          }
          const c = u.crewTarget
          if (c && c.mode !== 'dead' && (!u.los || Math.hypot(c.x - u.x, c.z - u.z) < d)) {
            u.mode = 'shoot'
            u.v = 0
            turnTo(u, Math.atan2(c.x - u.x, c.z - u.z), dt)
            u.aim = true
            fireAt(u, T, c, Math.hypot(c.x - u.x, c.z - u.z))
            continue
          }
        }
        if (u.los) {
          if (hostile && !(P.down && d < 3)) {
            u.mode = 'shoot'
            const range = WEAPONS[T.weapon].range * 0.8
            if (d > range && !u.post) walk(u, P.x, P.z, T.speed, dt, ctx.world)
            else {
              u.v = 0
              // Abstand halten, zur Seite treten
              if (d < 5 && !u.post) walk(u, u.x - dx / d, u.z - dz / d, 2, dt, ctx.world)
            }
            turnTo(u, Math.atan2(dx, dz), dt)
            u.aim = true
            fireAt(u, T, 'player', d)
          } else if (d > 1.25) {
            u.mode = 'chase'
            walk(u, P.x, P.z, T.speed * (d > 6 ? 1.15 : 0.8), dt, ctx.world)
          } else {
            u.mode = 'arrest'
            u.v = 0
            turnTo(u, Math.atan2(dx, dz), dt)
          }
          if (u.mode === 'arrest' || (d < 2.6 && P.driving && P.speed < 1)) arrest = true
        } else {
          u.mode = 'search'
          const tgt = w.lastSeen ?? u.home
          if (u.post) {
            u.v = 0
            continue
          }
          if (
            walk(
              u,
              tgt.x + u.side * 4,
              tgt.z + Math.sin(u.phase * 0.1) * 4,
              T.speed * 0.8,
              dt,
              ctx.world,
            ) < 1.5
          )
            u.side = -u.side
        }
      } else stepGangUnit(u, unitType(u), dt, ctx, gangApi)
    }
    // Abstand untereinander und zum Spieler
    for (let a = 0; a < units.length; a++) {
      const u = units[a]
      if (u.mode === 'dead') continue
      for (let b = a + 1; b < units.length; b++) {
        const o = units[b]
        if (o.mode === 'dead') continue
        const dx = o.x - u.x
        const dz = o.z - u.z
        const d = Math.hypot(dx, dz)
        if (d < 0.65 && d > 1e-4) {
          const k = (0.65 - d) / 2 / d
          u.x -= dx * k
          u.z -= dz * k
          o.x += dx * k
          o.z += dz * k
        }
      }
      if (P.onFoot) {
        const dx = u.x - P.x
        const dz = u.z - P.z
        const d = Math.hypot(dx, dz)
        if (d < 0.7 && d > 1e-4) {
          u.x += (dx / d) * (0.7 - d)
          u.z += (dz / d) * (0.7 - d)
        }
      }
    }
    for (let n = units.length - 1; n >= 0; n--) if (units[n].gone) units.splice(n, 1)
    return { events, seen, arrest }
  }

  /**
   * Schuss einer Einheit auf ein Ziel ('player' oder Einheit) – Trefferwahrscheinlichkeit statt Ballistik.
   * Einzelwerte der Einheit (u.accuracy, u.damage) gehen den Typwerten vor (eigene Leute: aus ihrer Kampfkraft).
   */
  function fireAt(u, T, target, d) {
    u.fireT -= stepDt
    if (u.fireT > 0) return
    u.fireT = (1 / T.rate) * (0.75 + rng() * 0.5)
    const W = WEAPONS[T.weapon]
    const P = stepCtx.player
    let chance = (u.accuracy ?? T.accuracy) * Math.max(0.15, 1 - d / W.range)
    let tx = P.x
    let tz = P.z
    let damage = u.damage ?? T.damage
    if (target === 'player') {
      if (P.speed > 5) chance *= 0.55
      if (P.driving) chance *= 0.6
      if (P.down) chance *= 0.3
      if (P.driving) damage *= 0.5
    } else {
      tx = target.x
      tz = target.z
      if (target.v > 3) chance *= 0.7
    }
    const hit = rng() < chance
    const miss = hit ? 0 : 1 + rng() * 2
    const a = Math.atan2(tx - u.x, tz - u.z) + (rng() - 0.5) * 0.2 * miss
    const reach = hit ? d : d + 4
    stepEvents.push({
      type: 'shot',
      unit: u,
      target: target === 'player' ? null : target,
      weapon: T.weapon,
      x: u.x,
      z: u.z,
      tx: u.x + Math.sin(a) * reach,
      tz: u.z + Math.cos(a) * reach,
      hit,
      damage: hit ? damage : 0,
    })
  }
  const unitType = (u) => UNIT_TYPES[u.type]
  let stepDt = 0
  let stepCtx = null
  let stepEvents = []
  const gangApi = {
    walk: (u, x, z, speed) => walk(u, x, z, speed, stepDt, stepCtx.world),
    turnTo: (u, yaw, dt) => turnTo(u, yaw, dt),
    fireAt,
    units,
    sight: (x0, z0, x1, z1) => sight(stepCtx.world, x0, z0, x1, z1),
    rng,
  }

  function removeCar(c) {
    cars.splice(cars.indexOf(c), 1)
    for (const u of units) if (u.car === c.id) u.car = null
  }

  function clear() {
    units.length = 0
    cars.length = 0
    roadblockT = 12
  }

  /** Fahndung vorbei: Straßensperren auflösen */
  function standDown() {
    for (const c of [...cars]) if (c.roadblock) c.roadblock = false
    for (const u of units) u.post = false
  }

  return {
    units,
    cars,
    step,
    spawnUnit,
    spawnCar,
    damageUnit,
    damageCar,
    pushOut,
    clear,
    standDown,
    roadblock,
    removeCar,
  }
}
