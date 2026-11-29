// Auftragsbrett am Marktstand (nach dem Vorbild von Hay Day): Kunden aus dem Dorf wünschen sich bestimmte
// Waren-Kombinationen. Ein Auftrag zahlt deutlich mehr Taler als der Direktverkauf, dazu XP und Arcade-Credits
// (gemeinsames Tageslimit mit den Tagesaufgaben, ausgezahlt im Store).
//
// Aufträge verlangen nur Waren, die der Hof gerade herstellen kann: freigeschaltete Pflanzen, Produkte
// der vorhandenen Tiere und Hofprodukte der aufgestellten Geräte. Ein erfüllter oder abgelehnter Auftrag
// macht seinen Platz frei; nach einer kurzen Wartezeit (Spielminuten) kommt der nächste Kunde, spätestens
// am nächsten Morgen. Je höher das Farm-Level, desto mehr Plätze und desto größer die Aufträge.
//
//   state.orders = { slots: [Auftrag | { wait }], next }
//   Auftrag      = { id, who, items: [[itemId, n]], coins, xp, credits }
//   wait         = absolute Spielminute (day * 1440 + time), ab der ein neuer Kunde kommt
import { CREDITS } from './config.js'
import { CROPS } from './crops.js'
import { ITEMS } from './items.js'
import { ANIMALS } from './animals.js'
import { RECIPES } from './processing.js'
import { countItem, removeItem } from './inventory.js'
import { gainXp, levelOfState } from './levels.js'
import { trackProgress } from './goals.js'
import { createRng } from './rng.js'

export const ORDERS = {
  minSlots: 3,
  maxSlots: 6,
  deliverWait: 20, // Spielminuten bis zum nächsten Kunden nach einer Lieferung
  discardWait: 90, // … nach einer Ablehnung
}

// Kunden mit Vorlieben (Item-IDs). Jeder Auftrag stammt von einem Kunden und enthält nur Dinge, die er mag.
export const CUSTOMERS = [
  {
    id: 'fritz',
    name: 'Gemüsehändler Fritz',
    icon: 'mdi-basket',
    likes: ['carrot', 'potato', 'wheat', 'tomato', 'pumpkin', 'strawberry'],
    say: 'Mein Stand braucht Nachschub!',
  },
  {
    id: 'hilde',
    name: 'Oma Hilde',
    icon: 'mdi-face-woman-shimmer',
    likes: ['carrot', 'potato', 'strawberry', 'egg', 'milk', 'jam', 'pie', 'cloth'],
    say: 'Die Enkel kommen zu Besuch.',
  },
  {
    id: 'bruno',
    name: 'Bäcker Bruno',
    icon: 'mdi-baguette',
    likes: ['wheat', 'egg', 'milk', 'flour', 'bread', 'pumpkin', 'pie', 'oil'],
    say: 'Der Ofen glüht schon!',
  },
  {
    id: 'lotte',
    name: 'Café Lotte',
    icon: 'mdi-coffee',
    likes: ['strawberry', 'milk', 'egg', 'jam', 'cheese', 'bread', 'pie'],
    say: 'Für die Kuchentheke, bitte.',
  },
  {
    id: 'mats',
    name: 'Koch Mats',
    icon: 'mdi-chef-hat',
    likes: ['potato', 'tomato', 'carrot', 'sauce', 'oil', 'cheese', 'egg'],
    say: 'Heute gibt es Eintopf.',
  },
  {
    id: 'greta',
    name: 'Schneiderin Greta',
    icon: 'mdi-needle',
    likes: ['wool', 'cloth', 'sunflower', 'strawberry'],
    say: 'Ich nähe ein neues Kleid.',
  },
  {
    id: 'ole',
    name: 'Blumenmädchen Ole',
    icon: 'mdi-flower-tulip',
    likes: ['sunflower', 'strawberry', 'oil', 'wheat'],
    say: 'Für den Marktplatz-Strauß!',
  },
]
export const CUSTOMER_BY_ID = Object.fromEntries(CUSTOMERS.map((c) => [c.id, c]))

// Höchstmengen je Ware und Auftrag
const CAP = { produce: 10, animal: 5, artisan: 3 }

export const orderSlots = (level) =>
  Math.min(ORDERS.maxSlots, ORDERS.minSlots + Math.floor((level - 1) / 3))
const absMinute = (state) => state.day * 24 * 60 + state.time
const fail = (error) => ({ ok: false, error })

/** Credits für einen Auftrag nach Warenwert (gedeckelt durch CREDITS.orderMin/orderMax) */
export const orderCredits = (value) =>
  Math.min(CREDITS.orderMax, Math.max(CREDITS.orderMin, 1 + Math.floor(value / 150)))

/** Waren, die der Hof gerade liefern kann. */
export function orderablePool(state) {
  const level = levelOfState(state)
  const pool = new Set()
  for (const c of Object.values(CROPS)) if (level >= (c.minLevel ?? 1)) pool.add(c.id)
  for (const a of state.animals ?? []) if (ANIMALS[a.kind]) pool.add(ANIMALS[a.kind].product)
  const placed = new Set(state.objects.map((o) => o.type))
  // Hofprodukte, deren Gerät steht und deren Zutaten verfügbar sind (Mehl → Brot über mehrere Runden)
  for (let grew = true; grew;) {
    grew = false
    for (const r of Object.values(RECIPES))
      if (!pool.has(r.out) && placed.has(r.machine) && r.in.every(([id]) => pool.has(id))) {
        pool.add(r.out)
        grew = true
      }
  }
  return [...pool].filter((id) => ITEMS[id]?.sell)
}

/** Neuen Auftrag würfeln. busy: Kunden, die schon am Brett stehen (werden möglichst vermieden). */
export function generateOrder(state, rng = Math.random, busy = new Set()) {
  const level = levelOfState(state)
  const pool = new Set(orderablePool(state))
  let fits = CUSTOMERS.map((c) => ({ c, likes: c.likes.filter((id) => pool.has(id)) })).filter(
    (x) => x.likes.length,
  )
  const free = fits.filter((x) => !busy.has(x.c.id))
  if (free.length) fits = free
  const { c, likes } = fits[Math.floor(rng() * fits.length)]

  const maxKinds = Math.min(3, 2 + Math.floor(level / 6), likes.length)
  const kinds = 1 + Math.floor(rng() * maxKinds)
  const pick = [...likes]
  for (let k = pick.length - 1; k > 0; k--) {
    const r = Math.floor(rng() * (k + 1))
    ;[pick[k], pick[r]] = [pick[r], pick[k]]
  }
  const target = (50 + level * 35) * (0.75 + rng() * 0.5)
  const items = pick.slice(0, kinds).map((id) => {
    const it = ITEMS[id]
    const cap = CAP[it.cat] ?? 5
    return [id, Math.max(1, Math.min(cap, Math.round(target / kinds / it.sell)))]
  })
  const value = items.reduce((sum, [id, n]) => sum + ITEMS[id].sell * n, 0)
  return {
    who: c.id,
    items,
    coins: Math.max(10, Math.round((value * (1.35 + rng() * 0.3)) / 5) * 5),
    xp: Math.max(4, Math.round(value / 6)),
    credits: orderCredits(value),
  }
}

/** Freie Plätze mit neuen Kunden besetzen. all = auch Wartezeiten ignorieren (neuer Morgen). */
export function refreshOrders(state, all = false) {
  const o = state.orders
  if (!o) return false
  const want = orderSlots(levelOfState(state))
  let changed = false
  while (o.slots.length < want) {
    o.slots.push({ wait: 0 })
    changed = true
  }
  const now = absMinute(state)
  o.slots.forEach((s, k) => {
    if (s.items || (!all && s.wait > now)) return
    const busy = new Set(o.slots.filter((x) => x.items).map((x) => x.who))
    const rng = createRng((state.seed ^ Math.imul(o.next, 0x9e3779b1)) >>> 0)
    o.slots[k] = { id: o.next++, ...generateOrder(state, rng, busy) }
    changed = true
  })
  return changed
}

export function createOrders(state) {
  state.orders = { slots: [], next: 1 }
  refreshOrders(state, true)
  return state.orders
}

export const canDeliver = (state, order) =>
  !!order?.items && order.items.every(([id, n]) => countItem(state.inventory, id) >= n)

/** Auftrag erfüllen: Waren abgeben, Taler + XP gutschreiben. Credits zahlt der Store (Tageslimit). */
export function deliverOrder(state, k) {
  const order = state.orders?.slots[k]
  if (!order?.items) return fail('Kein Auftrag an diesem Platz')
  if (!canDeliver(state, order)) return fail('Es fehlen noch Waren für diesen Auftrag')
  for (const [id, n] of order.items) removeItem(state.inventory, id, n)
  state.coins += order.coins
  state.stats.coinsEarned += order.coins
  state.stats.sold += order.items.reduce((sum, [, n]) => sum + n, 0)
  state.stats.orders = (state.stats.orders ?? 0) + 1
  state.orders.slots[k] = { wait: absMinute(state) + ORDERS.deliverWait }
  const events = []
  trackProgress(state, 'sell', order.coins, events)
  trackProgress(state, 'order', 1, events)
  gainXp(state, order.xp, events)
  return { ok: true, order, events }
}

/** Auftrag ablehnen: Der Platz bleibt eine Weile leer. */
export function discardOrder(state, k) {
  const order = state.orders?.slots[k]
  if (!order?.items) return fail('Kein Auftrag an diesem Platz')
  state.orders.slots[k] = { wait: absMinute(state) + ORDERS.discardWait }
  return { ok: true, order }
}

/** Spielstand prüfen: kaputte Aufträge werden zu wartenden Plätzen. */
export function sanitizeOrders(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.slots)) return null
  const int = (v, d, min, max) =>
    Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.floor(Number(v)))) : d
  const slots = raw.slots.slice(0, ORDERS.maxSlots).map((o) => {
    const ok =
      o &&
      typeof o === 'object' &&
      CUSTOMER_BY_ID[o.who] &&
      Array.isArray(o.items) &&
      o.items.length > 0 &&
      o.items.every((it) => Array.isArray(it) && ITEMS[it[0]] && Number(it[1]) >= 1)
    if (!ok) return { wait: int(o?.wait, 0, 0, Number.MAX_SAFE_INTEGER) }
    return {
      id: int(o.id, 0, 0, Number.MAX_SAFE_INTEGER),
      who: o.who,
      items: o.items.map(([id, n]) => [id, int(n, 1, 1, 99)]),
      coins: int(o.coins, 10, 0, 100000),
      xp: int(o.xp, 4, 0, 10000),
      credits: int(o.credits, CREDITS.orderMin, 0, CREDITS.orderMax),
    }
  })
  return { slots, next: int(raw.next, 1, 1, Number.MAX_SAFE_INTEGER) }
}
