// Immobilien (reine Logik): echte Gebäude der Stadt, die man kaufen oder mieten kann.
//
// Jede Immobilie hat: Kaufpreis, Miete, laufende Kosten, Standort, Größe, Lagerkapazität, Produktionslinien,
// Mitarbeiterplätze, Garagenplätze, Sicherheit, Entdeckungsrisiko, Funktion und Ausbaustufen (0 … 3).
//   apartment  Wohnung: Unterschlupf, etwas Lager
//   cellar     Haus mit verstecktem Keller: kleine Produktion, wenig auffällig
//   garage     Garage: Fahrzeuge einstellen
//   shop       Ladengeschäft: Tarnfirma mit täglichem Umsatz
//   warehouse  Lagerhalle: viel Lager, Fahrzeuge, mittlere Produktion – taugt als Hauptquartier
//   factory    Industriegebäude: große Produktionsanlage, auffällig
//   office     Büro: Hauptquartier
//   villa      Luxusvilla: Prestige (Ruf), Lager, Garage – taugt als Hauptquartier
// Gespeichert wird nur der Besitz: state.properties = [{ id, mode: 'own' | 'rent', level, since }].
import { cellDistrict, DISTRICTS } from './districts.js'
import { territoryAt } from './territories.js'

export const KINDS = {
  apartment: {
    name: 'Wohnung',
    icon: 'mdi-home-city',
    base: 22000,
    storage: 60,
    lines: 0,
    staff: 0,
    garage: 0,
    security: 0.3,
    detect: 0,
    income: 0,
    hq: false,
  },
  cellar: {
    name: 'Haus mit Keller',
    icon: 'mdi-home-floor-negative-1',
    base: 38000,
    storage: 80,
    lines: 1,
    staff: 2,
    garage: 1,
    security: 0.45,
    detect: 0.03,
    income: 0,
    hq: false,
  },
  garage: {
    name: 'Garage',
    icon: 'mdi-garage',
    base: 16000,
    storage: 20,
    lines: 0,
    staff: 0,
    garage: 3,
    security: 0.3,
    detect: 0,
    income: 0,
    hq: false,
  },
  shop: {
    name: 'Ladengeschäft',
    icon: 'mdi-storefront',
    base: 45000,
    storage: 40,
    lines: 0,
    staff: 1,
    garage: 0,
    security: 0.25,
    detect: 0,
    income: 380,
    hq: false,
  },
  warehouse: {
    name: 'Lagerhalle',
    icon: 'mdi-warehouse',
    base: 90000,
    storage: 400,
    lines: 2,
    staff: 4,
    garage: 4,
    security: 0.35,
    detect: 0.05,
    income: 0,
    hq: true,
  },
  factory: {
    name: 'Industriegebäude',
    icon: 'mdi-factory',
    base: 160000,
    storage: 300,
    lines: 4,
    staff: 8,
    garage: 2,
    security: 0.3,
    detect: 0.08,
    income: 0,
    hq: false,
  },
  office: {
    name: 'Büro',
    icon: 'mdi-office-building',
    base: 120000,
    storage: 120,
    lines: 0,
    staff: 0,
    garage: 2,
    security: 0.55,
    detect: 0,
    income: 0,
    hq: true,
  },
  villa: {
    name: 'Luxusvilla',
    icon: 'mdi-pool',
    base: 260000,
    storage: 150,
    lines: 0,
    staff: 0,
    garage: 3,
    security: 0.6,
    detect: 0,
    income: 0,
    hq: true,
    prestige: 1,
  },
}
const BY_TYPE = {
  apartment: 'apartment',
  house: 'cellar',
  shed: 'garage',
  shops: 'shop',
  warehouse: 'warehouse',
  factory: 'factory',
  office: 'office',
  villa: 'villa',
}
export const MAX_LEVEL = 3
export const RENT_DAYS = 120 // Miete je Tag = Preis / 120

let catalog = null
/** Alle kauf- bzw. mietbaren Gebäude der Stadt (deterministisch, ohne Landmarken und begehbare Läden) */
export function propertyCatalog(city) {
  if (catalog) return catalog
  catalog = []
  for (const cell of city.cells.values()) {
    const d = cellDistrict(cell.i, cell.j)
    if (d === 'edge') continue
    cell.buildings.forEach((b, n) => {
      const kind = BY_TYPE[b.type]
      if (!kind || b.landmark || b.enter || !b.door) return
      // nicht jedes Haus und jeder Laden steht zum Verkauf
      if ((kind === 'cellar' || kind === 'shop') && (cell.i * 7 + cell.j * 13 + n) % 4 !== 0) return
      const K = KINDS[kind]
      const area = (b.x1 - b.x0) * (b.z1 - b.z0)
      const wealth = DISTRICTS[d]?.wealth ?? 0.4
      const size = Math.max(0.6, Math.min(1.8, area / 260))
      const price = Math.round((K.base * (0.55 + wealth * 0.9) * size) / 500) * 500
      const t = territoryAt(b.door.x, b.door.z)
      catalog.push({
        id: b.id,
        kind,
        name: `${K.name} · ${t?.name ?? DISTRICTS[d].name}`,
        district: d,
        territory: t?.id ?? null,
        price,
        area: Math.round(area),
        door: {
          x: b.door.x + b.door.nx * 1.8,
          z: b.door.z + b.door.nz * 1.8,
          nx: b.door.nx,
          nz: b.door.nz,
        },
      })
    })
  }
  return catalog
}
export const propertyById = (city, id) => propertyCatalog(city).find((p) => p.id === id) ?? null

export const ownedProps = (state) => (state.properties ??= [])
export const holding = (state, id) => ownedProps(state).find((p) => p.id === id) ?? null

/** Werte einer Immobilie inkl. Ausbaustufe */
export function stats(p, level = 0) {
  const K = KINDS[p.kind]
  const up = 1 + level * 0.5
  return {
    storage: Math.round(K.storage * up),
    lines: K.lines ? K.lines + level : 0,
    staff: K.staff ? K.staff + level * 2 : 0,
    garage: K.garage ? K.garage + Math.floor(level / 2) : 0,
    security: Math.min(0.95, K.security + level * 0.15),
    detect: K.detect,
    income: Math.round(K.income * (0.6 + (DISTRICTS[p.district]?.wealth ?? 0.4) * 0.8) * up),
    upkeep: Math.round((p.price * 0.006 * up) / 5) * 5,
    rent: Math.round(p.price / RENT_DAYS / 5) * 5,
    upgrade: level < MAX_LEVEL ? Math.round((p.price * (0.25 + level * 0.15)) / 500) * 500 : 0,
    prestige: K.prestige ?? 0,
  }
}

function pay(state, cost) {
  const g = state.gang
  if (state.player.cash >= cost) state.player.cash -= cost
  else if (g && g.bank + state.player.cash >= cost) {
    g.bank -= cost - state.player.cash
    state.player.cash = 0
  } else return false
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + cost
  return true
}

export function buyProperty(state, city, id, mode = 'own') {
  const p = propertyById(city, id)
  if (!p) return { ok: false, error: 'Unbekannte Immobilie' }
  const h = holding(state, id)
  if (h?.mode === 'own') return { ok: false, error: 'Gehört dir schon.' }
  const s = stats(p)
  const cost = mode === 'rent' ? s.rent * 3 : p.price // Miete: Kaution = drei Tagesmieten
  if (h && mode === 'rent') return { ok: false, error: 'Mietest du schon.' }
  if (!pay(state, cost)) return { ok: false, error: `Kostet $${cost.toLocaleString('de-DE')}.` }
  if (h) {
    h.mode = 'own'
  } else ownedProps(state).push({ id, mode, level: 0, since: state.clock.day })
  state.stats.properties = ownedProps(state).length
  return { ok: true, cost }
}

/** Verkaufen (70 % von Preis und Ausbau) bzw. Mietvertrag kündigen */
export function sellProperty(state, city, id) {
  const p = propertyById(city, id)
  const h = holding(state, id)
  if (!p || !h) return { ok: false, error: 'Gehört dir nicht.' }
  if (state.gang?.hqProperty === id) return { ok: false, error: 'Das ist dein Hauptquartier.' }
  if ((state.garage ?? []).some((v) => v.at === id))
    return { ok: false, error: 'Erst die Fahrzeuge dort ausparken.' }
  let back = 0
  if (h.mode === 'own') {
    let invested = p.price
    for (let l = 0; l < h.level; l++) invested += stats(p, l).upgrade
    back = Math.round(invested * 0.7)
    state.player.cash += back
  }
  state.properties = ownedProps(state).filter((x) => x !== h)
  delete state.facilities?.[id]
  return { ok: true, back }
}

export function upgradeProperty(state, city, id) {
  const p = propertyById(city, id)
  const h = holding(state, id)
  if (!p || !h) return { ok: false, error: 'Gehört dir nicht.' }
  if (h.mode !== 'own') return { ok: false, error: 'Mietobjekte kann man nicht ausbauen.' }
  if (h.level >= MAX_LEVEL) return { ok: false, error: 'Voll ausgebaut.' }
  const cost = stats(p, h.level).upgrade
  if (!pay(state, cost))
    return { ok: false, error: `Ausbau kostet $${cost.toLocaleString('de-DE')}.` }
  h.level++
  return { ok: true, cost }
}

/** Tägliche Kosten (Unterhalt bzw. Miete) und Einnahmen (Tarnfirmen, Prestige). Rückgabe { cost, income, lost } */
export function propertyDay(state, city) {
  let cost = 0
  let income = 0
  const lost = []
  for (const h of [...ownedProps(state)]) {
    const p = propertyById(city, h.id)
    if (!p) continue
    const s = stats(p, h.level)
    const due = h.mode === 'rent' ? s.rent : s.upkeep
    if (pay(state, due)) cost += due
    else if (h.mode === 'rent') {
      // Miete nicht bezahlt: Vertrag endet
      state.properties = ownedProps(state).filter((x) => x !== h)
      lost.push(p.name)
      continue
    }
    if (s.income) {
      const g = state.gang
      if (g) {
        g.bank += s.income
        g.earned += s.income
      } else state.player.cash += s.income
      income += s.income
    }
    if (s.prestige) state.player.rep = (state.player.rep ?? 0) + s.prestige
  }
  return { cost, income, lost }
}

/** Summen über alle Immobilien */
export function portfolio(state, city) {
  let storage = 0
  let garage = 0
  for (const h of ownedProps(state)) {
    const p = propertyById(city, h.id)
    if (!p) continue
    const s = stats(p, h.level)
    storage += s.storage
    garage += s.garage
  }
  return { storage, garage }
}

/** Produktionsstätten (Immobilien mit Linien) */
export function facilities(state, city) {
  return ownedProps(state)
    .map((h) => ({ h, p: propertyById(city, h.id) }))
    .filter(({ p }) => p && KINDS[p.kind].lines)
    .map(({ h, p }) => ({ ...p, level: h.level, mode: h.mode, ...stats(p, h.level) }))
}
