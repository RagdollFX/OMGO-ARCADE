// Map "Outpost": militärischer Stützpunkt, 72 × 72 m, punktsymmetrisch (rote Basis NW, blaue Basis SO).
//
//  N ┌──────────────────────────────────────────────────────────┐
//    │ ROTES HQ ═Treppe═ Wachturm   ════ überdachter Gang ════  │
//    │ (2 Ebenen)                                    Container  │
//    │   ║ Brücke        Flagge                                 │
//    │ Container                                   Plattform O  │
//    │ Plattform W          ┌─BUNKER─┐                          │
//    │                      │ Dach   │                          │
//    │  Container           └────────┘          ║ Brücke        │
//    │                                    Wachturm ═ BLAUES HQ  │
//  S └──────────────────────────────────────────────────────────┘
//
// Höhen: Boden 0 · Bunkerdach 2,5 · Container 2,5 · HQ-Deck 3,5 · Containerstapel 5 · Wachturm 6.
// Jede Ebene ist über Rampen, Treppen oder Sprünge ≤ 1 m erreichbar (Bots nutzen dieselben Wege).

export const outpost = {
  id: 'outpost',
  name: 'Outpost',
  description: 'Großer Stützpunkt: zwei Hauptquartiere, Wachtürme, Bunker in der Mitte, Container-Stapel.',
  size: { width: 72, height: 12, depth: 72 },
  sky: { top: 0x526ea5, horizon: 0xe8b69c, ground: 0x4d4247, sunColor: 0xffcea1 },
  sun: { x: 0.59, y: 0.27, z: -0.76 },
  build(b) {
    const { MAT } = b

    // ---------- Außenmauer mit Leuchtband ----------
    b.box(0, 0, 0, 72, 8, 1, MAT.wall)
    b.box(0, 0, 71, 72, 8, 72, MAT.wall)
    b.box(0, 0, 0, 1, 8, 72, MAT.wall)
    b.box(71, 0, 0, 72, 8, 72, MAT.wall)
    b.box(0, 5, 0, 72, 5.5, 1, MAT.glowCyan)
    b.box(0, 5, 71, 72, 5.5, 72, MAT.glowCyan)
    b.box(0, 5, 0, 1, 5.5, 72, MAT.glowCyan)
    b.box(71, 5, 0, 72, 5.5, 72, MAT.glowCyan)

    // ---------- Bunker in der Mitte ----------
    b.box(30, 0, 30, 42, 2.5, 42, MAT.wall)
    b.box(30, 2, 30, 42, 2.5, 42, MAT.hazard)
    b.box(30.5, 2, 30.5, 41.5, 2.5, 41.5, MAT.plate)
    b.clear(31, 0, 31, 41, 2, 41)
    b.box(31, -0.5, 31, 41, 0, 41, MAT.tile)
    b.box(35.5, 0, 35.5, 36.5, 2, 36.5, MAT.steel)
    b.box(35.5, 1, 35.5, 36.5, 1.5, 36.5, MAT.glowGold)
    // Antennenmast mit Schüssel auf dem Dach
    b.box(35.5, 2.5, 35.5, 36.5, 4.5, 36.5, MAT.steel)
    b.box(34.5, 4.5, 35, 37.5, 5, 37, MAT.plate)

    b.symmetric((s, side) => {
      const team = side ? MAT.containerBlue : MAT.containerRed
      const glow = side ? MAT.glowCyan : MAT.glowGold

      // ---------- Bunker: Rampen aufs Dach, Türen, Deckung oben ----------
      s.ramp(34, 22.5, 38, 30, 0, '+z', 3, MAT.plate)
      s.clear(31.5, 0, 30, 33.5, 2, 31) // Tür Nord (neben der Rampe)
      s.clear(30, 0, 38.5, 31, 2, 40.5) // Tür West
      s.box(31, 2.5, 33, 32, 3.5, 36, MAT.steel)

      // ---------- Hauptquartier (2 Ebenen) ----------
      s.box(3, 0, 3, 21, 4.5, 17, MAT.wall)
      s.box(3, 2, 3, 21, 2.5, 17, team) // Teamfarbe als Band
      s.box(3, 4, 3, 21, 4.5, 17, glow) // leuchtende Brüstungskante
      s.clear(3.5, 0, 3.5, 20.5, 3, 16.5) // Erdgeschoss
      s.box(3.5, -0.5, 3.5, 20.5, 0, 16.5, MAT.tile)
      s.box(3.5, 3, 3.5, 20.5, 3.5, 16.5, MAT.plate) // Decke = Deck auf 3,5 m
      s.clear(3.5, 3.5, 3.5, 20.5, 4.5, 16.5)
      // Rampe innen aufs Deck
      s.ramp(4, 6, 6, 13, 0, '-z', 2, MAT.steel)
      s.clear(4, 3, 6, 6, 3.5, 13)
      // Türen und Fenster
      s.clear(10, 0, 16.5, 13, 2.5, 17)
      s.clear(20.5, 0, 9, 21, 2.5, 12)
      s.clear(20.5, 1, 4.5, 21, 2, 7)
      s.clear(5, 1, 16.5, 8, 2, 17)
      s.clear(15, 1, 16.5, 18, 2, 17)
      // Lücken in der Brüstung: Treppe zum Turm, Brücke, Absprung
      s.clear(20.5, 3.5, 4.5, 21, 4.5, 7.5)
      s.clear(14, 3.5, 16.5, 16, 4.5, 17)
      s.clear(7, 3.5, 16.5, 9, 4.5, 17)
      // Kisten im Erdgeschoss
      s.box(16, 0, 4, 18, 1, 6, MAT.crate)
      s.box(16.5, 1, 4, 17.5, 2, 5, MAT.crate)
      s.box(8, 0, 12, 10, 1, 14, MAT.crate)

      // ---------- Wachturm (6 m) mit Treppe vom HQ-Deck ----------
      s.stairs(21, 4.5, 26, 7.5, 3.5, '+x', 5, 0.5, 1, MAT.steel)
      s.box(26, 5.5, 3.5, 30, 6, 8.5, MAT.plate)
      s.box(26, 0, 3.5, 26.5, 5.5, 4, MAT.steel)
      s.box(29.5, 0, 3.5, 30, 5.5, 4, MAT.steel)
      s.box(26, 0, 8, 26.5, 5.5, 8.5, MAT.steel)
      s.box(29.5, 0, 8, 30, 5.5, 8.5, MAT.steel)
      s.box(26.5, 6, 3.5, 30, 7, 4, MAT.steel) // Brüstung Nord
      s.box(29.5, 6, 4, 30, 7, 8.5, MAT.steel) // Brüstung Ost
      s.box(27, 6, 8, 30, 6.5, 8.5, MAT.steel) // halbhohe Brüstung Süd
      s.box(28, 7, 3.5, 29, 7.5, 4, glow) // Scheinwerfer

      // ---------- Flagge vor dem HQ ----------
      s.box(11, 0, 20, 11.5, 7, 20.5, MAT.steel)
      s.box(11.5, 5, 20, 14, 7, 20.5, team)

      // ---------- Brücke vom HQ-Deck auf den Container ----------
      s.box(14, 3, 17, 16, 3.5, 26, MAT.plate)
      s.box(14, 3, 17, 14.5, 3.5, 26, MAT.hazard)
      s.box(15.5, 3, 17, 16, 3.5, 26, MAT.hazard)
      s.box(14, 0, 21, 14.5, 3, 21.5, MAT.steel)
      s.box(15.5, 0, 21, 16, 3, 21.5, MAT.steel)
      s.box(11, 0, 26, 18, 2.5, 30.5, MAT.containerGold)

      // ---------- Containerstapel West (5 m) ----------
      s.box(3, 0, 28, 8, 2.5, 34, team)
      s.box(3, 2.5, 28, 6, 5, 34, MAT.containerGold)
      // Aufstieg: Kiste 1 m → 2 m → Container 2,5 m → Kiste 3,5 m → Kiste 4 m → Stapel 5 m
      s.box(8, 0, 31, 9.5, 1, 32.5, MAT.crate)
      s.box(8, 0, 29.5, 9.5, 2, 31, MAT.crate)
      s.box(6, 2.5, 32, 7, 3.5, 33.5, MAT.crate)
      s.box(6, 2.5, 30.5, 7, 4, 32, MAT.crate)

      // ---------- Erhöhte Plattform an der Westseite (2 m) ----------
      s.box(1, 0, 38, 8, 2, 47, MAT.plate)
      s.box(7.5, 1.5, 38, 8, 2, 47, MAT.hazard)
      s.ramp(8, 40, 14, 44, 0, '-x', 3, MAT.plate)
      s.box(2, 2, 40, 3, 3, 45, MAT.steel)

      // ---------- Überdachter Gang an der Nordmauer ----------
      s.box(32, 0, 1, 48, 3, 6, MAT.wall)
      s.clear(32, 0, 1, 48, 2.5, 5.5)
      s.box(32, -0.5, 1, 48, 0, 5.5, MAT.tile)
      s.box(32, 2.5, 3, 48, 3, 3.5, MAT.glowCyan)
      s.clear(35, 1, 5.5, 38, 2, 6)
      s.clear(42, 1, 5.5, 45, 2, 6)
      s.clear(39, 0, 5.5, 41, 2.2, 6)
      // Kisten am Ende: auf das Dach des Gangs (3 m)
      s.box(48, 0, 4.5, 49.5, 1, 6, MAT.crate)
      s.box(48, 0, 3, 49.5, 2, 4.5, MAT.crate)

      // ---------- Container Nordost ----------
      s.box(52, 0, 8, 58, 2.5, 13, MAT.containerGold)
      s.box(60, 0, 3, 65, 2.5, 9, team)
      s.box(58.5, 0, 9.5, 60, 1, 11, MAT.crate)

      // ---------- Deckung im Hof ----------
      s.box(22, 0, 20, 26, 1, 20.5, MAT.steel)
      s.box(26, 0, 14, 26.5, 1, 18, MAT.steel)
      s.box(26, 0, 24, 31, 2, 26.5, MAT.steel) // Generator
      s.box(26, 1.5, 24, 31, 2, 26.5, glow)
      s.box(18, 0, 35, 23, 1, 35.5, MAT.wall) // Betonsperre
      s.box(22, 0, 9, 24, 1, 11, MAT.crate)
      s.box(22.5, 1, 9.5, 23.5, 2, 10.5, MAT.crate)
      s.box(40, 0, 14, 41, 5, 15, MAT.wall) // Säule
      s.box(40, 2, 14, 41, 2.5, 15, glow)
      s.box(44, 0, 22, 48, 1, 22.5, MAT.steel)
      s.box(15, 0, 50, 16, 5, 51, MAT.wall) // Säule Südwest
      s.box(15, 2, 50, 16, 2.5, 51, glow)
      s.box(22, 0, 44, 24, 1, 46, MAT.crate)

      // ---------- Spawnpunkte ----------
      s.spawn(12, 0, 9)
      s.spawn(14, 3.5, 8)
      s.spawn(24, 0, 13)
      s.spawn(40, 0, 3)
      s.spawn(4, 0, 22)
      s.spawn(19, 0, 23)
      s.spawn(10, 0, 55)
    })
  },
  lights: [
    { x: 12, y: 2.6, z: 10, color: 0xffc98a, intensity: 8, distance: 13 },
    { x: 60, y: 2.6, z: 62, color: 0xffc98a, intensity: 8, distance: 13 },
    { x: 40, y: 2.1, z: 3, color: 0x7fe8ff, intensity: 5, distance: 10 },
    { x: 32, y: 2.1, z: 69, color: 0x7fe8ff, intensity: 5, distance: 10 },
    { x: 36, y: 1.7, z: 36, color: 0xffd9a0, intensity: 6, distance: 9 },
  ],
}
