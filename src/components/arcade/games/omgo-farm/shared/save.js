// Versionierter Spielstand von OMGO FARM. serialize() liefert ein JSON-taugliches Objekt, loadSave()
// prüft und repariert einen gespeicherten Stand (unbekannte Objekte/Gegenstände fallen weg, fehlende
// Felder werden mit Standardwerten ergänzt). Neue Versionen bekommen einen Eintrag in MIGRATIONS.
import { SAVE_VERSION, TIME, TOOL_LEVELS, INVENTORY } from './config.js'
import { CROPS } from './crops.js'
import { ITEMS } from './items.js'
import { OBJECTS, TREE_DAYS } from './objects.js'
import { ANIMALS } from './animals.js'
import { RECIPES, MAX_BATCH } from './processing.js'
import { REGION_BY_ID, regionAt, W, H } from './world.js'
import { createFarmState, DEFAULT_SETTINGS } from './farm.js'
import { estimateXp } from './levels.js'
import { HELPERS } from './helperInfo.js'
import { createOrders, refreshOrders, sanitizeOrders } from './orders.js'

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
const int = (v, d = 0, min = -Infinity, max = Infinity) =>
  Math.min(max, Math.max(min, Math.floor(num(v, d))))

/** Auftrag eines Geräts prüfen (falsches Rezept / kaputte Werte → kein Auftrag) */
function sanitizeJob(type, job) {
  const r = isObj(job) ? RECIPES[job.r] : null
  if (!r || r.machine !== type) return null
  return { r: job.r, n: int(job.n, 1, 1, MAX_BATCH), d: int(job.d, 0, 0, r.nights) }
}

/** Hofhelfer: Futter (Trog), Inhalt und offene XP (Sammelkiste/Erntehelfer) prüfen */
function sanitizeHelper(o) {
  const h = HELPERS[o.type]
  const out = {}
  if (o.type === 'trough') out.feed = int(o.feed, 0, 0, h.capacity)
  if (h.quarry && o.d !== undefined) out.d = int(o.d, h.quarry.every, 0, h.quarry.every)
  if (h.capacity && o.type !== 'trough' && isObj(o.store)) {
    let room = h.capacity
    const store = {}
    for (const [id, n] of Object.entries(o.store)) {
      const k = Math.min(room, int(n, 0, 0))
      if (!ITEMS[id] || k <= 0) continue
      store[id] = k
      room -= k
    }
    if (Object.keys(store).length) {
      out.store = store
      out.xp = int(o.xp, 0, 0, 100000)
    }
  }
  return out
}

// Migrationen: version → Funktion(raw) die raw auf version + 1 hebt
const MIGRATIONS = {}

export function serialize(state, settings) {
  return JSON.parse(
    JSON.stringify({ ...state, version: SAVE_VERSION, savedAt: Date.now(), settings }),
  )
}

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS }
  if (!isObj(raw)) return s
  for (const [k, v] of Object.entries(raw)) if (k in s && typeof v === typeof s[k]) s[k] = v
  for (const k of ['master', 'music', 'sfx', 'ambient']) s[k] = Math.min(1, Math.max(0, s[k]))
  if (!['low', 'medium', 'high'].includes(s.quality)) s.quality = DEFAULT_SETTINGS.quality
  return s
}

/** Gespeicherten Stand laden. Gibt { state, settings } zurück oder null, wenn nichts Brauchbares vorliegt. */
export function loadSave(raw) {
  if (!isObj(raw) || !Number.isFinite(raw.version)) return null
  let data = raw
  for (let v = data.version; v < SAVE_VERSION; v++) {
    if (!MIGRATIONS[v]) return null
    data = MIGRATIONS[v](data)
  }
  if (data.version > SAVE_VERSION) return null

  const fresh = createFarmState(int(data.seed, 1))
  const s = fresh
  s.seed = int(data.seed, 1)
  s.createdAt = num(data.createdAt, Date.now())
  s.day = int(data.day, 1, 1)
  s.time = int(data.time, TIME.dayStart, TIME.dayStart, TIME.dayEnd)
  s.weatherPlan =
    Array.isArray(data.weatherPlan) &&
    data.weatherPlan.every((p) => Array.isArray(p) && ['sunny', 'cloudy', 'rain'].includes(p[1]))
      ? data.weatherPlan.map(([a, k]) => [int(a), k])
      : [[0, 'sunny']]
  s.coins = int(data.coins, 0, 0, Number.MAX_SAFE_INTEGER)
  if (isObj(data.player))
    s.player = {
      x: num(data.player.x, s.player.x),
      z: num(data.player.z, s.player.z),
      dir: num(data.player.dir, 0),
    }

  // Inventar
  const slots = Array.isArray(data.inventory?.slots) ? data.inventory.slots : []
  const size = Math.max(
    INVENTORY.hotbar + INVENTORY.bag,
    Math.min(slots.length, INVENTORY.hotbar + INVENTORY.bag + INVENTORY.shedBonus * 4),
  )
  s.inventory = {
    slots: Array.from({ length: size }, (_, i) => {
      const it = slots[i]
      if (!isObj(it) || !ITEMS[it.id]) return null
      return { id: it.id, n: int(it.n, 1, 1, ITEMS[it.id].stack) }
    }),
  }
  s.selected = int(data.selected, 0, 0, INVENTORY.hotbar - 1)

  // Werkzeuge
  const t = isObj(data.tools) ? data.tools : {}
  for (const k of ['hoe', 'can', 'axe', 'pickaxe'])
    s.tools[k] = int(t[k], 1, 1, TOOL_LEVELS[k].length)
  s.tools.water = int(t.water, 0, 0, TOOL_LEVELS.can[s.tools.can - 1].capacity)

  // Beete
  s.soil = {}
  if (isObj(data.soil)) {
    for (const [k, v] of Object.entries(data.soil)) {
      const idx = int(k, -1)
      if (idx < 0 || idx >= W * H || !isObj(v)) continue
      const crop =
        isObj(v.crop) && CROPS[v.crop.id]
          ? { id: v.crop.id, g: int(v.crop.g, 0, 0, 999), h: int(v.crop.h, 0, 0) }
          : null
      s.soil[idx] = { w: v.w ? 1 : 0, crop }
    }
  }

  // Objekte
  const fixedObjects = fresh.objects.filter((o) => OBJECTS[o.type].fixed)
  const edgeObjects = fresh.objects.filter((o) => !regionAt(o.i, o.j))
  if (Array.isArray(data.objects)) {
    const seen = new Set()
    s.objects = data.objects
      .filter(
        (o) =>
          isObj(o) &&
          OBJECTS[o.type] &&
          Number.isFinite(o.uid) &&
          !seen.has(o.uid) &&
          seen.add(o.uid),
      )
      .map((o) => ({
        uid: int(o.uid),
        type: o.type,
        i: int(o.i, 0, 0, W - 1),
        j: int(o.j, 0, 0, H - 1),
        v: int(o.v, 0, 0, Math.max(0, (OBJECTS[o.type].variants ?? 1) - 1)),
        rot: int(o.rot, 0, 0, 3),
        hp: int(o.hp, OBJECTS[o.type].hp ?? 0, 0),
        ...(OBJECTS[o.type].kind === 'tree' && Number.isFinite(o.g) && o.g < TREE_DAYS
          ? { g: int(o.g, 0, 0, TREE_DAYS - 1) }
          : {}),
        ...(OBJECTS[o.type].kind === 'machine' ? { job: sanitizeJob(o.type, o.job) } : {}),
        ...(OBJECTS[o.type].kind === 'helper' ? sanitizeHelper(o) : {}),
      }))
  }
  // Farmhaus und Stand müssen immer existieren (neue uid, falls die alte belegt ist)
  let maxUid = s.objects.reduce((m, o) => Math.max(m, o.uid), 0)
  for (const fixed of fixedObjects) {
    if (s.objects.some((o) => o.type === fixed.type)) continue
    // Platz freiräumen
    const [w, d] = OBJECTS[fixed.type].size
    s.objects = s.objects.filter(
      (o) => o.i < fixed.i || o.i >= fixed.i + w || o.j < fixed.j || o.j >= fixed.j + d,
    )
    s.objects.push({ ...fixed, uid: ++maxUid })
  }

  // Ältere Stände: Waldrand-Bäume/-Büsche/-Steine waren nur Kulisse – jetzt als abbaubare Objekte ergänzen
  if (!data.edgeObjects) {
    // frische uids oberhalb aller bisher vergebenen (Objekte und Tiere teilen sich den Zähler)
    for (const a of Array.isArray(data.animals) ? data.animals : [])
      if (Number.isFinite(a?.id)) maxUid = Math.max(maxUid, a.id)
    maxUid = Math.max(maxUid, int(data.nextUid, 1) - 1)
    const taken = new Set()
    for (const o of s.objects) {
      const [w, d] = OBJECTS[o.type].size
      for (let i = o.i; i < o.i + w; i++) for (let j = o.j; j < o.j + d; j++) taken.add(j * W + i)
    }
    for (const o of edgeObjects)
      if (!taken.has(o.j * W + o.i)) s.objects.push({ ...o, uid: ++maxUid })
  }
  s.edgeObjects = true

  s.regions = {}
  if (isObj(data.regions))
    for (const [k, v] of Object.entries(data.regions)) if (REGION_BY_ID[k] && v) s.regions[k] = true

  const homes = new Set(s.objects.filter((o) => OBJECTS[o.type].animals).map((o) => o.uid))
  s.animals = (Array.isArray(data.animals) ? data.animals : [])
    .filter((a) => isObj(a) && ANIMALS[a.kind] && homes.has(a.home))
    .map((a) => ({
      id: int(a.id),
      kind: a.kind,
      name: String(a.name ?? ANIMALS[a.kind].name).slice(0, 16),
      home: a.home,
      love: int(a.love, 0, 0, 100),
      fed: !!a.fed,
      petted: !!a.petted,
      product: !!a.product,
      wait: int(a.wait, 0, 0, 9),
      v: int(a.v, 0, 0, 1),
    }))
  const maxAnimal = s.animals.reduce((m, a) => Math.max(m, a.id), 0)
  s.nextUid = Math.max(int(data.nextUid, 1), maxUid + 1, maxAnimal + 1)

  if (isObj(data.stats)) {
    for (const [k, v] of Object.entries(data.stats))
      if (k !== 'crops' && Number.isFinite(v)) s.stats[k] = Math.max(0, v)
    if (isObj(data.stats.crops))
      for (const [k, v] of Object.entries(data.stats.crops))
        if (CROPS[k] && Number.isFinite(v)) s.stats.crops[k] = v
  }
  s.stats.days = s.day

  if (isObj(data.goals)) {
    s.goals.done = Array.isArray(data.goals.done)
      ? data.goals.done.filter((x) => typeof x === 'string')
      : []
    const d = data.goals.daily
    if (isObj(d) && Array.isArray(d.tasks))
      s.goals.daily = {
        day: int(d.day, s.day),
        tasks: d.tasks
          .filter(isObj)
          .slice(0, 5)
          .map((t) => ({
            type: String(t.type),
            n: int(t.n, 1, 1),
            p: int(t.p, 0, 0),
            done: !!t.done,
          })),
      }
  }
  s.unlocks = isObj(data.unlocks) ? { ...data.unlocks } : {}

  // Farm-Level: ältere Stände ohne XP bekommen eine Schätzung aus ihren Statistiken
  s.xp = Number.isFinite(data.xp) ? int(data.xp, 0, 0) : estimateXp(s.stats)
  // Auftragsbrett: geprüft übernehmen oder (ältere Stände) neu anlegen
  s.orders = sanitizeOrders(data.orders)
  if (s.orders) refreshOrders(s)
  else createOrders(s)
  return { state: s, settings: sanitizeSettings(data.settings) }
}
