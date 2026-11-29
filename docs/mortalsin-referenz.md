# Mortal Sin – Referenzwerte

Stand der Recherche: 29.11.2026 · Spielversion: 1.0 (seit 29.08.2025)

**Quellen:** Community-Wiki [mortalsin.wiki.gg](https://mortalsin.wiki.gg) (alle 111 Seiten als Rohtext über die
MediaWiki-API ausgelesen), drei Steam-Guides (2023–2025), Steam-Shopseite. Das Fandom-Wiki
(mortal-sin.fandom.com) blockt automatische Zugriffe (HTTP 402) und ist nicht ausgewertet.

**Wichtig:** Das Spiel veröffentlicht kaum Zahlen, und die Community hat bisher keine Datamine-Tabellen erstellt.
Exakt belegt sind die Werte der Klassen, die Sin-Level-Boni, Fortschritt und Freischaltungen, Gold-Retention, die
Witch-Chance und die Prozentwerte der Schwüre. **Nicht öffentlich** sind Waffenschaden, Gegner-Leben und -Schaden,
das Parier-Fenster, Ausdauer- und Guard-Werte, Mana-Kosten, Drop-Raten und Schwierigkeits-Multiplikatoren. Im Wiki
sind die Felder Attack, Stun und Knockback bei allen Waffen leer.

⚠ = widersprüchliche oder veraltete Angabe

---

## 1. Grundmechanik

| Begriff | Wirkung |
| --- | --- |
| **Health / Attack / Defense / Speed / Luck** | Leben; Attack erhöht allen Schaden; Defense senkt erlittenen Schaden; Speed erhöht Bewegungs- **und** Angriffstempo; Luck erhöht Krit-Chance und seltene Funde |
| **Power Strike** | doppelter Schaden, löst viele Skills aus |
| **Critical Strike** | doppelter Schaden, Chance abhängig von Luck |
| **Parry** | gut getimter Block. Kostet **keine Ausdauer**, macht den nächsten Angriff zum **Whirlwind** und löst eine **Explosion** aus |
| **Block** | füllt einen Guard-/Poise-Balken; ist er voll, kann man kurz nicht blocken. Mit Fluch *Crushing Blows* nur ~3 Blocks bei vollem Balken. Blocken senkt die Waffen-Haltbarkeit (Mana) |
| **Bash** | Sekundärangriff, gedrückt halten = Sprint, wirkt als Dash |
| **Kick** | Sekundärangriff mit mehr Rückstoß; in Challenge-Portalen = Sprung |
| **Thrust** | Stoß in Kombos, gedrückt halten = mehr Schaden; löst Thrust-Skills aus |
| **Whirlwind** | Drehangriff in drei Varianten: Full, One, Half (Anzahl Drehungen) |
| **Ability** | klassenspezifisch (Taste R), oft Start von Kombos |
| **Invincibility** | Kreisanzeige ums Fadenkreuz zeigt die Restzeit |
| **Combo-Meter** | Kombos (Aktionsketten vor Ablauf des Timers) füllen ihn. Jede Combo-Stufe gibt **Gold- oder Trank-Essenz und Unverwundbarkeit**. Wiederholte gleiche Aktionen bringen weniger; Kisten zerschlagen frischt den Timer auf; Blocken unterbricht ihn nicht und gibt Meter |
| **Mana** | Waffen und Rüstung verbrauchen Mana (beim Angreifen, bei Skill-Auslösung, bei erlittenem Schaden). Ohne Mana: weniger Schaden, Skills und Spezialeffekte aus. Skills kosten einen Prozentsatz des Max-Manas ihres Slots (Wert unbekannt) |
| **Wizard Oil** | stellt Mana aller Ausrüstungsteile teilweise her |
| **Zerstückelung** | Gliedmaßen, Kopf und Torso haben eigene HP, der Torso am meisten. Jede Abtrennung senkt die Max-HP des Gegners. Kopf ab: Gegner schlägt wild um sich; Arme ab: nur noch Tritte, volles Tempo; Beine ab: greift an, aber sehr langsam |
| **Sin Level** | erhöht alle Stats (siehe 4.1), kommt von Elites oder aus dem Hub |
| **Item Level** | bestimmt die Qualität der Funde, steigt mit Fortschritt und Flüchen |

**Kombo-Schlüsselwörter:** Fast Windup (ignoriert die Verlangsamung des Power Strikes), Hit Cancel, Cancels Attack
Recovery, Resets Combo Chain, Dash On Use, Shock On Use (Explosion + Betäubung), Stun On Use, Freeze On Hit,
Explode On Hit, Invincibility, Resets Ability Cooldown (alle x s oder gegen Leben), Power Overwhelming
(Wizard-Oil-Schadensbuff).

**Ausrüstungs-Seltenheit:**

| Farbe | Inhalt |
| --- | --- |
| Weiß | 1 Stat |
| Blau | 2 Stats |
| Orange | 1 Stat + 1 Skill-Stufe |
| Lila | keine Stats, 2 Skill-Stufen |
| Pink | 2 Stats + 1 Skill-Stufe |
| Unique | eigener Exklusiv-Skill, sehr selten |

Waffen würfeln keine Stats (Patch Juli 2025: dafür mehr Skill-Stapel). Ihr Grundschaden hängt **nur von Item Level
und Waffentyp** ab. 4 Rüstungsslots: Helm, Rüstung, Handschuhe, Stiefel. Skills auf Rüstung bleiben über Loops
erhalten.

---

## 2. Klassen (16)

| Klasse | HP | Atk | Def | Spd | Luck | Fähigkeit | Startwaffe | angeborene Skills | Freischaltung |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Berserker** | 150 | 5 | 0 | 30 | 0 | **Charge**: Dash, nächster Angriff kurz unverwundbar; Abklingzeit sinkt durch Nicht-Whirlwind-Angriffe | Hundred Man Slayer | Berserker Rage (Stufe 2), Fluch *Brand of Sacrifice* | Startklasse (ab 1.0) |
| **Gladiator** | 120 | 5 | 15 | 10 | 5 | **Battle Cry**: Schaden, Betäubung, Rückstoß rundum | Axe | Quake, Iron Grip | Spielerlevel |
| **Duelist** | 100 | 0 | 0 | 10 | 5 | **Blade Dance**: nächster Angriff = schneller, kurzer Whirlwind | Katanas | Hot Streak (2) | „Starting class“ laut Infobox ⚠ (Text: 10. Klasse) |
| **Reaper** | 75 | 5 | 0 | 20 | 10 | **Bone Saw**: kurz unverwundbar, sägt durch Gegner | Sickle | Soul Cleave (2) | Spielerlevel (sehr früh) |
| **Paladin** | 150 | 0 | 20 | 0 | 0 | **Holy Spirit**: Blocken und Bash lösen durchdringenden Magieschild aus | Morning Star | Body Slam, Sin Ward | Spielerlevel (sehr früh) |
| **Mage** | 90 | 10 | 0 | 0 | 10 | **Time Stop**: friert alle Gegner und Fallen ein | Spectral Mace | Clarity (2) | Spielerlevel |
| **Monk** | 120 | 5 | 10 | 20 | 0 | **Dragon Punch**: unverwundbarer Aufwärtshaken mit Explosion | unbewaffnet | Fists of Steel, Roundhouse Kick | Spielerlevel |
| **Pirate** | 100 | 10 | 0 | 10 | 0 | **Blackpowder Bomb**: Bombe, explodiert beim Aufprall | Pistol & Scimitar | Sniper, Mana Surge | Spielerlevel |
| **Hunter** | 105 | 0 | 0 | 5 | 5 | **Vanish**: kurz unverwundbar, unsichtbar, schneller | Spear | Headhunter (2) | Spielerlevel |
| **Vampire** | 90 | 0 | 10 | 0 | 0 | **Blood Boil**: unverwundbar, Schaden rundum, nächster Angriff heilt viel | Blood Cross | Bloodthirst (2), Bloody Palm; **keine Heiltränke** | Spielerlevel |
| **Struggler** | 100 | 5 | 5 | 5 | 5 | **Awaken**: unverwundbar, etwas Combo-Meter, Meter läuft nicht ab | Sword | keine; alle Waffen, jeder Skill meisterbar | Spielerlevel (früher Startklasse) |
| **Hoarder** | 100 | 5 | 5 | 5 | 5 | **Hoard**: doppelte Essenz, garantierte Essenz-Drops, zieht Essenz an, kurz unverwundbar | unbewaffnet, **keine Waffen** | Overpower (2), Fists of Steel | Absolution mit **≥ 100.000 Gold-Essenz** |
| **Martyr** | 50 | 10 | 10 | 10 | 10 | **Doom**: +Schaden je Fluch (Fandom: **+10 % pro Fluch**) | Sinblade | startet mit **6 zufälligen Flüchen** | Spielerlevel |
| **Stalker** | 65 | 0 | 0 | 30 | 0 | **Smoke Bomb**: alle Gegner desorientiert, greifen nicht an | Cleaver | Waveblade, Inner Fire | Absolution in **≤ 30 Minuten** |
| **Warlock** | 60 | 0 | 10 | 5 | 5 | **Dualcast**: Stab-Zauber sofort und ohne Mana; Paraden setzen die Abklingzeit zurück | Hellfire Staff | Reactive Mind, Perfectionist | Spielerlevel |
| **Enigma** | zufällig | zufällig | zufällig | zufällig | zufällig | **Wildcard**: zufällige Fähigkeit einer anderen Klasse; 6 zufällige Kombos | zufällig | keine | Absolution mit **6 verschiedenen Klassen** |

Die genauen Spielerlevel für die Freischaltungen stehen in keiner Quelle.

### 2.1 Waffenpools

| Klasse | Waffen |
| --- | --- |
| Berserker | Hundred Man Slayer, Two Hundred Man Slayer, Divine Radiance, Ram Dao |
| Gladiator | Axe, Sword, Hammer, Devil Arm, Sinblade, Cleaver, Cleavers |
| Duelist | Katanas, Rapiers, Twinspears, Cleavers, Two Hundred Man Slayers, Pistols, Pistol & Scimitar ⚠ (noch zu prüfen) |
| Reaper | Sickle, Scythe, Spirit Drill |
| Paladin | Morning Star, Longsword, Sceptre, Divine Judgement, Hammer |
| Mage | Spectral Mace, Hellfire, Blizzard, Mortal Coil, Soul Lance, Spirit Drill |
| Monk | Guan Dao (sonst Fäuste) |
| Pirate | Pistol & Scimitar, Pistols, Axegun, Cannon |
| Hunter | Spear, Serpent Stinger, Twinspear, Halberd, Guan Dao, Divine Judgement, Sword |
| Vampire | Blood Cross, Blood Ritual, Blizzard, Spectral Mace |
| Stalker | Cleaver, Cleavers, Sickle, Rapiers, Soul Lance |
| Warlock | Hellfire, Blizzard, Mortal Coil, Soul Lance, Scythe |
| Struggler, Martyr, Enigma | alle Waffen |
| Hoarder | keine |

### 2.2 Kombos (Beispiele, vollständig im Wiki)

Jede Klasse hat 6–8 feste Kombos aus Attack, Bash, Kick, Thrust, Whirlwind, Ability.

| Klasse | Kombo | Eingabe | Eigenschaften |
| --- | --- | --- | --- |
| Berserker | Dragon Slayer | Kick → Attack → Bash → Attack | Fast Windup / Power Strike |
| Berserker | Rage Spike | Ability → Thrust | Cancels Recovery / Stun On Use / Hit Cancel / Thrust |
| Berserker | Second Wind | Whirlwind → Kick → Bash → Whirlwind | Fast Windup / Power Strike / Resets Chain / Half Whirlwind |
| Gladiator | Slam | Bash → Attack | Power Strike |
| Gladiator | Recklessness | Ability → Thrust → Bash → Whirlwind → Attack | Power Strike / Cancels Recovery / **Resets Ability Cooldown alle 12 s** / Explode / Dash |
| Paladin | Crusade | Whirlwind → Thrust | … / Resets Ability Cooldown alle **9 s** / Explode / Dash / Invincibility |
| Duelist | Encore | Kick → Bash → Attack → Bash → Attack | … / Resets Ability Cooldown alle **10 s** / Dash |
| Mage | Evocation | Bash → Kick → Staff → Bash → Whirlwind | Resets Ability Cooldown alle **16 s** / Power Overwhelming / Full Whirlwind |
| Monk | Dragon's Fang | Bash → Kick → Ability → Weapon → Weapon | … / Resets Ability Cooldown alle **8 s** / Explode / Dash / Thrust |
| Reaper | Time of Death | Ability → Whirlwind → Bash → Kick → Bash → Kick → Bash | Resets Ability Cooldown alle **12 s** / Stun On Use |
| Martyr | Final Requiem | Ability → 3× Attack → Thrust → 3× Attack → Whirlwind (8 Schritte) | Resets Ability Cooldown alle **5 s** / Explode / Shock / Freeze / Dash / Invincibility / Full Whirlwind |
| Warlock | Nightmare | Whirlwind → Ability → Whirlwind → Bash → Whirlwind | … / Resets Ability Cooldown alle **30 s** |
| Hoarder | Vault Breaker | Bash → Kick → Bash → Punch → Punch | Fast Windup / Power Strike / Explode / Shock / Freeze / Dash / Invincibility / Hit Cancel |

**Kombo-Länge = Belohnung:** Kurze Kombos haben 1–2 Eigenschaften, lange (5–8 Schritte) stapeln Explosion,
Unverwundbarkeit und das Zurücksetzen der Fähigkeit.

---

## 3. Waffen (35) und Rüstung

| Waffe | Art | Tempo | Waffe | Art | Tempo |
| --- | --- | --- | --- | --- | --- |
| Axe | Nahkampf | mittel | Pistols | Fernkampf | schnell |
| Cleaver | Nahkampf | schnell | Pistol & Scimitar | Fernkampf | mittel |
| Cleavers | Dual | schnell | Axegun | Fernkampf | mittel |
| Devil Arm | Nahkampf | mittel (lähmt) | Cannon | Fernkampf | träge |
| Divine Radiance | Nahkampf | träge | Hellfire | Stab | mittel |
| Divine Retribution | Nahkampf | mittel (alle Klassen) | Blizzard | Stab | mittel (friert alles ein) |
| Divine Judgement | Nahkampf | mittel | Mortal Coil | Stab | mittel (langsamer, durchdringender Schädel) |
| Guan Dao | Nahkampf | träge | Soul Lance | Stab | mittel (durchdringender Strahl) |
| Halberd | Nahkampf | träge (beste Reichweite) | Spirit Drill | Stab | ? (bohrt aus großer Entfernung) |
| Hammer | Nahkampf | träge (trifft mehrere) | Spectral Mace | Stab | ? |
| Hundred Man Slayer | Nahkampf | träge | Blood Cross | Blut-Stab | ? |
| Two Hundred Man Slayer | Dual | träge | Blood Ritual | Spezial-Geschoss | mittel |
| Katanas | Dual | mittel | Sceptre | Nahkampf | mittel |
| Longsword | Nahkampf | schnell | Morning Star | Nahkampf | mittel |
| Rapiers | Dual | schnell | Ram Dao | Nahkampf | träge |
| Twinspears | Dual | mittel | Scythe | Nahkampf | träge |
| Sickle | Nahkampf | schnell | Serpent Stinger | Nahkampf | träge |
| Sinblade | Nahkampf | mittel (hohe Chance auf Skill *Judgement*) | Spear | Nahkampf | mittel |
| Sword | Nahkampf | mittel | Unarmed | Nahkampf | schnell |

Quellen der Waffen: Leichen plündern, Quests, Kisten, Crafting-Amboss, Witch-Shop.

### 3.1 Unique-Ausrüstung

| Slot | Item | Wirkung |
| --- | --- | --- |
| Rüstung | Bloodhide | *Blood Magic*: Skills kosten Leben statt Mana (stark reduziert), Max-HP stark erhöht |
| Rüstung | Sparkcoil | *Static Discharge*: Bash löst Schockwelle aus (skaliert mit Bash-Schaden), 1× pro Combo-Stufe |
| Rüstung | Stormplate | *Arc Lash*: Blocken löst Schockwelle aus (skaliert mit Defense) |
| Handschuhe | Caestus / Claws | Faustschaden und Reichweite stark erhöht (Caestus: langsamer) |
| Handschuhe | Crystal Fang | *Glass Reaver*: aller Schaden stark erhöht, Max-HP gesenkt |
| Handschuhe | Divino's Decree | *Finger of Death*: Stöße feuern Todesstrahlen (skaliert mit Thrust-Schaden) |
| Handschuhe | Teraminkla's Grasp | *Hellwheel*: Power-Strike-Whirlwinds lösen Flammen aus |
| Stiefel | Guillotine | Tritt-Schaden und -Reichweite erhöht |
| Stiefel | Infernal Treads | *Ember Wake*: beim Aufladen schnell, Feuer-Irrlichter, nicht betäubbar |
| Stiefel | Phantom Treads | *Ghost Skin*: Chance, Schaden auszuweichen (nach Luck) |
| Stiefel | Spectral March | *Soul Conduit*: Tritt beschwört Leerenklingen und wirkt alle Zauber, 1× pro Combo-Stufe |
| Helm | Calistra's Embrace | *Singularity*: jede Combo-Stufe ein Schwarzes Loch |
| Helm | Enimatik's Eclipse | *Sinburst*: Fähigkeit löst verzögerte Explosion aus |
| Helm | Neuroshard Helm | *Synaptic Freeze*: Zeit steht still, solange man unsichtbar ist |

---

## 4. Fortschritt

### 4.1 Sin Level (pro Stufe)

| Health | Attack | Defense | Speed | Luck |
| --- | --- | --- | --- | --- |
| **+5** | **+2** | **+2** | **+2** | **+2** |

Bis zu **4 Sin Level zum Start** über Meilensteine: Trial of Resolve A, B, C und Vessel C-5. Quellen: Elites (immer
1 Sinful Essence), Challenge-Portale, Scares (mit Schwur *Feast of Fright*, max. 6 pro Ebene), Kauf im Hub (Preis
steigt).

### 4.2 Run-Aufbau

- Hub → **3 von 4 Gebieten** (Dungeon, Cave, Forest, Vessel) in beliebiger Reihenfolge. Ein abgeschlossenes Gebiet
  ist im selben Run gesperrt.
- Jedes Gebiet hat Varianten **A / B / C** mit je **5 Ebenen**. Die Variante hängt davon ab, wann im Run man das
  Gebiet betritt (1., 2. oder 3. Gebiet).
- Ebenen bestehen aus **Bodenplatten**, die Türen öffnen und meist eine Arena-Welle starten. Am Ende ein blaues
  Portal, unterwegs rote Challenge-Portale (Parkour) und rote Statuen (Fluch entfernen).
- Nach jedem Gebiet optional ein **Trial of Resolve** (3 Wellen fast aller Gegner mit allen Elite-Kräften, keine
  Fallen).
- Nach einem C-5: **Maw of Sin** mit dem Endgegner *Embodiment of Sin*. Danach **Loop** möglich: härtere Gegner und
  zusätzliche Gegnertypen (Cutthroats, Devourers, Dead Shots, Boomers, Cursed Kings).
- **Wahrer Endboss (Enimatik):** NPC Helena auf Stufe 8 (schaltet *Divine Retribution* frei), alle 3 Trials in einem
  Run, alle 3 Schwüre im Run genommen.
- Skill-Wahl: **1 aus 3** (für Gold neu würfeln). Fluch-Kugeln: Fluch gegen dauerhaftes Item Level und einen Stat-Bonus.

### 4.3 Gebiete freischalten

| Gebiet | Freischaltung |
| --- | --- |
| Dungeon | Start |
| Cave | Dungeon A-5 |
| Forest | Dungeon B-5 oder Cave B-5 (Area-Liste: Cave C-5 ⚠) |
| Vessel | Dungeon C-5, Cave C-5 **und** Forest C-5 |
| Trial of Resolve | Dungeon A-5 **und** Cave A-5 |
| Maw of Sin | ein beliebiges C-5 |

### 4.4 Dauerhafte Belohnungen je Ebene

| | A-2 | A-3 | A-4 | A-5 |
| --- | --- | --- | --- | --- |
| Dungeon | Vitality Overwhelming (Heiltrank → kurz unverwundbar) | +1 Heiltrank zum Start | Crafting-Amboss | Trial of Resolve (mit Cave A-5) |
| Cave | Power Overwhelming (Wizard Oil → kurz mehr Schaden) | +1 Wizard Oil zum Start | Trank-Shop | Trial of Resolve (mit Dungeon A-5) |
| Forest | Hammer | +5.000 Gold-Retention | Caestus | Mortal Coil |
| Vessel | Inscription (1 Questbelohnung mehr speichern) | Max-Heiltränke +1 | Purifier's Oath (Fluch entfernen → 1 Sinful Essence) | Barter Boon (mehr Gold beim Verkauf) |

| | B-2 | B-3 | B-4 | B-5 |
| --- | --- | --- | --- | --- |
| Dungeon | Halberd | Kombo *Eye of the Storm* | Demonic Tutor (Skills im Hub kaufen) | Forest |
| Cave | Blizzard | Kombo *Second Wind* | Sinful Offering (Stats im Hub kaufen) | Forest |
| Forest | +10.000 Gold-Retention | Kombo *Instability* | Quick Step (längerer Dash, kurz unverwundbar) | Soul Lance |
| Vessel | Inscription | Max-Wizard-Oil +1 | +5.000 Gold-Retention | Parting Gift (Scares lassen Essenz fallen) |

| | C-2 | C-3 | C-4 | C-5 |
| --- | --- | --- | --- | --- |
| Dungeon | Focused Strike (Stöße mehr Schaden) | Devil Arm | +5.000 Gold-Retention | Vessel (alle drei C-5 nötig) |
| Cave | Manifest Weapon (jede Combo-Stufe eine rotierende Axt) | Two Hundred Man Slayer | +5.000 Gold-Retention | Vessel |
| Forest | Sin Ward (Parade beschwört rotierendes Kreuz) | Spirit Drill | +5.000 Gold-Retention | Vessel |
| Vessel | +5.000 Gold-Retention | Goldthread Blessing (leicht mehr Gold) | +10.000 Gold-Retention | Sin Affinity (+1 Sin Level zum Start) |

Trials of Resolve A, B, C: je **Sin Affinity** (+1 Sin Level zum Start). Finales Trial (nach dem Embodiment of Sin
mit allen 3 Trials): **Sinblade**.

**Gold-Retention gesamt:** 6 × 5.000 (Forest A-3, Vessel B-4, Dungeon C-4, Cave C-4, Forest C-4, Vessel C-2) plus
2 × 10.000 (Forest B-2, Vessel C-4) = **50.000 Gold**, die zwischen Runs erhalten bleiben können. Ohne Freischaltung
verfällt Gold nach dem Run. ⚠ Die Gold-Essence-Seite nennt Vessel C-1 statt C-2 und bei Vessel B-4 einen
Tippfehler-Text.

### 4.5 Gold und Hub-Dienste

Gold kommt von Kills, Töpfen und Kisten, Verkäufen, Challenge-Portalen und Quests. Im Hub: Crafting-Amboss,
Trank-Shop, Demonic Tutor (Skills), Sinful Offering (Stats, steigender Preis), Fluch-Reinigung. Passives neu würfeln
kostet eine kleine Gebühr.

### 4.6 Tränke

- **Heiltrank** (über Vital Essence aufgeladen) und **Wizard Oil** (über Magic Essence). Essenz bei vollen Tränken
  verfällt.
- Essenz kommt von Kills, Statuen, Töpfen und Kisten oder aus dem Shop (1 ganze Ladung).
- Zum Boss-Raum gibt es eine kleine Auffüllung.
- Vampire und Hoarder: keine bzw. andere Heilung.

---

## 5. Gegner

Gegner-Leben, -Schaden und -Tempo sind nicht öffentlich. Bekannt sind Typ, Verhalten und Gebiet.

| Gebiet | Nahkampf | Fern / Beschwörer | Boss |
| --- | --- | --- | --- |
| **Dungeon** | Zombie (Sandsack), Wraith (schlägt selten zurück, Parade macht ihn harmlos), Sword Knight (parieren, dann Flurry) | Fire Wraith (hohe Priorität) | **Baron of Sin** (Beine zuerst) |
| **Cave** | Mummy (hinterlässt Giftpfütze), Haruspex (stürmt heran), Spear Knight (größere Reichweite als erwartet) | Haruspex Summoner | **Apostle** (sehr ausweichend, zielsuchende Geschosse, parierbar) |
| **Forest** | Maniac (Sichel, Angriffsfolge), Metamorph (Fleischschild), Spear Knight | Zealot (beschwört, Geschosse aus der Ferne) | **Lord of Redemption** (beschwört Zealots, zielsuchende Schädel → parieren) |
| **Vessel** | Cutthroat (Angriffsfolge tötet fast; parieren oder zuerst treffen), Devourer (Schwanz-Keule rundum) | Dead Shot (fast sofortiger Treffer mit Anzeige), Boomer (Kanonenkugeln, Bomben mit Flächenschaden; „der gefährlichste normale Gegner“) | **Cursed King** (sehr schnell, Parade öffnet ihn) |
| **Maw of Sin** | alle, plus Loop-Gegner | alle | **Embodiment of Sin**: 3 Angriffsarten (Schlag + Überkopf-Keule, zielsuchende Schädel, Scares). Statuen mit Tränken und 4 Leichen mit Waffen im Arena-Rand. Droppt 1 Sin Token |

**Besondere Gegner:** Immortal Construct (unsterblicher Verfolger, packt zu), Witch, Divino, **Scares** (erscheinen
beim Erkunden, Plündern, in Arenen, von Elites; packen den Spieler; Warnung vor dem Angriff).

**Elites:** stärkere Werte, Spezialeffekte je Typ, spawnen Scares, droppen garantiert 1 Sinful Essence.

**Fallen:** Dungeon (Spike Traps, Rotors), Cave (Wall Spikes, Rotors, Guillotines), Forest (Saw Traps, Swinging
Branches, Floor Thorns), Vessel (Cannons, Rotating Saws), überall: Death Hand, Observers, Ghastly Visage.

---

## 6. Skills (51)

| Skill | Wirkung |
| --- | --- |
| Alchemist | Trinken löst Schockwelle aus, schnelleres Trinken |
| Arc Lash | Blocken löst Schockwelle aus (skaliert mit Defense) |
| Berserker Rage | unverwundbar während Power-Strike-Whirlwind |
| Blood Magic | Skills kosten Leben statt Mana, Max-HP stark erhöht |
| Bloodthirst | Heilung beim Kill |
| Bloody Palm | Faust-Power-Strikes lösen Blutkugel aus (kostet Leben, heilt beim Ablauf) |
| Body Slam | Bash-Schaden steigt mit Defense |
| Chain Strike | jeder weitere Treffer im selben Schlag macht mehr Schaden (nur Nahkampf) |
| Chains of Ice | abgetrennte Beine frieren Gegner in der Nähe ein, längeres Einfrieren |
| Cheat Death | unverwundbar beim tödlichen Treffer, kann Ausrüstung zerstören |
| Clarity | Fernkampfwaffen verbrauchen weniger Mana |
| Combo Mastery | mehr Combo-Meter und längere Dauer |
| Combustive Rush | Rennen löst Explosion aus; in Fallen gestoßene Gegner explodieren |
| Deliverance | Scares lassen sofort los, Unverwundbarkeit |
| Echo | alle Geschosse wiederholt |
| Ember Wake | schneller beim Aufladen, Feuer-Irrlichter, nicht betäubbar |
| Escape Artist | weniger Schaden durch Fallen und Gift, höheres Mindesttempo |
| Finger of Death | Stöße feuern Todesstrahlen |
| Fists of Steel | mehr Faustschaden; unbewaffneter Block verhindert allen Schaden (kostet Mana) |
| Focused Strike | Stöße mehr Schaden |
| Fracture | Geschosse teilen sich |
| Ghost Skin | Ausweichchance nach Luck |
| Glass Reaver | viel mehr Schaden, weniger Max-HP |
| Headhunter | Enthauptung kann sofort töten (Nahkampf) |
| Heavy Strike | langsame Power Strikes mehr Schaden + Dash |
| Hellwheel | Power-Strike-Whirlwinds lösen Flammen aus |
| Hot Streak | nach Krit ist der nächste Angriff ein verstärkter Krit |
| Icy Veins | erfolgreiche Blocks frieren den Angreifer ein, mehr Schaden gegen Gefrorene |
| Indomitable Spirit | kurz immun nach erlittenem Schaden |
| Inner Fire | Tritt feuert Feuerball |
| Iron Grip | Nahkampfwaffen weniger Mana pro Treffer |
| Judgement | mehr Explode-On-Hit-Schaden |
| Mana Battery | Wizard-Oil-Ladung beim Kill |
| Manashield | weniger erlittener Schaden |
| Mana Surge | jede Combo-Stufe stellt Mana her |
| Manifest Weapon | jede Combo-Stufe eine rotierende Axt |
| Overpower | Aufladen füllt Combo-Meter und löst Schockwellen aus |
| Perfectionist | Paraden geben kurz Tempo und Unverwundbarkeit |
| Quake | Power Strikes lösen Schockwelle aus |
| Quickstep | längerer Dash, kurz unverwundbar |
| Reactive Mind | Parade löst sofort Fernkampfwaffen aus |
| Regenerator | regeneriert Leben nach Schaden |
| Roundhouse Kick | Roundhouse-Tritt mit mehr Schaden und Rückstoß |
| Shared Misery | Zerstückelung kann Gegner in der Nähe mit-zerstückeln (Nahkampf) |
| Sin Ward | Parade beschwört rotierendes Kreuz |
| Sinburst / Singularity / Soul Conduit / Static Discharge / Synaptic Freeze | siehe Unique-Ausrüstung (3.1) |
| Sniper | Kopfschuss kann sofort töten (Fernkampf) |
| Soul Cleave | Power Strikes lösen Magie-Axt aus |
| Soul Siphon | mehr Essenz |
| Temporal Rift | Halten von Angriff oder Block verlangsamt Gegner in der Nähe |
| Thorns | erlittener Schaden löst Explosion aus |
| Transcendence | kürzere Fähigkeits-Abklingzeit |
| Unyielding Faith | Paraden heilen und lösen Explosion aus |
| Volatility | Gegner können beim Tod explodieren (Nahkampf) |
| Vortex | Whirlwind zieht Gegner heran, schnellerer Whirlwind |
| Waveblade | Power Strikes lösen Magie-Klinge aus |

---

## 7. Flüche, Schwüre, Quests

### 7.1 Flüche (19)

Optional; geben zufällige Boni, gefährlichere mehr. Entfernen über Statue, Quest oder Loop. Martyr startet mit 6.

| Fluch | Wirkung |
| --- | --- |
| Arcane Fragility | Ausrüstung ohne Mana zerbricht |
| Brand of Sacrifice | Gegner bemerken dich früher, aggressiver |
| Chilling Horror | Scares verlangsamen Bewegung und Angriffe |
| Chilling Remains | Gegner hinterlassen manchmal Frostboden (verlangsamt) |
| Crushing Blows | mehr Mana-Schaden an Ausrüstung und mehr Guard-Schaden |
| Deadly Horror | Scares feuern Geschosse |
| Deadly Traps | Fallen machen mehr Schaden |
| Durable Enemies | mehr Gegner-Leben |
| Eclipse | Bosse mit Elite-Kräften und mehr Leben |
| Faster Enemies | Gegner bewegen sich und greifen schneller an |
| Fractured Limbs | Zerstückelte können einen Klon erzeugen |
| Hunter's Mark | unsterblicher Verfolger, wenn man zu lange in einer Ebene bleibt |
| Last Stand | Zerstückelte können explodieren, wenn sie treffen |
| Raging Spirits | Gegner feuern manchmal beim Tod ein Geschoss |
| Resurrection | alle Bodenplatten drücken → alle Gegner kehren zurück |
| Toxic Remains | Gegner hinterlassen manchmal Ätzgas (zieht Mana) |
| Unholy Rage | Zerstückelte können in Raserei geraten |
| Vengeful Remains | Gegner rufen beim Tod manchmal einen Scare |
| Wild Strikes | Gegner können kritisch treffen |

**Mögliche Boni (Werte zufällig):** + Item Level (immer), + % Health/Attack/Defense/Speed/Luck, + % Tritt-,
Bash/Faust-, Power-Strike-Schaden, + % Wizard-Oil-Mana, + % Trank-Heilung, + % Trank-Aufladung, + % Gold, − %
Mana-Verbrauch (Rüstung/Nahkampf/Fernkampf), + % seltene Funde.

### 7.2 Schwüre (Oaths)

Drei Schwur-Wahlen pro Run (Light, Trial, Ascension), je aus 6 zufälligen.

| Schwur | Wirkung |
| --- | --- |
| Crucible Path | alle Räume sind Arenen; Bosse droppen bis zu 3 Skill-Truhen |
| **Divine Grace** | Block wird durch **Ausweichen** ersetzt (kostet Guard, kurz unverwundbar); rechtzeitiges Ausweichen = Ausweich-Parade, nächster Angriff ist ein langsamer Power Strike mit **+400 %** Schaden |
| Feast of Fright | mehr Scares, die Sinful Essence droppen (max. **6 pro Ebene**) |
| Fractured Realms | verzweigte Ebenen mit Bodenplatten-Rätseln, mehr Belohnungen und Fallen |
| Gift of Insight | Ausrüstung gibt keine Stats, nur Skill-Stapel (mehr mit Seltenheit) |
| Gift of Might | Ausrüstung gibt keine Skills, Stats **+50 %**, Stat-Grenzen **+10 %** |
| Hollow Tribute | keine Loot-Räume, **+30 %** Gold |
| Providence Path | lange Korridore, Loot wird mit der Strecke besser |
| Sacred Flow | nur Shuffle-Kombos füllen das Meter, dafür doppelt |
| **Sacred Reflex** | **deutlich strengeres Parier-Fenster**, dafür mehr Meter und Schockwelle |
| Sanguine Flow | Abklingzeit-Reset-Kombos kosten Leben statt Timer |
| Snare of Avarice | jeder Raum entweder voller Fallen oder voller Belohnungen; Zerbrechliches kann Truhen droppen |
| Twisted Lineage | Gegner pro Raum zufällig, **+15 %** seltene Funde |

### 7.3 Quests (10)

Aberration (Mutanten töten), Ascension (Elites töten), Devil May Run (fliehenden Dämon jagen), Grasp of Horror
(Wellen überleben, Scares meiden), Hold the Line (Divino verteidigen), Immortal Construct (nicht packen lassen), Seal
of Slaughter (Kreis halten), Swiftness (Zeitlimit; Kills geben Zeit), Trail of Sin (verfluchte Zonen meiden), Walk
with Sin (bei der Hexe bleiben).

**Belohnungen (zufällig):** Fluch entfernen, Waffe oder Rüstung verbessern, 3 hochwertige Waffen oder Rüstungen
(1 wählen), viel Gold, passiven Skill auf Basis-Max. Belohnungen werden im Hub abgeholt (bis zu 4 speicherbar) und
leveln Helena.

### 7.4 Challenge-Portale

Optionale Parkour-Abschnitte (Tritt = Sprung) mit Essenz, Gold, Ausrüstung und Skills. **Herunterfallen kostet
Gold, Leben und zerstört ein zufälliges Ausrüstungsteil dauerhaft.** Mit **5 %** Chance pro Portal erscheint der
**Witch-Shop**: Unique-Ausrüstung gegen Sin Tokens, 1 Sin Token schon fürs Erreichen.

---

## 8. Was öffentlich nicht zu finden ist

- Waffenschaden, Betäubung, Rückstoß (im Wiki leer), Mana-Kosten in %
- Gegner-Leben je Körperteil, Gegnerschaden, Tempo, Angriffszeiten
- Parier-Fenster (nur „Sacred Reflex macht es deutlich strenger“), Guard-Balken, Dauer der Unverwundbarkeit
- Combo-Meter-Schwellen, Essenz-Mengen, Drop-Raten, Seltenheits-Chancen
- Schwierigkeitsstufen und ihre Multiplikatoren, Loop-Skalierung
- Spielerlevel für die Klassen-Freischaltungen

Diese Werte müssten im Spiel gemessen werden (Aufnahme mit Frame-Zählung) oder aus den Spieldateien kommen.

---

## 9. Erkenntnisse für OMGO CRAWLER

| Thema | Mortal Sin | OMGO CRAWLER | Folgerung |
| --- | --- | --- | --- |
| Run-Struktur | 3 von 4 Gebieten × 5 Ebenen, Boss je Gebiet, Endboss, Loop | endlose Ebenen, Schlächter alle 5 | Gebiete mit eigenem Gegner-Set, Fallen und Boss geben Runs ein Ziel und Abwechslung. Die Reihenfolge-Wahl (A/B/C je nach Zeitpunkt) ist eine elegante Schwierigkeitskurve. |
| Meta | Gebiets-Ebenen schalten dauerhaft Waffen, Kombos, Hub-Dienste, Gold-Retention frei | Kisten-Credits, Item-Freischaltung | Jede neue Ebene sollte etwas freischalten, auch bei Niederlage. |
| Parade | kein Ausdauer-Verbrauch, nächster Angriff wird Whirlwind, Explosion | kostet Haltung beim Gegner, lädt Item +1 | Parade direkt in eine **Angriffsbelohnung** umwandeln (Konter-Schlag), nicht nur Verteidigung. |
| Ausweichen | Standard ist Block/Parade; Schwur *Divine Grace* ersetzt Block durch Ausweichen (+400 % Konter) | Ausweichen und Block beide da | bestätigt: Ausweichen mit perfektem Timing kann ebenfalls einen Konter auslösen. |
| Kombos | feste Ketten aus 4 Grundaktionen, lange Ketten stapeln Effekte | 3er-Kombo + Wuchtschlag | Tritt und Bash/Dash als Kombo-Bausteine würden das Nahkampfsystem stark erweitern. |
| Combo-Meter | jede Stufe gibt Essenz und Unverwundbarkeit | – | Belohnt aggressives, abwechslungsreiches Spiel; passt zu unseren Items (Blutladung). |
| Zerstückelung | jede Abtrennung senkt Max-HP; Arme ab = nur noch Tritte, Beine ab = langsam | sehr ähnlich (Gliedmaßen, Kopf) | Bei uns schon gut. Mortal Sin nutzt es zusätzlich für Flüche (Klone, Explosionen, Raserei). |
| Ressourcen | Heiltrank + Wizard Oil (Mana für Waffen), beide über Essenz | Blutphiole über Globs | Mana als Waffen-Haltbarkeit wäre eine zweite Ressource. Für uns eher nicht nötig. |
| Flüche | 19 optionale Nachteile mit zufälligen Boni | Blutaltar (Max-HP) | Optionale Flüche sind eine gute zweite Art von Pakten. |
| Scares | ständige Umgebungsbedrohung, packt zu | – | Ein „Packer“-Gegner mit Warnung wäre eine einfache Druckquelle. |
| Klassen | 16, Werte HP 50–150, Speed 0–30 | 1 Spielfigur, Waffen aus Kisten | Unsere Kistenwaffen könnten Klassen-Rollen übernehmen (Fähigkeit + Start-Skill je Waffe). |
