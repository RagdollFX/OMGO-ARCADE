// Spielmechanik von OMGO FARM ohne Darstellung: Spielstand anlegen, Ziel-Aktion bestimmen, Aktionen
// ausführen, Zeit und Tageswechsel. Aktionen liefern "events" zurück, aus denen der Client Effekte,
// Laute und Modell-Updates ableitet (Logik und Rendering bleiben getrennt).
//
// Laufzeit-Index (rt): Belegung der Felder (occ: Feld → Objekt-uid) und uid → Objekt. Wird aus dem
// Spielstand aufgebaut und bei jeder Änderung an Objekten aktuell gehalten (nicht gespeichert).
import {
  WORLD,
  TIME,
  START,
  TOOL_LEVELS,
  WEATHER_PATTERNS,
  DEBRIS,
  INVENTORY,
  SAVE_VERSION,
} from './config.js'
import { CROPS, isRipe } from './crops.js'
import { ITEMS } from './items.js'
import { OBJECTS, TREE_DAYS, isYoungTree, treeHp, youngTreeDrops } from './objects.js'
import {
  createWorld,
  tileIndex,
  inBounds,
  isUnlocked,
  isWaterTile,
  isShoreTile,
  islandInside,
  regionAt,
  W,
  H,
} from './world.js'
import { createInventory, addItem, removeItem, spaceFor, resizeInventory } from './inventory.js'
import { animalsNewDay } from './animals.js'
import { createRng } from './rng.js'
import { newDailyTasks, trackProgress } from './goals.js'
import { machinesNewDay, jobReady, collectJob, RECIPES } from './processing.js'
import { gainXp, bedsFree, bedLimit, bedCount, levelOfState } from './levels.js'
import { createOrders, refreshOrders } from './orders.js'
import {
  sprinklersWater,
  waterAround,
  troughsFeed,
  fillTrough,
  collectorsGather,
  harvestersGather,
  emptyHelper,
  helperLabel,
  helperPickupBlock,
  helperStored,
  isQuarry,
  quarriesDig,
} from './helpers.js'

export const DEFAULT_SETTINGS = {
  quality: 'high',
  master: 0.8,
  music: 0.45,
  sfx: 0.8,
  ambient: 0.7,
  dayLength: 15,
  grid: false,
}

// ---------- Spielstand ----------

export function createFarmState(seed = (Date.now() % 2147483647) | 0) {
  const world = createWorld(seed)
  const state = {
    version: SAVE_VERSION,
    seed,
    createdAt: Date.now(),
    day: 1,
    time: TIME.dayStart,
    weatherPlan: [[0, 'sunny']],
    coins: START.coins,
    player: { x: 6.5, z: 8.4, dir: 0 },
    inventory: createInventory(INVENTORY.hotbar + INVENTORY.bag),
    selected: 0,
    tools: { hoe: 1, can: 1, axe: 1, pickaxe: 1, water: TOOL_LEVELS.can[0].capacity },
    soil: world.soil,
    objects: world.objects,
    nextUid: world.nextUid,
    regions: {},
    animals: [],
    stats: {
      harvested: 0,
      coinsEarned: 0,
      sold: 0,
      watered: 0,
      tilled: 0,
      planted: 0,
      felled: 0,
      mined: 0,
      built: 0,
      decor: 0,
      animalsBought: 0,
      products: 0,
      petted: 0,
      expansions: 0,
      days: 1,
      orders: 0,
      crops: {},
    },
    xp: 0,
    orders: null,
    goals: { done: [], daily: null },
    unlocks: {},
    edgeObjects: true, // Waldrand liegt als echte Objekte im Spielstand
  }
  for (const [id, n] of START.items) addItem(state.inventory, id, n)
  state.goals.daily = newDailyTasks(state, createRng(seed + 1))
  createOrders(state)
  return state
}

// ---------- Laufzeit-Index ----------

export function createRuntime(state) {
  const rt = { occ: new Int32Array(W * H).fill(0), byUid: new Map(), version: 0 }
  rebuildRuntime(state, rt)
  return rt
}

export function rebuildRuntime(state, rt) {
  rt.occ.fill(0)
  rt.byUid.clear()
  for (const o of state.objects) {
    rt.byUid.set(o.uid, o)
    const [w, d] = OBJECTS[o.type]?.size ?? [1, 1]
    for (let i = o.i; i < o.i + w; i++)
      for (let j = o.j; j < o.j + d; j++) if (inBounds(i, j)) rt.occ[tileIndex(i, j)] = o.uid
  }
  rt.version++
}

export const objectAt = (rt, i, j) =>
  inBounds(i, j) ? (rt.byUid.get(rt.occ[tileIndex(i, j)]) ?? null) : null
export const soilAt = (state, i, j) =>
  inBounds(i, j) ? (state.soil[tileIndex(i, j)] ?? null) : null

function removeObject(state, rt, obj) {
  const k = state.objects.indexOf(obj)
  if (k >= 0) state.objects.splice(k, 1)
  rebuildRuntime(state, rt)
}

function addObject(state, rt, type, i, j, v = 0, rot = 0) {
  const def = OBJECTS[type]
  const o = { uid: state.nextUid++, type, i, j, v: v % (def.variants ?? 1), rot, hp: def.hp ?? 0 }
  state.objects.push(o)
  rebuildRuntime(state, rt)
  return o
}

/** Bodenobjekte, die beim Hacken/Bauen einfach verschwinden */
const clearable = (o) => o && ['weed', 'flower'].includes(OBJECTS[o.type].kind)

/** Darf hier ein Setzling hin? Auch auf freie Felder des Waldrands (außerhalb der Grundstücke). */
export function canPlantTree(state, rt, i, j) {
  if (!inBounds(i, j) || isShoreTile(i, j) || isWaterTile(i, j) || soilAt(state, i, j)) return false
  const region = regionAt(i, j)
  if (region ? !isUnlocked(state, i, j) : !islandInside(i + 0.5, j + 0.5)) return false
  const o = objectAt(rt, i, j)
  return !o || clearable(o)
}

// ---------- Zeit & Wetter ----------

export function weatherAt(state, minute = state.time) {
  let w = state.weatherPlan?.[0]?.[1] ?? 'sunny'
  for (const [at, kind] of state.weatherPlan ?? []) if (minute >= at) w = kind
  return w
}

export function rollWeatherPlan(rng) {
  const total = WEATHER_PATTERNS.reduce((s, p) => s + p.weight, 0)
  let r = rng() * total
  for (const p of WEATHER_PATTERNS) {
    r -= p.weight
    if (r < 0) return p.plan.map(([a, k]) => [a, k])
  }
  return [[0, 'sunny']]
}

/** Alle Beete bewässern (Regen). */
export function rainWaterAll(state) {
  for (const s of Object.values(state.soil)) s.w = 1
}

/**
 * Spielzeit vorrücken (Minuten). Gibt { rainStarted, weatherChanged, exhausted, ordersChanged } zurück.
 * exhausted: 2:00 erreicht – der Client schickt den Farmer ins Bett.
 */
export function tickTime(state, minutes) {
  const before = weatherAt(state)
  state.time = Math.min(TIME.dayEnd, state.time + minutes)
  const after = weatherAt(state)
  const out = {
    weatherChanged: before !== after,
    rainStarted: before !== 'rain' && after === 'rain',
    exhausted: state.time >= TIME.dayEnd,
    ordersChanged: refreshOrders(state), // neue Kunden am Auftragsbrett
  }
  if (out.rainStarted) rainWaterAll(state)
  return out
}

/** Gewächshäuser bewässern Pflanzen in ihrem Umkreis automatisch. */
export function greenhouseCovers(state, i, j) {
  for (const o of state.objects) {
    const r = OBJECTS[o.type]?.waterRadius
    if (!r) continue
    const [w, d] = OBJECTS[o.type].size
    const cx = o.i + w / 2
    const cz = o.j + d / 2
    const dx = Math.max(Math.abs(i + 0.5 - cx) - w / 2, 0)
    const dz = Math.max(Math.abs(j + 0.5 - cz) - d / 2, 0)
    if (Math.hypot(dx, dz) <= r) return true
  }
  return false
}

/** Tageswechsel (Schlafen): Wachstum, Tiere, Wetter, neues Unkraut, Tagesaufgaben, Aufträge. */
export function advanceDay(state, rt, rng = createRng(state.seed + state.day * 7919)) {
  const events = []
  for (const [k, s] of Object.entries(state.soil)) {
    if (!s.crop) continue
    const idx = Number(k)
    const watered = s.w || greenhouseCovers(state, idx % W, Math.floor(idx / W))
    if (watered && !isRipe(s.crop.id, s.crop.g)) s.crop.g += 1
  }
  for (const s of Object.values(state.soil)) s.w = 0
  const fed = troughsFeed(state) // Futtertröge füttern vor dem Tier-Tageswechsel
  animalsNewDay(state)
  machinesNewDay(state)
  // Junge Bäume wachsen jede Nacht eine Stufe
  for (const o of state.objects) {
    if (!isYoungTree(o)) continue
    o.g += 1
    if (o.g >= TREE_DAYS) delete o.g
    o.hp = treeHp(OBJECTS[o.type], o.g)
  }

  state.day += 1
  state.stats.days = state.day
  state.time = TIME.dayStart
  state.weatherPlan = rollWeatherPlan(rng)
  if (weatherAt(state) === 'rain') rainWaterAll(state)
  // Hofhelfer am Morgen: Sprinkler gießen, Sammelkisten und Erntehelfer füllen sich
  const helpers = {
    fed,
    watered: sprinklersWater(state),
    collected: collectorsGather(state, rng),
    harvested: harvestersGather(state, rng),
    quarried: quarriesDig(state),
  }
  if (helpers.fed || helpers.watered || helpers.collected || helpers.harvested || helpers.quarried)
    events.push({ type: 'helpers', ...helpers })

  // Über Nacht wächst im Hof etwas Unkraut nach / Steinchen tauchen auf
  const debris = state.objects.filter(
    (o) => ['weed', 'rock'].includes(OBJECTS[o.type].kind) && regionAt(o.i, o.j),
  ).length
  const n = Math.min(DEBRIS.max - debris, rng.int(DEBRIS.perDay[0], DEBRIS.perDay[1]))
  for (let t = 0, placed = 0; t < 60 && placed < n; t++) {
    const i = rng.int(2, W - 3)
    const j = rng.int(2, H - 3)
    if (!isUnlocked(state, i, j) || objectAt(rt, i, j) || soilAt(state, i, j) || isShoreTile(i, j))
      continue
    const type = rng() < 0.72 ? 'weed' : rng() < 0.8 ? 'rock-small' : 'mushroom'
    addObject(state, rt, type, i, j, rng.int(0, 5))
    placed++
  }
  state.goals.daily = newDailyTasks(state, rng)
  refreshOrders(state, true) // am Morgen sind alle freien Plätze am Auftragsbrett wieder besetzt
  events.push({ type: 'newDay', day: state.day })
  return events
}

// ---------- Ziele bestimmen ----------

/** Felder, auf die ein Werkzeug wirkt (Stufe: single / line in Blickrichtung / square 3×3). */
export function areaTiles(area, i, j, facing = [0, 1]) {
  if (area === 'line') {
    const [fx, fz] =
      Math.abs(facing[0]) > Math.abs(facing[1])
        ? [Math.sign(facing[0]), 0]
        : [0, Math.sign(facing[1]) || 1]
    return [0, 1, 2].map((k) => [i + fx * k, j + fz * k])
  }
  if (area === 'square') {
    const out = []
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) out.push([i + di, j + dj])
    return out
  }
  return [[i, j]]
}

function canTill(state, rt, i, j) {
  if (!inBounds(i, j) || !isUnlocked(state, i, j) || soilAt(state, i, j) || isShoreTile(i, j))
    return false
  const o = objectAt(rt, i, j)
  return !o || clearable(o)
}

/**
 * Was passiert bei einem Klick auf Feld (i, j) mit dem gewählten Gegenstand?
 * Ergebnis: { kind, uid?, tiles?, label } oder { kind: 'none', label } – ohne den Spielstand zu ändern.
 */
export function resolveAction(state, rt, { item, i, j, facing }) {
  if (!inBounds(i, j)) return { kind: 'none' }
  const soil = soilAt(state, i, j)
  const obj = objectAt(rt, i, j)
  const def = obj ? OBJECTS[obj.type] : null
  const it = item ? ITEMS[item] : null
  const tool = it?.tool ?? null

  if (soil?.crop && isRipe(soil.crop.id, soil.crop.g))
    return { kind: 'harvest', label: `${CROPS[soil.crop.id].name} ernten`, anim: 'harvest' }
  if (def?.kind === 'forage')
    return { kind: 'forage', uid: obj.uid, label: `${def.name} sammeln`, anim: 'harvest' }

  if (tool === 'can') {
    if (isWaterTile(i, j) || def?.water)
      return { kind: 'refill', label: 'Gießkanne füllen', anim: 'water', uid: obj?.uid }
    if (soil) {
      if (state.tools.water <= 0)
        return { kind: 'empty', label: 'Gießkanne ist leer', anim: 'water' }
      const area = TOOL_LEVELS.can[state.tools.can - 1].area
      return {
        kind: 'water',
        tiles: areaTiles(area, i, j, facing).filter(([a, b]) => soilAt(state, a, b)),
        label: 'Gießen',
        anim: 'water',
      }
    }
    return { kind: 'none', label: '' }
  }
  if (tool === 'hoe') {
    const free = bedsFree(state)
    const weedy = def?.kind === 'flower' || def?.kind === 'weed'
    if (!free && (weedy || canTill(state, rt, i, j))) {
      // Beet-Limit erreicht: Unkraut/Blumen lassen sich trotzdem entfernen
      const lv = levelOfState(state)
      const label = `Beet-Limit erreicht (${bedCount(state)}/${bedLimit(lv)}) – ab Level ${lv + 1} sind ${bedLimit(lv + 1)} Beete möglich`
      if (weedy) return { kind: 'clear', uid: obj.uid, label: `Jäten · ${label}`, anim: 'hoe' }
      return { kind: 'none', label }
    }
    if (weedy) return { kind: 'till', tiles: [[i, j]], label: 'Jäten & hacken', anim: 'hoe' }
    if (canTill(state, rt, i, j)) {
      const area = TOOL_LEVELS.hoe[state.tools.hoe - 1].area
      return {
        kind: 'till',
        tiles: areaTiles(area, i, j, facing)
          .filter(([a, b]) => canTill(state, rt, a, b))
          .slice(0, free),
        label: free <= 3 ? `Hacken (noch ${free} ${free === 1 ? 'Beet' : 'Beete'} frei)` : 'Hacken',
        anim: 'hoe',
      }
    }
    if (soil && !soil.crop) return { kind: 'none', label: 'Schon ein Beet' }
    return { kind: 'none', label: '' }
  }
  if (tool === 'axe') {
    if (isYoungTree(obj))
      return {
        kind: 'chop',
        uid: obj.uid,
        label: `Junge ${def.name} fällen (Tag ${obj.g}/${TREE_DAYS} – ${obj.g ? 'weniger Holz' : 'kein Holz'})`,
        anim: 'chop',
      }
    if (def && def.tool === 'axe')
      return { kind: 'chop', uid: obj.uid, label: `${def.name} fällen`, anim: 'chop' }
    return { kind: 'none', label: '' }
  }
  if (tool === 'pickaxe') {
    if (def && def.tool === 'pickaxe')
      return { kind: 'mine', uid: obj.uid, label: `${def.name} abbauen`, anim: 'mine' }
    if (def?.kind === 'machine' && obj.job)
      return { kind: 'none', label: `${def.name} arbeitet noch – erst leeren` }
    if (def?.kind === 'helper') {
      const block = helperPickupBlock(state, obj)
      if (block) return { kind: 'none', label: block }
    }
    if (def && ['decor', 'path', 'machine', 'helper'].includes(def.kind))
      return { kind: 'pickup', uid: obj.uid, label: `${def.name} aufheben`, anim: 'mine' }
    if (soil && !soil.crop) return { kind: 'untill', label: 'Beet einebnen', anim: 'mine' }
    return { kind: 'none', label: '' }
  }
  if (it?.cat === 'seed') {
    if (soil && !soil.crop)
      return {
        kind: 'plant',
        crop: it.crop,
        label: `${CROPS[it.crop].name} pflanzen`,
        anim: 'plant',
      }
    return { kind: 'none', label: soil?.crop ? 'Hier wächst schon etwas' : 'Erst ein Beet hacken' }
  }
  if (it?.cat === 'sapling') {
    const ok = canPlantTree(state, rt, i, j)
    return {
      kind: ok ? 'plant-tree' : 'none',
      tree: it.tree,
      label: ok ? `${it.name} pflanzen` : soil ? 'Nicht auf Beeten' : 'Hier ist kein Platz',
      anim: 'plant',
    }
  }
  if (it?.object) {
    const ok = canPlace(state, rt, it.object, i, j)
    return {
      kind: ok ? 'place' : 'none',
      object: it.object,
      label: ok ? `${it.name} platzieren` : 'Hier ist kein Platz',
      anim: 'interact',
    }
  }
  if (def?.kind === 'weed')
    return { kind: 'clear', uid: obj.uid, label: 'Unkraut jäten', anim: 'harvest' }
  if (isYoungTree(obj))
    return { kind: 'none', label: `Junge ${def.name} – wächst noch (Tag ${obj.g}/${TREE_DAYS})` }
  return { kind: 'none', label: '' }
}

/** Interaktion [E] mit einem Objekt (Gebäude, Dekoration, Schild). */
export function resolveInteract(state, rt, i, j) {
  const soil = soilAt(state, i, j)
  if (soil?.crop && isRipe(soil.crop.id, soil.crop.g))
    return { kind: 'harvest', label: `${CROPS[soil.crop.id].name} ernten`, anim: 'harvest' }
  const obj = objectAt(rt, i, j)
  if (!obj) {
    const r = regionAt(i, j)
    if (r?.sign && r.sign[0] === i && r.sign[1] === j && !state.regions[r.id])
      return { kind: 'expand', region: r.id, label: `${r.name} kaufen` }
    return null
  }
  const def = OBJECTS[obj.type]
  if (def.kind === 'forage')
    return { kind: 'forage', uid: obj.uid, label: `${def.name} sammeln`, anim: 'harvest' }
  if (def.kind === 'weed')
    return { kind: 'clear', uid: obj.uid, label: 'Unkraut jäten', anim: 'harvest' }
  if (def.kind === 'machine') {
    const r = obj.job ? RECIPES[obj.job.r] : null
    if (jobReady(obj))
      return {
        kind: 'machine-collect',
        uid: obj.uid,
        label: `${obj.job.n}× ${r.name} abholen`,
        anim: 'harvest',
      }
    if (r)
      return {
        kind: 'machine',
        uid: obj.uid,
        label: `${def.name}: ${r.name} (noch ${obj.job.d} ${obj.job.d === 1 ? 'Nacht' : 'Nächte'})`,
      }
    return { kind: 'machine', uid: obj.uid, label: `${def.name} benutzen` }
  }
  if (def.kind === 'helper') {
    const label = helperLabel(state, obj)
    if (isQuarry(obj.type)) return { kind: 'quarry', uid: obj.uid, label }
    if (obj.type === 'trough')
      return { kind: 'trough-fill', uid: obj.uid, label: `${label} – befüllen`, anim: 'interact' }
    if (helperStored(obj)) return { kind: 'helper-empty', uid: obj.uid, label, anim: 'harvest' }
    return { kind: 'none', label }
  }
  switch (obj.type) {
    case 'house':
      return { kind: 'sleep', uid: obj.uid, label: 'Schlafen gehen' }
    case 'stall':
      return { kind: 'shop', uid: obj.uid, label: 'Marktstand öffnen' }
    case 'well':
      return { kind: 'refill', uid: obj.uid, label: 'Gießkanne füllen', anim: 'water' }
    case 'shed':
      return { kind: 'storage', uid: obj.uid, label: 'Lager öffnen' }
    case 'coop':
    case 'barn':
      return { kind: 'animals', uid: obj.uid, label: 'Tiere ansehen' }
    case 'bench':
      return { kind: 'sit', uid: obj.uid, label: 'Hinsetzen' }
    default:
      return null
  }
}

// ---------- Aktionen ausführen ----------

function grant(state, drops, rng, events, at) {
  const got = []
  for (const [id, min, max] of drops) {
    const n = min + Math.floor(rng() * (max - min + 1))
    if (n <= 0) continue
    const left = addItem(state.inventory, id, n)
    if (n - left > 0) got.push([id, n - left])
    if (left > 0) events.push({ type: 'full' })
  }
  if (got.length) events.push({ type: 'gain', items: got, ...at })
  return got
}

/**
 * Aktion anwenden. ctx: { rng, slot (gewählter Hotbar-Slot), i, j, rot }
 * Gibt { ok, events, message } zurück.
 */
export function performAction(state, rt, action, ctx) {
  const { i, j } = ctx
  const rng = ctx.rng ?? Math.random
  const events = []
  const at = { i, j }
  const fail = (message) => ({ ok: false, events, message })
  switch (action.kind) {
    case 'harvest': {
      const s = soilAt(state, i, j)
      if (!s?.crop || !isRipe(s.crop.id, s.crop.g)) return fail()
      const c = CROPS[s.crop.id]
      const n = c.yield[0] + Math.floor(rng() * (c.yield[1] - c.yield[0] + 1))
      if (spaceFor(state.inventory, c.id) < n) return fail('Inventar voll!')
      addItem(state.inventory, c.id, n)
      const items = [[c.id, n]]
      if (c.id === 'sunflower' && rng() < 0.6)
        items.push(['seed-sunflower', addItem(state.inventory, 'seed-sunflower', 1) ? 0 : 1])
      if (c.regrow) {
        s.crop.g = c.days - c.regrow
        s.crop.h += 1
      } else s.crop = null
      state.stats.harvested += n
      state.stats.crops[c.id] = (state.stats.crops[c.id] ?? 0) + n
      events.push(
        { type: 'harvest', crop: c.id, ...at },
        { type: 'gain', items: items.filter(([, k]) => k > 0), ...at },
      )
      trackProgress(state, 'harvest', n, events)
      gainXp(state, c.xp ?? 1, events)
      return { ok: true, events }
    }
    case 'forage': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      const got = grant(state, OBJECTS[o.type].drops, rng, events, at)
      if (!got.length) return fail('Inventar voll!')
      removeObject(state, rt, o)
      events.push({ type: 'forage', ...at }, { type: 'world' })
      return { ok: true, events }
    }
    case 'clear': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      removeObject(state, rt, o)
      grant(state, OBJECTS[o.type].drops, rng, events, at)
      events.push({ type: 'clear', ...at }, { type: 'world' })
      return { ok: true, events }
    }
    case 'till': {
      let n = 0
      for (const [a, b] of action.tiles ?? []) {
        if (!canTill(state, rt, a, b) || !bedsFree(state)) continue
        const o = objectAt(rt, a, b)
        if (o) {
          removeObject(state, rt, o)
          if (OBJECTS[o.type].kind === 'weed')
            grant(state, OBJECTS[o.type].drops, rng, events, { i: a, j: b })
        }
        state.soil[tileIndex(a, b)] = { w: weatherAt(state) === 'rain' ? 1 : 0, crop: null }
        events.push({ type: 'till', i: a, j: b })
        n++
      }
      state.stats.tilled += n
      if (n) events.push({ type: 'world' })
      return { ok: n > 0, events }
    }
    case 'water': {
      if (state.tools.water <= 0)
        return fail('Gießkanne ist leer – am Teich oder Brunnen auffüllen.')
      state.tools.water -= 1
      let n = 0
      for (const [a, b] of action.tiles ?? []) {
        const s = soilAt(state, a, b)
        if (!s) continue
        if (!s.w) n++
        s.w = 1
        events.push({ type: 'water', i: a, j: b })
      }
      state.stats.watered += n
      trackProgress(state, 'water', n, events)
      events.push({ type: 'soil' })
      return { ok: true, events }
    }
    case 'refill': {
      state.tools.water = TOOL_LEVELS.can[state.tools.can - 1].capacity
      events.push({ type: 'refill', ...at })
      return { ok: true, events }
    }
    case 'empty':
      return fail('Gießkanne ist leer – am Teich oder Brunnen auffüllen.')
    case 'plant': {
      const s = soilAt(state, i, j)
      const slot = state.inventory.slots[ctx.slot]
      if (!s || s.crop || !slot || ITEMS[slot.id]?.crop !== action.crop) return fail()
      removeItem(state.inventory, slot.id, 1, ctx.slot)
      s.crop = { id: action.crop, g: 0, h: 0 }
      state.stats.planted += 1
      events.push({ type: 'plant', crop: action.crop, ...at }, { type: 'soil' })
      trackProgress(state, 'plant', 1, events)
      return { ok: true, events }
    }
    case 'plant-tree': {
      const slot = state.inventory.slots[ctx.slot]
      const it = slot ? ITEMS[slot.id] : null
      if (it?.cat !== 'sapling' || it.tree !== action.tree || !canPlantTree(state, rt, i, j))
        return fail('Hier ist kein Platz.')
      const old = objectAt(rt, i, j)
      if (old) removeObject(state, rt, old)
      removeItem(state.inventory, slot.id, 1, ctx.slot)
      const o = addObject(state, rt, it.tree, i, j, Math.floor(rng() * 6))
      o.g = 0
      o.hp = treeHp(OBJECTS[it.tree], 0)
      state.stats.treesPlanted = (state.stats.treesPlanted ?? 0) + 1
      events.push({ type: 'plant', tree: it.tree, ...at }, { type: 'world' })
      return { ok: true, events }
    }
    case 'untill': {
      const k = tileIndex(i, j)
      if (!state.soil[k] || state.soil[k].crop) return fail()
      delete state.soil[k]
      events.push({ type: 'untill', ...at }, { type: 'world' })
      return { ok: true, events }
    }
    case 'chop':
    case 'mine': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      const def = OBJECTS[o.type]
      const power = TOOL_LEVELS[def.tool][state.tools[def.tool] - 1].power
      const young = isYoungTree(o)
      o.hp = (o.hp || treeHp(def, o.g)) - power
      const pos = { i: o.i, j: o.j, uid: o.uid, objType: o.type, v: o.v, g: o.g }
      if (o.hp > 0) {
        events.push({ type: action.kind === 'chop' ? 'hit-wood' : 'hit-stone', ...pos })
        return { ok: true, events }
      }
      grant(state, young ? youngTreeDrops(def, o.g) : def.drops, rng, events, at)
      removeObject(state, rt, o)
      if (def.becomes && !young) addObject(state, rt, def.becomes, o.i, o.j, o.v)
      if (def.kind === 'tree') state.stats.felled += 1
      if (def.kind === 'rock') state.stats.mined += 1
      events.push(
        { type: action.kind === 'chop' ? 'fell' : 'break', ...pos, tree: def.kind === 'tree' },
        { type: 'world' },
      )
      trackProgress(state, action.kind === 'chop' ? 'chop' : 'mine', 1, events)
      return { ok: true, events }
    }
    case 'pickup': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      const itemId = Object.values(ITEMS).find((it) => it.object === o.type)?.id
      if (!itemId || spaceFor(state.inventory, itemId) < 1) return fail('Inventar voll!')
      if (OBJECTS[o.type].kind === 'helper') {
        const block = helperPickupBlock(state, o)
        if (block) return fail(block)
        if (o.feed) addItem(state.inventory, 'hay', o.feed) // Futter aus dem Trog zurück (als Heu)
      }
      addItem(state.inventory, itemId, 1)
      removeObject(state, rt, o)
      events.push(
        { type: 'pickup', ...at },
        { type: 'gain', items: [[itemId, 1]], ...at },
        { type: 'world' },
      )
      return { ok: true, events }
    }
    case 'place': {
      const slot = state.inventory.slots[ctx.slot]
      const it = slot ? ITEMS[slot.id] : null
      if (!it?.object || !canPlace(state, rt, it.object, i, j)) return fail('Hier ist kein Platz.')
      const o = objectAt(rt, i, j)
      if (o && clearable(o)) removeObject(state, rt, o)
      removeItem(state.inventory, slot.id, 1, ctx.slot)
      const placed = addObject(state, rt, it.object, i, j, Math.floor(rng() * 4), ctx.rot ?? 0)
      const kind = OBJECTS[it.object].kind
      if (kind !== 'machine' && kind !== 'helper') state.stats.decor += 1
      events.push({ type: 'place', object: it.object, ...at }, { type: 'world' })
      // Ein neuer Sprinkler gießt gleich zum ersten Mal
      if (kind === 'helper' && waterAround(state, placed))
        events.push({ type: 'sprinkle', ...at }, { type: 'soil' })
      return { ok: true, events }
    }
    case 'trough-fill': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      const res = fillTrough(state, o, ctx.slot)
      if (!res.ok) return fail(res.error)
      events.push(
        { type: 'pickup', ...at },
        { type: 'trough', added: res.added, feed: res.feed, ...at },
      )
      return { ok: true, events }
    }
    case 'helper-empty': {
      const o = rt.byUid.get(action.uid)
      if (!o) return fail()
      const res = emptyHelper(state, o)
      if (!res.ok) return fail(res.error)
      events.push(
        { type: 'forage', ...at },
        { type: 'gain', items: res.items, ...at },
        ...res.events,
      )
      return { ok: true, events }
    }
    case 'machine-collect': {
      const res = collectJob(state, action.uid)
      if (!res.ok) return fail(res.error)
      return { ok: true, events: res.events }
    }
    default:
      return fail()
  }
}

// ---------- Bauen ----------

/** Darf ein Objekt mit Grundfläche des Typs bei (i, j) stehen? */
export function canPlace(state, rt, type, i, j) {
  const def = OBJECTS[type]
  if (!def) return false
  const [w, d] = def.size
  for (let a = i; a < i + w; a++)
    for (let b = j; b < j + d; b++) {
      if (
        !inBounds(a, b) ||
        !isUnlocked(state, a, b) ||
        isShoreTile(a, b) ||
        isWaterTile(a, b) ||
        soilAt(state, a, b)
      )
        return false
      const o = objectAt(rt, a, b)
      if (o && !clearable(o)) return false
    }
  // Gebäude brauchen einen freien Streifen vor dem Eingang
  if (def.kind === 'building') {
    for (let a = i; a < i + w; a++) {
      const o = objectAt(rt, a, j + d)
      if (!inBounds(a, j + d) || (o && OBJECTS[o.type].kind === 'building')) return false
    }
  }
  return true
}

export function placeBuilding(state, rt, type, i, j) {
  if (!canPlace(state, rt, type, i, j)) return null
  const [w, d] = OBJECTS[type].size
  for (let a = i; a < i + w; a++)
    for (let b = j; b < j + d; b++) {
      const o = objectAt(rt, a, b)
      if (o) removeObject(state, rt, o)
    }
  state.stats.built += 1
  return addObject(state, rt, type, i, j)
}

/** Inventar an Lagerschuppen anpassen */
export function syncInventorySize(state) {
  const sheds = state.objects.filter((o) => o.type === 'shed').length
  resizeInventory(state.inventory, INVENTORY.hotbar + INVENTORY.bag + sheds * INVENTORY.shedBonus)
}

export { W, H, WORLD }
