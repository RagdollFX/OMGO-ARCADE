// Inventar (reine Logik): Stapel je Gegenstand, Ware zusätzlich nach Qualität getrennt.
//
// state.inventory = [{ id, n, q? }] – q (0 … 1) nur bei Rohware/Ware. Gewicht begrenzt das Tragen (CARRY).
import { ITEMS, CARRY, isIllegal } from './items.js'

export const weightOf = (inv) => inv.reduce((w, s) => w + (ITEMS[s.id]?.weight ?? 0) * s.n, 0)
export const countOf = (inv, id) => inv.reduce((n, s) => n + (s.id === id ? s.n : 0), 0)

/** Hinzufügen. Gibt die tatsächlich aufgenommene Menge zurück (Gewichtsgrenze cap, Standard: Taschen). */
export function addItem(inv, id, n = 1, q = null, cap = CARRY) {
  const it = ITEMS[id]
  if (!it || n <= 0) return 0
  const free = cap - weightOf(inv)
  const fit = it.weight > 0 ? Math.min(n, Math.floor(free / it.weight + 1e-9)) : n
  if (fit <= 0) return 0
  const qq = q == null ? null : Math.round(q * 20) / 20 // Qualität in 5-%-Stufen (bündelt Stapel)
  const stack = inv.find((s) => s.id === id && (s.q ?? null) === qq)
  if (stack) stack.n += fit
  else inv.push(qq == null ? { id, n: fit } : { id, n: fit, q: qq })
  return fit
}

/** Entfernen (bei Ware: zuerst die beste Qualität, wenn nicht anders angegeben). Rückgabe: entfernte Stapelteile */
export function removeItem(inv, id, n = 1, q = undefined) {
  if (countOf(inv, id) < n) return null
  const taken = []
  const stacks = inv
    .filter((s) => s.id === id && (q === undefined || (s.q ?? null) === q))
    .sort((a, b) => (b.q ?? 0) - (a.q ?? 0))
  let left = n
  for (const s of stacks) {
    const k = Math.min(left, s.n)
    s.n -= k
    left -= k
    taken.push({ id, n: k, q: s.q ?? null })
    if (!left) break
  }
  for (let i = inv.length - 1; i >= 0; i--) if (inv[i].n <= 0) inv.splice(i, 1)
  return left ? null : taken
}

/** Beste verfügbare Ware (für den Straßenverkauf) */
export function bestProduct(inv) {
  return (
    inv
      .filter((s) => ITEMS[s.id]?.cat === 'product' && s.n > 0)
      .sort((a, b) => ITEMS[b.id].base * (0.5 + b.q) - ITEMS[a.id].base * (0.5 + a.q))[0] ?? null
  )
}

/** Illegales entfernen (Festnahme). Rückgabe: Liste entfernter Stapel */
export function confiscate(inv) {
  const gone = inv.filter((s) => isIllegal(s.id))
  for (let i = inv.length - 1; i >= 0; i--) if (isIllegal(inv[i].id)) inv.splice(i, 1)
  return gone
}

/** Prüfen/Reparieren (Spielstand) */
export function sanitizeInventory(raw, cap = CARRY) {
  const out = []
  if (!Array.isArray(raw)) return out
  for (const s of raw) {
    if (!s || !ITEMS[s.id]) continue
    const n = Math.floor(Number(s.n))
    if (!(n > 0)) continue
    const q = s.q == null ? null : Math.min(1, Math.max(0, Number(s.q) || 0))
    addItem(out, s.id, Math.min(n, 100000), q, cap)
  }
  return out
}
