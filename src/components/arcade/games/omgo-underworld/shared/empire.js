// Hintergrund-Simulation des Imperiums (reine Logik): läuft in ganzen Spielstunden, auch für die Zeit, in der
// der Spieler schläft oder weit weg ist. Dieselben Regeln gelten für Mitarbeiter, die in der Welt sichtbar sind –
// die Welt zeigt nur, was hier passiert (client/gangWorld.js).
//
//   Dealer     verkaufen Ware aus dem Gang-Lager (Nachfrage/Preise wie beim Spieler), Einfluss im Gebiet wächst;
//              Risiko: Polizei (U-Haft, Ware weg) und rivalisierende Gangs (Überfall, Verletzung)
//   Producer   betreiben die Mischstation im Hauptquartier automatisch, Ergebnis landet verpackt im Lager
//   Fahrer     kaufen Grundstoffe am Pier 8 (aus der Gangkasse) und steigern den Absatz der Dealer
//   Hitmen     erledigen fiktive Kampfaufträge gegen Bezahlung
//   Wachen     erhöhen Einfluss und Verteidigung; Lieutenants noch stärker
//   Stätten    Produktionsstätten (Immobilien mit Linien): je Linie eine Charge, so viele Linien wie Producer dort
//              arbeiten; Razzien nach Entdeckungsrisiko (Sicherheit und Bestechung senken es)
//   Gebiete    Schutzgeld aus eigenen Gebieten; Lohntag um Mitternacht; KI-Gangs handeln (shared/rivalAi.js);
//              Einsätze und Angriffe werden zur fälligen Zeit aufgelöst, sofern sie nicht in der Welt laufen
import { ITEMS } from './items.js'
import { addItem, removeItem, countOf, bestProduct } from './inventory.js'
import { streetPrice, marketOf, tickMarket } from './economy.js'
import { RECIPES, productionOf, absMinute } from './production.js'
import { ensureUnderworld, stance, logEvent, rivalOf, RIVAL_BY_ID } from './gangs.js'
import {
  TERRITORY_BY_ID,
  terrState,
  addInfluence,
  ownedBy,
  territoryIncome,
} from './territories.js'
import { crewOf, gainXp, hurtMember, payday } from './crew.js'
import { resolveRemote, resolveThreatRemote } from './operations.js'
import { stepRivals } from './rivalAi.js'
import { facilities, propertyDay, portfolio } from './properties.js'
import { rollMarketEvents } from './market.js'

export const STASH_CAP = 400 // kg Grundlager (Hauptquartier), dazu das Lager aller Immobilien

/** Lagerkapazität der Gang (Grundlager + Immobilien) */
export const stashCap = (state, city) => STASH_CAP + (city ? portfolio(state, city).storage : 0)

/** Bestechung (Geschäfts-App): tägliche Kosten */
export const bribeCost = (state) => 300 + 60 * ownedBy(state, 'player').length

const ok = (m) => m.status === 'ok'

/**
 * Bis zur aktuellen Spielzeit simulieren. Rückgabe: Ereignisse für die Oberfläche
 * ({ type: 'opResult' | 'threatResult' | 'threat' | 'payday' | 'rivalWar', … }).
 * skipLive(o): Einsätze/Angriffe, die gerade in der Welt ausgetragen werden, nicht entscheiden.
 */
export function tickEmpire(state, rng = Math.random, city = null) {
  ensureUnderworld(state)
  const now = absMinute(state)
  const e = (state.empire ??= { hour: Math.floor(now / 60) })
  const events = []
  const target = Math.floor(now / 60)
  // Uhr zurückgestellt (z. B. Spielstand-Reparatur): Simulation nicht in der Zukunft hängen lassen
  if (e.hour > target) e.hour = target
  let n = 0
  while (e.hour < target && n < 72) {
    e.hour++
    n++
    runHour(state, e.hour, rng, events, city)
  }
  e.hour = Math.max(e.hour, target)
  const g = state.gang
  if (g) {
    for (const op of [...(g.ops ?? [])])
      if (!op.live && now >= op.arrive)
        events.push({ type: 'opResult', ...resolveRemote(state, op, rng) })
    for (const th of [...(g.threats ?? [])])
      if (!th.live && now >= th.at)
        events.push({ type: 'threatResult', ...resolveThreatRemote(state, th, rng) })
  }
  return events
}

function runHour(state, hour, rng, events, city) {
  const g = state.gang
  // Nachfrage erholt sich mit der Spielzeit (auch wenn der Spieler schläft oder weit weg ist)
  tickMarket(state, 60)
  if (hour % 24 === 0) {
    // neuer Tag: Marktereignisse, Immobilienkosten/-einnahmen, Bestechung, Razzien, Löhne
    for (const ev of rollMarketEvents(state, Math.floor(hour / 24), rng))
      events.push({ type: 'market', event: ev })
    if (city) {
      const pd = propertyDay(state, city)
      if (pd.cost || pd.income || pd.lost.length) events.push({ type: 'properties', ...pd })
    }
    if (g) {
      if (g.bribe) {
        const cost = bribeCost(state)
        if (g.bank >= cost) {
          g.bank -= cost
          g.spent += cost
        } else {
          g.bribe = false
          logEvent(state, 'Kein Geld für die Polizei – die Bestechung ist vorbei.', 'warn')
        }
      }
      if (city) raids(state, city, rng, events)
      events.push({ type: 'payday', ...payday(state) })
    }
  }
  if (g) gangHour(state, hour, rng, events, city)
  events.push(...stepRivals(state, rng))
}

/** Razzien in Produktionsstätten (je Tag, nach den Chargen des Vortags) */
function raids(state, city, rng, events) {
  const g = state.gang
  for (const f of facilities(state, city)) {
    const fs = (state.facilities ??= {})[f.id]
    if (!fs?.batches) continue
    const T = TERRITORY_BY_ID[f.territory]
    const p =
      f.detect *
      Math.sqrt(fs.batches) *
      (1 - f.security) *
      (0.4 + (T?.security ?? 0.5)) *
      (g.bribe ? 0.4 : 1)
    fs.batches = 0
    if (rng() >= p) continue
    // Razzia: Anlage zwei Tage dicht, ein Teil der Ware im Lager weg
    fs.lines = []
    fs.closedUntil = (Math.floor(absMinute(state) / 1440) + 2) * 1440
    let lost = 0
    for (const st of [...g.stash])
      if (['product', 'bulk'].includes(ITEMS[st.id]?.cat)) {
        const k = Math.ceil(st.n * 0.3)
        removeItem(g.stash, st.id, k, st.q ?? null)
        lost += k
      }
    state.player.rep = Math.max(0, (state.player.rep ?? 0) - 2)
    logEvent(
      state,
      `Razzia in ${f.name}! Die Anlage ist zwei Tage dicht, ${lost} Einheiten beschlagnahmt.`,
      'warn',
    )
    events.push({ type: 'raid', name: f.name, lost })
  }
}

/** Eine Produktionsstätte: je Linie eine Charge (so viele Linien wie Producer dort arbeiten) */
function runFacility(state, f, workers, now, events, cap) {
  const g = state.gang
  const fs = ((state.facilities ??= {})[f.id] ??= { lines: [], batches: 0 })
  if (fs.closedUntil && now < fs.closedUntil) return
  const active = Math.min(f.lines, workers.length)
  const eff = workers.reduce((a, m) => a + m.efficiency, 0) / Math.max(1, workers.length)
  const rep = state.player.rep ?? 0
  for (let k = 0; k < active; k++) {
    const job = fs.lines[k]
    if (job && now - job.start >= job.minutes) {
      const r = RECIPES[job.recipe]
      const out = ITEMS[r.output].product
      const got = addItem(g.stash, out, r.units, job.q, cap)
      if (!got) continue // Lager voll: Charge wartet
      fs.lines[k] = null
      fs.batches = (fs.batches ?? 0) + 1
      state.stats.batches = (state.stats.batches ?? 0) + 1
      events.push({ type: 'batch', item: out, units: got, facility: f.id })
    }
    if (!fs.lines[k]) {
      const pick = [g.recipe, ...Object.keys(RECIPES)].find((id) => {
        const r = RECIPES[id]
        return (
          r &&
          (!r.rep || rep >= r.rep) &&
          Object.entries(r.inputs).every(([i, n]) => countOf(g.stash, i) >= n)
        )
      })
      if (!pick) continue
      const r = RECIPES[pick]
      for (const [i, n] of Object.entries(r.inputs)) removeItem(g.stash, i, n)
      // größere Anlagen arbeiten effizienter (Ausbaustufe)
      fs.lines[k] = {
        recipe: pick,
        q: Math.min(0.98, 0.44 + eff * 0.0045 + r.bonus + f.level * 0.02),
        start: now,
        minutes: Math.round(r.minutes * (1 - f.level * 0.1)),
      }
    }
  }
  g.automated = true
  for (const m of workers) gainXp(m, 4)
}

function gangHour(state, hour, rng, events, city) {
  const g = state.gang
  const now = hour * 60
  const cap = stashCap(state, city)
  const crew = [...crewOf(state)]
  // Genesung, Entlassung aus der U-Haft
  for (const m of crew) {
    if (m.status === 'injured') {
      m.health = Math.min(100, m.health + 6)
      if (m.health >= 70) m.status = 'ok'
    } else if (m.status === 'jailed' && now >= m.until) {
      m.status = 'ok'
      logEvent(state, `${m.name} ist aus der U-Haft zurück.`)
    } else if (m.status === 'ok' && m.health < 100) m.health = Math.min(100, m.health + 3)
  }
  const by = (kind) => crewOf(state).filter((m) => ok(m) && m.task.kind === kind)
  const dealers = by('deal')
  const allProducers = by('produce')
  const producers = allProducers.filter((m) => !m.task.property) // Mischstation im Apartment
  const facs = city ? facilities(state, city) : []
  const drivers = by('supply')
  const guardedIn = (id) =>
    crewOf(state).some(
      (m) => ok(m) && ['guard', 'lead'].includes(m.task.kind) && m.task.territory === id,
    )

  // ---------- Fahrer: Nachschub für die Produktion ----------
  const recipe = RECIPES[g.recipe] ?? RECIPES.neon
  const lines =
    (producers.length ? 1 : 0) +
    facs.reduce(
      (a, f) => a + Math.min(f.lines, allProducers.filter((m) => m.task.property === f.id).length),
      0,
    )
  if (drivers.length && lines) {
    let bought = 0
    for (const [id, n] of Object.entries(recipe.inputs)) {
      const want = Math.max(0, n * 2 * lines - countOf(g.stash, id))
      const k = Math.min(want, n * 2 * drivers.length)
      const cost = k * ITEMS[id].price
      if (k && g.bank >= cost && addItem(g.stash, id, k, null, cap) === k) {
        g.bank -= cost
        g.spent += cost
        bought += cost
      }
    }
    for (const m of drivers) gainXp(m, 3)
    if (bought) g.supplyLog = (g.supplyLog ?? 0) + bought
  }

  // ---------- Producer: Mischstation automatisch ----------
  const prod = productionOf(state)
  if (producers.length && prod.owned.mixer) {
    g.automated = true
    // fertig zur simulierten Stunde (beim Nachholen mehrerer Stunden zählt die jeweilige Stunde)
    if (prod.job && now - prod.job.start >= prod.job.minutes) {
      const r = RECIPES[prod.job.recipe]
      const out = prod.owned.packer ? ITEMS[r.output].product : r.output
      const got = addItem(g.stash, out, r.units, prod.job.q, cap)
      if (got) {
        prod.job = null
        state.stats.batches = (state.stats.batches ?? 0) + 1
        events.push({ type: 'batch', item: out, units: got })
      }
    }
    if (!prod.job) {
      const rep = state.player.rep ?? 0
      const pick = [g.recipe, ...Object.keys(RECIPES)].find((id) => {
        const r = RECIPES[id]
        return (
          r &&
          (!r.rep || rep >= r.rep) &&
          Object.entries(r.inputs).every(([k, n]) => countOf(g.stash, k) >= n)
        )
      })
      if (pick) {
        const r = RECIPES[pick]
        for (const [k, n] of Object.entries(r.inputs)) removeItem(g.stash, k, n)
        const eff = producers.reduce((a, m) => a + m.efficiency, 0) / producers.length
        prod.job = {
          recipe: pick,
          q: Math.min(0.97, 0.42 + eff * 0.0045 + r.bonus),
          start: now,
          minutes: Math.round(r.minutes / (1 + 0.3 * (producers.length - 1))),
          auto: true,
        }
      }
    }
    for (const m of producers) gainXp(m, 4)
  }

  // ---------- Produktionsstätten ----------
  for (const f of facs) {
    const workers = allProducers.filter((m) => m.task.property === f.id).slice(0, f.staff)
    if (workers.length) runFacility(state, f, workers, now, events, cap)
  }

  // ---------- Dealer ----------
  const driverBonus = 1 + 0.25 * Math.min(drivers.length, dealers.length)
  const hod = hour % 24
  const night = hod >= 20 || hod < 4
  for (const m of dealers) {
    const T = TERRITORY_BY_ID[m.task.territory]
    if (!T) continue
    const owner = terrState(state, T.id).owner
    const market = marketOf(state, T.district)
    const cap =
      (2 + m.efficiency / 30) *
      T.demand *
      market.demand *
      driverBonus *
      (night && T.district === 'entertainment' ? 1.5 : 1)
    const want = Math.floor(cap + rng())
    let units = 0
    let revenue = 0
    while (units < want) {
      const s = bestProduct(g.stash)
      if (!s) break
      revenue += Math.round(streetPrice(state, T.district, s.id, s.q ?? 0.5) * 0.85)
      removeItem(g.stash, s.id, 1, s.q ?? null)
      market.demand = Math.max(0.1, market.demand - 0.015 * ITEMS[s.id].risk)
      units++
    }
    if (!units) continue
    const guarded = guardedIn(T.id)
    const pPolice =
      0.0035 *
      T.security *
      units *
      (guarded ? 0.5 : 1) *
      (owner === 'player' ? 0.6 : 1) *
      (g.bribe ? 0.5 : 1)
    const st = owner && owner !== 'player' ? stance(state, owner) : null
    if (rng() < pPolice) {
      m.status = 'jailed'
      m.until = now + 1440 // nach der U-Haft zurück an die Ecke
      logEvent(state, `${m.name} wurde in ${T.name} festgenommen – die Ware ist weg.`, 'warn')
      continue
    }
    if (
      st &&
      st !== 'allied' &&
      st !== 'friendly' &&
      rng() < 0.08 * RIVAL_BY_ID[owner].aggression * (guarded ? 0.3 : 1)
    ) {
      const res = hurtMember(state, m, 25 + rng() * 35)
      rivalOf(state, owner).relation -= 6
      logEvent(
        state,
        `${RIVAL_BY_ID[owner].name} haben ${m.name} in ${T.name} überfallen${res === 'dead' ? ' – er hat es nicht überlebt' : ''}. Einnahmen weg.`,
        'warn',
      )
      continue
    }
    g.bank += revenue
    g.earned += revenue
    m.sold += units
    m.earned += revenue
    state.stats.unitsSold = (state.stats.unitsSold ?? 0) + units
    state.stats.cashEarned = (state.stats.cashEarned ?? 0) + revenue
    addInfluence(state, T.id, 'player', Math.min(3, units * 0.4))
    if (owner && owner !== 'player') rivalOf(state, owner).relation -= 1 // Geschäft auf fremdem Revier
    gainXp(m, 5 + units)
  }

  // ---------- Hitmen: Kampfaufträge ----------
  for (const m of by('contract')) {
    if (rng() < 0.07) {
      const pay = Math.round(700 + rng() * 900)
      g.bank += pay
      g.earned += pay
      m.earned += pay
      gainXp(m, 30)
      logEvent(state, `${m.name} hat einen Auftrag erledigt (+$${pay}).`, 'success')
      if (rng() < 0.15) hurtMember(state, m, 30 + rng() * 40)
    }
  }

  // ---------- Wachen und Lieutenants: Präsenz ----------
  for (const m of crewOf(state).filter((x) => ok(x) && ['guard', 'lead'].includes(x.task.kind))) {
    addInfluence(
      state,
      m.task.territory,
      'player',
      (m.task.kind === 'lead' ? 0.6 : 0.25) + m.combat / 400,
    )
    gainXp(m, 2)
  }
  // Präsenz im Revier anderer Gangs verärgert sie (Wachen, Dealer)
  for (const m of crewOf(state).filter(
    (x) => ok(x) && ['guard', 'lead', 'deal'].includes(x.task.kind),
  )) {
    const inf = terrState(state, m.task.territory).inf
    for (const r of state.rivals) if ((inf[r.id] ?? 0) > 5 && g.alliance !== r.id) r.relation -= 0.3
  }

  // ---------- Schutzgeld ----------
  for (const t of ownedBy(state, 'player')) {
    const inc = territoryIncome(state, t.id, 'player')
    g.bank += inc
    g.earned += inc
  }
}

/** Kennzahlen für das Gang-Menü (Stundenwerte geschätzt aus dem aktuellen Stand) */
export function empireSummary(state) {
  const g = state.gang
  const crew = crewOf(state)
  const owned = ownedBy(state, 'player')
  const income = owned.reduce((a, t) => a + territoryIncome(state, t.id, 'player'), 0)
  return {
    bank: Math.round(g.bank),
    members: crew.length,
    earned: Math.round(g.earned),
    spent: Math.round(g.spent),
    net: Math.round(g.earned - g.spent),
    payroll: crew.reduce((a, m) => a + m.salary, 0),
    territories: owned.length,
    protection: income,
    stash: g.stash,
    ops: g.ops ?? [],
    threats: g.threats ?? [],
    log: g.log,
  }
}
