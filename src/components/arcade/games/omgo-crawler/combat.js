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
  // Dauerblocken war zu billig (Simulator: Dauerblocker nur 11 % getroffen): weniger Schutz, mehr Ausdauer, langsamer
  block: { absorb: 0.5, absorb2h: 0.65, cost: 1.25, cost2h: 0.95, coneCos: 0.5, move: 0.4, breakStun: 1.0, breakDmg: 1.0 },
  parry: { window: 0.2, spamWindow: 0.12, spamGap: 0.4, posture: 0.35, stagger: 0.7 },
  hitstun: { threshold: 12, time: 0.4 },
  cancelWindup: 0.25, // Anteil des Ausholens, in dem ein Schlag noch per Ausweichen abgebrochen werden kann
  // Ein Schlag bindet dich: Block/Ausweichen erst nach diesem Anteil der Erholung; nach einem Schlag ins Leere
  // (whiff) dauert die Erholung länger und Block/Ausweichen gehen erst später (wie in Souls-Spielen)
  commit: { guard: 0.6, dodge: 0.35, whiffGuard: 1, whiffDodge: 0.6, whiff: 1.35 },
  // Laufen: rückwärts und seitwärts langsamer als vorwärts (vorher lief man jedem Schlag einfach davon)
  move: { back: 0.68, strafe: 0.85 },
  // Gegner drehen bis kurz vor dem Treffer nach und rücken weiter nach, wenn man zurückweicht
  enemyTrack: { lead: 0.16, turn: 10, chase: 1.7 },
  // Haltungsschaden = Schaden × √Gewicht × melee (bzw. power). Leichte Schläge zehren kaum an der Haltung, Paraden und
  // Wuchtschläge brechen sie (vorher reichten 2 Axthiebe beim Ghul und 4 Hammerschläge beim Schlächter → Spam gewann).
  posture: { regenDelay: 2, breakTime: 2.2, deathblow: 3, melee: 0.35, power: 0.9 },
  /** Gegenwehr: wer in window Sekunden hits-mal getroffen wird, schlägt sofort mit Hyper-Armor zurück (gegen Spam) */
  counter: { hits: 2, window: 1.25, expire: 1.5 },
  flask: { charges: 3, max: 3, heal: 40, healTime: 0.4, drink: 1.0, move: 0.5, globs: 7 },
  /** Eingabepuffer (s): ein zu früher Schlag/Ausweichen wird gemerkt und ausgeführt, sobald es wieder geht */
  buffer: 0.35,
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

// ---------- Deckung der Gegner (nach Tiefenbund) ----------
// Gegner mit Waffe blocken jeden Schlag von vorn, solange ihre Deckung oben ist. Jeder geblockte Schlag kostet
// Deckungspunkte (leicht 1, Wuchtschlag 2, schwere Waffe +1). Bei 0 ist die Deckung gebrochen: Taumeln, der erste
// Treffer kritisch, die Hälfte des brechenden Schlags kommt durch, du bekommst Ausdauer zurück.
// Offen (Deckung unten): während ihres eigenen Angriffs, kurz nach deiner Parade und nach einer Kette, die dich
// nicht getroffen hat, von hinten/seitlich, beim Taumeln, kriechend, ohne Arme, wenn sie dich noch nicht bemerkt haben.
// Nach einem Block schlagen sie nach answer Sekunden zurück; wer dann weiterschlägt, prallt an ihrem Hieb ab.
//   pips    Deckungspunkte (Elite: + rules.elite). Waffen und Schild: models/characters.js (TYPES.weapon/shield)
//           Ghul: Klinge, Spucker: Messer, Brutalo: Keule + Bretterschild, Schlächter: Hackbeil
export const GUARD = {
  ghoul: { pips: 2 },
  spitter: { pips: 1 },
  brute: { pips: 3 },
  butcher: { pips: 5 },
}
export const GUARD_RULES = {
  elite: 2,
  coneCos: 0.45, // blockt, was in ±63° vor ihm ankommt
  rest: 3, // so lange nach dem letzten geblockten Schlag keine Erholung (s)
  back: 2, // dann ein Punkt alle back Sekunden (unter halbem Leben halb so schnell)
  broken: 1.6, // Taumeln nach gebrochener Deckung (Elite/Boss: brokenTough)
  brokenTough: 1.0,
  crit: 1.5, // erster Treffer in die gebrochene Deckung
  through: 0.5, // Anteil des brechenden Schlags, der durchkommt
  breath: 30, // Ausdauer für den Spieler beim Brechen
  answer: 0.3, // Antwort nach einem Block (s)
  openParry: 0.8, // offen nach deiner Parade
  openChain: 0.5, // offen nach einer Kette, die dich nicht getroffen hat
  heavyWeight: 1.4, // ab diesem Waffengewicht kostet jeder Schlag einen Punkt mehr
}

export const guardMax = (type, elite = false) => (GUARD[type]?.pips ?? 0) + (elite && GUARD[type] ? GUARD_RULES.elite : 0)

/** Deckungspunkte, die ein geblockter Schlag kostet */
export const guardCost = ({ power = false, weight = 1 } = {}) => (power ? 2 : 1) + (weight >= GUARD_RULES.heavyWeight ? 1 : 0)

/**
 * Blockt der Gegner diesen Schlag? (reine Entscheidung, Node-testbar)
 * @param s { pips, aware, broken, stunned, attacking, crawling, armed, openUntil, now, facingCos }
 *          facingCos: Blickrichtung des Gegners → Spieler (1 = genau vor ihm)
 */
export function enemyGuards(s) {
  if (!(s.pips > 0) || !s.aware || s.broken || s.stunned || s.attacking || s.crawling || !s.armed) return false
  if ((s.openUntil ?? -Infinity) > s.now) return false
  return s.facingCos >= GUARD_RULES.coneCos
}

/**
 * Deckung nach der Erholung: erst nach rest s ohne Block, dann ein ganzer Punkt je back s (unter halbem Leben halb
 * so schnell). afterBlock = Punkte direkt nach dem letzten Block. Drei schnelle Schläge brechen also, drei langsame nie.
 */
export function regenGuard(afterBlock, max, sinceBlock, hpFrac = 1) {
  const back = GUARD_RULES.back * (hpFrac < 0.5 ? 2 : 1)
  return Math.min(max, afterBlock + Math.floor(Math.max(0, sinceBlock - GUARD_RULES.rest) / back))
}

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
    // schwerer Hieb: unblockbar (rotes Aufglühen, Warnton) – ausweichen
    rend: A({ name: 'Reißhieb', reach: 2.1, track: 0.8, parry: false, block: false, steps: [[0.3, 0.9, 1.7]], hits: [{ t: 0.95, dmg: 15, range: 1.9, cone: 70, style: 'over' }], end: 2.05 }),
  },
  spitter: {
    spit: A({ name: 'Spucke', reach: 17, min: 2.5, track: 0.65, parry: false, hits: [{ t: 0.7, dmg: 12, projectile: { speed: 10, spread: [0] }, style: 'spit' }], end: 1.35 }),
    fan: A({ name: 'Säurefächer', reach: 14, min: 2.5, track: 0.9, parry: false, hits: [{ t: 1.0, dmg: 9, projectile: { speed: 10, spread: [-0.22] }, style: 'spit' }, { t: 1.15, dmg: 9, projectile: { speed: 10, spread: [0] }, style: 'spit' }, { t: 1.3, dmg: 9, projectile: { speed: 10, spread: [0.22] }, style: 'spit' }], end: 2.2 }),
    counter: A({ name: 'Gegenstoß', reach: 2.6, track: 0.35, counter: true, steps: [[0.1, 0.4, 0.9]], hits: [{ t: 0.45, dmg: 10, range: 1.8, cone: 110, style: 'side' }], end: 1.15 }),
    shove: A({ name: 'Abwehrschlag', reach: 1.8, max: 2.5, track: 0.45, steps: [[0.15, 0.55, 1.2]], hits: [{ t: 0.6, dmg: 10, range: 1.6, cone: 80, style: 'side' }], end: 1.42 }),
    // langsamer Säureklumpen: frisst sich durch jede Deckung – ausweichen
    glob: A({ name: 'Säureklumpen', reach: 12, min: 2.5, track: 0.85, parry: false, block: false, hits: [{ t: 1.0, dmg: 15, projectile: { speed: 8, spread: [0] }, style: 'spit' }], end: 1.85 }),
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
  // Nahkampfhiebe drehen bis kurz vor dem (letzten) Treffer nach: Seitwärtslaufen reicht nicht, man muss rollen.
  // Sprung, Ansturm und Geschosse behalten ihr festes Ende (dort ist seitliches Ausweichen die Antwort).
  let track = base.track
  const swings = hits.filter((h) => !h.projectile && h.until == null)
  if (!base.lunge && swings.length === hits.length && swings.length) track = Math.max(track, swings[swings.length - 1].t - COMBAT.enemyTrack.lead)
  return {
    ...base,
    hits: hits.map((h) => ({ ...h, t: s(h.t), until: s(h.until) })),
    end: s(end),
    track: s(track),
    lunge: base.lunge ? { ...base.lunge, from: s(base.lunge.from), to: s(base.lunge.to) } : null,
    steps: steps.map(([a, b, dist]) => ({ from: s(a), to: s(b), dist })),
  }
}

/** Unblockbar? (ganzer Angriff oder einzelner Treffer) */
export const isUnblockable = (atk, hit) => !atk.block || !!hit?.unblockable
export const isParryable = (atk, hit) => atk.parry && !hit?.unblockable

/** Beginn des Ausholens zum Treffer i (Ende des vorigen Schlags) */
const windStart = (atk, i) => (i > 0 ? (atk.hits[i - 1].until ?? atk.hits[i - 1].t) + 0.15 : 0)

/**
 * Scheitel des Ausholens vor Treffer i: Ab hier hält der Gegner die Waffe oben (lesbar: „gleich kommt's“), und
 * hier hängt er bei einem verzögerten Schlag (DELAY). Liegt immer vor dem Parier-Fenster: Das goldene Aufglühen
 * kommt erst nach dem Halten, wer während des Haltens pariert, ist zu früh.
 */
export function apexAt(atk, i) {
  const h = atk.hits[i]
  const gap = h.t - windStart(atk, i)
  const lead = Math.max(COMBAT.parry.window * COMBAT.windowScale + 0.01, Math.min(0.3, gap * 0.35))
  return h.t - Math.min(lead, gap * 0.85)
}

/**
 * Pose für die Animation zum Zeitpunkt t: wind (Ausholen 0–1), strike (Schlag 0–1), style, und ob gerade ein
 * unblockbarer Treffer ausgeholt wird (rotes Aufglühen). Das Ausholen erreicht seinen Scheitel bei apexAt und hält
 * ihn bis zum Treffer; nach dem letzten Treffer hält der Gegner kurz den Durchschwung (jetzt bist du dran).
 */
export function attackPose(atk, t, delay = null) {
  if (!atk.hits.length) {
    const k = Math.min(1, t / Math.max(0.01, atk.end))
    return { wind: Math.sin(Math.PI * k), strike: 0, style: atk.style ?? 'roar', danger: false }
  }
  let prev = 0
  for (let i = 0; i < atk.hits.length; i++) {
    const h = atk.hits[i]
    const start = prev
    const strikeEnd = (h.until ?? h.t) + 0.15
    if (t < h.t) {
      // bei einem verzögerten Schlag ist der Haltepunkt der Scheitel (Waffe steht oben, während er hängt)
      const apex = delay?.hit === i ? delay.at : apexAt(atk, i)
      const wind = t < apex ? APEX_WIND * smooth(Math.max(0, (t - start) / Math.max(0.05, apex - start))) : APEX_WIND + (1 - APEX_WIND) * ((t - apex) / Math.max(0.01, h.t - apex))
      return { wind, strike: 0, style: h.style, danger: isUnblockable(atk, h) }
    }
    if (t < strikeEnd) return { wind: 0, strike: 1, style: h.style, danger: false }
    prev = strikeEnd
  }
  const last = atk.hits[atk.hits.length - 1]
  const rec = (t - prev) / Math.max(0.05, atk.end - prev)
  const fall = Math.max(0, (rec - FOLLOW_HOLD) / (1 - FOLLOW_HOLD))
  return { wind: 0, strike: Math.max(0, 1 - smooth(Math.min(1, fall))), style: last.style, danger: false }
}
const APEX_WIND = 0.94 // so weit oben hält der Gegner die Waffe am Scheitel
const FOLLOW_HOLD = 0.35 // Anteil der Erholung, in dem der Durchschwung stehen bleibt
const smooth = (x) => x * x * (3 - 2 * x)

// ---------- Gegenwehr ----------
// Angriff, mit dem ein Gegner nach mehreren schnellen Treffern sofort zurückschlägt (COMBAT.counter)
export const PATTERNS = {
  ghoul: { counter: 'counter' },
  spitter: { counter: 'counter' },
  brute: { counter: 'counter' },
  butcher: { counter: 'counter' },
}

/** Abklingzeit der Sonderangriffe (Sprungbiss, Ansturm, Haken-Wurf) in s */
export const SPECIAL_COOLDOWN = 4

// ---------- Angriffswahl per Bewertung ----------
// Statt fester Reihenfolgen bewertet jeder Gegner seine Angriffe (Abstand, Abklingzeit, Phase, Wiederholung) und
// wählt zufällig gewichtet einen der besten drei. Zuschläge: Strafangriffe, wenn der Spieler wehrlos ist (trinkt,
// taumelt, ohne Ausdauer, verfehlt), Deckungsbrecher gegen Dauerblocken, Rundumschläge, wenn man seitlich steht.
//   w        Grundgewicht · cd Abklingzeit (s) · punish/antiGuard/flank: Zuschläge · phase2: nur in Phase 2
//   w2       Gewicht in Phase 2 (Schlächter: die 5er-Kombo verdrängt die Beil-Kombo teilweise)
export const AI = {
  // blocked: so viele geblockte Treffer in Folge zählen wie Dauerblocken (Deckungsbrecher, unblockbare Hiebe)
  rules: { shortlist: 3, rangeFalloff: 0.5, punish: 3, antiGuard: 4, flank: 2, flankAngle: 1.2, repeat: 0.35, repeat2: 0.12, guardTime: 1.2, blocked: 2 },
  ghoul: {
    claw: { w: 1, punish: true },
    double: { w: 0.7, antiGuard: true },
    rend: { w: 0.3, cd: 4.5, antiGuard: true },
    leap: { w: 1.4, cd: SPECIAL_COOLDOWN, punish: true },
  },
  spitter: {
    spit: { w: 1, punish: true },
    fan: { w: 0.65, cd: 2, antiGuard: true },
    glob: { w: 0.45, cd: 3.5, antiGuard: true },
    shove: { w: 1.6, cd: 1.5 },
  },
  brute: {
    overhead: { w: 1, punish: true },
    sweep: { w: 0.9, flank: true },
    stomp: { w: 0.6, cd: 3, antiGuard: true, flank: true },
    charge: { w: 1.4, cd: SPECIAL_COOLDOWN, punish: true },
  },
  butcher: {
    cleaver3: { w: 1, w2: 0.5 },
    split: { w: 0.9, punish: true },
    hook: { w: 1.3, cd: SPECIAL_COOLDOWN, punish: true, antiGuard: true },
    stomp: { w: 0.6, cd: 3, antiGuard: true, flank: true },
    combo5: { w: 1.1, phase2: true },
  },
}

/**
 * Bewertung eines Angriffs in einer Lage.
 * @param sit { dist, angle (rad, Blickrichtung → Spieler), phase2, vulnerable, guardFor (s Dauerblock), now }
 * @param state { cool: { id: bereit ab }, last, last2 }
 * @returns { score, reason }
 */
export function scoreAttack(type, id, sit, state = {}, rules = AI.rules) {
  const a = ATTACKS[type]?.[id]
  const ai = AI[type]?.[id]
  if (!a || !ai) return { score: 0, reason: 'kein Angriff' }
  if (ai.phase2 && !sit.phase2) return { score: 0, reason: 'erst Phase 2' }
  if ((state.cool?.[id] ?? -Infinity) > (sit.now ?? 0)) return { score: 0, reason: 'Abklingzeit' }
  const hi = Math.min(a.reach, a.max)
  if (sit.dist < a.min) return { score: 0, reason: 'zu nah' }
  if (sit.dist > hi) return { score: 0, reason: 'zu weit' }
  let score = sit.phase2 && ai.w2 != null ? ai.w2 : ai.w
  // am liebsten mitten im eigenen Abstandsbereich
  const half = (hi - a.min) / 2
  if (half > 0) score *= 1 - rules.rangeFalloff * Math.min(1, Math.abs(sit.dist - (a.min + half)) / half)
  if (sit.vulnerable && ai.punish) score *= rules.punish
  if (((sit.guardFor ?? 0) >= rules.guardTime || (sit.blocked ?? 0) >= rules.blocked) && ai.antiGuard) score *= rules.antiGuard
  if ((sit.angle ?? 0) >= rules.flankAngle && ai.flank) score *= rules.flank
  if (state.last === id) score *= state.last2 === id ? rules.repeat2 : rules.repeat
  return { score, reason: '' }
}

/**
 * Nächster Angriff oder null (dann nähert sich der Gegner weiter an). roll ∈ [0, 1) wählt gewichtet unter den
 * besten rules.shortlist. Schreibt state fort (Abklingzeit, letzte Angriffe). scores: optional für die Anzeige.
 */
export function chooseAttack(type, state, sit, roll = Math.random(), scores = null, rules = AI.rules) {
  const list = []
  for (const id of Object.keys(AI[type] ?? {})) {
    const r = scoreAttack(type, id, sit, state, rules)
    scores?.push({ id, ...r })
    if (r.score > 0) list.push({ id, score: r.score })
  }
  if (!list.length) return null
  list.sort((x, y) => y.score - x.score)
  const best = list.slice(0, Math.max(1, rules.shortlist))
  let target = Math.min(0.999999, Math.max(0, roll)) * best.reduce((s, c) => s + c.score, 0)
  let pick = best[best.length - 1].id
  for (const c of best) {
    target -= c.score
    if (target < 0) {
      pick = c.id
      break
    }
  }
  state.cool ??= {}
  const cd = AI[type][pick].cd
  if (cd) state.cool[pick] = (sit.now ?? 0) + cd
  state.last2 = state.last
  state.last = pick
  return pick
}

// ---------- Verzögerte Schläge ----------
// Manchmal hängt ein Gegner am Scheitel des Ausholens und dreht sich weiter zum Spieler, bevor er zuschlägt – wer
// nur im Takt ausweicht oder pariert, liegt daneben. Je schwerer verwundet, desto öfter (chance: [voll, fast tot]).
// len: Haltedauer (s). Gegenwehr, Geschosse und Ansturm/Sprung (Dauer-Hitbox) werden nie verzögert.
/** So lange vor dem Treffer beginnt das Halten (s): erst danach würde man im Takt parieren oder ausweichen */
export const DELAY_LEAD = 0.4
export const DELAY = {
  ghoul: { chance: [0.15, 0.4], len: [0.2, 0.45] },
  spitter: { chance: [0.12, 0.3], len: [0.2, 0.4] },
  brute: { chance: [0.2, 0.5], len: [0.25, 0.6] },
  butcher: { chance: [0.2, 0.55], len: [0.3, 0.7], phase2: 0.1 },
}

/**
 * Verzögerung für einen gerade begonnenen Angriff planen.
 * @param hpFrac Lebensanteil des Gegners (1 = unverletzt) · rolls: drei Zufallszahlen in [0, 1)
 * @returns { hit, at (Angriffszeit des Haltens), len (s), left } oder null
 */
export function planDelay(type, atk, hpFrac = 1, phase2 = false, rolls = [Math.random(), Math.random(), Math.random()]) {
  const d = DELAY[type]
  if (!d || !atk?.hits.length || atk.counter) return null
  const ok = atk.hits.map((h, i) => i).filter((i) => !atk.hits[i].projectile && atk.hits[i].until == null)
  if (!ok.length) return null
  const hurt = 1 - Math.max(0, Math.min(1, hpFrac))
  const chance = d.chance[0] + (d.chance[1] - d.chance[0]) * hurt + (phase2 ? d.phase2 ?? 0 : 0)
  if (rolls[0] >= chance) return null
  const hit = ok[Math.min(ok.length - 1, Math.floor(rolls[1] * ok.length))]
  const len = d.len[0] + (d.len[1] - d.len[0]) * rolls[2]
  // Halten früh genug, dass man es sieht, bevor man im Takt reagiert; danach bleibt Zeit für eine neue Reaktion
  const h = atk.hits[hit]
  const at = Math.max(windStart(atk, hit) + 0.1, Math.min(apexAt(atk, hit), h.t - DELAY_LEAD))
  return { hit, at, len, left: len, holding: false }
}

/**
 * Angriffsuhr um dt weiterdrehen; am Haltepunkt einer Verzögerung bleibt sie stehen.
 * @returns neue Angriffszeit (delay wird fortgeschrieben: left, holding)
 */
export function advanceAttack(t, dt, delay) {
  if (!delay || delay.left <= 0 || t + dt < delay.at) {
    if (delay) delay.holding = false
    return t + dt
  }
  const toHold = Math.max(0, delay.at - t)
  const hold = Math.min(delay.left, dt - toHold)
  delay.left -= hold
  delay.holding = delay.left > 0
  return t + dt - hold
}

// ---------- Eingabepuffer ----------
/** Merkt sich die letzte Eingabe (attack | dodge) für lifetime Sekunden; die jüngste gewinnt. */
export function createInputBuffer(lifetime = COMBAT.buffer) {
  let intent = null
  let at = 0
  return {
    push(i, now) {
      intent = i
      at = now
    },
    peek(now) {
      if (intent && now - at > lifetime) intent = null
      return intent
    },
    clear() {
      intent = null
    },
  }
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
