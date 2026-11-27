// Baukasten für Maps. Alle Angaben in Metern, Höhen relativ zum Boden (Oberkante der Bodenplatte).
// Eine Map ist eine Funktion build(b), die mit diesen Befehlen Blöcke setzt. So lassen sich neue Maps
// aus denselben Modulen (Gebäude, Rampen, Container, Kisten …) zusammensetzen.
import { createWorld, VOXEL } from '../world.js'

/** Material-IDs. Die Darstellung (Texturen, PBR-Werte) steht in client/render/materials.js. */
export const MAT = {
  floor: 1, // Betonboden mit Plattenfugen
  wall: 2, // dunkler Sichtbeton
  plate: 3, // Riffelblech
  containerGold: 4,
  containerBlue: 5,
  containerRed: 6,
  crate: 7,
  hazard: 8, // Warnstreifen
  glowGold: 9, // leuchtende Akzente
  glowCyan: 10,
  steel: 11, // dunkler Stahl
  tile: 12, // Innenböden
  // Vorstadt (Map "Maple Street")
  grass: 13,
  asphalt: 14,
  sidewalk: 15, // Gehweg, Einfahrt, Sockel
  roadLine: 16, // Fahrbahnmarkierung
  sidingMint: 17, // Holzverkleidung in Pastellfarben
  sidingSalmon: 18,
  sidingCream: 19,
  sidingBlue: 20,
  roofRed: 21, // Dachschindeln
  roofGrey: 22,
  picket: 23, // weißer Lattenzaun, Fensterrahmen, Garagentor
  hedge: 24, // Hecken und Baumkronen
  trunk: 25,
  glass: 26,
  carRed: 27,
  carBlue: 28,
  carYellow: 29,
  wood: 30, // Dielen, Gartenmöbel, Schuppen
  water: 31,
  tire: 32,
  lamp: 33, // Straßenlaterne (leuchtet)
  mapleGreen: 34,
  mapleLime: 35,
  mapleRust: 36,
  mapleCopper: 37,
  mapleGold: 38,
  soil: 39,
  clay: 40,
  enamel: 41,
  canvas: 42,
  stone: 43,
}

export function createBuilder({ width, height, depth, floor = MAT.floor, voxelSize = VOXEL, renderOnly = false }) {
  const v = (m) => Math.round(m / voxelSize)
  const sx = v(width)
  const sy = v(height)
  const sz = v(depth)
  const world = createWorld(sx, sy, sz, voxelSize)
  const ground = 0.5 // Bodenhöhe in Weltkoordinaten, unabhängig von der Auflösung
  const spawns = []
  const details = []
  const cx = width / 2
  const cz = depth / 2

  // Bodenplatte
  world.mat.fill(floor, 0, v(ground) * sx * sz)

  const yv = (y) => v(y + ground)

  /** Quader füllen (m = Material) bzw. mit m = 0 ausschneiden. */
  function box(x0, y0, z0, x1, y1, z1, m) {
    for (let y = yv(y0); y < yv(y1); y++) {
      for (let z = v(z0); z < v(z1); z++) {
        for (let x = v(x0); x < v(x1); x++) world.set(x, y, z, m)
      }
    }
  }

  const proxyBox = renderOnly ? () => {} : box
  const clear = (x0, y0, z0, x1, y1, z1) => box(x0, y0, z0, x1, y1, z1, 0)

  // Rein optische Details verwenden denselben Ursprung und dieselbe Drehung wie ihre Sockel.
  function detail(kind, x, y, z, width, depth, rotation = 0, paint) {
    details.push({ kind, x, y: y + ground, z, width, depth, rotation, paint })
  }

  /**
   * Rampe über dem Rechteck [x0,x1]×[z0,z1], die von yBase in Richtung dir ansteigt.
   * k = Anzahl Voxel-Spalten pro Voxel Höhe (1 = 45°, 2 ≈ 27°, 3 ≈ 18°).
   * fillFrom: ab dieser Höhe wird darunter massiv gefüllt (Standard: Boden).
   */
  function ramp(x0, z0, x1, z1, yBase, dir, k, m, fillFrom = 0) {
    const axis = dir[1] === 'x' ? 0 : 2
    const sign = dir[0] === '+' ? 1 : -1
    const ax0 = axis === 0 ? v(x0) : v(z0)
    const ax1 = axis === 0 ? v(x1) : v(z1)
    const n = ax1 - ax0
    for (let a = ax0; a < ax1; a++) {
      // j = wievielte Spalte von unten
      const j = sign > 0 ? a - ax0 : ax1 - 1 - a
      const layer = Math.floor(j / k)
      const lo = (j % k) / k
      const hi = lo + 1 / k
      const shapeId = world.addShape(axis, sign, lo, hi)
      const yTop = yv(yBase) + layer
      const other0 = axis === 0 ? v(z0) : v(x0)
      const other1 = axis === 0 ? v(z1) : v(x1)
      for (let o = other0; o < other1; o++) {
        const x = axis === 0 ? a : o
        const z = axis === 0 ? o : a
        for (let y = yv(fillFrom); y < yTop; y++) world.set(x, y, z, m)
        world.set(x, yTop, z, m, shapeId)
      }
    }
    return n
  }

  /** Treppe: count Stufen à stepH Höhe und stepD Tiefe, ansteigend in Richtung dir. */
  function stairs(x0, z0, x1, z1, yBase, dir, count, stepH, stepD, m) {
    for (let i = 0; i < count; i++) {
      const top = yBase + stepH * (i + 1)
      if (dir === '+x') box(x0 + i * stepD, 0, z0, x0 + (i + 1) * stepD, top, z1, m)
      if (dir === '-x') box(x1 - (i + 1) * stepD, 0, z0, x1 - i * stepD, top, z1, m)
      if (dir === '+z') box(x0, 0, z0 + i * stepD, x1, top, z0 + (i + 1) * stepD, m)
      if (dir === '-z') box(x0, 0, z1 - (i + 1) * stepD, x1, top, z1 - i * stepD, m)
    }
  }

  /** Spawnpunkt (Füße), Blick standardmäßig zur Mapmitte. */
  function spawn(x, y, z, yaw) {
    const a = yaw ?? Math.atan2(-(cx - x), -(cz - z))
    spawns.push({ x, y: y + ground, z, yaw: a })
  }

  /**
   * Punktsymmetrie um die Mapmitte: ruft fn zweimal auf, einmal normal und einmal mit einem Builder,
   * der alle Koordinaten um 180° dreht. So sind beide Kartenhälften fair gleich aufgebaut.
   * side = 0 für die erste, 1 für die gedrehte Hälfte (z. B. für Teamfarben).
   */
  function symmetric(fn) {
    fn(api, 0)
    fn(rotated, 1)
  }

  const rx = (x) => width - x
  const rz = (z) => depth - z
  const flip = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' }

  const rotated = {
    MAT,
    detail: (kind, x, y, z, w, d, rotation = 0, paint) => detail(kind, rx(x), y, rz(z), w, d, rotation + Math.PI, paint),
    proxyBox: (x0, y0, z0, x1, y1, z1, m) => proxyBox(rx(x1), y0, rz(z1), rx(x0), y1, rz(z0), m),
    box: (x0, y0, z0, x1, y1, z1, m) => box(rx(x1), y0, rz(z1), rx(x0), y1, rz(z0), m),
    clear: (x0, y0, z0, x1, y1, z1) => clear(rx(x1), y0, rz(z1), rx(x0), y1, rz(z0)),
    ramp: (x0, z0, x1, z1, yBase, dir, k, m, fillFrom) =>
      ramp(rx(x1), rz(z1), rx(x0), rz(z0), yBase, flip[dir], k, m, fillFrom),
    stairs: (x0, z0, x1, z1, yBase, dir, count, stepH, stepD, m) =>
      stairs(rx(x1), rz(z1), rx(x0), rz(z0), yBase, flip[dir], count, stepH, stepD, m),
    spawn: (x, y, z, yaw) => spawn(rx(x), y, rz(z), yaw === undefined ? undefined : yaw + Math.PI),
  }

  const api = { box, proxyBox, clear, ramp, stairs, spawn, detail, symmetric, MAT, width, height, depth, ground }

  function finish(meta) {
    return { ...meta, world, spawns, ground, details }
  }

  return { ...api, finish, world }
}
