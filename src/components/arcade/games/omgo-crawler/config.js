// OMGO CRAWLER: Balancing und feste Werte (ohne three.js, in Node testbar)

export const GAME_ID = 'omgo-crawler'
export const BEST_KEY = 'omg-crawler-best'
export const BEST_FLOOR_KEY = 'omg-crawler-best-floor'
export const DISCOVERED_KEY = 'omg-crawler-discovered' // Sammlung: schon einmal aufgehobene Items

// Welt
export const TILE = 2.5 // Kantenlänge einer Rasterzelle in m
export const WALL_H = 6.5 // Raumhöhe in m

// Tempo realistischer und Souls-näher: Gehen/Joggen ~4,6 m/s (vorher 7,4), Sprint ×1,4 ≈ 6,4 m/s (vorher 11,5).
// Ausweichen/Blocken/Parieren: combat.js
export const PLAYER = {
  hp: 100,
  speed: 4.6,
  sprint: 1.4,
  slideSpeed: 8.5,
  accel: 45,
  radius: 0.34,
  eye: 1.6,
  dashCooldown: 0.85, // nur noch Basis für Item-Werte (Ausweichen kostet Ausdauer statt Abklingzeit)
}

// ---------- Nahkampfwaffen ----------
// Das Spiel lebt vom Nahkampf. Jede Waffe hat ein eigenes Gefühl:
//   kind     cut (schneidet sauber, trennt an der Schlagebene) | blunt (zermalmt: Krater, Knochen brechen, Köpfe
//            zerplatzen) | pierce (bohrt tief, tödlich am Kopf)
//   damage   Schaden pro Treffer, limbMult = wie stark Gliedmaßen/Kopf leiden
//   speed    Tempo der Schlaganimation (1 = Axt), range = Reichweite (m), cleave = Gegner pro Schlag
//   weight   Wucht: Hitstop, Kamera-Kick, Rückstoß, Zeitlupe; twoHanded = beidhändig geführt
// rarity bestimmt, in welcher Case und wie selten sie fällt. Die Holzfälleraxt hat jeder (Standard).
export const MELEE = {
  axe: { id: 'axe', name: 'Holzfälleraxt', rarity: 'common', kind: 'cut', damage: 58, limbMult: 2.4, speed: 1, range: 2.7, cleave: 2, weight: 1, desc: 'Ehrliche Arbeit. Trennt alles, was sich bewegt.' },
  cleaver: { id: 'cleaver', name: 'Fleischerbeil', rarity: 'common', kind: 'cut', damage: 44, limbMult: 2.7, speed: 1.35, range: 2.3, cleave: 1, weight: 0.7, desc: 'Kurz, schnell, chirurgisch. Gliedmaßen fallen wie Wurst.' },
  pipe: { id: 'pipe', name: 'Eisenrohr', rarity: 'common', kind: 'blunt', damage: 42, limbMult: 1.8, speed: 1.3, range: 2.6, cleave: 1, weight: 0.85, desc: 'Rostig, schwer, zuverlässig. Bricht Knochen.' },
  machete: { id: 'machete', name: 'Machete', rarity: 'uncommon', kind: 'cut', damage: 50, limbMult: 2.9, speed: 1.28, range: 2.8, cleave: 2, weight: 0.85, desc: 'Lange Klinge, schnelle Kombos. Schlitzt ganze Reihen auf.' },
  pickaxe: { id: 'pickaxe', name: 'Spitzhacke', rarity: 'uncommon', kind: 'pierce', damage: 72, limbMult: 2.3, speed: 0.86, range: 2.8, cleave: 1, weight: 1.25, desc: 'Ein Treffer in den Schädel – Gespräch beendet.' },
  mace: { id: 'mace', name: 'Morgenstern', rarity: 'rare', kind: 'blunt', damage: 74, limbMult: 2.2, speed: 0.86, range: 2.7, cleave: 2, weight: 1.45, desc: 'Stachelkugel an Eichenholz. Köpfe platzen wie Melonen.' },
  sledge: { id: 'sledge', name: 'Vorschlaghammer', rarity: 'rare', kind: 'blunt', damage: 118, limbMult: 2.5, speed: 0.62, range: 3, cleave: 3, weight: 2.3, twoHanded: true, desc: 'Langsam. Unaufhaltsam. Schleudert Leichen durch den Raum.' },
  greatsword: { id: 'greatsword', name: 'Zweihänder', rarity: 'epic', kind: 'cut', damage: 92, limbMult: 3, speed: 0.76, range: 3.4, cleave: 4, weight: 1.75, twoHanded: true, desc: 'Weite Bögen, die ganze Gruppen halbieren.' },
  executioner: { id: 'executioner', name: 'Henkersaxt', rarity: 'legendary', kind: 'cut', damage: 125, limbMult: 3.6, speed: 0.72, range: 3.2, cleave: 4, weight: 2.1, twoHanded: true, lifesteal: 6, desc: 'Glühende Runen. Jeder Kill nährt dich mit dem Blut der Toten.' },
}
export const DEFAULT_MELEE = 'axe'
export const MELEE_ORDER = Object.keys(MELEE)

// Schlagablauf bei speed 1 (s): Ausholen, Schlag (Klinge fegt durch die Bahn), Erholung
export const SWING = { windup: 0.34, strike: 0.1, recover: 0.4, comboWindow: 0.32, chargeMin: 0.3, chargeFull: 0.95 }

// Feuerwaffen sind Beiwerk: Munition ist selten
export const GUNS = {
  shotgun: { id: 'shotgun', name: 'SCHROTFLINTE', slot: 2, pellets: 9, damage: 13, spread: 0.085, limbMult: 1.1, rate: 0.82, ammo: 'shells', range: 45 },
  nailgun: { id: 'nailgun', name: 'NAGLER', slot: 3, pellets: 1, damage: 15, spread: 0.022, limbMult: 1.3, rate: 0.085, ammo: 'nails', range: 55 },
}

/** Waffen eines Runs: Slot 1 Nahkampf (Loadout), 2 Schrotflinte, 3 Nagler */
export function weaponSet(meleeId) {
  const m = MELEE[meleeId] ?? MELEE[DEFAULT_MELEE]
  return [{ ...m, slot: 1, melee: true, ammo: null, name: m.name.toUpperCase() }, GUNS.shotgun, GUNS.nailgun]
}
export const WEAPONS = weaponSet(DEFAULT_MELEE)

export const AMMO_MAX = { shells: 24, nails: 120 }
export const START_AMMO = { shells: 4, nails: 0 }
export const NAILGUN_FLOOR = 3 // ab dieser Ebene kann der Nagler irgendwo liegen
export const AMMO_ROOM_CHANCE = 0.12 // Chance je Raum auf eine Munitionskiste
export const AMMO_DROP_CHANCE = 0.04 // Chance, dass ein Gegner Munition fallen lässt

// ---------- Cases (Arcade-Credits → neue Nahkampfwaffen) ----------
export const CASES = [
  { id: 'rusty', name: 'Rostige Kiste', description: 'Werkzeug aus dem Keller.', price: 300, dropTable: 'standard', colors: ['#3a2a1e', '#8a5a34'] },
  { id: 'butcher', name: 'Schlachterkiste', description: 'Bessere Chancen auf schweres Gerät.', price: 800, dropTable: 'premium', colors: ['#4a0a10', '#d8303a'] },
  { id: 'hell', name: 'Höllenkiste', description: 'Nur Rare und besser.', price: 2000, dropTable: 'prestige', colors: ['#2a0606', '#ff6a1a'] },
]

// Gegner. parts: Anteil der Lebenspunkte, die ein Körperteil aushält, bevor es abreißt.
// scale: Größe des Modells, skin/cloth/pants/eyes: Farben der Pixeltexturen
export const ENEMIES = {
  ghoul: {
    name: 'GHUL',
    hp: 60,
    speed: 3.9,
    damage: 10,
    reach: 1.25,
    attackTime: 0.38,
    cooldown: 0.9,
    scale: 1,
    skin: '#7f9a72',
    cloth: '#4d3b2c',
    pants: '#3a3029',
    eyes: '#ffe14a',
    pose: 'reach',
  },
  spitter: {
    name: 'SPUCKER',
    hp: 52,
    speed: 3.1,
    damage: 12,
    reach: 1.2,
    attackTime: 0.5,
    cooldown: 1.9,
    scale: 0.95,
    skin: '#8d74a8',
    cloth: '#2f4a3a',
    pants: '#2a2a33',
    eyes: '#7dff5a',
    ranged: true,
    keepDistance: 7,
    pose: 'swing',
  },
  brute: {
    name: 'BRUTALO',
    hp: 230,
    speed: 2.5,
    damage: 24,
    reach: 1.7,
    attackTime: 0.55,
    cooldown: 1.3,
    scale: 1.42,
    skin: '#b47e5c',
    cloth: '#5a1f1f',
    pants: '#2b2320',
    eyes: '#ff5a2a',
    pose: 'swing',
  },
  butcher: {
    name: 'DER SCHLÄCHTER',
    hp: 1500,
    speed: 3.2,
    damage: 34,
    reach: 2.4,
    attackTime: 0.6,
    cooldown: 1.1,
    scale: 2.15,
    skin: '#c98d70',
    cloth: '#d8d0c0',
    pants: '#3b2e2a',
    eyes: '#ff2020',
    pose: 'swing',
    boss: true,
  },
}

// Anteil an den Lebenspunkten je Körperteil (Torso reißt nicht ab, nur bei Explosion)
export const PART_HP = { head: 0.36, armL: 0.3, armR: 0.3, legL: 0.42, legR: 0.42 }
// Schaden am Gegner selbst je getroffenem Teil
export const PART_BODY_MULT = { head: 1.7, torso: 1, armL: 0.55, armR: 0.55, legL: 0.65, legR: 0.65 }
// Schaden in einem Frame über diesem Anteil der max. Lebenspunkte => Gegner zerplatzt
export const OVERKILL = 1.4

export const SCORE = { kill: 100, sever: 25, decap: 75, explode: 150, floor: 500 }

// Anteil der getöteten Gegner, ab dem sich der Ausgang öffnet
export const EXIT_RATIO = 0.75

export const PICKUPS = {
  health: { amount: 25 },
  glob: { amount: 8 },
  shells: { amount: 8 },
  nails: { amount: 40 },
}

// Arcade-Credits am Ende eines Runs (gedeckelt)
export function runCredits({ floor, kills }) {
  return Math.max(0, Math.min(400, (floor - 1) * 20 + Math.floor(kills / 2)))
}
