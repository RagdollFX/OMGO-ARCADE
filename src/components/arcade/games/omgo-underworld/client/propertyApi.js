// Immobilien, Hauptquartier, Garage und Fahrzeuge für Oberfläche und Interaktion (Regeln in shared/properties.js,
// shared/hq.js, shared/garage.js). Hier: Orte in der Welt (Türen, Einparken), Fahrzeuge ein-/ausparken, Lieferung,
// Tuning und Lackierung am gefahrenen Auto (Modell wird bei Bedarf nachgeladen).
import {
  propertyCatalog,
  propertyById,
  holding,
  ownedProps,
  stats,
  buyProperty,
  sellProperty,
  upgradeProperty,
  KINDS,
  MAX_LEVEL,
  portfolio,
  facilities,
} from '../shared/properties.js'
import { moveHq, upgradeHq, HQ_UPGRADES, HQ_MAX, hqLevel } from '../shared/hq.js'
import {
  garageOf,
  garageSlots,
  parkIn,
  parkOut,
  buyVehicle,
  dealerPrice,
  DEALER_TYPES,
  DELIVERY_FEE,
  tune,
  PAINT_COST,
  paintable,
} from '../shared/garage.js'
import {
  VEHICLE_TYPES,
  TYPE_PAINTS,
  TUNING,
  TUNE_MAX,
  tuneOf,
  vehicleKey,
  PAINTS,
} from '../shared/vehicles.js'
import { vehicleSnapshot } from '../shared/vehicleSim.js'
import { DISTRICTS } from '../shared/districts.js'
import { crewOf } from '../shared/crew.js'
import { stashCap, bribeCost } from '../shared/empire.js'

export function createPropertyApi({ store, city, library, getActors, audio, onEvent }) {
  const st = () => store.state
  const ok = (res) => {
    if (res?.ok) audio.play('register')
    return res
  }

  /** Immobilie an einer Position (Tür in Reichweite) */
  function at(x, z, r = 2.4) {
    let best = null
    let bd = r
    for (const p of propertyCatalog(city)) {
      const d = Math.hypot(p.door.x - x, p.door.z - z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  function view(p) {
    const h = holding(st(), p.id)
    const s = stats(p, h?.level ?? 0)
    const workers = crewOf(st()).filter(
      (m) => m.task.kind === 'produce' && m.task.property === p.id,
    )
    return {
      ...p,
      kindName: KINDS[p.kind].name,
      icon: KINDS[p.kind].icon,
      districtName: DISTRICTS[p.district].name,
      owned: !!h,
      mode: h?.mode ?? null,
      level: h?.level ?? 0,
      maxLevel: MAX_LEVEL,
      hqCapable: KINDS[p.kind].hq,
      isHq: st().gang?.hqProperty === p.id,
      next: h ? stats(p, Math.min(MAX_LEVEL, h.level + 1)) : null,
      workers: workers.length,
      vehicles: garageOf(st())
        .filter((v) => v.at === p.id)
        .map((v) => ({ ...v, name: VEHICLE_TYPES[v.type].name, cls: VEHICLE_TYPES[v.type].class })),
      ...s,
    }
  }

  /** Gefahrenes Auto vor einer eigenen Garage? */
  function parkTarget() {
    const car = getActors().driving
    if (!car || Math.abs(car.v.k.v) > 3) return null
    const p = at(car.v.k.x, car.v.k.z, 7)
    if (!p) return null
    const slot = garageSlots(st(), city).find((g) => g.id === p.id)
    return slot ? { p, slot } : null
  }

  /** Fahrzeug an einer Tür abstellen (Ausparken, Lieferung): vor der Tür, Richtung Straße */
  async function spawnAt(desc, x, z, yaw) {
    await library.loadAsset(vehicleKey(desc.type, desc.paint))
    return getActors().addVehicle({ ...desc, x, z, yaw })
  }

  return {
    at,
    view: (id) => {
      const p = propertyById(city, id)
      return p ? view(p) : null
    },
    /** Angebote und Besitz (Immobilien-App) */
    list(filter = 'all') {
      const owned = new Set(ownedProps(st()).map((h) => h.id))
      return propertyCatalog(city)
        .filter((p) =>
          filter === 'owned' ? owned.has(p.id) : filter === 'all' || p.kind === filter,
        )
        .map(view)
        .sort((a, b) => b.owned - a.owned || a.price - b.price)
    },
    summary() {
      const s = st()
      const pf = portfolio(s, city)
      const props = ownedProps(s).map((h) => view(propertyById(city, h.id)))
      return {
        count: props.length,
        storage: stashCap(s, city),
        garage: pf.garage,
        upkeep: props.reduce((a, p) => a + (p.mode === 'rent' ? p.rent : p.upkeep), 0),
        income: props.reduce((a, p) => a + p.income, 0),
        facilities: facilities(s, city).map((f) => ({
          ...f,
          workers: crewOf(s).filter((m) => m.task.kind === 'produce' && m.task.property === f.id)
            .length,
          lineJobs: s.facilities?.[f.id]?.lines ?? [],
          closed: (s.facilities?.[f.id]?.closedUntil ?? 0) > s.clock.day * 1440 + s.clock.minute,
        })),
        bribe: !!s.gang?.bribe,
        bribeCost: s.gang ? bribeCost(s) : 0,
      }
    },
    buy: (id, mode) => ok(buyProperty(st(), city, id, mode)),
    sell: (id) => ok(sellProperty(st(), city, id)),
    upgrade: (id) => ok(upgradeProperty(st(), city, id)),
    setHq: (id) => ok(moveHq(st(), city, id)),
    hq() {
      const g = st().gang
      return {
        building: g?.hqProperty ? view(propertyById(city, g.hqProperty)) : null,
        upgrades: Object.entries(HQ_UPGRADES).map(([k, u]) => ({
          key: k,
          ...u,
          level: hqLevel(st(), k),
          max: HQ_MAX,
          next: u.cost[hqLevel(st(), k)] ?? 0,
        })),
      }
    },
    upgradeHq: (key) => ok(upgradeHq(st(), key)),
    setBribe(on) {
      const g = st().gang
      if (!g) return { ok: false, error: 'Erst eine Gang gründen.' }
      g.bribe = !!on
      return { ok: true }
    },
    // ---------- Garage ----------
    parkTarget,
    parkIn() {
      const t = parkTarget()
      if (!t) return { ok: false, error: 'Fahr vor eine eigene Garage.' }
      const a = getActors()
      const res = parkIn(st(), city, vehicleSnapshot(a.driving.v), t.p.id)
      if (!res.ok) return res
      a.consumeDriven()
      audio.play('doorClose')
      return { ok: true, name: t.p.name }
    },
    async parkOut(vehId) {
      const v = garageOf(st()).find((x) => x.id === vehId)
      if (!v) return { ok: false, error: 'Nicht in der Garage.' }
      const p = propertyById(city, v.at)
      const res = parkOut(st(), vehId)
      if (!res.ok) return res
      // vor der Tür auf der Straße, quer zur Fassade
      await spawnAt(
        res.desc,
        p.door.x + p.door.nx * 3.5,
        p.door.z + p.door.nz * 3.5,
        Math.atan2(p.door.nz, -p.door.nx),
      )
      return { ok: true }
    },
    /** Aus einer Garage zum Spieler liefern lassen */
    async deliver(vehId) {
      const s = st()
      if (s.player.cash < DELIVERY_FEE)
        return { ok: false, error: `Lieferung kostet $${DELIVERY_FEE}.` }
      const v = garageOf(s).find((x) => x.id === vehId)
      if (!v) return { ok: false, error: 'Nicht in der Garage.' }
      const sim = getActors().player.sim
      if (getActors().driving) return { ok: false, error: 'Erst aussteigen.' }
      s.player.cash -= DELIVERY_FEE
      const res = parkOut(s, vehId)
      await spawnAt(
        res.desc,
        sim.x + Math.sin(sim.yaw) * 4,
        sim.z + Math.cos(sim.yaw) * 4,
        sim.yaw + Math.PI / 2,
      )
      onEvent('toast', { text: `${VEHICLE_TYPES[v.type].name} wurde gebracht.`, kind: 'success' })
      return { ok: true }
    },
    garage() {
      const s = st()
      const world = s.vehicles.map((v) => ({
        ...v,
        name: VEHICLE_TYPES[v.type].name,
        cls: VEHICLE_TYPES[v.type].class,
        where: v.id === s.driving ? 'Du fährst ihn' : 'In der Stadt',
      }))
      const stored = garageOf(s).map((v) => ({
        ...v,
        name: VEHICLE_TYPES[v.type].name,
        cls: VEHICLE_TYPES[v.type].class,
        where: propertyById(city, v.at)?.name ?? '?',
      }))
      return {
        world,
        stored,
        slots: garageSlots(s, city),
        dealer: DEALER_TYPES.map((t) => ({
          type: t,
          ...VEHICLE_TYPES[t],
          price: dealerPrice(t),
          paints: TYPE_PAINTS[t].map((i) => ({ i, hex: PAINTS[i] })),
        })),
        fee: DELIVERY_FEE,
      }
    },
    buyVehicle: (type, paint) => ok(buyVehicle(st(), city, type, paint)),
    // ---------- Tuning & Lack am gefahrenen Auto (Rusty's Garage) ----------
    tuning() {
      const car = getActors().driving
      if (!car) return null
      const t = tuneOf(car.v)
      return {
        tune: Object.entries(TUNING).map(([k, u]) => ({
          key: k,
          ...u,
          level: t[k],
          max: TUNE_MAX,
          next: u.cost[t[k]] ?? 0,
        })),
        paints: paintable(car.v.type),
        paint: car.v.paint,
        paintCost: PAINT_COST,
      }
    },
    tune(key) {
      const car = getActors().driving
      if (!car) return { ok: false, error: 'Kein Auto' }
      return ok(tune(st(), car.v, key))
    },
    async paint(i) {
      const a = getActors()
      const car = a.driving
      if (!car) return { ok: false, error: 'Kein Auto' }
      if (car.v.type === 'police') return { ok: false, error: 'Nicht mit einem Streifenwagen.' }
      if (car.v.paint === i) return { ok: false, error: 'Hat schon diese Farbe.' }
      const s = st()
      if (s.player.cash < PAINT_COST) return { ok: false, error: `Kostet $${PAINT_COST}.` }
      await library.loadAsset(vehicleKey(car.v.type, i))
      s.player.cash -= PAINT_COST
      a.repaint(car, i)
      audio.play('spray')
      return { ok: true }
    },
  }
}
