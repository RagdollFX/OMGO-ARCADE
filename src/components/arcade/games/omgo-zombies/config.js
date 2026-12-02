// OMGO ZOMBIES: alle Balancing-Werte an einer Stelle – Spieler, Waffen, Statuseffekte, Gegner,
// Wellen, Bosse, XP, Punkte. Upgrade-Bäume, Synergien, Relikte und Evolutionen stehen in upgrades.js. Das Spiel ist endlos: Alle Wellenwerte werden aus Formeln berechnet,
// es gibt keine letzte Welle.
//
// Einheiten: 1 = eine Bodenkachel, Zeiten in Sekunden. Die Planungswerte sind in Pixeln bei einer
// virtuellen Auflösung von 1280×720 angegeben; px() rechnet sie in Kacheln um
// (240 px/s Laufgeschwindigkeit = 7,2 Kacheln/s).
export const PX = 0.03
const px = (value) => Math.round(value * PX * 100) / 100

// ---------- Spieler ----------
// Leben zählt in Herzen zu je PLAYER.heart HP (Start 4 Herzen = 100 HP, höchstens 20 Herzen).
// walk = Anteil der Laufgeschwindigkeit beim Schießen, vision = Sichtradius (Blendung, Ziele).
export const PLAYER = {
  hearts: 4,
  heart: 25,
  maxHearts: 20,
  speed: px(240),
  walk: 0.6,
  radius: 0.42,
  invulnerable: 0.65, // Unverwundbarkeit nach erlittenem Schaden
  magnet: px(90), // XP-Einsammelradius
  vision: 11,
  dodgeCap: 0.7,
  dodgeDecay: 0.85, // jedes Ausweichen in Folge senkt die Chance auf × 0,85, ein Treffer setzt zurück
  pickupRadius: 0.8, // Health-Packs einsammeln
}
export const PLAYER_HP = PLAYER.hearts * PLAYER.heart

// ---------- Waffen ----------
// Eine Waffe pro Run, gewählt vor dem Start. Werte wie auf der Waffenkarte:
// damage = Schaden pro Projektil, rate = Schuss/s, projectiles = Projektile pro Schuss, mag = Magazin,
// reload = Nachladezeit (s), spread = Streuung (Grad), knockback, speed = Geschosstempo,
// pierce = zusätzlich durchschlagene Gegner, bounce = Abpraller, proc = Faktor auf Treffer-Chancen.
// range/color/tracer/shake betreffen nur Flugbahn und Darstellung.
export const WEAPONS = {
  pistol: {
    name: 'PISTOLE', damage: 22, rate: 4, projectiles: 1, mag: 6, reload: 1, spread: 0, knockback: 2,
    speed: 42, pierce: 0, bounce: 0, proc: 1, range: 26, color: 0xffd34d, shake: 0.05, tracer: [0.06, 0.9],
    icon: 'mdi-pistol',
    text: 'Solide Startwaffe',
  },
  smg: {
    name: 'SMG', damage: 9, rate: 9, projectiles: 1, mag: 24, reload: 1.6, spread: 10, knockback: 1,
    speed: 44, pierce: 0, bounce: 0, proc: 0.6, range: 22, color: 0xffb13b, shake: 0.04, tracer: [0.05, 0.8],
    icon: 'mdi-flash',
    text: 'Viele kleine Treffer',
  },
  shotgun: {
    name: 'SHOTGUN', damage: 11, rate: 5, projectiles: 4, mag: 2, reload: 1, spread: 45, knockback: 1,
    speed: 38, pierce: 1, bounce: 0, proc: 0.6, range: 11, color: 0xff8a3b, shake: 0.2, tracer: [0.06, 0.8],
    icon: 'mdi-dots-triangle',
    text: 'Kurze Reichweite, Schrot durchschlägt',
  },
  rifle: {
    name: 'ASSAULT RIFLE', damage: 16, rate: 6, projectiles: 1, mag: 20, reload: 1.6, spread: 4, knockback: 1,
    speed: 50, pierce: 0, bounce: 0, proc: 0.75, range: 28, color: 0xfff07a, shake: 0.06, tracer: [0.06, 1.0],
    icon: 'mdi-ammunition',
    text: 'Ausgewogen, großes Magazin',
  },
  sniper: {
    name: 'SNIPER', damage: 110, rate: 1.2, projectiles: 1, mag: 4, reload: 1.6, spread: 0, knockback: 5,
    speed: 85, pierce: 2, bounce: 0, proc: 1.5, range: 42, color: 0x9ef7ff, shake: 0.16, tracer: [0.09, 2.2],
    icon: 'mdi-crosshairs-gps',
    text: 'Langsam, durchschlägt 2 Zombies',
  },
  flamer: {
    name: 'FLAMETHROWER', damage: 5, rate: 7, projectiles: 1, mag: 40, reload: 1.6, spread: 48, knockback: 0.6,
    speed: 0, pierce: 999, bounce: 0, proc: 0.35, range: px(180), color: 0xff7a1a, shake: 0.02,
    flame: true, // trifft alles im Kegel (spread = Kegelbreite), jeder Treffer setzt 1 Brand-Stapel
    icon: 'mdi-fire',
    text: 'Kurzer Kegel, jeder Treffer brennt',
  },
  rocket: {
    name: 'ROCKET LAUNCHER', damage: 70, rate: 1.4, projectiles: 1, mag: 4, reload: 1.8, spread: 0, knockback: 3,
    speed: 21, pierce: 0, bounce: 0, proc: 1, range: 30, splash: px(100), color: 0xff5a2a, shake: 0.3, tracer: [0.22, 0.55],
    icon: 'mdi-rocket-launch',
    text: 'Explodiert, trifft Gruppen',
  },
}
export const WEAPON_IDS = Object.keys(WEAPONS)

// ---------- Statuseffekte ----------
// Feste Grundwerte; sie wachsen nur über eigene Boni (Brandschaden, Blitzschaden, Freeze-Dauer).
// Fluch und Kälteschäden (Frostbite) skalieren dagegen mit dem Waffenschaden bzw. den Max-HP.
export const STATUS = {
  burn: { dps: 3.3, duration: 4, tick: 0.25, max: 30 }, // jeder Stapel läuft einzeln ab
  freeze: { duration: 1.5, boss: 0.3, bossImmune: 1.2 }, // Bosse danach kurz immun
  curse: { delay: 0.75, damage: 2 }, // nach 0,75 s Schaden = 200 % Waffenschaden
  lightning: { damage: 24, radius: 1.1 },
  smite: { damage: 22, radius: 3 },
}

// ---------- XP und Level ----------
// Jeder kleine Gegner bringt wenige XP (siehe ENEMIES.xp). Ab Level 20 wählt man die Waffen-Evolution.
export function xpNext(level) {
  if (level < 20) return 10 * level - 5
  if (level === 20) return 16 * level - 8
  if (level < 40) return 13 * level - 6
  if (level < 60) return 16 * level - 8
  return level * level
}
export const EVOLUTION_LEVEL = 20
export const CARD_COUNT = 5
export const XP_ORB = { attract: 16, collect: 0.6, max: 260 }

// ---------- Gegner ----------
// from = ab dieser Welle, score = Basispunkte, xp = Erfahrung pro Kill.
// scale/radius/Farben für die Block-Figur.
export const ENEMIES = {
  walker: {
    name: 'NORMAL ZOMBIE', from: 1, hp: 65, speed: px(105), damage: 8, xp: 1, score: 100,
    attackRate: 0.85, radius: 0.42, scale: 1,
    skin: 0x8fd14f, shirt: 0x6b2c8f, pants: 0x2d2a4a, eye: 0xd8ff3d,
  },
  runner: {
    name: 'RUNNER', from: 4, hp: 42, speed: px(190), damage: 6, xp: 1, score: 120,
    attackRate: 0.6, radius: 0.36, scale: 0.82,
    skin: 0xb6e85a, shirt: 0x9a2b4f, pants: 0x3a2440, eye: 0xff4d4d,
  },
  brute: {
    name: 'TANK', from: 6, hp: 230, speed: px(70), damage: 14, xp: 3, score: 250,
    attackRate: 1.2, radius: 0.72, scale: 1.65,
    skin: 0x5f9e3a, shirt: 0x3b1f63, pants: 0x1f1d33, eye: 0xffe14d,
  },
  spitter: {
    name: 'SPITTER', from: 9, hp: 58, speed: px(90), damage: 7, xp: 2, score: 160,
    attackRate: 1, radius: 0.42, scale: 1.05,
    skin: 0x4fd18f, shirt: 0x2b5f8f, pants: 0x22304a, eye: 0x3dff9e,
    range: 9, spitRate: 2.5, spitSpeed: 11,
  },
  exploder: {
    name: 'EXPLODER', from: 12, hp: 72, speed: px(145), damage: 16, xp: 2, score: 180,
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
// Atempause in Welle 5–11: hier wurden Builds ohne Flächenschaden in der Simulation meist überrannt.
// Weniger Zombies und etwas weniger HP, mit weichem Übergang davor und danach
export const earlyRelief = (wave) => (wave >= 6 && wave <= 10 ? 1 : wave === 5 || wave === 11 ? 0.5 : 0)
export const reliefCount = (wave) => 1 - 0.2 * earlyRelief(wave)
export const reliefHp = (wave) => 1 - 0.1 * earlyRelief(wave)
export const damageMultiplier = (wave) => 1 + 0.035 * (wave - 1) + 0.00015 * (wave - 1) ** 2

export function enemyStats(type, wave, elite = false) {
  const base = ENEMIES[type]
  const stats = {
    ...base,
    hp: Math.round(base.hp * hpMultiplier(wave) * reliefHp(wave)),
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

export const waveCount = (wave) => Math.round((25 + 6 * (wave - 1) + Math.min(0.18 * (wave - 1) ** 2, 160)) * reliefCount(wave))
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
  heal: 30, // Bosse geben keine XP, sondern ein Relikt (1 aus 3)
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
