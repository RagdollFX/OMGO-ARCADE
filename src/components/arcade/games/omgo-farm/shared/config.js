// Zentrale Konfiguration von OMGO FARM (reine Daten, ohne Vue/three.js – auch in Tests und im Worker nutzbar).
// Balancing-Werte, Zeitablauf und Weltgröße stehen hier an einer Stelle.

export const GAME_ID = 'omgo-farm'
export const SAVE_KEY = 'omg-farm-save'
export const SAVE_VERSION = 1

// ---------- Voxel-Raster ----------
// Ein Farmfeld (1 Welteinheit) ist VPT Voxel breit. Alle Modelle verwenden dieselbe Voxelgröße.
export const VPT = 32
export const VOXEL = 1 / VPT

// ---------- Welt ----------
export const WORLD = { w: 36, h: 30 }

// ---------- Zeit ----------
// Ein Spieltag läuft von 6:00 bis 2:00 (Minuten seit Mitternacht). realSecondsPerDay = Echtzeit dafür.
// Die Tageslänge lässt sich in den Einstellungen ändern (DAY_LENGTHS), Standard 15 Minuten.
export const TIME = {
  dayStart: 6 * 60,
  dayEnd: 26 * 60,
  realSecondsPerDay: 15 * 60,
}
export const DAY_LENGTHS = [10, 15, 20, 30] // Minuten Echtzeit (Einstellungen)
export const gameMinutesPerSecond = (realMinutes = TIME.realSecondsPerDay / 60) =>
  (TIME.dayEnd - TIME.dayStart) / (realMinutes * 60)

// ---------- Spieler ----------
export const PLAYER = {
  walk: 3.1, // Felder pro Sekunde
  run: 5.0,
  radius: 0.22,
  reach: 1.75, // Reichweite für Werkzeuge (Feldmitte zu Spieler)
  start: { x: 6.5, z: 8.4 },
}

// ---------- Beete ----------
// Wie viele Beete der Hof haben darf, wächst mit dem Farm-Level (levels.js → bedLimit). Bestehende Beete
// über dem Limit bleiben erhalten, es lassen sich nur keine neuen hacken.
export const BEDS = { start: 24, perLevel: 6, max: 150 }

// ---------- Inventar ----------
export const INVENTORY = { hotbar: 9, bag: 27, shedBonus: 9, stack: 99 }

// ---------- Start ----------
export const START = {
  coins: 250,
  items: [
    ['hoe', 1],
    ['can', 1],
    ['axe', 1],
    ['pickaxe', 1],
    ['seed-carrot', 8],
    ['seed-potato', 4],
    ['seed-wheat', 6],
  ],
}

// ---------- Werkzeuge ----------
export const TOOL_LEVELS = {
  can: [
    { capacity: 24, area: 'single' },
    { capacity: 45, area: 'line' },
    { capacity: 80, area: 'square' },
  ],
  hoe: [{ area: 'single' }, { area: 'line' }, { area: 'square' }],
  axe: [{ power: 1 }, { power: 2 }, { power: 3 }],
  pickaxe: [{ power: 1 }, { power: 2 }, { power: 3 }],
}

// ---------- Wetter ----------
export const WEATHER = {
  sunny: { name: 'Sonnig', icon: 'mdi-white-balance-sunny' },
  cloudy: { name: 'Bewölkt', icon: 'mdi-weather-partly-cloudy' },
  rain: { name: 'Regen', icon: 'mdi-weather-rainy' },
}
// Tagesmuster (gewichtete Auswahl): Abschnitte [ab Minute, Wetter]
export const WEATHER_PATTERNS = [
  { weight: 34, plan: [[0, 'sunny']] },
  {
    weight: 14,
    plan: [
      [0, 'sunny'],
      [15 * 60, 'cloudy'],
    ],
  },
  { weight: 14, plan: [[0, 'cloudy']] },
  {
    weight: 10,
    plan: [
      [0, 'cloudy'],
      [13 * 60, 'rain'],
      [18 * 60, 'cloudy'],
    ],
  },
  {
    weight: 9,
    plan: [
      [0, 'rain'],
      [12 * 60, 'cloudy'],
      [16 * 60, 'sunny'],
    ],
  },
  { weight: 8, plan: [[0, 'rain']] },
  {
    weight: 7,
    plan: [
      [0, 'sunny'],
      [16 * 60, 'rain'],
    ],
  },
]

// ---------- Globale Arcade-Credits ----------
// Farm-Taler sind die eigene Währung; Arcade-Credits gibt es für Meilensteine (einmalig), Tagesaufgaben
// und erfüllte Aufträge. Aufgaben und Aufträge teilen sich ein Limit pro Kalendertag, damit Schlafen +
// Wiederholen keine Credit-Farm wird. Aufträge geben je nach Warenwert orderMin…orderMax Credits.
export const CREDITS = { dailyCap: 60, taskReward: 5, tasksPerDay: 3, orderMin: 2, orderMax: 6 }

// ---------- Sonstiges ----------
export const DEBRIS = { perDay: [1, 3], max: 45 } // Unkraut/Steine, die über Nacht im Hof auftauchen
export const AUTOSAVE_SECONDS = 12
