# OMGO CRAWLER – Itemsystem

Stand: 29.11.2026 · Status: **im Spiel umgesetzt**

| Datei | Inhalt |
| --- | --- |
| [items.js](../src/components/arcade/games/omgo-crawler/items.js) | Item-Daten, Werte (`computeStats`), Pools, Freischaltungen, Pakte, Ampullen – ohne three.js, in Node testbar |
| [itemsys.js](../src/components/arcade/games/omgo-crawler/itemsys.js) | Itemsystem im Spiel: Inventar, Sockel, Sonderräume, Gitter, brüchige Wände, Truhen, Effekte, aktive Items |
| [dungeon.js](../src/components/arcade/games/omgo-crawler/dungeon.js) | Sonderräume (`special`), Schlüssel, Truhen, Zähne, Elite-Gegner, Pakt-Plätze |
| [engine.js](../src/components/arcade/games/omgo-crawler/engine.js) | Hooks an Treffer/Kill/Abtrennen/…, Werte aus `computeStats`, Panzer, Elite, Angst-KI |
| [OmgoCrawler.vue](../src/components/arcade/games/omgo-crawler/OmgoCrawler.vue), [ui/](../src/components/arcade/games/omgo-crawler/ui/) | HUD, Banner, Tab-Übersicht, Sammlung, Steuerung, Statistik/Freischaltung |
| [telemetry.js](../src/components/arcade/games/omgo-crawler/telemetry.js), [runlog-store.js](../src/components/arcade/games/omgo-crawler/runlog-store.js), [server/crawler-telemetry.mjs](../server/crawler-telemetry.mjs), [scripts/crawler-report.mjs](../scripts/crawler-report.mjs) | Spielanalyse (Abschnitt 15) |
| [tests/crawler/items.test.mjs](../tests/crawler/items.test.mjs), [tests/crawler/telemetry.test.mjs](../tests/crawler/telemetry.test.mjs) | Tests für Daten, Pools, Werte, Pakte, Ampullen, Sonderräume und Spielanalyse |

**Entschieden:**

- Item-Beschreibungen sind **sichtbar** (anders als bei Isaac): Name, Kurztext und was das Item genau macht stehen
  im Banner beim Aufheben, im Hinweis vor dem Sockel, in der Tab-Übersicht und in der Sammlung. (Ursprünglich war
  „unsichtbar“ entschieden, das wurde am 29.11.2026 geändert.)
- Items müssen **freigeschaltet** werden. Am Anfang liegt nur ein Grundstock in den Pools.
- Waffenwechsel nur noch per **Mausrad und Zahlen 1–3**. Dadurch werden **Q** (Ampulle) und **E** (aktives Item)
  frei.

Vorbild ist das Itemsystem von *The Binding of Isaac*. Übernommen werden die **Mechaniken** (Pools, Qualität,
Raumtypen, Pakte, Sets, aktive Items mit Ladung). Alle Items, Namen und Effekte unten sind eigene Entwürfe für den
Crawler: Ego-Perspektive, Nahkampf, Zerstückelung.

---

## 1. Was Isaac ausmacht (Recherche, kurz)

| Mechanik | So funktioniert es bei Isaac |
| --- | --- |
| **Items pro Run** | Items gelten nur für den laufenden Run. Fast alle sind passiv und stapeln sich unbegrenzt. Viele kombinieren sich zu Synergien, weil Effekte als unabhängige Modifikatoren gebaut sind (z. B. Projektil-Flags). |
| **Item-Pools** | Jede Quelle hat einen eigenen Pool: Schatzraum, Shop, Boss, Teufelsraum, Engelsraum, Fluchraum, Geheimraum, goldene Truhe usw. Jedes Item hat im Pool ein **Gewicht**. Gezogen wird gewichtet zufällig. |
| **Keine Doppelten** | Ein gesehenes Item fliegt aus dem Pool (bei manchen Pools wird nur das Gewicht reduziert). Ein aufgenommenes Item fliegt aus **allen** Pools. Ist ein Pool leer, gibt es ein Füll-Item. |
| **Qualität 0–4** | Versteckter Wert je Item. Er wird für Reroll-Regeln und manche Items genutzt (z. B. „würfle alles unter Qualität 2 neu“). |
| **Raumtypen** | Pro Ebene: ein Schatzraum (ab Ebene 2 mit Schlüssel), Shop (kostet Münzen), Boss (Boss-Item), danach eventuell ein Teufels- oder Engelsraum. Dazu Geheimräume (Bomben), Fluchräume (kosten Leben) und Herausforderungsräume (Wellen). |
| **Teufel/Engel** | Nach dem Boss gibt es eine Chance auf einen Pakt-Raum. Die Chance steigt, wenn man keinen Schaden genommen hat. Teufels-Items kosten **maximale Herzen**, Engels-Items sind gratis. Wer einen Teufelspakt annimmt, bekommt keine Engelsräume mehr. |
| **Aktive Items** | Ein Slot, auslösen per Taste. Sie laden sich über geräumte Räume auf (Ladungsbalken) oder über Zeit. Nimmt man ein neues aktives Item, bleibt das alte im Raum liegen. |
| **Trinkets** | Ein Slot für kleine passive Effekte. Man kann sie tauschen und ablegen. |
| **Pillen/Karten** | Verbrauchsgegenstände. Pillen sind pro Run zufällig nach Farbe einem Effekt zugeordnet und werden erst nach dem ersten Schlucken erkannt. |
| **Transformationen** | Drei Items aus demselben Set (über Tags) lösen eine Verwandlung mit Bonuseffekt aus. Doppelte Items zählen nicht. Mehrere Verwandlungen können gleichzeitig aktiv sein. |
| **Freischaltungen** | Viele Items sind am Anfang gesperrt und kommen über Erfolge in die Pools. So bleibt der Pool frisch und Neulinge werden nicht überfordert. |

## 2. Ausgangslage im Crawler

- Endlose Ebenen. Der Ausgang öffnet sich ab 75 % Kills (`EXIT_RATIO`), der Schlächter kommt alle 5 Ebenen
  (`floor % 5 === 0`, [dungeon.js](../src/components/arcade/games/omgo-crawler/dungeon.js)).
- Räume liegen offen an Gängen. Es gibt kein „Raum geräumt, Türen gehen auf“ wie bei Isaac.
- HP sind ein Zahlenwert (100), keine Herzen. Heilung kommt aus Health-Kisten und Blut-Globs.
- Nahkampfwaffen haben `kind` (cut/blunt/pierce), `damage`, `speed`, `range`, `cleave`, `weight`, `limbMult`
  und optional `lifesteal` ([config.js](../src/components/arcade/games/omgo-crawler/config.js)).
- **Meta-Ebene:** Waffen kommen dauerhaft aus Kisten (Arcade-Credits). Das neue Itemsystem ist **nur für den
  Run**, das Kistensystem bleibt unverändert.
- Ereignisse, an die Items andocken können, gibt es schon im Engine-Code: Treffer, Kill, Abtrennen,
  Enthaupten, Zerplatzen (Overkill), Dash, Slide, Wuchtschlag (aufgeladen), Kombo-Schritt, Schaden nehmen,
  Ebene laden, Pickup.

## 3. Anpassungen an unser Spiel (Kernentscheidungen)

| Isaac | Crawler | Warum |
| --- | --- | --- |
| Tränen-Stats (Damage, Tears, Range, Shot Speed, Speed, Luck) | **Schaden, Schlagtempo, Reichweite, Wucht, Lauftempo, Glück**, dazu Max-HP, Dash-Abklingzeit, Cleave, Gliedmaßen-Bonus | Passt zu den vorhandenen Waffenwerten |
| Tränen-Flags (homing, piercing …) | **Schlag-Effekte an Ereignissen**: `onHit`, `onKill`, `onSever`, `onDecap`, `onExplode`, `onPowerStrike`, `onCombo`, `onDash`, `onSlide`, `onHurt`, `onFloor`, `onExitOpen` | Synergien entstehen von selbst, wenn mehrere Items am selben Ereignis hängen |
| Rote Herzen / Seelenherzen | **Max-HP („Fleisch“) + Panzer**. Panzer fängt Schaden zuerst ab und regeneriert nicht. | Bleibt beim HP-Zahlenwert, Pakte zahlen mit Max-HP |
| Münzen | **Zähne**: fliegen beim Enthaupten und Kopf-Zerplatzen heraus, selten auch bei normalen Kills | Fügt sich in das Gore-System ein und belohnt Kopftreffer |
| Schlüssel | **Schlüssel** für Schatzkammer, Gittertüren und eiserne Truhen | – |
| Bomben / Geheimräume | **Brüchige Wände** (Risse in der Textur), die nur ein **Wuchtschlag mit einer stumpfen Waffe**, eine Explosion oder ein Schrotschuss aus nächster Nähe aufbricht | Keine dritte Ressource nötig, stumpfe Waffen bekommen eine eigene Rolle, Schrot wird zur „Bombe“ |
| Ladung pro geräumtem Raum | **Blutladung**: Kills laden das aktive Item auf, Abtrennen/Enthaupten zählt extra | Bei uns gibt es keine abgeschlossenen Räume. Kills sind der natürliche Takt. Nebenbei passt es zu `weapon.blood` im Viewmodel. |
| Pillen | **Ampullen** (unbeschriftet, Farbe = Effekt, pro Seed zufällig zugeordnet) | Gleiches Spannungsmoment, passt zur Optik |
| Trinkets | **Talismane** (1 Slot) | – |
| Teufelsraum | **Blutaltar** (kostet Max-HP) | – |
| Engelsraum | **Reliquienschrein** (gratis, schließt den Blutaltar aus und umgekehrt) | – |
| Transformationen | **Wandlungen**, 3 Items eines Sets | – |
| Boss jede Ebene | Der Schlächter bleibt alle 5 Ebenen. Auf den Ebenen dazwischen gibt es einen **Elite-Gegner** (2,5× Leben, härtere Schläge, roter Leuchtring am Boden, eigene Lebensleiste), der ein Item aus dem Boss-Pool fallen lässt. | Sonst kommt zu selten ein Boss-Item |

## 4. Datenmodell und Aufbau

`items.js` (ohne three.js, in Node testbar wie `config.js`):

```js
wetzstein: {
  name: 'Wetzstein',
  short: 'Schärfer.',               // das Einzige, was der Spieler liest (Banner, Tab-Übersicht, Sammlung)
  desc: '+12 % Schaden, …',         // nur intern (Code, Tests, Balancing)
  type: 'passive',                  // passive | active | talisman
  quality: 1,                       // 0–4
  pools: { schatz: 1, kraemer: 1 }, // Pool → Gewicht
  tags: ['schneide'],               // Wandlungen und Waffen-Affinität
  mul: { damage: 1.12 },            // Multiplikatoren; add: { range: 0.4 } für flache Boni
  when: { kind: 'cut', add: { limbMult: 0.3 } },  // nur mit passender Waffenart
  pickup: { maxHp: 20, heal: 'full', armor: 20 }, // einmalig beim Aufheben (Beispiel)
  effects: ['bleed'],               // Schlüssel der Effekt-Handler in itemsys.js (Beispiel)
  charge: 4,                        // nur aktive Items
  unlock: { stat: 'severs', min: 500 },
  icon: { shape: 'box', color: '#9aa3ad' },
}
```

**Werte**, als reine Funktion `computeStats(weapon, player, sources)`:

1. Basis = Werte der Nahkampfwaffe + `PLAYER`
2. alle flachen Boni addieren (`add`)
3. alle Multiplikatoren multiplizieren (`mul`)
4. Grenzen anwenden: Schlagtempo höchstens ×2, Lauftempo höchstens 11, Dash-Abklingzeit mindestens 0,35 s,
   Reichweite höchstens +1,2 m, Durchschlag höchstens 8

Quellen sind Items, Talisman, Wandlungen und Zeit-Effekte (Wutspritze, Blutrausch, Bleifuß, Milchzahn). Der Engine
baut daraus die Nahkampfwaffe neu (`applyStats`), Schusswaffen bekommen den Schadens-Multiplikator.

**Effekte:** Der Engine ruft an den vorhandenen Stellen Hooks von `itemsys.js` auf: `onHit`, `onMeleeHit`,
`onSever`, `onDecap`, `onKill`, `onExplode`, `onStrike`, `onStrikeEnd`, `onShotgun`, `onHurt`, `onExitOpen`,
`onFloorLeave`. Jeder Effekt-Schlüssel steht einmal in `itemsys.js`. Mehrere Items mit demselben Schlüssel stapeln
sich, und Effekte an demselben Ereignis greifen von selbst ineinander (z. B. Zündkapseln → Kettenreaktion).

## 5. Pools und Ziehung

| Pool | Quelle | Schwerpunkt |
| --- | --- | --- |
| `schatz` | Schatzkammer, 1 pro Ebene | breit, Qualität 0–3 |
| `kraemer` | Krämer (Shop) | Werte-Items, Talismane, Ampullen, Schlüssel |
| `boss` | Schlächter, Elite-Gegner | Werte-Pakete, Max-HP |
| `blut` | Blutaltar | stark (Qualität 3–4), oft mit Nachteil |
| `schrein` | Reliquienschrein | Schutz, Heilung, Panzer |
| `geheim` | Geheimkammer | ungewöhnlich, riskant |
| `truhe` | eiserne Truhe | Talismane, Ampullen, selten ein Item |

**Ziehung (pro Run, mit Seed):**

- gewichtet zufällig. Auf das Gewicht kommt ein **Tiefenfaktor**: Items mit Qualität ≥ 3 zählen ab Ebene 1 ×0,5,
  ab Ebene 6 ×1, ab Ebene 11 ×1,5. Wer tiefer kommt, findet bessere Items.
- **gesehen** heißt: aus diesem Pool entfernen (Pools `kraemer` und `truhe` nur Gewicht ×0,5).
  **Aufgenommen** heißt: aus allen Pools entfernen.
- leerer Pool: Rückfall auf `schatz`, danach Füll-Item **Trockenfleisch** (+10 Max-HP).
- nie doppelt auf einer Ebene: Was auf dieser Ebene schon gezogen wurde, auf einem Sockel liegt oder getragen
  wird, ist ausgeschlossen. Das ist wichtig, wenn ein dünner Pool auf `schatz` zurückfällt.
- leichte Gewichtung nach Waffenart: Items mit passendem Tag (`schneide` / `wucht` / `stich`) ×1,3.
  So wirkt sich die Kistenwaffe auf den Run aus, ohne Pay-to-win zu werden.
- gesperrte Items (siehe Abschnitt 11) kommen gar nicht in die Pools.

## 6. Raumtypen (Erweiterung von `generateDungeon`)

Sonderräume sind eigene kleine Sackgassen (`dungeon.special`). Jeder hängt über genau einen, 1 Zelle breiten Gang
am Verlies. Die Gangzelle am Verlies (`door`) trägt das Gitter, die brüchige Wand oder die Dornenpforte. Sie sind
nicht in `rooms`, deshalb stehen dort keine Gegner und keine Deko.

| Raum | Regel | Inhalt |
| --- | --- | --- |
| **Schatzkammer** (3×3) | jede Ebene. Ab Ebene 2 mit **Gitter** (1 Schlüssel). | 1 Item auf einem Steinsockel. Ab Ebene 8 liegen 2 Sockel da, nur einer ist nehmbar (Wahl). |
| **Krämer** | ab Ebene 2, Chance 70 % | 3–4 Angebote: Item 15 Zähne, Talisman 8, Ampulle 4, Schlüssel 5, Health 3 |
| **Geheimkammer** | Chance 35 %, hinter einer brüchigen Wand neben einem Gang | 1 Item aus `geheim` oder ein Zahn-Haufen |
| **Dornenpforte** (Fluchraum) | ab Ebene 3, Chance 25 % | Betreten kostet 10 HP. Drin: eiserne Truhe oder 1 Item aus `blut` ohne HP-Preis |
| **Schlachtgrube** (Herausforderung) | ab Ebene 4, Chance 20 % | Gitter schließt sich, 3 Wellen, danach ein Item |
| **Pakt-Nische** | Sockel im Torraum, sobald das Tor offen ist (siehe 7) | Blutaltar **oder** Reliquienschrein |

Dazu im Verlies verteilt: ab Ebene 2 meist ein **Schlüssel** (85 %), mit 30 % eine **eiserne Truhe** (Schlüssel
nötig, Inhalt: Zähne, Schlüssel, Ampulle, selten ein Talisman oder Item) und hier und da ein verlorener **Zahn**.
Bestehende Pickups (Health, Munition, Nagler) bleiben, wie sie sind.

## 7. Blutaltar und Reliquienschrein

- Würfel bei `onExitOpen`, nur auf Ebenen mit Boss oder Elite.
- Grundchance 25 %. +30 %, wenn auf der Ebene kein Schaden genommen wurde, +15 % beim ersten Boss.
- Danach entscheidet sich, welcher Raum es wird: Schrein-Chance 40 %, aber 0 %, sobald ein Blutpakt
  angenommen wurde. Wer einen Blutpakt auslässt, bekommt +15 % Schrein-Chance (wie bei Isaac).
- **Blutaltar:** 2–3 Items aus `blut`. Preis nach Qualität: Q0–1 10 Max-HP, Q2 15, Q3 20, Q4 35. Würde ein Pakt
  Max-HP unter 10 drücken oder sind nur noch 30 Max-HP oder weniger übrig, kostet er stattdessen 15 Zähne.
  Mehrere Altar-Items dürfen genommen werden.
- **Reliquienschrein:** 1–2 Items aus `schrein`, gratis. Es kann nur eines genommen werden.

## 8. Aktive Items, Talismane, Ampullen

**Steuerung:** `E` aktives Item · `Q` Ampulle schlucken · `Tab` gedrückt halten für die Item-Übersicht.
Waffen wechseln nur noch per Mausrad und `1`–`3`. Die bisherige Q/E-Belegung (`cycleWeapon`,
[OmgoCrawler.vue](../src/components/arcade/games/omgo-crawler/OmgoCrawler.vue)) fällt weg.

- **Aktive Items:** 1 Slot. Die Ladung steht als Blutbalken im HUD: 1 pro Kill, +1 beim Abtrennen eines Kopfes.
  Wer ein neues aktives Item aufhebt, legt das alte auf dem Sockel ab.
- **Talismane:** 1 Slot, kleine Dauer-Effekte. Tausch funktioniert wie bei den aktiven Items.
- **Ampullen:** bis zu 2 Stück. Pro Run gibt es 6 Farben, die per Seed Effekten zugeordnet werden. Nach dem
  ersten Schluck ist die Farbe erkannt und zeigt ihren Namen.

## 9. Wandlungen (3 Items mit demselben Set-Tag)

| Wandlung | Set-Tag | Effekt |
| --- | --- | --- |
| **Metzger** | `schneide` | Schneidwaffen: Gliedmaßen-Bonus +1,2 (Gliedmaßen gehen viel leichter ab) |
| **Knochenbrecher** | `wucht` | Voll aufgeladener Wuchtschlag erzeugt eine Schockwelle (3,8 m nach vorn, 20 Schaden, Rückstoß, Betäubung) |
| **Blutsauger** | `blut` | Globs werden aus 8 m angezogen, +2 Lebensraub pro Kill |
| **Sprengmeister** | `knall` | Eigene Explosionen schaden einem nicht mehr, Explosionsradius +30 % |
| **Aasfresser** | `aas` | Leichen in 1,6 m Nähe heilen dich langsam (4 HP/s, höchstens 20 HP je Leiche) |

Doppelte Items zählen nicht, aktive Items zählen mit, Talismane nicht. Mehrere Wandlungen gleichzeitig sind
erlaubt. Eine Wandlung zeigt ein großes Banner und steht in der Tab-Übersicht. Eine eigene Optik am Spieler
(Schürze, Eisenbänder, Ruß auf der Linse …) gibt es noch nicht.

## 10. Item-Liste (erster Satz, 42 Stück)

Q = Qualität. Pools: S schatz · K kraemer · B boss · A blut (Altar) · R schrein · G geheim · T truhe

**Kurztext** ist der Flavour-Satz, **Effekt** die Beschreibung (`desc` bzw. `describe(id)` mit Ladung bei aktiven
Items). Beides sieht der Spieler. Die genauen Texte im Spiel stehen in `items.js`. **Frei:** „Start“ heißt, das Item liegt von Anfang an im Pool, sonst
steht dort die Bedingung zum Freischalten.

### Passive Items: Werte

| Name | Q | Pools | Tags | Kurztext | Effekt (intern) | Frei |
| --- | --- | --- | --- | --- | --- | --- |
| Wetzstein | 1 | S K | schneide | Schärfer. | +12 % Schaden, Schneidwaffen +0,3 Gliedmaßen-Bonus | Start |
| Bleigewicht im Griff | 1 | S K | wucht | Schwer liegt es in der Hand. | +30 % Wucht, −6 % Schlagtempo | Start |
| Langer Stiel | 1 | S K | stich | Ein Stück weiter. | +0,4 m Reichweite | Start |
| Kaffeesatz | 0 | K B | – | Hellwach. | +8 % Lauftempo | Start |
| Eingelegtes Herz | 1 | B R | aas | Schlägt noch. | +20 Max-HP, heilt voll | Start |
| Lederschürze | 1 | K R | schneide | Hält was ab. | +20 Panzer | Start |
| Trockenfleisch | 0 | – | aas | Zäh, aber nahrhaft. | +10 Max-HP (Füll-Item) | Start |
| Sehnenwickel | 2 | S B | – | Locker im Handgelenk. | +15 % Schlagtempo, Kombo-Fenster +0,1 s | Start |
| Zerkratzter Glückspfennig | 1 | S K | – | Kopf oder Zahl? | +1 Glück (mehr Drops, Zähne, Effekt-Chancen) | Start |
| Schweres Schuhwerk | 2 | B | wucht | Aus dem Weg. | Ausweichen kostet 25 % weniger Ausdauer und stößt Gegner um | Ebene 3 erreichen |

### Passive Items: Effekte

| Name | Q | Pools | Tags | Kurztext | Effekt (intern) | Frei |
| --- | --- | --- | --- | --- | --- | --- |
| Rostige Kerbe | 2 | S | schneide | Die Wunde will nicht zu. | Treffer verursachen Blutung (12 Schaden über 3 s) | Start |
| Zündkapseln | 3 | S G | knall | Lose Teile gehen hoch. | Abgetrennte Gliedmaßen explodieren nach 0,8 s (40 Schaden, 2,5 m) | 500 Abtrennungen |
| Kettenreaktion | 3 | G A | knall | Einer platzt, alle platzen. | Zerplatzende Gegner explodieren selbst (45 Schaden, 3 m) | 200 zerplatzte Gegner |
| Blutegelglas | 2 | S A | blut | Sie trinken für dich. | +3 Lebensraub pro Kill (stapelt mit der Henkersaxt) | Start |
| Kopfgeld | 1 | S K | – | Köpfe zahlen sich aus. | Enthauptung gibt garantiert 2 Zähne und +50 Punkte | Start |
| Fleischhaken | 2 | S B | – | Komm her. | Ein Wuchtschlag zieht den getroffenen Gegner zu dir heran | Start |
| Autobatterie | 3 | S G | – | Der dritte kribbelt. | Der 3. Kombo-Schlag springt als Blitz auf bis zu 3 Gegner über (25 Schaden) | Ebene 7 erreichen |
| Dornenhemd | 2 | R K | – | Wer anfasst, blutet. | Nahkampf-Angreifer erleiden 20 Schaden | Start |
| Rasierschuhe | 2 | S | schneide | Rutsch rein. | Ein Slide trifft Beine (30 Schaden, Bein kann abreißen) | Ebene 4 erreichen |
| Wirbelgurt | 3 | B A | – | Mitten durch. | Ausweichen durch Gegner richtet 35 Schnittschaden an | Schlächter 3× besiegen |
| Geisterarm | 3 | G | – | Du bist nicht allein. | Jeder 4. Schlag wiederholt sich als Geisterschlag mit 60 % Schaden | 25 Runs |
| Galle im Magen | 2 | G A | aas | Es kommt hoch. | Nach Schaden spuckst du Säure (wie der Spucker) | 1000 Kills |
| Fresslust | 1 | S | blut, aas | Mehr davon. | Globs füllen die Blutphiole doppelt so schnell, Health-Kisten heilen nur halb direkt | Start |
| Nagelgurt | 1 | K T | – | Es klimpert. | Kills lassen deutlich öfter Nägel/Schrot fallen (+8 %) | Start |
| Schlachterehre | 3 | B | schneide | Gnadenstoß. | Gegner (kein Boss) unter 20 % HP werden vom nächsten Treffer enthauptet | 300 Enthauptungen |
| Zersplitterte Schädelplatte | 2 | S | wucht | Klingeln im Kopf. | Kopftreffer mit stumpfen Waffen betäuben 1 s | Ebene 5 erreichen |

### Qualität 4 (selten, verändert den Run)

| Name | Pools | Tags | Kurztext | Effekt (intern) | Frei |
| --- | --- | --- | --- | --- | --- |
| Zweites Herz | A R | – | Noch nicht. | Einmalige Wiederbelebung mit 50 HP | Ebene 10 erreichen |
| Blutmond | A | blut | Hunger. | +50 % Schaden. Nach 5 s ohne Kampf verlierst du 1 HP/s (nie unter 1), jeder Kill heilt 5 | 5 Blutpakte insgesamt |
| Schürze des Schlächters | nur Schlächter | schneide | Jetzt bist du er. | +2 Cleave. Wer eine Zerstückelung in 8 m sieht, flieht 2 s | Schlächter 1× besiegen |
| Zeitgerinnsel | A G | – | Alles wird zäh. | 3 Kills innerhalb von 2 s lösen 3 s Zeitlupe aus. Nur die Welt wird langsamer, du bleibst normal schnell. | Ebene 15 erreichen |

### Aktive Items (Taste E, Ladung = Kills)

| Name | Q | Ladung | Tags | Kurztext | Effekt (intern) | Frei |
| --- | --- | --- | --- | --- | --- | --- |
| Knochenwürfel | 3 | 4 | – | Noch mal. | Würfelt alle Sockel im Umkreis von 10 m neu | 10 Runs |
| Fleischwolf | 2 | 3 | aas | Nichts verkommt. | Alle Leichen im Umkreis von 10 m werden zu Blut-Globs | Start |
| Kreischglocke | 1 | 2 | – | Lauft. | Gegner im Umkreis von 10 m fliehen 4 s (Bosse 1,5 s) | Start |
| Wutspritze | 2 | 4 | blut | Rot sehen. | 6 s doppeltes Schlagtempo, Treffer setzen Zeitlupe | erste Wandlung |
| Leichenzünder | 2 | 2 | knall | Die Toten knallen. | Die nächste Leiche im Blick (15 m) explodiert (60 Schaden, 3,5 m) | Start |
| Enterkette | 2 | 2 | stich | Hab dich. | Zieht dich zum anvisierten Gegner (14 m), der Aufprall betäubt 1,2 s | Ebene 6 erreichen |

Seit dem Kampfsystem (docs/crawler-kampfsystem.md) gibt es weniger Gegner: Ladungen wurden gesenkt, und jede
Parade lädt zusätzlich +1. Ein aktives Item ohne volle Ladung oder ohne Ziel (keine Leiche, kein Sockel, kein Gegner im Blick) wird nicht
verbraucht.

### Talismane

| Name | Kurztext | Effekt (intern) | Frei |
| --- | --- | --- | --- |
| Abgenagter Finger | Zeigt auf Zähne. | +10 % Zahn-Chance | Start |
| Rostiger Schlüsselbund | Immer einer dabei. | 1 Schlüssel zu Beginn jeder Ebene | Start |
| Milchzahn | Wer sammelt, gewinnt. | Jede Enthauptung gibt bis zum Ende der Ebene +0,1 Glück | 100 Enthauptungen |
| Totenkopfnadel | Für die Großen. | +20 % Schaden gegen Bosse und Elite | Start |
| Verbogener Nagel | Volle Kisten. | Munitionskisten enthalten 50 % mehr | Start |
| Kerzenstummel | Licht findet Risse. | Mit eingeschalteter Lampe (F) leuchten brüchige Wände | erste Geheimkammer gefunden |

Startpool: 23 Items. Die übrigen 19 werden freigeschaltet.

### Ampullen (Effekte pro Run zufällig auf Farben verteilt)

Heilung 40 · Blutrausch (10 s +30 % Schaden) · Panzerhaut +15 · Hellsicht (brüchige Wände dieser Ebene leuchten) ·
**Schwindel** (5 s schwankende Kamera) · **Bleifuß** (−10 % Lauftempo bis zur nächsten Ebene) ·
Brechreiz (du spuckst 3× Galle nach vorn) · Glück +1

Pro Run werden 6 der 8 Effekte auf die 6 Farben verteilt, mindestens einer davon ist schlecht. Ampullen gibt es
beim Krämer (4 Zähne), in Truhen und selten von Gegnern.

## 11. Freischaltungen (Meta, über den ArcadeStore)

**Entschieden: Freischalten.** Zu Beginn liegen 23 Items in den Pools, die übrigen 19 kommen über Erfolge dazu.
Die Bedingungen stehen in der Spalte „Frei“ in Abschnitt 10.

- Freischaltungen werden aus den Spielstatistiken im ArcadeStore berechnet (`unlockedItems(stats)`), ein eigenes
  Store-Feld braucht es dafür nicht. Statistiken: `runs`, `kills`, `severs`, `bestFloor` (gab es schon) und neu
  `decaps`, `explodes`, `bossKills`, `pacts`, `secrets`, `transforms`. Sie werden am Run-Ende mit
  `recordSession` gebucht.
- Die Arcade-Credits bleiben davon getrennt. Items kann man **nicht** kaufen.
- **Sammlung** im Titel- und Todesbildschirm: entdeckte Items mit Icon, Name und Kurztext, alle anderen als
  Silhouette (wie Isaacs Collection Page). Auch hier steht keine Beschreibung. Gespeichert wird die Sammlung
  unter `omg-crawler-discovered` im Fortschrittsspeicher (`progressStorage`).
- Wenn am Run-Ende neue Items freigeschaltet werden, steht im Todesbildschirm „IM KELLER REGT SICH ETWAS ·
  N NEUE ITEMS“, ohne zu verraten, welche. Sie tauchen ab dem nächsten Run auf.

## 12. Darstellung

- **Sockel:** Steinsäule mit zwei Kerzen. Das Item schwebt und dreht sich darüber, als leuchtende Grundform in
  seiner Farbe (`icon`). Altar: dunkelrot, Schrein: hell, Krämer: Holz. Eigene Voxel-Modelle je Item sind noch
  offen.
- **Aufheben:** Laufen gegen den Sockel. Name und Kurztext erscheinen als großes Banner in der Bildmitte, mit
  Farbversatz-Glitch. Steht man vor einem Sockel, zeigt ein Hinweis Name und gegebenenfalls Preis.
- **Tauschen:** Wer ein aktives Item oder einen Talisman aufhebt, legt das alte auf den Sockel. Es ist erst wieder
  nehmbar, wenn man einen Schritt weg war.
- **HUD:** oben links eine Leiste mit kleinen Abzeichen der passiven Items, unten links Zähne, Schlüssel und
  Panzer (blau am Lebensbalken), unten Mitte die Felder für das aktive Item (E, mit Ladungs-Pips), den Talisman
  und die Ampullen (Q).
- **Tab-Übersicht:** Icons, Namen und Kurztexte der Items, dazu die aktuellen Endwerte (Schaden, Schlagtempo,
  Reichweite, Wucht, Lauftempo, Glück). An den Werten sieht man, was ein Item verändert hat. Unsichtbare Effekte
  (Explosionen, Blutung …) muss man selbst herausfinden.
- **Beschreibungen sind sichtbar:** im Banner beim Aufheben (gelb unter dem Kurztext), im Hinweis vor jedem
  Sockel (vor dem Kauf), in der Tab-Übersicht und in der Sammlung. Wandlungen zeigen ihre Wirkung ebenfalls.
- Ampullen bleiben unbekannt, bis man sie einmal getrunken hat. Danach zeigen sie Namen und Wirkung, weil die
  Zuordnung der Farben jeden Run neu ist.

## 13. Balancing-Ziele

- etwa 2 Items pro Ebene (Schatzkammer 1, plus Krämer, Geheimkammer, Elite oder Schlachtgrube anteilig)
- bis Ebene 5 ungefähr 8–10 Items. Ab Ebene 10 soll der Run sich „kaputt“ anfühlen, und das ist so gewollt.
- Die Gegnerzahl steigt schon pro Ebene. Mit Items braucht es eventuell zusätzlich Gegner-HP ×(1 + 0,06 ·
  Ebene).
- `runCredits` bleibt gedeckelt, damit Items nicht indirekt die Meta-Wirtschaft aufblähen.

## 14. Umsetzung

Alle neun Schritte des ursprünglichen Plans sind umgesetzt: Daten und Werte, Engine-Hooks, Sockel und HUD, Zähne,
Schlüssel, Schatzkammer und Krämer, aktive Items, Talismane und Ampullen, Elite und Pakt-Nische, Wandlungen,
Geheimkammer, Dornenpforte und Schlachtgrube sowie Freischaltungen und Sammlung.

**Geprüft:** `npm run test:crawler` (Daten, Pools, Werte, Pakte, Ampullen, Sonderräume auf 12 Ebenen × 25 Seeds)
und ein Durchlauf im Browser für jeden Raumtyp und jeden Effekt.

**Noch offen:**

- eigene Voxel-Modelle für die Items (bisher leuchtende Grundformen)
- Optik der Wandlungen am Spieler
- Balancing im echten Spiel: Gegner-HP ab Ebene 6 eventuell ×(1 + 0,06 · Ebene), Zahn- und Schlüsselraten
- Der Blut-Pool ist zu Beginn dünn (nur 1 Item frei). Bis mehr freigeschaltet ist, bietet der Blutaltar meist
  Schatz-Items zum kleinen Preis an.

## 15. Spielanalyse (Logging)

Ziel: sehen, wo Spieler gut durchkommen und wo das Spiel nachgebessert werden muss.

**Was aufgezeichnet wird** (je Run, anonym, [telemetry.js](../src/components/arcade/games/omgo-crawler/telemetry.js)):
zufällige Browser-ID (kein Name, kein Account), Seed, Nahkampfwaffe, Zahl der freigeschalteten Items und je Ebene:
Zeit, Kills je Gegnertyp und womit, Schaden am Spieler je Quelle (Gegnertyp, Elite, Spucke, Dornen, Explosion),
Leben am Anfang und Ende, Sonderräume (vorhanden, betreten, erledigt), genommene und liegen gelassene Items mit
Herkunft, Käufe, Zähne, Schlüssel, Pakte, aktive Items, Ampullen, Wandlungen. Am Ende: Ebene, Punkte, Zeit,
Todesursache (Quelle des letzten Treffers) oder „abgebrochen“, wenn das Spiel mitten im Run verlassen wird.

**Wohin:** Jeder Run landet lokal im Browser (`omg-crawler-runs`, die letzten 40) und wird an den Arena-Server
geschickt (`POST /crawler-api/runs`, [server/crawler-telemetry.mjs](../server/crawler-telemetry.mjs)), der ihn
bereinigt in die Arcade-Datenbank schreibt (Tabelle `crawler_runs`). Ohne Server (GitHub Pages, Artifact) bleiben
die Runs lokal, nicht verschickte werden beim nächsten Start nachgesendet. Im Dev-Modus gibt es im Titelbildschirm
„SPIELDATEN EXPORTIEREN (JSON)“.

**Auswerten:** `npm run crawler:report` (Optionen: `--days 7`, `--file runs.json`, `--out bericht.md`, `--json`).
Der Bericht zeigt:

- **Wo es hakt:** automatische Hinweise, z. B. Engstellen (Ebenen mit deutlich höherer Todesrate und der
  häufigsten Ursache), Gegner, die einen Großteil der Tode verursachen, ungewöhnlich lange Ebenen, Sonderräume,
  die kaum gefunden werden, Items, die oft liegen bleiben oder Runs auffällig verkürzen/verlängern, aktive Items,
  die nie benutzt werden, Waffen-Balance, knappe Schlüssel, ungenutzte Zähne, unbeliebte Pakte
- je Ebene: erreicht, gestorben, Todesrate, Zeit, Schaden, Leben am Ende, häufigste Todesursache
- Todesursachen und Schaden je Quelle, Waffen, Sonderräume, Pakte, Wirtschaft, Items (Quote, Ebene Ø, Δ zum Schnitt)

Die Schwellen für die Hinweise stehen in `buildHints` in `telemetry.js`. Damit sie greifen, braucht es einige Runs
(meist ab 5–8 je Ebene oder Item).

## Quellen

- [Item pools – Binding of Isaac Wiki](https://bindingofisaacrebirth.wiki.gg/wiki/Item_pools)
- [Item Quality – Binding of Isaac Wiki](https://bindingofisaacrebirth.wiki.gg/wiki/quality)
- [Devil Room – Binding of Isaac Wiki](https://bindingofisaacrebirth.wiki.gg/wiki/Devil_Room)
- [Transformations – Binding of Isaac Wiki](https://bindingofisaacrebirth.wiki.gg/wiki/Transformations)
- [Item Tags – Binding of Isaac Wiki](https://bindingofisaacrebirth.wiki.gg/wiki/Item_Tags)
