// Bedürfnisse (Tamagotchi-Logik) – reine Funktionen ohne Vue, damit sie auch in Tests laufen.
//
// Werte 0…100. Balancing-Grundsätze:
//   • langsamer Verfall, keine Pflicht zum täglichen Spielen
//   • kein Tod, kein Verlust, keine irreversiblen Strafen – das Tier wird höchstens hungrig/müde
//   • Offline-Verfall ist gedeckelt (max. OFFLINE_CAP_H Stunden, nie unter die OFFLINE_FLOOR-Werte)
//   • Bindung (bond) sinkt nie und wächst mit einer Tagesobergrenze → organisch über Wochen

export const NEED_KEYS = ['hunger', 'happiness', 'energy', 'bond']

// Veränderung pro Stunde
export const RATES = {
  hunger: -5, // satt → leer in ~20 h
  happiness: -3.5,
  energyAwake: -6,
  energySleeping: 30,
}
export const OFFLINE_CAP_H = 12
export const OFFLINE_THRESHOLD_MS = 10 * 60 * 1000 // ab 10 min Pause gilt die Zeit als "offline"
export const OFFLINE_FLOOR = { hunger: 30, happiness: 40, energy: 60 }
export const WELCOME_BACK_MS = 3 * 60 * 60 * 1000
export const BOND_DAILY_CAP = 14

const clamp = (v) => Math.max(0, Math.min(100, v))
const dayKey = (t) => new Date(t).toISOString().slice(0, 10)

export function createPetState(speciesId, name, now = Date.now()) {
  return {
    species: speciesId,
    name,
    hunger: 80,
    happiness: 85,
    energy: 90,
    bond: 0,
    bornAt: now,
    lastUpdate: now,
    lastInteraction: now,
    lastSeen: now,
    sleeping: false,
    bondDay: dayKey(now),
    bondToday: 0,
    look: {},
    counters: { feeds: 0, pets: 0, plays: 0, tricks: 0 },
  }
}

/** Repariert geladene Werte (fehlende Felder, ungültige Zahlen). */
export function sanitizePet(raw, speciesId, now = Date.now()) {
  const base = createPetState(speciesId, raw?.name || '', now)
  if (!raw || typeof raw !== 'object') return base
  const out = { ...base }
  for (const k of ['hunger', 'happiness', 'energy', 'bond']) out[k] = Number.isFinite(raw[k]) ? clamp(raw[k]) : base[k]
  for (const k of ['bornAt', 'lastUpdate', 'lastInteraction', 'lastSeen']) out[k] = Number.isFinite(raw[k]) && raw[k] <= now + 60000 ? raw[k] : now
  out.name = typeof raw.name === 'string' ? raw.name.slice(0, 18) : ''
  out.sleeping = !!raw.sleeping
  out.bondDay = typeof raw.bondDay === 'string' ? raw.bondDay : base.bondDay
  out.bondToday = Number.isFinite(raw.bondToday) ? Math.max(0, raw.bondToday) : 0
  out.look = raw.look && typeof raw.look === 'object' ? Object.fromEntries(Object.entries(raw.look).filter(([, v]) => typeof v === 'string')) : {}
  out.counters = { ...base.counters, ...(raw.counters && typeof raw.counters === 'object' ? raw.counters : {}) }
  return out
}

/**
 * Bringt die Bedürfnisse auf den Stand `now`. Kurze Lücken (Tab im Hintergrund) laufen normal weiter,
 * lange Lücken (App geschlossen) werden gedeckelt und schlafend gerechnet.
 * @returns { offlineMs, welcomeBack } – welcomeBack: Benutzer war lange weg → Begrüßung
 */
export function simulate(pet, now = Date.now()) {
  const elapsed = Math.max(0, now - pet.lastUpdate)
  const result = { offlineMs: 0, welcomeBack: false }
  if (elapsed <= 0) return result
  if (elapsed > OFFLINE_THRESHOLD_MS) {
    result.offlineMs = elapsed
    result.welcomeBack = now - (pet.lastSeen ?? pet.lastUpdate) > WELCOME_BACK_MS
    const h = Math.min(elapsed / 3.6e6, OFFLINE_CAP_H)
    // Verfall nie unter die Untergrenze drücken (ist der Wert schon darunter, bleibt er unverändert)
    const decay = (key, rate) => {
      const target = pet[key] + rate * h
      return pet[key] <= OFFLINE_FLOOR[key] ? pet[key] : Math.max(OFFLINE_FLOOR[key], target)
    }
    pet.hunger = clamp(decay('hunger', RATES.hunger))
    pet.happiness = clamp(decay('happiness', RATES.happiness))
    // Während der Abwesenheit hat das Tier geschlafen
    pet.energy = clamp(pet.energy + RATES.energySleeping * h)
    pet.sleeping = false
  } else {
    const h = elapsed / 3.6e6
    pet.hunger = clamp(pet.hunger + RATES.hunger * h)
    // Hunger macht etwas schneller unglücklich, Satt-und-zufrieden hält länger
    const sad = pet.hunger < 20 ? 1.6 : 1
    pet.happiness = clamp(pet.happiness + RATES.happiness * sad * h)
    pet.energy = clamp(pet.energy + (pet.sleeping ? RATES.energySleeping : RATES.energyAwake) * h)
  }
  pet.lastUpdate = now
  return result
}

/** Bindung erhöhen – mit Tagesobergrenze, damit sie organisch wächst. Gibt den tatsächlichen Zuwachs zurück. */
export function addBond(pet, amount, now = Date.now()) {
  const day = dayKey(now)
  if (pet.bondDay !== day) {
    pet.bondDay = day
    pet.bondToday = 0
  }
  const room = Math.max(0, BOND_DAILY_CAP - pet.bondToday)
  const gain = Math.min(room, amount, 100 - pet.bond)
  pet.bond = clamp(pet.bond + gain)
  pet.bondToday += gain
  return gain
}

/** Futter anwenden. Die Mengenprüfung (Inventar) passiert vorher im ArcadeStore. */
export function applyFood(pet, food, now = Date.now()) {
  const wasHungry = pet.hunger < 35
  pet.hunger = clamp(pet.hunger + (food.hunger ?? 0))
  // Hungrige Tiere freuen sich besonders
  pet.happiness = clamp(pet.happiness + (food.happiness ?? 0) * (wasHungry ? 1.5 : 1))
  pet.energy = clamp(pet.energy + (food.energy ?? 0))
  addBond(pet, wasHungry ? 1.5 : 0.8, now)
  pet.lastInteraction = now
  pet.counters.feeds = (pet.counters.feeds ?? 0) + 1
  return { wasHungry }
}

// Positive Interaktionen: Zuwächse und Energieverbrauch
export const INTERACTIONS = {
  pet: { happiness: 6, bond: 1, energy: 0, counter: 'pets' },
  play: { happiness: 10, bond: 1.5, energy: -6, counter: 'plays' },
  catch: { happiness: 4, bond: 0.4, energy: -2, counter: 'plays' },
  trick: { happiness: 5, bond: 1, energy: -3, counter: 'tricks' },
  greet: { happiness: 15, bond: 0.5, energy: 0, counter: null },
  cursor: { happiness: 2, bond: 0.2, energy: -1, counter: null },
  dance: { happiness: 3, bond: 0.1, energy: -1, counter: null }, // Tanzen zur Musik (alle 25–40 s)
}

export function applyInteraction(pet, kind, now = Date.now()) {
  const fx = INTERACTIONS[kind]
  if (!fx) return 0
  pet.happiness = clamp(pet.happiness + fx.happiness)
  pet.energy = clamp(pet.energy + fx.energy)
  const gain = addBond(pet, fx.bond, now)
  pet.lastInteraction = now
  if (fx.counter) pet.counters[fx.counter] = (pet.counters[fx.counter] ?? 0) + 1
  return gain
}

/** Bindungsstufe 0…5 mit Namen (für UI und freischaltbare Tricks). */
export const BOND_LEVELS = [
  { min: 0, name: 'Neu hier' },
  { min: 10, name: 'Bekannt' },
  { min: 25, name: 'Vertraut' },
  { min: 45, name: 'Freunde' },
  { min: 70, name: 'Beste Freunde' },
  { min: 92, name: 'Seelenverwandt' },
]
export function bondLevel(bond) {
  let lvl = 0
  for (let i = 0; i < BOND_LEVELS.length; i++) if (bond >= BOND_LEVELS[i].min) lvl = i
  return { level: lvl, ...BOND_LEVELS[lvl], next: BOND_LEVELS[lvl + 1]?.min ?? null }
}

/** Grobe Stimmung für Anzeige und Verhalten. */
export function moodOf(pet) {
  if (pet.sleeping) return 'sleeping'
  if (pet.hunger < 25) return 'hungry'
  if (pet.energy < 20) return 'tired'
  if (pet.happiness < 30) return 'lonely'
  if (pet.happiness > 75 && pet.hunger > 50) return 'happy'
  return 'content'
}

export const MOOD_LABELS = {
  sleeping: 'schläft',
  hungry: 'hat Hunger',
  tired: 'ist müde',
  lonely: 'möchte Aufmerksamkeit',
  happy: 'ist glücklich',
  content: 'ist zufrieden',
}
