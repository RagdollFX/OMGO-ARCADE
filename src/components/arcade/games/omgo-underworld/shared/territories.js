// Territorien (reine Logik): die Stadt ist in 5 × 5 Gebiete zu je 2 × 2 Blöcken geteilt.
//
// Jedes Gebiet: Name, Größe, Bevölkerung, Nachfrage, Wirtschaftswert, Sicherheit (Polizeipräsenz), strategische
// Bedeutung (Landmarken, Lage) – aus der Stadt abgeleitet und fest. Veränderlich ist nur der Einfluss je Gang
// (0 … 100, Summe ≤ 100) und daraus der Besitzer: wer mindestens 50 Einfluss hat und vorn liegt.
// Gespeichert werden nur die veränderlichen Werte (state.territories = [{ id, inf: { gang: n } }]).
import { CITY } from './config.js'
import { cellDistrict, DISTRICTS, LANDMARK_BY_CELL } from './districts.js'
import { crowdFactor } from './crowd.js'

export const TILE = 2 // Blöcke je Gebietsseite
export const TILES = CITY.grid / TILE
const SIZE = CITY.cell * TILE

const NAMES = [
  'Crown Heights',
  'Ridgewood',
  'Kingsway',
  'Old Mill',
  'Pinewood',
  'Ash Row',
  'Liberty Square',
  'Glass Quarter',
  'Vine Street',
  'Eastgate',
  'Ninth Ward',
  'Founders Row',
  'The Strip',
  'Velvet Lane',
  'Cedar Park',
  'Cinder Yards',
  'Low Market',
  'Lantern Row',
  'Foundry Hill',
  'Saltwater',
  'Southfield',
  'Rail Junction',
  'Copper Flats',
  'Dockside',
  'Pier End',
]

/** Wirtschaftswert je Stunde (vollständige Kontrolle) und Nachfrage-Grundwert je Bezirk */
const VALUE = {
  downtown: 130,
  entertainment: 120,
  hills: 100,
  suburbs: 60,
  park: 55,
  harbor: 75,
  industrial: 70,
  projects: 45,
  outskirts: 25,
}

function build() {
  const list = []
  for (let tj = 0; tj < TILES; tj++)
    for (let ti = 0; ti < TILES; ti++) {
      const cells = []
      const count = {}
      let pop = 0
      let security = 0
      let value = 0
      let landmarks = 0
      for (let j = tj * TILE; j < (tj + 1) * TILE; j++)
        for (let i = ti * TILE; i < (ti + 1) * TILE; i++) {
          const d = cellDistrict(i, j)
          cells.push([i, j])
          count[d] = (count[d] ?? 0) + 1
          // Anwohner (auch am Stadtrand) + Tagesbetrieb nach Bezirk
          pop += 150 + Math.round((crowdFactor(d, 14) + crowdFactor(d, 21)) * 900)
          security += DISTRICTS[d]?.police ?? 0.3
          value += VALUE[d] ?? 60
          if (LANDMARK_BY_CELL.has(`${i},${j}`)) landmarks++
        }
      const district = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0]
      const central = 1 - Math.hypot(ti - 2, tj - 2) / 2.9
      list.push({
        id: `t${ti}-${tj}`,
        ti,
        tj,
        name: NAMES[tj * TILES + ti],
        district,
        cells,
        size: SIZE * SIZE,
        population: pop,
        demand: +(0.6 + (DISTRICTS[district]?.wealth ?? 0.3) * 0.6).toFixed(2),
        value: Math.round(value / cells.length),
        security: +(security / cells.length).toFixed(2),
        strategic:
          Math.round((landmarks * 2 + central * 3 + (district === 'downtown' ? 2 : 0)) * 10) / 10,
        cx: (ti + 0.5) * SIZE,
        cz: (tj + 0.5) * SIZE,
      })
    }
  return list
}

export const TERRITORIES = build()
export const TERRITORY_BY_ID = Object.fromEntries(TERRITORIES.map((t) => [t.id, t]))

/** Gebiet an einer Weltposition (oder null außerhalb) */
export function territoryAt(x, z) {
  const ti = Math.floor(x / SIZE)
  const tj = Math.floor(z / SIZE)
  if (ti < 0 || tj < 0 || ti >= TILES || tj >= TILES) return null
  return TERRITORIES[tj * TILES + ti]
}

/** Nachbargebiete (4er-Nachbarschaft) */
export function neighbors(id) {
  const t = TERRITORY_BY_ID[id]
  const out = []
  for (const [a, b] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const ti = t.ti + a
    const tj = t.tj + b
    if (ti >= 0 && tj >= 0 && ti < TILES && tj < TILES) out.push(TERRITORIES[tj * TILES + ti])
  }
  return out
}

/** Veränderlicher Zustand eines Gebiets im Spielstand */
export function terrState(state, id) {
  state.territories ??= []
  let t = state.territories.find((x) => x.id === id)
  if (!t) state.territories.push((t = { id, inf: {}, owner: null }))
  return t
}

/** Besitzer aus dem Einfluss: ≥ 50 und vorn, sonst niemand */
export function ownerOf(inf) {
  let best = null
  let bv = 49.999
  for (const [g, v] of Object.entries(inf)) if (v > bv) [best, bv] = [g, v]
  return best
}

/**
 * Einfluss einer Gang ändern (positiv: auf Kosten der anderen, anteilig). Hält die Summe ≤ 100 und
 * aktualisiert den Besitzer. Rückgabe: { before, after } Besitzer
 */
export function addInfluence(state, id, gang, amount) {
  const t = terrState(state, id)
  const before = t.owner
  const inf = t.inf
  const cur = inf[gang] ?? 0
  const next = Math.max(0, Math.min(100, cur + amount))
  inf[gang] = next
  // andere verlieren anteilig, falls die Summe über 100 steigt
  let sum = Object.values(inf).reduce((a, b) => a + b, 0)
  if (sum > 100) {
    const others = Object.keys(inf).filter((g) => g !== gang && inf[g] > 0)
    const otherSum = others.reduce((a, g) => a + inf[g], 0)
    const cut = sum - 100
    for (const g of others) inf[g] = Math.max(0, inf[g] - (cut * inf[g]) / otherSum)
  }
  for (const g of Object.keys(inf)) if (inf[g] < 0.05) delete inf[g]
  sum = Object.values(inf).reduce((a, b) => a + b, 0)
  t.owner = ownerOf(inf)
  return { before, after: t.owner }
}

export const influence = (state, id, gang) => terrState(state, id).inf[gang] ?? 0
export const ownerAt = (state, id) => terrState(state, id).owner

/** Alle Gebiete einer Gang */
export const ownedBy = (state, gang) =>
  TERRITORIES.filter((t) => terrState(state, t.id).owner === gang)

/** Startverteilung: jede KI-Gang hält ihr Hauptquartier und Gebiete ihres Stammbezirks */
export function seedTerritories(state, rivals) {
  state.territories = TERRITORIES.map((t) => ({ id: t.id, inf: {}, owner: null }))
  for (const g of rivals) {
    for (const t of TERRITORIES) {
      let v = 0
      if (t.id === g.hq) v = 90
      else if (t.district === g.home) v = 58
      else if (neighbors(g.hq).some((n) => n.id === t.id)) v = 30
      if (v) addInfluence(state, t.id, g.id, v)
    }
  }
}

/** Einkommen eines Gebiets je Stunde für eine Gang (Schutzgeld, anteilig nach Einfluss, nur als Besitzer) */
export function territoryIncome(state, id, gang) {
  const st = terrState(state, id)
  if (st.owner !== gang) return 0
  return Math.round(TERRITORY_BY_ID[id].value * (st.inf[gang] / 100))
}
