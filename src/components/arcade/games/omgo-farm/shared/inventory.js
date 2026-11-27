// Slot-Inventar: inv.slots = [{ id, n } | null], die ersten INVENTORY.hotbar Slots sind die Hotbar.
import { INVENTORY } from './config.js'
import { ITEMS } from './items.js'

const stackOf = (id) => ITEMS[id]?.stack ?? INVENTORY.stack

export function createInventory(size = INVENTORY.hotbar + INVENTORY.bag) {
  return { slots: Array.from({ length: size }, () => null) }
}

/** Inventar vergrößern (Lagerschuppen). Bestehende Slots bleiben erhalten. */
export function resizeInventory(inv, size) {
  while (inv.slots.length < size) inv.slots.push(null)
}

export function countItem(inv, id) {
  let n = 0
  for (const s of inv.slots) if (s?.id === id) n += s.n
  return n
}

/** Wie viele Stück passen noch hinein? */
export function spaceFor(inv, id) {
  const max = stackOf(id)
  let room = 0
  for (const s of inv.slots) {
    if (!s) room += max
    else if (s.id === id) room += max - s.n
  }
  return room
}

/**
 * Gegenstände hinzufügen: erst auf vorhandene Stapel, dann in freie Slots (Hotbar zuerst).
 * Gibt die Anzahl zurück, die NICHT mehr hineingepasst hat.
 */
export function addItem(inv, id, n = 1) {
  if (!ITEMS[id] || n <= 0) return n
  const max = stackOf(id)
  let left = n
  for (const s of inv.slots) {
    if (left <= 0) break
    if (s?.id === id && s.n < max) {
      const k = Math.min(max - s.n, left)
      s.n += k
      left -= k
    }
  }
  for (let i = 0; i < inv.slots.length && left > 0; i++) {
    if (inv.slots[i]) continue
    const k = Math.min(max, left)
    inv.slots[i] = { id, n: k }
    left -= k
  }
  return left
}

/** Entfernt n Stück (bevorzugt aus Slot `prefer`). Ohne Änderung false, wenn nicht genug vorhanden ist. */
export function removeItem(inv, id, n = 1, prefer = -1) {
  if (n <= 0) return true
  if (countItem(inv, id) < n) return false
  let left = n
  const order = prefer >= 0 ? [prefer, ...inv.slots.keys()] : [...inv.slots.keys()]
  for (const i of order) {
    const s = inv.slots[i]
    if (left <= 0) break
    if (s?.id !== id) continue
    const k = Math.min(s.n, left)
    s.n -= k
    left -= k
    if (s.n <= 0) inv.slots[i] = null
  }
  return true
}

/**
 * Slot `from` auf Slot `to` ziehen: gleiche Gegenstände werden gestapelt, sonst getauscht.
 * amount: nur einen Teil verschieben (z. B. halber Stapel); Teilmengen landen nur auf leeren/gleichen Slots.
 */
export function moveSlot(inv, from, to, amount = null) {
  if (from === to) return false
  const a = inv.slots[from]
  const b = inv.slots[to]
  if (!a || to < 0 || to >= inv.slots.length) return false
  const k = amount == null ? a.n : Math.max(1, Math.min(a.n, amount))
  if (b && b.id === a.id) {
    const room = stackOf(a.id) - b.n
    const moved = Math.min(room, k)
    if (moved <= 0) {
      if (amount != null) return false
      inv.slots[from] = b
      inv.slots[to] = a
      return true
    }
    b.n += moved
    a.n -= moved
    if (a.n <= 0) inv.slots[from] = null
    return true
  }
  if (!b) {
    if (k >= a.n) {
      inv.slots[to] = a
      inv.slots[from] = null
    } else {
      inv.slots[to] = { id: a.id, n: k }
      a.n -= k
    }
    return true
  }
  if (amount != null && k < a.n) return false
  inv.slots[from] = b
  inv.slots[to] = a
  return true
}

/** Schnellverschieben zwischen Hotbar und Rucksack (Shift-Klick). */
export function quickMove(inv, from) {
  const s = inv.slots[from]
  if (!s) return false
  const hot = INVENTORY.hotbar
  const range = from < hot ? [hot, inv.slots.length] : [0, hot]
  for (let i = range[0]; i < range[1]; i++) {
    const t = inv.slots[i]
    if (t?.id === s.id && t.n < stackOf(s.id)) {
      moveSlot(inv, from, i)
      if (!inv.slots[from]) return true
    }
  }
  for (let i = range[0]; i < range[1]; i++) {
    if (!inv.slots[i]) return moveSlot(inv, from, i)
  }
  return false
}

export function slotItem(inv, index) {
  const s = inv.slots[index]
  return s ? (ITEMS[s.id] ?? null) : null
}
