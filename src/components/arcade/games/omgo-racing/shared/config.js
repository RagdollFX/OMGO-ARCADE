// OMGO RACING – zentrale Spielwerte.
// Reines JavaScript ohne Browser- oder three.js-Abhängigkeit: wird vom Spiel im Browser (Offline-Rennen,
// Client-Prediction) und vom Node-Server (LAN-Multiplayer, server/racing-lobby.mjs) gleichermaßen geladen.
// Einheiten: Meter, Sekunden, Radiant, m/s.

/** Feste Simulationsrate – Fahrphysik, Items und Bots laufen immer in Schritten dieser Länge. */
export const TICK_RATE = 60
export const TICK = 1 / TICK_RATE

/**
 * Maßstab der Welt: Die Strecken sind in "Kart-Metern" entworfen (tracks/*.js) und werden beim Laden auf
 * Auto-Größe hochskaliert – längere Geraden, weitere Kurven, breitere Straßen –, damit ein Auto mit
 * Sportwagen-Tempo und echter Fahrphysik hineinpasst.
 */
export const WORLD = {
  scale: 2.2, // Länge und Kurvenradien
  widthScale: 1.45, // Fahrbahn- und Randstreifenbreite
  heightScale: 1.6, // Höhen (Steigungen werden flacher)
  featureScale: 1.6, // Boost-Pads, Rampen, Startaufstellung (Autogröße)
  rampPower: 1.15, // Absprunggeschwindigkeit der Rampen
  carScale: 1.6, // Darstellung: das Voxel-Fahrzeug wird auf Autogröße (≈ 4,5 m) gebracht
}

/** Grundwerte des Fahrzeugs (Sportwagen). Alle Fahrzeuge teilen dieselben Werte – Cosmetics ändern nichts. */
export const KART = {
  maxSpeed: 68, // Höchstgeschwindigkeit auf Asphalt (≈ 245 km/h)
  reverseSpeed: 14,
  accel: 13.5, // Beschleunigung aus dem Stand (≈ 1,4 g, 0–100 km/h in ≈ 2,5 s)
  accelFalloff: 0.74, // Anteil, um den die Beschleunigung bis zur Höchstgeschwindigkeit abnimmt
  overSpeedDecay: 0.8, // über dem Limit (nach Boosts) wird das Tempo mit dieser Rate abgebaut
  brakeDecel: 21, // Bremsen (≈ 2 g, Rennbremse)
  reverseAccel: 7,
  steerResponse: 20, // wie schnell der Lenkeinschlag dem Input folgt (Countdown)
  airSteer: 0.15, // Gierrate in der Luft (rad/s bei vollem Einschlag) – gering, sonst landet man schräg
  airAlign: 1.5, // in der Luft gleicht sich die Flugrichtung so schnell der Nase an (1/s)
  landAlign: 0.35, // bei der Landung bleibt dieser Anteil des Schräglaufs übrig
  gravity: 22,
  groundSnap: 0.8, // bergab so weit an den Boden "kleben", darüber hebt das Auto ab
  maxFallSpeed: 80,
  radius: 2.2, // grober Radius für Items/Treffer und Abstände (Auto ≈ 4,5 × 1,9 m)
  // Auto gegen Auto: Kapsel in Fahrtrichtung (Rechteck mit runden Enden) statt Kreis – sonst stoßen zwei
  // nebeneinander fahrende Autos schon mit ~2,5 m Luft zusammen
  length: 4.5,
  width: 2.0,
  wallSpeedLoss: 0.4, // Tempoverlust bei frontalem Wandkontakt
  wallBounce: 10, // seitlicher Abprall
  kartBounce: 12, // Abprall bei Fahrzeug-Kollisionen
  kartSpeedLoss: 0.1,
  externalDamping: 3.5, // Abklingen von Stößen (Knockback)
  respawnDelay: 1.1, // Zeit zwischen Absturz und Wiedereinsetzen
  respawnInvuln: 1.6,
  resetCooldown: 2.5, // R: so oft darf man sich zurücksetzen
}

/**
 * Fahrzeug-Rig (echte Fahrphysik): Starrkörper in der Ebene mit vier Rädern.
 *   Reifen      Seitenkraft aus dem Schräglaufwinkel jedes Rads: steigt bis zum Peak, rutscht der Reifen,
 *               fällt sie auf die Gleitreibung ab (slideFriction) – ein ausgebrochenes Heck rutscht weiter,
 *               bis man es abfängt. Längskraft (Antrieb/Bremse) und Seitenkraft teilen sich den Reibungskreis:
 *               dreht ein Rad durch (zu viel Gas) oder blockiert (Handbremse), bleibt kaum Seitenhaftung.
 *   Antrieb     Heckantrieb; Bremse mit ABS (verteilt 62 % vorn); Handbremse blockiert die Hinterräder.
 *   Last        Gewichtsverlagerung längs und quer, leicht verzögert (Federung): Bremsen/Gas weg in der Kurve
 *               entlastet das Heck (Lastwechsel), Gas belastet es.
 *   Fahrhilfen  geschwindigkeitsabhängiger Lenkeinschlag, automatisches Gegenlenken (Vorderräder folgen teilweise
 *               der Rutschrichtung – Abfangen wird leicht) und ein Dreh-Schutz erst bei sehr großem Winkel.
 * Kräfte sind auf die Masse normiert (m/s²); "grip" = Reibwert × Erdbeschleunigung.
 */
export const HANDLING = {
  // Rig (threejs-cannones-rigger → cannon-es RaycastVehicle, s. carRig.js)
  substeps: 4, // Teilschritte je Tick (240 Hz)
  frontAxle: 1.25, // Schwerpunkt → Vorderachse (m) – Radstand 2,7 m wie ein Sportwagen
  rearAxle: 1.45, // Schwerpunkt → Hinterachse (m)
  track: 1.62, // Spurweite (m)
  bodyHalfWidth: 0.9, // Karosserie-Box (Halbachsen, m) – bestimmt die Trägheit
  bodyHalfHeight: 0.35,
  bodyHalfLength: 2.2,
  wheelRadius: 0.34, // Radradius (m)
  wheelDrop: 0.3, // Rad unter der Karosserie (m) → Federweg in Ruhe 0,45 m
  suspensionStiffness: 45, // Federsteifigkeit (je Rad, × Masse)
  dampingRelaxation: 3.2, // Dämpfung Zugstufe
  dampingCompression: 4.8, // Dämpfung Druckstufe
  maxSuspensionTravel: 0.3, // Federweg (m)
  rollInfluence: 0.3, // Anteil des Wankmoments aus den Seitenkräften (1 = voll, kleiner = weniger Wanken)
  grip: 28, // Haftung × g (m/s²) → Reibbeiwert der Reifen
  frontGrip: 1.15, // Grip-Faktor Vorderreifen …
  rearGrip: 1.25, // … Hinterreifen
  slideFriction: 0.85, // rutschender Hinterreifen: Gleitreibung (Anteil der Haftreibung) …
  slideFrom: 0.2, // … ab diesem Anteil des Peak-Schräglaufs beginnt der Abfall …
  slideOver: 0.5, // … und ist nach diesem weiteren Anteil voll erreicht
  frontSlideFriction: 0.92, // … Vorderreifen (schiebt über die Vorderräder, verliert dabei wenig)
  combined: 0.6, // Reibungskreis Hinterräder: wie stark Antriebskraft die Seitenhaftung mindert
  rearLoad: 0.27, // Radlast-Anteil je Hinterrad (statisch)
  spinFriction: 0.8, // durchdrehendes Hinterrad (rutscht, Gas liegt an): zusätzlich weniger Haftung
  spinThrust: 1.15, // Vortrieb eines durchdrehenden Hinterrads (Anteil der Motorkraft, den cannon beim Rutschen abregelt)
  handbrakeFriction: 0.5, // blockierte Hinterräder: zusätzlich weniger Haftung
  handbrake: 40, // Handbremse je Hinterrad (m/s²)
  peakSlip: 0.12, // Schräglauf der Hinterachse (rad), ab dem das Heck als rutschend gilt
  // Lenkung
  steerLow: 0.6, // größter Radeinschlag bei niedrigem Tempo (rad) …
  steerHigh: 0.13, // … bei Höchsttempo (geschwindigkeitsabhängige Lenkübersetzung)
  steerCurve: 0.75,
  steerSpeed: 7, // Lenkgeschwindigkeit (Anteil/s) nach außen bei niedrigem Tempo …
  steerSpeedHigh: 4.5, // … bei Höchsttempo
  steerReturn: 10, // … zurück zur Mitte
  // Hände des Fahrers beim Rutschen (wirken nur über den Lenkwinkel der Vorderräder)
  holdFrom: 0.1, // ab diesem Schräglauf der Hinterachse (rad) übernehmen Nachlauf und Gegenlenken …
  holdRange: 0.15, // … vollständig ab holdFrom + holdRange
  caster: 1, // Nachlauf: Vorderräder folgen zu diesem Anteil der Bewegungsrichtung der Vorderachse
  slideIn: 0.15, // Einlenken per Taste beim Rutschen (rad, aus der Nachlauf-Lage heraus)
  slideLock: 0.07, // Gegenlenken per Taste beim Rutschen zusätzlich (rad)
  driftAngle: 0.7, // Driftwinkel, den die Hände halten, solange mit Gas in die Kurve gelenkt wird (rad)
  handsAngle: 0.4, // Gegenlenken je rad Abweichung vom Driftwinkel
  handsRate: 0.35, // … je rad/s Änderung des Driftwinkels (Dämpfung) …
  handsRateToward: 0.5, // … davon, solange sich der Winkel auf das Soll zubewegt
  maxWheelAngle: 1.0, // Lenkanschlag (rad)
  // Antrieb und Widerstände
  brakeFront: 0.62, // Bremskraftverteilung vorn
  tc: 1, // Traktionskontrolle (0 … 1): nur solange das Heck nicht quer steht …
  tcSteer: 0.25, // … und die Lenkung nahezu mittig ist
  rolling: 0.5, // Rollwiderstand (m/s²)
  aero: 0.0009, // Luftwiderstand (× v², m/s²) – bei Höchsttempo ≈ 4 m/s²
  engineBrake: 2.5, // Motorbremse ohne Gas (m/s², über die Hinterräder)
  lowSpeed: 3, // Mindestgeschwindigkeit für Winkelberechnungen (m/s)
}

/** Untergründe: speed/accel multiplizieren Limits, grip die Lenkwirkung. */
export const SURFACES = {
  asphalt: { speed: 1, accel: 1, grip: 1, particle: null },
  bridge: { speed: 1, accel: 1, grip: 1, particle: null },
  neon: { speed: 1, accel: 1, grip: 1.02, particle: null }, // (Index bleibt fürs Netzwerkformat)
  dirt: { speed: 0.93, accel: 0.95, grip: 0.92, particle: 'dust' },
  grass: { speed: 0.56, accel: 0.6, grip: 0.8, particle: 'grass', offroad: true },
  sand: { speed: 0.52, accel: 0.55, grip: 0.75, particle: 'dust', offroad: true },
  gravel: { speed: 0.58, accel: 0.6, grip: 0.8, particle: 'dust', offroad: true },
  sidewalk: { speed: 0.7, accel: 0.75, grip: 0.9, particle: null, offroad: true },
  crystal: { speed: 0.6, accel: 0.6, grip: 0.7, particle: 'sparkle', offroad: true },
  mud: { speed: 0.5, accel: 0.55, grip: 0.7, particle: 'mud', offroad: true },
  water: { speed: 0.62, accel: 0.6, grip: 0.75, particle: 'water', offroad: true },
}

/**
 * Drift = das Heck rutscht wirklich (Physik-Rig, s. HANDLING). Auslösen z. B. durch Handbremse, Gas geben in der
 * Kurve (Power-Oversteer), Lastwechsel (Gas weg / Bremsen beim Einlenken). Halten mit Gas und Gegenlenken,
 * beenden durch Gas lösen bzw. Geradestellen. Hier nur die Erkennung für Funken und Mini-Turbo (3 Stufen).
 */
export const DRIFT = {
  minSpeed: 14, // Mindesttempo
  cancelSpeed: 10, // darunter endet der Drift ohne Boost
  enterAngle: 0.16, // ab diesem Schräglauf der Hinterachse (rad ≈ 9°) gilt das Auto als driftend
  exitAngle: 0.07, // darunter gilt es als wieder gefangen …
  exitTime: 0.15, // … nach dieser Zeit endet der Drift (Mini-Turbo)
  chargeRate: 1.1, // Ladung pro Sekunde beim Referenzwinkel …
  chargeSlip: 0.45, // … (rad); kleinerer Winkel lädt langsamer
  chargeMax: 1.5, // großer Winkel lädt höchstens so viel schneller
  tiers: [1.0, 2.1, 3.3], // Charge-Schwellen für Stufe 1–3
  boosts: [
    { power: 0.24, time: 0.75 }, // Mini-Turbo
    { power: 0.31, time: 1.25 }, // Super-Turbo
    { power: 0.38, time: 1.85 }, // Ultra-Turbo
  ],
  tierNames: ['Mini-Turbo', 'Super-Turbo', 'Ultra-Turbo'],
}

/** Boost-Quellen: power = zusätzlicher Anteil auf die Höchstgeschwindigkeit, time in Sekunden. */
export const BOOST = {
  accel: 20, // Schub während eines Boosts (m/s², × 0.55 direkt am Schwerpunkt)
  pad: { power: 0.42, time: 1.0 },
  start: { power: 0.4, time: 1.5 },
  trick: { power: 0.28, time: 0.85 },
  slipstream: { power: 0.24, time: 1.3, range: 32, cone: 0.22, charge: 1.3 },
  offroadImmune: true, // Boosts heben die Offroad-Bremse auf (Abkürzungen nur mit Boost lohnend)
}

/** Start-Boost: Gas muss in diesem Fenster vor GO gedrückt werden (Sekunden vor GO). */
export const START_BOOST = { early: 1.15, late: 0.35, stallBefore: 2.2, stallTime: 0.9 }

/** Rampen & Tricks. */
export const AIR = { trickWindow: 0.5, minTrickAir: 0.25 }

/** Treffer: Schleudern, Verlangsamung, Unverwundbarkeit danach (gegen Stunlock). */
export const HITS = {
  light: { spin: 0.75, slow: 0.4, speedKeep: 0.6, invuln: 0.8 },
  medium: { spin: 1.15, slow: 0.6, speedKeep: 0.35, invuln: 1.6, hop: 4 },
  heavy: { spin: 1.55, slow: 0.8, speedKeep: 0.15, invuln: 2.1, hop: 8.5 },
}

/** Rennen. */
export const RACE = {
  intro: 1.6, // Kamerafahrt vor dem Countdown
  countdown: 3, // 3 – 2 – 1 – GO
  maxRacers: 8,
  defaultLaps: 3,
  laps: [1, 7],
  finishGrace: 30, // nach dem ersten menschlichen Zieleinlauf bleiben den anderen so viele Sekunden
  wrongWayTime: 1.2,
}

/** KI-Schwierigkeitsgrade. Bots nutzen dieselbe Physik – nur Linie, Technik und Taktik unterscheiden sich. */
export const BOT_DIFFICULTY = {
  easy: {
    name: 'Easy', speed: 0.86, line: 0.25, look: 0.9, steerGain: 2.2, noise: 0.22, mistakes: 0.08,
    drift: 0.25, maxTier: 1, items: 0.35, itemDelay: [2, 6], shortcut: 0, aggression: 0, reaction: 0.45, avoid: 0.4, brakeLate: 1.15,
  },
  normal: {
    name: 'Normal', speed: 0.93, line: 0.6, look: 1, steerGain: 2.6, noise: 0.1, mistakes: 0.025,
    drift: 0.7, maxTier: 2, items: 0.7, itemDelay: [0.8, 3], shortcut: 0.25, aggression: 0.3, reaction: 0.3, avoid: 0.7, brakeLate: 1.05,
  },
  hard: {
    name: 'Hard', speed: 0.975, line: 0.85, look: 1.05, steerGain: 3, noise: 0.05, mistakes: 0.008,
    drift: 0.95, maxTier: 2, items: 0.9, itemDelay: [0.3, 1.5], shortcut: 0.7, aggression: 0.65, reaction: 0.18, avoid: 0.9, brakeLate: 1,
  },
  insane: {
    name: 'Insane', speed: 1, line: 1, look: 1.1, steerGain: 3.3, noise: 0.02, mistakes: 0,
    drift: 1, maxTier: 3, items: 1, itemDelay: [0.1, 0.8], shortcut: 1, aggression: 0.9, reaction: 0.1, avoid: 1, brakeLate: 0.97,
  },
}
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'insane']

/** Item-Häufigkeit: Wiederkehrzeit der Item-Boxen und Anteil aktiver Boxen. */
export const ITEM_FREQUENCY = {
  off: { name: 'Aus', respawn: Infinity, density: 0 },
  low: { name: 'Wenig', respawn: 7, density: 0.6 },
  normal: { name: 'Normal', respawn: 3.5, density: 1 },
  high: { name: 'Viel', respawn: 1.6, density: 1 },
}

/** Grand-Prix-Punkte nach Platz. */
export const GP_POINTS = [15, 12, 10, 8, 6, 4, 2, 1]

/** Standard-Einstellungen eines Rennens. */
export const RACE_DEFAULTS = {
  track: 'valley',
  laps: 3,
  bots: 7,
  difficulty: 'normal',
  items: 'normal',
  mode: 'race', // race | timetrial
}
export const RACE_LIMITS = { laps: [1, 7], bots: [0, 7] }

/** Netzwerk (gleicher Server-Prozess wie OMGO WARFARE, eigener WebSocket-Pfad). */
export const NET = {
  path: '/racing-ws',
  protocolVersion: 8, // 8: Fahrzeug-Rig mit cannon-es RaycastVehicle (threejs-cannones-rigger)
  snapshotRate: 30,
  statusRate: 10,
  interpDelay: 0.1,
  maxInputQueue: 10,
  reconnectGrace: 20,
  tokenKey: 'omg-racing-token',
}

/** Farben zur Unterscheidung (Minimap, Namensschilder). */
export const RACER_COLORS = ['#ffcf3a', '#3ef0ff', '#ff4fd8', '#7dff5a', '#ff7a3a', '#a07bff', '#ff4f5e', '#e8f0ff']
