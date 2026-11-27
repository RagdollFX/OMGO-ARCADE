// Marktgeschehen (reine Logik): zeitlich begrenzte Ereignisse verschieben Preise je Bezirk bzw. Produkt, dazu die
// Produktkennzahlen für die Geschäfts-App (Seltenheit, Herstellungskosten, Verkaufspreis, Nachfrage, Zeit, Risiko).
//
//   state.marketEvents = [{ id, kind, district | null, product | null, factor, until (Tag), text }]
// Jeden Tag kann ein neues Ereignis dazukommen; abgelaufene verschwinden. Der Faktor wirkt im Straßenpreis
// (shared/economy.js streetPrice) – für den Spieler wie für seine Dealer.
import { ITEMS } from './items.js'
import { RECIPES } from './production.js'
import { DISTRICTS } from './districts.js'

const PRODUCTS = ['neon', 'velvet', 'static']
const TEMPLATES = [
  {
    kind: 'festival',
    district: 'entertainment',
    factor: 1.45,
    days: 2,
    text: (d) => `Festival in ${d}: Partyvolk zahlt jeden Preis.`,
  },
  {
    kind: 'tourists',
    district: 'downtown',
    factor: 1.3,
    days: 2,
    text: (d) => `Messe in ${d}: reiche Besucher in der Stadt.`,
  },
  {
    kind: 'raidwave',
    district: null,
    factor: 0.65,
    days: 2,
    text: (d) => `Großrazzia in ${d}: die Kundschaft ist vorsichtig.`,
  },
  {
    kind: 'shortage',
    product: true,
    factor: 1.4,
    days: 3,
    text: (p) => `Knappheit: ${p} ist kaum zu bekommen – die Preise steigen.`,
  },
  {
    kind: 'glut',
    product: true,
    factor: 0.7,
    days: 3,
    text: (p) => `Schwemme: zu viel ${p} auf der Straße – die Preise fallen.`,
  },
  {
    kind: 'heatwave',
    district: 'hills',
    factor: 1.25,
    days: 2,
    text: (d) => `Poolpartys in ${d}: gute Nachfrage.`,
  },
]
const BUSY = ['downtown', 'entertainment', 'projects', 'suburbs', 'harbor', 'hills', 'industrial']

export const eventsOf = (state) => (state.marketEvents ??= [])

/** Neuer Tag: Abgelaufenes entfernen, evtl. ein neues Ereignis (Rückgabe: neue Ereignisse) */
export function rollMarketEvents(state, day, rng) {
  const list = eventsOf(state)
  state.marketEvents = list.filter((e) => e.until >= day)
  const out = []
  if (state.marketEvents.length < 3 && rng() < 0.6) {
    const T = TEMPLATES[Math.floor(rng() * TEMPLATES.length)]
    const e = {
      id: `${day}-${T.kind}`,
      kind: T.kind,
      district: null,
      product: null,
      factor: T.factor,
      until: day + T.days,
    }
    if (T.product) {
      e.product = PRODUCTS[Math.floor(rng() * PRODUCTS.length)]
      e.text = T.text(ITEMS[e.product].name)
    } else {
      e.district = T.district ?? BUSY[Math.floor(rng() * BUSY.length)]
      e.text = T.text(DISTRICTS[e.district].name)
    }
    if (
      !state.marketEvents.some(
        (x) => x.kind === e.kind && x.district === e.district && x.product === e.product,
      )
    ) {
      state.marketEvents.push(e)
      out.push(e)
    }
  }
  return out
}

/** Preisfaktor aus laufenden Ereignissen */
export function marketFactor(state, district, product) {
  let f = 1
  for (const e of state.marketEvents ?? [])
    if ((!e.district || e.district === district) && (!e.product || e.product === product))
      f *= e.factor
  return f
}

/** Produktkennzahlen (Geschäfts-App) */
export function productInfo(state, priceOf) {
  return PRODUCTS.map((id) => {
    const it = ITEMS[id]
    const recipe = Object.entries(RECIPES).find(([, r]) => ITEMS[r.output].product === id)
    const [rid, r] = recipe
    const cost = Object.entries(r.inputs).reduce((a, [k, n]) => a + ITEMS[k].price * n, 0) / r.units
    const prices = Object.keys(DISTRICTS)
      .filter((d) => d !== 'outskirts')
      .map((d) => ({ d, name: DISTRICTS[d].name, price: priceOf(d, id, 0.8) }))
      .sort((a, b) => b.price - a.price)
    return {
      id,
      recipe: rid,
      name: it.name,
      color: it.color,
      rarity: it.risk >= 2 ? 'Selten' : it.risk > 1 ? 'Gehoben' : 'Verbreitet',
      cost: Math.round(cost * 10) / 10,
      base: it.base,
      minutes: r.minutes,
      risk: it.risk,
      best: prices[0],
      worst: prices[prices.length - 1],
      market: Math.round(prices.reduce((a, p) => a + p.price, 0) / prices.length),
    }
  })
}
