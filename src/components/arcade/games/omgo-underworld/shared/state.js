// Spielstand von OMGO UNDERWORLD: Aufbau eines neuen Spiels und Uhrzeit.
//
// Der Spielstand ist ein reines JSON-Objekt. Spätere Systeme (Inventar, Immobilien, Produktion, Gang, Territorien)
// bekommen hier ihren eigenen Bereich und in save.js ihre Prüfung – der Rest bleibt unverändert.
import { CITY, START, TIME, PLAYER } from './config.js'
import { LANDMARK_BY_ID } from './districts.js'
import { createArsenal } from './weapons.js'
import { ensureUnderworld } from './gangs.js'

/** Startpunkt vor der Haustür des eigenen Apartments */
export function homeSpawn(city) {
  const lm = LANDMARK_BY_ID.home
  const cell = city.get(lm.cell[0], lm.cell[1])
  const b = cell.buildings.find((x) => x.landmark === 'home')
  const d = b.door
  return { x: d.x + d.nx * 1.6, z: d.z + d.nz * 1.6, yaw: Math.atan2(d.nx, d.nz) }
}

export function createGameState(city, { seed = CITY.seed, now = Date.now() } = {}) {
  const spawn = homeSpawn(city)
  const state = {
    version: 1,
    seed,
    createdAt: now,
    playTime: 0, // Sekunden
    clock: { day: 1, minute: TIME.start },
    player: {
      x: spawn.x,
      z: spawn.z,
      yaw: spawn.yaw,
      health: START.health,
      armor: START.armor,
      stamina: PLAYER.staminaMax,
      cash: START.cash,
      boost: 0, // Energydrink: Sekunden doppelte Erholung
      rep: 0, // Ruf in der Unterwelt (Aufträge, Händler, Rezepte)
    },
    inventory: [], // [{ id, n, q? }] – shared/inventory.js
    arsenal: createArsenal(), // Waffen, Magazine, Munitionsvorrat – shared/weapons.js
    production: { owned: { mixer: false, packer: false }, job: null }, // shared/production.js
    market: {}, // Nachfrage je Bezirk – shared/economy.js
    missions: { offers: [], active: null, done: 0, failed: 0, day: 0 }, // shared/missions.js
    robbed: {}, // Gebäude-id → Tag des letzten Überfalls
    gang: null, // eigene Gang (shared/gangs.js), entsteht bei der Gründung
    crew: [], // Mitarbeiter (shared/crew.js)
    rivals: [], // KI-Gangs (shared/gangs.js)
    territories: [], // Einfluss je Gebiet (shared/territories.js)
    empire: null, // Uhr der Hintergrund-Simulation (shared/empire.js)
    properties: [], // eigene/gemietete Immobilien (shared/properties.js)
    facilities: {}, // Produktionslinien je Immobilie (shared/empire.js)
    garage: [], // eingestellte Fahrzeuge (shared/garage.js)
    marketEvents: [], // laufende Marktereignisse (shared/market.js)
    heists: { last: -99, done: 0 }, // Banküberfälle (shared/heists.js)
    driving: null, // id des gefahrenen Fahrzeugs
    vehicles: [], // bewegte Fahrzeuge: { id, type, paint, x, z, yaw }
    takenParked: [], // ids geparkter Autos, die zu bewegten Fahrzeugen wurden
    stats: {
      walked: 0,
      driven: 0,
      carsEntered: 0,
      maxSpeed: 0,
      cashEarned: 0,
      cashSpent: 0,
      carsStolen: 0,
      pedsHit: 0,
      knockouts: 0,
      days: 1,
      unitsSold: 0,
      batches: 0,
      takedowns: 0,
      busted: 0,
      robberies: 0,
      carsSold: 0,
    },
    milestones: [],
    // Platz für die folgenden Meilensteine (Immobilien, Hauptquartier …) – jeweils mit eigener Prüfung in save.js
  }
  return ensureUnderworld(state)
}

/** Uhr weiterstellen (Spielminuten). Gibt true zurück, wenn ein neuer Tag begonnen hat. */
export function advanceClock(state, minutes) {
  const c = state.clock
  c.minute += minutes
  let rolled = false
  while (c.minute >= 1440) {
    c.minute -= 1440
    c.day++
    state.stats.days = c.day
    rolled = true
  }
  return rolled
}

export const clockText = (minute) => {
  const m = Math.floor(minute) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
