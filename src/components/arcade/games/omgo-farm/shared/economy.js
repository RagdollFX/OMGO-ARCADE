// Wirtschaft: Shop, Verkauf, Gebäude, Grundstücke, Tiere und Werkzeug-Upgrades.
// Kosten sind { coins, wood, stone } – Holz und Stein kommen aus dem Inventar.
// minLevel: ab diesem Farm-Level kaufbar/baubar (levels.js, Übersicht in unlocks.js).
// Die Farm-Währung (Taler) ist unabhängig von den globalen Arcade-Credits.
import { TOOL_LEVELS } from './config.js'
import { CROPS } from './crops.js'
import { ITEMS } from './items.js'
import { addItem, countItem, removeItem, spaceFor } from './inventory.js'
import { REGION_BY_ID } from './world.js'
import { ANIMALS, addAnimal, homesWithRoom } from './animals.js'
import { trackProgress } from './goals.js'
import { MACHINES } from './processing.js'
import { levelOfState } from './levels.js'
import { HELPERS, QUARRY_LIMITS, isQuarry, quarriesOwned, quarryLimit } from './helperInfo.js'

export const SHOP_TABS = [
  { id: 'orders', name: 'Aufträge', icon: 'mdi-clipboard-text-outline' },
  { id: 'seeds', name: 'Saatgut', icon: 'mdi-sprout' },
  { id: 'animals', name: 'Tiere', icon: 'mdi-cow' },
  { id: 'decor', name: 'Deko', icon: 'mdi-flower' },
  { id: 'tools', name: 'Werkzeuge', icon: 'mdi-hammer-wrench' },
  { id: 'sell', name: 'Verkaufen', icon: 'mdi-cash-multiple' },
]

export const SHOP_ITEMS = {
  seeds: [
    ...Object.values(CROPS).map((c) => ({ id: `seed-${c.id}`, minLevel: c.minLevel })),
    ...['pine', 'birch', 'oak', 'cherry', 'apple'].map((k) => ({
      id: `sapling-${k}`,
      minLevel: 1,
    })),
    { id: 'hay', minLevel: 1 },
  ],
  decor: ['fence', 'path', 'crate', 'barrel', 'planter', 'bench', 'scarecrow', 'lantern'].map(
    (id) => ({ id, minLevel: 1 }),
  ),
}

export const BUILDINGS = {
  coop: {
    minLevel: 3,
    cost: { coins: 900, wood: 40, stone: 10 },
    desc: 'Ein gemütlicher Stall für bis zu 6 Hühner. Hühner legen jeden Tag ein Ei, wenn du sie fütterst.',
  },
  barn: {
    minLevel: 6,
    cost: { coins: 2400, wood: 80, stone: 35 },
    desc: 'Platz für bis zu 6 Kühe und Schafe. Kühe geben Milch, Schafe alle zwei Tage Wolle.',
  },
  well: {
    minLevel: 2,
    cost: { coins: 450, stone: 25 },
    desc: 'Fülle deine Gießkanne direkt neben den Feldern auf.',
  },
  shed: {
    minLevel: 4,
    cost: { coins: 1200, wood: 60, stone: 20 },
    desc: 'Erweitert dein Inventar um 9 Plätze.',
  },
  greenhouse: {
    minLevel: 9,
    cost: { coins: 3500, wood: 40, stone: 60 },
    desc: 'Bewässert alle Beete im Umkreis von 3 Feldern jede Nacht automatisch.',
  },
}

export const TOOL_UPGRADES = {
  can: {
    name: 'Gießkanne',
    levels: [null, { coins: 600, stone: 15 }, { coins: 2000, stone: 40 }],
    info: ['24 Füllungen, 1 Feld', '45 Füllungen, 3 Felder in Reihe', '80 Füllungen, 3×3 Felder'],
  },
  hoe: {
    name: 'Hacke',
    levels: [null, { coins: 500, wood: 15, stone: 10 }, { coins: 1800, wood: 30, stone: 30 }],
    info: ['1 Feld', '3 Felder in Reihe', '3×3 Felder'],
  },
  axe: {
    name: 'Axt',
    levels: [null, { coins: 500, stone: 20 }, { coins: 1600, stone: 45 }],
    info: ['Normale Kraft', 'Doppelte Kraft', 'Dreifache Kraft'],
  },
  pickaxe: {
    name: 'Spitzhacke',
    levels: [null, { coins: 500, wood: 20 }, { coins: 1600, wood: 45 }],
    info: ['Normale Kraft', 'Doppelte Kraft', 'Dreifache Kraft'],
  },
}

const fail = (error) => ({ ok: false, error })

export function canPay(state, cost = {}) {
  return (
    state.coins >= (cost.coins ?? 0) &&
    countItem(state.inventory, 'wood') >= (cost.wood ?? 0) &&
    countItem(state.inventory, 'stone') >= (cost.stone ?? 0)
  )
}

export function missingFor(state, cost = {}) {
  const out = []
  if (state.coins < (cost.coins ?? 0))
    out.push(`${(cost.coins - state.coins).toLocaleString('de-DE')} Taler`)
  const w = (cost.wood ?? 0) - countItem(state.inventory, 'wood')
  const s = (cost.stone ?? 0) - countItem(state.inventory, 'stone')
  if (w > 0) out.push(`${w} Holz`)
  if (s > 0) out.push(`${s} Stein`)
  return out
}

export function pay(state, cost = {}) {
  if (!canPay(state, cost)) return false
  state.coins -= cost.coins ?? 0
  if (cost.wood) removeItem(state.inventory, 'wood', cost.wood)
  if (cost.stone) removeItem(state.inventory, 'stone', cost.stone)
  return true
}

export const isAvailable = (state, entry) => levelOfState(state) >= (entry?.minLevel ?? 1)
const levelFail = (entry) => fail(`Ab Farm-Level ${entry.minLevel} verfügbar`)

export function buyItem(state, id, qty = 1) {
  const it = ITEMS[id]
  if (!it?.price) return fail('Nicht im Angebot')
  qty = Math.max(1, Math.floor(qty))
  const total = it.price * qty
  if (state.coins < total) return fail('Nicht genug Taler')
  if (spaceFor(state.inventory, id) < qty) return fail('Kein Platz im Inventar')
  state.coins -= total
  addItem(state.inventory, id, qty)
  return { ok: true, total }
}

/** Gegenstände aus Slot `index` verkaufen. */
export function sellSlot(state, index, qty = null) {
  const s = state.inventory.slots[index]
  const it = s ? ITEMS[s.id] : null
  if (!it?.sell || it.cat === 'tool') return fail('Nicht verkäuflich')
  const n = Math.min(s.n, qty ?? s.n)
  const total = it.sell * n
  removeItem(state.inventory, s.id, n, index)
  state.coins += total
  state.stats.coinsEarned += total
  state.stats.sold += n
  const events = trackProgress(state, 'sell', total, [])
  return { ok: true, total, n, events }
}

/** Alle Ernte- und Tierprodukte auf einmal verkaufen ("Alles verkaufen"). */
export function sellAllProduce(state) {
  let total = 0
  let n = 0
  const events = []
  state.inventory.slots.forEach((s, i) => {
    if (s && ['produce', 'animal', 'forage', 'artisan'].includes(ITEMS[s.id]?.cat)) {
      const r = sellSlot(state, i)
      if (r.ok) {
        total += r.total
        n += r.n
        events.push(...r.events)
      }
    }
  })
  return { ok: n > 0, total, n, events }
}

export function upgradeTool(state, tool) {
  const up = TOOL_UPGRADES[tool]
  const lvl = state.tools[tool]
  const cost = up?.levels[lvl]
  if (!cost) return fail('Schon auf höchster Stufe')
  if (!pay(state, cost)) return fail(`Es fehlen ${missingFor(state, cost).join(', ')}`)
  state.tools[tool] = lvl + 1
  if (tool === 'can') state.tools.water = TOOL_LEVELS.can[lvl].capacity
  return { ok: true, level: lvl + 1 }
}

export function buyExpansion(state, regionId) {
  const r = REGION_BY_ID[regionId]
  if (!r?.cost || state.regions[regionId]) return fail('Schon gekauft')
  if (!isAvailable(state, r)) return levelFail(r)
  if (state.coins < r.cost) return fail('Nicht genug Taler')
  state.coins -= r.cost
  state.regions[regionId] = true
  state.stats.expansions = (state.stats.expansions ?? 0) + 1
  return { ok: true }
}

export function buyAnimal(state, kind, name) {
  const def = ANIMALS[kind]
  if (!def) return fail('Unbekanntes Tier')
  if (!homesWithRoom(state, kind).length)
    return fail(
      `Kein Platz – baue zuerst ${def.home === 'coop' ? 'einen Hühnerstall' : 'eine Scheune'} (oder er ist voll).`,
    )
  if (state.coins < def.price) return fail('Nicht genug Taler')
  const res = addAnimal(state, kind, name)
  if (!res.ok) return res
  state.coins -= def.price
  state.stats.animalsBought = (state.stats.animalsBought ?? 0) + 1
  return res
}

/** Gerät in der Werkstatt kaufen (landet im Inventar und wird wie Deko platziert). */
export function buyMachine(state, type) {
  const mc = MACHINES[type]
  if (!mc) return fail('Unbekanntes Gerät')
  if (!isAvailable(state, mc)) return levelFail(mc)
  if (spaceFor(state.inventory, type) < 1) return fail('Kein Platz im Inventar')
  if (!pay(state, mc.cost)) return fail(`Es fehlen ${missingFor(state, mc.cost).join(', ')}`)
  addItem(state.inventory, type, 1)
  return { ok: true }
}

/** Hofhelfer in der Werkstatt kaufen (Sprinkler, Futtertrog, Sammelkiste, Erntehelfer) */
export function buyHelper(state, type) {
  const h = HELPERS[type]
  if (!h) return fail('Unbekannter Hofhelfer')
  if (h.upgradeOf) return fail('Diese Stufe entsteht durch Ausbau am aufgestellten Steinbruch')
  if (!isAvailable(state, h)) return levelFail(h)
  if (isQuarry(type) && quarriesOwned(state) >= quarryLimit(levelOfState(state))) {
    const more = QUARRY_LIMITS.find(([, k]) => k > quarriesOwned(state))
    return fail(
      more
        ? `Mehr Steinbrüche ab Farm-Level ${more[0]}`
        : 'Du hast schon die höchste Zahl an Steinbrüchen',
    )
  }
  if (spaceFor(state.inventory, type) < 1) return fail('Kein Platz im Inventar')
  if (!pay(state, h.cost)) return fail(`Es fehlen ${missingFor(state, h.cost).join(', ')}`)
  addItem(state.inventory, type, 1)
  return { ok: true }
}

/** Darf das Gebäude gebaut werden? (jedes Gebäude einmal) */
export function buildingStatus(state, type) {
  const b = BUILDINGS[type]
  if (!b) return { ok: false, error: 'Unbekannt' }
  if (state.objects.some((o) => o.type === type))
    return { ok: false, built: true, error: 'Bereits gebaut' }
  if (!isAvailable(state, b))
    return { ok: false, locked: true, error: `Ab Farm-Level ${b.minLevel} verfügbar` }
  if (!canPay(state, b.cost))
    return { ok: false, error: `Es fehlen ${missingFor(state, b.cost).join(', ')}` }
  return { ok: true }
}
