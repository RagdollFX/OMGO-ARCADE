// Zentrale Konfiguration von OMGO UNDERWORLD (reine Daten ohne Vue/three.js – auch in Node-Tests und im Worker nutzbar).
// Einheiten: Meter, Sekunden, Radiant. Alle Balancing-Werte und Raster stehen hier an einer Stelle.

export const GAME_ID = 'omgo-underworld'
export const SAVE_VERSION = 4
export const SAVE_DB = 'omgo-underworld' // IndexedDB-Datenbank (Spielstände)
export const SETTINGS_KEY = 'omg-underworld-settings' // localStorage (kleine Einstellungen)

// ---------- Voxel-Raster ----------
// Grundraster 1/16 m für Architektur, Straßen und große Props. Figuren, Fahrzeuge und kleine Props nutzen die
// Detailstufe 2 (exakt halbes Raster, 1/32 m) – beide Raster liegen deckungsgleich übereinander, jede Kante
// aller Modelle liegt damit auf dem 1/32-m-Gitter. Keine freien Skalierungen.
export const VPM = 16 // Voxel pro Meter (Grundraster)
export const VOXEL = 1 / VPM
export const FINE = VOXEL / 2

// ---------- Stadt ----------
// Die Stadt ist ein Raster aus GRID × GRID Zellen (Blöcken) zu je CELL m. Straßen verlaufen mittig auf den
// Zellgrenzen (jede Zelle besitzt die halbe Fahrbahn an jedem Rand), innen folgt der Gehweg, dann die Grundstücke.
// Eine Zelle ist zugleich ein Chunk (Streaming, Mesh, LOD).
export const CITY = {
  cell: 64,
  grid: 10,
  halfRoad: 6, // halbe Fahrbahnbreite (2 Spuren à 3 m je Richtung)
  walk: 4, // Gehweg
  curb: 2 / VPM, // Bordsteinhöhe (2 Voxel)
  seed: 0x0a6c0de,
}
CITY.size = CITY.cell * CITY.grid
CITY.lot0 = CITY.halfRoad + CITY.walk // Beginn der Grundstücksfläche innerhalb einer Zelle
CITY.lotSize = CITY.cell - 2 * CITY.lot0 // 44 m
/** Spielfeldgrenzen (der Ring außen herum ist Kulisse: Wald, Küste, Meer) */
CITY.bounds = { min: -4, max: CITY.size + 4 }

// ---------- Zeit ----------
// Ein Spieltag = 24 h. Standard: 1 Spielminute je Echtsekunde (24 Minuten pro Tag), einstellbar.
export const TIME = { start: 20 * 60 + 40, dayLengths: [16, 24, 36, 48] } // start: Minuten seit Mitternacht
export const gameMinutesPerSecond = (realMinutesPerDay = 24) => 1440 / (realMinutesPerDay * 60)

// ---------- Spieler ----------
export const PLAYER = {
  run: 4.3, // Standard-Laufen (m/s)
  walk: 1.75, // gehen (Alt)
  sprint: 7.2,
  crouch: 1.45,
  accel: 26, // m/s²
  turnRate: 13, // Drehgeschwindigkeit der Figur (1/s, exponentiell)
  radius: 0.3,
  staminaMax: 100,
  sprintDrain: 17, // je Sekunde
  regen: 15,
  regenDelay: 0.9, // Sekunden nach Anstrengung, bis Ausdauer wieder steigt
  dodgeSpeed: 8.6,
  dodgeTime: 0.46,
  dodgeCost: 24,
  dodgeCooldown: 0.25,
  reach: 2.6, // Interaktionsreichweite (Fahrzeugtür)
}

export const START = { cash: 500, health: 100, armor: 0 }

// ---------- Simulation ----------
// Unterschiedliche Updatefrequenzen (Hz). Rendering läuft mit variabler Bildrate.
export const RATES = {
  physics: 60, // fester Zeitschritt: Spielerbewegung, Fahrzeug-Rig (= TICK von OMGO RACING)
  streaming: 6, // Chunk-Auswahl
  lights: 5, // Zuweisung echter Punktlichter
  hud: 10, // Werte an die Oberfläche
  world: 1, // langsame Weltlogik (Statistik, Meilensteine)
}

export const AUTOSAVE_SECONDS = 45

// ---------- Grafik ----------
export const QUALITY_LEVELS = ['low', 'medium', 'high', 'ultra']
export const VIEW_DISTANCES = ['near', 'mid', 'far']

export const DEFAULT_SETTINGS = {
  quality: 'high',
  autoQuality: true,
  viewDistance: 'mid',
  master: 0.8,
  sfx: 0.8,
  ambient: 0.7,
  dayLength: 24,
  cameraFollow: true, // Kamera dreht beim Fahren sanft hinter das Fahrzeug
  cameraShake: true,
  debug: false,
}

// ---------- Arcade-Credits ----------
// Ingame-Dollar und Arcade-Credits sind getrennt: Credits gibt es ausschließlich für einmalige Meilensteine
// (shared/milestones.js), nie als Umtausch von Ingame-Geld.
