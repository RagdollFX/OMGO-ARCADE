// OMGO CRAWLER: Kampfsystem im Souls-Stil – Werte, Angriffskatalog, Muster und Trefferauflösung.
// Ohne three.js, in Node testbar. Plan und Herleitung der Werte: docs/crawler-kampfsystem.md
//
// Spieler: Ausdauer, Ausweichen mit Unverwundbarkeit, Blocken, Parieren (Block kurz vor dem Treffer), Blutphiole.
// Gegner: feste Angriffsmuster mit Ausholen → Treffer → Erholung, Haltung statt Dauerbetäubung, Hyper-Armor.

export const COMBAT = {
  /** Skaliert Parier- und Ausweichfenster (1 = wie geplant, >1 leichter) */
  windowScale: 1,
  // Schwierigkeit: Gegnerschaden und -leben gegenüber den Werten in ATTACKS/ENEMIES
  enemyDamage: 1.5,
  enemyHealth: 1.6,
  /** nach einem Taumler ist ein Gegner so lange nicht erneut unterbrechbar (kein Festprügeln) */
  flinchCooldown: 1.6,
  /** Chance, dass ein Gegner nach einem Angriff ohne Pause nachsetzt */
  followUp: 0.35,
  stamina: { max: 100, regen: 34, delay: 0.7, sprint: 12, slide: 18 },
  swing: { cost: 18, power: 34 }, // × Waffengewicht^0,75 bzw. ^0,5
  dodge: { duration: 0.45, move: 0.32, iStart: 0.05, iEnd: 0.33, cost: 26, speed: 12.5, backSpeed: 9, close: 0.12 },
  // Blocken: Ausdauerverlust = Schaden × cost. Bei voller Ausdauer hält man eine normale Brutalo-Kombo aus, schwere
  // Boss-Kombos brechen die Deckung beim dritten Hieb (Simulator: vorher brach schon der 2. Brutalo-Hieb jede Deckung).
  block: { absorb: 0.65, absorb2h: 0.8, cost: 1.0, cost2h: 0.75, coneCos: 0.5, move: 0.5, breakStun: 1.0, breakDmg: 1.0 },
  parry: { window: 0.2, spamWindow: 0.12, spamGap: 0.4, posture: 0.35, stagger: 0.7 },
  hitstun: { threshold: 12, time: 0.4 },
  cancelWindup: 0.4, // Anteil des Ausholens, in dem ein Schlag noch per Ausweichen abgebrochen werden kann
  // Haltungsschaden = Schaden × √Gewicht × melee (bzw. power). Leichte Schläge zehren kaum an der Haltung, Paraden und
  // Wuchtschläge brechen sie (vorher reichten 2 Axthiebe beim Ghul und 4 Hammerschläge beim Schlächter → Spam gewann).
  posture: { regenDelay: 2, breakTime: 2.2, deathblow: 3, melee: 0.35, power: 0.9 },
  /** Gegenwehr: wer in window Sekunden hits-mal getroffen wird, schlägt sofort mit Hyper-Armor zurück (gegen Spam) */
  counter: { hits: 2, window: 1.25, expire: 1.5 },
  flask: { charges: 3, max: 3, heal: 40, healTime: 0.4, drink: 1.0, move: 0.5, globs: 7 },
  /** Gegner je Raum gegenüber früher, Ladung aktiver Items, Drops je Kill */
  density: 0.4,
  lull: [0.15, 0.45], // Pause zwischen zwei Angriffen (s)
  /** Erholung nach dem letzten Treffer eines Angriffs (Faktor): kürzer = Gegner greifen öfter an, Ausholen bleibt gleich */
  recovery: 1,
  /** Kopf schwerer Gegner hält, solange sie mehr als diesen Lebensanteil haben (außer beim Todesstoß) */
  headGuard: 0.3,
}

/** Haltung je Gegnertyp. armor: wann Treffer den Gegner NICHT unterbrechen */
export const POSTURE = {
  ghoul: { max: 40, regen: 20, armor: 'late' }, // spätes Ausholen nicht unterbrechbar (kein Abbrechen per Spam)
  spitter: { max: 40, regen: 20, armor: 'spit' },
  brute: { max: 140, regen: 25, armor: 'windup' },
  butcher: { max: 450, regen: 30, armor: 'always' },
}
export const ELITE_POSTURE = 1.6

// ---------- Angriffskatalog ----------
// Zeiten in Sekunden ab Angriffsbeginn. Jeder Treffer hat ein eigenes Ausholen (ab dem vorigen Treffer).
//   reach    ab dieser Entfernung beginnt der Gegner den Angriff, min/max: nur in diesem Abstand
//   track    bis wann sich der Gegner noch zum Spieler dreht (danach ist die Richtung fest → seitlich ausweichen)
//   hits     { t, dmg, range, cone (Grad, 360 = rundum), style, until (Dauer-Hitbox), projectile, pull }
//   parry/block  ob Parieren bzw. Blocken hilft (unblockbar = rotes Aufglühen)
//   lunge    { from, to, dist } Vorwärtsbewegung (Sprung, Ansturm)
//   steps    [[von, bis, Meter], …] Nachrücken beim Ausholen: Wer nur rückwärts läuft, wird trotzdem erwischt
//            (Simulator: vorher wich Zurückgehen fast jedem Nahkampfangriff aus). Stoppt vor dem Spieler.
//   counter  Gegenwehr nach mehreren Treffern in kurzer Zeit (COMBAT.counter): Hyper-Armor, kurzes, lesbares Ausholen
//   end      Ende der Erholung = Ende des Angriffs
const A = (o) => ({ parry: true, block: true, track: 0, min: 0, max: Infinity, ...o })

export const ATTACKS = {
  ghoul: {
    claw: A({ name: 'Klauenhieb', reach: 1.9, track: 0.4, steps: [[0.15, 0.5, 1.4]], hits: [{ t: 0.55, dmg: 10, range: 1.7, cone: 80, style: 'side' }], end: 1.27 }),
    double: A({ name: 'Doppelhieb', reach: 1.9, track: 0.8, steps: [[0.1, 0.4, 1.2], [0.6, 0.95, 1]], hits: [{ t: 0.45, dmg: 8, range: 1.7, cone: 80, style: 'side' }, { t: 1.0, dmg: 8, range: 1.7, cone: 80, style: 'left' }], end: 1.9 }),
    counter: A({ name: 'Gegenhieb', reach: 2.6, track: 0.35, counter: true, steps: [[0.1, 0.4, 1.1]], hits: [{ t: 0.45, dmg: 11, range: 1.9, cone: 110, style: 'side' }], end: 1.15 }),
    leap: A({ name: 'Sprungbiss', reach: 5.5, min: 3, max: 5.5, track: 0.55, lunge: { from: 0.55, to: 1.0, dist: 4, hop: 0.7 }, hits: [{ t: 0.85, until: 1.05, dmg: 16, range: 1.6, cone: 90, style: 'lunge' }], end: 2.25 }),
  },
  spitter: {
    spit: A({ name: 'Spucke', reach: 17, min: 2.5, track: 0.65, parry: false, hits: [{ t: 0.7, dmg: 12, projectile: { speed: 10, spread: [0] }, style: 'spit' }], end: 1.35 }),
    fan: A({ name: 'Säurefächer', reach: 14, min: 2.5, track: 0.9, parry: false, hits: [{ t: 1.0, dmg: 9, projectile: { speed: 10, spread: [-0.22] }, style: 'spit' }, { t: 1.15, dmg: 9, projectile: { speed: 10, spread: [0] }, style: 'spit' }, { t: 1.3, dmg: 9, projectile: { speed: 10, spread: [0.22] }, style: 'spit' }], end: 2.2 }),
    counter: A({ name: 'Gegenstoß', reach: 2.6, track: 0.35, counter: true, steps: [[0.1, 0.4, 0.9]], hits: [{ t: 0.45, dmg: 10, range: 1.8, cone: 110, style: 'side' }], end: 1.15 }),
    shove: A({ name: 'Abwehrschlag', reach: 1.8, max: 2.5, track: 0.45, steps: [[0.15, 0.55, 1.2]], hits: [{ t: 0.6, dmg: 10, range: 1.6, cone: 80, style: 'side' }], end: 1.42 }),
  },
  brute: {
    overhead: A({ name: 'Überkopfschlag', reach: 2.4, track: 0.65, steps: [[0.3, 0.85, 1.8]], hits: [{ t: 0.9, dmg: 28, range: 2.4, cone: 40, style: 'over' }], end: 2.15 }),
    sweep: A({ name: 'Schwungkombo', reach: 2.4, track: 1.3, steps: [[0.25, 0.7, 1.6], [0.9, 1.55, 1.4]], hits: [{ t: 0.75, dmg: 22, range: 2.4, cone: 120, style: 'side' }, { t: 1.6, dmg: 26, range: 2.4, cone: 120, style: 'left' }], end: 2.95 }),
    counter: A({ name: 'Rempler', reach: 3, track: 0.4, counter: true, steps: [[0.1, 0.45, 1.3]], hits: [{ t: 0.5, dmg: 18, range: 2.6, cone: 150, style: 'side' }], end: 1.55 }),
    stomp: A({ name: 'Stampfer', reach: 2.8, max: 3, track: 0.5, steps: [[0.4, 1.0, 1.6]], parry: false, block: false, hits: [{ t: 1.1, dmg: 30, range: 3, cone: 360, style: 'stomp' }], end: 2.8 }),
    charge: A({ name: 'Ansturm', reach: 9, min: 5, max: 9, track: 0.75, parry: false, lunge: { from: 0.8, to: 1.6, dist: 6 }, hits: [{ t: 0.8, until: 1.6, dmg: 24, range: 1.7, cone: 70, style: 'lunge' }], end: 3.0 }),
  },
  butcher: {
    cleaver3: A({ name: 'Beil-Kombo', reach: 2.7, track: 2.6, steps: [[0.2, 0.65, 1.8], [0.8, 1.3, 1.4], [1.9, 2.9, 1.8]], hits: [{ t: 0.7, dmg: 24, range: 2.7, cone: 90, style: 'side' }, { t: 1.35, dmg: 24, range: 2.7, cone: 90, style: 'left' }, { t: 3.0, dmg: 34, range: 2.8, cone: 50, style: 'over' }], end: 4.45 }),
    split: A({ name: 'Überkopf-Spalter', reach: 2.8, track: 0.75, steps: [[0.35, 0.95, 2]], hits: [{ t: 1.0, dmg: 40, range: 2.9, cone: 40, style: 'over' }], end: 2.55 }),
    hook: A({ name: 'Haken-Wurf', reach: 9, min: 4, max: 9, track: 0.7, parry: false, block: false, hits: [{ t: 0.9, dmg: 10, range: 9, cone: 25, pull: 1.8, style: 'throw' }], end: 1.9 }),
    stomp: A({ name: 'Stampfer', reach: 3.2, max: 3.4, track: 0.5, steps: [[0.35, 0.95, 1.6]], parry: false, block: false, hits: [{ t: 1.0, dmg: 30, range: 3.4, cone: 360, style: 'stomp' }], end: 2.4 }),
    counter: A({ name: 'Beilschwung', reach: 3.4, track: 0.4, counter: true, steps: [[0.1, 0.45, 1.3]], hits: [{ t: 0.5, dmg: 26, range: 3, cone: 160, style: 'side' }], end: 1.5 }),
    roar: A({ name: 'Wutschrei', reach: 99, track: 0, hits: [], style: 'roar', end: 1.5 }),
    combo5: A({ name: '5er-Kombo', reach: 2.7, track: 2.9, steps: [[0.15, 0.55, 1.6], [0.7, 1.05, 1.2], [1.2, 1.55, 1.2], [1.75, 2.25, 1.4]], hits: [{ t: 0.6, dmg: 20, range: 2.7, cone: 90, style: 'side' }, { t: 1.1, dmg: 22, range: 2.7, cone: 90, style: 'left' }, { t: 1.6, dmg: 24, range: 2.7, cone: 90, style: 'side' }, { t: 2.3, dmg: 26, range: 2.8, cone: 60, style: 'over' }, { t: 3.2, dmg: 30, range: 3.4, cone: 360, style: 'stomp', unblockable: true }], end: 5.0 }),
  },
}
for (const [type, list] of Object.entries(ATTACKS)) for (const [id, a] of Object.entries(list)) Object.assign(a, { id, type })

/**
 * Angriff für einen bestimmten Gegner vorbereiten: Elite (+1 Hieb bei Kombos, 10 % schneller), Phase 2 des
 * Schlächters (× 0,85), verlorene Beine (langsamer).
 */
export function buildAttack(type, id, { elite = false, phase2 = false, crawling = false } = {}) {
  const base = ATTACKS[type]?.[id]
  if (!base) return null
  let speed = 1
  if (elite) speed /= 0.9
  if (phase2) speed /= 0.85
  if (crawling) speed *= 0.75
  const hits = base.hits.map((h) => ({ ...h }))
  let end = base.end
  const steps = (base.steps ?? []).map((st) => [...st])
  if (elite && hits.length >= 2) {
    const last = hits[hits.length - 1]
    hits.push({ ...last, t: last.t + 0.65, until: last.until != null ? last.until + 0.65 : undefined })
    end += 0.65
    if (steps.length) steps.push([last.t + 0.2, last.t + 0.55, 1.2])
  }
  const s = (v) => (v == null ? v : v / speed)
  // Erholung skalieren (COMBAT.recovery), nie kürzer als 0,4 s Bestrafungsfenster
  const lastT = Math.max(...hits.map((h) => h.until ?? h.t), 0)
  if (hits.length && COMBAT.recovery !== 1) end = lastT + Math.max(0.42, (end - lastT) * COMBAT.recovery)
  return {
    ...base,
    hits: hits.map((h) => ({ ...h, t: s(h.t), until: s(h.until) })),
    end: s(end),
    track: s(base.track),
    lunge: base.lunge ? { ...base.lunge, from: s(base.lunge.from), to: s(base.lunge.to) } : null,
    steps: steps.map(([a, b, dist]) => ({ from: s(a), to: s(b), dist })),
  }
}

/** Unblockbar? (ganzer Angriff oder einzelner Treffer) */
export const isUnblockable = (atk, hit) => !atk.block || !!hit?.unblockable
export const isParryable = (atk, hit) => atk.parry && !hit?.unblockable

/**
 * Pose für die Animation zum Zeitpunkt t: wind (Ausholen 0–1), strike (Schlag 0–1), style, und ob gerade ein
 * unblockbarer Treffer ausgeholt wird (rotes Aufglühen).
 */
export function attackPose(atk, t) {
  if (!atk.hits.length) {
    const k = Math.min(1, t / Math.max(0.01, atk.end))
    return { wind: Math.sin(Math.PI * k), strike: 0, style: atk.style ?? 'roar', danger: false }
  }
  let prev = 0
  for (const h of atk.hits) {
    const start = prev
    const strikeEnd = (h.until ?? h.t) + 0.15
    if (t < h.t) {
      const k = (t - start) / Math.max(0.05, h.t - start)
      return { wind: smooth(Math.max(0, Math.min(1, k))), strike: 0, style: h.style, danger: isUnblockable(atk, h) }
    }
    if (t < strikeEnd) return { wind: 0, strike: 1, style: h.style, danger: false }
    prev = strikeEnd
  }
  const last = atk.hits[atk.hits.length - 1]
  const rec = (t - prev) / Math.max(0.05, atk.end - prev)
  return { wind: 0, strike: Math.max(0, 1 - smooth(Math.min(1, rec))), style: last.style, danger: false }
}
const smooth = (x) => x * x * (3 - 2 * x)

// ---------- Muster ----------
// Feste Reihenfolgen je Typ; Sonderangriffe abhängig vom Abstand. Liefert die ID des nächsten Angriffs oder
// null (dann nähert sich der Gegner weiter an).
export const PATTERNS = {
  ghoul: { seq: ['claw', 'claw', 'double'], special: ['leap'], counter: 'counter' },
  spitter: { seq: ['spit', 'spit', 'fan'], special: ['shove'], counter: 'counter' },
  brute: { seq: ['overhead', 'sweep', 'stomp'], special: ['charge'], counter: 'counter' },
  butcher: { seq: ['cleaver3', 'split', 'hook', 'stomp'], seq2: ['combo5', 'split', 'cleaver3', 'hook', 'stomp'], special: [], counter: 'counter' },
}

/**
 * @param state { idx, phase2 } – wird fortgeschrieben (idx zählt hoch, wenn ein Angriff gewählt wurde)
 * @param dist  Abstand zum Spieler (m)
 * @param now   Spielzeit (für die Abklingzeit der Sonderangriffe)
 */
export const SPECIAL_COOLDOWN = 4

export function nextAttack(type, state, dist, now = 0) {
  const p = PATTERNS[type]
  if (!p) return null
  const list = ATTACKS[type]
  const fits = (id) => dist <= list[id].reach && dist >= list[id].min && dist <= list[id].max
  // Sonderangriffe zuerst (Sprungbiss aus 3–5,5 m, Ansturm aus 5–9 m, Abwehrschlag aus der Nähe), mit Abklingzeit
  state.cool ??= {}
  for (const id of p.special) {
    if (!fits(id) || (state.cool[id] ?? -Infinity) > now) continue
    state.cool[id] = now + SPECIAL_COOLDOWN
    return id
  }
  const seq = state.phase2 && p.seq2 ? p.seq2 : p.seq
  // nächster passender Schritt der Reihenfolge; Schritte außerhalb ihres Abstands werden übersprungen
  for (let k = 0; k < seq.length; k++) {
    const id = seq[(state.idx + k) % seq.length]
    if (!fits(id)) {
      // nur überspringen, wenn ein Sonderabstand (min/max) nicht passt; zu weit weg → weiter annähern
      if (dist > list[id].reach && list[id].min === 0) return null
      continue
    }
    state.idx = (state.idx + k + 1) % seq.length
    return id
  }
  return null
}

// ---------- Treffer am Spieler ----------
/**
 * Was passiert, wenn ein Gegnertreffer den Spieler erreicht?
 * @param p { now, dodgeT (seit Beginn des Ausweichens, −1 = keins), blocking, blockStart, lastBlockRelease,
 *            stamina, facingCos (Blickrichtung zum Angreifer), twoHanded, latched }
 *   latched  Block schon wieder losgelassen, aber noch im Parier-Fenster des letzten Drückens: zählt für die Parade
 *            (wie in Sekiro; vorher verkürzte kurzes Antippen das Fenster auf die Dauer des Tastendrucks)
 * @param atk, hit  aus buildAttack
 * @returns { result: 'dodge'|'parry'|'block'|'guardbreak'|'hit', dmg, stamina, close }
 */
export function resolveHit(p, atk, hit) {
  const C = COMBAT
  const ws = C.windowScale
  const dmg = hit.dmg
  if (p.dodgeT >= 0 && p.dodgeT >= C.dodge.iStart && p.dodgeT <= C.dodge.iStart + (C.dodge.iEnd - C.dodge.iStart) * ws) {
    return { result: 'dodge', dmg: 0, stamina: p.stamina, close: p.dodgeT <= C.dodge.iStart + C.dodge.close }
  }
  const facing = (p.facingCos ?? 1) >= C.block.coneCos
  if ((p.blocking || p.latched) && facing && !isUnblockable(atk, hit)) {
    const spam = p.lastBlockRelease != null && p.blockStart - p.lastBlockRelease < C.parry.spamGap
    const window = (spam ? C.parry.spamWindow : C.parry.window) * ws
    if (isParryable(atk, hit) && p.now - p.blockStart <= window) return { result: 'parry', dmg: 0, stamina: p.stamina }
    if (!p.blocking) return { result: 'hit', dmg, stamina: p.stamina }
    const absorb = p.twoHanded ? C.block.absorb2h : C.block.absorb
    const cost = dmg * (p.twoHanded ? C.block.cost2h : C.block.cost)
    const stamina = p.stamina - cost
    if (stamina <= 0) return { result: 'guardbreak', dmg: Math.round(dmg * (1 - absorb) * C.block.breakDmg), stamina: 0 }
    return { result: 'block', dmg: Math.round(dmg * (1 - absorb)), stamina }
  }
  return { result: 'hit', dmg, stamina: p.stamina }
}

// ---------- Ausdauer ----------
export const swingCost = (weight = 1, power = false) => (power ? COMBAT.swing.power * Math.sqrt(weight) : COMBAT.swing.cost * weight ** 0.75)

/** Ausdauer nach dt Sekunden (Regeneration erst nach der Pause, beim Blocken gar nicht) */
export function regenStamina(stamina, sinceUse, dt, { blocking = false, max = COMBAT.stamina.max } = {}) {
  if (blocking || sinceUse < COMBAT.stamina.delay) return stamina
  return Math.min(max, stamina + COMBAT.stamina.regen * dt)
}

// ---------- Haltung der Gegner ----------
export function postureFor(type, elite = false) {
  const p = POSTURE[type] ?? POSTURE.ghoul
  return { ...p, max: p.max * (elite ? ELITE_POSTURE : 1) }
}

/** Haltungsschaden eines Spielertreffers (Gewicht nur mit √, sonst zählt eine schwere Waffe doppelt: Schaden und Gewicht) */
export const postureDamage = (dmg, weight = 1, power = false) => dmg * Math.sqrt(weight) * (power ? COMBAT.posture.power : COMBAT.posture.melee)

/** Unterbricht ein Treffer den Gegner? (Hyper-Armor je Typ) */
export function interrupts(armor, { attacking = false, winding = false, spitting = false, windK = 0 } = {}) {
  if (armor === 'always') return false
  if (armor === 'windup') return !winding
  if (armor === 'late') return !(winding && windK > 0.5)
  if (armor === 'spit') return !spitting
  return true
}
