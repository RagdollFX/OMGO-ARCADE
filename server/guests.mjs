// Gäste (Arcade ohne Account) heißen „Gast“. Sind mehrere Gäste in derselben Lobby, bekommen alle eine
// Nummer („Gast 1“, „Gast 2“ …). Die Nummer bleibt stabil, solange der Gast in der Lobby ist; freie Nummern
// werden wiederverwendet.

export const GUEST_NAME = 'Gast'

/**
 * Namen aller Gäste einer Lobby neu setzen.
 * @param members Clients der Lobby ({ guest, guestNo, name })
 * @returns die Clients, deren Name sich geändert hat
 */
export function nameGuests(members) {
  const guests = members.filter((c) => c?.guest)
  const used = new Set(guests.map((c) => c.guestNo).filter(Boolean))
  for (const c of guests) {
    if (c.guestNo) continue
    let n = 1
    while (used.has(n)) n++
    c.guestNo = n
    used.add(n)
  }
  const changed = []
  for (const c of guests) {
    const name = guests.length > 1 ? `${GUEST_NAME} ${c.guestNo}` : GUEST_NAME
    if (c.name !== name) {
      c.name = name
      changed.push(c)
    }
  }
  return changed
}

/** Gast verlässt die Lobby: Nummer freigeben. */
export function releaseGuest(c) {
  if (!c?.guest) return
  c.guestNo = null
  c.name = GUEST_NAME
}
