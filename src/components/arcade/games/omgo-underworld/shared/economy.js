// Wirtschaft (reine Logik): Straßenverkauf mit Nachfrage je Bezirk, Händler, Hehler für Autos, Ruf.
//
//   Nachfrage   je Bezirk 0 … 1,2; jeder Verkauf senkt sie (Sättigung), sie erholt sich mit der Spielzeit.
//               Reiche Bezirke zahlen mehr, nachts kauft die Neon Mile am meisten.
//   Preis       Grundwert × Qualität × Bezirk × Nachfrage
//   Kauflust    Wahrscheinlichkeit, dass ein angesprochener Passant kauft (Bezirk, Uhrzeit, Nachfrage)
//   Autos       Hehlerpreis aus Marktwert und Zustand; Reparatur in der Werkstatt
import { ITEMS } from './items.js'
import { VEHICLE_TYPES } from './vehicles.js'
import { removeItem, bestProduct, addItem } from './inventory.js'
import { WEAPONS, AMMO_ITEM, createArsenal } from './weapons.js'
import { productionOf } from './production.js'
import { marketFactor } from './market.js'

export const DISTRICT_PRICE = {
  hills: 1.5,
  downtown: 1.35,
  entertainment: 1.25,
  park: 1.1,
  suburbs: 1.05,
  harbor: 0.9,
  industrial: 0.85,
  projects: 0.8,
  outskirts: 0.7,
}
const NIGHTLIFE = { entertainment: 1.6, downtown: 0.9, projects: 1.1 }

export function marketOf(state, district) {
  state.market ??= {}
  return (state.market[district] ??= { demand: 1 })
}

/** Erholung der Nachfrage (Spielminuten) */
export function tickMarket(state, minutes) {
  for (const m of Object.values(state.market ?? {}))
    m.demand = Math.min(1.2, m.demand + minutes * 0.0025)
}

/** Straßenpreis einer Einheit */
export function streetPrice(state, district, productId, q) {
  const it = ITEMS[productId]
  const demand = marketOf(state, district).demand
  return Math.max(
    1,
    Math.round(
      it.base *
        (0.55 + q * 0.9) *
        (DISTRICT_PRICE[district] ?? 1) *
        (0.6 + demand * 0.45) *
        marketFactor(state, district, productId), // Marktereignisse (shared/market.js)
    ),
  )
}

/** Wahrscheinlichkeit, dass ein Passant kauft */
export function buyChance(state, district, hour) {
  const night = hour >= 20 || hour < 4
  const base = 0.35 * (night ? (NIGHTLIFE[district] ?? 0.8) : 1)
  return Math.max(0.05, Math.min(0.9, base * marketOf(state, district).demand))
}

/**
 * Verkauf an einen Passanten. roll = Zufallszahl 0 … 1. Rückgabe { ok, price?, item?, reason? }
 */
export function sellToCustomer(state, district, hour, roll) {
  const stack = bestProduct(state.inventory)
  if (!stack) return { ok: false, reason: 'nothing' }
  if (roll > buyChance(state, district, hour)) return { ok: false, reason: 'refused' }
  const price = streetPrice(state, district, stack.id, stack.q ?? 0.5)
  removeItem(state.inventory, stack.id, 1, stack.q ?? null)
  state.player.cash += price
  state.stats.cashEarned = (state.stats.cashEarned ?? 0) + price
  state.stats.unitsSold = (state.stats.unitsSold ?? 0) + 1
  const m = marketOf(state, district)
  m.demand = Math.max(0.1, m.demand - 0.035 * ITEMS[stack.id].risk)
  state.player.rep = (state.player.rep ?? 0) + 0.25
  return { ok: true, price, item: stack.id, q: stack.q }
}

/** Händler und ihr Sortiment */
export const VENDORS = {
  wholesale: {
    name: 'Pier 8 Großhandel',
    items: ['powder', 'aroma', 'binder', 'crystal', 'bags', 'mixer', 'packer'],
  },
  pawn: {
    name: 'Pfandhaus',
    items: ['bat', 'pistol', 'shotgun', 'smg', 'ammo-9mm', 'ammo-shell', 'vest', 'heistkit'],
  },
}
/** Mindest-Ruf für bestimmte Ware */
export const REP_NEEDED = { shotgun: 5, smg: 8, crystal: 4, heistkit: 30 }

export const arsenalOf = (state) => (state.arsenal ??= createArsenal())

/**
 * Kaufen beim Händler. Mengenware ins Inventar (Gewicht), Waffen ins Arsenal (mit vollem Magazin), Munition in den
 * Vorrat, Weste wird angelegt, Geräte werden im Apartment aufgestellt. Rückgabe { ok, error? }
 */
export function buyFromVendor(state, vendor, id, n = 1) {
  const V = VENDORS[vendor]
  const it = ITEMS[id]
  if (!V || !it || !V.items.includes(id)) return { ok: false, error: 'Gibt es hier nicht' }
  const p = state.player
  const need = REP_NEEDED[id] ?? 0
  if ((p.rep ?? 0) < need)
    return { ok: false, error: `Erst ab Ruf ${need} – man kennt dich hier noch nicht.` }
  const cost = it.price * n
  if (p.cash < cost) return { ok: false, error: 'Nicht genug Bargeld' }
  const ars = arsenalOf(state)
  if (it.cat === 'equipment') {
    const prod = productionOf(state)
    if (prod.owned[id]) return { ok: false, error: 'Steht schon in deinem Apartment' }
    prod.owned[id] = true
  } else if (it.cat === 'weapon') {
    if (ars.owned.includes(id)) return { ok: false, error: 'Hast du schon' }
    ars.owned.push(id)
    ars.mag[id] = WEAPONS[id].mag ?? 0
  } else if (it.cat === 'ammo') {
    const kind = Object.keys(AMMO_ITEM).find((k) => AMMO_ITEM[k] === id)
    if (!ars.owned.some((w) => WEAPONS[w].ammo === kind))
      return { ok: false, error: 'Du hast keine passende Waffe' }
    ars.ammo[kind] = (ars.ammo[kind] ?? 0) + it.rounds * n
  } else if (it.cat === 'gear') {
    if (p.armor >= 100) return { ok: false, error: 'Die Weste sitzt schon' }
    p.armor = 100
  } else {
    const got = addItem(state.inventory, id, n)
    if (got < n) {
      if (got) removeItem(state.inventory, id, got)
      return { ok: false, error: 'Zu schwer – so viel kannst du nicht tragen' }
    }
  }
  p.cash -= cost
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + cost
  return { ok: true }
}

/** Hehlerpreis eines Autos (Zustand 0 … 1) – heiße Ware (Polizeiauto) bringt wenig */
export function carSellPrice(type, condition = 1) {
  const T = VEHICLE_TYPES[type]
  if (!T) return 0
  const k = type === 'police' ? 0.05 : 0.24
  return Math.max(50, Math.round(T.value * k * Math.pow(Math.max(0.1, condition), 1.3)))
}

export function repairPrice(type, condition = 1) {
  const T = VEHICLE_TYPES[type]
  if (!T || condition >= 0.99) return 0
  return Math.round(40 + T.value * (1 - condition) * 0.05)
}

/** Aufbruchdauer eines geparkten Autos (Sekunden): teurere Autos sind besser gesichert */
export const breakInTime = (type) => Math.min(4, 0.8 + (VEHICLE_TYPES[type]?.value ?? 5000) / 14000)

/** Ruf → Stufe (für Aufträge) */
export const repLevel = (rep) => Math.floor((rep ?? 0) / 10)
