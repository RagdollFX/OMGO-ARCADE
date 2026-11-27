// Aufträge (reine Logik, datengetrieben). Angebote kommen aufs Handy; ein Auftrag ist ein kleiner Zustandsautomat
// aus Stufen mit Zielpunkten, die Engine meldet Ereignisse (Ankunft, Verkauf, Ziel ausgeschaltet, Festnahme …).
//
//   delivery  Kurierfahrt: Paket abholen, in einem anderen Bezirk abliefern – mit Zeitlimit; das Paket ist heiß
//   carOrder  Bestellung: ein bestimmtes Auto (Typ, Mindestzustand) zu Rusty's Garage bringen
//   dealing   Kundschaft: in einem Bezirk eine Anzahl Einheiten an Passanten verkaufen (bis Tagesende)
//   hit       Abrechnung: ein Gangsterboss mit Wachen – ausschalten
// Neue Auftragsarten = neuer Eintrag in MISSION_TYPES (Angebot erzeugen, Stufen, Ereignisse).
import { CITY } from './config.js'
import { cellDistrict, DISTRICTS, LANDMARK_BY_ID } from './districts.js'
import { VEHICLE_TYPES } from './vehicles.js'
import { addItem, countOf, removeItem } from './inventory.js'
import { createRng } from '../../omgo-farm/shared/rng.js'
import { absMinute } from './production.js'
import { EXTRA_MISSIONS } from './missionsExtra.js'

const GIVERS = ['Marco aus den Projects', 'Lena „Wire“', 'Onkel Sal', 'Kat vom Hafen', 'Dimitri']

/** Eingang eines Gebäudes als Zielpunkt (vor der Tür auf dem Gehweg) */
const doorTarget = (b, label) => ({
  x: b.door.x + b.door.nx * 2.2,
  z: b.door.z + b.door.nz * 2.2,
  label,
})

function buildingsIn(city, filter) {
  const out = []
  for (const cell of city.cells.values()) {
    const d = cellDistrict(cell.i, cell.j)
    if (!filter(d)) continue
    for (const b of cell.buildings) if (b.door && !b.landmark) out.push({ b, d, cell })
  }
  return out
}

/** Zielpunkt an der Garage (Landmarke) */
export function garagePoint(city) {
  const lm = LANDMARK_BY_ID.garage
  const b = city.get(lm.cell[0], lm.cell[1]).buildings.find((x) => x.landmark === 'garage')
  return doorTarget(b, 'Rusty’s Garage')
}

export const MISSION_TYPES = {
  delivery: {
    title: 'Kurierfahrt',
    icon: 'mdi-package-variant-closed',
    rep: 0,
    make(rng, city) {
      const all = buildingsIn(city, (d) => d !== 'edge' && d !== 'outskirts')
      const a = all[Math.floor(rng() * all.length)]
      let b = a
      for (
        let n = 0;
        n < 20 &&
        (b.d === a.d || Math.hypot(b.b.door.x - a.b.door.x, b.b.door.z - a.b.door.z) < 180);
        n++
      )
        b = all[Math.floor(rng() * all.length)]
      const dist = Math.hypot(b.b.door.x - a.b.door.x, b.b.door.z - a.b.door.z)
      return {
        text: `Hol ein Paket in ${DISTRICTS[a.d].name} ab und bring es nach ${DISTRICTS[b.d].name}. Keine Fragen, keine Umwege – und lass dich nicht erwischen.`,
        reward: Math.round(260 + dist * 0.9),
        rep: 3,
        minutes: Math.round(60 + dist / 4),
        data: {
          pickup: doorTarget(a.b, 'Paket abholen'),
          drop: doorTarget(b.b, 'Paket abliefern'),
        },
      }
    },
    target(m) {
      return m.stage === 0 ? m.data.pickup : m.data.drop
    },
    stageText: (m) => (m.stage === 0 ? 'Hol das Paket ab' : 'Liefere das Paket ab'),
    onEvent(m, ev, state) {
      if (ev.type === 'arrive' && m.stage === 0) {
        if (!addItem(state.inventory, 'package', 1))
          return { note: 'Kein Platz für das Paket – erst Gepäck loswerden.' }
        m.stage = 1
        return { note: 'Paket aufgenommen. Bring es zum Ziel.' }
      }
      if (m.stage === 1 && countOf(state.inventory, 'package') < 1)
        return { fail: 'Das Paket ist weg.' }
      if (ev.type === 'arrive' && m.stage === 1) {
        removeItem(state.inventory, 'package', 1)
        return { done: true }
      }
      return null
    },
  },
  carOrder: {
    title: 'Bestellung',
    icon: 'mdi-car-key',
    rep: 0,
    make(rng, city, state) {
      const rep = state.player.rep ?? 0
      const pool = ['sedan', 'suv', 'van', 'compact', ...(rep >= 10 ? ['sports', 'sports'] : [])]
      const type = pool[Math.floor(rng() * pool.length)]
      const T = VEHICLE_TYPES[type]
      const minCond = 0.6 + Math.floor(rng() * 4) * 0.1
      return {
        text: `Rusty braucht einen ${T.name} (${T.class}), mindestens ${Math.round(minCond * 100)} % Zustand. Bring ihn in die Garage.`,
        reward: Math.round(T.value * 0.32),
        rep: 4,
        minutes: 1440,
        data: { type, minCond, garage: garagePoint(city) },
      }
    },
    target: (m) => m.data.garage,
    stageText: (m) =>
      `Bring einen ${VEHICLE_TYPES[m.data.type].name} (≥ ${Math.round(m.data.minCond * 100)} %) zur Garage`,
    onEvent(m, ev) {
      if (ev.type !== 'arrive' || !ev.vehicle) return null
      if (ev.vehicle.type !== m.data.type)
        return { note: `Falsches Auto – gesucht ist ein ${VEHICLE_TYPES[m.data.type].name}.` }
      if ((ev.vehicle.cond ?? 1) < m.data.minCond)
        return { note: 'Der Wagen ist zu ramponiert. Rusty will ihn so nicht.' }
      return { done: true, consumeVehicle: true }
    },
  },
  dealing: {
    title: 'Kundschaft',
    icon: 'mdi-account-cash',
    rep: 2,
    make(rng) {
      const ds = ['downtown', 'entertainment', 'projects', 'suburbs', 'harbor', 'hills']
      const d = ds[Math.floor(rng() * ds.length)]
      const n = 5 + Math.floor(rng() * 6)
      return {
        text: `In ${DISTRICTS[d].name} ist die Nachfrage groß. Verkauf dort ${n} Einheiten an Passanten – Bonus obendrauf.`,
        reward: 200 + n * 35,
        rep: 3,
        minutes: 1440,
        data: { district: d, n, sold: 0 },
      }
    },
    target: () => null,
    stageText: (m) => `Verkaufe in ${DISTRICTS[m.data.district].name}: ${m.data.sold}/${m.data.n}`,
    onEvent(m, ev) {
      if (ev.type !== 'sale' || ev.district !== m.data.district) return null
      m.data.sold++
      return m.data.sold >= m.data.n ? { done: true } : { progress: true }
    },
  },
  hit: {
    title: 'Abrechnung',
    icon: 'mdi-target',
    rep: 5,
    make(rng, city) {
      const all = buildingsIn(city, (d) => ['projects', 'industrial', 'harbor'].includes(d))
      const a = all[Math.floor(rng() * all.length)]
      const guards = 2 + Math.floor(rng() * 3)
      const names = [
        '„Knochen“ Vito',
        'Rico Salazar',
        'Big Tony',
        'Mara „Viper“ Kell',
        'Dex Morrow',
      ]
      const name = names[Math.floor(rng() * names.length)]
      return {
        text: `${name} schuldet uns mehr als Geld. Er hängt mit ${guards} Leuten in ${DISTRICTS[a.d].name} herum. Erledige das.`,
        reward: 900 + guards * 250,
        rep: 6,
        minutes: 720,
        data: { spot: doorTarget(a.b, name), guards, name, spawned: false, down: false },
      }
    },
    target: (m) => (m.data.down ? null : m.data.spot),
    stageText: (m) => (m.stage === 0 ? `Finde ${m.data.name}` : `Schalte ${m.data.name} aus`),
    onEvent(m, ev) {
      if (ev.type === 'near' && m.stage === 0) {
        m.stage = 1
        return { spawn: true }
      }
      if (ev.type === 'targetDown') {
        m.data.down = true
        return { done: true }
      }
      return null
    },
  },
}

// weitere Arten (Milestone 5): Schutzgeld, Sabotage, Lieutenant, Eskorte, Konvoi, Großbestellung
Object.assign(MISSION_TYPES, EXTRA_MISSIONS)

export function missionsOf(state) {
  return (state.missions ??= { offers: [], active: null, done: 0, failed: 0, day: 0 })
}

/** Angebote erneuern (deterministisch aus Tag und Anzahl erledigter Aufträge) */
export function refreshOffers(state, city) {
  const ms = missionsOf(state)
  const rng = createRng(
    (CITY.seed ^ (state.clock.day * 7919) ^ (ms.done * 104729) ^ (ms.failed * 31)) >>> 0,
  )
  const rep = state.player.rep ?? 0
  const kinds = Object.keys(MISSION_TYPES).filter((k) => {
    const T = MISSION_TYPES[k]
    return T.rep <= rep && (!T.needsGang || state.gang) && (!T.available || T.available(state))
  })
  ms.offers = []
  const used = new Set()
  for (let n = 0; n < 3; n++) {
    let kind = kinds[Math.floor(rng() * kinds.length)]
    if (used.has(kind) && used.size < kinds.length) kind = kinds.find((k) => !used.has(k))
    used.add(kind)
    const T = MISSION_TYPES[kind]
    const o = T.make(rng, city, state)
    ms.offers.push({
      id: `${state.clock.day}-${ms.done}-${n}`,
      kind,
      title: T.title,
      icon: T.icon,
      giver: GIVERS[Math.floor(rng() * GIVERS.length)],
      ...o,
    })
  }
  ms.day = state.clock.day
  return ms.offers
}

/** Angebote eines neuen Tages bereitstellen (falls noch nicht geschehen) */
export function ensureOffers(state, city) {
  const ms = missionsOf(state)
  if (ms.day !== state.clock.day || !ms.offers.length) refreshOffers(state, city)
  return ms.offers
}

export function acceptOffer(state, id) {
  const ms = missionsOf(state)
  if (ms.active) return { ok: false, error: 'Du hast schon einen Auftrag.' }
  const o = ms.offers.find((x) => x.id === id)
  if (!o) return { ok: false, error: 'Das Angebot gibt es nicht mehr.' }
  ms.offers = ms.offers.filter((x) => x !== o)
  ms.active = {
    ...o,
    data: JSON.parse(JSON.stringify(o.data)),
    stage: 0,
    deadline: absMinute(state) + o.minutes,
  }
  return { ok: true, mission: ms.active }
}

export const missionTarget = (m) => (m ? MISSION_TYPES[m.kind].target(m) : null)
export const missionText = (m) => (m ? MISSION_TYPES[m.kind].stageText(m) : '')

/** Verbleibende Spielminuten */
export const missionLeft = (state, m) => (m ? m.deadline - absMinute(state) : 0)

/**
 * Ereignis an den laufenden Auftrag: { type: 'arrive' | 'near' | 'sale' | 'targetDown' | 'tick', … }
 * Rückgabe: { done, fail, note, spawn, consumeVehicle, reward } oder null
 */
export function missionEvent(state, ev) {
  const ms = missionsOf(state)
  const m = ms.active
  if (!m) return null
  if (missionLeft(state, m) < 0)
    return finish(state, { fail: 'Zu spät – der Auftrag ist geplatzt.' })
  if (ev.type === 'busted')
    return finish(state, { fail: 'Festgenommen – der Auftrag ist geplatzt.' })
  const res = MISSION_TYPES[m.kind].onEvent(m, ev, state)
  if (!res) return null
  if (res.done || res.fail) return finish(state, res)
  return res
}

/** Auftrag abbrechen (Handy) */
export function abandonMission(state) {
  const ms = missionsOf(state)
  if (!ms.active) return null
  if (ms.active.kind === 'delivery')
    removeItem(state.inventory, 'package', countOf(state.inventory, 'package'))
  return finish(state, { fail: 'Auftrag abgebrochen.' })
}

function finish(state, res) {
  const ms = missionsOf(state)
  const m = ms.active
  ms.active = null
  // Verlauf (Missionen-App)
  ms.history = [
    {
      title: m.title,
      icon: m.icon,
      ok: !!res.done,
      reward: res.done ? m.reward : 0,
      text: res.fail ?? 'Erledigt',
      day: state.clock.day,
    },
    ...(ms.history ?? []),
  ].slice(0, 25)
  if (res.done) {
    state.player.cash += m.reward
    state.player.rep = (state.player.rep ?? 0) + m.rep
    state.stats.cashEarned = (state.stats.cashEarned ?? 0) + m.reward
    ms.done++
    return { ...res, reward: m.reward, rep: m.rep, mission: m }
  }
  ms.failed++
  if (m.kind === 'delivery')
    removeItem(state.inventory, 'package', countOf(state.inventory, 'package'))
  return { ...res, mission: m }
}

// ---------- Ladenüberfall ----------
export const ROB_COOLDOWN_DAYS = 2
export function canRob(state, buildingId) {
  const last = state.robbed?.[buildingId]
  return last == null || state.clock.day - last >= ROB_COOLDOWN_DAYS
}
/** Beute eines Überfalls (Kasse): nach Wohlstand des Bezirks */
export function robberyLoot(district, rng) {
  const wealth = DISTRICTS[district]?.wealth ?? 0.4
  return Math.round(120 + wealth * 380 + rng() * 160)
}
export function markRobbed(state, buildingId) {
  state.robbed ??= {}
  state.robbed[buildingId] = state.clock.day
}
