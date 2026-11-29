# OMGO CRAWLER – Kampfsystem im Souls-Stil (Plan)

Stand: 29.11.2026 · Status: **umgesetzt**

| Datei | Inhalt |
| --- | --- |
| [combat.js](../src/components/arcade/games/omgo-crawler/combat.js) | alle Kampfwerte (`COMBAT`, `POSTURE`), Angriffskatalog (`ATTACKS`), Muster (`PATTERNS`, `nextAttack`), `resolveHit`, Ausdauer, Haltung – Node-testbar |
| [engine.js](../src/components/arcade/games/omgo-crawler/engine.js) | Ausweichen, Block/Parade, Blutphiole, Gegner-KI mit Angriffsablauf, Haltung, Todesstoß, Funken, Spielanalyse |
| [enemies.js](../src/components/arcade/games/omgo-crawler/enemies.js) | Posen je Angriffsart (seitlich, links, Überkopf, Stampfer, Sprung/Ansturm, Wurf, Spucken, Wutschrei) |
| [bodyrig.js](../src/components/arcade/games/omgo-crawler/bodyrig.js) | unsichtbarer Körper des Spielers: Kopfbewegung beim Gehen/Rennen (Abschnitt 6) |
| [tests/crawler/combat.test.mjs](../tests/crawler/combat.test.mjs), [bodyrig.test.mjs](../tests/crawler/bodyrig.test.mjs) | Fenster, Muster, Haltung, Ausdauer, Kopfbewegung |

**Abweichungen vom Plan:**

- Brutalo: Hyper-Armor während des ganzen Angriffs (nicht nur beim Ausholen).
- Parade gegen den Schlächter unterbricht ihn nicht, sie kostet ihn nur Haltung (Boss hält stand).
- Spucke zielt auf die Stelle, an der der Spieler beim Abfeuern war (kein Vorhalten) – seitlich ausweichen hilft.
- Ansturm gegen eine Wand: Der Brutalo prallt ab und taumelt 1,6 s (zusätzliches Bestrafungsfenster).
- Mindestens 3 Gegner je Ebene, damit keine Ebene leer ist.
- Animationen: Die Angriffsarten sind Posen auf dem vorhandenen Gegner-Rig, keine eigenen Keyframe-Animationen.
- Die Spielanalyse zählt je Gegnerangriff pariert/geblockt/Deckung gebrochen/ausgewichen/getroffen
  (`npm run crawler:report`, Abschnitt „Kampf“).

**Noch offen:** Schrittgeräusche, sichtbarer Spielerkörper (Beine beim Blick nach unten), Feinabstimmung der Werte
mit echten Runs.

**Entschieden:**

- Parier-Fenster **0,20 s wie Sekiro** (bei Dauerdrücken 0,12 s)
- Heilen über eine **Blutphiole** (Estus-artig) statt direkter Heilung durch Globs
- **Weniger Gegner je Ebene**, dafür bewusstere Kämpfe (kein Token-System)
- Steuerung: **Rechtsklick = Blocken/Parieren, Leertaste = Ausweichen** mit Unverwundbarkeit

Ziel: Der 1-gegen-1-Kampf wird deutlich schwerer und lesbarer. Gegner haben **feste, lernbare Angriffsmuster**
mit klaren Ausholbewegungen. Der Spieler hat **Ausweichen mit Unverwundbarkeit, Blocken und Parieren** (perfekter
Block). Wer die Muster lernt, gewinnt sauber. Wer drauflos schlägt, verliert.

---

## 1. Ist-Zustand (warum es sich nicht nach Souls anfühlt)

| Problem | Wo | Folge |
| --- | --- | --- |
| Gegner holen extrem kurz aus: ein Angriff dauert 0,38–0,6 s, der Treffer kommt bei 55 % (Ghul: nach ~0,2 s) | `ENEMIES.*.attackTime`, `updateEnemies` | Man kann nicht reagieren, nur Abstand halten |
| Treffer prüft nur den Abstand, nicht die Richtung | `updateEnemies`: `dist < reach + 0.5` | Seitliches Ausweichen nützt nichts |
| Jeder Nahkampftreffer betäubt den Gegner (`e.stun`) | `onMeleeHit` | Man kann jeden Gegner in Dauerbetäubung schlagen |
| Dash ohne Unverwundbarkeit, mit fester Abklingzeit | `dash()` | Ausweichen ist nur Wegrennen |
| Keine Ausdauer, kein Block, keine Parade | – | Kein Risiko beim Angreifen, keine Verteidigung außer Abstand |

## 2. Recherche: Werte aus bekannten Souls-likes

Frame-Angaben stammen aus Community-Wikis und Foren, nicht aus offiziellen Quellen, und schwanken je nach
Messmethode und Patch. Ob Frames bei 30 oder 60 fps gezählt sind, ist oft unklar. Die Werte sind deshalb
**Orientierung**, keine exakten Vorgaben.

| Mechanik | Spiel | Wert (Community) | in Sekunden (ca.) |
| --- | --- | --- | --- |
| Roll-Unverwundbarkeit | Elden Ring | 13–14 i-Frames (leicht/mittel 14, schwer 13); leichte Last verkürzt vor allem die Erholung | ~0,22–0,45 s |
| Deflect-Fenster | Sekiro | Frames 1–12 nach dem Drücken (60 fps), danach normaler Block. Bei Spam schrumpft es auf ~7 Frames | 0,20 s → 0,12 s |
| Parier-Fenster | Dark Souls 3 | Buckler ~12 Frames, mittlere Schilde 6, Katana 4 | ~0,07–0,4 s |
| Perfect Guard | Lies of P | spürbar enger als Sekiro, genannt ~8 Frames (unbestätigt) | ~0,13 s |
| Blocken | Elden Ring | Ausdauerverlust je Treffer hängt vom Guard Boost ab. **Keine** Ausdauer-Regeneration, solange man blockt | – |
| Angriffsaufbau | Dark Souls 3 (Analyse) | Ausholen → Treffer → Erholung. Die Erholung ist das Bestrafungsfenster | – |
| Verzögerte Angriffe | allgemein | gehaltenes Ausholen als „Fakeout“, muss aber klar lesbar sein, sonst fühlt es sich unfair an | – |
| Parade-Belohnung | Lies of P | sauberer Guard bringt oft nur **einen** Treffer als Bestrafung, keine Gratis-Kombo | – |

Dazu Faustregeln (keine Spielwerte): Eine visuelle Reaktion braucht etwa 0,2–0,25 s. Ausholbewegungen unter
~0,4 s sind ohne Vorwissen kaum zu parieren. Bei 0,5–0,9 s kann man lesen und reagieren.

## 3. Zielwerte für den Crawler

Die Gegner sind deutlich schwerer (lange, aber feste Muster, Hyper-Armor, Haltung). Das Parieren orientiert sich
an Sekiro (großzügig). Wer die Muster gelernt hat, soll sich darauf verlassen können.

### 3.1 Spieler

| Wert | Vorschlag | Bezug |
| --- | --- | --- |
| **Ausdauer** | 100, Regeneration 40/s nach 0,6 s Pause. Beim Blocken keine Regeneration. | Elden Ring |
| Leichter Schlag | 14 Ausdauer (×Waffengewicht, Axt 14, Vorschlaghammer 26) | – |
| Wuchtschlag (gehalten) | 30 Ausdauer | – |
| **Ausweichen** (Leertaste, ersetzt den Dash) | 0,45 s Dauer, **unverwundbar 0,05–0,33 s** (0,28 s ≈ 17 Frames bei 60 fps), 22 Ausdauer, 0,12 s Erholung ohne Angriff | ER/DS3 |
| Rennen | 10 Ausdauer/s | – |
| **Blocken** (rechte Maustaste halten) | schützt im Kegel von ±60° nach vorn. Schaden −75 % (Einhänder) bzw. −85 % (Zweihänder). Ausdauerverlust = Schaden × 1,2 (Zweihänder × 0,9). Laufen 50 % langsamer. | ER Guard Boost |
| Block gebrochen | Ausdauer auf 0 → 1,0 s wehrlos | Souls |
| **Parade** (perfekter Block) | Block **innerhalb 0,20 s vor dem Treffer gedrückt**. Kein Schaden, keine Ausdauer, großer Haltungsschaden am Gegner | Sekiro (12 Frames bei 60 fps) |
| Spam-Strafe | Wird der Block innerhalb 0,4 s nach dem Loslassen wieder gedrückt, ist das Fenster nur 0,12 s | Sekiro (~7 Frames) |
| Getroffen werden | schwere Treffer (≥ 20) werfen dich 0,35 s zurück (Rucken, kein Angriff, kein Block), leichte nicht | – |
| Angriffe festlegen | Nach Beginn des Ausholens nur noch in den ersten 40 % per Ausweichen abbrechbar | ER |

Schusswaffen: Mit Schrot oder Nagler in der Hand blockt man nicht. Rechtsklick zielt dann genauer (optional).

### 3.2 Gegner: Haltung statt Dauerbetäubung

Jeder Gegner hat eine **Haltungsleiste** (Poise/Posture). Treffer ziehen sie herunter, ohne den Gegner jedes Mal zu
unterbrechen. Ist die Leiste leer, taumelt er und ist **offen für einen Todesstoß**.

| Gegner | Leben | Haltung | Hyper-Armor (Treffer unterbrechen nicht) | Regeneration |
| --- | --- | --- | --- | --- |
| Ghul | 60 | 40 | nein (leichte Treffer unterbrechen) | nach 2 s ohne Treffer, 20/s |
| Spucker | 52 | 40 | beim Spucken | 20/s |
| Brutalo | 230 | 140 | während jedes Ausholens | 25/s |
| Schlächter | 1500 | 450 | immer, außer nach Haltungsbruch | 30/s |
| Elite | ×2,5 | ×1,6 | wie Grundtyp | wie Grundtyp |

- Haltungsschaden: Schlag = Schaden × Wucht × 0,8, Wuchtschlag × 1,6, **Parade = 35 % der maximalen Haltung**,
  geblockter Gegnerangriff 0.
- Haltung gebrochen: 2,2 s Taumeln. Der nächste Nahkampftreffer ist ein **Todesstoß** (×3 Schaden, Kopf ab oder
  zerplatzen, passend zum Gore-System).

### 3.3 Feste Angriffsmuster

Jeder Angriff hat drei Phasen (wie in der DS3-Analyse): **Ausholen** (Gegner dreht sich noch zum Spieler, im
letzten Drittel nicht mehr, deshalb funktioniert seitliches Ausweichen), **Treffer** (Hitbox als Kegel mit
Reichweite) und **Erholung** (das Bestrafungsfenster). Gegner wählen nicht zufällig, sondern folgen einer festen
Reihenfolge, abhängig vom Abstand. So kann man die Muster lernen.

Markierungen: **P** parierbar · **B** blockbar · **U** unblockbar (rotes Aufglühen + eigener Ton, nur Ausweichen hilft)

**Ghul** (schnell, schwach):

| Angriff | Ausholen | Treffer | Erholung | Schaden | Reichweite / Kegel | Flags |
| --- | --- | --- | --- | --- | --- | --- |
| Klauenhieb | 0,55 s | 0,12 s | 0,6 s | 10 | 1,6 m / 80° | P B |
| Doppelhieb | 0,45 s · Pause 0,35 s · 0,1 s | 0,1 s ×2 | 0,8 s | 8 + 8 | 1,6 m / 80° | P B, zweiter Hieb verzögert |
| Sprungbiss | 0,8 s (duckt sich) | 0,2 s, Satz 4 m | 1,2 s (landet bäuchlings) | 16 | Sprung | P B |

Muster: Klauenhieb → Klauenhieb → Doppelhieb, aus 3–5 m Entfernung immer Sprungbiss.

**Spucker** (Abstand):

| Angriff | Ausholen | Treffer | Erholung | Schaden | Flags |
| --- | --- | --- | --- | --- | --- |
| Spucke | 0,7 s | Geschoss 10 m/s | 0,5 s | 12 | B (Ausweichen geht) |
| Säurefächer (3 Geschosse) | 1,0 s | 3 × 0,15 s | 0,9 s | 3 × 9 | B |
| Abwehrschlag (nur nah) | 0,6 s | 0,12 s | 0,7 s | 10 | P B |

Muster: Spucke → Spucke → Säurefächer. Ist der Spieler nah: Abwehrschlag, dann zurückweichen.

**Brutalo** (schwer, langsam, lange Bestrafungsfenster):

| Angriff | Ausholen | Treffer | Erholung | Schaden | Reichweite | Flags |
| --- | --- | --- | --- | --- | --- | --- |
| Überkopfschlag | 0,9 s | 0,15 s | 1,1 s | 28 | 2,2 m / 40° | P B |
| Schwungkombo | 0,75 s · Pause 0,5 s (Fakeout) · 0,2 s | 0,15 s ×2 | 1,2 s | 22 + 26 | 2,2 m / 120° | P B |
| Stampfer | 1,1 s (roter Blitz) | 0,2 s | 1,5 s | 30 | 3 m rundum | **U** |
| Ansturm | 0,8 s | bis 6 m Lauf | 1,4 s (prallt an Wand → 2,5 s) | 24 | Linie | B (nicht P) |

Muster: Überkopf → Schwungkombo → (wenn der Spieler nah ist) Stampfer, aus 5+ m Ansturm.

**Der Schlächter** (Boss, zwei Phasen):

| Angriff | Ausholen | Erholung | Schaden | Flags |
| --- | --- | --- | --- | --- |
| Beil-Kombo (3 Hiebe, der dritte verzögert) | 0,7 · 0,5 · Pause 0,6 · 0,9 s | 1,3 s | 24 / 24 / 34 | P B |
| Überkopf-Spalter | 1,0 s | 1,4 s (Beil steckt im Boden) | 40 | P B |
| Haken-Wurf (zieht heran) | 0,9 s | 0,8 s | 10 + Zug | **U** |
| Stampfer | 1,0 s | 1,2 s | 30 | **U** |
| Phase 2 (unter 50 %): Wutschrei | 1,5 s (Bestrafungsfenster) | – | – | – |
| Phase 2: 5er-Kombo | Ausholen × 0,85 | 1,6 s | 20–30 | P B, letzter Hieb U |

Muster Phase 1: Beil-Kombo → Überkopf → (Abstand > 4 m) Haken-Wurf → Stampfer, dann von vorn.
Phase 2: alle Ausholzeiten × 0,85, die 5er-Kombo ersetzt jede zweite Beil-Kombo.

**Elite:** dieselben Muster, jede Kombo einen Hieb länger, Ausholen × 0,9.

### 3.4 Weniger Gegner je Ebene

Statt vieler schwacher Gegner gibt es weniger, die man einzeln lernen und schlagen muss:

- Gegner je Raum etwa **40 % von heute**: kleine Räume 0–1, große 2–3. Etwa ein Drittel der Räume bleibt leer
  (Atmosphäre, Erkunden, Items).
- Mehr Brutalos und Elite-Varianten pro Gegner. Der Anteil schwerer Gegner steigt mit der Tiefe stärker als bisher.
- Das Tor öffnet sich weiter ab 75 % der Kills. Bei weniger Gegnern sind das absolut weniger Kämpfe.
- Gruppen entstehen trotzdem, wenn man Gegner aus mehreren Räumen hinter sich herzieht. Das ist gewollt riskant.
- Folgen für das Itemsystem: Aktive Items laden sich über Kills auf. Bei weniger Kills sinkt die nötige Ladung
  (etwa × 0,6), zusätzlich lädt **jede Parade +1**. Zahn- und Schlüssel-Drops steigen pro Kill (etwa × 1,8), damit
  die Wirtschaft gleich bleibt.

### 3.5 Blutphiole (Heilung)

| Wert | Vorschlag |
| --- | --- |
| Ladungen | 3 zu Beginn (Items können später mehr geben) |
| Heilung | 45 Leben, verteilt über 0,4 s nach dem Trinken |
| Trinken | Taste **R** mit Nahkampfwaffe (mit Schusswaffe bleibt R Nachladen). 0,9 s Animation, Laufen 40 % langsamer. Wird man getroffen, ist die Ladung verloren. Unter Druck trinken ist also riskant. |
| Auffüllen | Blut-Globs heilen nicht mehr direkt, sie **füllen die Phiole**: 6 Globs = 1 Ladung. Health-Kisten geben 1 Ladung. Jede neue Ebene gibt 1 Ladung. |
| HUD | Phiole neben dem Lebensbalken: Ladungen und Füllstand |

Items, die sich dadurch ändern: **Fresslust** (Globs füllen doppelt so schnell, Kisten geben nichts mehr),
**Blutsauger-Wandlung** (Globs fliegen weiter zu), **Fleischwolf** (Leichen → Globs, bleibt gut). Lebensraub
(Henkersaxt, Blutegelglas) heilt weiter direkt, ist aber seltener.

### 3.6 Rückmeldung

- **Parade:** heller Funken, metallisches Klirren, 0,12 s Hitstop, kurze Zeitlupe. Der Gegner prallt zurück, und
  seine Haltungsleiste blinkt.
- **Block:** dumpfer Schlag, Ausdauerbalken ruckt, die Waffe im Viewmodel federt zurück.
- **Knapp ausgewichen** (in den letzten 0,1 s vor dem Treffer): kurzes Zeitlupen-Zucken, kleiner Ausdauer-Bonus.
- **Unblockbar:** rotes Aufglühen der Augen und Waffe beim Ausholen und ein eigener tiefer Ton.
- **Bodycam-Look bleibt:** Kein Lock-on. Der Gegner unter dem Fadenkreuz zeigt eine kleine Lebens- und
  Haltungsleiste.

### 3.7 HUD und Steuerung

| Taste | Bisher | Neu |
| --- | --- | --- |
| Linksklick | Schlagen (halten = Wuchtschlag) | unverändert |
| **Rechtsklick** | Dash | **Blocken** (halten), Parade = rechtzeitig drücken |
| **Leertaste** | Dash | **Ausweichen** (Rolle/Schritt mit Unverwundbarkeit, Richtung = WASD) |
| Shift / Strg | Rennen / Slide | unverändert, kostet Ausdauer |
| R | Nachladen | mit Nahkampfwaffe: **Blutphiole trinken**, mit Schusswaffe: Nachladen |

HUD: Ausdauerbalken unter dem Lebensbalken, Blutphiole daneben, Haltung unter Boss- und Elite-Leisten, kleine
Ziel-Leiste.

## 4. Was das für bestehende Systeme bedeutet

- **Items:** Schweres Schuhwerk und Wirbelgurt wirken auf das Ausweichen statt auf den Dash. Schädelplatte und
  Fleischhaken greifen über die Haltung. Neue Item-Ideen später: Parade-Fenster +0,03 s, Ausdauer, Parade heilt,
  Konter-Explosion.
- **Heilung:** siehe Blutphiole (3.5).
- **Spielanalyse:** Zusätzlich je Gegnerangriff protokollieren: pariert, geblockt, ausgewichen oder getroffen.
  Der Bericht zeigt dann zum Beispiel: „Stampfer des Brutalos trifft 71 % der Spieler.“ Das ist das wichtigste
  Werkzeug, um die Werte oben einzustellen.
- **Balancing:** Alle Werte zentral in `config.js` (`COMBAT`, `ATTACKS`). Dazu ein Schalter `COMBAT.windowScale`
  für Parier- und Ausweichfenster, falls es zu streng wird.

## 5. Umsetzung in Schritten

1. **Daten und reine Logik** (`combat.js`, Node-testbar): Angriffskatalog je Gegner, Muster-Reihenfolge,
   `resolveHit(spieler, angriff, zeit)` → Parade / Block / Blockbruch / ausgewichen / Treffer, Ausdauer, Haltung.
   Mit Tests für alle Fenster.
2. **Spieler:** Ausdauer, Ausweichen mit Unverwundbarkeit, Block und Parade, Blutphiole, Steuerung, HUD.
3. **Gegner-KI und Dungeon:** neuer Ablauf (Annähern → Muster wählen → Ausholen mit Nachdrehen → Treffer per
   Kegel → Erholung), Haltung, Hyper-Armor. Die Dauerbetäubung bei jedem Treffer fällt weg. Weniger Gegner je
   Raum, Ladungs- und Drop-Werte der Items anpassen.
4. **Animationen** (größter Brocken, `enemies.js`): eigene Posen je Angriff (seitlicher Hieb, Überkopf, Stoß,
   Sprung, Stampfer, Ansturm). Bisher gibt es nur eine Angriffskurve.
5. **Rückmeldung:** Funken, Klänge, Hitstop, rotes Aufglühen, Ziel-Leiste.
6. **Schlächter-Phasen** und Elite-Varianten.
7. **Spielanalyse** je Angriff, dann Feinabstimmung nach echten Runs.

## Quellen

- [Elden Ring Wiki: Invincibility Frames](https://eldenring.wiki.gg/wiki/I-Frame)
- [GamesRadar: Fat Roll in Elden Ring](https://gamesradar.com/games/action-rpg/elden-ring-players-are-using-the-clunky-fat-roll-to-dodge-shadow-of-the-erdtrees-notorious-final-boss-and-at-this-point-im-convinced-its-genius)
- [Sekiro Wiki: Deflection](https://sekiroshadowsdietwice.wiki.fextralife.com/Deflection)
- [Beast of Reincarnation Parry Timing (Sekiro-Vergleich)](https://www.switchbladegaming.com/beast-of-reincarnation/parry-timing/)
- [Dark Souls 3 Wiki: Parry](https://darksouls3.wiki.fextralife.com/Parry)
- [Steam: DS3 Parry-Frames](https://steamcommunity.com/app/374320/discussions/0/1488861734093515248)
- [Elden Ring Wiki: Stamina](https://eldenring.wiki.fextralife.com/Stamina)
- [Windows Central: Elden Ring Melee, Poise, Blocks](https://www.windowscentral.com/elden-ring-melee-combat-guide)
- [Steam: Lies of P Perfect Guard](https://steamcommunity.com/app/1627720/discussions/0/4036979713109841122)
- [Game Developer: Anatomy of an Enemy Attack in Dark Souls 3](https://www.gamedeveloper.com/game-platforms/anatomy-of-an-enemy-attack-in-dark-souls-3)
- [Wayline: The Art of the Fakeout](https://www.wayline.io/blog/the-art-of-the-fakeout-combat-design)
- [Lies of P: Bosse, Phasen, Muster](https://finalboss.io/lies-of-p-how-to-beat-bosses-phases)

## 6. Bewegung und Kamera (nachträglich)

- **Tempo:** Laufen 4,6 m/s (vorher 7,4), Sprint ×1,4 ≈ 6,4 m/s (vorher 11,5), Slide 8,5 m/s.
- **Kamera im Kopf statt an der Brust:** Ein unsichtbarer Körper ([bodyrig.js](../src/components/arcade/games/omgo-crawler/bodyrig.js))
  simuliert Schritte (Kadenz aus dem Tempo), Becken (Auf und Ab, seitliches Schwanken), Federung beim Fußaufsatz,
  Rumpfneigung beim Beschleunigen/Bremsen und in Kurven sowie einen trägen Kopf, der der Körperbewegung leicht
  nachschwingt. Gemessen: Gehen ~4 cm Auf und Ab, Rennen ~6 cm, seitlich 1–2 cm.
- Die alten Schrittstöße und das Handkamera-Rauschen beim Laufen sind entfernt, übrig bleibt leichtes Atmen. Das
  Nachziehen der Kopfdrehung ist weicher (Federn 11/12 statt 17/20 rad/s).

## 7. Nachschärfung (zu leicht, Teleportieren, Parier-Marker)

- **Schwierigkeit zentral in `COMBAT`:** Gegnerschaden ×1,5 (`enemyDamage`), Gegnerleben ×1,6 (`enemyHealth`),
  Gegner schneller (Ghul 4,3, Spucker 3,4, Brutalo 2,9, Schlächter 3,7 m/s), Pausen zwischen Angriffen 0,15–0,45 s,
  35 % Folgeangriffe ohne Pause. Spieler: Schlag 18, Ausweichen 26 Ausdauer, Regeneration 34/s, Block fängt nur
  65 % (Zweihänder 80 %) ab und kostet mehr Ausdauer, Taumeln schon ab 12 Schaden, Phiole heilt 40 und dauert 1 s.
- **Kein Festprügeln mehr:** Nach einem Taumler ist ein Gegner 1,6 s nicht erneut unterbrechbar (`flinchCooldown`)
  und schlägt zurück.
- **„Teleportieren“ behoben:** Der Sprungbiss rutschte 4 m in 0,25 s flach über den Boden, die Füße sprangen
  hinterher und er landete teils hinter dem Spieler. Jetzt: echter Sprungbogen (0,45 s), Füße planen nach der
  Landung neu, Sprünge und Ansturm stoppen vor dem Spieler. Das Gitter der Schlachtgrube versetzt keine Gegner
  mehr, es schließt erst, wenn die Tür frei ist.
- **Parier-Marker:** Ring ums Fadenkreuz für den nächsten Treffer, der dich erreichen kann. Er läuft in den letzten
  0,9 s bis zum Treffer zusammen. Im Parier-Fenster leuchtet er **golden** mit einer Raute in der Mitte, die Augen
  des Gegners blitzen golden auf. **Rot** mit „AUSWEICHEN“ bei unblockbaren Angriffen, **weiß** bei nur blockbaren
  (Spucke, Ansturm). Ein Pfeil zeigt die Richtung des Angreifers.
