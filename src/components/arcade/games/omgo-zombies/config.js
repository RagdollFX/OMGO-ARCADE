// OMGO ZOMBIES: alle Balancing-Werte an einer Stelle – Spieler, Waffen, Gegner, Wellen, Bosse,
// XP, Upgrades, Punkte. Das Spiel ist endlos: Alle Wellenwerte werden aus Formeln berechnet,
// es gibt keine letzte Welle.
//
// Einheiten: 1 = eine Bodenkachel, Zeiten in Sekunden. Die Planungswerte sind in Pixeln bei einer
// virtuellen Auflösung von 1280×720 angegeben; px() rechnet sie in Kacheln um
// (240 px/s Laufgeschwindigkeit = 7,2 Kacheln/s).
export const PX = 0.03
const px = (value) => Math.round(value * PX * 100) / 100

// ---------- Spieler ----------
export const PLAYER = {
  hp: 100,
  speed: px(240),
  radius: 0.42,
  crit: 0.05, // kritische Trefferchance
  critDamage: 1.75, // kritischer Schadensmultiplikator
  armor: 0, // Schadensreduktion
  invulnerable: 0.65, // Unverwundbarkeit nach erlittenem Schaden
  magnet: px(90), // XP-Einsammelradius
  slots: 2, // Waffenplätze
  pickupRadius: 0.8, // Health-Packs einsammeln
}

// Obergrenzen der normalen Upgrades (Mastery zählt getrennt)
export const LIMITS = {
  maxHp: 200,
  speed: px(320),
  crit: 0.4,
  critDamage: 2.5,
  armor: 0.35,
  magnet: px(250),
}

// ---------- Waffen ----------
// rate = Schuss pro Sekunde, mag = Magazin, reload = Nachladezeit, level = ab diesem Spielerlevel
// im Level-up-Pool. speed/spread/range/color/tracer betreffen nur Flugbahn und Darstellung.
// Alle Waffen haben unbegrenzte Reserve, müssen aber nachgeladen werden.
export const WEAPONS = {
  pistol: {
    name: 'PISTOLE', level: 1, damage: 22, rate: 4, mag: 12, reload: 1.2,
    speed: 42, spread: 0.03, range: 26, color: 0xffd34d, shake: 0.04, tracer: [0.06, 0.9],
  },
  smg: {
    name: 'SMG', level: 2, damage: 11, rate: 11, mag: 36, reload: 1.5,
    speed: 44, spread: 0.12, range: 22, color: 0xffb13b, shake: 0.04, tracer: [0.05, 0.8],
  },
  shotgun: {
    name: 'SHOTGUN', level: 3, damage: 12, pellets: 8, rate: 1.1, mag: 6, reload: 2,
    speed: 38, spread: 0.42, range: 13, color: 0xff8a3b, shake: 0.22, tracer: [0.06, 0.8],
  },
  rifle: {
    name: 'ASSAULT RIFLE', level: 5, damage: 18, rate: 7.5, mag: 30, reload: 1.8,
    speed: 50, spread: 0.05, range: 28, color: 0xfff07a, shake: 0.06, tracer: [0.06, 1.0],
  },
  sniper: {
    name: 'SNIPER', level: 8, damage: 120, rate: 1.1, mag: 5, reload: 2, pierce: 3, // trifft 1 + 2 Zombies
    speed: 85, spread: 0, range: 42, color: 0x9ef7ff, shake: 0.16, tracer: [0.09, 2.2],
  },
  flamer: {
    name: 'FLAMETHROWER', level: 10, damage: 14, rate: 8, mag: 80, reload: 2.5, // rate = Ticks pro Sekunde, mag = Tank
    flame: { range: px(180), cone: 0.42 },
    color: 0xff7a1a, shake: 0.02,
  },
  rocket: {
    name: 'ROCKET LAUNCHER', level: 13, damage: 100, rate: 1, mag: 5, reload: 2.4, splash: px(100),
    speed: 21, spread: 0, range: 30, color: 0xff5a2a, shake: 0.3, tracer: [0.22, 0.55],
  },

  // Evolutionen: ersetzen die Waffe im selben Slot, behalten deren Waffenstufe
  minigun: {
    name: 'MINIGUN', evolution: true, from: 'rifle', requires: { attackSpeed: 3 },
    damage: 14, rate: 20, mag: 120, reload: 3,
    speed: 52, spread: 0.13, range: 26, color: 0xffe14d, shake: 0.07, tracer: [0.06, 1.0],
  },
  dragon: {
    name: 'DRAGON BREATH', evolution: true, from: 'shotgun', requires: { pierce: 2 },
    damage: 12, pellets: 8, rate: 1.1, mag: 6, reload: 2,
    burn: { damage: 30, duration: 3, spread: 1.6 }, // spread = Ansteckungen pro Sekunde bei Kontakt
    speed: 38, spread: 0.42, range: 13, color: 0xff4a1a, shake: 0.24, tracer: [0.08, 0.9],
  },
  cluster: {
    name: 'CLUSTER LAUNCHER', evolution: true, from: 'rocket', requires: { damage: 3 },
    damage: 100, rate: 1, mag: 5, reload: 2.4, splash: px(100),
    cluster: { count: 3, damage: 40, radius: px(55) },
    speed: 21, spread: 0, range: 30, color: 0xff3dd8, shake: 0.32, tracer: [0.24, 0.6],
  },
}

export const BASE_WEAPONS = Object.keys(WEAPONS).filter((id) => !WEAPONS[id].evolution)
export const EVOLUTIONS = Object.keys(WEAPONS).filter((id) => WEAPONS[id].evolution)

// Waffenstufen 1–5: Bonus auf den Grundschaden
export const WEAPON_LEVEL_BONUS = [0, 0.1, 0.2, 0.3, 0.4]
export const MAX_WEAPON_LEVEL = WEAPON_LEVEL_BONUS.length

// ---------- Upgrades (Level-up-Karten) ----------
// step = Wert pro Stufe, max = Höchststufe. Gleichartige Boni addieren sich innerhalb der Kategorie.
export const UPGRADES = {
  damage: { name: 'DAMAGE BOOST', step: 0.12, max: 5, icon: 'mdi-sword', text: (s) => `+${pct(s)} Waffenschaden` },
  attackSpeed: { name: 'ATTACK SPEED', step: 0.1, max: 5, icon: 'mdi-flash', text: (s) => `+${pct(s)} Feuerrate` },
  magazine: { name: 'EXTENDED MAGAZINE', step: 0.2, max: 3, icon: 'mdi-ammunition', text: (s) => `+${pct(s)} Magazin` },
  crit: { name: 'CRITICAL STRIKE', step: 0.07, max: 5, icon: 'mdi-target', text: (s) => `+${pct(s)} Kritische Trefferchance` },
  critDamage: { name: 'CRITICAL DAMAGE', step: 0.15, max: 5, icon: 'mdi-star-four-points', text: (s) => `+${pct(s)} Kritischer Schaden` },
  speed: { name: 'MOVEMENT SPEED', step: 0.08, max: 4, icon: 'mdi-run-fast', text: (s) => `+${pct(s)} Laufgeschwindigkeit` },
  maxHp: { name: 'MAX HEALTH', step: 20, max: 5, icon: 'mdi-heart-plus', text: (s) => `+${s} max. HP (und +${s} HP)` },
  armor: { name: 'ARMOR', step: 0.07, max: 5, icon: 'mdi-shield-half-full', text: (s) => `+${pct(s)} Schadensreduktion` },
  pierce: { name: 'BULLET PIERCE', step: 1, max: 2, icon: 'mdi-arrow-collapse-right', text: () => 'Kugeln durchschlagen +1 Zombie' },
  ricochet: { name: 'RICOCHET', step: 1, max: 2, icon: 'mdi-call-split', text: () => 'Kugeln prallen +1-mal ab' },
  magnet: { name: 'XP MAGNET', step: px(40), max: 4, icon: 'mdi-magnet', text: () => '+40 Einsammelradius' },
  regen: { name: 'REGENERATION', step: 1, max: 3, icon: 'mdi-water-plus', text: () => '+1 HP nach je 12 Kills' },
}
export const REGEN_KILLS = 12

// Sofortheilung: beliebig oft, erscheint nur bei fehlenden HP
export const INSTANT_HEAL = 25

// Endless Mastery: unbegrenzt, wirkt mit abnehmendem Ertrag (Bonus = step × √Stufe)
export const MASTERY = {
  mDamage: { name: 'MASTER DAMAGE', step: 0.03, icon: 'mdi-sword-cross', text: 'Grundschaden' },
  mAttackSpeed: { name: 'MASTER ATTACK SPEED', step: 0.02, icon: 'mdi-flash-outline', text: 'Feuerrate' },
  mHealth: { name: 'MASTER HEALTH', step: 5, icon: 'mdi-heart-outline', text: 'max. HP' },
  mRegen: { name: 'MASTER REGENERATION', step: 1, icon: 'mdi-water-outline', text: 'HP nach je 30 Kills' },
}
export const MASTERY_REGEN_KILLS = 30
export const masteryBonus = (step, level) => step * Math.sqrt(level)

function pct(value) {
  return `${Math.round(value * 100)} %`
}

// ---------- XP und Level ----------
export const xpNext = (level) => Math.floor(30 + 5 * (level - 1) + 1.5 * (level - 1) ** 2)
export const XP_ORB = { attract: 16, collect: 0.6, max: 260 }

// ---------- Gegner ----------
// from = ab dieser Welle, score = Basispunkte, xp = Erfahrung pro Kill.
// scale/radius/Farben für die Block-Figur.
export const ENEMIES = {
  walker: {
    name: 'NORMAL ZOMBIE', from: 1, hp: 65, speed: px(105), damage: 8, xp: 4, score: 100,
    attackRate: 0.85, radius: 0.42, scale: 1,
    skin: 0x8fd14f, shirt: 0x6b2c8f, pants: 0x2d2a4a, eye: 0xd8ff3d,
  },
  runner: {
    name: 'RUNNER', from: 4, hp: 42, speed: px(190), damage: 6, xp: 5, score: 120,
    attackRate: 0.6, radius: 0.36, scale: 0.82,
    skin: 0xb6e85a, shirt: 0x9a2b4f, pants: 0x3a2440, eye: 0xff4d4d,
  },
  brute: {
    name: 'TANK', from: 6, hp: 230, speed: px(70), damage: 14, xp: 12, score: 250,
    attackRate: 1.2, radius: 0.72, scale: 1.65,
    skin: 0x5f9e3a, shirt: 0x3b1f63, pants: 0x1f1d33, eye: 0xffe14d,
  },
  spitter: {
    name: 'SPITTER', from: 9, hp: 58, speed: px(90), damage: 7, xp: 8, score: 160,
    attackRate: 1, radius: 0.42, scale: 1.05,
    skin: 0x4fd18f, shirt: 0x2b5f8f, pants: 0x22304a, eye: 0x3dff9e,
    range: 9, spitRate: 2.5, spitSpeed: 11,
  },
  exploder: {
    name: 'EXPLODER', from: 12, hp: 72, speed: px(145), damage: 16, xp: 7, score: 180,
    attackRate: 1, radius: 0.5, scale: 1.18,
    skin: 0xd8a03a, shirt: 0xa8321f, pants: 0x3a1a1a, eye: 0xffa020,
    blast: px(85), fuse: 0.6, trigger: 1.5,
  },
  boss: {
    name: 'KOLOSS', hp: 900, speed: 2.4, damage: 8, attackRate: 1, radius: 1.5, scale: 3.4,
    skin: 0x7a3fa0, shirt: 0x2a0f3d, pants: 0x170a24, eye: 0xff3dd8,
  },
}

// Elitegegner: verstärkte Variante jedes normalen Typs
export const ELITE = {
  from: 15,
  hp: 2.5,
  damage: 1.35,
  speed: 1.2,
  maxSpeed: px(230),
  xp: 3,
  score: 2,
  chance: (wave) => (wave < 15 ? 0 : Math.min(0.12, 0.03 + 0.003 * (wave - 15))),
  shirt: 0x8a1630,
  eye: 0xffd23d,
}

// ---------- Gegnerskalierung (ohne Obergrenze) ----------
export const hpMultiplier = (wave) => 1 + 0.065 * (wave - 1) + 0.0015 * (wave - 1) ** 2
export const damageMultiplier = (wave) => 1 + 0.035 * (wave - 1) + 0.00015 * (wave - 1) ** 2

export function enemyStats(type, wave, elite = false) {
  const base = ENEMIES[type]
  const stats = {
    ...base,
    hp: Math.round(base.hp * hpMultiplier(wave)),
    damage: Math.round(base.damage * damageMultiplier(wave)),
    elite,
  }
  if (elite) {
    stats.hp = Math.round(stats.hp * ELITE.hp)
    stats.damage = Math.round(stats.damage * ELITE.damage)
    stats.speed = Math.min(ELITE.maxSpeed, base.speed * ELITE.speed)
    stats.xp = base.xp * ELITE.xp
    stats.score = base.score * ELITE.score
  }
  return stats
}

// ---------- Wellen ----------
export const WAVE_BREAK = 7
export const FIRST_BREAK = 2.6

export const waveCount = (wave) => Math.round(25 + 6 * (wave - 1) + Math.min(0.18 * (wave - 1) ** 2, 160))
export const spawnDuration = (wave) => Math.min(55, 35 + (wave - 1))
export const maxActive = (wave) => Math.min(90, 18 + 2 * wave)

// Anteile der Spezialgegner je Welle (Obergrenzen laut Plan, Rest sind normale Zombies ≥ 30 %)
export function waveMix(wave) {
  const ramp = (from, start, perWave, cap) => (wave < from ? 0 : Math.min(cap, start + perWave * (wave - from)))
  return {
    runner: ramp(ENEMIES.runner.from, 0.08, 0.012, 0.25),
    brute: ramp(ENEMIES.brute.from, 0.04, 0.006, 0.12),
    spitter: ramp(ENEMIES.spitter.from, 0.05, 0.007, 0.15),
    exploder: ramp(ENEMIES.exploder.from, 0.05, 0.007, 0.15),
  }
}

// Zusammensetzung einer Welle: Liste { type, elite } in Spawn-Reihenfolge
export function waveRoster(wave, rng = Math.random) {
  const mix = waveMix(wave)
  const eliteChance = ELITE.chance(wave)
  const roster = []
  const count = waveCount(wave)
  for (let i = 0; i < count; i++) {
    let r = rng()
    let type = 'walker'
    for (const [id, share] of Object.entries(mix)) {
      if (r < share) {
        type = id
        break
      }
      r -= share
    }
    roster.push({ type, elite: rng() < eliteChance })
  }
  return roster
}

// ---------- Bosse ----------
// Ein Boss alle BOSS.every Wellen, zusätzlich zu den regulären Zombies. Die Stärke folgt der
// Planungsformel mit 5er-Index (hpStep); weil der Boss nur alle 10 Wellen kommt, ist er um hpFactor
// zäher. Schaden ≈ 1,8 × normaler Zombie derselben Welle.
export const BOSS = {
  every: 10,
  hp: 900,
  hpStep: 5,
  hpFactor: 1.6,
  damage: 1.8,
  score: 3000, // × Bossindex
  xp: 60, // × Bossindex
  heal: 30,
  spawnDelay: 4, // so lange nach Wellenbeginn bricht er herein
}

export const isBossWave = (wave) => wave > 0 && wave % BOSS.every === 0
export const bossIndex = (wave) => Math.floor(wave / BOSS.every)
// Bossstärke wie im Plan: Index = Welle / 5
export function bossHp(wave) {
  const i = wave / BOSS.hpStep
  return Math.round(BOSS.hp * BOSS.hpFactor * (1 + 0.5 * (i - 1) + 0.15 * (i - 1) ** 2))
}
export const bossDamage = (wave) => Math.round(BOSS.damage * ENEMIES.walker.damage * damageMultiplier(wave))
// Zusätzlich parallel aktive Mechaniken: ab Welle 30 eine, ab Welle 50 zwei
export const bossExtraMechanics = (wave) => (wave >= 50 ? 2 : wave >= 30 ? 1 : 0)

// ---------- Heilung ----------
export const HEALTH_PACK = { chance: 0.01, heal: 15, life: 16 }

// ---------- Punkte ----------
export const scoreMultiplier = (wave) => 1 + 0.025 * (wave - 1)
export const waveClearScore = (wave) => 500 + 50 * wave

// ---------- Barrikaden (Rechtsklick / F) ----------
export const GADGET = { start: 3, perWave: 1, max: 6, wallHp: 260 }
// Fässer in der Arena, Schaden wächst mit den Gegner-HP mit
export const BARREL = { hp: 30, damage: 170, radius: 4.2, selfDamage: 0.25 }

// ---------- Highscore und Skins ----------
export const BEST_KEY = 'omg-zombies-best' // beste Punktzahl (Anzeige im Arcade)
export const BEST_WAVE_KEY = 'omg-zombies-best-wave' // höchste erreichte Welle
export const RUNS_KEY = 'omg-zombies-runs' // Bestenliste der Runs
export const SKINS_KEY = 'omg-zombies-skins'
export const SKIN_KEY = 'omg-zombies-skin'

// Kosmetische Skins, freigeschaltet durch das Überleben der Welle (keine Gameplay-Vorteile)
export const SKINS = [
  { id: 'default', name: 'STANDARD', wave: 0, body: 0xffbe1a, armor: 0x2a2d44, eye: 0x7ff4ff, scarf: 0xe0232f },
  { id: 'bronze', name: 'BRONZE', wave: 10, body: 0xcd7f32, armor: 0x3a2a22, eye: 0xffc28a, scarf: 0x7a3a1a },
  { id: 'silver', name: 'SILBER', wave: 20, body: 0xd8dde6, armor: 0x3a4052, eye: 0xb8e8ff, scarf: 0x4a5a8a },
  { id: 'gold', name: 'GOLD', wave: 30, body: 0xffd700, armor: 0x5a4210, eye: 0xfff3a0, scarf: 0xb8860b, metal: true },
  { id: 'diamond', name: 'DIAMANT', wave: 50, body: 0x9ff0ff, armor: 0x1f4a6a, eye: 0xffffff, scarf: 0x3dd8ff, metal: true },
  { id: 'neon', name: 'NEON', wave: 75, body: 0xff3dd8, armor: 0x140a24, eye: 0xb6ff3a, scarf: 0x45f0ff, glow: 0.6 },
  { id: 'legend', name: 'LEGENDÄR', wave: 100, body: 0xff3a3a, armor: 0x120a18, eye: 0xffffff, scarf: 0xffd700, glow: 0.4, rainbow: true },
]
