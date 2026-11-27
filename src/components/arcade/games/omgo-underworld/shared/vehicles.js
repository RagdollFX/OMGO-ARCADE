// Fahrzeugtypen von OMGO UNDERWORLD (reine Daten).
//
// Alle Typen fahren mit dem Fahrzeug-Rig von OMGO RACING (cannon-es RaycastVehicle, shared/vehicleSim.js).
// Der Rig hat für alle Autos dieselbe Geometrie (Radstand, Spur); die Typen unterscheiden sich über
// Höchsttempo, Beschleunigung und Reifenhaftung (Parameter von integrateRig) sowie Kollisionsmaße und Optik.
//   maxSpeed  m/s     accel  m/s² aus dem Stand     grip  Faktor auf die Reifenhaftung
//   len/wid   Kollisionsmaße (m)                    value Marktwert ($)
//   weight    kg (Anzeige, Aufprallschaden)           brake  zusätzliche Bremsverzögerung (m/s²)
//   durability Haltbarkeit (Schaden wird durch sie geteilt)

export const VEHICLE_TYPES = {
  compact: {
    name: 'Pico',
    class: 'Kompaktwagen',
    maxSpeed: 37,
    accel: 8.6,
    grip: 0.92,
    len: 3.9,
    wid: 1.72,
    value: 3800,
    weight: 1050,
    brake: 2,
    durability: 0.8,
  },
  sedan: {
    name: 'Meridian',
    class: 'Limousine',
    maxSpeed: 43,
    accel: 9.8,
    grip: 1,
    len: 4.7,
    wid: 1.84,
    value: 9500,
    weight: 1450,
    brake: 3,
    durability: 1,
  },
  sports: {
    name: 'Vortex GT',
    class: 'Sportwagen',
    maxSpeed: 60,
    accel: 13.5,
    grip: 1.12,
    len: 4.5,
    wid: 1.9,
    value: 42000,
    weight: 1350,
    brake: 5,
    durability: 0.85,
  },
  suv: {
    name: 'Ranger XL',
    class: 'SUV',
    maxSpeed: 41,
    accel: 9.2,
    grip: 0.94,
    len: 4.8,
    wid: 1.96,
    value: 16000,
    weight: 2000,
    brake: 2.5,
    durability: 1.3,
  },
  van: {
    name: 'Hauler',
    class: 'Transporter',
    maxSpeed: 33,
    accel: 6.8,
    grip: 0.84,
    len: 5.2,
    wid: 2.0,
    value: 7200,
    weight: 2100,
    brake: 1.5,
    durability: 1.2,
  },
  // Luxuslimousine: schnell, teuer, gut gesichert
  luxury: {
    name: 'Sovereign',
    class: 'Luxusfahrzeug',
    maxSpeed: 56,
    accel: 11.2,
    grip: 1.08,
    len: 5.1,
    wid: 1.96,
    value: 85000,
    weight: 2100,
    brake: 4,
    durability: 1.1,
  },
  // Lieferwagen mit Kofferaufbau: langsam, robust
  delivery: {
    name: 'Porter',
    class: 'Lieferwagen',
    maxSpeed: 30,
    accel: 5.8,
    grip: 0.8,
    len: 5.8,
    wid: 2.1,
    value: 14000,
    weight: 3200,
    brake: 1,
    durability: 1.5,
  },
  // Streifenwagen (Polizei): fährt kinematisch in der Verfolgung; gestohlen schnell, aber beim Hehler fast wertlos
  police: {
    name: 'Interceptor',
    class: 'Streifenwagen',
    maxSpeed: 52,
    accel: 11.5,
    grip: 1.06,
    len: 4.7,
    wid: 1.84,
    value: 30000,
    weight: 1700,
    brake: 4,
    durability: 1.35,
  },
}
export const VEHICLE_IDS = Object.keys(VEHICLE_TYPES)

/** Lackfarben (Index = Teil des Modellschlüssels). Pro Typ nur eine Auswahl → begrenzte Zahl an Modellen. */
export const PAINTS = [
  '#b8222b', // 0 Rot
  '#1f4e8c', // 1 Blau
  '#e8e6df', // 2 Weiß
  '#1b1c20', // 3 Schwarz
  '#8d9096', // 4 Silber
  '#2f6b4a', // 5 Dunkelgrün
  '#e0a526', // 6 Gelb
  '#5b2a6e', // 7 Violett
  '#c9612a', // 8 Orange
  '#6f4a36', // 9 Braun
]
export const TYPE_PAINTS = {
  compact: [0, 2, 4, 6, 1],
  sedan: [3, 4, 2, 1, 9],
  sports: [0, 3, 6, 8, 7],
  suv: [3, 2, 5, 4],
  van: [2, 4, 9],
  police: [3],
  luxury: [3, 4, 2, 7],
  delivery: [2, 6, 0],
}

/** Welche Typen in welchem Bezirk parken (Gewichte) */
export const PARK_MIX = {
  downtown: { sedan: 4, compact: 2, suv: 2, sports: 1.2, van: 1, luxury: 0.6, delivery: 0.5 },
  entertainment: { sedan: 3, compact: 3, sports: 1.5, suv: 1.5, van: 0.6 },
  projects: { compact: 4, sedan: 3, van: 1.5, suv: 0.6 },
  industrial: { van: 4, compact: 2, sedan: 1.5, suv: 1.5, delivery: 2.5 },
  suburbs: { sedan: 3, suv: 3, compact: 2, van: 1 },
  harbor: { van: 4, compact: 1.5, suv: 1.5, sedan: 1, delivery: 2 },
  hills: { sports: 3, suv: 3, sedan: 2, luxury: 1.6 },
  outskirts: { suv: 2, van: 2, compact: 1 },
  park: { sedan: 2, compact: 2, suv: 1 },
}

/** Modellschlüssel eines Fahrzeugs (Karosserie; '…:static' = mit eingebauten Rädern für geparkte Autos) */
export const vehicleKey = (type, paint, stat = false) =>
  `car:${type}:${paint}${stat ? ':static' : ''}`

/** Tuning (Rusty's Garage): je Stufe Leistung, Bremsen, Panzerung */
export const TUNING = {
  engine: {
    name: 'Motor',
    desc: '+6 % Höchsttempo, +10 % Beschleunigung',
    cost: [1500, 3500, 7000],
  },
  brakes: { name: 'Bremsen', desc: '+2 m/s² Bremsverzögerung', cost: [800, 1800, 3500] },
  armor: { name: 'Panzerung', desc: '−20 % Schaden bei Unfällen', cost: [1200, 2800, 5500] },
}
export const TUNE_MAX = 3
export const tuneOf = (v) => ({
  engine: v?.tune?.engine ?? 0,
  brakes: v?.tune?.brakes ?? 0,
  armor: v?.tune?.armor ?? 0,
})
