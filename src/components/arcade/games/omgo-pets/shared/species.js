// Zentrale Definition aller Tierarten von OMGO PETS (reine Daten ohne Vue/three.js – auch für Tests).
//
// Eine neue Tierart braucht hier einen Eintrag und ein 3D-Modell:
//   model       'axolotl' (eigenes, detailliertes Modell) oder 'critter' (parametrisches Voxel-Tier, siehe
//               render/models/critter.js – Ohren, Schwanz, Schnauze, Muster, Panzer, Flügel …)
//   palette     natürliche Farben (Rollen: body, belly, accent, accent2, detail); Skins überschreiben sie
//   speed       Laufgeschwindigkeit in Körperlängen pro Sekunde
//   size        Größe relativ zum Axolotl
//   personality 0…1 je Eigenschaft – steuert die gewichteten Entscheidungen der Verhaltenslogik (behavior/brain.js)
//   sound       Tonhöhe/Klang der kleinen Laute (client-seitig synthetisiert, siehe client/audio.js)
//   rarity      Seltenheit in der Pet Case (Starter-Tiere sind nicht in Cases)
//   available   false = vorgemerkte Tierart ohne Modell (taucht nirgends auf, bis sie fertig ist)

export const SPECIES = {
  axolotl: {
    id: 'axolotl',
    name: 'Axolotl',
    description: 'Neugierig, verspielt und tiefenentspannt. Liebt Streicheleinheiten und kleine Nickerchen.',
    model: 'axolotl',
    rarity: 'common',
    starter: true,
    speed: 0.32,
    size: 1,
    personality: { curiosity: 0.9, playfulness: 0.75, laziness: 0.65, sleepiness: 0.6, affection: 0.85 },
    sound: { pitch: 1.25, voice: 'squeak' },
    palette: { body: '#f4859f', belly: '#ffc4d2', accent: '#d8285f', accent2: '#ff6f98', detail: '#5a2a3f' },
  },
  cat: {
    id: 'cat',
    name: 'Katze',
    description: 'Elegant, etwas eigensinnig und eine Meisterin im Mauszeiger-Fangen.',
    model: 'critter',
    rarity: 'common',
    speed: 0.42,
    size: 1,
    personality: { curiosity: 0.8, playfulness: 0.95, laziness: 0.7, sleepiness: 0.75, affection: 0.55 },
    sound: { pitch: 1.1, voice: 'mew' },
    palette: { body: '#f2a35c', belly: '#fff1dc', accent: '#c46a2b', accent2: '#ffb3c4', detail: '#3b2a22' },
    critter: { ears: 'pointy', tail: 'long', snout: 1, pattern: 'stripes', whiskers: true, legLen: 4, bodyLen: 9 },
  },
  bunny: {
    id: 'bunny',
    name: 'Hase',
    description: 'Hüpft gern herum, knabbert ständig und schläft am liebsten eingekuschelt.',
    model: 'critter',
    rarity: 'common',
    speed: 0.38,
    size: 0.95,
    hop: true,
    personality: { curiosity: 0.7, playfulness: 0.7, laziness: 0.5, sleepiness: 0.6, affection: 0.8 },
    sound: { pitch: 1.45, voice: 'squeak' },
    palette: { body: '#e9e2da', belly: '#ffffff', accent: '#cbbfb3', accent2: '#ffb3c4', detail: '#3d3332' },
    critter: { ears: 'long', tail: 'puff', snout: 1, pattern: 'none', legLen: 3, bodyLen: 8 },
  },
  capybara: {
    id: 'capybara',
    name: 'Capybara',
    description: 'Die Ruhe selbst. Nichts bringt ein Capybara aus der Fassung – außer Snacks.',
    model: 'critter',
    rarity: 'uncommon',
    speed: 0.24,
    size: 1.15,
    personality: { curiosity: 0.45, playfulness: 0.35, laziness: 0.95, sleepiness: 0.8, affection: 0.75 },
    sound: { pitch: 0.8, voice: 'chirp' },
    palette: { body: '#a87a52', belly: '#c49a72', accent: '#7d5638', accent2: '#5b3d27', detail: '#2a1d14' },
    critter: { ears: 'round', tail: 'none', snout: 3, pattern: 'none', legLen: 3, bodyLen: 11, boxy: true },
  },
  fox: {
    id: 'fox',
    name: 'Fuchs',
    description: 'Schlau, flink und immer auf der Suche nach dem nächsten Abenteuer.',
    model: 'critter',
    rarity: 'rare',
    speed: 0.46,
    size: 1,
    personality: { curiosity: 0.95, playfulness: 0.85, laziness: 0.45, sleepiness: 0.55, affection: 0.65 },
    sound: { pitch: 1.0, voice: 'yip' },
    palette: { body: '#f07a2e', belly: '#fff4e6', accent: '#3a2a26', accent2: '#ffffff', detail: '#2a1d1a' },
    critter: { ears: 'pointy', tail: 'fluffy', snout: 2, pattern: 'mask', legLen: 4, bodyLen: 9, socks: true },
  },
  turtle: {
    id: 'turtle',
    name: 'Schildkröte',
    description: 'Langsam, aber unglaublich treu. Zieht sich bei Müdigkeit gemütlich in den Panzer zurück.',
    model: 'critter',
    rarity: 'epic',
    speed: 0.16,
    size: 0.95,
    personality: { curiosity: 0.6, playfulness: 0.4, laziness: 0.85, sleepiness: 0.85, affection: 0.9 },
    sound: { pitch: 0.9, voice: 'chirp' },
    palette: { body: '#8fcf72', belly: '#f2e2a6', accent: '#5a8f3e', accent2: '#c99a52', detail: '#26331c' },
    critter: { ears: 'none', tail: 'stub', snout: 0, pattern: 'none', legLen: 2, bodyLen: 9, shell: true },
  },
  dragon: {
    id: 'dragon',
    name: 'Drache',
    description: 'Ein winziger Drache mit großem Herz. Pustet bei guter Laune kleine Funken.',
    model: 'critter',
    rarity: 'legendary',
    speed: 0.4,
    size: 1.05,
    personality: { curiosity: 0.85, playfulness: 0.9, laziness: 0.5, sleepiness: 0.5, affection: 0.7 },
    sound: { pitch: 0.95, voice: 'chirp' },
    palette: { body: '#7a6cf0', belly: '#ffd98a', accent: '#5145c4', accent2: '#ffb347', detail: '#221c4a' },
    critter: { ears: 'horns', tail: 'spiked', snout: 2, pattern: 'belly', legLen: 3, bodyLen: 10, wings: true },
  },
  // Vorgemerkt – erscheinen erst, wenn ihr Modell fertig ist
  penguin: { id: 'penguin', name: 'Pinguin', model: 'critter', rarity: 'rare', available: false },
}

export const STARTER_SPECIES = 'axolotl'

/** Alle Tierarten, die es im Spiel tatsächlich gibt. */
export const AVAILABLE_SPECIES = Object.values(SPECIES).filter((s) => s.available !== false)

/** Item-ID, unter der eine Tierart im Inventar des ArcadeStores liegt. */
export const petItemId = (speciesId) => `pet-${speciesId}`
export const speciesOfItem = (itemId) => (itemId?.startsWith('pet-') ? itemId.slice(4) : null)

export function getSpecies(id) {
  const s = SPECIES[id]
  return s && s.available !== false ? s : SPECIES[STARTER_SPECIES]
}
