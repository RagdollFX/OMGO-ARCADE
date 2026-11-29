# OMGO ZOMBIES – Größere Karte, Horde-Druck und Element-Perksystem (Plan)

Stand: 29.11.2026 · Status: **Plan, Version 2 (Twin-Stick statt Survivors), noch nicht umgesetzt**

**Ziel:** OMGO Zombies bleibt ein Twin-Stick-Shooter. Man zielt selbst, lädt nach, wechselt Waffen und kämpft um Positionen.
Das Gefühl einer endlosen Horde kommt wie bei Boxhead und CoD Zombies aus **Dichte an Engstellen und ständigem Druck**,
nicht aus 300 Gegnern auf dem Bildschirm. Builds werden stark, weil Perks **an Waffen und Spieleraktionen** hängen und
sich multiplikativ verstärken.

**Was gegenüber Version 1 rausfliegt** (passt zu Auto-Shootern, nicht zu Twin-Stick):

- Spawn-Ring um den Spieler, Recycling abgehängter Gegner, Mindestanzahl mit sofortigem Nachfüllen
- 300+ Gegner gleichzeitig, Schwarm-Krabbler (winzige schnelle Ziele nerven beim Zielen)
- zeitbasierte Wellen ohne Pause
- passive Auto-Effekte (Feuerspur beim Laufen, automatische Module/Drohnen)
- globale Elemente für alle Waffen

| Datei (geplant) | Inhalt |
| --- | --- |
| [config.js](../src/components/arcade/games/omgo-zombies/config.js) | neue Werte: `ZONES`, `BREACH`, `ELEMENTS`, `REACTIONS`, `PROC`, `RARITY`, `ACTIVE_RELOAD`, `COMBO`, Perk-Katalog |
| `status.js` (neu) | Statuseffekte, Ticks, Reaktionen, Proc-Logik – ohne three.js, Node-testbar |
| `spatial.js` (neu) | Spatial Hash für Nachbarsuche (Abstoßung, Treffer, Ketten) |
| [arena.js](../src/components/arcade/games/omgo-zombies/arena.js) | Gelände aus mehreren Zonen, Durchbrüche mit Brettern |
| [progression.js](../src/components/arcade/games/omgo-zombies/progression.js) | Munitionsmods pro Waffenslot, Tags, Seltenheit, Synergie-Gewichtung, Schadensformel |
| [tests/zombies/](../tests/zombies/) | `status.test.mjs`, `zones.test.mjs`, Balance-Simulation der Beispiel-Builds |

---

## 1. Ist-Zustand

| Punkt | Heute | Problem |
| --- | --- | --- |
| Arena | 36 × 26 Kacheln, 5 Tore | Die Kamera zeigt etwa **30 × 18 Kacheln** (Höhe 15,5, FOV 42°). Man sieht fast immer die ganze Arena. Es gibt keine Wege zum Kreisen und keine Räume zum Ausweichen. |
| Gegner gleichzeitig | max **90** | Das reicht für Twin-Stick. Es fehlt eher der Raum, in dem sich eine Horde aufstauen kann. |
| Upgrades | 12 Stat-Karten, additiv, feste Caps | Keine Karte verändert, wie eine andere wirkt. Builds unterscheiden sich nur in Zahlen. |
| Elemente | nur Brennen (Dragon Breath) | keine Kombinationen |
| Spieleraktionen | Schießen, Nachladen, Waffenwechsel, Barrikade | Nachladen und Wechseln sind reine Wartezeit. Kein Perk belohnt sie. |
| Technik | Abstoßung paarweise O(n²) | Bei 150 Zombies schon ~11.000 Paare pro Frame |

---

## 2. Recherche: echte Werte aus vergleichbaren Spielen

Wo Quellen sich widersprechen, ist das vermerkt. Wikis sind Community-Stand, nicht offiziell.

### 2.1 Wellen- und Twin-Stick-Shooter (Hauptvorbilder)

| Spiel | Mechanik | Wert |
| --- | --- | --- |
| CoD Zombies (BO1-Ära) | Zombie-HP pro Runde | 150, +100 pro Runde bis Runde 9 (950), danach ×1,1 pro Runde (R10 1.045, R20 2.710, R30 7.030) |
| CoD Zombies | gleichzeitig lebende Zombies | **24**, der Rest wartet als Reserve und kommt nach, wenn welche sterben |
| CoD Zombies (BO3) | Barrieren | Zombies reißen Bretter einzeln ab (6 pro Fenster). Reparieren gibt 10 Punkte pro Brett, mit Limit pro Runde. |
| CoD Cold War | Munitionsmods (ein Element pro Waffe) | Dead Wire: Betäubung 2 s (Stufe II: 4 s), 15 s Abklingzeit. Napalm Burst: Brand 5 s → 10 s (Stufe II), Schaden ×2 (Stufe III). Cryo Freeze: verlangsamt, +25 % erlittener Schaden (Stufe I), 50 % Tempo (Stufe III). Brain Rot: Zombie kämpft für dich, 40 s Abklingzeit. Abklingzeiten teils widersprüchlich (3 s / 30 s bei Napalm und Cryo). |
| CoD Cold War | Elemental Pop (Perk) | Stufe II: −20 % Abklingzeit der Munitionsmods |
| Boxhead | Combo-Multiplikator | schnelle Kills erhöhen ihn, er verfällt schrittweise (−1 pro Ausblenden), Cap ×999. Freischaltungen über Combo, z. B. Shotgun bei 5, Atomschlag bei 500 (Zombie Wars) |
| Boxhead | Fässer | lösen sich gegenseitig aus; Kettenreaktion über ausgelegte Fässer |
| Nuclear Throne | Trigger Fingers | jeder Kill verkürzt das Nachladen der Waffen um ~40 % |
| Nuclear Throne | Eagle Eyes | Streuung auf 70 % (eine Quelle: ×0,3) |
| Synthetik | Aktives Nachladen | Treffer im hellen Bereich: Bonus bis zum Ende des Magazins und kein Ladehemmer im nächsten Magazin |
| Synthetik | Routine (Heavy Gunner) | aktives Nachladen gibt einen Stapel (+Durchschlag, +Tempo), max **15**, ein Fehlversuch löscht alle |
| Enter the Gungeon | Synergien | konkrete Waffe + konkretes Item ergeben eine benannte Synergie. „Hunderte“ kamen mit einem Update dazu, 270 Items (203 passiv) |

### 2.2 Stapeln und Skalieren

| Spiel | Mechanik | Wert |
| --- | --- | --- |
| Risk of Rain 2 | hyperbolisch: 1 − 1/(1 + 0,15·n) (Tougher Times) | 1 Stück 13 %, 5 Stück ~43 %, 10 Stück 60 %, nie 100 % |
| Risk of Rain 2 | linear mit hartem Ende (Lens-Maker's Glasses) | +10 % Krit pro Stück, ab 10 Stück 100 % |
| Risk of Rain 2 | Ukulele (Kettenblitz) | 25 % Chance, 80 % Schaden, 3 Ziele, 20 m; je Stapel +2 Ziele (nicht mehr Schaden) |
| Risk of Rain 2 | Proc-Koeffizient | Ukulele-Blitz 0,2 → löst andere Effekte nur mit 20 % ihrer Chance aus |
| Brotato | Angriffstempo | abnehmender Ertrag, max. 12 Angriffe/s |
| Megabonk | Seltenheit | ×1,2 / ×1,4 / ×1,6 / ×2,0 |
| Hades | Seltenheit | Greater Haste +20/30/40/49 %; Curse of Agony 50/75/100/125 |
| Hades | Duo-Boons | erscheinen nur mit einem Boon von **beiden** Göttern |

### 2.3 Elementar- und Statuseffekte

| Spiel | Effekt | Werte |
| --- | --- | --- |
| Brotato | Brennen | Tick 1 s; **stapelt nicht**: höherer Schaden und längere Dauer gewinnen; kann nicht kritisch treffen. Ausbreitung +1 pro Quelle. Greek Fire: 10 % aktuelle HP (Boss/Elite 1 %). |
| Path of Exile | Kälte | min. 5 %, max. **30 %** Verlangsamung, 2 s |
| Path of Exile | Schock | max. **50 %** mehr erlittener Schaden |
| Path of Exile | Kritische Treffer | lösen Entzünden, Einfrieren und Schock **immer** aus |
| Halls of Torment | Brennen / Frost | Brennen stapelt bis 20 (25 Schaden pro 0,5 s, ältere Version); Frost: bei 20 Stapeln oder Tod Flächenschaden nach Stapelzahl |
| Hades | Chill / Doom | −4 % Tempo, 8 s / Schadensstoß nach 1,1 s |
| 20 Minutes Till Dawn | Frostfire | Synergie: Einfrieren entzündet auch |

### 2.4 Twin-Stick-Spiele mit Survivors-Mechanik: Funktioniert das?

Ja. Es gibt mehrere erfolgreiche Beispiele. Sie haben eines gemeinsam: **Die Upgrades verändern die Waffe, mit der man
selbst zielt**, statt automatische Zusatzwaffen hinzuzufügen.

| Spiel | Zielen | Erfolg | Was funktioniert | Kritik |
| --- | --- | --- | --- | --- |
| **20 Minutes Till Dawn** (2022/23) | manuell, selbst nachladen (Auto-Zielen per Leertaste zuschaltbar) | „Overwhelmingly Positive“ bei über 20.000 Steam-Reviews (2023), über 500.000 $ in der ersten Early-Access-Woche, ~95 % positiv am ersten Tag | eine Waffe, viele Upgrades darauf; Element-Bäume (Pyro, Frost, Electro) mit Synergien wie Frostfire; Gegner aus allen Richtungen | nach ein paar Freischaltungen zu leicht, wird schnell eintönig |
| **Nova Drift** (1.0 2024) | Twin-Stick (Schiff mit Trägheit) | 95 % positiv bei 11.239 Steam-Reviews | über 200 Mods; viele werden mit Stufen zu Abwägungen; „Wild Mods“ sind mehrfach stapelbar | Steuerung eher Asteroids als Twin-Stick |
| **Crimsonland** (2003, Remaster 2014) | manuell | IGN 7,5/10, Game Informer 7/10 | Perk-Wahl beim Level-up, hunderte Monster, der Survival-Modus gilt als bester Teil | Präsentation veraltet, wenig Tiefe neben dem Kern |
| **Dead Nation** (Housemarque, 2010) | Twin-Stick | Sony warb mit „den meisten Zombies auf dem Bildschirm in einem Videospiel“ | Horden in engen Straßen ohne Ruckler (PS3) | auf PS Vita: enge Gassen und Dutzende Gegner vertragen sich schlecht |
| Halls of Torment, Brotato | Auto-Angriff Standard, manuelles Zielen zuschaltbar | sehr erfolgreich, aber eher Survivors als Twin-Stick | – | – |

Alle Spieldaten von 20 Minutes Till Dawn (Upgrades, Synergien, Waffen, Figuren, Gegner, Spawn-Tabellen, Formeln) stehen in
[zombies-referenz-20mtd.md](zombies-referenz-20mtd.md).

**Was wir daraus ableiten:**

- Unser Ansatz mit Munitionsmods auf den eigenen Waffen entspricht dem Erfolgsmodell von 20 Minutes Till Dawn. Dort gibt es
  sogar dieselbe Struktur aus drei Element-Bäumen mit Synergien.
- Die Kritik an 20 Minutes Till Dawn („zu leicht, eintönig“) spricht für unsere Element-Elites und Keystones mit Nachteil.
- Crimsonland und Dead Nation zeigen, dass ein Twin-Stick mit hunderten Gegnern funktioniert. Dafür müssen die einzelnen
  Gegner schwach genug sein und Durchschlag bzw. Fläche gut wirken. Eine exakte Gegnerzahl nennt keine Quelle, deshalb
  testen wir verschiedene Obergrenzen (3.3).

### 2.5 Was wir übernehmen

1. **Element pro Waffe** (CoD-Munitionsmods) statt global. Mit 2 Waffenslots hat man so höchstens 2 Elemente gleichzeitig,
   und der **Waffenwechsel wird zum Kombo-Werkzeug**.
2. **Spieleraktionen belohnen** (Synthetik, Nuclear Throne). Aktives Nachladen (als Perk), Kills während des Nachladens
   und Waffenwechsel lösen Effekte aus. Gutes Spielen macht den Build stärker.
3. **Horde über Engstellen** (CoD, Boxhead). Durchbrüche mit Brettern, mehrere Zonen, Rundwege zum Kreisen.
   Die Gegnerzahl steigt nur moderat.
4. **Status skaliert mit dem Treffer** (Path of Exile), damit jedes Schadens- und Krit-Upgrade auch die Elemente stärker macht.
5. **Proc-Koeffizient pro Waffe** (Risk of Rain 2), damit SMG und Sniper gleich gut Effekte auslösen.
   Folgeeffekte lösen nur mit 0,2 aus und nie sich selbst.
6. **Benannte Synergien** (Gungeon, Hades-Duos). Bestimmte Kombinationen schalten Karten frei. Man entdeckt sie beim Spielen.
7. **Additiv innerhalb, multiplikativ zwischen Kategorien**, hyperbolische Verteidigung, Seltenheit als Glückselement.

---

## 3. Karte: Gelände mit Zonen

### 3.1 Aufbau

Statt eines einzelnen Hofs gibt es ein Gelände aus **5 Zonen**, gesamt etwa **96 × 72 Kacheln** (gut 7× die heutige Fläche).
Jede Zone ist ungefähr so groß wie der heutige Hof. Kämpfe bleiben also übersichtlich, aber man kann weiterziehen.

| Zone | Größe | Charakter | Besonderheit |
| --- | --- | --- | --- |
| **Hof** (Start) | 36 × 26 | heutige Arena | Barrikaden-Lager |
| **Parkplatz** | 30 × 30 | offen, Autos als Deckung | Rundweg um die Autoreihen zum Kreisen |
| **Lagerhalle** | 28 × 22 | Regalgänge, 2–3 Kacheln breit | Engstellen: Durchschlag und Shotgun lohnen sich |
| **Tankstelle** | 24 × 20 | Zapfsäulen, Fassgruppen | Fässer kommen alle 30 s zurück (Boxhead-Ketten) |
| **Werkstatt** | 20 × 16 | klein, viele Durchbrüche | Werkbank: einmal pro Pause eine Waffe +1 Stufe |

- Zonen sind durch **2–3 Durchgänge** verbunden, sodass es Schleifen gibt (Hof → Parkplatz → Tankstelle → Hof).
- **Freischalten (entschieden: per Wahl):** Nach Welle 3, 6, 9 und 12 wählt der Spieler in der Pause, welches Tor als
  Nächstes aufgeht. Zur Wahl stehen alle Zonen, die an schon offene Zonen grenzen. Jede Zone bringt einen Vorteil, aber
  auch neue Durchbrüche, also mehr Spawnpunkte. Die Wahl ist damit Teil des Builds: Ein Fass-Build will früh die Tankstelle,
  ein Durchschlag-Build die Lagerhalle.
- Auswahl-UI: Karte des Geländes mit den wählbaren Zonen, je Zone Vorteil und Anzahl neuer Durchbrüche. Ohne Wahl nach 10 s
  öffnet sich die erste angebotene Zone.
- Kamera leicht höher (15,5 → 17), damit man eintreffende Zombies früher sieht. Pfeile am Rand zeigen Durchbrüche,
  die gerade fallen.
- Flussfeld über das ganze Gelände: ~6.900 Zellen statt 1.496. Das ist für Dijkstra im 0,08-s-Takt noch unkritisch,
  wird aber gemessen.

### 3.2 Durchbrüche statt Tore

- Jede Zone hat **3–5 Durchbrüche** (Zaunlücke, Fenster, Rolltor) mit **6 Brettern** (wie CoD).
- Zombies erscheinen **außerhalb** und müssen die Bretter abreißen (1 Brett pro Schlag). Das gibt Vorwarnung und eine
  natürliche Engstelle.
- Aktiv sind nur Durchbrüche der **Zone des Spielers und der direkt angrenzenden Zonen**. In weit entfernten Zonen
  spawnt nichts. So kommt der Druck immer aus der Nähe (eigene Regel, nicht aus einer Quelle belegt).
- In der Pause kann man Bretter reparieren: +10 Punkte pro Brett, max. 300 pro Pause. Die bestehenden Barrikaden-Gadgets
  bleiben zusätzlich.
- **Durchbruch-Welle** (jede 5. Welle): Ein großes Tor bricht. 40 Zombies drängen innerhalb von 10 s durch eine Öffnung.
  Das ist der Boxhead-Moment für Rakete, Fässer und Durchschlag.

### 3.3 Gegnerzahl und Wellen

Die Wellen bleiben **nach Killzahl mit Pausen** (Boxhead- und CoD-Rhythmus). Mehr Fläche erlaubt etwas mehr Gegner
gleichzeitig.

| Wert | heute | neu | Welle 1 | 10 | 20 | 30 |
| --- | --- | --- | --- | --- | --- | --- |
| `maxActive` | min(90, 18 + 2w) | min(CAP, 20 + 4w), CAP zum Testen 140 / 200 / 260 | 24 | 60 | 100 | 140 |
| `waveCount` | 25 + 6(w−1) + min(0,18(w−1)², 160) | Faktor 1,3 auf heute | 33 | 122 | 265 | 455 |
| Pause | 7 s | 10 s (Bretter reparieren, Tor wählen) | | | | |

**Gegnerzahl testen:** `CAP` wird ein Debug-Wert (URL-Parameter `?cap=200`). Ab 200 sollte die Steigung höher sein
(20 + 6w), sonst wird die Grenze erst ab Welle 30 erreicht. Für jede Stufe werden FPS gemessen und gespielt. Entscheiden,
ob es sich nach Horde anfühlt, ob man Kugeln und Spucke noch erkennt und ob 60 FPS halten. Wird es bei höherer Grenze
zu schwer, bekommt der normale Zombie weniger HP, statt die Anzahl wieder zu senken (Crimsonland-Prinzip: viele schwache Gegner).

Element-Elites ab Welle 20, jeweils mit Resistenz gegen ein Element: *Verkohlt* (75 % weniger Brennen),
*Eisig* (nicht einfrierbar), *Geerdet* (keine Ketten), *Mutiert* (Gift halbiert). Sie belohnen Builds mit zwei Elementen.

### 3.4 Technik

- `spatial.js`: Spatial Hash (Zelle 2 Kacheln) für Abstoßung, Kugel-Treffer und Kettenziele. Bei 140 Zombies
  ~1.300 statt 9.700 Paarprüfungen.
- `CROWD_MAX` 180 → 220. Obergrenzen pro Frame: 40 Kettensprünge, 30 Reaktionen.
- FPS-Messung mit dem Headless-Setup (CDP + SwiftShader) wie beim Crawler.

---

## 4. Neue Grundmechaniken (ohne Karte)

### 4.1 Aktives Nachladen (nach Synthetik, entschieden: als Perk)

Ohne Perk bleibt das Nachladen wie heute. Die Karte **„Schnellladegriff“** (1 Stufe, im Pool ab Spielerlevel 3, Gewicht ×1,5)
schaltet es frei:

- Beim Nachladen läuft ein Balken. Ein **Sweetspot** liegt bei 55–70 % der Ladezeit (15 % breit), darin ein
  **Perfekt**-Bereich (4 %).
- Ein zweiter Druck auf R im Sweetspot lädt **sofort** fertig, und das nächste Magazin macht +15 % Schaden.
  Perfekt: +25 % und doppelte Element-Chance für dieses Magazin.
- Daneben drücken: Das Nachladen dauert +30 % länger. Wer nicht drückt, lädt normal nach.
- Am Gamepad liegt Nachladen auf derselben Taste.
- Auf dem Schnellladegriff bauen *Routine* und der Keystone *Perfektionist* auf. Beide erscheinen erst, wenn man ihn hat.

### 4.2 Combo (nach Boxhead)

- Jeder Kill innerhalb von **2,5 s** nach dem letzten erhöht die Combo um 1. Ohne Kill sinkt sie alle 0,5 s um 1,
  statt sofort auf 0 zu fallen.
- Punkte × (1 + Combo/50), Anzeige neben dem Score. Mehrere Perks skalieren mit der Combo.

### 4.3 Waffenwechsel als Werkzeug

- Der Wechsel wird schneller (0,25 s) und bricht das Nachladen weiterhin ab.
- **Schnellwechsel-Fenster:** Die ersten 0,6 s nach einem Wechsel zählen als „frisch“. Darauf bauen mehrere Perks auf,
  z. B. Wechselschuss (Abschnitt 6.4).

---

## 5. Elemente als Munitionsmods

### 5.1 Grundregel

- Eine Element-Karte heißt z. B. **„Brandmunition“** und wird **einem Waffenslot** zugewiesen (Auswahl wie heute beim
  Ersetzen einer Waffe). Jede Waffe trägt **einen** Mod. Der Perk *Doppelladung* (6.4) erlaubt einen zweiten.
- Wird die Waffe ersetzt, geht der Mod auf die neue Waffe über. Er gehört zum Slot, nicht zur Waffe.
- Element-Ausbaukarten (6.2) gelten für das Element, egal in welchem Slot es steckt.
- **Reaktionen brauchen zwei Elemente auf einem Gegner.** Mit einem Mod pro Waffe heißt das: Gegner mit Waffe A anschießen,
  wechseln, mit Waffe B nachlegen. Das ist der Kern des Twin-Stick-Combos.

### 5.2 Proc-Koeffizient

Chance auf den Status = Grundchance × Proc der Waffe. Proc ≈ 4 ÷ Treffer pro Sekunde, damit alle Waffen etwa gleich oft
auslösen.

| Waffe | Treffer/s | Proc |
| --- | --- | --- |
| Pistole | 4 | 1,0 |
| SMG | 11 | 0,4 |
| Assault Rifle | 7,5 | 0,55 |
| Shotgun (pro Schrot) | 1,1 × 8 | 0,35 |
| Sniper | 1,1 | 2,0 (über 100 % verfällt) |
| Flammenwerfer (pro Tick) | 8 | 0,25 |
| Rakete (jedes Ziel im Radius) | 1 | 1,0 |
| Minigun | 20 | 0,25 |
| Ketten, Reaktionen, Splitter | – | 0,2, lösen sich nie selbst aus |

### 5.3 Statuseffekte

`H` = Schaden des auslösenden Treffers **inklusive Krit**. Ticks alle 0,25 s.

| Mod | Status | Wirkung | Stapeln | Vorbild |
| --- | --- | --- | --- | --- |
| **Brandmunition** | Brennen | 50 % von H über 3 s | stapelt nicht, stärkerer Brand ersetzt, Dauer erneuert | Brotato, CoD Napalm |
| **Kryomunition** | Kälte → Gefroren | −6 % Tempo pro Stapel, 2 s; ab 5 Stapeln 1,0 s **gefroren** (keine Bewegung, kein Angriff), danach 2 s immun | max 5 (= −30 %) | PoE-Cap 30 %, CoD Cryo |
| **Teslamunition** | Kettenblitz + Schock | Kette: 60 % von H, 2 Sprünge, 4 Kacheln. Getroffene sind 2 s **geschockt**: +10 % erlittener Schaden | Schock max +30 % | Ukulele, PoE-Schock, CoD Dead Wire |
| **Säuremunition** | Gift | 10 % von H pro Sekunde, 4 s, ein neuer Stapel erneuert alle | max 10 | HoT-Stapel |

Grundchancen (Stufe 1/2/3 des Mods): Brand 20/30/40 %, Kryo 35/50/65 %, Tesla 20/25/30 %, Säure 40/55/70 %.

**Bosse:** nicht einfrierbar, Kälte max 3 Stapel. %-HP-Effekte wirken zu 1/10 (Brotato-Regel).

### 5.4 Reaktionen

Ein zweites Element trifft einen Gegner, der schon einen Status trägt. Pro Gegner 0,5 s Abklingzeit, Proc 0,2.

| Kombi | Reaktion | Wirkung | taktischer Einsatz |
| --- | --- | --- | --- |
| Feuer + Frost | **Thermoschock** | verbraucht die Kälte: 100 % H + restlicher Brand sofort; Gefrorene zerspringen | Tanks knacken |
| Feuer + Blitz | **Überladung** | Explosion 2 Kacheln, 80 % H, **starker Rückstoß** | sich Luft verschaffen, Durchbruch freiräumen |
| Feuer + Gift | **Gasexplosion** | verbraucht das Gift: Rest × 1,5 als Fläche 2,5 Kacheln | Pulk an der Engstelle |
| Frost + Blitz | **Supraleiter** | Ketten über gekühlte Gegner verlieren keinen Schaden, +2 Sprünge | lange Gänge (Lagerhalle) |
| Frost + Gift | **Erfrierung** | Gift tickt doppelt so schnell, solange gefroren | Elite und Boss |
| Blitz + Gift | **Elektrolyse** | Ketten kopieren die halben Giftstapel auf jedes Ziel | Horde vom Rand her |

---

## 6. Perkkatalog

### 6.1 Schadensformel (Schichten)

```
Treffer = Grundschaden × Waffenstufe
        × (1 + Σ „Schaden +x %“)            ← additiv: Damage Boost, Mastery
        × Π „×Mehr“-Perks                    ← multiplikativ: Synergien, Keystones, aktives Nachladen
        × Krit
        × (1 + Schock + Spröde)              ← Gegner-Verwundbarkeit
Status  = f(Treffer)                         ← erbt alles, auch Krit
```

5 verschiedene ×1,5-Schichten ergeben ×7,6, während 5 additive +50 % nur ×3,5 ergeben. Daher kommen die starken Builds.

### 6.2 Element-Ausbau (je Element 3 Karten, ★ = Synergie mit Bedingung)

| Element | Ausbau A | Ausbau B | ★ Synergie |
| --- | --- | --- | --- |
| Feuer | **Flächenbrand**: +1 Ausbreitung/Stufe (max 3) | **Glut**: +25 % Brandschaden, Ticks 20 % schneller | **Inferno** (Mod 3 + Glut): Brennende explodieren beim Tod (30 % ihrer Max-HP, 2 Kacheln) |
| Frost | **Splitter**: Gefrorene zerspringen beim Tod in 3 Splitter à 40 % H | **Eiszeit**: Einfrieren ab 4 Stapeln, +0,3 s | **Permafrost** (Mod 3 + Eiszeit): +4 % erlittener Schaden pro Kältestapel |
| Blitz | **Überspannung**: +1 Sprung/Stufe (max 3) | **Hochspannung**: Schock-Cap +10 %, Kettenschaden +15 % | **Gewitter** (Mod 3 + Überspannung 2): jeder 20. Sprung ruft einen Einschlag (3 Kacheln, 200 % H) |
| Gift | **Säurepfütze**: Vergiftete hinterlassen beim Tod 2 s eine Pfütze | **Virulenz**: +5 max Stapel, +1 s | **Seuche** (Mod 3 + Virulenz): beim Tod springen die Stapel auf den nächsten Gegner |

### 6.3 Duo-Synergien (nur mit beiden Elementen in den Slots, Hades-Regel)

| Duo | Name | Wirkung |
| --- | --- | --- |
| Feuer + Frost | **Dampfhammer** | Thermoschock ×2, Gefrorene brennen beim Auftauen |
| Feuer + Blitz | **Plasma** | Überladung löst einen Kettenblitz aus |
| Feuer + Gift | **Napalm** | Gasexplosion hinterlässt 3 s Brandfläche |
| Frost + Blitz | **Kryotron** | Ketten kühlen jedes Ziel um 2 Stapel |
| Frost + Gift | **Gefrierbrand** | Gefrorene Vergiftete bekommen +3 Stapel/s |
| Blitz + Gift | **Neurotoxin** | Geschockte Vergiftete werden 0,4 s betäubt (alle 3 s) |

### 6.4 Handling-Perks (an Spieleraktionen gebunden, Kern des Twin-Stick-Gefühls)

| Karte | Wirkung | Aktion | Vorbild |
| --- | --- | --- | --- |
| **Schnellladegriff** | schaltet aktives Nachladen frei (4.1) | Nachladen | Synthetik |
| **Routine** (3 Stufen, braucht Schnellladegriff) | aktives Nachladen gibt einen Stapel: +3 % Schaden, +2 % Tempo; max 10/12/15; ein Fehlversuch löscht alle | Nachladen | Synthetik |
| **Adrenalin** | jeder Kill verkürzt das laufende Nachladen um 25 % | Kill beim Nachladen | Nuclear Throne |
| **Wechselschuss** | im Schnellwechsel-Fenster (0,6 s) Proc ×2 und +30 % Schaden | Waffenwechsel | – |
| **Letzte Kugel** | letzte Kugel im Magazin ×3 Schaden, löst alle Elemente aus | Magazin leeren | – |
| **Doppelladung** | ein Slot trägt einen zweiten Mod (Reaktionen mit einer Waffe möglich, Proc ×0,7) | – | CoD (ein Mod pro Waffe) erweitert |
| **Präzisionszünder** | kritische Treffer lösen immer den Mod aus | Krit | Path of Exile |
| **Durchschlagskraft** | jeder Durchschlag/Abpraller kann erneut auslösen (Proc ×0,7 pro Sprung) | Zielen auf Reihen | – |
| **Ruhige Hand** | Streuung −30 %, solange man 0,5 s nicht gelaufen ist | Stehen bleiben | Nuclear Throne (Eagle Eyes 70 %) |
| **Kettenreaktion** | +1 % Statuschance pro 10 Combo (max +25 %) | Combo halten | Boxhead |
| **Sprengmeister** | Fässer tragen das Element der aktiven Waffe; Fassexplosionen +50 % | Fässer zünden | Boxhead |
| **Bretterfalle** | reparierte Bretter tragen das Element des ersten Slots | Reparieren | CoD-Barrieren |

### 6.5 Stat-Karten (bestehend, angepasst)

- Bleiben: Schaden, Feuerrate, Magazin, Krit, Kritschaden, Tempo, Max-HP, Pierce, Ricochet, Magnet, Regeneration.
- **Rüstung hyperbolisch:** 1 − 1/(1 + 0,12·Stufe). Stufe 5 → 37,5 %, Stufe 10 → 54,5 %, dafür mehr Stufen statt Cap.
- **Krit** bis 100 % möglich (linear wie Lens-Maker's Glasses, darüber wirkungslos).
- **Feuerrate** mit abnehmendem Ertrag über +100 %, hartes Limit 20 Schüsse/s.

### 6.6 Keystones (nur Legendär, max. 2 pro Run, mit Nachteil)

| Keystone | Vorteil | Nachteil |
| --- | --- | --- |
| **Glaskanone** | ×1,5 Schaden | −40 % max. HP |
| **Elementarist** | Reaktionen ohne Abklingzeit, ×1,5 Reaktionsschaden | −30 % Trefferschaden |
| **Berserker** | +2 % Schaden pro fehlende 5 % HP | keine Heilung durch Karten |
| **Kugelhagel** | +2 Projektile pro Schuss | Streuung ×2, Proc ×0,6 |
| **Perfektionist** (braucht Schnellladegriff) | Perfektes Nachladen gibt ×2 statt +25 % | Daneben drücken leert das Magazin |
| **Combo-Junkie** | Combo verfällt nie unter 50 % ihres Höchstwerts | −1 HP/s, wenn Combo < 10 |

### 6.7 Seltenheit und Ziehen

| Seltenheit | Chance | Wert-Multiplikator |
| --- | --- | --- |
| Gewöhnlich | 70 % | ×1,0 |
| Selten | 22 % | ×1,35 |
| Episch | 7 % | ×1,7 |
| Legendär | 1 % | ×2,0 |

- Karten mit einem Tag, das man schon hat, ×1,5 Gewicht. Synergien ×3, Evolutionen ×4.
- Höchstens 1 Munitionsmod pro Wahl, solange noch ein Slot ohne Mod ist.
- **2× Neu würfeln, 1× Verbannen** pro Run.
- Karten zeigen Seltenheitsfarbe, Element-Icon und „Synergie in Reichweite“, wenn nur noch eine Karte fehlt.

### 6.8 Neue Evolutionen (Waffe Stufe 5 + passender Mod Stufe 3)

| Waffe + Mod | Evolution | Wirkung |
| --- | --- | --- |
| Pistole + Tesla | **Tesla-Revolver** | jeder Schuss springt garantiert 1× |
| SMG + Säure | **Säurespritze** | +1 Giftstapel pro Treffer garantiert |
| Sniper + Kryo | **Kryo-Railgun** | Treffer friert sofort ein (Boss: 5 Kältestapel), Pierce +2 |
| Flammenwerfer + Säure | **Napalmwerfer** | Kegel hinterlässt brennende Giftpfützen |
| Shotgun + Brand | **Dragon Breath** | wie heute, Bedingung jetzt Brand statt Pierce |
| Assault Rifle (Feuerrate 3) | Minigun | bleibt |
| Rakete (Schaden 3) | Cluster | bleibt, Splitter tragen den Mod |

---

## 7. Beispiel-Builds

| Build | Kern | wie man ihn spielt |
| --- | --- | --- |
| **Eis & Donner** | Sniper → Kryo-Railgun + Rifle mit Tesla, Kryotron, Supraleiter | In der Lagerhalle eine Reihe einfrieren, auf die Rifle wechseln, Kette läuft verlustfrei durch den Gang |
| **Thermoschock-Tankknacker** | Shotgun Brand + Sniper Kryo, Wechselschuss, Dampfhammer | Tank mit Kryo-Schuss einfrieren, wechseln, Shotgun zerschmettert ihn |
| **Fass-Boxhead** | Rakete → Cluster mit Brand, Sprengmeister, Tankstelle früh öffnen | Horde an die Zapfsäulen ziehen, ein Schuss zündet die Kette |
| **Routine-Rifle** | Rifle mit Säure, Schnellladegriff, Routine 3, Perfektionist, Adrenalin | jede Nachladung perfekt treffen; 15 Stapel = +45 % Schaden. Riskant. |
| **Durchbruch-Wächter** | SMG Tesla + Shotgun Gift, Bretterfalle, Elektrolyse | Bretter reparieren, Zombies vergiften sich am Fenster, Ketten verteilen das Gift im Pulk |

---

## 8. Umsetzung in Phasen

1. **Grundmechaniken:** Combo, schnellerer Wechsel, aktives Nachladen (gleich als Karte Schnellladegriff), Debug-Wert `CAP`
   für die Gegnerzahl. Klein, sofort spürbar, auch ohne neue Karte testbar.
2. **Status-Engine und Munitionsmods:** `status.js` mit 4 Mods, Proc, 6 Reaktionen. Tests für Stapeln, Ersetzen,
   Boss-Regeln und die Proc-Maske.
3. **Perkkatalog:** Element-Ausbau, Duos, Handling-Perks, Keystones, Seltenheit, Neu würfeln und Verbannen, Karten-UI.
4. **Gelände:** Zonen, Durchbrüche mit Brettern, Tor-Wahl, Durchbruch-Wellen, Spatial Hash, FPS-Messung.
5. **Evolutionen, Element-Elites, Balance-Simulation.** Die 5 Beispiel-Builds plus ein „nur Stats“-Build headless gegen
   die Wellen 10/20/30. Ziel: „nur Stats“ endet um Welle 25, gute Synergie-Builds schaffen 40+. Danach `hpMultiplier`
   prüfen. CoD skaliert ab Runde 10 mit ×1,1 pro Runde, also exponentiell. Unsere Kurve ist quadratisch.

Die Reihenfolge ist umgedreht gegenüber Version 1: Zuerst das, was sich beim Schießen sofort anders anfühlt, die Karte zum Schluss.

## 9. Entscheidungen

**Entschieden (29.11.2026):**

- Zonen gehen **per Wahl** auf (nach Welle 3/6/9/12).
- Aktives Nachladen kommt **über einen Perk** (Schnellladegriff).

**Offen:**

- Gegnerzahl: wird getestet (`CAP` 140 / 200 / 260, Abschnitt 3.3).

## Quellen

- Twin-Stick mit Survivors-Mechanik: [20 Minutes Till Dawn (GamesRadar, 20.000 Reviews)](https://gamesradar.com/this-new-roguelike-has-enough-hordes-to-rival-vampire-survivors-and-its-already-got-20000-steam-reviews), [20 Minutes Till Dawn (Mein-MMO, Start)](https://mein-mmo.de/en/survival-game-for-2-39-e-gets-95-positive-steam-reviews-on-the-first-day-shoots-faster-than-the-game-can-keep-up,835411), [20 Minutes Till Dawn (Steam)](https://store.steampowered.com/app/1966900), [20 Minutes Till Dawn (Wikipedia)](https://en.wikipedia.com/wiki/20_Minutes_Till_Dawn), [Nova Drift (Steam)](https://store.steampowered.com/app/858210/Nova_Drift/), [Nova Drift (GamesRadar)](https://www.gamesradar.com/games/roguelike/with-over-10000-overwhelmingly-positive-steam-reviews-the-official-release-of-this-space-shooter-blending-roguelikes-and-action-rpgs-feels-like-an-event-after-10-years), [Nova Drift Review (Niche Gamer)](https://nichegamer.com/reviews/nova-drift-review), [Crimsonland (GamesRadar)](https://gamesradar.com/crimsonland-review), [Crimsonland (Destructoid)](https://www.destructoid.com/reviews/review-crimsonland/), [Crimsonland (Steam)](https://store.steampowered.com/app/262830), [Crimsonland (GOG)](https://www.gog.com/en/game/crimsonland?page=2), [Dead Nation Preview](https://gamerant.com/dead-nation-preview/), [Dead Nation Review (God is a Geek)](https://godisageek.com/2010/12/dead-nation-review/), [Dead Nation Vita (Push Square)](https://www.pushsquare.com/reviews/psvita/dead_nation), [Halls of Torment Controls](https://primagames.com/tips/halls-of-torment-controls-guide-keyboard-and-controller), [Twin-Stick Survivors-likes (Choost)](https://choostgames.com/blog/best-survivors-like-games/)
- CoD Zombies: [The Math of COD Zombies](https://jackhanke.github.io/posts/zombies), [Black Ops Zombies Guide (HP-Tabelle)](https://randomonialand.fandom.com/wiki/Spookystorm%27s_Guide_to_Black_Ops_Zombies), [Zombie-HP R20/R30](https://gamingreality.com/2011/02/call-of-duty-black-ops-zombie-mode.html), [Zombies Secret History (24er-Limit)](https://callofduty.fandom.com/wiki/File:Call_of_Duty_Zombies_The_Secret_History), [BO3 Barrieren-Changelog](https://steamcommunity.com/sharedfiles/filedetails/changelog/2132262063), [Cold War Ammo Mods (Twinfinite)](https://twinfinite.net/guides/black-ops-cold-war-ammo-mods-get-upgrade/), [Dead Wire](https://callofduty.fandom.com/wiki/Dead_Wire), [Shatter Blast](https://callofduty.fandom.com/wiki/Shatter_Blast), [Ammo Mods (Charlie INTEL)](https://www.charlieintel.com/black-ops-cold-war/every-ammo-mod-in-black-ops-cold-war-zombies-65468/), [Ammo Mods (NamuWiki)](https://en.namu.wiki/w/%EC%BD%9C%20%EC%98%A4%EB%B8%8C%20%EB%93%80%ED%8B%B0:%20%EB%B8%94%EB%9E%99%20%EC%98%B5%EC%8A%A4%20%EC%BD%9C%EB%93%9C%20%EC%9B%8C/%EC%A2%80%EB%B9%84%20%EB%AA%A8%EB%93%9C/%ED%83%84%EC%95%BD%20%EB%AA%A8%EB%93%9C), [Ammo Mods (Games Predator)](https://gamespredator.com/black-ops-cold-war-zombies-ammo-mods-guide/)
- Boxhead: [Zombie Wars Review](https://jayisgames.com/review/boxhead-the-zombie-wars.php), [More Rooms](https://flashgaming.fandom.com/wiki/Boxhead:_More_Rooms), [2Play Hints](https://www.cheatbook.de/files/boxhead2play.htm)
- Nuclear Throne: [Mutation Tier List](https://gameslikefinder.com/article/nuclear-throne-mutation-tier-list/), [Mutations Guide](https://speedrun.com/nuclear_throne/guides/ukp6r)
- Synthetik: [Heavy Gunner](https://synthetik.fandom.com/wiki/Heavy_Gunner?oldid=2249), [Attachments](https://synthetik.fandom.com/wiki/Attachments?oldid=4566)
- Enter the Gungeon: [TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/GameBreaker/EnterTheGungeon), [Item-Liste](https://bloxodes.com/wiki/enter-the-gungeon/items), [Beste Synergien](https://www.fandomspot.com/enter-the-gungeon-best-synergies/)
- Risk of Rain 2: [Item Stacking Math](https://antewise.com/risk-of-rain-2/item-stacking-math/), [Item Caps (Steam)](https://steamcommunity.com/sharedfiles/filedetails/?id=1970558667), [Ukulele](https://riskofrain.wiki.gg/wiki/Ukulele_(Risk_of_Rain_2))
- Brotato: [Burn](https://brotato.wiki.spellsandguns.com/Burn), [Stats](https://brotato.wiki.spellsandguns.com/Stats)
- Path of Exile: [Shock](https://www.poewiki.net/wiki/Shock), [Chill](https://www.poewiki.net/wiki/Chill), [Ailment](https://www.poewiki.net/wiki/Ailment)
- Hades: [Status Effects](https://hades.wiki.fextralife.com/Status+Effects), [Boons](https://hades.wiki.fextralife.com/Boons)
- Halls of Torment: [Steam: Status Effects](https://steamcommunity.com/app/2218750/discussions/0/5590708606422483292/), [NamuWiki](https://en.namu.wiki/w/Halls%20of%20Torment)
- 20 Minutes Till Dawn: [Synergies](https://20-minutes-till-dawn.fandom.com/wiki/Synergies)
- Megabonk: [Weapon Scaling](https://www.gfinityesports.com/article/megabonk-guide-weapon-scaling-explained)
