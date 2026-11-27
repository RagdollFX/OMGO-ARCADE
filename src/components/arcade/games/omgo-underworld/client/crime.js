// Unterwelt-Schicht (Milestone 3): verbindet Kampf, Polizei/Fahndung, Aufträge, Handel und Produktion mit der Welt.
//
//   Zeugen     Straftaten zählen nur, wenn sie jemand bemerkt: Polizisten in Sichtweite sofort, Passanten melden
//              mit Verzögerung (sie fliehen und rufen an – wer vorher ausgeschaltet ist, meldet nichts)
//   Polizei    shared/police.js (KI) + client/forcesView.js (Darstellung); Schüsse der Polizei treffen den Spieler
//              über eine Trefferchance, Festnahme über Nähe und Zeit
//   Handel     Straßenverkauf an Passanten (Nachfrage je Bezirk), Großhändler am Pier 8, Pfandhaus, Garage
//   Überfall   im Laden mit gezogener Waffe auf den Verkäufer zielen → Kasse; stiller Alarm (2 Sterne)
//   Gang       Imperium (Milestone 4): Hintergrund-Simulation jede Sekunde (shared/empire.js), Mitarbeiter und
//              KI-Gangs als NPCs in der Welt (client/gangWorld.js), Gang-Menü (client/gangApi.js)
// Öffentliche Aktionen für die Oberfläche (Handel, Produktion, Aufträge) liegen am Ende (api), die der Gang in gang.
import { createForces } from '../shared/police.js'
import {
  createWanted,
  commitCrime,
  queueReport,
  tickWanted,
  clearWanted,
  applyBusted,
  CRIMES,
  searchRadius,
} from '../shared/wanted.js'
import { ITEMS } from '../shared/items.js'
import { countOf, removeItem, weightOf, bestProduct } from '../shared/inventory.js'
import { CARRY } from '../shared/items.js'
import {
  sellToCustomer,
  buyFromVendor,
  carSellPrice,
  repairPrice,
  breakInTime,
  arsenalOf,
  VENDORS,
  REP_NEEDED,
  streetPrice,
} from '../shared/economy.js'
import {
  RECIPES,
  canMix,
  startMix,
  collect,
  packAll,
  jobProgress,
  productionOf,
  absMinute,
} from '../shared/production.js'
import { garagePoint, canRob, robberyLoot, markRobbed } from '../shared/missions.js'
import { VEHICLE_TYPES, TYPE_PAINTS } from '../shared/vehicles.js'
import { districtAt, LANDMARK_BY_ID } from '../shared/districts.js'
import { createForcesView } from './forcesView.js'
import { createCombat } from './combat.js'
import { createMissionRuntime } from './missions.js'
import { createFx } from '../render/fx.js'
import { createGangWorld } from './gangWorld.js'
import { createHeistRuntime } from './heist.js'
import { planHeist, canPlan, heistOf } from '../shared/heists.js'
import { createGangApi } from './gangApi.js'
import { createPropertyApi } from './propertyApi.js'
import { hqDoor } from '../shared/hq.js'
import { KINDS } from '../shared/properties.js'
import { tickEmpire } from '../shared/empire.js'
import { territoryAt, terrState } from '../shared/territories.js'
import { RIVAL_BY_ID } from '../shared/gangs.js'
import { createMarkers } from '../render/markers.js'
import { createHqBanner } from '../render/hqBanner.js'

const ARREST_TIME = 1.8
const ROB_TIME = 4.5

/** Eingang einer Landmarke (vor der Tür) */
function landmarkDoor(city, id, out = 2.2) {
  const lm = LANDMARK_BY_ID[id]
  const b = city.get(lm.cell[0], lm.cell[1]).buildings.find((x) => x.landmark === id)
  const d = b.door
  return { x: d.x + d.nx * out, z: d.z + d.nz * out, yaw: Math.atan2(d.nx, d.nz), building: b }
}

export function createCrime({
  scene,
  library,
  materials,
  store,
  city,
  collision,
  life,
  interiors,
  audio,
  onEvent,
  getActors,
  getView,
}) {
  const st = () => store.state
  const rng = Math.random
  const forces = createForces({ rng })
  const forcesView = createForcesView({ scene, library, materials })
  const fx = createFx(scene)
  const markers = createMarkers(scene)
  const banner = createHqBanner(scene)
  const wanted = createWanted()
  const places = {
    wholesale: landmarkDoor(city, 'docks'),
    garage: garagePoint(city),
    pawn: landmarkDoor(city, 'pawn'),
    police: landmarkDoor(city, 'police', 2.6),
  }
  // Schüsse: Autos und Masten sind Deckung. Sicht: man sieht über Autos (1,5 m) und an dünnen Masten vorbei.
  const raycast = (x0, z0, x1, z1) => collision.raycast(x0, z0, x1, z1)
  const thin = (c) => c.r && c.r < 0.35
  const sight = (x0, z0, x1, z1) => collision.raycast(x0, z0, x1, z1, 1.6, thin)
  let hostileT = 0 // Spieler hat auf Polizei geschossen
  let arrestT = 0
  let resisted = false
  let deal = null
  let rob = null
  let progress = null
  let lastLevel = 0

  // Welt für die KI: statische Hindernisse, Verkehr und (für Streifenwagen) das Spielerauto
  const aiWorld = {
    collide: (x, z, r, out) => collision.resolveCircle(x, z, r, out),
    collideCar(x, z, r, out) {
      const res = collision.resolveCircle(x, z, r, out)
      life.pushOut(res.x, res.z, r, res)
      const car = getActors().driving
      if (car) {
        const T = VEHICLE_TYPES[car.v.type]
        const fx0 = Math.sin(car.v.k.yaw)
        const fz0 = Math.cos(car.v.k.yaw)
        const cr = T.wid / 2
        const off = T.len / 2 - cr
        for (const t of [off, 0, -off]) {
          const cx = car.v.k.x + fx0 * t
          const cz = car.v.k.z + fz0 * t
          const dx = res.x - cx
          const dz = res.z - cz
          const d = Math.hypot(dx, dz)
          if (d < r + cr && d > 1e-4) {
            res.x += (dx / d) * (r + cr - d)
            res.z += (dz / d) * (r + cr - d)
            res.hit = true
          }
        }
      }
      return res
    },
    raycast,
    sight,
  }

  // ---------- Zeugen ----------
  /** Sieht ein Polizist (oder Streifenwagen) den Ort? */
  function policeSees(x, z, range = 40) {
    for (const u of forces.units) {
      if (u.faction !== 'police' || u.mode === 'dead') continue
      const d = Math.hypot(u.x - x, u.z - z)
      if (d < range && sight(u.x, u.z, x, z) >= d - 0.6) return true
    }
    for (const c of forces.cars) {
      const d = Math.hypot(c.x - x, c.z - z)
      if (d < range * 0.8 && sight(c.x, c.z, x, z) >= d - 1.5) return true
    }
    return false
  }

  /**
   * Tat an Ort (x, z): Polizei in Sicht → sofort; sonst bis zu max Passanten im Umkreis (mit Sichtlinie)
   * melden mit Verzögerung. o: { radius, chance, max, victim (meldet ebenfalls, falls er überlebt) }
   */
  function witness(kind, x, z, o = {}) {
    if (policeSees(x, z)) {
      if (commitCrime(wanted, kind, x, z)) announce(kind)
      return
    }
    const radius = o.radius ?? 25
    const cands = []
    for (const p of life.crowd.peds) {
      if (p.mode === 'dead' || p.mode === 'down') continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > radius) continue
      if (p !== o.victim && sight(p.x, p.z, x, z) < d - 0.5) continue
      cands.push([d, p])
    }
    cands.sort((a, b) => a[0] - b[0])
    for (const [, p] of cands.slice(0, o.max ?? 2)) {
      if (rng() > (o.chance ?? 1)) continue
      queueReport(wanted, kind, x, z, 2.5 + rng() * 3, p)
      if (p.mode !== 'clerk') {
        p.mode = 'flee'
        p.threat = { x, z }
        p.timer = 6
      }
    }
  }
  const alive = (p) => p.mode !== 'dead' && life.crowd.peds.includes(p)

  function announce(kind) {
    onEvent('crime', { name: CRIMES[kind].name, level: wanted.level })
  }

  // ---------- Kampf ----------
  function onHit(t, dmg, ux, uz, melee) {
    const s = st()
    if (t.kind === 'ped') {
      const p = t.ref
      const res = life.crowd.hurt(p, dmg, ux, uz, melee)
      if (rob && p === rob.clerk) rob.clerkHit = true
      if (res === 'dead') {
        s.stats.takedowns = (s.stats.takedowns ?? 0) + 1
        witness('homicide', p.x, p.z, { radius: 30 })
      } else witness('assault', p.x, p.z, { radius: 22, victim: p })
      return
    }
    if (t.kind === 'car') {
      if (forces.damageCar(t.ref, dmg)) missions.convoyStopped(t.ref)
      fx.puff(t.ref.x, 1.2, t.ref.z, [1, 0.7, 0.3])
      return
    }
    const u = t.ref
    if (u.faction === 'rival') gangWorld.rivalAttacked(u)
    const killed = forces.damageUnit(u, dmg)
    if (killed) s.stats.takedowns = (s.stats.takedowns ?? 0) + 1
    if (u.faction === 'police') {
      hostileT = 45
      const was = wanted.level
      commitCrime(wanted, killed ? 'copDown' : 'copAssault', u.x, u.z)
      if (wanted.level > was) announce(killed ? 'copDown' : 'copAssault')
    } else if (u.group) missions.alarm.add(u.group)
  }

  function onShot(x, z) {
    life.crowd.scare(x, z, 30)
    // Gangster in Hörweite werden aufmerksam
    for (const u of forces.units)
      if (u.faction === 'thug' && u.mode === 'guard' && Math.hypot(u.x - x, u.z - z) < 40)
        u.mode = 'fight'
    if (!interiors.current) witness('shots', x, z, { radius: 35, max: 1 })
  }

  const combat = createCombat({
    store,
    library,
    life,
    forces,
    fx,
    audio,
    raycast,
    onHit,
    onShot,
    onEvent,
  })

  const gangWorld = createGangWorld({
    store,
    city,
    forces,
    interiors,
    audio,
    getActors,
    onEvent: (type, d) => (type === 'gangResult' ? gangResult(d) : onEvent(type, d)),
  })
  const property = createPropertyApi({ store, city, library, getActors, audio, onEvent })
  const nearHq = () => {
    const d = hqDoor(st(), city)
    const sim = getActors().player.sim
    return !!d && !interiors.current && Math.hypot(d.x - sim.x, d.z - sim.z) < 5
  }
  const gangApi = createGangApi({ store, interiors, audio, city, nearHq })
  let smokeT = 0
  let empireT = 0

  const heist = createHeistRuntime({
    store,
    city,
    interiors,
    life,
    audio,
    getActors,
    wanted,
    combat,
    onEvent: (type, d) => {
      if (type === 'heistDone') {
        onEvent('toast', {
          text: `Banküberfall geglückt! Beute $${d.total.toLocaleString('de-DE')} · Crew $${d.paid.toLocaleString('de-DE')} · dein Anteil $${d.mine.toLocaleString('de-DE')}`,
          kind: 'success',
        })
        onEvent('saveNow')
      } else onEvent(type, d)
    },
  })

  const missions = createMissionRuntime({
    store,
    city,
    forces,
    audio,
    onEvent,
    consumeVehicle: () => getActors().consumeDriven(),
  })

  // ---------- Spieler trifft es ----------
  function damagePlayer(dmg) {
    const p = st().player
    const a = getActors()
    if (a.player.sim.downT > 0 && dmg < 50) dmg *= 0.5
    const soak = Math.min(p.armor, dmg)
    p.armor -= soak
    p.health = Math.max(0, p.health - (dmg - soak))
    audio.play('hurt')
    onEvent('damage', { amount: dmg })
    if (p.health <= 0) onEvent('ko')
  }

  // ---------- Ereignisse aus der Welt ----------
  /** Geparktes Auto aufgebrochen: Alarm je nach Wert, Zeugen */
  function theft(type, x, z) {
    const s = st()
    s.stats.carsStolen = (s.stats.carsStolen ?? 0) + 1
    const alarm = rng() < Math.min(0.8, VEHICLE_TYPES[type].value / 50000 + 0.08)
    if (alarm) {
      audio.play('alarm')
      life.crowd.scare(x, z, 12)
      witness('carTheft', x, z, { radius: 32, max: 2 })
      onEvent('toast', { text: 'Die Alarmanlage geht los!', kind: 'warn' })
    } else witness('carTheft', x, z, { radius: 9, max: 1, chance: 0.45 })
  }
  /** Verkehrsauto gekapert: der Fahrer ist Zeuge */
  function hijack(driver, x, z) {
    if (policeSees(x, z)) {
      if (commitCrime(wanted, 'hijack', x, z)) announce('hijack')
    } else if (driver) queueReport(wanted, 'hijack', x, z, 4 + rng() * 2, driver)
    witness('hijack', x, z, { radius: 14, max: 1, chance: 0.5 })
  }
  /** Passant angefahren */
  function pedHit(e) {
    const p = e.ped
    if (!p) return
    if (p.mode === 'dead') {
      st().stats.takedowns = (st().stats.takedowns ?? 0) + 1
      witness('homicide', p.x, p.z, { radius: 30 })
    } else witness('hitAndRun', p.x, p.z, { radius: 25, victim: p })
  }

  // ---------- Interaktion ----------
  function nearPed(x, z) {
    let best = null
    let bd = 1.9
    for (const p of life.crowd.peds) {
      if (!['walk', 'idle', 'wait', 'return'].includes(p.mode)) continue
      if (p.asked && performance.now() - p.asked < 60000) continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  /** Hinweis + Aktion. phase 'pre' (vor Türen/Autos) oder 'post' (danach, vor dem Kapern) */
  function serviceAt(phase, maxD = Infinity) {
    const a = getActors()
    const sim = a.player.sim
    if (interiors.current) return null
    if (phase === 'pre') {
      const car = a.driving
      if (car) {
        const g = places.garage
        if (Math.hypot(car.v.k.x - g.x, car.v.k.z - g.z) < 9 && Math.abs(car.v.k.v) < 3)
          return {
            text: 'Rusty’s Garage (Verkaufen, Reparieren, Tuning, Lack)',
            run: () => openModal('garage'),
          }
        const pt = property.parkTarget()
        if (pt)
          return {
            text: `Einparken · ${pt.p.name} (${pt.slot.used}/${pt.slot.slots})`,
            run: () => {
              const r = property.parkIn()
              onEvent('toast', {
                text: r.ok ? `Eingeparkt: ${r.name}` : r.error,
                kind: r.ok ? 'success' : 'warn',
              })
            },
          }
        return null
      }
      if (a.player.mode !== 'foot') return null
      const w = places.wholesale
      if (Math.hypot(sim.x - w.x, sim.z - w.z) < 2.6)
        return { text: 'Pier 8 Großhandel', run: () => openModal('wholesale') }
      // Immobilien: eigene (verwalten, Garage, Lager) oder zu verkaufen/vermieten
      const p = property.at(sim.x, sim.z, 1.9)
      if (p) {
        const own = property.view(p.id)
        return {
          text: own.owned
            ? `${own.isHq ? 'Hauptquartier' : 'Deine Immobilie'} · ${KINDS[p.kind].name}`
            : `Zu verkaufen · ${KINDS[p.kind].name} · $${p.price.toLocaleString('de-DE')}`,
          run: () => openModal('property', { id: p.id }),
        }
      }
      return null
    }
    if (a.player.mode === 'foot') {
      const m = gangWorld.memberAt(sim.x, sim.z)
      if (m)
        return {
          text: `Ansprechen · ${m.name}`,
          run: () => onEvent('toast', { text: gangWorld.describe(m), kind: 'info' }),
        }
    }
    if (a.player.mode !== 'foot' || deal || !bestProduct(st().inventory)) return null
    const p = nearPed(sim.x, sim.z)
    if (!p || Math.hypot(p.x - sim.x, p.z - sim.z) > maxD) return null
    const s = bestProduct(st().inventory)
    const price = streetPrice(st(), districtAt(sim.x, sim.z), s.id, s.q ?? 0.5)
    return { text: `Ware anbieten · ${ITEMS[s.id].name} (~$${price})`, run: () => startDeal(p) }
  }
  const hook = {
    interact(phase, maxD) {
      const s = serviceAt(phase, maxD)
      if (!s) return false
      s.run()
      return true
    },
    hint(phase, maxD) {
      const s = serviceAt(phase, maxD)
      return s ? { key: 'E', text: s.text } : null
    },
  }

  function openModal(kind, extra = {}) {
    audio.play('ui')
    onEvent('modal', { kind, ...extra })
  }

  function startDeal(p) {
    const sim = getActors().player.sim
    p.mode = 'deal'
    p.timer = 2
    p.v = 0
    p.yaw = Math.atan2(sim.x - p.x, sim.z - p.z)
    p.asked = performance.now()
    deal = { ped: p, t: 0 }
  }

  function updateDeal(dt) {
    if (!deal) return
    deal.t += dt
    const p = deal.ped
    const sim = getActors().player.sim
    if (p.mode !== 'deal' || Math.hypot(p.x - sim.x, p.z - sim.z) > 3) {
      deal = null
      return
    }
    if (deal.t < 1) return
    deal = null
    const s = st()
    const district = districtAt(sim.x, sim.z)
    const res = sellToCustomer(s, district, s.clock.minute / 60, rng())
    p.timer = 0.6
    if (res.ok) {
      audio.play('cash')
      onEvent('toast', {
        text: `Verkauft: ${ITEMS[res.item].name} für $${res.price}`,
        kind: 'success',
      })
      missions.sale(district)
      if (policeSees(sim.x, sim.z, 30)) {
        if (commitCrime(wanted, 'dealing', sim.x, sim.z)) announce('dealing')
      } else witness('dealing', sim.x, sim.z, { radius: 8, max: 1, chance: 0.15 })
    } else {
      onEvent('toast', { text: 'Kein Interesse.', kind: 'info' })
      if (rng() < 0.08) queueReport(wanted, 'dealing', sim.x, sim.z, 3 + rng() * 3, p)
    }
  }

  // ---------- Ladenüberfall ----------
  function updateRobbery(dt) {
    const cur = interiors.current
    const a = getActors()
    if (!cur || cur.kind !== 'food' || !combat.pose.aim) {
      // Waffe runter mitten im Überfall: der Verkäufer wird mutig (Eskalation bis zum Alarm)
      if (rob && rob.t > 0 && !rob.done) {
        rob.t = Math.max(0, rob.t - dt * 2)
        rob.threat = Math.min(1, (rob.threat ?? 0) + dt * 0.35)
        if (rob.threat >= 1) {
          rob.done = true
          rob.clerk.hands = false
          const door = cur.building.door
          if (commitCrime(wanted, 'robbery', door.x, door.z)) announce('robbery')
          onEvent('toast', {
            text: 'Der Verkäufer hat den Alarmknopf gedrückt – ohne Beute!',
            kind: 'warn',
          })
        }
      }
      if (!cur) rob = null
      return
    }
    const clerk = life.crowd.peds.find((p) => p.mode === 'clerk')
    if (!clerk) return
    const sim = a.player.sim
    const dx = clerk.x - sim.x
    const dz = clerk.z - sim.z
    const d = Math.hypot(dx, dz)
    const off = Math.abs(
      Math.atan2(
        Math.sin(Math.atan2(dx, dz) - combat.pose.aimYaw),
        Math.cos(Math.atan2(dx, dz) - combat.pose.aimYaw),
      ),
    )
    if (d > 8 || off > 0.45) return
    const id = cur.building.id
    if (!rob || rob.id !== id) rob = { id, t: 0, clerk, done: false, warned: false }
    if (rob.done) return
    if (!canRob(st(), id)) {
      if (!rob.warned)
        onEvent('toast', {
          text: 'Die Kasse ist leer – hier wurde vor Kurzem schon kassiert.',
          kind: 'warn',
        })
      rob.warned = true
      return
    }
    clerk.hands = true
    rob.t += dt
    rob.threat = Math.max(0, (rob.threat ?? 0) - dt * 0.5)
    if (rob.t >= ROB_TIME) {
      rob.done = true
      const s = st()
      const loot = robberyLoot(districtAt(cur.building.door.x, cur.building.door.z), rng)
      s.player.cash += loot
      s.stats.cashEarned = (s.stats.cashEarned ?? 0) + loot
      s.stats.robberies = (s.stats.robberies ?? 0) + 1
      s.player.rep = (s.player.rep ?? 0) + 1
      markRobbed(s, id)
      audio.play('cash')
      onEvent('toast', {
        text: `Kasse ausgeräumt: $${loot}. Der stille Alarm läuft!`,
        kind: 'success',
      })
      // stiller Alarm: die Polizei kennt den Laden sofort
      const door = cur.building.door
      if (commitCrime(wanted, 'robbery', door.x, door.z)) announce('robbery')
    }
  }

  // ---------- Pro Bild ----------
  /**
   * ctl: Kampf-Eingaben (client/combat.js). Rückgabe: Haltung für die Figur (Zielen, Schlag)
   */
  function update(dt, ctl) {
    const a = getActors()
    const s = st()
    const sim = a.player.sim
    const car = a.driving
    const onFoot = a.player.mode === 'foot'
    const inside = !!interiors.current
    const pose = combat.update(dt, ctl, {
      x: sim.x,
      y: sim.y,
      z: sim.z,
      yaw: sim.yaw,
      speed: sim.speed,
      crouch: sim.crouch,
      onFoot: onFoot && sim.downT <= 0 && sim.dodgeT <= 0,
      view: a.player.view,
      seated: a.player.mode !== 'foot',
    })
    hostileT = Math.max(0, hostileT - dt)
    updateDeal(dt)
    updateRobbery(dt)

    // KI in kleinen Schritten
    const speed = car ? Math.abs(car.v.k.v) : sim.speed
    const vx = car ? Math.sin(car.v.k.yaw) * car.v.k.v : sim.vx
    const vz = car ? Math.cos(car.v.k.yaw) * car.v.k.v : sim.vz
    const door = interiors.door()
    const px = door ? door.x : sim.x
    const pz = door ? door.z : sim.z
    let seen = false
    let arrest = false
    const ctx = {
      player: {
        x: px,
        z: pz,
        vx,
        vz,
        speed,
        onFoot: onFoot && !inside,
        driving: !!car,
        armed: combat.armed,
        down: sim.downT > 0,
        hidden: inside,
        yaw: sim.yaw,
      },
      wanted,
      world: aiWorld,
      view: getView(),
      focus: { x: px, z: pz },
      hostileToPolice: hostileT > 0,
      alarm: missions.alarm,
    }
    for (let left = dt; left > 1e-4; left -= 0.05) {
      const h = Math.min(0.05, left)
      const res = forces.step(h, ctx)
      seen ||= res.seen
      arrest ||= res.arrest
      for (const e of res.events) {
        if (e.type === 'shot') {
          fx.shot(e.x, (a.world.ground(e.x, e.z) ?? 0) + 1.3, e.z, e.tx, sim.y + 1.1, e.tz, {
            hit: e.hit ? 'body' : 'wall',
            color: e.unit.faction === 'police' ? [0.8, 0.85, 1] : [1, 0.75, 0.4],
          })
          audio.play(e.weapon === 'smg' ? 'smg' : 'pistol', { x: e.x, z: e.z })
          if (e.target) {
            if (e.hit) {
              const killed = forces.damageUnit(e.target, e.damage)
              // eigene Leute töten Polizisten: das fällt auf den Boss zurück
              if (e.target.faction === 'police' && e.unit.faction === 'crew')
                commitCrime(wanted, killed ? 'copDown' : 'copAssault', e.target.x, e.target.z)
            }
          } else if (e.hit && !inside) damagePlayer(e.damage)
          life.crowd.scare(e.x, e.z, 20)
        } else if (e.type === 'roadblock')
          onEvent('toast', { text: 'Straßensperre voraus!', kind: 'warn' })
      }
    }

    // Fahndung
    const ev = tickWanted(wanted, dt, { px, pz, seen, alive })
    if (ev === 'reported' && wanted.level > lastLevel)
      onEvent('crime', { name: 'Zeugen haben die Polizei gerufen', level: wanted.level })
    if (ev === 'cleared') {
      forces.standDown()
      audio.play('evaded')
      onEvent('toast', { text: 'Die Polizei hat deine Spur verloren.', kind: 'success' })
      s.stats.escapes = (s.stats.escapes ?? 0) + 1
    }
    lastLevel = wanted.level

    // Festnahme: Beamter am Spieler, Spieler rennt nicht weg
    const yielding = (onFoot && (sim.speed < 2.6 || sim.downT > 0)) || (car && speed < 1)
    if (arrest && yielding && wanted.level > 0) {
      arrestT += dt
      if (arrestT >= ARREST_TIME) busted()
    } else {
      if (arrestT > 0.4 && arrest && !yielding && !resisted) {
        resisted = true
        commitCrime(wanted, 'resisting', px, pz)
      }
      arrestT = Math.max(0, arrestT - dt * 2)
    }
    if (wanted.level === 0) resisted = false

    // Fortschrittsanzeige (Festnahme, Überfall, Aufbrechen, Verkauf)
    const br = a.progress()
    progress =
      arrestT > 0.05
        ? { label: 'Festnahme – lauf weg!', t: arrestT / ARREST_TIME, warn: true }
        : rob && !rob.done && rob.t > 0
          ? {
              label: `Kasse ausräumen … · Bedrohung ${Math.round((rob.threat ?? 0) * 100)} %`,
              t: rob.t / ROB_TIME,
              warn: (rob.threat ?? 0) > 0.5,
            }
          : br
            ? br
            : deal
              ? { label: 'Verhandeln …', t: deal.t }
              : null

    // Imperium: Welt (jedes Bild) und Hintergrund-Simulation (jede Sekunde)
    gangWorld.update(dt)
    empireT -= dt
    if (empireT <= 0) {
      empireT = 1
      for (const e of tickEmpire(s, Math.random, city)) gangEvent(e)
    }

    heist.update(dt)
    const hh = heist.hud()
    if (hh?.progress && !arrestT) progress = hh.progress
    const mp = missions.progress()
    if (mp && !progress) progress = mp

    missions.update(dt, {
      x: sim.x,
      z: sim.z,
      inside,
      speed,
      driving: car ? { type: car.v.type, cond: car.v.cond } : null,
    })
    return pose
  }

  /** Ergebnisse der Gang-Simulation als Meldungen */
  function gangEvent(e) {
    if (e.type === 'opResult' || e.type === 'threatResult') gangResult(e)
    else if (e.type === 'threat')
      onEvent('toast', {
        text: `${RIVAL_BY_ID[e.threat.gang].name} planen einen Angriff auf eines deiner Gebiete – Details im Gang-Menü (G).`,
        kind: 'warn',
      })
    else if (e.type === 'payday' && (e.unpaid || e.left.length))
      onEvent('toast', {
        text: `Lohntag: ${e.unpaid} nicht bezahlt${e.left.length ? ` · gegangen: ${e.left.join(', ')}` : ''}`,
        kind: 'warn',
      })
  }
  function gangResult(e) {
    const losses = [...(e.dead ?? [])].length ? ` · Gefallen: ${e.dead.join(', ')}` : ''
    if (e.type === 'opResult')
      onEvent('toast', {
        text: `Einsatz ${e.territory}: ${e.win ? (e.gained ? 'erobert!' : 'gewonnen') : 'gescheitert'}${losses}`,
        kind: e.win ? 'success' : 'warn',
      })
    else
      onEvent('toast', {
        text: `${e.territory}: Angriff ${e.win ? 'abgewehrt' : 'verloren'}${losses}`,
        kind: e.win ? 'success' : 'warn',
      })
    audio.play(e.win ? 'missionDone' : 'missionFail')
  }

  function busted() {
    const s = st()
    arrestT = 0
    gangWorld.reset()
    const summary = applyBusted(s)
    clearWanted(wanted)
    forces.clear()
    missions.busted()
    if (heistOf(s)) heist.fail(wanted.level ? 'Festgenommen.' : 'K.O. gegangen.')
    deal = null
    rob = null
    audio.play('busted')
    onEvent('busted', { ...summary, spawn: places.police })
  }

  /** K.O. während einer Fahndung: die Polizei findet die Ware im Krankenhaus */
  function onKnockout() {
    const s = st()
    let goods = []
    if (wanted.level > 0) goods = applyBusted(s).goods
    clearWanted(wanted)
    gangWorld.reset()
    forces.clear()
    missions.busted()
    if (heistOf(s)) heist.fail(wanted.level ? 'Festgenommen.' : 'K.O. gegangen.')
    return goods
  }

  /** Darstellung pro Bild */
  function render(dt, night, time, visible, viewH, fov) {
    // Rauch aus stark beschädigten Autos
    smokeT -= dt
    if (smokeT <= 0 && visible) {
      smokeT = 0.12
      for (const e of getActors().vehicles.values())
        if (e.v.cond < 0.35) {
          const k = e.v.k
          fx.smoke(
            k.x + Math.sin(k.yaw) * 1.6,
            k.y + 1,
            k.z + Math.cos(k.yaw) * 1.6,
            e.v.cond < 0.15,
          )
        }
    }
    forcesView.update(forces, (x, z) => getActors().world.ground(x, z), dt, night, visible)
    fx.update(dt, viewH, fov)
    const list = []
    const sim = getActors().player.sim
    const m = heist.hud()?.mission ?? missions.hud()
    if (m?.target && visible) list.push({ x: m.target.x, z: m.target.z, color: '#b36bff', r: 1.8 })
    if (visible)
      for (const [key, color] of [
        ['wholesale', '#5aff9a'],
        ['garage', '#ffb03a'],
        ['pawn', '#38e1ff'],
      ]) {
        const p = places[key]
        if (Math.hypot(p.x - sim.x, p.z - sim.z) < 110)
          list.push({ x: p.x, z: p.z, color, r: key === 'garage' ? 3.2 : 1.2, h: 6 })
      }
    markers.update(list, time, night)
    banner.update(hqDoor(st(), city), st().gang?.color ?? '#ff3fa4', night, time, visible)
  }

  /** Daten für das HUD */
  function hud() {
    const sim = getActors().player.sim
    const police = []
    const s = st()
    for (const u of forces.units)
      if (u.mode !== 'dead' && Math.hypot(u.x - sim.x, u.z - sim.z) < 160)
        police.push({
          x: u.x,
          z: u.z,
          kind: u.faction,
          color:
            u.faction === 'crew'
              ? (s.gang?.color ?? '#8cf06a')
              : u.faction === 'rival'
                ? u.hostile
                  ? '#ff4d5a'
                  : RIVAL_BY_ID[u.gang].color
                : null,
        })
    const door = interiors.door()
    const T = territoryAt(door ? door.x : sim.x, door ? door.z : sim.z)
    const owner = T ? terrState(s, T.id).owner : null
    for (const c of forces.cars)
      if (Math.hypot(c.x - sim.x, c.z - sim.z) < 200) police.push({ x: c.x, z: c.z, kind: 'car' })
    return {
      wanted: wanted.level,
      evading: wanted.evading,
      // Suchgebiet der Polizei (Minimap), solange sie dich nicht sieht
      search:
        wanted.level && wanted.evading && wanted.lastSeen
          ? { x: wanted.lastSeen.x, z: wanted.lastSeen.z, r: searchRadius(wanted.level) }
          : null,
      weapon: combat.hud(),
      mission: heist.hud()?.mission ?? missions.hud(),
      progress,
      police: police.slice(0, 32),
      territory: T
        ? {
            name: T.name,
            owner: owner === 'player' ? (s.gang?.name ?? '') : owner ? RIVAL_BY_ID[owner].name : '',
            color: owner === 'player' ? s.gang?.color : owner ? RIVAL_BY_ID[owner].color : null,
          }
        : null,
      rep: Math.floor(st().player.rep ?? 0),
      lock: combat.pose.lock ? { x: combat.pose.lock.x, z: combat.pose.lock.z } : null,
      places: Object.fromEntries(
        ['wholesale', 'garage', 'pawn'].map((k) => [k, { x: places[k].x, z: places[k].z }]),
      ),
    }
  }

  // ---------- Aktionen der Oberfläche ----------
  const api = {
    buy(vendor, id, n = 1) {
      const res = buyFromVendor(st(), vendor, id, n)
      if (res.ok) {
        audio.play('register')
        if (ITEMS[id].cat === 'equipment') interiors.refresh()
      }
      return res
    },
    vendor(kind) {
      const s = st()
      return VENDORS[kind].items.map((id) => {
        const it = ITEMS[id]
        const ars = arsenalOf(s)
        let owned = false
        if (it.cat === 'weapon') owned = ars.owned.includes(id)
        if (it.cat === 'equipment') owned = productionOf(s).owned[id]
        return { id, ...it, owned, rep: REP_NEEDED[id] ?? 0 }
      })
    },
    car() {
      const car = getActors().driving
      if (!car) return null
      const T = VEHICLE_TYPES[car.v.type]
      return {
        name: T.name,
        cls: T.class,
        type: car.v.type,
        cond: car.v.cond,
        sell: carSellPrice(car.v.type, car.v.cond),
        repair: repairPrice(car.v.type, car.v.cond),
        respray: car.v.type === 'police' ? 0 : 200,
        wanted: wanted.level,
      }
    },
    sellCar() {
      const car = getActors().driving
      if (!car) return { ok: false, error: 'Kein Auto' }
      const s = st()
      const price = carSellPrice(car.v.type, car.v.cond)
      s.player.cash += price
      s.stats.cashEarned = (s.stats.cashEarned ?? 0) + price
      s.stats.carsSold = (s.stats.carsSold ?? 0) + 1
      s.player.rep = (s.player.rep ?? 0) + 0.5
      getActors().consumeDriven()
      audio.play('cash')
      return { ok: true, price }
    },
    repairCar() {
      const car = getActors().driving
      if (!car) return { ok: false, error: 'Kein Auto' }
      const s = st()
      const cost = repairPrice(car.v.type, car.v.cond)
      if (!cost) return { ok: false, error: 'Der Wagen ist in Ordnung.' }
      if (s.player.cash < cost) return { ok: false, error: 'Nicht genug Bargeld' }
      s.player.cash -= cost
      s.stats.cashSpent = (s.stats.cashSpent ?? 0) + cost
      car.v.cond = 1
      audio.play('register')
      return { ok: true }
    },
    /** Umlackieren: neue Farbe; bei bis zu drei Sternen ist die Polizei die Spur los (wenn sie dich nicht sieht) */
    respray() {
      const a = getActors()
      const car = a.driving
      if (!car) return { ok: false, error: 'Kein Auto' }
      if (car.v.type === 'police')
        return { ok: false, error: 'Einen Streifenwagen lackiert Rusty nicht um.' }
      const s = st()
      if (s.player.cash < 200) return { ok: false, error: 'Nicht genug Bargeld' }
      if (wanted.level > 3)
        return {
          ok: false,
          error: 'Zu heiß – bei so vielen Sternen macht Rusty das Tor nicht auf.',
        }
      if (wanted.seen) return { ok: false, error: 'Die Polizei sieht dich – erst abhängen.' }
      s.player.cash -= 200
      s.stats.cashSpent = (s.stats.cashSpent ?? 0) + 200
      const paints = TYPE_PAINTS[car.v.type]
      a.repaint(car, paints[(paints.indexOf(car.v.paint) + 1) % paints.length])
      const had = wanted.level > 0
      clearWanted(wanted)
      forces.standDown()
      audio.play('spray')
      return { ok: true, cleared: had }
    },
    production() {
      const s = st()
      const p = productionOf(s)
      const job = p.job
      return {
        owned: { ...p.owned },
        job: job
          ? {
              recipe: job.recipe,
              name: RECIPES[job.recipe].name,
              q: job.q,
              progress: jobProgress(s),
              left: Math.max(0, Math.ceil(job.start + job.minutes - absMinute(s))),
            }
          : null,
        recipes: Object.entries(RECIPES).map(([id, r]) => ({
          id,
          ...r,
          check: canMix(s, id),
          have: Object.fromEntries(Object.keys(r.inputs).map((k) => [k, countOf(s.inventory, k)])),
        })),
      }
    },
    startMix(recipe, needle) {
      const res = startMix(st(), recipe, needle)
      if (res.ok) audio.play('mix')
      return res
    },
    collect() {
      const res = collect(st())
      if (res.ok) audio.play('register')
      return res
    },
    pack() {
      const res = packAll(st())
      if (res.ok) audio.play('register')
      return res
    },
    inventory() {
      const s = st()
      const ars = arsenalOf(s)
      return {
        items: s.inventory.map((x) => ({ ...x, ...ITEMS[x.id], key: `${x.id}:${x.q ?? ''}` })),
        weight: weightOf(s.inventory),
        carry: CARRY,
        weapons: ars.owned,
        current: ars.current,
        ammo: { ...ars.ammo },
        mag: { ...ars.mag },
        rep: Math.floor(s.player.rep ?? 0),
        armor: s.player.armor,
      }
    },
    drop(id, q) {
      const s = st()
      const stack = s.inventory.find((x) => x.id === id && (x.q ?? null) === (q ?? null))
      if (!stack) return { ok: false }
      if (id === 'package' && missions.active)
        return { ok: false, error: 'Das Paket gehört zum Auftrag.' }
      removeItem(s.inventory, id, stack.n, stack.q ?? null)
      return { ok: true }
    },
    offers: () => missions.offers(),
    accept: (id) => missions.accept(id),
    abandon: () => missions.abandon(),
    get mission() {
      return missions.active
    },
    equip: (id) => combat.select(id),
  }

  function reset() {
    gangWorld.reset()
    forces.clear()
    clearWanted(wanted)
    combat.reset()
    deal = null
    rob = null
    arrestT = 0
  }

  function dispose() {
    forcesView.dispose()
    fx.dispose()
    markers.dispose()
    banner.dispose()
  }

  return {
    update,
    render,
    hud,
    hook,
    theft,
    hijack,
    pedHit,
    onKnockout,
    pushOut: (x, z, r, out) => forces.pushOut(x, z, r, out),
    sirens: () => forcesView.sirens,
    breakInTime,
    countOf,
    wanted,
    forces,
    combat,
    api,
    gang: gangApi,
    property,
    heist,
    heistApi: {
      check: () => canPlan(st()),
      plan: (ids) => planHeist(st(), ids),
      get active() {
        return heistOf(st())
      },
    },
    gangWorld,
    reset,
    dispose,
  }
}
