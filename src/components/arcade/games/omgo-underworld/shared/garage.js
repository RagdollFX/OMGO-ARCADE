// Fahrzeugbesitz (reine Logik): Garagenplätze in eigenen Immobilien, Einparken/Ausparken, Fahrzeughändler,
// Lieferung, Tuning und Lackierung.
//
//   state.garage = [{ id, type, paint, cond, tune, at (Immobilien-id) }]  – eingestellte Fahrzeuge (nicht in der Welt)
//   Plätze: Garagenplätze aller eigenen Immobilien + Tiefgarage im Hauptquartier (+2 je Stufe)
import { VEHICLE_TYPES, TYPE_PAINTS, PAINTS, TUNING, TUNE_MAX, tuneOf } from './vehicles.js'
import { ownedProps, propertyById, stats } from './properties.js'

export const garageOf = (state) => (state.garage ??= [])
export const DELIVERY_FEE = 250
/** Händlerpreis: Neuwagen kosten mehr als ihr Marktwert beim Hehler */
export const dealerPrice = (type) => Math.round((VEHICLE_TYPES[type].value * 1.15) / 50) * 50
export const DEALER_TYPES = ['compact', 'sedan', 'suv', 'van', 'delivery', 'sports', 'luxury']

/** Garagenplätze je eigener Immobilie (inkl. Tiefgarage des Hauptquartiers) */
export function garageSlots(state, city) {
  const out = []
  for (const h of ownedProps(state)) {
    const p = propertyById(city, h.id)
    if (!p) continue
    let n = stats(p, h.level).garage
    if (state.gang?.hqProperty === h.id) n += 2 * (state.gang.hqUp?.garage ?? 0)
    if (!n) continue
    const used = garageOf(state).filter((v) => v.at === h.id).length
    out.push({ id: h.id, name: p.name, slots: n, used, free: n - used, door: p.door })
  }
  return out
}

/** Gefahrenes Fahrzeug in einer Immobilie einstellen (snap = vehicleSnapshot) */
export function parkIn(state, city, snap, propId) {
  const slot = garageSlots(state, city).find((g) => g.id === propId)
  if (!slot) return { ok: false, error: 'Hier hast du keine Garage.' }
  if (slot.free <= 0) return { ok: false, error: 'Die Garage ist voll.' }
  if (snap.type === 'police')
    return { ok: false, error: 'Einen Streifenwagen stellt hier niemand unter.' }
  garageOf(state).push({
    id: snap.id,
    type: snap.type,
    paint: snap.paint,
    cond: snap.cond ?? 1,
    tune: tuneOf(snap),
    at: propId,
  })
  return { ok: true }
}

/** Fahrzeug aus der Garage holen. Rückgabe { ok, desc } – desc ohne Position (setzt der Aufrufer) */
export function parkOut(state, id) {
  const g = garageOf(state)
  const v = g.find((x) => x.id === id)
  if (!v) return { ok: false, error: 'Nicht in der Garage.' }
  state.garage = g.filter((x) => x !== v)
  return { ok: true, desc: { ...v } }
}

/** Neuwagen beim Händler: landet in der ersten freien Garage (sonst Fehler) */
export function buyVehicle(state, city, type, paint) {
  const T = VEHICLE_TYPES[type]
  if (!T || !DEALER_TYPES.includes(type)) return { ok: false, error: 'Gibt es beim Händler nicht.' }
  const free = garageSlots(state, city).find((g) => g.free > 0)
  if (!free) return { ok: false, error: 'Kein freier Garagenplatz – kauf oder miete eine Garage.' }
  const price = dealerPrice(type)
  if (state.player.cash < price)
    return { ok: false, error: `Kostet $${price.toLocaleString('de-DE')} (Bargeld).` }
  state.player.cash -= price
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + price
  state.stats.carsBought = (state.stats.carsBought ?? 0) + 1
  const n = (state.stats.carsBought ?? 1).toString(36)
  const p = TYPE_PAINTS[type].includes(paint) ? paint : TYPE_PAINTS[type][0]
  garageOf(state).push({
    id: `buy:${state.clock.day}:${n}`,
    type,
    paint: p,
    cond: 1,
    tune: tuneOf(null),
    at: free.id,
  })
  return { ok: true, price, garage: free.name }
}

/** Tuning-Stufe kaufen (am Fahrzeug selbst, v = Simulationsfahrzeug oder Garageneintrag) */
export function tune(state, v, key) {
  const T = TUNING[key]
  if (!T) return { ok: false, error: 'Unbekannt' }
  v.tune = tuneOf(v)
  const lvl = v.tune[key]
  if (lvl >= TUNE_MAX) return { ok: false, error: 'Maximal getunt.' }
  const cost = T.cost[lvl]
  if (state.player.cash < cost)
    return { ok: false, error: `Kostet $${cost.toLocaleString('de-DE')}.` }
  state.player.cash -= cost
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + cost
  v.tune[key] = lvl + 1
  return { ok: true, cost }
}

/** Individuelle Lackierung: jede der zehn Farben, $350 (Modell wird bei Bedarf nachgeladen) */
export const PAINT_COST = 350
export function paintable(type) {
  return type === 'police' ? [] : PAINTS.map((hex, i) => ({ i, hex }))
}
