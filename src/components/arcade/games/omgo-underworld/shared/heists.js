// Banküberfall (reine Logik, bewusst spielerisch): Freischaltung, Planung, Phasen, Beute, Aufteilung.
//
//   Freischaltung  eigene Gang, Ruf 35, Abklingzeit drei Tage
//   Planung        2–4 Kämpfer (Enforcer, Hitmen, Lieutenants, Fahrer) und eine Einbruchsausrüstung (Pfandhaus)
//   Phasen         approach  zur First Liberty Bank (die Leute begleiten dich)
//                  lobby     Halle unter Kontrolle bringen: zielen hält Kunden und Personal ruhig, sonst steigt die
//                            Bedrohung – bei 100 % löst jemand Alarm aus
//                  vault     Tresor knacken (am Tresor bleiben); spätestens jetzt läuft der Alarm (3+ Sterne)
//                  escape    mit den Beutesäcken raus, die Polizei abhängen (4 Sterne beim Verlassen)
//   Aufteilung     nach der Flucht: jeder Beteiligte bekommt seinen Anteil, der Rest geht an dich
// Festnahme oder K.O. → Beute weg, Überfall gescheitert. Die Welt-Seite steht in client/heist.js.
import { ITEMS } from './items.js'
import { addItem, countOf, removeItem } from './inventory.js'
import { crewOf, gainXp } from './crew.js'
import { OP_ROLES } from './operations.js'
import { logEvent } from './gangs.js'

export const BANK = {
  name: 'First Liberty Bank',
  rep: 35,
  cooldown: 3, // Tage
  crew: [2, 4],
  drill: 28, // Sekunden am Tresor
  loot: [40000, 75000],
  share: { hitman: 0.1, lieutenant: 0.1, default: 0.07 },
}
export const BAG = ITEMS.loot.value

export const heistOf = (state) => state.heist ?? null

export function canPlan(state) {
  if (state.heist) return { ok: false, error: 'Es läuft schon ein Überfall.' }
  if (!state.gang) return { ok: false, error: 'Dafür brauchst du eine eigene Gang.' }
  if ((state.player.rep ?? 0) < BANK.rep) return { ok: false, error: `Ruf ${BANK.rep} nötig.` }
  const last = state.heists?.last ?? -99
  if (state.clock.day - last < BANK.cooldown)
    return {
      ok: false,
      error: `Die Bank ist noch in Alarmbereitschaft (noch ${BANK.cooldown - (state.clock.day - last)} Tage).`,
    }
  if (countOf(state.inventory, 'heistkit') < 1)
    return { ok: false, error: 'Es fehlt eine Einbruchsausrüstung (Pfandhaus).' }
  return { ok: true }
}

export function planHeist(state, memberIds) {
  const check = canPlan(state)
  if (!check.ok) return check
  const crew = memberIds.map((id) => crewOf(state).find((m) => m.id === id)).filter(Boolean)
  if (crew.length < BANK.crew[0] || crew.length > BANK.crew[1])
    return { ok: false, error: `${BANK.crew[0]}–${BANK.crew[1]} Leute auswählen.` }
  for (const m of crew)
    if (!OP_ROLES.has(m.role) || m.status !== 'ok' || ['op', 'heist'].includes(m.task.kind))
      return { ok: false, error: `${m.name} ist dafür nicht verfügbar.` }
  removeItem(state.inventory, 'heistkit', 1)
  for (const m of crew) m.task = { kind: 'heist', territory: null, prev: m.task }
  state.heist = {
    phase: 'approach',
    crew: crew.map((m) => m.id),
    threat: 0,
    control: 0,
    drilled: 0,
    bags: 0,
    alarm: false,
    driver: crew.some((m) => m.role === 'driver'),
  }
  logEvent(state, `Banküberfall geplant: ${crew.map((m) => m.name).join(', ')}.`)
  return { ok: true }
}

/** Beute nach Bohrfortschritt (0 … 1) – in ganzen Säcken; Rückgabe: neu gefüllte Säcke */
export function drill(state, dt, rng) {
  const h = state.heist
  if (!h || h.phase !== 'vault') return 0
  const before = h.drilled
  h.drilled = Math.min(1, h.drilled + dt / BANK.drill)
  // jede Bohrphase (1/8) gibt Säcke frei
  const total = (amount) =>
    Math.floor((amount * (BANK.loot[0] + (BANK.loot[1] - BANK.loot[0]) * (h.luck ??= rng()))) / BAG)
  const n = total(h.drilled) - total(before)
  if (n > 0) {
    const got = addItem(state.inventory, 'loot', n)
    h.bags += got
    h.lost = (h.lost ?? 0) + (n - got)
  }
  return n
}

export const bagsCarried = (state) => countOf(state.inventory, 'loot')

/** Erfolgreich entkommen: Säcke zu Geld, Anteile an die Beteiligten */
export function finishHeist(state) {
  const h = state.heist
  if (!h) return null
  const bags = bagsCarried(state)
  removeItem(state.inventory, 'loot', bags)
  const total = bags * BAG
  let paid = 0
  const crew = h.crew.map((id) => crewOf(state).find((m) => m.id === id)).filter(Boolean)
  for (const m of crew) {
    const cut = Math.round(total * (BANK.share[m.role] ?? BANK.share.default))
    paid += cut
    m.earned += cut
    m.morale = Math.min(100, m.morale + 15)
    m.loyalty = Math.min(100, m.loyalty + 5)
    gainXp(m, 80)
    m.task =
      m.task.prev && !['heist', 'op'].includes(m.task.prev.kind)
        ? m.task.prev
        : { kind: 'idle', territory: null }
  }
  const mine = total - paid
  state.player.cash += mine
  state.player.rep = (state.player.rep ?? 0) + 8
  state.stats.cashEarned = (state.stats.cashEarned ?? 0) + mine
  state.stats.heists = (state.stats.heists ?? 0) + 1
  state.heists = { last: state.clock.day, done: (state.heists?.done ?? 0) + 1 }
  state.heist = null
  logEvent(
    state,
    `Banküberfall geglückt: $${total.toLocaleString('de-DE')} Beute, $${paid.toLocaleString('de-DE')} an die Crew.`,
    'success',
  )
  return { total, paid, mine, bags }
}

/** Gescheitert (Festnahme, K.O., Abbruch): Beute weg, Leute zurück */
export function failHeist(state, reason) {
  const h = state.heist
  if (!h) return null
  removeItem(state.inventory, 'loot', bagsCarried(state))
  for (const id of h.crew) {
    const m = crewOf(state).find((x) => x.id === id)
    if (!m) continue
    m.morale = Math.max(0, m.morale - 10)
    m.task = { kind: 'idle', territory: null }
  }
  state.heists = { last: state.clock.day, done: state.heists?.done ?? 0 }
  state.heist = null
  logEvent(state, `Banküberfall gescheitert: ${reason}`, 'warn')
  return { reason }
}

export const PHASE_TEXT = {
  approach: 'Fahr zur First Liberty Bank',
  lobby: 'Halle unter Kontrolle bringen (zielen)',
  vault: 'Tresor knacken – bleib am Tresor',
  escape: 'Raus und die Polizei abhängen',
}
