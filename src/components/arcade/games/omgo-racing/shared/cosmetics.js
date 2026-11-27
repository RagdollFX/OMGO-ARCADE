// Cosmetics und Cases von OMGO RACING – reine Daten (Browser, Server, Tests).
//
// Registriert werden sie beim gemeinsamen ArcadeStore (meta/profile.js). Seltenheiten und Drop-Tabellen
// kommen aus der zentralen Konfiguration (components/arcade/core/rarities.js). Alle Cosmetics sind rein
// optisch: Die Physik liest keinen einzigen dieser Werte.
//
// Jeder Gegenstand: { id, name, slot, rarity, look }. look überschreibt die Standardwerte des Slots
// (DEFAULT_LOOK) und wird vom Kart-Modell (client/kartModel.js) bzw. den Effekten ausgewertet.
// In jedem Slot ist 'default' (Werksausstattung) immer verfügbar.
import { DROP_TABLES } from '../../../core/rarities.js'

export const SLOT_GROUPS = [
  { id: 'kart', name: 'Kart', icon: 'mdi-go-kart', slots: ['body', 'decal', 'tires', 'rims', 'spoiler', 'exhaust'] },
  { id: 'driver', name: 'Fahrer', icon: 'mdi-account-hard-hat', slots: ['outfit', 'helmet', 'mask', 'gloves', 'accessory'] },
  { id: 'fx', name: 'Effekte', icon: 'mdi-shimmer', slots: ['boost', 'drift', 'smoke', 'exhaustFx', 'victory', 'finish'] },
]
export const SLOTS = SLOT_GROUPS.flatMap((g) => g.slots)
export const SLOT_NAMES = {
  body: 'Lackierung', decal: 'Dekoration', tires: 'Reifen', rims: 'Felgen', spoiler: 'Spoiler', exhaust: 'Auspuff',
  outfit: 'Outfit', helmet: 'Helm', mask: 'Maske', gloves: 'Handschuhe', accessory: 'Accessoire',
  boost: 'Boost-Trail', drift: 'Drift-Funken', smoke: 'Reifenrauch', exhaustFx: 'Auspuffeffekt', victory: 'Siegerpose', finish: 'Zieleffekt',
}
export const SLOT_ICONS = {
  body: 'mdi-spray', decal: 'mdi-sticker-emoji', tires: 'mdi-tire', rims: 'mdi-circle-slice-8', spoiler: 'mdi-car-sports',
  exhaust: 'mdi-pipe', outfit: 'mdi-tshirt-crew', helmet: 'mdi-racing-helmet', mask: 'mdi-domino-mask', gloves: 'mdi-hand-back-right',
  accessory: 'mdi-crown', boost: 'mdi-fire', drift: 'mdi-flash', smoke: 'mdi-weather-fog', exhaustFx: 'mdi-smoke',
  victory: 'mdi-trophy', finish: 'mdi-flag-checkered',
}

/** Werksausstattung je Slot. */
export const DEFAULT_LOOK = {
  body: { name: 'Werkslack', paint: '#e8402f', paint2: '#f4f1e8', pattern: 'stripe', metal: 0.25, rough: 0.38, clear: 0.6, emissive: null, iridescence: 0 },
  decal: { name: 'Startnummer', style: 'number', color: '#ffffff', color2: '#19242c' },
  tires: { name: 'Standardreifen', color: '#1d1f24', tread: 'block', stripe: null, glow: null },
  rims: { name: 'Stahlfelgen', color: '#c9ced6', metal: 0.9, rough: 0.28, style: 'spoke', emissive: null },
  spoiler: { name: 'Standardflügel', style: 'wing', color: null, emissive: null },
  exhaust: { name: 'Doppelrohr', style: 'twin', color: '#b8bec8', emissive: null },
  outfit: { name: 'Rennanzug', suit: '#2f6bff', suit2: '#f4f1e8', skin: '#ffcf3a', emissive: null, legendary: null },
  helmet: { name: 'Klassikhelm', style: 'classic', color: '#f4f1e8', color2: '#e8402f', visor: '#1e2a38', emissive: null },
  mask: { name: 'Keine', style: 'none', color: '#222' },
  gloves: { name: 'Lederhandschuhe', color: '#2b2d33', emissive: null },
  accessory: { name: 'Kein Accessoire', style: 'none', color: '#fff' },
  boost: { name: 'Blaue Flamme', colors: ['#3ef0ff', '#2f6bff'], style: 'flame' },
  drift: { name: 'Klassisch', tiers: ['#3ec7ff', '#ff9a1e', '#c05cff'] },
  smoke: { name: 'Weißer Rauch', color: '#e9ecef', style: 'puff' },
  exhaustFx: { name: 'Rauchwölkchen', color: '#9aa3ad', style: 'puff' },
  victory: { name: 'Winken', anim: 'wave' },
  finish: { name: 'Konfetti', style: 'confetti', colors: ['#ffcf3a', '#3ef0ff', '#ff4fd8', '#7dff5a'] },
}

const I = (slot, id, name, rarity, look) => ({ id, name, slot, rarity, look: { ...look, name } })

export const COSMETICS = [
  // ---------- Lackierungen (Farbvarianten, Materialien, Muster) ----------
  I('body', 'body-cherry', 'Cherry Red', 'common', { paint: '#d81e3b', paint2: '#1d1f24', pattern: 'solid', metal: 0.2, rough: 0.4 }),
  I('body', 'body-ocean', 'Ocean Blue', 'common', { shell: 'prototype', paint: '#1f6fe0', paint2: '#f4f1e8', pattern: 'stripe', metal: 0.2, rough: 0.4 }),
  I('body', 'body-lime', 'Lime Rush', 'common', { shell: 'rally', paint: '#7ed321', paint2: '#1d1f24', pattern: 'stripe', metal: 0.15, rough: 0.45 }),
  I('body', 'body-sunset', 'Sunset Split', 'uncommon', { paint: '#ff7a3a', paint2: '#a62bff', pattern: 'split', metal: 0.3, rough: 0.35 }),
  I('body', 'body-racing', 'Le Voxel Stripes', 'uncommon', { paint: '#f4f1e8', paint2: '#1f6fe0', pattern: 'twin', metal: 0.2, rough: 0.3 }),
  I('body', 'body-camo', 'Wüstentarn', 'uncommon', { shell: 'rally', paint: '#b9a173', paint2: '#6c5a3a', pattern: 'camo', metal: 0.05, rough: 0.8, clear: 0 }),
  I('body', 'body-carbon', 'Carbon Black', 'rare', { shell: 'prototype', paint: '#1b1d22', paint2: '#2e323a', pattern: 'carbon', metal: 0.5, rough: 0.22, clear: 1 }),
  I('body', 'body-chrome', 'Spiegelchrom', 'rare', { paint: '#d7dde5', paint2: '#9aa3ad', pattern: 'solid', metal: 1, rough: 0.08, clear: 0.2 }),
  I('body', 'body-neon-grid', 'Neon Grid', 'epic', { shell: 'prototype', paint: '#14102a', paint2: '#3ef0ff', pattern: 'grid', metal: 0.4, rough: 0.25, emissive: '#3ef0ff' }),
  I('body', 'body-pearl', 'Perlmutt', 'epic', { paint: '#f1ecff', paint2: '#c8b6ff', pattern: 'solid', metal: 0.3, rough: 0.12, clear: 1, iridescence: 1 }),
  I('body', 'body-gold', 'Goldrausch', 'legendary', { shell: 'rally', paint: '#ffcf3a', paint2: '#b8860b', pattern: 'solid', metal: 1, rough: 0.16, clear: 0.5 }),
  I('body', 'body-galaxy', 'Galaxy Drive', 'legendary', { shell: 'prototype', paint: '#120a2e', paint2: '#ff4fd8', pattern: 'stars', metal: 0.5, rough: 0.2, clear: 1, emissive: '#b65cff' }),

  // ---------- Dekorationen ----------
  I('decal', 'decal-checker', 'Zielflagge', 'common', { style: 'checker', color: '#ffffff', color2: '#111111' }),
  I('decal', 'decal-dots', 'Pixelpunkte', 'common', { style: 'dots', color: '#ffcf3a', color2: '#ffffff' }),
  I('decal', 'decal-flames', 'Flammen', 'uncommon', { style: 'flames', color: '#ff9a1e', color2: '#ffe14d' }),
  I('decal', 'decal-bolt', 'Blitz', 'rare', { style: 'bolt', color: '#ffe14d', color2: '#ffffff' }),
  I('decal', 'decal-tribal', 'Tribal', 'epic', { style: 'tribal', color: '#111111', color2: '#3ef0ff' }),
  I('decal', 'decal-crown', 'Krone', 'legendary', { style: 'crown', color: '#ffcf3a', color2: '#ff4fd8' }),

  // ---------- Reifen ----------
  I('tires', 'tires-slick', 'Slicks', 'common', { color: '#16171b', tread: 'slick' }),
  I('tires', 'tires-whitewall', 'Weißwand', 'uncommon', { color: '#1a1b20', tread: 'slick', stripe: '#f4f1e8' }),
  I('tires', 'tires-offroad', 'Geländeprofil', 'uncommon', { color: '#24221f', tread: 'chunky' }),
  I('tires', 'tires-redline', 'Redline', 'rare', { color: '#16171b', tread: 'block', stripe: '#ff3b3b' }),
  I('tires', 'tires-neon', 'Neonring', 'epic', { color: '#121218', tread: 'slick', stripe: '#3ef0ff', glow: '#3ef0ff' }),
  I('tires', 'tires-plasma', 'Plasmareifen', 'legendary', { color: '#0e0a1a', tread: 'chunky', stripe: '#ff4fd8', glow: '#ff4fd8' }),

  // ---------- Felgen ----------
  I('rims', 'rims-black', 'Mattschwarz', 'common', { color: '#2a2c31', metal: 0.4, rough: 0.6, style: 'spoke' }),
  I('rims', 'rims-red', 'Rennrot', 'common', { color: '#e8402f', metal: 0.6, rough: 0.3, style: 'disc' }),
  I('rims', 'rims-star', 'Sternspeiche', 'uncommon', { color: '#d7dde5', metal: 1, rough: 0.12, style: 'star' }),
  I('rims', 'rims-turbine', 'Turbine', 'rare', { color: '#8aa0c8', metal: 1, rough: 0.2, style: 'turbine' }),
  I('rims', 'rims-neon', 'Neonfelge', 'epic', { color: '#1b1d22', metal: 0.6, rough: 0.3, style: 'disc', emissive: '#7dff5a' }),
  I('rims', 'rims-gold', 'Goldfelge', 'legendary', { color: '#ffcf3a', metal: 1, rough: 0.1, style: 'star', emissive: null }),

  // ---------- Spoiler ----------
  I('spoiler', 'spoiler-none', 'Kein Spoiler', 'common', { style: 'none' }),
  I('spoiler', 'spoiler-duck', 'Entenbürzel', 'common', { style: 'duck' }),
  I('spoiler', 'spoiler-gt', 'GT-Flügel', 'uncommon', { style: 'gt', color: '#1b1d22' }),
  I('spoiler', 'spoiler-twin', 'Doppeldecker', 'rare', { style: 'twin' }),
  I('spoiler', 'spoiler-shark', 'Haifischflosse', 'epic', { style: 'shark' }),
  I('spoiler', 'spoiler-jet', 'Jet-Flügel', 'legendary', { style: 'jet', color: '#d7dde5', emissive: '#3ef0ff' }),

  // ---------- Auspuff ----------
  I('exhaust', 'exhaust-quad', 'Vierrohr', 'common', { style: 'quad', color: '#b8bec8' }),
  I('exhaust', 'exhaust-black', 'Schwarzchrom', 'common', { style: 'twin', color: '#2a2c31' }),
  I('exhaust', 'exhaust-stacks', 'Hochrohre', 'uncommon', { style: 'stacks', color: '#d7dde5' }),
  I('exhaust', 'exhaust-side', 'Sidepipes', 'rare', { style: 'side', color: '#ffb21e' }),
  I('exhaust', 'exhaust-rocket', 'Raketendüse', 'epic', { style: 'rocket', color: '#8aa0c8', emissive: '#ff7a3a' }),
  I('exhaust', 'exhaust-dragon', 'Drachenmaul', 'legendary', { style: 'dragon', color: '#ffcf3a', emissive: '#ff3b3b' }),

  // ---------- Outfits (inkl. Legendary-Skins) ----------
  I('outfit', 'outfit-red', 'Rennanzug Rot', 'common', { suit: '#d81e3b', suit2: '#f4f1e8' }),
  I('outfit', 'outfit-green', 'Rennanzug Grün', 'common', { suit: '#2f9e44', suit2: '#ffe14d' }),
  I('outfit', 'outfit-mechanic', 'Mechaniker', 'uncommon', { suit: '#3a5a8c', suit2: '#ffb21e' }),
  I('outfit', 'outfit-tux', 'Smoking', 'rare', { suit: '#16171b', suit2: '#f4f1e8' }),
  I('outfit', 'outfit-ninja', 'Schattenläufer', 'epic', { suit: '#1b1d22', suit2: '#ff3b3b', skin: '#e8c39e' }),
  I('outfit', 'outfit-astro', 'Astronaut', 'epic', { suit: '#f4f1e8', suit2: '#ff7a3a', skin: '#ffcf3a' }),
  I('outfit', 'outfit-emperor', 'Goldener Imperator', 'legendary', { suit: '#ffcf3a', suit2: '#7a1fa2', skin: '#ffe9a8', legendary: 'emperor' }),
  I('outfit', 'outfit-phantom', 'Neon-Phantom', 'legendary', { suit: '#0d0b1a', suit2: '#3ef0ff', skin: '#2a2440', emissive: '#3ef0ff', legendary: 'phantom' }),

  // ---------- Helme ----------
  I('helmet', 'helmet-blue', 'Blauer Helm', 'common', { style: 'classic', color: '#1f6fe0', color2: '#f4f1e8' }),
  I('helmet', 'helmet-retro', 'Retro-Helm', 'common', { style: 'open', color: '#f4f1e8', color2: '#d81e3b' }),
  I('helmet', 'helmet-mirror', 'Spiegelvisier', 'uncommon', { style: 'classic', color: '#1b1d22', color2: '#ffb21e', visor: '#c8d6ff' }),
  I('helmet', 'helmet-cat', 'Katzenohren', 'rare', { style: 'cat', color: '#ff9ad5', color2: '#ffffff' }),
  I('helmet', 'helmet-horns', 'Wikingerhörner', 'epic', { style: 'horns', color: '#8a8f99', color2: '#f4f1e8' }),
  I('helmet', 'helmet-crown', 'Kronenhelm', 'legendary', { style: 'crown', color: '#ffcf3a', color2: '#ff4fd8', emissive: '#ffcf3a' }),

  // ---------- Masken ----------
  I('mask', 'mask-bandana', 'Bandana', 'common', { style: 'bandana', color: '#d81e3b' }),
  I('mask', 'mask-goggles', 'Fliegerbrille', 'common', { style: 'goggles', color: '#8a5a2b' }),
  I('mask', 'mask-ninja', 'Ninja-Tuch', 'uncommon', { style: 'ninja', color: '#1b1d22' }),
  I('mask', 'mask-robot', 'Robo-Visor', 'rare', { style: 'robot', color: '#8aa0c8' }),
  I('mask', 'mask-led', 'LED-Grinsen', 'epic', { style: 'led', color: '#7dff5a' }),

  // ---------- Handschuhe ----------
  I('gloves', 'gloves-red', 'Rote Handschuhe', 'common', { color: '#d81e3b' }),
  I('gloves', 'gloves-white', 'Weiße Handschuhe', 'common', { color: '#f4f1e8' }),
  I('gloves', 'gloves-gold', 'Goldhandschuhe', 'rare', { color: '#ffcf3a' }),
  I('gloves', 'gloves-neon', 'Neonhandschuhe', 'epic', { color: '#1b1d22', emissive: '#ff4fd8' }),

  // ---------- Accessoires ----------
  I('accessory', 'acc-scarf', 'Schal', 'common', { style: 'scarf', color: '#d81e3b' }),
  I('accessory', 'acc-antenna', 'Antenne', 'common', { style: 'antenna', color: '#ffcf3a' }),
  I('accessory', 'acc-cape', 'Heldenumhang', 'rare', { style: 'cape', color: '#d81e3b' }),
  I('accessory', 'acc-jetpack', 'Jetpack', 'epic', { style: 'jetpack', color: '#8aa0c8' }),
  I('accessory', 'acc-halo', 'Heiligenschein', 'legendary', { style: 'halo', color: '#ffe14d' }),
  I('accessory', 'acc-wings', 'Engelsflügel', 'legendary', { style: 'wings', color: '#f4f1e8' }),

  // ---------- Boost-Trails ----------
  I('boost', 'boost-orange', 'Orange Flamme', 'common', { colors: ['#ffb21e', '#ff3b1e'], style: 'flame' }),
  I('boost', 'boost-green', 'Toxic', 'uncommon', { colors: ['#7dff5a', '#1f9e44'], style: 'flame' }),
  I('boost', 'boost-pixel', 'Pixelspur', 'rare', { colors: ['#ff4fd8', '#3ef0ff'], style: 'pixel' }),
  I('boost', 'boost-plasma', 'Plasma', 'epic', { colors: ['#c05cff', '#3ef0ff'], style: 'plasma' }),
  I('boost', 'boost-rainbow', 'Regenbogen', 'legendary', { colors: ['#ff3b3b', '#ffcf3a', '#7dff5a', '#3ef0ff', '#c05cff'], style: 'rainbow' }),

  // ---------- Drift-Funken ----------
  I('drift', 'drift-ice', 'Eisfunken', 'common', { tiers: ['#bfefff', '#5ec8ff', '#2f6bff'] }),
  I('drift', 'drift-toxic', 'Giftfunken', 'uncommon', { tiers: ['#c6ff3a', '#7dff5a', '#1fe08a'] }),
  I('drift', 'drift-gold', 'Goldfunken', 'rare', { tiers: ['#fff2b0', '#ffcf3a', '#ff9a1e'] }),
  I('drift', 'drift-void', 'Leere', 'epic', { tiers: ['#a07bff', '#7a1fa2', '#ff4fd8'] }),
  I('drift', 'drift-rainbow', 'Prisma', 'legendary', { tiers: ['#ff3b3b', '#7dff5a', '#3ef0ff'], rainbow: true }),

  // ---------- Reifenrauch ----------
  I('smoke', 'smoke-black', 'Schwarzer Rauch', 'common', { color: '#3a3d44' }),
  I('smoke', 'smoke-pink', 'Bubblegum', 'uncommon', { color: '#ff9ad5' }),
  I('smoke', 'smoke-cyan', 'Cyan', 'rare', { color: '#7cf3ff' }),
  I('smoke', 'smoke-hearts', 'Herzchen', 'epic', { color: '#ff4f7a', style: 'hearts' }),
  I('smoke', 'smoke-rainbow', 'Regenbogenrauch', 'legendary', { color: '#ffffff', style: 'rainbow' }),

  // ---------- Auspuffeffekte ----------
  I('exhaustFx', 'exfx-blue', 'Blaue Flämmchen', 'common', { color: '#3ec7ff', style: 'flame' }),
  I('exhaustFx', 'exfx-bubbles', 'Seifenblasen', 'uncommon', { color: '#bff4ff', style: 'bubbles' }),
  I('exhaustFx', 'exfx-sparks', 'Funkenregen', 'rare', { color: '#ffb21e', style: 'sparks' }),
  I('exhaustFx', 'exfx-neon', 'Neonringe', 'epic', { color: '#ff4fd8', style: 'rings' }),

  // ---------- Siegerposen ----------
  I('victory', 'victory-jump', 'Freudensprung', 'common', { anim: 'jump' }),
  I('victory', 'victory-spin', 'Pirouette', 'uncommon', { anim: 'spin' }),
  I('victory', 'victory-flex', 'Muskelprotz', 'rare', { anim: 'flex' }),
  I('victory', 'victory-backflip', 'Kart-Backflip', 'epic', { anim: 'backflip' }),
  I('victory', 'victory-fireworks', 'Feuerwerkskönig', 'legendary', { anim: 'fireworks' }),

  // ---------- Zieleinlauf-Effekte ----------
  I('finish', 'finish-stars', 'Sternenregen', 'common', { style: 'stars', colors: ['#ffe14d', '#ffffff'] }),
  I('finish', 'finish-pixels', 'Pixelexplosion', 'uncommon', { style: 'pixels', colors: ['#ff4fd8', '#3ef0ff', '#7dff5a'] }),
  I('finish', 'finish-fireworks', 'Feuerwerk', 'rare', { style: 'fireworks', colors: ['#ff3b3b', '#ffcf3a', '#3ef0ff'] }),
  I('finish', 'finish-lightning', 'Blitzeinschlag', 'epic', { style: 'lightning', colors: ['#bfefff', '#a07bff'] }),
  I('finish', 'finish-supernova', 'Supernova', 'legendary', { style: 'supernova', colors: ['#ffffff', '#ffcf3a', '#ff4fd8'] }),
]

export const COSMETIC_BY_ID = Object.fromEntries(COSMETICS.map((c) => [c.id, c]))

const bySlots = (slots) => COSMETICS.filter((c) => slots.includes(c.slot)).map((c) => c.id)

export const CASES = [
  {
    id: 'kart',
    name: 'Kart Case',
    description: 'Lackierungen, Reifen, Felgen, Spoiler, Auspuffe und Dekorationen.',
    price: 300,
    icon: 'mdi-go-kart',
    colors: ['#3a1f66', '#ff4fd8'],
    dropTable: 'standard',
    items: bySlots(SLOT_GROUPS[0].slots),
  },
  {
    id: 'driver',
    name: 'Driver Case',
    description: 'Outfits, Helme, Masken, Handschuhe und Accessoires für deinen Fahrer.',
    price: 300,
    icon: 'mdi-account-hard-hat',
    colors: ['#123a5c', '#3ef0ff'],
    dropTable: 'standard',
    items: bySlots(SLOT_GROUPS[1].slots),
  },
  {
    id: 'effects',
    name: 'Effects Case',
    description: 'Boost-Trails, Drift-Funken, Rauch, Auspuffeffekte, Siegerposen und Zieleffekte.',
    price: 450,
    icon: 'mdi-shimmer',
    colors: ['#5c2a12', '#ffb21e'],
    dropTable: 'premium',
    items: bySlots(SLOT_GROUPS[2].slots),
  },
  {
    id: 'legendary',
    name: 'Legendary Case',
    description: 'Nur Rare und besser – deutlich höhere Chance auf Epic und Legendary.',
    price: 1400,
    icon: 'mdi-crown',
    colors: ['#5c4a12', '#ffcf3a'],
    dropTable: 'prestige',
    items: COSMETICS.filter((c) => ['rare', 'epic', 'legendary'].includes(c.rarity)).map((c) => c.id),
  },
]

for (const c of CASES) if (!DROP_TABLES[c.dropTable]) throw new Error(`Case ${c.id}: unbekannte Drop-Tabelle`)

/** Vollständiger Look aus ausgerüsteten Gegenständen ({ slot: itemId }). Unbekanntes → Werksausstattung. */
export function resolveLook(equipped = {}) {
  const look = {}
  for (const slot of SLOTS) {
    const item = COSMETIC_BY_ID[equipped[slot]]
    look[slot] = item && item.slot === slot ? { ...DEFAULT_LOOK[slot], ...item.look } : { ...DEFAULT_LOOK[slot] }
  }
  return look
}

/** Gültige Ausrüstung aus Fremddaten (Server, Netzwerk). */
export function cleanCosmetics(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const slot of SLOTS) {
    const id = raw[slot]
    if (typeof id === 'string' && COSMETIC_BY_ID[id]?.slot === slot) out[slot] = id
  }
  return out
}

/** Zufällige Ausstattung für Bots (nur Common/Uncommon, damit Spielerbesitz etwas Besonderes bleibt). */
export function randomBotCosmetics(random) {
  const out = {}
  for (const slot of ['body', 'tires', 'rims', 'spoiler', 'outfit', 'helmet', 'gloves', 'boost']) {
    const pool = COSMETICS.filter((c) => c.slot === slot && (c.rarity === 'common' || c.rarity === 'uncommon'))
    if (pool.length && random() < 0.85) out[slot] = pool[Math.floor(random() * pool.length)].id
  }
  if (random() < 0.3) {
    const masks = COSMETICS.filter((c) => c.slot === 'mask' && c.rarity === 'common')
    out.mask = masks[Math.floor(random() * masks.length)].id
  }
  return out
}
