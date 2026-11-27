// Map "Foundry": Industriehalle unter freiem Himmel, 48 × 48 m, punktsymmetrisch.
//
//  N  ┌───────────────────────────────────────────────┐
//     │ Gebäude NW (2 Ebenen)  ═══Brücke═══  Container │
//     │                                      Yard NE   │
//     │ Korridor W        ┌──Core──┐         Korridor O│
//     │                   │ erhöht │                   │
//     │ Container         └────────┘                   │
//     │ Yard SW  ═══Brücke═══         Gebäude SO       │
//  S  └───────────────────────────────────────────────┘
//
// Ebenen: Boden 0 m, Core 2 m, Brücken/Decks 3 m, Container 2,5 m, Scharfschützennest 4,5 m.
// Höhenunterschiede sind so gewählt, dass jede Ebene per Treppe, Rampe oder Sprung (≤ 1 m) erreichbar ist.

export const foundry = {
  id: 'foundry',
  name: 'Foundry',
  description: 'Industriehof mit erhöhtem Kern, zwei Gebäuden, Brücken und Container-Yards.',
  size: { width: 48, height: 12, depth: 48 },
  sky: { top: 0x536f90, horizon: 0xd0b69f, ground: 0x4a4240, sunColor: 0xffdbab },
  sun: { x: -0.82, y: 0.39, z: 0.48 },
  build(b) {
    const { MAT } = b

    // ---------- Außenwände mit Leuchtband ----------
    b.box(0, 0, 0, 48, 8, 1, MAT.wall)
    b.box(0, 0, 47, 48, 8, 48, MAT.wall)
    b.box(0, 0, 0, 1, 8, 48, MAT.wall)
    b.box(47, 0, 0, 48, 8, 48, MAT.wall)
    b.box(0, 5, 0, 48, 5.5, 1, MAT.glowCyan)
    b.box(0, 5, 47, 48, 5.5, 48, MAT.glowCyan)
    b.box(0, 5, 0, 1, 5.5, 48, MAT.glowCyan)
    b.box(47, 5, 0, 48, 5.5, 48, MAT.glowCyan)

    // ---------- Core: erhöhte Plattform in der Mitte ----------
    b.box(18, 0, 18, 30, 2, 30, MAT.plate)
    b.box(18, 1, 18, 30, 1.5, 30, MAT.glowGold)
    b.box(18, 1.5, 18, 30, 2, 18.5, MAT.hazard)
    b.box(18, 1.5, 29.5, 30, 2, 30, MAT.hazard)
    b.box(18, 1.5, 18, 18.5, 2, 30, MAT.hazard)
    b.box(29.5, 1.5, 18, 30, 2, 30, MAT.hazard)
    b.box(23, 2, 23, 25, 5.5, 25, MAT.wall)
    b.box(23, 4.5, 23, 25, 5, 25, MAT.glowCyan)

    b.symmetric((s) => {
      // Rampe Nord / Süd (18°, 2 m Höhe auf 6 m)
      s.ramp(22, 12, 26, 18, 0, '+z', 3, MAT.plate)
      // Treppe West / Ost
      s.stairs(14, 22, 18, 26, 0, '+x', 4, 0.5, 1, MAT.steel)
      // Halbhohe Deckung oben auf dem Core
      s.box(19, 2, 20, 20, 3, 23, MAT.steel)
      s.box(25, 2, 19, 27, 3, 20, MAT.steel)

      // ---------- Gebäude NW / SO ----------
      s.box(1, 0, 1, 13, 4, 13, MAT.wall)
      s.box(1, 3.5, 12.5, 13, 4, 13, MAT.glowGold) // Leuchtkante der Brüstung
      s.box(12.5, 3.5, 1, 13, 4, 13, MAT.glowGold)
      s.clear(1.5, 0, 1.5, 12.5, 2.5, 12.5) // Erdgeschoss
      s.box(1.5, -0.5, 1.5, 12.5, 0, 12.5, MAT.tile)
      s.box(1.5, 2.5, 1.5, 12.5, 3, 12.5, MAT.plate) // Decke = Deck oben
      s.clear(1.5, 3, 1.5, 12.5, 4, 12.5) // offenes Deck mit 1 m Brüstung
      // Rampe innen vom Erdgeschoss aufs Deck
      s.ramp(1.5, 3.5, 3.5, 9.5, 0, '-z', 2, MAT.steel)
      s.clear(1.5, 2.5, 3.5, 3.5, 3, 9.5)
      // Türen, Fenster, Durchgang zur Brücke
      s.clear(7, 0, 12.5, 9.5, 2.2, 13)
      s.clear(12.5, 0, 5.5, 13, 2.2, 7.5)
      s.clear(12.5, 1, 3, 13, 1.8, 5)
      s.clear(3, 1, 12.5, 5, 1.8, 13)
      s.clear(12.5, 3, 8, 13, 4, 10)
      s.clear(5, 3, 12.5, 7, 4, 13) // Lücke in der Brüstung zum Runterspringen
      // Kisten im Erdgeschoss
      s.box(9, 0, 1.5, 11, 1, 3, MAT.crate)
      s.box(9.5, 1, 1.5, 10.5, 2, 2.5, MAT.crate)
      s.box(5, 0, 9.5, 6.5, 1, 11, MAT.crate)

      // ---------- Brücke vom Gebäude-Deck zum Container ----------
      s.box(13, 2.5, 8, 33, 3, 10, MAT.plate)
      s.box(13, 2.5, 8, 33, 3, 8.5, MAT.hazard)
      s.box(13, 2.5, 9.5, 33, 3, 10, MAT.hazard)
      // Stützen unter der Brücke
      s.box(20, 0, 8, 20.5, 2.5, 8.5, MAT.steel)
      s.box(20, 0, 9.5, 20.5, 2.5, 10, MAT.steel)
      // Kistentreppe vom Boden auf die Brücke
      s.box(28.5, 0, 10, 30, 2, 11.5, MAT.crate)
      s.box(28.5, 0, 11.5, 30, 1, 13, MAT.crate)

      // ---------- Container-Yard NE / SW ----------
      s.box(33, 0, 6.5, 39, 2.5, 11.5, MAT.containerBlue)
      s.box(41, 0, 2, 46, 2.5, 8, MAT.containerGold)
      s.box(42, 2.5, 2, 46, 4.5, 5, MAT.containerRed) // Scharfschützennest
      // Aufstieg: Kisten 1 m → 2 m → Container 2,5 m → Kiste 3,5 m → Nest 4,5 m
      s.box(38, 0, 2, 39.5, 1, 3.5, MAT.crate)
      s.box(39.5, 0, 2, 41, 2, 3.5, MAT.crate)
      s.box(42, 2.5, 5, 43.5, 3.5, 6.5, MAT.crate)
      // Aufstieg auf den blauen Container von Süden
      s.box(34, 0, 12.5, 35.5, 1, 14, MAT.crate)
      s.box(34, 0, 11.5, 35.5, 2, 12.5, MAT.crate)
      // Deckung im Yard
      s.box(43, 0, 11, 46, 1, 12.5, MAT.crate)
      s.box(44.5, 1, 11, 46, 2, 12.5, MAT.crate)
      s.box(30.5, 0, 14, 33.5, 1, 14.5, MAT.steel)

      // ---------- Korridor West / Ost ----------
      s.box(1, 0, 17, 6, 3, 31, MAT.wall)
      s.clear(1, 0, 17, 5.5, 2.5, 31)
      s.box(1, -0.5, 17, 5.5, 0, 31, MAT.tile)
      s.box(3, 2.5, 17, 3.5, 3, 31, MAT.glowCyan)
      s.clear(5.5, 0, 23, 6, 2.2, 25)
      s.clear(5.5, 1, 19, 6, 1.8, 21)
      s.clear(5.5, 1, 27, 6, 1.8, 29)

      // ---------- Freifläche ----------
      s.box(9, 0, 20, 10.5, 5, 21.5, MAT.wall) // Säule
      s.box(9, 2, 20, 10.5, 2.5, 21.5, MAT.glowGold)
      s.box(8, 0, 27, 12, 1, 27.5, MAT.steel) // halbhohe Mauer
      s.box(15, 0, 15, 16.5, 1, 16.5, MAT.crate)
      s.box(16.5, 0, 15, 18, 2, 16.5, MAT.crate)
      s.box(16, 0, 12, 19, 1.5, 13.5, MAT.steel) // Generator
      s.box(16, 1, 12, 19, 1.5, 13.5, MAT.glowCyan)

      // ---------- Spawnpunkte ----------
      s.spawn(6, 0, 7)
      s.spawn(8.5, 3, 5)
      s.spawn(36, 2.5, 9)
      s.spawn(40, 0, 15.5)
      s.spawn(3.2, 0, 24)
      s.spawn(12, 0, 24)
    })
  },
  // Zusätzliche Punktlichter (ohne Schatten) für Innenräume, Positionen in Metern über dem Boden
  lights: [
    { x: 7, y: 2.1, z: 7, color: 0xffc98a, intensity: 6, distance: 9 },
    { x: 41, y: 2.1, z: 41, color: 0xffc98a, intensity: 6, distance: 9 },
    { x: 3.2, y: 2.1, z: 24, color: 0x7fe8ff, intensity: 4, distance: 8 },
    { x: 44.8, y: 2.1, z: 24, color: 0x7fe8ff, intensity: 4, distance: 8 },
  ],
}
