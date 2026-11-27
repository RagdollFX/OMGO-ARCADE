// Waffenskins, Seltenheiten und Cases – reine Daten, gemeinsam für Browser und Server.
// Skins sind rein kosmetisch (PBR-Materialien), sie verändern keine Spielwerte.
//
// Materialbeschreibung pro Teil der Waffe:
//   body    Hauptteil   accent  Griffe/Schaft   glow  Leuchtelemente (Visier, Streifen)
//   { color, metal (0–1), rough (0–1), pattern?, color2?, emissive?, glow? }
// pattern: camo | digital | stripes | hex | carbon | damascus | marble | circuit | gradient | wood | checker
// fx (nur Legendary): pulse | rainbow | sparkle | flow – zusätzliche Effekte ohne Gameplay-Vorteil.
//
// Seltenheiten, Drop-Wahrscheinlichkeiten und die Ziehung selbst sind zentral für alle Arcade-Spiele
// (components/arcade/core). Credits, Inventar und Case-Käufe laufen über den ArcadeStore (meta/profile.js).
import { RARITIES, RARITY_ORDER, DROP_TABLES } from '../../../core/rarities.js'
import { lootContents, lootChance } from '../../../core/loot.js'

export { RARITIES, RARITY_ORDER }

/** Werkslackierung jeder Waffe (immer im Inventar, nicht in Cases). */
export const DEFAULT_SKIN = {
  id: 'default',
  name: 'Werkslack',
  rarity: 'common',
  mat: {
    // Brünierter Stahl und Holz
    body: { color: 0x25282e, metal: 0.6, rough: 0.45 },
    accent: { color: 0x8a5530, color2: 0x5a321a, pattern: 'wood', metal: 0, rough: 0.6 },
    glow: { color: 0xffc547 },
  },
}

const S = (id, name, weapon, rarity, mat, fx) => ({ id, name, weapon, rarity, mat, fx })

export const SKINS = [
  // ---------- Assault Rifle ----------
  S('ar-slate', 'Schiefer', 'ar', 'common', { body: { color: 0x59606e, metal: 0.3, rough: 0.6 }, accent: { color: 0x2a2d33, metal: 0.1, rough: 0.8 } }),
  S('ar-sandstorm', 'Sandsturm', 'ar', 'common', { body: { color: 0xc8a776, color2: 0x8a6c45, pattern: 'camo', metal: 0.05, rough: 0.85 }, accent: { color: 0x5b4632, metal: 0.05, rough: 0.9 } }),
  S('ar-forest', 'Waldläufer', 'ar', 'uncommon', { body: { color: 0x4b6b3a, color2: 0x23331b, pattern: 'camo', metal: 0.05, rough: 0.8 }, accent: { color: 0x3a2b1e, pattern: 'wood', color2: 0x24180f, metal: 0, rough: 0.7 } }),
  S('ar-arctic', 'Arktis', 'ar', 'uncommon', { body: { color: 0xe8eef5, color2: 0x7f9bb8, pattern: 'digital', metal: 0.05, rough: 0.7 }, accent: { color: 0x3c4b5c, metal: 0.2, rough: 0.6 } }),
  S('ar-carbon', 'Carbon Gold', 'ar', 'rare', { body: { color: 0x1d1f24, color2: 0x33363d, pattern: 'carbon', metal: 0.4, rough: 0.35 }, accent: { color: 0xd8a641, metal: 1, rough: 0.25 }, glow: { color: 0xffc547 } }),
  S('ar-voltage', 'Hochspannung', 'ar', 'epic', { body: { color: 0x10202e, color2: 0x2ee6ff, pattern: 'circuit', metal: 0.6, rough: 0.3, emissive: 0x2ee6ff }, accent: { color: 0x0b1118, metal: 0.8, rough: 0.3 }, glow: { color: 0x2ee6ff } }),
  S('ar-midas', 'Midas', 'ar', 'legendary', { body: { color: 0xffcf5a, metal: 1, rough: 0.16 }, accent: { color: 0x1b1408, metal: 0.9, rough: 0.3 }, glow: { color: 0xffe08a } }, 'pulse'),

  // ---------- SMG ----------
  S('smg-urban', 'Stadtgrau', 'smg', 'common', { body: { color: 0x7a7f88, color2: 0x4a4e55, pattern: 'digital', metal: 0.1, rough: 0.7 } }),
  S('smg-mint', 'Minze', 'smg', 'common', { body: { color: 0x8fdcc0, metal: 0.2, rough: 0.5 }, accent: { color: 0x2b3a35, metal: 0.1, rough: 0.7 } }),
  S('smg-tiger', 'Tiger', 'smg', 'uncommon', { body: { color: 0xf08a24, color2: 0x15110c, pattern: 'stripes', metal: 0.1, rough: 0.55 } }),
  S('smg-hexcore', 'Hexcore', 'smg', 'rare', { body: { color: 0x3b2266, color2: 0x8f5cff, pattern: 'hex', metal: 0.7, rough: 0.3 }, accent: { color: 0x17102a, metal: 0.6, rough: 0.4 }, glow: { color: 0xb388ff } }),
  S('smg-neon', 'Neon Rush', 'smg', 'epic', { body: { color: 0xff3dd8, color2: 0x2ee6ff, pattern: 'gradient', metal: 0.3, rough: 0.25, emissive: 0x6a1a5a }, accent: { color: 0x15101e, metal: 0.4, rough: 0.4 }, glow: { color: 0xff7ae6 } }),
  S('smg-nebula', 'Nebula', 'smg', 'legendary', { body: { color: 0x2a1452, color2: 0x58c7ff, pattern: 'marble', metal: 0.5, rough: 0.2, emissive: 0x3a2a8a }, accent: { color: 0x0d0a1a, metal: 0.9, rough: 0.2 }, glow: { color: 0x9fd8ff } }, 'sparkle'),

  // ---------- Sniper ----------
  S('sniper-olive', 'Oliv', 'sniper', 'common', { body: { color: 0x5d6339, metal: 0.1, rough: 0.75 }, accent: { color: 0x3a2b1e, metal: 0, rough: 0.8 } }),
  S('sniper-ash', 'Asche', 'sniper', 'common', { body: { color: 0x3d3d40, color2: 0x58585c, pattern: 'checker', metal: 0.2, rough: 0.8 } }),
  S('sniper-ghost', 'Geist', 'sniper', 'uncommon', { body: { color: 0xf1f1ee, metal: 0, rough: 0.95 }, accent: { color: 0xbfc2c6, metal: 0.1, rough: 0.9 } }),
  S('sniper-cobalt', 'Kobalt', 'sniper', 'rare', { body: { color: 0x1d4fd8, metal: 0.95, rough: 0.22 }, accent: { color: 0x0b1530, metal: 0.6, rough: 0.4 }, glow: { color: 0x7fb0ff } }),
  S('sniper-damascus', 'Damaszener', 'sniper', 'epic', { body: { color: 0x9aa2ad, color2: 0x3c424c, pattern: 'damascus', metal: 1, rough: 0.28 }, accent: { color: 0x2a1b12, pattern: 'wood', color2: 0x160e09, metal: 0, rough: 0.55 } }),
  S('sniper-dragon', 'Drachenatem', 'sniper', 'legendary', { body: { color: 0x8c0f16, color2: 0xffb02e, pattern: 'marble', metal: 0.6, rough: 0.25, emissive: 0x5a1205 }, accent: { color: 0x1a0705, metal: 0.9, rough: 0.25 }, glow: { color: 0xff8a2e } }, 'flow'),

  // ---------- Shotgun ----------
  S('shotgun-steel', 'Stahl', 'shotgun', 'common', { body: { color: 0x8a9099, metal: 0.85, rough: 0.4 } }),
  S('shotgun-rust', 'Rost', 'shotgun', 'common', { body: { color: 0x8a4a2a, color2: 0x4a2a1a, pattern: 'camo', metal: 0.4, rough: 0.85 } }),
  S('shotgun-redwood', 'Rotholz', 'shotgun', 'uncommon', { body: { color: 0x3a3d44, metal: 0.8, rough: 0.35 }, accent: { color: 0x8a3b1e, color2: 0x4e1f0e, pattern: 'wood', metal: 0, rough: 0.55 } }),
  S('shotgun-hazard', 'Gefahrgut', 'shotgun', 'rare', { body: { color: 0xffc547, color2: 0x111111, pattern: 'stripes', metal: 0.2, rough: 0.5 }, accent: { color: 0x111111, metal: 0.3, rough: 0.6 }, glow: { color: 0xffc547 } }),
  S('shotgun-toxic', 'Toxisch', 'shotgun', 'epic', { body: { color: 0x2a3b12, color2: 0x9dff2e, pattern: 'hex', metal: 0.5, rough: 0.35, emissive: 0x2f6a05 }, accent: { color: 0x101a06, metal: 0.4, rough: 0.5 }, glow: { color: 0xb6ff3a } }),
  S('shotgun-inferno', 'Inferno', 'shotgun', 'legendary', { body: { color: 0x1a0a05, color2: 0xff5a1f, pattern: 'circuit', metal: 0.7, rough: 0.3, emissive: 0xff5a1f }, accent: { color: 0x2a0d05, metal: 0.8, rough: 0.3 }, glow: { color: 0xff7a2e } }, 'flow'),

  // ---------- Pistol ----------
  S('pistol-graphite', 'Graphit', 'pistol', 'common', { body: { color: 0x34363b, metal: 0.4, rough: 0.55 } }),
  S('pistol-desert', 'Wüste', 'pistol', 'common', { body: { color: 0xb59a6a, metal: 0.1, rough: 0.7 }, accent: { color: 0x4a3a28, metal: 0, rough: 0.8 } }),
  S('pistol-coral', 'Koralle', 'pistol', 'uncommon', { body: { color: 0xff6f61, metal: 0.2, rough: 0.45 }, accent: { color: 0xf3ead8, metal: 0, rough: 0.6 } }),
  S('pistol-chrome', 'Chrom', 'pistol', 'rare', { body: { color: 0xe6e9ee, metal: 1, rough: 0.06 }, accent: { color: 0x15171c, metal: 0.3, rough: 0.5 } }),
  S('pistol-royal', 'Royal', 'pistol', 'epic', { body: { color: 0x3a1466, metal: 0.6, rough: 0.3 }, accent: { color: 0xe0b04a, metal: 1, rough: 0.2 }, glow: { color: 0xffd36b } }),
  S('pistol-prism', 'Prisma', 'pistol', 'legendary', { body: { color: 0xffffff, metal: 0.9, rough: 0.12 }, accent: { color: 0x101014, metal: 0.8, rough: 0.2 }, glow: { color: 0xffffff } }, 'rainbow'),
]

export const SKIN_BY_ID = Object.fromEntries(SKINS.map((s) => [s.id, s]))

export function getSkin(id, weapon) {
  const s = SKIN_BY_ID[id]
  return s && (!weapon || s.weapon === weapon) ? s : { ...DEFAULT_SKIN, weapon }
}

/**
 * Cases. odds = Wahrscheinlichkeit je Seltenheit aus der zentralen DROP_TABLES. Innerhalb einer Seltenheit
 * ist jeder Skin der Case gleich wahrscheinlich. Duplikate vergütet der ArcadeStore (DUPLICATE_REFUND × Preis).
 */
const ids = (rarities, filter = () => true) => SKINS.filter((s) => rarities.includes(s.rarity) && filter(s)).map((s) => s.id)

export const CASES = [
  {
    id: 'standard',
    name: 'Standard Case',
    description: 'Solide Lackierungen für jede Waffe.',
    price: 250,
    colors: ['#3a4a66', '#8aa0c8'],
    odds: DROP_TABLES.standard,
    items: [
      ...ids(['common', 'uncommon', 'rare']),
      'ar-voltage', 'sniper-damascus', 'pistol-royal',
      'ar-midas', 'pistol-prism',
    ],
  },
  {
    id: 'neon',
    name: 'Neon Case',
    description: 'Leuchtende Skins mit Emissive-Elementen.',
    price: 600,
    colors: ['#3b0f5c', '#ff3dd8'],
    odds: DROP_TABLES.premium,
    items: [
      'smg-mint', 'pistol-graphite', 'shotgun-steel',
      'smg-tiger', 'pistol-coral', 'ar-arctic',
      'smg-hexcore', 'shotgun-hazard', 'ar-carbon', 'sniper-cobalt',
      'ar-voltage', 'smg-neon', 'shotgun-toxic',
      'smg-nebula', 'shotgun-inferno',
    ],
  },
  {
    id: 'prestige',
    name: 'Prestige Case',
    description: 'Nur Rare und besser – mit der besten Legendary-Chance.',
    price: 1500,
    colors: ['#4a3208', '#ffc547'],
    odds: DROP_TABLES.prestige,
    items: ids(['rare', 'epic', 'legendary']),
  },
]

export const CASE_BY_ID = Object.fromEntries(CASES.map((c) => [c.id, c]))

/** Skins einer Case, gruppiert nach Seltenheit. */
export const caseContents = (c) => lootContents(c, SKIN_BY_ID)

/** Wahrscheinlichkeit für einen bestimmten Skin aus einer Case. */
export const skinChance = (c, skinId) => lootChance(c, skinId, SKIN_BY_ID)


/** Zufällige gewöhnliche Skins für Bots (nur Optik). */
export function randomBotSkins(random) {
  const out = {}
  for (const w of ['ar', 'smg', 'sniper', 'shotgun', 'pistol']) {
    const pool = SKINS.filter((s) => s.weapon === w && (s.rarity === 'common' || s.rarity === 'uncommon'))
    if (random() < 0.6) out[w] = pool[Math.floor(random() * pool.length)].id
  }
  return out
}
