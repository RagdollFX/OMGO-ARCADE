// Aktionen und Daten des Gang-Menüs (Oberfläche → Spielstand). Die Regeln stehen in shared/ (gangs, crew,
// territories, operations, empire); hier nur Aufbereitung und die Orts-Bedingung fürs Lager (Hauptquartier).
import { ITEMS } from '../shared/items.js'
import { addItem, removeItem } from '../shared/inventory.js'
import { RECIPES } from '../shared/production.js'
import { VEHICLE_TYPES } from '../shared/vehicles.js'
import { DISTRICTS } from '../shared/districts.js'
import {
  GANG_COLORS,
  GANG_LOGOS,
  FOUND_REP,
  FOUND_COST,
  RIVALS,
  RIVAL_BY_ID,
  foundGang,
  diplomacy,
  rivalInfo,
  tributeCost,
  truceCost,
  ensureUnderworld,
} from '../shared/gangs.js'
import {
  ROLES,
  TASK_NAMES,
  GEAR,
  crewOf,
  crewCapacity,
  candidates,
  hire,
  fire,
  equip,
  promote,
  assign,
  signingFee,
} from '../shared/crew.js'
import {
  TERRITORIES,
  terrState,
  neighbors,
  ownedBy,
  territoryIncome,
} from '../shared/territories.js'
import { startOperation, defendersOf, travelMinutes, OP_ROLES } from '../shared/operations.js'
import { empireSummary, stashCap } from '../shared/empire.js'
import { facilities } from '../shared/properties.js'
import { absMinute } from '../shared/production.js'

const ownerInfo = (state, owner) =>
  owner === 'player'
    ? { name: state.gang?.name ?? 'Du', color: state.gang?.color ?? '#ff3fa4' }
    : owner
      ? { name: RIVAL_BY_ID[owner].name, color: RIVAL_BY_ID[owner].color }
      : { name: 'Niemand', color: '#6b7280' }

export function createGangApi({ store, interiors, audio, city, nearHq = () => false }) {
  const st = () => store.state
  // Lager: im Apartment (altes HQ) oder vor der Tür des HQ-Gebäudes
  const atHq = () => (st().gang?.hqProperty ? nearHq() : interiors.current?.kind === 'home')
  const done = (res) => {
    if (res?.ok) audio.play('register')
    return res
  }

  function territories() {
    const s = st()
    ensureUnderworld(s)
    const mine = new Set(ownedBy(s, 'player').map((t) => t.id))
    return TERRITORIES.map((T) => {
      const t = terrState(s, T.id)
      return {
        id: T.id,
        name: T.name,
        district: DISTRICTS[T.district].name,
        owner: t.owner,
        ownerInfo: ownerInfo(s, t.owner),
        inf: Object.entries(t.inf)
          .map(([g, v]) => ({ g, v: Math.round(v), ...ownerInfo(s, g) }))
          .sort((a, b) => b.v - a.v),
        mine: Math.round(t.inf.player ?? 0),
        value: T.value,
        income: territoryIncome(s, T.id, 'player'),
        population: T.population,
        demand: T.demand,
        security: T.security,
        strategic: T.strategic,
        border: !mine.has(T.id) && neighbors(T.id).some((n) => mine.has(n.id)),
        defenders: defendersOf(s, T.id).count,
        ti: T.ti,
        tj: T.tj,
      }
    })
  }

  function info() {
    const s = st()
    ensureUnderworld(s)
    const rep = Math.floor(s.player.rep ?? 0)
    if (!s.gang)
      return {
        founded: false,
        rep,
        needRep: FOUND_REP,
        cost: FOUND_COST,
        cash: s.player.cash,
        colors: GANG_COLORS,
        logos: GANG_LOGOS,
      }
    const g = s.gang
    const now = absMinute(s)
    const crew = crewOf(s).map((m) => ({
      ...m,
      roleName: ROLES[m.role].name,
      roleIcon: ROLES[m.role].icon,
      taskName: TASK_NAMES[m.task.kind],
      tasks: ROLES[m.role].tasks,
      territoryName: m.task.territory
        ? TERRITORIES.find((t) => t.id === m.task.territory).name
        : null,
      canPromote: ['enforcer', 'hitman', 'dealer'].includes(m.role) && m.level >= 3,
      fighter: OP_ROLES.has(m.role),
    }))
    return {
      founded: true,
      rep,
      cash: s.player.cash,
      gang: { name: g.name, color: g.color, logo: g.logo, recipe: g.recipe, alliance: g.alliance },
      summary: empireSummary(s),
      capacity: crewCapacity(s),
      crew,
      candidates: candidates(s, ownedBy(s, 'player').length).map((c) => ({
        ...c,
        roleName: ROLES[c.role].name,
        roleIcon: ROLES[c.role].icon,
        desc: ROLES[c.role].desc,
        fee: signingFee(c),
      })),
      rivals: RIVALS.map((r) => ({
        ...rivalInfo(s, r.id),
        tribute: tributeCost(s, r.id),
        truce: truceCost(s, r.id),
      })),
      ops: (g.ops ?? []).map((o) => ({
        ...o,
        name: TERRITORIES.find((t) => t.id === o.target).name,
        eta: Math.max(0, o.arrive - now),
      })),
      threats: (g.threats ?? []).map((t) => ({
        ...t,
        name: TERRITORIES.find((x) => x.id === t.target).name,
        gangName: RIVAL_BY_ID[t.gang].name,
        eta: Math.max(0, t.at - now),
      })),
      log: g.log.slice(0, 20),
      atHq: atHq(),
      stash: g.stash.map((x) => ({ ...x, ...ITEMS[x.id], key: `${x.id}:${x.q ?? ''}` })),
      stashCap: stashCap(s, city),
      facilities: facilities(s, city).map((f) => ({
        id: f.id,
        name: f.name,
        staff: f.staff,
        lines: f.lines,
        workers: crewOf(s).filter((m) => m.task.kind === 'produce' && m.task.property === f.id)
          .length,
      })),
      inventory: s.inventory.map((x) => ({ ...x, ...ITEMS[x.id], key: `${x.id}:${x.q ?? ''}` })),
      vehicles: s.vehicles
        .filter((v) => v.id !== s.driving)
        .map((v) => ({ id: v.id, name: VEHICLE_TYPES[v.type].name })),
      recipes: Object.entries(RECIPES).map(([id, r]) => ({
        id,
        name: r.name,
        locked: !!r.rep && rep < r.rep,
      })),
      gear: GEAR,
    }
  }

  /** Waren zwischen Taschen und Gang-Lager verschieben (nur im Hauptquartier) */
  function move(fromStash, id, q, n) {
    const s = st()
    if (!atHq()) return { ok: false, error: 'Das Lager ist im Hauptquartier (dein Apartment).' }
    if (ITEMS[id]?.cat === 'mission') return { ok: false, error: 'Auftragsware bleibt bei dir.' }
    const from = fromStash ? s.gang.stash : s.inventory
    const to = fromStash ? s.inventory : s.gang.stash
    const stack = from.find((x) => x.id === id && (x.q ?? null) === (q ?? null))
    if (!stack) return { ok: false, error: 'Nicht vorhanden' }
    const k = Math.min(n ?? stack.n, stack.n)
    const got = addItem(to, id, k, stack.q ?? null, fromStash ? undefined : stashCap(s, city))
    if (!got)
      return {
        ok: false,
        error: fromStash ? 'Zu schwer für deine Taschen.' : 'Das Lager ist voll.',
      }
    removeItem(from, id, got, stack.q ?? null)
    return { ok: true, n: got }
  }

  return {
    info,
    territories,
    found: (o) => done(foundGang(st(), o)),
    hire: (id) => done(hire(st(), id)),
    fire: (id) => fire(st(), id),
    equip: (id, gear) => done(equip(st(), id, gear)),
    promote: (id) => done(promote(st(), id)),
    assign(id, kind, territory, property = null) {
      if (kind === 'produce' && property) {
        const f = facilities(st(), city).find((x) => x.id === property)
        if (!f) return { ok: false, error: 'Keine eigene Produktionsstätte.' }
        const n = crewOf(st()).filter(
          (m) => m.id !== id && m.task.kind === 'produce' && m.task.property === property,
        ).length
        if (n >= f.staff) return { ok: false, error: `${f.name}: alle ${f.staff} Plätze belegt.` }
      }
      return assign(st(), id, kind, territory, property)
    },
    diplomacy: (id, action) => done(diplomacy(st(), id, action)),
    startOp: (target, ids, vehicle) => done(startOperation(st(), target, ids, vehicle)),
    travel: (target, fast) => travelMinutes(st().gang.hqTerritory, target, fast),
    deposit(amount) {
      const s = st()
      const a = Math.min(Math.floor(amount), Math.floor(s.player.cash))
      if (a <= 0) return { ok: false, error: 'Kein Bargeld' }
      s.player.cash -= a
      s.gang.bank += a
      return { ok: true }
    },
    withdraw(amount) {
      const s = st()
      const a = Math.min(Math.floor(amount), Math.floor(s.gang.bank))
      if (a <= 0) return { ok: false, error: 'Die Kasse ist leer.' }
      s.gang.bank -= a
      s.player.cash += a
      return { ok: true }
    },
    toStash: (id, q, n) => move(false, id, q, n),
    fromStash: (id, q, n) => move(true, id, q, n),
    setRecipe(id) {
      const s = st()
      if (!RECIPES[id]) return { ok: false }
      s.gang.recipe = id
      return { ok: true }
    },
  }
}
