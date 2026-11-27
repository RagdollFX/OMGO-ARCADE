// Gegenstände und Cases von OMGO PETS (reine Daten, ohne Vue/three.js).
// Alles liegt im gemeinsamen ArcadeStore unter der Spiel-ID 'omgo-pets':
//
//   food      Futter (Verbrauchsgegenstand, Anzahl = Vorrat; wird mit store.consumeItem verbraucht)
//   pack      Futterpaket aus der Food Case – wird sofort in `unpack.amount` × `unpack.food` umgewandelt
//   cosmetic  Hüte, Brillen, Halsschmuck, Rücken-Accessoires, Skins (rein optisch)
//   effect    Partikel-/Idle-/Schlaf-Effekte (rein optisch)
//   pet       Tierart (pet-<speciesId>); das Starter-Axolotl bekommt jeder kostenlos
//
// Ausgerüstet wird je Haustier im Pet-State (meta/petStore.js), Besitz wird immer im ArcadeStore geprüft.
import { AVAILABLE_SPECIES, petItemId } from './species.js'

// ---------- Futter ----------
// hunger/happiness/energy: Zuwachs der Bedürfnisse (0…100), fx: besondere Fütterungs-Partikel
export const FOODS = [
  { id: 'fish-snack', category: 'food', name: 'Fischsnack', rarity: 'common', hunger: 20, happiness: 3, energy: 0, color: '#7cc6ff', fx: null, description: 'Kleiner knuspriger Fisch – der Klassiker.' },
  { id: 'voxel-worm', category: 'food', name: 'Voxel-Würmchen', rarity: 'common', hunger: 15, happiness: 6, energy: 0, color: '#ff9a8a', fx: null, description: 'Wackelt noch ein bisschen. Lecker!' },
  { id: 'bubble-treat', category: 'food', name: 'Bubble Treat', rarity: 'uncommon', hunger: 10, happiness: 12, energy: 4, color: '#9ff0ff', fx: 'bubbles', description: 'Prickelnde Blubberkugel, macht richtig gute Laune.' },
  { id: 'crystal-berry', category: 'food', name: 'Crystal Berry', rarity: 'rare', hunger: 18, happiness: 8, energy: 14, color: '#c48bff', fx: 'sparkle', description: 'Funkelnde Beere voller Energie.' },
  { id: 'star-cookie', category: 'food', name: 'Star Cookie', rarity: 'epic', hunger: 25, happiness: 18, energy: 8, color: '#ffd166', fx: 'stars', description: 'Frisch vom Himmel gebacken.' },
  { id: 'golden-snack', category: 'food', name: 'Golden Snack', rarity: 'legendary', hunger: 45, happiness: 30, energy: 25, color: '#ffc547', fx: 'gold', description: 'Das Festmahl schlechthin – mit goldenem Glanz.' },
]

// ---------- Futterpakete (nur aus der Food Case) ----------
export const PACKS = [
  { id: 'pack-fish', category: 'pack', name: '4× Fischsnack', rarity: 'common', unpack: { food: 'fish-snack', amount: 4 } },
  { id: 'pack-worm', category: 'pack', name: '4× Voxel-Würmchen', rarity: 'common', unpack: { food: 'voxel-worm', amount: 4 } },
  { id: 'pack-fish-big', category: 'pack', name: '10× Fischsnack', rarity: 'uncommon', unpack: { food: 'fish-snack', amount: 10 } },
  { id: 'pack-bubble', category: 'pack', name: '3× Bubble Treat', rarity: 'uncommon', unpack: { food: 'bubble-treat', amount: 3 } },
  { id: 'pack-berry', category: 'pack', name: '2× Crystal Berry', rarity: 'rare', unpack: { food: 'crystal-berry', amount: 2 } },
  { id: 'pack-feast', category: 'pack', name: '5× Crystal Berry', rarity: 'epic', unpack: { food: 'crystal-berry', amount: 5 } },
  { id: 'pack-cookie', category: 'pack', name: '2× Star Cookie', rarity: 'epic', unpack: { food: 'star-cookie', amount: 2 } },
  { id: 'pack-golden', category: 'pack', name: 'Golden Snack', rarity: 'legendary', unpack: { food: 'golden-snack', amount: 1 } },
]

// ---------- Cosmetics ----------
export const COSMETIC_SLOTS = ['hat', 'glasses', 'neck', 'back', 'skin']
export const EFFECT_SLOTS = ['aura', 'love', 'sleep']
export const LOOK_SLOTS = [...COSMETIC_SLOTS, ...EFFECT_SLOTS]
export const SLOT_NAMES = {
  hat: 'Hut',
  glasses: 'Brille',
  neck: 'Halsschmuck',
  back: 'Rücken',
  skin: 'Farbe & Skin',
  aura: 'Idle-Effekt',
  love: 'Freude-Partikel',
  sleep: 'Schlaf-Effekt',
}
export const SLOT_ICONS = {
  hat: 'mdi-hat-fedora',
  glasses: 'mdi-glasses',
  neck: 'mdi-bow-tie',
  back: 'mdi-bag-personal',
  skin: 'mdi-palette',
  aura: 'mdi-shimmer',
  love: 'mdi-heart-multiple',
  sleep: 'mdi-sleep',
}

// Skins: Farbrollen wie die Paletten der Tierarten; material steuert Glanz/Emission (render/palette.js)
const skin = (id, name, rarity, palette, material = null) => ({ id, category: 'cosmetic', slot: 'skin', name, rarity, palette, material })

export const COSMETICS = [
  // Hüte
  { id: 'hat-party', category: 'cosmetic', slot: 'hat', name: 'Partyhut', rarity: 'common', model: 'party', colors: ['#ff6fae', '#ffe066'] },
  { id: 'hat-beanie', category: 'cosmetic', slot: 'hat', name: 'Bommelmütze', rarity: 'common', model: 'beanie', colors: ['#5fb8ff', '#ffffff'] },
  { id: 'hat-flower', category: 'cosmetic', slot: 'hat', name: 'Blumenkranz', rarity: 'uncommon', model: 'flowers', colors: ['#ffffff', '#ffd23f', '#ff8fb3', '#7bd389'] },
  { id: 'hat-frog', category: 'cosmetic', slot: 'hat', name: 'Froschmütze', rarity: 'uncommon', model: 'frog', colors: ['#7bd389', '#ffffff', '#1d1d1d'] },
  { id: 'hat-top', category: 'cosmetic', slot: 'hat', name: 'Zylinder', rarity: 'rare', model: 'tophat', colors: ['#25223a', '#e9497a'] },
  { id: 'hat-wizard', category: 'cosmetic', slot: 'hat', name: 'Zauberhut', rarity: 'rare', model: 'wizard', colors: ['#5145c4', '#ffd166'] },
  { id: 'hat-halo', category: 'cosmetic', slot: 'hat', name: 'Heiligenschein', rarity: 'epic', model: 'halo', colors: ['#fff3b0'], emissive: true },
  { id: 'hat-crown', category: 'cosmetic', slot: 'hat', name: 'Krone', rarity: 'legendary', model: 'crown', colors: ['#ffc547', '#e9497a', '#4f8dff'], metal: true },
  // Brillen
  { id: 'glasses-round', category: 'cosmetic', slot: 'glasses', name: 'Runde Brille', rarity: 'common', model: 'round', colors: ['#3a2a26'] },
  { id: 'glasses-sun', category: 'cosmetic', slot: 'glasses', name: 'Sonnenbrille', rarity: 'uncommon', model: 'sun', colors: ['#111111', '#2b2b2b'] },
  { id: 'glasses-heart', category: 'cosmetic', slot: 'glasses', name: 'Herzbrille', rarity: 'rare', model: 'heart', colors: ['#ff4f8b', '#ff9ac0'] },
  { id: 'glasses-star', category: 'cosmetic', slot: 'glasses', name: 'Sternenbrille', rarity: 'epic', model: 'star', colors: ['#ffd166', '#ff8a1e'] },
  { id: 'glasses-monocle', category: 'cosmetic', slot: 'glasses', name: 'Monokel', rarity: 'rare', model: 'monocle', colors: ['#ffc547'], metal: true },
  // Halsschmuck
  { id: 'neck-bow-red', category: 'cosmetic', slot: 'neck', name: 'Rote Schleife', rarity: 'common', model: 'bow', colors: ['#e63946'] },
  { id: 'neck-bow-blue', category: 'cosmetic', slot: 'neck', name: 'Blaue Schleife', rarity: 'common', model: 'bow', colors: ['#4f8dff'] },
  { id: 'neck-bell', category: 'cosmetic', slot: 'neck', name: 'Glöckchen-Halsband', rarity: 'uncommon', model: 'bell', colors: ['#e63946', '#ffc547'] },
  { id: 'neck-scarf', category: 'cosmetic', slot: 'neck', name: 'Kuschelschal', rarity: 'uncommon', model: 'scarf', colors: ['#2ec4b6', '#ffffff'] },
  { id: 'neck-bandana', category: 'cosmetic', slot: 'neck', name: 'Bandana', rarity: 'rare', model: 'bandana', colors: ['#5145c4', '#ffffff'] },
  { id: 'neck-pearls', category: 'cosmetic', slot: 'neck', name: 'Perlenkette', rarity: 'epic', model: 'pearls', colors: ['#fff8f0'], pearl: true },
  // Rücken
  { id: 'back-pack', category: 'cosmetic', slot: 'back', name: 'Mini-Rucksack', rarity: 'common', model: 'backpack', colors: ['#ffb347', '#8a5a2b'] },
  { id: 'back-cape', category: 'cosmetic', slot: 'back', name: 'Heldenumhang', rarity: 'uncommon', model: 'cape', colors: ['#e63946', '#ffc547'] },
  { id: 'back-shell', category: 'cosmetic', slot: 'back', name: 'Schneckenhaus', rarity: 'rare', model: 'shell', colors: ['#f4c27a', '#b5763c'] },
  { id: 'back-butterfly', category: 'cosmetic', slot: 'back', name: 'Schmetterlingsflügel', rarity: 'epic', model: 'butterfly', colors: ['#9ff0ff', '#c48bff'], emissive: true },
  { id: 'back-angel', category: 'cosmetic', slot: 'back', name: 'Engelsflügel', rarity: 'legendary', model: 'angel', colors: ['#ffffff', '#fff3b0'], emissive: true },
  // Skins / Farbvarianten
  skin('skin-wild', 'Wildfarben', 'common', { body: '#6e6a4f', belly: '#9c9877', accent: '#4c2f3b', accent2: '#7a5a5f', spots: '#3d3a2a' }),
  skin('skin-leucistic', 'Leuzistisch', 'common', { body: '#fff1f2', belly: '#ffffff', accent: '#ff5d8f', accent2: '#ff9dbb' }),
  skin('skin-golden', 'Goldalbino', 'uncommon', { body: '#ffd27a', belly: '#fff0c2', accent: '#ff8a5b', accent2: '#ffb38a' }),
  skin('skin-mint', 'Pastell-Minze', 'uncommon', { body: '#a8ecd2', belly: '#e3fff4', accent: '#3cbf98', accent2: '#7fe0bf' }),
  skin('skin-lavender', 'Lavendel', 'uncommon', { body: '#c7b6ff', belly: '#efe9ff', accent: '#8a6cff', accent2: '#b19dff' }),
  skin('skin-melanoid', 'Mitternachtsblau', 'rare', { body: '#2d3a6b', belly: '#46558f', accent: '#5f7dff', accent2: '#8fa5ff', spots: '#1f2850' }),
  skin('skin-sunset', 'Sonnenuntergang', 'rare', { body: '#ff9e7a', belly: '#ffe0b5', accent: '#e04f7a', accent2: '#ffb347', gradient: '#ffd166' }),
  skin('skin-crystal', 'Kristall', 'epic', { body: '#bff4ff', belly: '#ffffff', accent: '#7ad7ff', accent2: '#e0b8ff' }, { iridescence: 1, clearcoat: 1, roughness: 0.18 }),
  skin('skin-galaxy', 'Galaxie', 'legendary', { body: '#2a1f5c', belly: '#4b3a8f', accent: '#ff6fd8', accent2: '#7ae7ff', spots: '#ffffff' }, { emissiveSpots: true, clearcoat: 0.8 }),
  skin('skin-gold', 'Pures Gold', 'legendary', { body: '#ffcf4a', belly: '#ffe7a3', accent: '#ffb000', accent2: '#fff1b8' }, { metalness: 0.75, roughness: 0.28 }),
]

// ---------- Effekte ----------
// particle: Sprite-Typ (render/particles.js), colors: Farbverlauf
export const EFFECTS = [
  // Idle-Effekte (aura): ständig, sehr dezent
  { id: 'aura-sparkle', category: 'effect', slot: 'aura', name: 'Funkeln', rarity: 'common', particle: 'sparkle', colors: ['#ffffff', '#fff3b0'], rate: 1.2 },
  { id: 'aura-bubbles', category: 'effect', slot: 'aura', name: 'Seifenblasen', rarity: 'common', particle: 'bubble', colors: ['#bff4ff', '#ffd6f5'], rate: 0.8 },
  { id: 'aura-petals', category: 'effect', slot: 'aura', name: 'Blütenblätter', rarity: 'uncommon', particle: 'petal', colors: ['#ffb3c7', '#ffd6e0'], rate: 0.9 },
  { id: 'aura-glitter', category: 'effect', slot: 'aura', name: 'Glitzerstaub', rarity: 'rare', particle: 'sparkle', colors: ['#ff6fd8', '#7ae7ff', '#ffd166'], rate: 2.2 },
  { id: 'aura-stars', category: 'effect', slot: 'aura', name: 'Sternchen', rarity: 'epic', particle: 'star', colors: ['#ffd166', '#fff3b0'], rate: 1.4 },
  { id: 'aura-rainbow', category: 'effect', slot: 'aura', name: 'Regenbogen-Schimmer', rarity: 'legendary', particle: 'sparkle', colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'], rate: 3, glow: true },
  // Freude-Partikel (love): beim Streicheln, Füttern, Freuen
  { id: 'love-pink', category: 'effect', slot: 'love', name: 'Zuckerherzen', rarity: 'common', particle: 'heart', colors: ['#ff9ac0', '#ffc2d9'] },
  { id: 'love-notes', category: 'effect', slot: 'love', name: 'Musiknoten', rarity: 'uncommon', particle: 'note', colors: ['#7ae7ff', '#c48bff'] },
  { id: 'love-stars', category: 'effect', slot: 'love', name: 'Freudensterne', rarity: 'rare', particle: 'star', colors: ['#ffd166', '#ffffff'] },
  { id: 'love-rainbow', category: 'effect', slot: 'love', name: 'Regenbogenherzen', rarity: 'epic', particle: 'heart', colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#c48bff'] },
  // Schlaf-Effekte (sleep)
  { id: 'sleep-bubbles', category: 'effect', slot: 'sleep', name: 'Traumblasen', rarity: 'common', particle: 'bubble', colors: ['#d9f2ff', '#ffffff'] },
  { id: 'sleep-stars', category: 'effect', slot: 'sleep', name: 'Sternenträume', rarity: 'uncommon', particle: 'star', colors: ['#fff3b0', '#c4d4ff'] },
  { id: 'sleep-moons', category: 'effect', slot: 'sleep', name: 'Mondträume', rarity: 'rare', particle: 'moon', colors: ['#ffe9a8', '#c4d4ff'] },
  { id: 'sleep-sheep', category: 'effect', slot: 'sleep', name: 'Schäfchen zählen', rarity: 'epic', particle: 'sheep', colors: ['#ffffff'] },
  { id: 'sleep-aurora', category: 'effect', slot: 'sleep', name: 'Nordlicht-Träume', rarity: 'legendary', particle: 'sparkle', colors: ['#7affc8', '#7ae7ff', '#c48bff'], glow: true },
]

// Standard-Effekte (ohne Gegenstand immer verfügbar)
export const DEFAULT_EFFECTS = {
  love: { particle: 'heart', colors: ['#ff4f8b', '#ff8fb3'] },
  sleep: { particle: 'zzz', colors: ['#ffffff', '#cfe0ff'] },
  aura: null,
}

// ---------- Tierarten als Gegenstände ----------
export const PET_ITEMS = AVAILABLE_SPECIES.map((s) => ({
  id: petItemId(s.id),
  category: 'pet',
  species: s.id,
  name: s.name,
  rarity: s.rarity,
  starter: !!s.starter,
}))

export const ALL_ITEMS = [...FOODS, ...PACKS, ...COSMETICS, ...EFFECTS, ...PET_ITEMS]
export const ITEM_BY_ID = Object.fromEntries(ALL_ITEMS.map((i) => [i.id, i]))
export const FOOD_BY_ID = Object.fromEntries(FOODS.map((i) => [i.id, i]))

/** Slot eines Gegenstands im Look eines Haustiers (null = nicht ausrüstbar). */
export const lookSlotOf = (item) => (item && (item.category === 'cosmetic' || item.category === 'effect') ? item.slot : null)

// ---------- Cases ----------
// Ziehung über ArcadeStore.openCase (zentrale Drop-Tabellen, Ergebnis vor der Animation). Keine Echtgeldkäufe.
export const CASES = [
  {
    id: 'pets-food',
    name: 'Food Case',
    description: 'Snacks, Leckerlis und große Futterpakete.',
    price: 90,
    dropTable: 'standard',
    dupeRefund: 0, // Futter stapelt sich – kein Duplikat
    icon: 'mdi-food-drumstick',
    colors: ['#ffb347', '#ff6f61'],
    items: PACKS.map((p) => p.id),
  },
  {
    id: 'pets-cosmetic',
    name: 'Cosmetic Case',
    description: 'Hüte, Brillen, Schleifen, Rucksäcke und neue Farben.',
    price: 320,
    dropTable: 'standard',
    icon: 'mdi-hanger',
    colors: ['#ff6fae', '#c48bff'],
    items: COSMETICS.map((c) => c.id),
  },
  {
    id: 'pets-effects',
    name: 'Effects Case',
    description: 'Funkeln, Herzen, Traumblasen und besondere Schlaf-Effekte.',
    price: 420,
    dropTable: 'premium',
    icon: 'mdi-shimmer',
    colors: ['#7ae7ff', '#5145c4'],
    items: EFFECTS.map((e) => e.id),
  },
  {
    id: 'pets-pet',
    name: 'Pet Case',
    description: 'Eine neue Tierart als Begleiter. Bereits vorhandene Tiere werden anteilig erstattet.',
    price: 1200,
    dropTable: 'standard',
    icon: 'mdi-paw',
    colors: ['#7bd389', '#2ec4b6'],
    items: PET_ITEMS.filter((p) => !p.starter).map((p) => p.id),
  },
]
