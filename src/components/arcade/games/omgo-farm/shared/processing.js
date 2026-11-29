// Weiterverarbeitung: Geräte (Einmachkessel, Käsepresse, Mühle, Steinofen, Webstuhl, Ölpresse) machen aus
// Ernte- und Tierprodukten wertvollere Hofprodukte. Man legt Zutaten für 1–5 Portionen ein, das Gerät
// arbeitet über Nacht (Dauer in Nächten) und am Morgen holt man die Ware ab.
//
// Ein Gerät ist ein Weltobjekt (kind 'machine') mit optionalem Auftrag o.job = { r, n, d }:
//   r Rezept-ID · n Portionen · d verbleibende Nächte (0 = fertig zum Abholen)
import { addItem, countItem, removeItem, spaceFor } from './inventory.js'
import { trackProgress } from './goals.js'
import { gainXp } from './levels.js'

export const MAX_BATCH = 5

export const RECIPES = {
  jam: {
    machine: 'kettle',
    name: 'Erdbeermarmelade',
    in: [['strawberry', 3]],
    out: 'jam',
    nights: 1,
    xp: 4,
  },
  sauce: {
    machine: 'kettle',
    name: 'Tomatensoße',
    in: [['tomato', 3]],
    out: 'sauce',
    nights: 1,
    xp: 4,
  },
  cheese: {
    machine: 'cheesepress',
    name: 'Käse',
    in: [['milk', 1]],
    out: 'cheese',
    nights: 1,
    xp: 5,
  },
  flour: { machine: 'mill', name: 'Mehl', in: [['wheat', 3]], out: 'flour', nights: 1, xp: 2 },
  bread: {
    machine: 'oven',
    name: 'Bauernbrot',
    in: [
      ['flour', 1],
      ['egg', 1],
    ],
    out: 'bread',
    nights: 1,
    xp: 6,
  },
  pie: {
    machine: 'oven',
    name: 'Kürbiskuchen',
    in: [
      ['pumpkin', 1],
      ['flour', 1],
      ['egg', 1],
    ],
    out: 'pie',
    nights: 2,
    xp: 12,
  },
  cloth: { machine: 'loom', name: 'Wollstoff', in: [['wool', 2]], out: 'cloth', nights: 1, xp: 8 },
  oil: {
    machine: 'oilpress',
    name: 'Sonnenblumenöl',
    in: [['sunflower', 3]],
    out: 'oil',
    nights: 1,
    xp: 6,
  },
}

/** Geräte: Kosten (Werkstatt im Bau-Menü), Freischalt-Level und Beschreibung */
export const MACHINES = {
  kettle: {
    minLevel: 3,
    cost: { coins: 600, wood: 10, stone: 15 },
    desc: 'Kocht Erdbeeren zu Marmelade und Tomaten zu Soße ein.',
  },
  mill: {
    minLevel: 4,
    cost: { coins: 900, wood: 35, stone: 20 },
    desc: 'Mahlt Weizen zu feinem Mehl – Grundlage für Brot und Kuchen.',
  },
  cheesepress: {
    minLevel: 7,
    cost: { coins: 1400, wood: 30, stone: 10 },
    desc: 'Presst aus frischer Milch würzigen Käse.',
  },
  oilpress: {
    minLevel: 5,
    cost: { coins: 1200, wood: 25, stone: 25 },
    desc: 'Presst Sonnenblumenkerne zu goldenem Öl.',
  },
  oven: {
    minLevel: 5,
    cost: { coins: 1600, wood: 15, stone: 45 },
    desc: 'Backt Bauernbrot und Kürbiskuchen.',
  },
  loom: {
    minLevel: 8,
    cost: { coins: 1800, wood: 50, stone: 0 },
    desc: 'Webt aus Wolle weichen Stoff.',
  },
}

export const recipesFor = (machine) =>
  Object.entries(RECIPES)
    .filter(([, r]) => r.machine === machine)
    .map(([id, r]) => ({ id, ...r }))

/** Wie viele Portionen eines Rezepts erlauben die Zutaten im Inventar? */
export function maxBatches(state, recipeId) {
  const r = RECIPES[recipeId]
  if (!r) return 0
  let n = MAX_BATCH
  for (const [id, k] of r.in) n = Math.min(n, Math.floor(countItem(state.inventory, id) / k))
  return Math.max(0, n)
}

export const jobReady = (o) => !!o?.job && o.job.d <= 0
const objectOf = (state, uid) => state.objects.find((o) => o.uid === uid)

const fail = (error) => ({ ok: false, error })

/** Auftrag starten: Zutaten aus dem Inventar nehmen. */
export function startJob(state, uid, recipeId, n = 1) {
  const o = objectOf(state, uid)
  const r = RECIPES[recipeId]
  if (!o || !r || o.type !== r.machine) return fail('Falsches Gerät')
  if (o.job) return fail('Das Gerät arbeitet schon')
  n = Math.max(1, Math.min(MAX_BATCH, Math.floor(n)))
  if (maxBatches(state, recipeId) < n) return fail('Nicht genug Zutaten')
  for (const [id, k] of r.in) removeItem(state.inventory, id, k * n)
  o.job = { r: recipeId, n, d: r.nights }
  state.stats.jobs = (state.stats.jobs ?? 0) + 1
  return { ok: true, events: [{ type: 'job', uid, i: o.i, j: o.j }] }
}

/** Fertige Ware abholen. */
export function collectJob(state, uid) {
  const o = objectOf(state, uid)
  if (!jobReady(o)) return fail('Noch nicht fertig')
  const r = RECIPES[o.job.r]
  const n = o.job.n
  if (spaceFor(state.inventory, r.out) < n) return fail('Inventar voll!')
  addItem(state.inventory, r.out, n)
  o.job = null
  state.stats.crafted = (state.stats.crafted ?? 0) + n
  const at = { i: o.i, j: o.j }
  const events = [
    { type: 'crafted', item: r.out, n, uid, ...at },
    { type: 'gain', items: [[r.out, n]], ...at },
  ]
  trackProgress(state, 'craft', n, events)
  gainXp(state, (r.xp ?? 3) * n, events)
  return { ok: true, events, item: r.out, n }
}

/** Abbrechen: Zutaten zurück (nur solange noch nicht fertig). */
export function cancelJob(state, uid) {
  const o = objectOf(state, uid)
  if (!o?.job || jobReady(o)) return fail('Nichts abzubrechen')
  const r = RECIPES[o.job.r]
  for (const [id, k] of r.in)
    if (spaceFor(state.inventory, id) < k * o.job.n) return fail('Kein Platz für die Zutaten')
  for (const [id, k] of r.in) addItem(state.inventory, id, k * o.job.n)
  o.job = null
  return { ok: true }
}

/** Tageswechsel: alle Geräte arbeiten eine Nacht. */
export function machinesNewDay(state) {
  for (const o of state.objects) if (o.job && o.job.d > 0) o.job.d -= 1
}
