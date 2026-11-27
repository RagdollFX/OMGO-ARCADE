// Produktion (reine Logik, fiktive Substanzen, abstrakter Prozess):
//
//   1. Geräte im Apartment aufstellen (Mischstation, Verpackungstisch – beim Großhändler gekauft)
//   2. Mischen: Rezept wählen, Zutaten werden verbraucht. Die Qualität kommt aus einem kurzen Geschicklichkeitsspiel
//      (Zeiger im grünen Bereich stoppen) und den Zutaten.
//   3. Die Charge reift über Spielzeit – auch wenn der Spieler unterwegs ist (Zeit = Tag · 1440 + Minute).
//   4. Abholen → Rohware; am Verpackungstisch zu verkaufsfertiger Ware verpacken.
// Später übernehmen Mitarbeiter diese Schritte (Milestone 4) – dieselben Funktionen, anderer Auslöser.
import { ITEMS } from './items.js'
import { addItem, countOf, removeItem } from './inventory.js'

export const RECIPES = {
  neon: {
    name: 'Neon Dust',
    inputs: { powder: 2, aroma: 1, bags: 1 },
    output: 'bulk-neon',
    units: 14,
    minutes: 90,
    bonus: 0,
  },
  velvet: {
    name: 'Velvet Haze',
    inputs: { powder: 2, aroma: 1, binder: 1, bags: 1 },
    output: 'bulk-velvet',
    units: 14,
    minutes: 120,
    bonus: 0.05,
  },
  static: {
    name: 'Blue Static',
    inputs: { powder: 2, binder: 1, crystal: 1, bags: 1 },
    output: 'bulk-static',
    units: 14,
    minutes: 180,
    bonus: 0.1,
    rep: 8,
  },
}

export const absMinute = (state) => state.clock.day * 1440 + state.clock.minute

export function productionOf(state) {
  return (state.production ??= { owned: { mixer: false, packer: false }, job: null })
}

/** Qualität aus dem Geschicklichkeitsspiel (Zeigerposition 0 … 1, Ziel 0,5) */
export const skillQuality = (needle) =>
  Math.max(0.15, Math.min(1, 1 - Math.abs(needle - 0.5) * 2.1))

export function canMix(state, recipeId) {
  const r = RECIPES[recipeId]
  const p = productionOf(state)
  if (!r) return { ok: false, error: 'Unbekanntes Rezept' }
  if (!p.owned.mixer) return { ok: false, error: 'Keine Mischstation' }
  if (p.job) return { ok: false, error: 'Die Station ist belegt' }
  if (r.rep && (state.player.rep ?? 0) < r.rep) return { ok: false, error: `Ruf ${r.rep} nötig` }
  for (const [id, n] of Object.entries(r.inputs))
    if (countOf(state.inventory, id) < n) return { ok: false, error: `Es fehlt: ${ITEMS[id].name}` }
  return { ok: true }
}

/** Charge starten. needle = Ergebnis des Geschicklichkeitsspiels */
export function startMix(state, recipeId, needle) {
  const check = canMix(state, recipeId)
  if (!check.ok) return check
  const r = RECIPES[recipeId]
  for (const [id, n] of Object.entries(r.inputs)) removeItem(state.inventory, id, n)
  const q = Math.min(1, skillQuality(needle) * 0.85 + r.bonus + 0.1)
  productionOf(state).job = { recipe: recipeId, q, start: absMinute(state), minutes: r.minutes }
  return { ok: true, q }
}

export function jobProgress(state) {
  const job = productionOf(state).job
  if (!job) return 0
  return Math.min(1, (absMinute(state) - job.start) / job.minutes)
}

/** Fertige Charge abholen → Rohware ins Inventar */
export function collect(state) {
  const p = productionOf(state)
  const job = p.job
  if (!job || jobProgress(state) < 1) return { ok: false, error: 'Noch nicht fertig' }
  const r = RECIPES[job.recipe]
  const got = addItem(state.inventory, r.output, r.units, job.q)
  if (got < r.units) return { ok: false, error: 'Zu viel Gepäck – erst Platz schaffen' }
  p.job = null
  state.stats.batches = (state.stats.batches ?? 0) + 1
  return { ok: true, units: r.units, q: job.q, item: r.output }
}

/** Rohware verpacken (am Verpackungstisch) → Ware gleicher Qualität. Rückgabe: Anzahl verpackt */
export function packAll(state) {
  const p = productionOf(state)
  if (!p.owned.packer) return { ok: false, error: 'Kein Verpackungstisch' }
  let n = 0
  for (const s of [...state.inventory]) {
    const it = ITEMS[s.id]
    if (it?.cat !== 'bulk') continue
    const k = s.n
    if (!removeItem(state.inventory, s.id, k, s.q ?? null)) continue
    addItem(state.inventory, it.product, k, s.q)
    n += k
  }
  return n ? { ok: true, units: n } : { ok: false, error: 'Keine Rohware dabei' }
}
