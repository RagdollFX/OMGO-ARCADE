// Fahndung (reine Logik): Straftaten, Zeugen, Sterne, Suchradius, Festnahme.
//
//   Straftat   wird nur verfolgt, wenn sie jemand bemerkt: Polizisten sofort, Passanten mit Verzögerung
//              (sie fliehen und rufen dann an – wer vorher außer Gefecht ist, meldet nichts)
//   Hitze      jede gemeldete Tat erhöht die Hitze; die Stufe (0 … 5 Sterne) folgt aus der Hitze und der
//              Mindeststufe der Tat. Taten während einer Fahndung eskalieren sie weiter.
//   Abhängen   sieht kein Polizist den Spieler, läuft eine Uhr. Außerhalb des Suchradius um die letzte bekannte
//              Position reicht eine kurze Zeit, innerhalb dauert es deutlich länger. Danach ist die Fahndung vorbei.
//   Festnahme  illegale Ware und illegale Waffen weg, Geldstrafe (gedeckelt), sechs Stunden später am Revier.
import { confiscate } from './inventory.js'
import { isIllegal } from './items.js'

export const CRIMES = {
  assault: { name: 'Körperverletzung', heat: 2, min: 1 },
  shots: { name: 'Schüsse in der Öffentlichkeit', heat: 1.5, min: 1 },
  homicide: { name: 'Tötungsdelikt', heat: 7, min: 2 },
  copAssault: { name: 'Angriff auf Polizei', heat: 8, min: 3 },
  copDown: { name: 'Polizist niedergeschossen', heat: 14, min: 4 },
  carTheft: { name: 'Autodiebstahl', heat: 2, min: 1 },
  hijack: { name: 'Fahrzeugraub', heat: 3, min: 1 },
  dealing: { name: 'Drogenhandel', heat: 2.5, min: 1 },
  robbery: { name: 'Raubüberfall', heat: 8, min: 2 },
  hitAndRun: { name: 'Fahrerflucht', heat: 3, min: 1 },
  resisting: { name: 'Widerstand', heat: 2, min: 1 },
}

const STEPS = [0, 1, 7, 16, 28, 44] // Hitze → Stufe

export const levelFromHeat = (heat) => {
  let l = 0
  for (let n = 1; n < STEPS.length; n++) if (heat >= STEPS[n]) l = n
  return l
}

export function createWanted() {
  return {
    level: 0,
    heat: 0,
    seen: false,
    lastSeen: null,
    unseenT: 0,
    reports: [],
    evading: false,
    peak: 0,
  }
}

/** Suchradius um die letzte bekannte Position (m) */
export const searchRadius = (level) => 40 + level * 22

/** Benötigte Zeit ohne Sichtkontakt (s): außerhalb bzw. innerhalb des Suchradius */
export const evadeTime = (level, outside) => (outside ? 7 + level * 3.5 : 24 + level * 7)

/** Tat sofort werten (Polizist hat es gesehen). Rückgabe: true, wenn sich die Stufe erhöht hat */
export function commitCrime(w, kind, x, z) {
  const c = CRIMES[kind]
  if (!c) return false
  const before = w.level
  w.heat += c.heat * (w.level > 0 ? 1.25 : 1)
  w.level = Math.min(5, Math.max(w.level, c.min, levelFromHeat(w.heat)))
  // Hitze passend zur Stufe anheben (sonst würde eine schwere erste Tat beim nächsten Delikt "zurückfallen")
  w.heat = Math.max(w.heat, STEPS[w.level])
  w.lastSeen = { x, z }
  w.unseenT = 0
  w.peak = Math.max(w.peak, w.level)
  return w.level > before
}

/** Tat durch einen Zeugen: Meldung nach delay Sekunden, sofern der Zeuge dann noch kann (ctx.alive) */
export function queueReport(w, kind, x, z, delay, witness = null) {
  if (!CRIMES[kind]) return
  // derselbe Zeuge meldet dieselbe Tat nur einmal
  if (witness && w.reports.some((r) => r.witness === witness && r.kind === kind)) return
  w.reports.push({ kind, x, z, t: delay, witness })
}

/**
 * Ein Schritt. ctx: { px, pz (Spieler), seen (sieht ihn ein Polizist?), alive(witness) → bool }
 * Rückgabe: Ereignis 'reported' | 'cleared' | null
 */
export function tickWanted(w, dt, ctx) {
  let ev = null
  for (let n = w.reports.length - 1; n >= 0; n--) {
    const r = w.reports[n]
    if ((r.t -= dt) > 0) continue
    w.reports.splice(n, 1)
    if (r.witness && ctx.alive && !ctx.alive(r.witness)) continue
    // die Polizei weiß nur, wo die Tat war – nicht, wo der Spieler jetzt ist
    const was = w.level
    commitCrime(w, r.kind, r.x, r.z)
    w.unseenT = Math.max(w.unseenT, was > 0 ? 0 : 3)
    ev = 'reported'
  }
  if (w.level === 0) {
    w.evading = false
    w.seen = false
    return ev
  }
  w.seen = !!ctx.seen
  if (w.seen) {
    w.lastSeen = { x: ctx.px, z: ctx.pz }
    w.unseenT = 0
    w.evading = false
    return ev
  }
  w.unseenT += dt
  w.evading = w.unseenT > 2
  const outside = Math.hypot(ctx.px - w.lastSeen.x, ctx.pz - w.lastSeen.z) > searchRadius(w.level)
  if (w.unseenT >= evadeTime(w.level, outside)) {
    clearWanted(w)
    return 'cleared'
  }
  return ev
}

export function clearWanted(w) {
  w.level = 0
  w.heat = 0
  w.unseenT = 0
  w.evading = false
  w.seen = false
  w.lastSeen = null
  w.reports.length = 0
}

/** Polizeiaufgebot je Stufe */
export function policeBudget(level) {
  return [
    { cars: 0, roadblock: false, swat: 0 },
    { cars: 1, roadblock: false, swat: 0 },
    { cars: 2, roadblock: false, swat: 0 },
    { cars: 3, roadblock: false, swat: 0 },
    { cars: 4, roadblock: true, swat: 0 },
    { cars: 4, roadblock: true, swat: 4 },
  ][Math.max(0, Math.min(5, level))]
}

/** Geldstrafe bei Festnahme: Grundbetrag + 10 %, höchstens 5000 $ und nie mehr als vorhanden */
export const bustedFine = (cash) => Math.min(cash, Math.min(5000, 100 + Math.floor(cash * 0.1)))

/** Festnahme anwenden. Rückgabe: Zusammenfassung für die Oberfläche */
export function applyBusted(state) {
  const fine = bustedFine(state.player.cash)
  state.player.cash -= fine
  const goods = confiscate(state.inventory ?? [])
  const ars = state.arsenal
  const weapons = []
  if (ars) {
    for (const id of [...ars.owned])
      if (isIllegal(id)) {
        ars.owned.splice(ars.owned.indexOf(id), 1)
        delete ars.mag[id]
        weapons.push(id)
      }
    if (!ars.owned.includes(ars.current)) ars.current = 'fists'
  }
  state.stats.busted = (state.stats.busted ?? 0) + 1
  return { fine, goods, weapons }
}
