// Tiere: Daten und Tageslogik (Füttern, Streicheln, Produkte). Bewegung/Verhalten läuft im Client
// (client/animals.js) – gespeichert werden nur Identität, Zuneigung und Tagesstatus.
//
// Ablauf: Ein gefüttertes Tier legt über Nacht sein Produkt bereit (Schafe alle 2 Tage).
// Zuneigung (love 0…100) steigt durch Füttern und Streicheln und gibt ab 60 manchmal ein Extra-Produkt.
import { OBJECTS } from './objects.js'
import { addItem, removeItem, spaceFor } from './inventory.js'
import { isFeed } from './items.js'

export const ANIMALS = {
  chicken: {
    id: 'chicken',
    name: 'Huhn',
    plural: 'Hühner',
    home: 'coop',
    price: 350,
    product: 'egg',
    every: 1,
    sound: 'cluck',
  },
  cow: {
    id: 'cow',
    name: 'Kuh',
    plural: 'Kühe',
    home: 'barn',
    price: 1100,
    product: 'milk',
    every: 1,
    sound: 'moo',
  },
  sheep: {
    id: 'sheep',
    name: 'Schaf',
    plural: 'Schafe',
    home: 'barn',
    price: 850,
    product: 'wool',
    every: 2,
    sound: 'baa',
  },
}

const NAMES = {
  chicken: ['Henni', 'Pünktchen', 'Krümel', 'Goldi', 'Flocke', 'Pipa', 'Nugget', 'Erbse'],
  cow: ['Berta', 'Muhriel', 'Klara', 'Milka', 'Rosi', 'Lotte'],
  sheep: ['Wolke', 'Bällchen', 'Flauschi', 'Lämmi', 'Watte', 'Shaun'],
}

export const animalsOf = (state, homeUid) => state.animals.filter((a) => a.home === homeUid)

/** Gebäude, in denen noch Platz für diese Tierart ist. */
export function homesWithRoom(state, kind) {
  return state.objects.filter((o) => {
    const cfg = OBJECTS[o.type]?.animals
    return cfg?.kinds.includes(kind) && animalsOf(state, o.uid).length < cfg.capacity
  })
}

export function suggestName(state, kind, rng = Math.random) {
  const used = new Set(state.animals.map((a) => a.name))
  const free = NAMES[kind].filter((n) => !used.has(n))
  const list = free.length ? free : NAMES[kind]
  return list[Math.floor(rng() * list.length)] + (free.length ? '' : ` ${state.animals.length + 1}`)
}

/** Tier kaufen (Taler werden in economy.js geprüft/abgebucht). */
export function addAnimal(state, kind, name) {
  const home = homesWithRoom(state, kind)[0]
  if (!home)
    return {
      ok: false,
      error: `Kein Platz – baue zuerst ${kind === 'chicken' ? 'einen Hühnerstall' : 'eine Scheune'}.`,
    }
  const a = {
    id: state.nextUid++,
    kind,
    name: String(name || suggestName(state, kind)).slice(0, 16),
    home: home.uid,
    love: 10,
    fed: false,
    petted: false,
    product: false,
    wait: 0,
    v: state.animals.length % 2,
  }
  state.animals.push(a)
  return { ok: true, animal: a }
}

export function feedAnimal(state, animal, slot = -1) {
  if (animal.fed) return { ok: false, error: `${animal.name} ist schon satt.` }
  const inv = state.inventory
  const sel = inv.slots[slot]
  const food =
    sel && isFeed(sel.id)
      ? sel.id
      : ['hay', 'wheat'].find((id) => inv.slots.some((s) => s?.id === id))
  if (!food)
    return { ok: false, error: 'Kein Futter dabei – Heu gibt es im Shop, Weizen geht auch.' }
  removeItem(inv, food, 1, sel?.id === food ? slot : -1)
  animal.fed = true
  animal.love = Math.min(100, animal.love + 3)
  return { ok: true, food }
}

export function petAnimal(state, animal) {
  if (animal.petted) return { ok: true, already: true }
  animal.petted = true
  animal.love = Math.min(100, animal.love + 5)
  state.stats.petted = (state.stats.petted ?? 0) + 1
  return { ok: true, already: false }
}

export function collectProduct(state, animal, rng = Math.random) {
  if (!animal.product) return { ok: false }
  const id = ANIMALS[animal.kind].product
  const n = animal.love >= 60 && rng() < 0.3 ? 2 : 1
  if (spaceFor(state.inventory, id) < n) return { ok: false, error: 'Inventar voll.' }
  addItem(state.inventory, id, n)
  animal.product = false
  state.stats.products = (state.stats.products ?? 0) + n
  return { ok: true, item: id, n }
}

/** Über Nacht: Produkte vorbereiten, Tagesstatus zurücksetzen. */
export function animalsNewDay(state) {
  for (const a of state.animals) {
    const def = ANIMALS[a.kind]
    if (!def) continue
    if (a.fed && !a.product) {
      a.wait += 1
      if (a.wait >= def.every) {
        a.product = true
        a.wait = 0
      }
    }
    a.fed = false
    a.petted = false
  }
}
