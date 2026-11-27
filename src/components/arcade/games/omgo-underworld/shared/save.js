// Versionierter Spielstand: serialize() erzeugt JSON, loadSave() prüft, repariert und migriert.
//
// Unbekannte oder kaputte Felder fallen weg und werden mit Standardwerten ersetzt; Positionen außerhalb der Stadt
// landen am Startpunkt. Neue Versionen bekommen einen Eintrag in MIGRATIONS (version → Funktion auf version + 1).
// Ein Spielstand aus einer neueren Version wird nicht geladen (null) statt ihn zu beschädigen.
import { SAVE_VERSION, CITY, PLAYER, START } from './config.js'
import { VEHICLE_TYPES, PAINTS, tuneOf, TUNE_MAX } from './vehicles.js'
import { HQ_UPGRADES, HQ_MAX } from './hq.js'
import { MAX_LEVEL } from './properties.js'
import { createGameState } from './state.js'
import { MILESTONE_BY_ID } from './milestones.js'
import { sanitizeInventory } from './inventory.js'
import { WEAPONS } from './weapons.js'
import { RECIPES } from './production.js'
import { MISSION_TYPES } from './missions.js'
import { DISTRICTS } from './districts.js'
import { RIVALS, RIVAL_BY_ID, GANG_COLORS, GANG_LOGOS, ensureUnderworld } from './gangs.js'
import { ROLES, GEAR, TERRITORY_TASKS } from './crew.js'
import { TERRITORIES, TERRITORY_BY_ID, ownerOf } from './territories.js'
import { STASH_CAP } from './empire.js'

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const inCity = (x, z) =>
  x >= CITY.bounds.min && x <= CITY.bounds.max && z >= CITY.bounds.min && z <= CITY.bounds.max

export const MIGRATIONS = {
  // 1 → 2 (Milestone 3): neue Bereiche (Inventar, Arsenal, Produktion, Markt, Aufträge) entstehen mit Standardwerten
  1: (d) => ({ ...d, version: 2 }),
  // 2 → 3 (Milestone 4): Gang, Mitarbeiter, KI-Gangs und Gebiete entstehen beim Laden (Startverteilung)
  2: (d) => ({ ...d, version: 3 }),
  // 3 → 4 (Milestone 5): Immobilien, Produktionsstätten, Garage, Tuning, Hauptquartier, Märkte, Überfälle
  3: (d) => ({ ...d, version: 4 }),
}

export function serialize(state) {
  return JSON.parse(JSON.stringify({ ...state, version: SAVE_VERSION, savedAt: Date.now() }))
}

/**
 * Gespeicherten Stand laden. city wird für den Startpunkt (Reparatur) gebraucht.
 * @returns { state, repaired: string[] } oder null, wenn nichts Brauchbares vorliegt
 */
export function loadSave(raw, city) {
  if (!isObj(raw) || !Number.isFinite(raw.version)) return null
  let data = raw
  for (let v = data.version; v < SAVE_VERSION; v++) {
    if (!MIGRATIONS[v]) return null
    data = MIGRATIONS[v](data)
  }
  if (data.version > SAVE_VERSION) return null
  const repaired = []
  const s = createGameState(city, { seed: CITY.seed, now: num(data.createdAt, Date.now()) })
  if (num(data.seed, CITY.seed) !== CITY.seed) repaired.push('seed')
  s.playTime = Math.max(0, num(data.playTime))
  s.savedAt = num(data.savedAt, 0)
  if (isObj(data.clock)) {
    s.clock.day = Math.max(1, Math.floor(num(data.clock.day, 1)))
    s.clock.minute = clamp(num(data.clock.minute, s.clock.minute), 0, 1439.99)
  }
  const p = isObj(data.player) ? data.player : {}
  const px = num(p.x, NaN)
  const pz = num(p.z, NaN)
  if (inCity(px, pz)) {
    s.player.x = px
    s.player.z = pz
    s.player.yaw = num(p.yaw, 0)
  } else if (isObj(data.player)) repaired.push('position')
  s.player.health = clamp(num(p.health, START.health), 1, 100)
  s.player.armor = clamp(num(p.armor, 0), 0, 100)
  s.player.stamina = clamp(num(p.stamina, PLAYER.staminaMax), 0, PLAYER.staminaMax)
  s.player.cash = clamp(Math.floor(num(p.cash, START.cash)), 0, Number.MAX_SAFE_INTEGER)
  s.player.boost = clamp(num(p.boost, 0), 0, 600)
  s.player.rep = clamp(num(p.rep, 0), 0, 100000)
  sanitizeCrime(data, s)
  sanitizeEmpire(data, s)
  sanitizeExpansion(data, s)

  const seen = new Set()
  s.vehicles = (Array.isArray(data.vehicles) ? data.vehicles : [])
    .filter(
      (v) =>
        isObj(v) &&
        typeof v.id === 'string' &&
        VEHICLE_TYPES[v.type] &&
        !seen.has(v.id) &&
        seen.add(v.id),
    )
    .filter((v) => inCity(num(v.x, NaN), num(v.z, NaN)))
    .slice(0, 64)
    .map((v) => ({
      id: v.id,
      type: v.type,
      paint: Number.isInteger(v.paint) && PAINTS[v.paint] ? v.paint : 0, // eigene Lackierungen erlaubt
      x: num(v.x),
      z: num(v.z),
      yaw: num(v.yaw),
      cond: clamp(num(v.cond, 1), 0.05, 1),
      tune: cleanTune(v.tune),
    }))
  s.takenParked = (Array.isArray(data.takenParked) ? data.takenParked : [])
    .filter((id) => typeof id === 'string' && id.startsWith('pk:'))
    .slice(0, 512)
  s.driving =
    typeof data.driving === 'string' && s.vehicles.some((v) => v.id === data.driving)
      ? data.driving
      : null

  if (isObj(data.stats))
    for (const k of Object.keys(s.stats)) s.stats[k] = Math.max(0, num(data.stats[k], s.stats[k]))
  s.milestones = (Array.isArray(data.milestones) ? data.milestones : []).filter(
    (id) => MILESTONE_BY_ID[id],
  )
  return { state: s, repaired }
}

/** Milestone 3: Inventar, Arsenal, Produktion, Markt, Aufträge, Überfälle prüfen */
function sanitizeCrime(data, s) {
  s.inventory = sanitizeInventory(data.inventory)
  const a = isObj(data.arsenal) ? data.arsenal : {}
  const owned = (Array.isArray(a.owned) ? a.owned : []).filter((id) => WEAPONS[id])
  s.arsenal.owned = [...new Set(['fists', ...owned])]
  s.arsenal.current = s.arsenal.owned.includes(a.current) ? a.current : 'fists'
  for (const k of Object.keys(s.arsenal.ammo))
    s.arsenal.ammo[k] = clamp(Math.floor(num(a.ammo?.[k], 0)), 0, 9999)
  for (const id of s.arsenal.owned) {
    const w = WEAPONS[id]
    if (w.kind === 'gun') s.arsenal.mag[id] = clamp(Math.floor(num(a.mag?.[id], 0)), 0, w.mag)
  }
  const pr = isObj(data.production) ? data.production : {}
  s.production.owned.mixer = pr.owned?.mixer === true
  s.production.owned.packer = pr.owned?.packer === true
  const job = pr.job
  if (isObj(job) && RECIPES[job.recipe] && Number.isFinite(Number(job.start)))
    s.production.job = {
      recipe: job.recipe,
      q: clamp(num(job.q, 0.5), 0, 1),
      start: num(job.start),
      minutes: clamp(num(job.minutes, RECIPES[job.recipe].minutes), 1, 10000),
    }
  if (isObj(data.market))
    for (const [d, m] of Object.entries(data.market))
      if (DISTRICTS[d] && isObj(m)) s.market[d] = { demand: clamp(num(m.demand, 1), 0.1, 1.2) }
  const ms = isObj(data.missions) ? data.missions : {}
  s.missions.done = Math.max(0, Math.floor(num(ms.done, 0)))
  s.missions.failed = Math.max(0, Math.floor(num(ms.failed, 0)))
  s.missions.history = (Array.isArray(ms.history) ? ms.history : [])
    .filter((h) => isObj(h) && typeof h.title === 'string')
    .slice(0, 25)
    .map((h) => ({
      title: h.title.slice(0, 40),
      icon: typeof h.icon === 'string' ? h.icon.slice(0, 40) : 'mdi-briefcase',
      ok: h.ok === true,
      reward: Math.max(0, num(h.reward)),
      text: String(h.text ?? '').slice(0, 120),
      day: Math.max(1, Math.floor(num(h.day, 1))),
    }))
  // Angebote werden neu erzeugt (deterministisch); ein laufender Auftrag bleibt, Gegner erscheinen neu
  const m = ms.active
  if (
    isObj(m) &&
    MISSION_TYPES[m.kind] &&
    isObj(m.data) &&
    Number.isFinite(Number(m.deadline)) &&
    Number.isFinite(Number(m.reward))
  ) {
    s.missions.active = {
      ...m,
      data: { ...m.data, spawned: false },
      stage: m.kind === 'hit' ? 0 : clamp(Math.floor(num(m.stage, 0)), 0, 3),
      reward: clamp(num(m.reward), 0, 1e6),
      rep: clamp(num(m.rep), 0, 100),
      deadline: num(m.deadline),
    }
  }
  if (isObj(data.robbed))
    for (const [id, day] of Object.entries(data.robbed))
      if (Number.isFinite(Number(day))) s.robbed[id] = Math.floor(Number(day))
}

const str = (v, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Milestone 4: Gang, Mitarbeiter, KI-Gangs, Gebiete, Einsätze */
function sanitizeEmpire(data, s) {
  // KI-Gangs
  const rivals = Array.isArray(data.rivals) ? data.rivals : []
  for (const r of s.rivals) {
    const d = rivals.find((x) => isObj(x) && x.id === r.id)
    if (!d) continue
    r.bank = clamp(num(d.bank, r.bank), 0, 1e7)
    r.members = clamp(Math.round(num(d.members, r.members)), 2, 60)
    r.relation = clamp(num(d.relation, 0), -100, 100)
    r.cooldown = clamp(Math.round(num(d.cooldown, 0)), 0, 24)
    for (const o of Object.keys(r.rel)) r.rel[o] = clamp(num(d.rel?.[o], r.rel[o]), -100, 100)
  }
  // Gebiete (nur gültige Gangs, Summe ≤ 100, Besitzer neu bestimmt)
  const terr = Array.isArray(data.territories) ? data.territories : null
  if (terr?.length) {
    const gangs = new Set(['player', ...RIVALS.map((r) => r.id)])
    s.territories = TERRITORIES.map((T) => {
      const d = terr.find((x) => isObj(x) && x.id === T.id)
      const inf = {}
      if (isObj(d?.inf))
        for (const [g, v] of Object.entries(d.inf))
          if (gangs.has(g) && num(v) > 0) inf[g] = clamp(num(v), 0, 100)
      const sum = Object.values(inf).reduce((a, b) => a + b, 0)
      if (sum > 100) for (const g of Object.keys(inf)) inf[g] *= 100 / sum
      return { id: T.id, inf, owner: ownerOf(inf) }
    })
  }
  s.empire =
    isObj(data.empire) && Number.isFinite(Number(data.empire.hour))
      ? { hour: Math.floor(Number(data.empire.hour)) }
      : null
  // eigene Gang
  const g = data.gang
  if (!isObj(g) || !str(g.name)) return
  s.gang = {
    name: str(g.name, 22),
    color: GANG_COLORS.includes(g.color) ? g.color : GANG_COLORS[0],
    logo: GANG_LOGOS.includes(g.logo) ? g.logo : GANG_LOGOS[0],
    hq: 'home',
    hqTerritory: TERRITORY_BY_ID[g.hqTerritory] ? g.hqTerritory : 't0-2',
    founded: Math.max(1, Math.floor(num(g.founded, 1))),
    bank: clamp(num(g.bank, 0), 0, 1e9),
    stash: sanitizeInventory(g.stash, STASH_CAP),
    log: (Array.isArray(g.log) ? g.log : [])
      .filter((l) => isObj(l) && typeof l.text === 'string')
      .slice(0, 40)
      .map((l) => ({
        t: num(l.t),
        text: str(l.text, 200),
        kind: ['info', 'warn', 'success'].includes(l.kind) ? l.kind : 'info',
      })),
    recipe: RECIPES[g.recipe] ? g.recipe : 'neon',
    alliance: RIVAL_BY_ID[g.alliance] ? g.alliance : null,
    earned: Math.max(0, num(g.earned)),
    spent: Math.max(0, num(g.spent)),
    automated: g.automated === true,
    hqProperty: typeof g.hqProperty === 'string' ? g.hqProperty : null,
    hqUp: Object.fromEntries(
      Object.keys(HQ_UPGRADES).map((k) => [k, clamp(Math.floor(num(g.hqUp?.[k], 0)), 0, HQ_MAX)]),
    ),
    bribe: g.bribe === true,
    nextId: Math.max(0, Math.floor(num(g.nextId, 0))),
    ops: [],
    threats: [],
  }
  // Mitarbeiter
  const seen = new Set()
  s.crew = (Array.isArray(data.crew) ? data.crew : [])
    .filter(
      (m) =>
        isObj(m) && typeof m.id === 'string' && ROLES[m.role] && !seen.has(m.id) && seen.add(m.id),
    )
    .slice(0, 80)
    .map((m) => {
      const R = ROLES[m.role]
      const kind =
        R.tasks.includes(m.task?.kind) || ['op', 'heist'].includes(m.task?.kind)
          ? m.task.kind
          : 'idle'
      const territory = TERRITORY_BY_ID[m.task?.territory] ? m.task.territory : null
      return {
        id: m.id,
        name: str(m.name, 40) || 'Unbekannt',
        role: m.role,
        level: clamp(Math.floor(num(m.level, 1)), 1, 50),
        xp: Math.max(0, num(m.xp)),
        loyalty: clamp(num(m.loyalty, 50), 0, 100),
        combat: clamp(num(m.combat, 30), 0, 100),
        efficiency: clamp(num(m.efficiency, 30), 0, 100),
        salary: clamp(Math.round(num(m.salary, 100)), 0, 5000),
        morale: clamp(num(m.morale, 60), 0, 100),
        health: clamp(num(m.health, 100), 1, 100),
        gear: GEAR[m.gear] && m.gear !== 'vest' ? m.gear : null,
        vest: m.vest === true,
        task:
          (TERRITORY_TASKS.has(kind) || kind === 'op') && !territory
            ? { kind: 'idle', territory: null }
            : { kind, territory: TERRITORY_TASKS.has(kind) || kind === 'op' ? territory : null },
        status: ['ok', 'injured', 'jailed'].includes(m.status) ? m.status : 'ok',
        until: num(m.until, 0),
        hired: Math.max(1, Math.floor(num(m.hired, 1))),
        sold: Math.max(0, Math.floor(num(m.sold))),
        earned: Math.max(0, num(m.earned)),
      }
    })
  const ids = new Set(s.crew.map((m) => m.id))
  // Einsätze: Mitglieder müssen existieren; laufende Kämpfe in der Welt werden zur Simulation
  for (const o of Array.isArray(g.ops) ? g.ops : []) {
    if (!isObj(o) || !TERRITORY_BY_ID[o.target] || !Array.isArray(o.members)) continue
    const members = o.members.filter((id) => ids.has(id))
    if (!members.length) continue
    s.gang.ops.push({
      id: str(o.id, 40),
      target: o.target,
      members,
      vehicle: null,
      arrive: num(o.arrive, 0),
      live: false,
    })
  }
  const onOp = new Set(s.gang.ops.flatMap((o) => o.members))
  for (const m of s.crew)
    if (m.task.kind === 'op' && !onOp.has(m.id)) m.task = { kind: 'idle', territory: null }
  for (const t of Array.isArray(g.threats) ? g.threats : []) {
    if (!isObj(t) || !RIVAL_BY_ID[t.gang] || !TERRITORY_BY_ID[t.target]) continue
    s.gang.threats.push({
      id: str(t.id, 40),
      gang: t.gang,
      target: t.target,
      count: clamp(Math.round(num(t.count, 3)), 1, 10),
      at: num(t.at, 0),
      live: false,
    })
  }
  ensureUnderworld(s)
}

function cleanTune(t) {
  const out = tuneOf(null)
  for (const k of Object.keys(out)) out[k] = clamp(Math.floor(num(t?.[k], 0)), 0, TUNE_MAX)
  return out
}

/** Milestone 5: Immobilien, Produktionsstätten, Garage, Marktereignisse, Überfälle */
function sanitizeExpansion(data, s) {
  const seen = new Set()
  s.properties = (Array.isArray(data.properties) ? data.properties : [])
    .filter((p) => isObj(p) && typeof p.id === 'string' && !seen.has(p.id) && seen.add(p.id))
    .slice(0, 200)
    .map((p) => ({
      id: p.id,
      mode: p.mode === 'rent' ? 'rent' : 'own',
      level: clamp(Math.floor(num(p.level, 0)), 0, MAX_LEVEL),
      since: Math.max(1, Math.floor(num(p.since, 1))),
    }))
  const owned = new Set(s.properties.map((p) => p.id))
  // Hauptquartier nur in einer eigenen Immobilie
  if (s.gang && s.gang.hqProperty && !owned.has(s.gang.hqProperty)) s.gang.hqProperty = null
  s.facilities = {}
  if (isObj(data.facilities))
    for (const [id, f] of Object.entries(data.facilities)) {
      if (!owned.has(id) || !isObj(f)) continue
      s.facilities[id] = {
        batches: Math.max(0, Math.floor(num(f.batches, 0))),
        closedUntil: num(f.closedUntil, 0),
        lines: (Array.isArray(f.lines) ? f.lines : [])
          .slice(0, 8)
          .map((j) =>
            isObj(j) && RECIPES[j.recipe]
              ? {
                  recipe: j.recipe,
                  q: clamp(num(j.q, 0.5), 0, 1),
                  start: num(j.start),
                  minutes: clamp(num(j.minutes, 60), 1, 10000),
                }
              : null,
          ),
      }
    }
  const ids = new Set(s.vehicles.map((v) => v.id))
  s.garage = (Array.isArray(data.garage) ? data.garage : [])
    .filter(
      (v) =>
        isObj(v) &&
        typeof v.id === 'string' &&
        VEHICLE_TYPES[v.type] &&
        owned.has(v.at) &&
        !ids.has(v.id) &&
        ids.add(v.id),
    )
    .slice(0, 60)
    .map((v) => ({
      id: v.id,
      type: v.type,
      paint: Number.isInteger(v.paint) && PAINTS[v.paint] ? v.paint : 0,
      cond: clamp(num(v.cond, 1), 0.05, 1),
      tune: cleanTune(v.tune),
      at: v.at,
    }))
  s.marketEvents = (Array.isArray(data.marketEvents) ? data.marketEvents : [])
    .filter((e) => isObj(e) && typeof e.text === 'string' && Number.isFinite(Number(e.factor)))
    .slice(0, 5)
    .map((e) => ({
      id: str(e.id, 40),
      kind: str(e.kind, 20),
      district: DISTRICTS[e.district] ? e.district : null,
      product: ['neon', 'velvet', 'static'].includes(e.product) ? e.product : null,
      factor: clamp(num(e.factor, 1), 0.3, 2),
      until: Math.floor(num(e.until, 0)),
      text: str(e.text, 160),
    }))
  // laufender Überfall: drinnen gespeichert → draußen weiter in der Flucht
  const h = data.heist
  const crewIds = new Set(s.crew.map((m) => m.id))
  if (isObj(h) && s.gang && ['approach', 'lobby', 'vault', 'escape'].includes(h.phase)) {
    s.heist = {
      phase: h.phase === 'approach' ? 'approach' : 'escape',
      crew: (Array.isArray(h.crew) ? h.crew : []).filter((id) => crewIds.has(id)),
      threat: 0,
      control: 1,
      drilled: clamp(num(h.drilled, 0), 0, 1),
      bags: Math.max(0, Math.floor(num(h.bags, 0))),
      alarm: h.alarm === true,
      driver: h.driver === true,
      luck: clamp(num(h.luck, 0.5), 0, 1),
    }
  }
  for (const m of s.crew)
    if (m.task.kind === 'heist' && !s.heist) m.task = { kind: 'idle', territory: null }
  if (!s.heist) s.inventory = s.inventory.filter((x) => x.id !== 'loot')
  if (isObj(data.heists))
    s.heists = {
      last: Math.floor(num(data.heists.last, -99)),
      done: Math.max(0, Math.floor(num(data.heists.done, 0))),
    }
}
