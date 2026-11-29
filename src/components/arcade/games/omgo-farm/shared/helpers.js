// Hofhelfer: Automatisierung für das mittlere und späte Spiel (nach dem Vorbild von Stardew Valley und
// Hay Day). Hofhelfer kauft man in der Werkstatt, sie liegen wie Geräte im Inventar und werden auf ein
// freies Feld gestellt (Weltobjekt mit kind 'helper').
//
//   Sprinkler (3 Stufen)  gießt jeden Morgen die Beete in seiner Reichweite (Plus · 3×3 · 5×5)
//   Futtertrog            mit Heu/Weizen befüllen – füttert über Nacht alle Tiere, die noch hungrig sind
//   Sammelkiste           sammelt morgens alle fertigen Tierprodukte ein – mit [E] leeren
//   Erntehelfer           erntet morgens reife Pflanzen im 5×5-Umkreis in seinen Korb – mit [E] leeren
//
// Gespeicherter Zustand am Objekt: o.feed (Futtertrog: Portionen), o.store ({ itemId: n }) und o.xp
// (noch nicht ausgezahlte Erfahrung) bei Sammelkiste/Erntehelfer. XP, Statistik der Tierprodukte und
// Tagesaufgaben zählen beim Leeren – dann ist es die Arbeit des aktuellen Tages.
import { OBJECTS } from './objects.js'
import { CROPS, isRipe } from './crops.js'
import { ITEMS, isFeed } from './items.js'
import { ANIMALS } from './animals.js'
import { addItem, countItem, removeItem, spaceFor } from './inventory.js'
import { gainXp } from './levels.js'
import { trackProgress } from './goals.js'
import { tileIndex, inBounds } from './world.js'
import { HELPERS } from './helperInfo.js'

export { HELPERS }

export const isHelper = (type) => OBJECTS[type]?.kind === 'helper'
const helpersOf = (state, type) => state.objects.filter((o) => o.type === type)
const stored = (o) => Object.values(o.store ?? {}).reduce((sum, n) => sum + n, 0)
export const helperStored = stored

/** Felder, die ein Sprinkler bzw. Erntehelfer erreicht (ohne sein eigenes Feld) */
export function helperTiles(o) {
  const h = HELPERS[o.type]
  if (!h) return []
  const out = []
  if (h.area === 'plus') {
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      out.push([o.i + di, o.j + dj])
  } else if (h.radius) {
    for (let di = -h.radius; di <= h.radius; di++)
      for (let dj = -h.radius; dj <= h.radius; dj++) if (di || dj) out.push([o.i + di, o.j + dj])
  }
  return out.filter(([i, j]) => inBounds(i, j))
}

const isSprinkler = (type) => !!HELPERS[type]?.area

/** Morgens: Sprinkler gießen ihre Beete. Gibt die Anzahl neu bewässerter Beete zurück. */
export function sprinklersWater(state) {
  let n = 0
  for (const o of state.objects) {
    if (!isSprinkler(o.type)) continue
    n += waterAround(state, o)
  }
  return n
}
/** Ein Sprinkler gießt (auch direkt beim Aufstellen). */
export function waterAround(state, o) {
  let n = 0
  for (const [i, j] of helperTiles(o)) {
    const s = state.soil[tileIndex(i, j)]
    if (s && !s.w) {
      s.w = 1
      n++
    }
  }
  return n
}

/** Nachts (vor dem Tier-Tageswechsel): Futtertröge füttern hungrige Tiere. Gibt die Anzahl zurück. */
export function troughsFeed(state) {
  const troughs = helpersOf(state, 'trough').filter((o) => (o.feed ?? 0) > 0)
  let fed = 0
  for (const a of state.animals) {
    if (a.fed) continue
    const t = troughs.find((o) => o.feed > 0)
    if (!t) break
    t.feed -= 1
    a.fed = true
    a.love = Math.min(100, a.love + 1)
    fed++
  }
  return fed
}

/** Futtertrog mit Heu/Weizen aus dem Inventar befüllen (Heu zuerst, ausgewähltes Futter bevorzugt). */
export function fillTrough(state, o, slot = -1) {
  const cap = HELPERS.trough.capacity
  const room = cap - (o.feed ?? 0)
  if (room <= 0) return { ok: false, error: 'Der Futtertrog ist voll.' }
  const sel = state.inventory.slots[slot]
  const order = [
    ...new Set([sel && isFeed(sel.id) ? sel.id : null, 'hay', 'wheat'].filter(Boolean)),
  ]
  let added = 0
  for (const id of order) {
    const take = Math.min(room - added, countItem(state.inventory, id))
    if (take <= 0) continue
    removeItem(state.inventory, id, take)
    added += take
  }
  if (!added)
    return { ok: false, error: 'Kein Futter dabei – Heu gibt es im Shop, Weizen geht auch.' }
  o.feed = (o.feed ?? 0) + added
  return { ok: true, added, feed: o.feed }
}

function putIn(o, id, n, xp) {
  const cap = HELPERS[o.type].capacity
  const room = cap - stored(o)
  const k = Math.min(n, room)
  if (k <= 0) return 0
  o.store ??= {}
  o.store[id] = (o.store[id] ?? 0) + k
  o.xp = (o.xp ?? 0) + Math.round((xp * k) / n)
  return k
}

/** Morgens: Sammelkisten nehmen alle fertigen Tierprodukte auf. Gibt die Anzahl der Produkte zurück. */
export function collectorsGather(state, rng = Math.random) {
  const boxes = helpersOf(state, 'collector')
  if (!boxes.length) return 0
  let n = 0
  for (const a of state.animals) {
    if (!a.product) continue
    const id = ANIMALS[a.kind]?.product
    if (!id) continue
    const k = a.love >= 60 && rng() < 0.3 ? 2 : 1
    const box = boxes.find((o) => stored(o) + k <= HELPERS.collector.capacity)
    if (!box) break
    putIn(box, id, k, 3 * k)
    a.product = false
    n += k
  }
  return n
}

/** Morgens: Erntehelfer ernten reife Pflanzen in ihrer Reichweite. Gibt die Anzahl der Stück zurück. */
export function harvestersGather(state, rng = Math.random) {
  let total = 0
  for (const o of helpersOf(state, 'harvester')) {
    for (const [i, j] of helperTiles(o)) {
      const s = state.soil[tileIndex(i, j)]
      if (!s?.crop || !isRipe(s.crop.id, s.crop.g)) continue
      const c = CROPS[s.crop.id]
      const n = c.yield[0] + Math.floor(rng() * (c.yield[1] - c.yield[0] + 1))
      if (stored(o) + n > HELPERS.harvester.capacity) break
      putIn(o, c.id, n, c.xp ?? 1)
      if (c.regrow) {
        s.crop.g = c.days - c.regrow
        s.crop.h += 1
      } else s.crop = null
      state.stats.harvested += n
      state.stats.crops[c.id] = (state.stats.crops[c.id] ?? 0) + n
      total += n
    }
  }
  return total
}

/** Sammelkiste/Erntehelfer leeren: so viel ins Inventar, wie passt. XP und Aufgaben zählen jetzt. */
export function emptyHelper(state, o) {
  const total = stored(o)
  if (!total) return { ok: false, error: `${OBJECTS[o.type].name} ist leer.` }
  const got = []
  for (const [id, n] of Object.entries(o.store)) {
    const k = Math.min(n, spaceFor(state.inventory, id))
    if (k <= 0) continue
    addItem(state.inventory, id, k)
    o.store[id] -= k
    if (!o.store[id]) delete o.store[id]
    got.push([id, k])
  }
  if (!got.length) return { ok: false, error: 'Inventar voll!' }
  const moved = got.reduce((sum, [, k]) => sum + k, 0)
  const xp = Math.round(((o.xp ?? 0) * moved) / total)
  o.xp = Math.max(0, (o.xp ?? 0) - xp)
  const events = []
  const animal = got.filter(([id]) => ITEMS[id]?.cat === 'animal').reduce((s, [, k]) => s + k, 0)
  const produce = moved - animal
  if (animal) {
    state.stats.products = (state.stats.products ?? 0) + animal
    trackProgress(state, 'collect', animal, events)
  }
  if (produce) trackProgress(state, 'harvest', produce, events)
  gainXp(state, xp, events)
  return { ok: true, items: got, left: stored(o), events }
}

/** Beschriftung für [E] und Mauszeiger */
export function helperLabel(state, o) {
  const name = OBJECTS[o.type].name
  if (o.type === 'trough') return `${name}: ${o.feed ?? 0}/${HELPERS.trough.capacity} Futter`
  if (o.type === 'collector' || o.type === 'harvester') {
    const n = stored(o)
    return n ? `${name} leeren (${n} Waren)` : `${name} – noch leer`
  }
  const n = helperTiles(o).filter(([i, j]) => state.soil[tileIndex(i, j)]).length
  return `${name} – gießt jeden Morgen ${n} ${n === 1 ? 'Beet' : 'Beete'}`
}

/** Darf der Helfer mit der Spitzhacke aufgehoben werden? (Futter geht zurück ins Inventar) */
export function helperPickupBlock(state, o) {
  if ((o.type === 'collector' || o.type === 'harvester') && stored(o))
    return `${OBJECTS[o.type].name} ist noch gefüllt – erst mit [E] leeren`
  if (o.type === 'trough' && (o.feed ?? 0) > 0) {
    const room = spaceFor(state.inventory, 'hay')
    if (room < o.feed) return 'Kein Platz im Inventar für das Futter im Trog'
  }
  return null
}
