// Map "Maple Street": Vorstadt-Kreuzung im Sonnenschein, 60 × 60 m, punktsymmetrisch.
//
//  N ┌────────────────────────┬────┬────────────────────────┐
//    │ Garten · Schuppen      │    │  Bungalow + Garage     │
//    │  ZWEISTÖCKIGES HAUS    │ S  │  Vorgarten             │
//    │  Vorgarten · Einfahrt  │ t  │                        │
//    ├────────────────────────┘ r  └────────────────────────┤
//    │  Autos     ═══  Straße  (Park mit Brunnen)  ═══ Van  │
//    ├────────────────────────┐ a  ┌────────────────────────┤
//    │  Vorgarten             │ ß  │  Einfahrt · Vorgarten  │
//    │  Bungalow + Garage     │ e  │  ZWEISTÖCKIGES HAUS    │
//    │  Garten · Pool         │    │  Schuppen · Garten     │
//  S └────────────────────────┴────┴────────────────────────┘
//
// Höhen: Straße/Gärten 0 · Garagendach 2 · Bungalowdach 3 · Obergeschoss 3,5 (Fenster als Scharfschützenplatz).
// Alle Ebenen über Treppe, Dächer oder Sprünge ≤ 1 m erreichbar.

import { bench, fence, flowerBed, frontWindows, mailbox, mapleTree, patio, streetlamp } from './mapleProps.js'

export const maple = {
  id: 'maple',
  name: 'Maple Street',
  description: 'Vorstadt im Frühherbst mit Ahornalleen, blühenden Vorgärten und einem Brunnen an der Kreuzung.',
  size: { width: 60, height: 14, depth: 60, voxelSize: 0.25 },
  floor: 'grass',
  sky: { top: 0x5889b9, horizon: 0xf3d7b1, ground: 0x746954, sunColor: 0xffdfaf },
  sun: { x: 0.86, y: 0.32, z: -0.46 },
  build(b) {
    const { MAT } = b

    // ---------- Grundstücksgrenze: hohe Hecke rundum ----------
    b.box(0, 0, 0, 60, 5, 1, MAT.hedge)
    b.box(0, 0, 59, 60, 5, 60, MAT.hedge)
    b.box(0, 0, 0, 1, 5, 60, MAT.hedge)
    b.box(59, 0, 0, 60, 5, 60, MAT.hedge)

    // ---------- Straßen: Kreuzung mit Gehwegen ----------
    b.box(0, -0.5, 24, 60, 0, 26, MAT.sidewalk)
    b.box(0, -0.5, 34, 60, 0, 36, MAT.sidewalk)
    b.box(24, -0.5, 0, 26, 0, 60, MAT.sidewalk)
    b.box(34, -0.5, 0, 36, 0, 60, MAT.sidewalk)
    b.box(0, -0.5, 26, 60, 0, 34, MAT.asphalt)
    b.box(26, -0.5, 0, 34, 0, 60, MAT.asphalt)
    // Mittellinien (gestrichelt) und Zebrastreifen
    for (let x = 2; x < 58; x += 4) {
      if (x > 20 && x < 38) continue
      b.box(x, -0.25, 29.75, x + 2, 0, 30, MAT.roadLine)
      b.box(29.75, -0.25, x, 30, 0, x + 2, MAT.roadLine)
    }
    for (let i = 26.5; i < 33.5; i += 1.5) {
      b.box(21.5, -0.5, i, 23.5, 0, i + 0.5, MAT.roadLine)
      b.box(36.5, -0.5, i, 38.5, 0, i + 0.5, MAT.roadLine)
      b.box(i, -0.5, 21.5, i + 0.5, 0, 23.5, MAT.roadLine)
      b.box(i, -0.5, 36.5, i + 0.5, 0, 38.5, MAT.roadLine)
    }

    // ---------- Park mit Brunnen in der Kreuzung ----------
    b.box(27.5, 0, 27.5, 32.5, 0.5, 32.5, MAT.sidewalk)
    b.box(28, 0, 28, 32, 0.5, 32, MAT.grass)
    b.proxyBox(28.75, .5, 28.75, 31.25, 1, 31.25, MAT.stone)
    for (const x of [28.75, 31]) for (const z of [28.75, 31]) b.clear(x, .5, z, x + .25, 1, z + .25)
    b.proxyBox(29, .75, 29, 31, 1, 31, MAT.water)
    b.proxyBox(29.75, 1, 29.75, 30.25, 1.75, 30.25, MAT.stone)
    b.proxyBox(29.25, 1.75, 29.25, 30.75, 2, 30.75, MAT.stone)
    b.proxyBox(29.5, 2, 29.5, 30.5, 2.25, 30.5, MAT.water)
    b.detail('basin', 30, .5, 30, 2.5, 2.5)
    b.detail('fountain', 30, 2.25, 30, 1, 1)

    // ---------- Bausteine ----------
    // Auto 4,5 × 2 m, Achse 'x' oder 'z'
    const car = (s, x, z, axis, paint) => {
      s.detail('car', x + (axis === 'x' ? 2.25 : 1), 0, z + (axis === 'x' ? 1 : 2.25), 4.5, 2, axis === 'x' ? 0 : -Math.PI / 2, paint)
      const B = (a0, y0, b0, a1, y1, b1, m) => (axis === 'x' ? s.proxyBox(x + a0, y0, z + b0, x + a1, y1, z + b1, m) : s.proxyBox(x + b0, y0, z + a0, x + b1, y1, z + a1, m))
      B(0.5, 0, 0, 1.5, 0.5, 2, MAT.tire)
      B(3, 0, 0, 4, 0.5, 2, MAT.tire)
      B(0, .5, 0, 4.5, 1.25, 2, paint)
      B(.25, 1.25, .25, 4.25, 1.5, 1.75, paint)
      B(1, 1.5, .25, 3.5, 1.75, 1.75, MAT.glass)
      B(1.25, 1.75, .25, 3.25, 2, 1.75, MAT.glass)
      B(1.5, 2, .25, 3, 2.25, 1.75, paint)
      B(2.25, 1.5, .25, 2.5, 2, 1.75, paint)
      for (const lateral of [0, 1.75]) {
        for (const wheel of [.5, 3]) {
          B(wheel, .25, lateral, wheel + 1, .75, lateral + .25, MAT.tire)
          B(wheel + .25, .25, lateral, wheel + .75, .5, lateral + .25, MAT.stone)
        }
        B(0, 1, lateral, .25, 1.25, lateral + .25, MAT.lamp)
        B(4.25, 1, lateral, 4.5, 1.25, lateral + .25, MAT.mapleRust)
      }
      B(0, .5, .5, .25, .75, 1.5, MAT.steel)
      B(4.25, .75, .75, 4.5, 1, 1.25, MAT.picket)
    }
    // Lieferwagen 6 × 2,5 m
    const van = (s, x, z, paint) => {
      s.detail('van', x + 3, 0, z + 1.25, 6, 2.5, 0, paint)
      s.proxyBox(x + 0.5, 0, z, x + 1.5, 0.5, z + 2.5, MAT.tire)
      s.proxyBox(x + 4.5, 0, z, x + 5.5, 0.5, z + 2.5, MAT.tire)
      s.proxyBox(x, .5, z, x + 6, 1.5, z + 2.5, paint)
      s.proxyBox(x, 1.5, z, x + 4.25, 2.75, z + 2.5, paint)
      s.proxyBox(x, 2.75, z + .25, x + 4.25, 3, z + 2.25, MAT.picket)
      s.proxyBox(x + 4.25, 1.5, z + .25, x + 5.5, 2.25, z + 2.25, MAT.glass)
      s.proxyBox(x + 4.25, 2.25, z + .25, x + 5.25, 2.5, z + 2.25, paint)
      s.proxyBox(x + 5.75, .5, z + .25, x + 6, .75, z + 2.25, MAT.steel)
      s.proxyBox(x, .75, z + 1, x + .25, 1, z + 1.5, MAT.picket)
      s.proxyBox(x, 1.25, z + 1.25, x + .25, 2.75, z + 1.5, MAT.steel)
      for (const edge of [z, z + 2.25]) {
        s.proxyBox(x + 4, 1.5, edge, x + 5, 2.25, edge + .25, MAT.glass)
        s.proxyBox(x + .5, 1.25, edge, x + 3.75, 1.5, edge + .25, MAT.canvas)
        s.proxyBox(x + 5.75, 1, edge, x + 6, 1.25, edge + .25, MAT.lamp)
      }
    }

    b.symmetric((s, side) => {
      const houseWall = side ? MAT.sidingBlue : MAT.sidingMint
      const bungalowWall = side ? MAT.sidingCream : MAT.sidingSalmon
      const roof = side ? MAT.roofGrey : MAT.roofRed

      // ================= Zweistöckiges Haus (Grundstück NW) =================
      s.box(5, 0, 7, 17, 0.5, 17, MAT.sidewalk) // Sockel
      s.box(5, 0.5, 7, 17, 6, 17, houseWall)
      s.clear(5.5, 0, 7.5, 16.5, 3, 16.5) // Erdgeschoss
      s.box(5.5, -0.5, 7.5, 16.5, 0, 16.5, MAT.wood)
      s.box(5.5, 3, 7.5, 16.5, 3.5, 16.5, MAT.wood) // Decke = Boden oben (3,5 m)
      s.clear(5.5, 3.5, 7.5, 16.5, 6, 16.5) // Obergeschoss
      // Treppe an der Westwand
      s.ramp(5.5, 8.5, 7.5, 15.5, 0, '-z', 2, MAT.wood)
      s.clear(5.5, 3, 8.5, 7.5, 3.5, 15.5)
      s.box(7.5, 3.5, 9.5, 8, 4.5, 15.5, MAT.picket) // Geländer oben
      // Zwischenwände mit Türen
      s.box(11, 0, 7.5, 11.5, 3, 16.5, houseWall)
      s.clear(11, 0, 11, 11.5, 2.2, 13)
      s.box(11, 3.5, 7.5, 11.5, 6, 16.5, houseWall)
      s.clear(11, 3.5, 11, 11.5, 5.7, 13)
      // Außentüren und Fenster (Fensterrahmen weiß)
      s.clear(13, 0, 16.5, 15, 2.2, 17) // Haustür Süd
      s.clear(8.5, 0, 7, 10, 2.2, 7.5) // Hintertür Nord
      s.clear(16.5, 0, 10, 17, 2.2, 11.5) // Seitentür Ost
      s.box(6.5, 0.5, 16.5, 10.5, 2.5, 17, MAT.picket)
      s.clear(7, 1, 16.5, 10, 2, 17)
      s.clear(16.5, 1, 13, 17, 2, 15.5)
      s.clear(12.5, 1, 7, 15.5, 2, 7.5)
      s.box(6.5, 4, 16.5, 10.5, 6, 17, MAT.picket)
      s.clear(7, 4.5, 16.5, 10, 5.5, 17) // Fenster oben Süd (Blick auf die Straße)
      s.box(12.5, 4, 16.5, 16.5, 6, 17, MAT.picket)
      s.clear(13, 4.5, 16.5, 16, 5.5, 17)
      s.clear(16.5, 4.5, 9, 17, 5.5, 12) // Fenster oben Ost
      s.clear(12, 4.5, 7, 15, 5.5, 7.5) // Fenster oben Nord
      // Satteldach (unbegehbar hoch), First über der Mitte
      s.ramp(4.5, 6.5, 17.5, 12, 6, '+z', 2, roof, 6)
      s.ramp(4.5, 12, 17.5, 17.5, 6, '-z', 2, roof, 6)
      s.proxyBox(14, 6, 9, 15, 9.5, 10, MAT.sidewalk) // Schornstein
      // Veranda mit Dach
      s.box(12, -0.5, 17, 16, 0, 19, MAT.wood)
      s.proxyBox(12, 2.5, 17, 16, 3, 19, roof)
      s.proxyBox(12, 0, 18.5, 12.5, 2.5, 19, MAT.picket)
      s.proxyBox(15.5, 0, 18.5, 16, 2.5, 19, MAT.picket)
      s.box(13, -0.5, 19, 15, 0, 24, MAT.sidewalk) // Weg zur Straße
      // Vorgarten, Einfahrt mit Auto
      fence(s, 1, 22.5, 11)
      s.box(18.5, -0.5, 13, 23, 0, 24, MAT.sidewalk)
      car(s, 19.5, 16.5, 'z', side ? MAT.carYellow : MAT.carRed)
      mapleTree(s, 3, 19.5, 3.5, !side)
      frontWindows(s)
      mailbox(s, 12, 22.5, side ? MAT.carBlue : MAT.enamel)
      flowerBed(s, 5.75, 0, 21.5, 5.25, .75, side ? 'salvia' : 'daisy')
      flowerBed(s, 15.75, 0, 20, 1.75, .75, 'geranium', true)
      flowerBed(s, 18, 0, 8, .75, 3.25, 'grass')
      // Sideboard und Bücher im Obergeschoss, Küchenzeile an der Rückwand.
      s.box(12, 0, 7.5, 16, 1, 8.25, MAT.wood)
      s.box(12, 1, 7.5, 16, 1.25, 8.25, MAT.stone)
      s.box(13, 1, 7.5, 14, 1.25, 8, MAT.steel)
      s.box(12, 3.5, 7.5, 15, 4.25, 8.25, MAT.wood)
      for (let i = 0; i < 6; i++) s.box(12.25 + i * .25, 4.25, 7.5, 12.5 + i * .25, 4.75 + (i % 2) * .25, 8, [MAT.enamel, MAT.clay, MAT.canvas][i % 3])
      s.box(23.5, 0, 1, 24, 1, 12, MAT.hedge) // niedrige Hecke zum Gehweg
      // Garten hinten: Schuppen (begehbar über die Mülltonne), Baum
      s.box(18, 0, 2, 22, 1.5, 6, MAT.wood)
      s.box(18, 1.5, 2, 22, 2, 6, roof)
      s.detail('wheelieBin', 17.5, 0, 5, 1, 1)
      s.proxyBox(17, 0, 4.5, 18, 1, 5.5, MAT.tire) // Mülltonne
      mapleTree(s, 3, 3.25, 4.25, !!side)
      fence(s, 1, 6.5, 3)

      // ================= Bungalow mit Garage (Grundstück SW) =================
      s.box(4, 0, 40, 16, 0.5, 50, MAT.sidewalk)
      s.box(4, 0.5, 40, 16, 2.5, 50, bungalowWall)
      s.clear(4.5, 0, 40.5, 15.5, 2.5, 49.5)
      s.box(4.5, -0.5, 40.5, 15.5, 0, 49.5, MAT.wood)
      s.box(3.5, 2.5, 39.5, 16.5, 3, 50.5, roof) // Flachdach (3 m), begehbar
      s.box(10, 0, 40.5, 10.5, 2.5, 49.5, bungalowWall)
      s.clear(10, 0, 44, 10.5, 2.2, 46)
      s.clear(7, 0, 40, 9, 2.2, 40.5) // Haustür Nord
      s.clear(12, 0, 49.5, 14, 2.2, 50) // Hintertür Süd
      s.clear(15.5, 0, 46, 16, 2.2, 48) // Tür zur Garage hin
      s.box(10.5, 0.5, 40, 14.5, 2.5, 40.5, MAT.picket)
      s.clear(11, 1, 40, 14, 2, 40.5)
      s.clear(5, 1, 40, 6.5, 2, 40.5)
      s.clear(6, 1, 49.5, 9, 2, 50)
      s.clear(4, 1, 43, 4.5, 2, 47)
      // Garage (Dach 2 m) – Aufstieg über die Klimaanlage (1 m), weiter aufs Bungalowdach (3 m)
      s.box(16, 0, 41, 21, 1.5, 48, bungalowWall)
      s.box(16, 1.5, 41, 21, 2, 48, roof)
      s.box(16.5, 0, 41, 20.5, 1.5, 41.5, MAT.picket) // Garagentor
      s.proxyBox(21, 0, 45, 22, 1, 46.5, MAT.steel) // Klimaanlage
      s.box(16.5, -0.5, 36, 20.5, 0, 41, MAT.sidewalk) // Einfahrt
      // Vorgarten
      fence(s, 1, 37, 5)
      fence(s, 10, 37, 5)
      mapleTree(s, 2.75, 39.25, 3.25, !!side)
      flowerBed(s, 10.75, 0, 38, 3.75, .75, 'salvia')
      flowerBed(s, 4.5, 0, 38.75, 1.25, .75, 'geranium', true)
      mailbox(s, 9.75, 37, side ? MAT.enamel : MAT.carRed)
      s.box(3.75, 2.25, 39.5, 16.5, 2.5, 39.75, MAT.picket)
      s.box(11, .75, 39.5, 14, 1, 40, MAT.picket)
      bench(s, 5.25, 0, 48.5, 3)
      for (const x of [17, 18, 19, 20]) s.box(x, 1.25, 41, x + .5, 1.5, 41.25, MAT.glass)
      // Garten: Pool (Wasser 0,5 m tief), Gartentisch, Baum
      s.box(5, 0, 52, 14, 1, 57, MAT.picket)
      s.clear(5.5, 0, 52.5, 13.5, 1, 56.5)
      s.box(5.5, -0.5, 52.5, 13.5, 0, 56.5, MAT.water)
      patio(s)
      mapleTree(s, 20, 55, 3.5, !side)
      flowerBed(s, 4, 0, 52.5, .75, 3.5, 'grass')
      flowerBed(s, 7, 0, 57.5, 4, .75, 'daisy')
      s.box(23.5, 0, 48, 24, 1, 59, MAT.hedge)

      // ================= Straße: geparkte Autos, Lieferwagen, Laternen =================
      car(s, 8, 26.5, 'x', side ? MAT.carBlue : MAT.carYellow)
      car(s, 26.5, 40, 'z', side ? MAT.carRed : MAT.carBlue)
      van(s, 13, 31.5, side ? MAT.carBlue : MAT.carRed)
      streetlamp(s, 24.5, 24.5)
      streetlamp(s, 24.5, 35)
      s.detail('streetSign', 24.625, 3, 24.625, 1.6, .4)
      flowerBed(s, 28, .5, 31.5, 2.5, .5, 'geranium')
      // Bauminseln säumen die Straßenenden und geben der Kreuzung eine Silhouette.
      for (const [x, z, h] of [[6, 24.5, 3.25], [24.5, 7, 3.75], [3, 35.25, 4]]) {
        s.box(x - .5, -.25, z - .5, x + .75, 0, z + .75, MAT.soil)
        mapleTree(s, x, z, h, z === 7 ? !!side : !side)
        s.detail('fallenLeaves', x, .012, z, 3, 2.5)
      }
      // Entlang der Grundstücksgrenze geht die geschnittene Hecke in Baumgruppen über.
      mapleTree(s, 2.5, 12.5, 5, false)
      mapleTree(s, 13.5, 2, 4.5, !!side)
      for (let z = 3; z < 57; z += 4) {
        s.box(1, .25, z, 1.25, 4.75 + (z % 3) * .25, z + 2.25, MAT.hedge)
        s.box(z, 4.75, 0, z + 2.75, 5.25 + (z % 3) * .25, 1, MAT.hedge)
      }
      for (const x of [3, 19]) {
        s.box(x, 0, 25.25, x + .25, 6.5, 25.5, MAT.trunk)
        s.box(x, 5.75, 24.5, x + .25, 6, 26.25, MAT.wood)
        for (const z of [24.5, 25.25, 26]) s.box(x, 6, z, x + .25, 6.25, z + .25, MAT.stone)
      }
      s.detail('overheadLines', 11.125, 6.25, 25.375, 16, 1.5)
      for (const [x, z] of [[22.5, 18.5], [3.25, 50.75], [21.5, 9.25], [15.25, 53.25]]) {
        s.detail('shrub', x, 0, z, 1.1, .85)
        s.detail('grass', x + .75, 0, z + .5, .55, .65)
      }
      bench(s, 21, 0, 24, 2.25)
      // Hydrant mit Seitenstutzen und eingelassene Regenrinnen am Bordstein.
      s.detail('hydrant', 23.25, 0, 35, 1, .5)
      s.proxyBox(23, 0, 34.75, 23.5, 1, 35.25, MAT.carRed)
      s.proxyBox(22.75, .5, 34.75, 23.75, .75, 35.25, MAT.carRed)
      s.proxyBox(23, 1, 34.75, 23.5, 1.25, 35.25, MAT.canvas)
      for (const x of [6, 20, 39, 51]) {
        s.box(x, -.25, 26, x + 1.25, 0, 26.5, MAT.steel)
        for (let i = 0; i < 3; i++) s.box(x + .5 * i, -.25, 26, x + .5 * i + .25, 0, 26.5, MAT.tire)
      }

      s.detail('porch', 15.36, 1.91, 17, .31, .26)
      s.detail('porch', 9.35, 1.87, 40, .31, .26, Math.PI)
      for (const [x,y] of [[8.5,1], [8.5,4.5], [14.5,4.5]]) s.detail('shutters', x, y, 17.25, 4.5, .05)
      s.detail('garage', 18.5, 0, 41, 4, .05)
      s.detail('heatPump', 21.5, 0, 45.75, 1, 1.5)
      s.detail('shed', 20, 0, 6, 1.85, .08)
      s.detail('veranda', 14, 0, 17, 4.5, 2)
      s.detail('chimney', 14.5, 7.22, 9.5, 1, 1)
      for(const [x,rot] of [[17.51,Math.PI/2],[4.49,-Math.PI/2]]) s.detail('gable',x,6,12,11,2.7,rot)
      s.detail('bungalowEntry',8,0,40,2.7,1,Math.PI)
      for(const [x,z,w,h,rot] of [[11,17.50,13,6,0],[11,6.5,13,6,Math.PI],
        [10,39.50,13,2.68,Math.PI],[10,50.50,13,2.68,0],[18.5,41,5,1.75,Math.PI],
        [3.5,45,11,2.68,-Math.PI/2],[16.5,45,11,2.68,Math.PI/2]]) {
        s.detail('eaves',x,h,z,w,.25,rot)
      }
      for(const [x,z,h] of [[5,7,6],[17,7,6],[17,17,6],[5,17,6],
        [4,40,2.5],[16,40,2.5],[4,50,2.5],[16,50,2.5]]) s.detail('column',x,0,z,.24,h)
      for(const [x,y,z,w,rot] of [[8.5,1,17,3,0],[8.5,4.5,17,3,0],[14.5,4.5,17,3,0],
        [17,1,14.25,2.5,Math.PI/2],[17,4.5,10.5,3,Math.PI/2],[14,1,7,3,Math.PI],[13.5,4.5,7,3,Math.PI],
        [12.5,1,40,3,Math.PI],[5.75,1,40,1.5,Math.PI],[7.5,1,50,3,0],[4,1,45,4,-Math.PI/2]]) {
        s.detail('windowCase',x,y,z,w,1,rot)
      }
      for(const [x,z,y] of [[8.5,47,3],[19.75,46,2],[19.4,3.25,2]]) s.detail('roofVent',x,y,z,.84,.74)
      s.detail('stair',6.5,0,12,2,7)
      for(const y of [0,3.5]) {
        s.detail('floorboards',14,y,12,5,9)
        s.detail('floorboards',9.25,y,12,3.5,9)
      }
      s.detail('floorboards',10,0,45,11,9)
      s.detail('floorboards',14,0,18,4,2)
      s.detail('kitchen', 14, 0, 8.25, 4, .75)
      s.detail('framedPrint', 11.5, 5.07, 14.4, 1, .1, Math.PI / 2)
      s.detail('framedPrint', 10, 1.58, 42.3, 1, .1, -Math.PI / 2)
      s.detail('pool', 10.9, 0, 56.45, .85, .34)
      for (const x of [6, 20, 39, 51]) s.detail('drain', x+.625, 0, 26.25, 1.25, .5)
      for (const x of [12.5, 47.5]) {
        s.detail('pavement', x, 0, 25, 23, 2)
        s.detail('pavement', 25, 0, x, 23, 2, Math.PI / 2)
      }

      // ---------- Spawnpunkte ----------
      s.spawn(9, 0, 11)
      s.spawn(14, 3.5, 12)
      s.spawn(12, 0, 3)
      s.spawn(7, 0, 45)
      s.spawn(16, 0, 57.5)
      s.spawn(7, 0, 20)
    })
  },
  lights: [
    { x: 11, y: 2.5, z: 12, color: 0xffd9a8, intensity: 5, distance: 10 },
    { x: 49, y: 2.5, z: 48, color: 0xffd9a8, intensity: 5, distance: 10 },
    { x: 14, y: 5.4, z: 12, color: 0xffd9a8, intensity: 4, distance: 8 },
    { x: 46, y: 5.4, z: 48, color: 0xffd9a8, intensity: 4, distance: 8 },
    { x: 10, y: 2.1, z: 45, color: 0xffd9a8, intensity: 4, distance: 9 },
    { x: 50, y: 2.1, z: 15, color: 0xffd9a8, intensity: 4, distance: 9 },
  ],
}
