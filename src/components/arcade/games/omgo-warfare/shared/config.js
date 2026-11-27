// OMGO WARFARE – zentrale Spielwerte.
// Diese Datei ist reines JavaScript ohne Browser- oder three.js-Abhängigkeit: Sie wird vom Spiel im
// Browser (Solo-Modus, Client-Prediction) und vom Node-Server (Multiplayer) gleichermaßen geladen.
// Einheiten: Meter, Sekunden, Grad (Winkel in der Konfiguration), m/s.

/** Feste Simulationsrate. Movement, Waffen und Bots laufen immer in Schritten dieser Länge. */
export const TICK_RATE = 60
export const TICK = 1 / TICK_RATE

/** Bewegungsparameter (Quake/Source-artiges Momentum-Movement). */
export const MOVEMENT = {
  gravity: 22,
  jumpVelocity: 7.4, // Sprunghöhe ≈ v² / 2g ≈ 1.25 m
  maxGroundSpeed: 7.0, // Sprinttempo (Shift) ohne Waffeneinfluss – Referenz für "volles Tempo"
  walkSpeed: 4.3, // normales Gehen ohne Shift
  crouchSpeed: 1.9, // geduckt
  groundAccel: 11, // Beschleunigung am Boden (× Wunschgeschwindigkeit pro Sekunde)
  friction: 6.5, // Bodenreibung
  stopSpeed: 1.6, // unterhalb dieser Geschwindigkeit bremst die Reibung mit diesem Wert
  airAccel: 14, // Air Acceleration (× Wunschgeschwindigkeit pro Sekunde)
  airSpeedCap: 0.9, // Obergrenze der Wunschgeschwindigkeit in der Luft (Air-Strafe-Mechanik)
  airFriction: 0, // keine Luftreibung: Momentum bleibt erhalten
  jumpBuffer: 0.12, // so lange vor der Landung zählt ein Sprungdruck noch
  coyoteTime: 0.08, // so lange nach dem Verlassen einer Kante darf noch gesprungen werden
  perfectHopWindow: 1, // Ticks nach der Landung, in denen ein Sprung als "perfekt" gilt (keine Reibung)
  perfectHopBonus: 0.035, // +3,5 % horizontales Tempo bei perfektem Bhop …
  perfectHopBonusCap: 10.5, // … aber nur bis zu diesem Tempo
  stepHeight: 0.55, // Stufen bis zu dieser Höhe werden automatisch erstiegen
  groundSnap: 0.3, // so weit wird beim Bergablaufen an den Boden "geklebt"
  // Sliding
  slideMinSpeed: 5.2, // Mindesttempo, um einen Slide zu starten (nur aus dem Sprint, sonst Ducken)
  slideBoost: 1.8, // Tempo-Schub zu Beginn eines Slides …
  slideBoostFalloffSpeed: 16, // … der linear auf 0 sinkt, je näher das Tempo an diesem Wert ist
  slideCooldown: 0.8, // Mindestabstand zwischen zwei Slide-Boosts (verhindert Spam)
  slideFriction: 1.7, // geringe Reibung im Slide
  slideMaxTime: 0.75, // danach endet der Slide automatisch
  slideStopSpeed: 3.2, // unterhalb dieses Tempos endet der Slide
  slopeSlideAccel: 10, // zusätzliche Beschleunigung, wenn man eine Rampe hinunterslidet
  // Hitbox
  radius: 0.32,
  standHeight: 1.75,
  lowHeight: 0.95, // Höhe beim Sliden und Ducken
  standEye: 1.6,
  lowEye: 0.8,
  heightLerp: 14, // Geschwindigkeit, mit der Augenhöhe/Kamera zwischen Stehen und Ducken wechselt
  // Sicherheitsnetz gegen Exploits
  maxSpeed: 19, // absolutes Tempolimit (horizontal)
  softSpeedCap: 13, // oberhalb davon bremst ein leichter Luftwiderstand
  softSpeedDrag: 0.6,
  maxFallSpeed: 40,
}

/**
 * Waffen. Winkel in Grad, Zeiten in Sekunden, Distanzen in Metern.
 * spread*      Streuung (halber Kegelwinkel) im Hüftfeuer / beim Zielen
 * moveSpread   zusätzliche Streuung bei voller Laufgeschwindigkeit, airSpread in der Luft
 * bloom        Streuung, die jeder Schuss addiert (baut sich mit bloomDecay pro Sekunde ab)
 * recoil       Kamera-Kick nach oben pro Schuss, recoilYaw seitlich (zufällig ±), recoilRecover Grad/s
 * falloff      [ab Distanz, bis Distanz, minimaler Schadensfaktor]
 * moveMult     Faktor auf die Laufgeschwindigkeit, adsMoveMult zusätzlich beim Zielen
 */
export const WEAPONS = {
  ar: {
    slot: 1,
    name: 'Assault Rifle',
    short: 'AR',
    damage: 21,
    headMult: 1.7,
    pellets: 1,
    fireInterval: 0.1,
    auto: true,
    magazine: 30,
    reloadTime: 1.9,
    spreadHip: 2.2,
    spreadAds: 0.35,
    moveSpread: 1.6,
    airSpread: 3,
    bloom: 0.35,
    bloomMax: 2.5,
    bloomDecay: 6,
    recoil: 0.75,
    recoilYaw: 0.35,
    recoilRecover: 9,
    range: 150,
    falloff: [30, 80, 0.65],
    moveMult: 0.96,
    adsMoveMult: 0.7,
    adsTime: 0.16,
    adsZoom: 1.35,
    switchTime: 0.35,
  },
  smg: {
    slot: 2,
    name: 'SMG',
    short: 'SMG',
    damage: 15,
    headMult: 1.5,
    pellets: 1,
    fireInterval: 0.062,
    auto: true,
    magazine: 35,
    reloadTime: 1.6,
    spreadHip: 2.6,
    spreadAds: 1.0,
    moveSpread: 0.8,
    airSpread: 1.4,
    bloom: 0.25,
    bloomMax: 2.2,
    bloomDecay: 8,
    recoil: 0.42,
    recoilYaw: 0.4,
    recoilRecover: 12,
    range: 80,
    falloff: [12, 40, 0.5],
    moveMult: 1.06,
    adsMoveMult: 0.8,
    adsTime: 0.12,
    adsZoom: 1.2,
    switchTime: 0.28,
  },
  sniper: {
    slot: 3,
    name: 'Sniper Rifle',
    short: 'SNIPER',
    damage: 85,
    headMult: 2.0,
    pellets: 1,
    fireInterval: 1.15,
    auto: false,
    magazine: 5,
    reloadTime: 2.4,
    spreadHip: 7,
    spreadAds: 0,
    moveSpread: 3,
    airSpread: 6,
    adsMoveSpread: 0.6, // auch gezoomt verzieht Bewegung den Schuss leicht
    bloom: 0,
    bloomMax: 0,
    bloomDecay: 1,
    recoil: 7.5, // kräftiger Tritt, ein Repetierzyklus Zeit zum Wiederfinden
    recoilYaw: 1.3,
    recoilRecover: 9,
    range: 250,
    falloff: [250, 250, 1],
    moveMult: 0.9,
    adsMoveMult: 0.55,
    adsTime: 0.22,
    adsZoom: 3.8,
    scope: true,
    switchTime: 0.45,
  },
  shotgun: {
    slot: 4,
    name: 'Shotgun',
    short: 'SHOTGUN',
    damage: 11,
    headMult: 1.4,
    pellets: 9,
    fireInterval: 0.8,
    auto: false,
    magazine: 6,
    reloadTime: 2.1,
    spreadHip: 6,
    spreadAds: 4.2,
    moveSpread: 0,
    airSpread: 0,
    bloom: 0,
    bloomMax: 0,
    bloomDecay: 1,
    recoil: 3.2,
    recoilYaw: 0.8,
    recoilRecover: 10,
    range: 40,
    falloff: [7, 22, 0.25],
    moveMult: 1.0,
    adsMoveMult: 0.8,
    adsTime: 0.14,
    adsZoom: 1.15,
    switchTime: 0.4,
  },
  pistol: {
    slot: 5,
    name: 'Pistol',
    short: 'PISTOL',
    damage: 25,
    headMult: 1.8,
    pellets: 1,
    fireInterval: 0.17,
    auto: false,
    magazine: 12,
    reloadTime: 1.3,
    spreadHip: 1.3,
    spreadAds: 0.3,
    moveSpread: 0.6,
    airSpread: 1.2,
    bloom: 0.5,
    bloomMax: 2,
    bloomDecay: 6,
    recoil: 1.4,
    recoilYaw: 0.3,
    recoilRecover: 10,
    range: 100,
    falloff: [25, 70, 0.6],
    moveMult: 1.08,
    adsMoveMult: 0.85,
    adsTime: 0.12,
    adsZoom: 1.25,
    switchTime: 0.25,
  },
}

/** Reihenfolge der Waffen = Taste 1–5. */
export const WEAPON_ORDER = ['ar', 'smg', 'sniper', 'shotgun', 'pistol']

export const COMBAT = {
  maxHp: 100,
  regenDelay: 5, // Sekunden ohne Schaden, bis Leben regeneriert
  regenRate: 12, // HP pro Sekunde
  respawnDelay: 3,
  spawnProtection: 1.5, // Sekunden unverwundbar nach dem Spawn (endet beim ersten Schuss)
  headHeight: 0.62, // Höhe der Kopf-Hitbox (großer Würfelkopf inkl. Helm)
  headWidth: 0.64,
  lowHeadTop: 1.48, // Kopfoberkante beim Ducken/Sliden (Figur faltet sich, der Kopf bleibt groß)
  bodyWidthExtra: 0.06, // Körper-Hitbox ist etwas breiter als der Kollisionsradius
  lagCompMax: 0.3, // maximal so weit (Sekunden) spult der Server Gegner für Treffer zurück
  fallDamageSpeed: 999, // Fallschaden aus (Arena-Shooter)
  killFloorY: -10, // wer darunter fällt, stirbt
}

/** Spielmodi. Weitere Modi (Team Deathmatch, Gun Game) bekommen hier einen Eintrag + Datei in modes/. */
export const MODES = {
  ffa: { id: 'ffa', name: 'Free-for-All', available: true },
}

export const MATCH_DEFAULTS = {
  mode: 'ffa',
  map: 'maple',
  duration: 300, // Sekunden
  killLimit: 25,
  bots: 5,
  difficulty: 'normal',
  maxPlayers: 12,
  countdown: 3, // Sekunden Countdown vor dem Start
}

export const MATCH_LIMITS = {
  duration: [60, 1200],
  killLimit: [5, 100],
  bots: [0, 11],
}

/**
 * Bot-Schwierigkeitsgrade.
 * reaction      Sekunden zwischen erstem Sichtkontakt und erstem Schuss
 * aimError      Grad Zielabweichung (schrumpft beim Verfolgen, wächst bei schnellen Zielen)
 * aimSettle     wie schnell der Zielfehler beim Verfolgen kleiner wird (1/s)
 * aimFloor      Rest-Zielfehler (Grad), der auch beim ruhigen Verfolgen bleibt
 * turnSpeed     maximale Drehgeschwindigkeit (Grad/s)
 * headChance    Anteil der Zeit, in der auf den Kopf gezielt wird
 * fov           Sichtfeld in Grad, viewRange maximale Sichtweite
 * strafe        Neigung zum seitlichen Ausweichen im Kampf (0–1)
 * jumpChance    Wahrscheinlichkeit pro Sekunde für einen Kampfsprung
 * bhop, slide   nutzt Bunny Hopping / Sliding beim Laufen
 * cover         nutzt Deckung beim Nachladen / unter Beschuss
 * flank         Neigung, Gegner über die Seite anzugreifen statt frontal
 * retreatHp     unter diesem Leben zieht sich der Bot zurück
 * weapons       Waffen, die der Bot benutzen darf
 */
export const BOT_DIFFICULTY = {
  easy: {
    name: 'Easy',
    reaction: 0.7,
    aimError: 6,
    aimSettle: 0.8,
    aimFloor: 2.4,
    turnSpeed: 220,
    headChance: 0.05,
    fov: 100,
    viewRange: 35,
    strafe: 0.2,
    jumpChance: 0.05,
    bhop: false,
    slide: false,
    cover: false,
    flank: 0,
    retreatHp: 0,
    fireBurst: 0.5, // Sekunden Dauerfeuer, dann kurze Pause
    weapons: ['ar', 'smg', 'pistol'],
  },
  normal: {
    name: 'Normal',
    reaction: 0.42,
    aimError: 3.5,
    aimSettle: 1.4,
    aimFloor: 1.3,
    turnSpeed: 380,
    headChance: 0.15,
    fov: 115,
    viewRange: 50,
    strafe: 0.5,
    jumpChance: 0.15,
    bhop: false,
    slide: true,
    slideChance: 0.15,
    cover: true,
    flank: 0.1,
    retreatHp: 30,
    fireBurst: 0.8,
    weapons: ['ar', 'smg', 'shotgun', 'pistol'],
  },
  hard: {
    name: 'Hard',
    reaction: 0.26,
    aimError: 2.0,
    aimSettle: 2.4,
    aimFloor: 0.65,
    turnSpeed: 600,
    headChance: 0.3,
    fov: 130,
    viewRange: 70,
    strafe: 0.8,
    jumpChance: 0.35,
    bhop: true,
    bhopChance: 0.5,
    slide: true,
    slideChance: 0.5,
    cover: true,
    flank: 0.35,
    retreatHp: 35,
    fireBurst: 1.4,
    weapons: ['ar', 'smg', 'sniper', 'shotgun', 'pistol'],
  },
  insane: {
    name: 'Insane',
    reaction: 0.16,
    aimError: 1.2,
    aimSettle: 3.5,
    aimFloor: 0.3,
    turnSpeed: 900,
    headChance: 0.45,
    fov: 150,
    viewRange: 90,
    strafe: 1,
    jumpChance: 0.6,
    bhop: true,
    bhopChance: 0.95,
    slide: true,
    slideChance: 0.9,
    cover: true,
    flank: 0.65,
    retreatHp: 40,
    fireBurst: 3,
    weapons: ['ar', 'smg', 'sniper', 'shotgun', 'pistol'],
  },
}

/** Farben der Spielfiguren (werden nacheinander vergeben). */
export const PLAYER_COLORS = [
  0xffc547, 0x4fa3ff, 0xff5a6e, 0x5af0a0, 0xc77dff, 0xff9b3d, 0x3de0e0, 0xf06bd0, 0x9be05a, 0xe8e8f0,
  0x7a8cff, 0xffdf6b,
]

/** Netzwerk */
export const NET = {
  snapshotRate: 30, // Snapshots pro Sekunde an jeden Client
  interpDelay: 0.1, // Sekunden Interpolationspuffer für andere Spieler
  maxInputQueue: 8, // mehr gepufferte Eingaben werden verworfen (Schutz vor Speedhacks)
  reconnectGrace: 20, // Sekunden, in denen ein getrennter Spieler zurückkehren kann
  defaultPort: 3101,
  path: '/warfare-ws',
  protocolVersion: 1,
}
