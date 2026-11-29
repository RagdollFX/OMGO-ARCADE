
## 1. Grundregeln

### 1.1 Stat-Formel

```
Wert = Grundwert × (1 + Summe positiver Boni) × Produkt(1 − negative Boni) + flacher Bonus
```

Beispiel aus dem Wiki: 10 Schaden, +15 % und +40 %, −20 % und −30 %, +2 flach → 10 × 1,55 × 0,8 × 0,7 + 2 = **10,68**.
Positive Boni addieren sich, negative multiplizieren sich. Nachteile wirken dadurch stärker, als die Summe vermuten lässt.

### 1.2 Leben und Schaden

- Leben zählt in **Treffern**, nicht in Punkten. Figuren haben 2–7 HP, **Max-HP-Obergrenze 20**.
- Ausweichen (Dodge): Cap **70 %** (laut Runen-Seite 60 %, mit *Premonition* bis +15 %) ⚠. Jedes erfolgreiche Ausweichen
  senkt die Chance etwas, ein Fehlschlag setzt sie zurück. Erfolgreiches Ausweichen stößt Gegner weg. Mit aktivem
  Holy Shield ist Dodge 0 %.
- Mysterious Trees verursachen 1 Schaden bei Berührung.

### 1.3 XP und Level-up

- Jeder kleine Gegner lässt **1 XP** fallen. Elites: Truhe mit **36 XP** und einem Figuren-Upgrade. Bosse: keine XP, dafür ein Tome.
- Benötigte XP für ein Level:

| Level | Formel |
| --- | --- |
| 1–19 | 10 × Level − 5 |
| 20 | 16 × Level − 8 |
| 21–39 | 13 × Level − 6 |
| 40–59 | 16 × Level − 8 |
| 60+ | Level² |

  Bis Level 20 (Waffen-Evolution) sind das rund 2.000 XP, also etwa 2.000 Kills (eigene Rechnung).
- Pro Level-up **5 Karten** zur Wahl (4 ab Darkness 9). Das Spiel pausiert, danach werden alle Gegner vom Spieler weggestoßen.
- Shana darf pro Level einmal neu würfeln.

### 1.4 Statuseffekte

| Effekt | Wirkung | Bosse/Elites | Stapeln |
| --- | --- | --- | --- |
| **Burn** | 3 Schaden/s, 4 s (Stats-Seite: 3 s ⚠; Lasting Flame nennt 5 → 10 s ⚠) | normal | **stapelt**, jeder Stapel läuft einzeln ab |
| **Freeze** | 1,5 s festgehalten (vor 1.0: 3 s), kann sich nicht bewegen und nicht angreifen, macht aber Kontaktschaden | 0,3 s | stapelbar; mit hoher Feuerrate lassen sich Bosse festfrieren |
| **Curse** | nach **0,75 s** Schaden = **200 % Bullet Damage** | normal | – |
| **Lightning** | Einschlag **22 Schaden** (Spark: 5) | normal | – |
| **Smite** | 20 Schaden (Holy Arts) | normal | – |

Auffällig: Burn, Lightning und Smite sind **flache Werte**. Sie wachsen nur über eigene Boni (Intense Burn +35 %, Electro Mastery +12,
Tome of Elements +35 %). Curse und Frostbite skalieren dagegen mit dem Schaden bzw. den Max-HP des Gegners.

---

## 2. Upgrades (25 Bäume, 100 Upgrades)

**Aufbau jedes Baums:** Stufe 1 → zwei Stufe-2-Upgrades → Stufe 3 (eines der beiden Stufe-2-Upgrades reicht).
Jedes Upgrade gibt es **nur einmal**, ohne Stufen. Im Endlosmodus darf man jedes bis zu 3× nehmen.

### 2.1 Schaden und Waffe

| Baum | Stufe 1 | Stufe 2a | Stufe 2b | Stufe 3 |
| --- | --- | --- | --- | --- |
| Bullet Speed | **Take Aim**: Bullet Speed +30 %, Spread −15 | **Penetration**: Bullet Speed +15 %, Piercing +1 | **Sniper**: Bullet Speed +25 %, Bullet Damage +15 % | **Assassin**: Gegner unter 20 % HP sterben sofort |
| Damage | **Power Shot**: Bullet Damage +40 %, Knockback +20 % | **Big Shot**: Bullet Damage +45 %, Bullet Size +40 % | **Splinter**: Getötete Gegner zerplatzen in 3 Kugeln à 10 % Schaden | **Reaper Rounds**: Bullet Damage +20 %, Piercing +1, Kugeln durchdringen getötete Gegner zusätzlich |
| Fire Rate | **Rapid Fire**: Fire Rate +25 % | **Light Bullets**: Fire Rate +15 %, Max Ammo +1, Bullet Speed +15 % | **Rubber Bullets**: Bounce +1, Fire Rate +10 % | **Siege**: Schießen im Stehen verbraucht mit 40 % Chance keine Munition |
| Multi Shot | **Double Shot**: Projectiles +1, Spread +10, Bullet Damage −10 % | **Fan Fire**: Letzte Kugel feuert zusätzlich 10 Kugeln im Kreis à 15 % Schaden | **Split Fire**: zusätzliche Kugel nach hinten | **Fusillade**: Projectiles +1, Spread +15, Bullet Damage −25 %, verdoppelt die Grund-Projektile |
| Reload | **Quick Hands**: Reload Rate +20 %, Fire Rate +5 % | **Armed and Ready**: Reload Rate +10 %, Max Ammo +2 | **Fresh Clip**: Reload Rate +5 %, 1 s nach dem Nachladen +50 % Bullet Damage | **Kill Clip**: +5 % Reload Rate pro Kill, setzt sich beim Nachladen zurück |

### 2.2 Beschwörungen

| Baum | Stufe 1 | Stufe 2a | Stufe 2b | Stufe 3 |
| --- | --- | --- | --- | --- |
| Dragon | **Dragon Egg**: Ei schlüpft nach 3 min | **Aged Dragon**: +15 Schaden alle 60 s (auch im Ei) | **Trained Dragon**: +10 % Angriffstempo alle 60 s (auch im Ei) | **Dragon Bond**: Kugeln machen +10 % des Drachenschadens |
| Ghost | **Ghost Friend**: schießt schnell durchdringende Geschosse, 8 Schaden (1,25 Angriffe/s) | **Best Friends**: Fire Rate +10 %, Geist profitiert von deiner Fire Rate | **Ghost Wizard**: Geist-Geschosse brennen (6/s) und lösen deine On-Hit-Effekte aus | **Vengeful Ghost**: +1 Geschoss |
| Magic Lens | **Magic Lens**: rotierende Linse, Kugeln hindurch +30 % Schaden und Größe | **Igniting Lens**: Kugeln durch die Linse entzünden | **Refraction**: Kugeln durch die Linse +2 Bounce | **Focal Point**: alle Linseneffekte verdoppelt, Größe halbiert |
| Magic Scythe | **Magic Scythe**: Sense, 40 Schaden | **Shadowblade**: Sense verflucht, Curse-Schaden +15 % | **Windcutter**: Move Speed +10 %, Sense skaliert mit Move Speed | **Scythe Mastery**: Bullet Damage +10 %, Sense skaliert mit Bullet Damage |
| Magic Spear | **Magic Spear**: 2 Speere à 20 Schaden (0,77 Angriffe/s) | **Holy Spear**: +10 Schaden pro Max-HP | **Soul Drain**: jeder 500. Beschwörungs-Kill lässt ein Soul Heart fallen | **Soul Knight**: +15 Schaden pro erhaltenem Soul Heart |
| Trainer | **Trainer**: Summon Damage +30 % | **Pulsing Summons**: Summon Damage +20 %, Beschwörungen machen alle 2 s 50 Flächenschaden | **Feed the Beasts**: +1 % Summon Damage alle 15 Kills | **Bloodsuckers**: Summon Damage +10 %, jeder 500. Beschwörungs-Kill heilt |
| Frenzy | **Frenzy**: Summon Attack Speed +30 % | **Hellspawns**: +20 %, Beschwörungen brennen (3/s) | **Thunderspawns**: +20 %, 30 % Chance auf Blitz (22) | **Culling**: +15 %, 15 % Chance auf Sofort-Kill (keine Bosse) |

### 2.3 Statuseffekte

| Baum | Stufe 1 | Stufe 2a | Stufe 2b | Stufe 3 |
| --- | --- | --- | --- | --- |
| Electro | **Electro Mage**: jeder 2. Schuss ruft einen Blitz auf einen Gegner in der Nähe (22) | **Electro Bug**: Käfer ruft Blitze auf 2 Gegner | **Energized**: Blitztreffer füllen mit 20 % Chance 3 Munition auf | **Electro Mastery**: Blitzschaden +12, Blitzfläche +75 % |
| Ice | **Frost Mage**: 35 % Chance auf Freeze 1,5 s (Boss 0,3 s) | **Frostbite**: Einfrieren kostet 15 % Max-HP (Boss 1 %) | **Ice Shard**: Letzte Kugel feuert zusätzlich 3 Eissplitter, die einfrieren | **Shatter**: Gefrorene explodieren beim Tod, 7 % ihrer Max-HP als Flächenschaden |
| Pyro | **Pyro Mage**: 50 % Chance auf Burn (3/s) | **Fire Starter**: jeder 5. Schuss ein Feuerball, 40 Schaden + Burn in großer Fläche | **Intense Burn**: Burn Damage +35 % | **Soothing Warmth**: Burn heilt mit 0,05 % Chance (1 zu 2.000) 1 HP |
| Dark Arts | **Dark Arts**: 35 % Chance auf Curse (200 % Bullet Damage nach 0,75 s) | **Doom**: Curse +100 % Bullet Damage | **Wither**: Verfluchte nehmen +30 % Schaden | **Ritual**: +1 % Bullet Damage pro 10 Curse-Kills |
| Holy Arts | **Holy Arts**: nach der letzten Kugel Smite in der Nähe (20) | **Holy Might**: Smite +10 pro aktuellem HP | **Justice**: +1 Max-HP pro 500 Smite-Kills (max 3) | **Angelic**: alle 500 Smite-Kills 1 HP Heilung |

### 2.4 Verteidigung

| Baum | Stufe 1 | Stufe 2a | Stufe 2b | Stufe 3 |
| --- | --- | --- | --- | --- |
| Health | **Vitality**: Max HP +1 | **Anger Point**: bei Treffer 30 s Bullet Damage und Fire Rate +75 % | **Giant**: Max HP +2, Character Size +25 % | **Regeneration**: 1 HP alle 90 s |
| Holy Shield | **Holy Shield**: blockt einen Treffer, lädt in 2 min neu | **Divine Blessing**: Reload Rate und Move Speed +25 %, solange der Schild steht | **Divine Wrath**: solange der Schild steht, jede Sekunde ein Blitz (22) | **Stalwart Shield**: Schild lädt in 1 min |
| Evasive | **Evasive**: Dodge +20 % | **Nimble**: Dodge +10 %, Move Speed +10 % | **Tiny**: Dodge +5 %, Character Size −25 % | **Reflex**: Move Speed +15 %, Dodge wächst mit Move-Speed-Boni |
| Soul Heart | **Soul Shield**: 1 Soul Heart, alle 90 s eins dazu (max 3) | **Soul Expand**: 1 Soul Heart, Maximum +2 | **Soul Powered**: +10 % Schaden pro Soul Heart | **Soul Link**: 1 Soul Heart; geht eins verloren, verlieren alle Gegner 80 % Max-HP (keine Bosse) |

### 2.5 Allgemein

| Baum | Stufe 1 | Stufe 2a | Stufe 2b | Stufe 3 |
| --- | --- | --- | --- | --- |
| Pickup Range | **Magnetism**: Pickup Range +50 % | **Recharge**: Pickup Range +20 %, XP-Kugeln füllen mit 10 % Chance 1 Munition auf | **Watch & Learn**: Pickup Range +30 %, Vision Range +25 % | **Excitement**: Pickup Range +30 %, nach XP-Aufnahme 1 s Fire Rate +50 % |
| Move Speed | **Haste**: Move Speed +20 %, Fire Rate +5 % | **Blazing Speed**: Move Speed +10 %, entzündet beim Laufen Gegner in der Nähe (häufiger, je schneller) | **Run and Gun**: Walk Speed +100 % (Tempo beim Schießen) | **In the Wind**: alle 10 s Bullet Damage und Move Speed +10 % (max 40 %), weg bei Treffer |
| Glare | **Glare**: Vision Range +25 %, alle Gegner im Sichtfeld nehmen 15 Schaden/s | **Intense Glare**: Vision +25 %, Glare-Schaden ×2 | **Sight Magic**: Vision +15 %, Glare löst On-Hit-Effekte aus | **Saccade**: Vision +25 %, Glare doppelt so oft |
| Aero | **Aero Magic**: alle 2 s eine Windböe, 20 Schaden alle 0,5 s | **Windborne**: Move Speed +15 %, Böe skaliert mit Move Speed | **Eye of the Storm**: alle 2 s doppelter Böenschaden um dich herum, Böe +5 | **Aero Mastery**: Böe +15 Schaden |

### 2.6 Synergien (12)

Erscheinen nur, wenn alle Voraussetzungen gewählt sind. Rote Icons mit rotem Rand.

| Synergie | Wirkung | Voraussetzungen |
| --- | --- | --- |
| **Death Rounds** | Kugeln +10 Schaden (flach) | Reaper Rounds + Light Bullets |
| **Frost Fire** | Einfrieren entzündet auch (6/s) | Intense Burn + Frostbite |
| **Gun Mastery** | Bullet Damage +30 %, Fire Rate +15 %, Reload Rate +15 %, Max Ammo +1, Piercing +1 | Armed and Ready + Power Shot + Rapid Fire |
| **Mini Clip** | Reload Rate +75 %, Bullet Damage +50 %, Max Ammo −4 | Fan Fire + Fresh Clip |
| **Overload** | Blitz auf brennenden Gegner → Explosion 25 | Electro Mastery + Fire Starter |
| **Stand your Ground** | Projectiles +2, Fire Rate +25 %, Move Speed −25 % | Siege + Fusillade |
| **Summon Mastery** | Summon Damage und Attack Speed +35 %, Bullet Damage −35 % | Vengeful Ghost + Scythe Mastery |
| **Death Plague** | Curse-Kills verfluchen Gegner in der Nähe | Ritual + Reaper Rounds |
| **Generator** | bei Munitionsgewinn 2 s Fire Rate +35 % | Recharge + Energized |
| **Kunoichi** | alle 10 s Fire Rate +10 % und Piercing +1, weg bei Treffer | In the Wind + Assassin |
| **Sword and Shield** | Smite-Kills verkürzen die Schild-Ladezeit um 1 s (wenn der Schild unten ist) | Holy Shield + Justice |
| **Titan** | Max HP +2, Move Speed +25 %, Character Size +25 % | Giant + Angelic |

### 2.7 Tomes (Boss-Drop, 1 aus 3 wählen)

| Tome | Wirkung |
| --- | --- |
| Elasticity | Bounce +2, Bullet Damage −25 %, Max HP −1 |
| Electro | Reload Rate +25 %, Bullet Damage −16 %, letzte Kugel: Blitze in der Nähe (22) |
| Elements | Burn-, Blitz-Schaden und Freeze-Dauer +35 % |
| Glass | Dodge-Cap −100 %, **aller Schaden ×2**, jeder Treffer tötet sofort |
| Might | Max HP +1, +2 Schaden pro Max-HP |
| Power | Bullet Damage +50 %, Bullet Size +100 %, Piercing +1, Fire Rate −25 %, Max HP −1 |
| Rage | Fire Rate +60 %, Spread +60, Bullet Damage −50 %, Knockback −95 %, verdreifacht die Grund-Munition |
| Speed | Move Speed +50 %, Max HP −1 |
| Stillness | Walk Speed −100 %, Bullet Damage +100 %, Bullet Size +100 %, Projectiles +1 |
| Summoning | Summon Damage und Attack Speed +50 %, Reload Speed −50 % |
| Vitality | Max HP +4, Dodge −25 % |
| Wind | Move Speed +10 %, aller Schaden skaliert mit Move-Speed-Boni, Schaden −15 % |

Fast jedes Tome hat einen Nachteil. Sie sind die Keystones des Spiels.

---

## 3. Waffen

Werte im Spiel: Damage, Fire Rate (Schüsse/s), Projectiles, Ammo (Magazin), Reload (s), Spread (°), Knockback, Bullet Speed, Piercing.
Freischaltung mit Souls (Meta-Währung).

| Waffe | Dmg | Rate | Proj. | Ammo | Reload | Spread | Knockb. | Speed | Pierce | Kosten | Besonderheit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Revolver** | 20 | 4 | 1 | 6 | 1,0 | 0 | 2 | 20 | 0 | gratis | Startwaffe |
| **Shotgun** | 10 | 5 | 4 | 2 | 1,0 | 45 | 1 | 20 | 1 | 1.350 | kurze Reichweite |
| **Crossbow** | 20 → 120 | 6,7 | 1 | 1 | 1,0 | 0 | 5 | 40 | 1 | 3.150 (Seite nennt auch 20.000 ⚠) | Aufladen: 10 Stufen in 1,5 s, Schaden × (1 + 0,5 × Stufe), Größe × (1 + 0,25 × Stufe), Pierce = Stufe, bei 10 → 999 |
| **Dual SMGs** | 8 | 4 | 1 | 24 | 2,0 | 10 | 1 | 10 | 0 | 3.150 | zwei Waffen, Upgrades wirken je Waffe, On-Shoot-Effekte doppelt |
| **Flame Cannon** | 3 | 6,7 | 1 | 12 | 1,6 | 15 | 2 | 10 | 999 | 3.150 | jeder Treffer = 1 Burn-Stapel, kurze Reichweite |
| **Grenade Launcher** | 60 (Kontakt 30) | 2,9 | 1 | 6 | 1,5 | 0 | 2 | 25 | 0 | 3.150 | Explosion schadet dir selbst, Granate lebt 0,5 s |
| **Batgun** | 18 | 2 | 1 | 12 | 1,5 | 60 | 2 | 15 | 0 (Bounce 1) | 3.150 | Fledermäuse verfolgen Gegner, skalieren mit Summon-Werten |
| **Magic Bow** | 16 | 3,3 | 1 | 4 | 1,2 | – | – | – | – | 3.150 | Pfeile bleiben liegen und fliegen beim Nachladen zurück (Schaden auf dem Rückweg) |
| **Cyclone Sword** | 20 | 4 | 1 | 8 | 1,0 | – | – | – | – | 3.150 | kurze breite Geschosse; beim Nachladen Wirbelangriff; lädt erst bei leerem Magazin |
| **Salvo Knife** | 20 | 1,7 | 1 | 12 | 0,6 | – | – | – | – | 3.150 | markiert Gegner beim Laufen, ein Schuss wirft auf jeden markierten |
| **Watering Gun** | 18 | 5 | 1 | 10 | 0,8 | ? | ? | ? | ? | Geheimboss | beschwört eine Sporenblume (40), nach 5 Treffern 7 Sporen |

Die Übersichtsseite spricht von „44 Waffen“, listet aber 11. Gemeint sind vermutlich Waffen inklusive Evolutionen ⚠.

### 3.1 Evolutionen (bei Level 20, 1 aus 3)

| Waffe | Evolution A | Evolution B | Evolution C |
| --- | --- | --- | --- |
| Revolver | **Headshot**: 30 % Chance auf 3× Schaden | **Trickshot**: Bounce +1, +20 % Schaden pro Abpraller | **Volley**: erste und letzte Kugel +3 Projektile |
| Shotgun | **Melee Shot**: Dmg +200 %, Proj. +2, Pierce +2, Größe +200 %, Spread +50, weniger Reichweite | **Dual Wield**: Max Ammo +2, zweite Shotgun schießt nach hinten | **Focused Blast**: nur noch 1 Projektil, Größe +500 %; jedes weitere Projektil wird zu +50 % Schaden |
| Crossbow | **Quantam Bolt**: Bolzen am Bildschirmrand erscheinen auf der Gegenseite | **Quick Load**: lädt viel schneller auf (auch Nachladen) | **Wind Bolt**: Move Speed +25 %, Walk Speed +100 %, Schaden skaliert mit Move Speed |
| Dual SMGs | **Flash Mag**: jeder 10. Schuss eine Welle Blitze (22) | **Hail Shot**: 10 % Freeze, +400 % Schaden gegen Gefrorene | **Firey Payload**: 20 % Burn (6/s) in kleiner Fläche |
| Flame Cannon | **Overclock**: Munition regeneriert beim Nichtschießen, Nachladen viel langsamer; unter 75 % Munition Burn ×2 | **Meteor**: schießt viel langsamer, 30 Grundschaden, Burn skaliert mit Bullet Damage | **Combustion**: jeder 3. Kill hinterlässt brennenden Boden (3/s) |
| Grenade Launcher | **Blast Shield**: Größe +25 %, immun gegen Explosionen | **Napalm**: Größe +30 %, Speed −30 %, Burn = 50 % Bullet Damage pro Sekunde | **Cluster Bomb**: zerfällt in 5 kleine Granaten à 20 % |
| Batgun | **Hellfire Bats**: 50 % Burn (3/s), skaliert mit Summon Damage | **Shadow Bats**: 50 % Curse, skaliert mit Summon Damage | **Vampiric Bats**: Max HP +1, jeder 200. Kill lässt Heilung fallen |
| Magic Bow | **Arrow Caller**: kein Aufprallschaden, 3× auf dem Rückweg | **Thunder Caller**: Rückweg löst On-Hit aus, 20 % Blitz (22) | **Bomb Arrows**: keine Rückkehr, explodieren beim Nachladen (3×) |
| Cyclone Sword | **Death Sickle**: nach dem Nachladen großer Wirbel 4× + Curse | **Wind Katana**: Move Speed +30 %, skaliert mit Move Speed | **Light Blade**: Max HP +1, 50 % Smite (20) |
| Salvo Knife | **Thousand Knives**: Max Ammo +999, Move Speed +50 % | **Trick Knife**: Bounce +1, jedes Pierce wird zu Bounce | **Wind Knife**: Move Speed +30 %, skaliert mit Move Speed |
| Watering Gun | **Jet Stream**: Fire Rate +20 %, mehr Reichweite | **Magic Spray**: Sporenblume löst On-Hit aus | **Power Spray**: Sporenblume skaliert mit Bullet Damage |

---

## 4. Figuren (13)

| Figur | HP | Kosten | Fähigkeit | Figuren-Upgrades (aus Elite-Truhen) |
| --- | --- | --- | --- | --- |
| **Shana** | 4 | gratis | einmal pro Level neu würfeln | **Quick Learner** (XP +40 %), **Specialize** (nächstes Upgrade dreifach), **Halo Piece** ×3 → **Shana's Halo** (Fire Rate +50 %, Reload +50 %, Vision +75 %), **Ascension** |
| **Diamond** | 7 | 1.350 | keine (meiste HP) | **Berserk**: pro erlittenem Treffer dauerhaft Fire Rate und Reload +10 % · **Bulk Up**: pro Heilung dauerhaft Dmg und Größe +15 % · **Strong Will**: bei ≤ 50 % HP Pierce +2, Knockback +25 % |
| **Scarlett** | 3 | 3.150 | jeder 3. Schuss eine Feuerwelle (Burn 3/s) | **Pyro Affinity**: Dmg −25 %, Burn +67 % · **Pyromaniac**: +10 % Fire Rate pro zugefügtem Burn, weg beim Nachladen · **Lasting Flame**: Burn doppelt so lange |
| **Hina** | 3 | 3.150 | Rechtsklick: Dash (6× Laufgeschwindigkeit), hinterlässt einen Schattenklon (Schaden = Bullet Damage) | **Enhanced Shadow**: Summon Dmg +25 %, Klon 3× schneller · **Hidden Blade**: im Dash unverwundbar, Dash macht Schaden · **Maneuver**: Dash lädt nach |
| **Spark** | 3 | 3.150 | 50 % Chance auf Blitz beim Aufprall (5) | **Charged Up**: jeder 3. Blitz doppelt + 1 Munition · **Electrical Fire**: Blitze entzünden (3/s) · **Electro Affinity**: Dmg −25 %, Blitzschaden +50 % |
| **Lilith** | 4 | 3.150 | Kills beschwören einen Geist (8 Schaden) | **Necromancer**: Summon +20 %, +1 Geist pro Kill · **Necrophile**: 1 s Move Speed +35 % pro Kill · **Undead Army**: Summon Dmg und Speed +35 % |
| **Abby** | 4 | 3.150 | Rechtsklick: restliche Munition mit doppelter Rate in zufällige Richtungen | **Bullet Storm**: Proj. +2, Fire Rate −31 %, Spread +40 · **Make It Rain**: Fähigkeit doppelt so schnell · **Whirlwind**: nach dem Nachladen 2 s Move und Reload +35 % |
| **Yuki** | 3 | 3.150 | jeder 6. Schuss ein Frostschmetterling, friert jede Sekunde ein; Gefrorene nehmen stattdessen Bullet Damage | **Brittle**: Gefrorene nehmen +30 % · **Butterfly Dance**: doppelt so oft · **Pair Up**: +1 Schmetterling |
| **Luna** | 4 | 3.150 | nach dem Nachladen ein Schwarzes Loch (1 s), zieht Gegner an (Bosse immun) | **Implosion**: Ende macht Bullet Damage · **Cosmic Burst**: Ende feuert 3 Kugeln à 50 % · **Parallel Star**: zweites Loch hinter dir |
| **Dasher** | 2 | 3.150 | alle 10 s Hirschform: unverwundbar, 100 Schaden beim Überrennen | **Deer Friend**: Hirsch-Begleiter (50 %) · **Hail Bringer**: Schneebälle in Hirschform (25 %) · **Nature's Blessing**: Größe +50 %, Move Speed +30 %, Summon +30 % |
| **Hastur** | 4 | Temple schaffen | alle 5 s ein Tentakel (15 s, Angriff alle 5 s, 30 Schaden; Patch 1.0 nennt 3 s Abklingzeit ⚠) | **Call of the Abyss**: doppelt so viele Tentakel · **Frenzy**: greifen doppelt so oft an · **Smash**: +30 Schaden |
| **Raven** | 3 | Pumpkin Patch schaffen | Krähe verflucht Gegner (200 % Bullet Damage) | **Flock of Crows**: zweite Krähe · **Shadow Affinity**: Fire Rate −10 %, Curse +75 % · **Shadow Flame**: Curse entzündet zusätzlich (35 % des Curse-Schadens) |
| **Katana** | 4 | 3.150 | nach dem Nachladen ein Magisches Schwert (22, 5 s) | **Fire Edge**: 50 % Burn (6/s), Schwerter lösen On-Hit aus · **Sword Mastery**: Dmg +40 %, Schwert skaliert mit Dmg · **Thousand Blades**: +1 Schwert |

---

## 5. Gegner

### 5.1 Spawn-System

Gegner kommen in **Spawn-Sessions**. Jede Session hat Start, Ende, HP, `Max` (höchstens so viele gleichzeitig),
`SpawnCD` (Sekunden zwischen Versuchen) und `Num` (Anzahl pro Versuch). Alle `SpawnCD` Sekunden prüft das Spiel:
Sind weniger als `Max` am Leben, spawnen `Num` neue. Mehrere Sessions laufen parallel.

### 5.2 Forest (Standard, 20 Minuten)

| Start | Ende | Gegner | HP | Max | Num | CD (s) |
| --- | --- | --- | --- | --- | --- | --- |
| 0:00 | 1:00 | Tentacle Monster | 24 | 20 | 4 | 3 |
| 1:00 | 2:00 | Tentacle Monster | 24 | 50 | 10 | 4 |
| 1:00 | 2:00 | Sploder | 30 | 2 | 1 | 4 |
| 2:00 | 6:00 | Tentacle Monster | 30 | 200 | 7 | 2 |
| 2:00 | 6:00 | Sploder | 30 | 10 | 2 | 5 |
| 3:00 | – | **Elder** (Elite) | 1.000 | 1 | 1 | – |
| 5:00 | – | **Shub-Niggurath** (Boss) | 2.500 | – | – | – |
| 6:00 | 8:00 | Tentacle Monster | 60 | 400 | 12 | 2 |
| 6:00 | 8:00 | Lurker | 400 | 2 | 2 | 10 |
| 7:00 | 9:00 | Sploder | 60 | 1 | 1 | 1 |
| 8:00 | 10:00 | Tentacle Monster | 80 | **600** | 16 | 1 |
| 10:05 | 11:00 | Lamprey | 200 | 30 | 3 | 1 |
| 11:00 | 13:00 | Lurker | 200 | 12 | 2 | 1 |
| 11:00 | 13:00 | Lamprey | 250 | 100 | 5 | 1 |
| 11:00 | 13:00 | Sploder | 240 | 4 | 2 | 1 |
| 11:20 | – | **Spawner** (Elite) | 10.000 | 1 | 1 | – |
| 13:00 | 14:55 | Lamprey | 400 | 300 | 14 | 1 |
| 15:00 | 16:00 | Lurker | 300 | 16 | 2 | 1 |
| 15:00 | 16:00 | Sploder | 400 | 20 | 2 | 1 |
| 15:00 | – | **Shoggoth** (Boss) | 35.000 | – | – | – |
| 16:00 | – | **Winged Terror** (Elite) | 18.000 | 1 | 1 | – |
| 16:00 | 18:00 | Tentacle Monster | 250 | **600** | 26 | 1 |
| 18:00 | 19:59 | Lamprey | 500 | 300 | 20 | 1 |
| 18:00 | 19:59 | Lurker | 500 | 10 | 1 | 1 |

**Größenordnungen:** Bis zu **600** Gegner einer Session gleichzeitig. Ab Minute 8 kommen bis zu **16–26 pro Sekunde**.
Die HP des Grundgegners steigt in 16 Minuten von 24 auf 250 (×10,4). Der Revolver (20 Schaden) braucht am Anfang 2 Treffer, ohne Upgrades später 13.

### 5.3 Temple (Standard, geschlossene Karte mit Säulen)

| Start | Ende | Gegner | HP | Max | Num | CD |
| --- | --- | --- | --- | --- | --- | --- |
| 0:00 | 1:00 | Squid Monster | 24 | 20 | 4 | 3 |
| 1:00 | 2:00 | Squid Monster | 30 | 50 | 10 | 4 |
| 1:00 | 2:00 | Sploder | 30 | 2 | 1 | 4 |
| 2:00 | 5:00 | Sploder | 30 | 200 | 7 | 2 |
| 2:00 | 6:00 | Big Sploder | 2.000 | 10 | 2 | 5 |
| 3:00 | – | Elder | 1.000 | 1 | 1 | – |
| 5:00 | 7:00 | Lurker | 400 | 5 | 6 | 5 |
| 5:00 | – | **Yog** (Boss) | 10.000 | – | – | – |
| 6:00 | 9:00 | Squid Monster | 100 | 400 | 12 | 2 |
| 7:00 | 9:00 | Big Sploder | 2.000 | 1 | 1 | 1 |
| 8:00 | 10:00 | Squid Monster | 80 | 600 | 16 | 1 |
| 10:05 | 16:00 | Cultist | 600 | 4 | 1 | 1 |
| 10:30 | 12:00 | Squid Monster | 200 | 60 | 10 | 1 |
| 11:20 | – | Spawner | 10.000 | 1 | 1 | – |
| 12:00 | 14:00 | Big Sploder | 2.500 | 2 | 1 | 1 |
| 13:00 | 14:55 | Lamprey | 400 | 300 | 8 | 1 |
| 15:00 | – | **Hastur** (Boss) | 30.000 | – | – | – |
| 16:00 | 19:59 | Big Sploder | 500 | 4 | 2 | 1 |
| 16:00 | 19:59 | Cultist | 500 | 4 | 2 | 1 |
| 16:30 | 19:59 | Squid Monster | 300 | 600 | 14 | 1 |
| 18:00 | – | Winged Terror | 18.000 | 1 | 1 | – |

### 5.4 Pumpkin Patch (Standard, horizontal endlos, oben und unten begrenzt)

| Start | Ende | Gegner | HP | Max | Num | CD |
| --- | --- | --- | --- | --- | --- | --- |
| 0:00 | 1:00 | Pumpkin Monster | 24 | 20 | 4 | 3 |
| 1:00 | 2:00 | Pumpkin Monster | 24 | 50 | 10 | 4 |
| 1:00 | 2:00 | Ghost Monster | 30 | 2 | 1 | 4 |
| 2:00 | 6:00 | Pumpkin Monster | 30 | 200 | 7 | 2 |
| 2:00 | 6:00 | Ghost Monster | 30 | 10 | 2 | 5 |
| 3:00 | – | Elder | 1.000 | 1 | 1 | – |
| 5:00 | – | **Shub-Niggurath** (Boss) | 2.500 | – | – | – |
| 6:00 | 8:00 | Pumpkin Monster | 60 | 400 | 12 | 2 |
| 6:00 | 8:00 | Eyebat | 400 | 2 | 2 | 10 |
| 7:00 | 9:00 | Ghost Monster | 60 | 1 | 1 | 1 |
| 8:00 | 10:00 | Pumpkin Monster | 80 | 600 | 16 | 1 |
| 10:05 | 11:00 | Witch | 200 | 30 | 3 | 1 |
| 11:00 | 13:00 | Eyebat | 200 | 12 | 2 | 1 |
| 11:00 | 13:00 | Witch | 250 | 100 | 5 | 1 |
| 11:00 | 13:00 | Ghost Monster | 240 | 4 | 2 | 1 |
| 11:20 | – | Spawner | 10.000 | 1 | 1 | – |
| 13:00 | 14:55 | Witch | 400 | 300 | 14 | 1 |
| 15:00 | 16:00 | Pumpkin Monster | 300 | 16 | 2 | 1 |
| 15:00 | 16:20 | Ghost Monster | 400 | 20 | 2 | 1 |
| 15:00 | – | **Reaper** (Boss) | 35.000 | – | – | – |
| 16:00 | – | Winged Terror | 18.000 | 1 | 1 | – |
| 16:00 | 18:00 | Pumpkin Monster | 250 | 600 | 26 | 1 |
| 18:00 | 19:59 | Witch | 500 | 300 | 20 | 1 |
| 18:00 | 19:59 | Eyebat | 500 | 10 | 1 | 1 |

### 5.4b Forest (Endlos, erste 10 Minuten, danach Schübe laut 6.2)

| Start | Ende | Gegner | HP | Max | Num | CD |
| --- | --- | --- | --- | --- | --- | --- |
| 0:00 | 1:00 | Tentacle Monster | 30 | 20 | 4 | 3 |
| 1:00 | 2:00 | Tentacle Monster | 36 | 40 | 10 | 4 |
| 2:00 | 6:00 | Tentacle Monster | 48 | 40 | 7 | 2 |
| 2:00 | 5:00 | Sploder | 48 | 40 | 2 | 5 |
| 3:00 | – | Elder | 1.000 | 1 | 1 | 2 |
| 5:00 | – | Shub-Niggurath | 2.500 | 1 | 1 | 2 |
| 6:00 | 8:00 | Lamprey | 60 | 300 | 12 | 2 |
| 6:00 | 9:00 | Sploder | 60 | 10 | 2 | 2 |
| 6:00 | 9:00 | Lurker | 50 | 20 | 2 | 2 |
| 8:00 | – | Spawner | 2.000 | 1 | 1 | 2 |
| 8:00 | 10:00 | Lurker | 50 | 40 | 6 | 2 |
| 10:00 | – | Shoggoth | 35.000 | 1 | 1 | 2 |

Für Temple und Pumpkin Patch hat das Wiki keine Endlos-Tabellen („TBA“).

### 5.5 Gegnertypen

| Gegner | Karte | HP | Verhalten |
| --- | --- | --- | --- |
| Tentacle / Squid / Pumpkin Monster | je eine Karte | 24–300 | Grundgegner, Nahkampf (Kontaktschaden) |
| Ghost Monster | Pumpkin Patch | 30–400 | schnell, wenig HP |
| Sploder | Forest, Temple | 30–400 | explodiert bei Treffer (wenn angeschlagen) oder in Spielernähe, Explosion trifft auch Gegner: 50 / 80 / 100 Schaden je nach Phase |
| Big Sploder | Temple | 500–2.500 | explodiert beim Tod oder in Spielernähe |
| Lurker | Forest, Temple | 50–500 | hält mittleren Abstand, schießt langsame rote Kugeln |
| Eyebat | Pumpkin Patch | 200–500 | leicht zielsuchendes Geschoss |
| Cultist | Temple | 500–600 | 3 leicht zielsuchende Geschosse |
| Lamprey | Forest, Temple | 60–500 | fliegender Nahkämpfer, kommt in Massen (bis 300) |
| Witch | Pumpkin Patch | 200–500 | Nahkampf, überdurchschnittlich schnell |
| Spawnling | alle | 400 | Nachwuchs des Spawners (6 pro Welle) |
| Mysterious Tree | Forest (Temple via Boss) | 45.000 | Hindernis, 1 Schaden bei Berührung. Stirbt einer, jagen alle anderen den Spieler. Pro getötetem Baum ein Geheimboss am Ende |

**Elites** (Truhe mit Figuren-Upgrade + 36 XP):

| Elite | HP | Zeit | Verhalten |
| --- | --- | --- | --- |
| Elder | 1.000 | 3:00 | Nahkampf |
| Spawner | 10.000 (Endlos 2.000) | 11:20 | hält Abstand, spawnt alle paar Sekunden 6 Spawnlings |
| Winged Terror | 18.000 | 16:00 (Temple 18:00) | Nahkampf |

**Bosse** (Tome-Drop). Beim Erscheinen sperrt eine elektrische Barriere den Spieler 1 Minute ein (nicht im Temple):

| Boss | HP | Karte, Zeit | Verhalten |
| --- | --- | --- | --- |
| Shub-Niggurath | 2.500 | Forest, Pumpkin Patch 5:00 | Ansturm nach Aufladen, Richtung wird beim Aufladen festgelegt (seitlich ausweichen) |
| Yog | 10.000 | Temple 5:00 | Ansturm, spawnt am Ende 9 Sploder |
| Shoggoth | 35.000 | Forest 15:00 | hält Abstand, dreht sich und feuert 5 Laser (rote Linien warnen vorher) |
| Hastur | 30.000 | Temple 15:00 | folgt, Dash mit 2 × 3 Sploder (anschießen schadet dem Boss), Tentakel, Türen unter dem Spieler |
| Reaper | 35.000 | Pumpkin Patch 15:00 | Ansturm, Pause, 1–2 Geschosse, spawnt 2 Eyebats |

---

## 6. Schwierigkeit, Modi, Meta

### 6.1 Darkness (16 Stufen, kumulativ)

| Stufe | Effekt |
| --- | --- |
| 0 | – |
| 1 | kleine Gegner spawnen 25 % häufiger |
| 2 | kleine Gegner +25 % HP |
| 3 | Elites +50 % HP |
| 4 | Bosse +50 % HP |
| 5 | Elites doppelter Schaden |
| 6 | Bosse doppelter Schaden |
| 7 | kleine Gegner +15 % Tempo |
| 8 | Elites +25 % Tempo |
| 9 | eine Karte weniger zur Wahl (4 statt 5) |
| 10 | kleine Gegner doppelter Schaden in den letzten 5 Minuten |
| 11 | XP −15 % |
| 12 | kleine Gegner weitere +50 % HP (gesamt +75 %) |
| 13 | Elites weitere +75 % HP (gesamt +125 %) |
| 14 | Bosse weitere +100 % HP (gesamt +150 %) |
| 15 | Bosse greifen 80 % häufiger an |

### 6.2 Modi

- **Standard:** 20 Minuten überleben. Runen aktiv. Nur hier gibt es Darkness-Stufen und Erfolge.
- **Quickplay:** 10 Minuten, entspricht den ersten 10 Minuten von Standard.
- **Endlos:** kein Zeitlimit, Darkness 0, keine Runen, jedes Upgrade bis zu 3×. **Alle 10 Minuten** werden alle Gegner stärker:
  neue HP = alte HP + 5 × Grund-HP; Tempo + 20 % des Grundtempos; Boss-Angriffstempo +0,25.

### 6.3 Karten

| Karte | Form | Freischaltung |
| --- | --- | --- |
| Forest | unendlich in alle Richtungen, verstreute Mysterious Trees | Start |
| Temple | geschlossenes Rechteck mit Säulen (keine Boss-Barriere) | Forest schaffen |
| Pumpkin Patch | horizontal unendlich, oben und unten begrenzt | Forest schaffen |

### 6.4 Meta-Fortschritt

- **Souls** = Sekunden überlebt + Kills + 100 × Level (Beispiel: 60 s, 77 Kills, Level 3 → 437).
- Damit kauft man Figuren (1.350–3.150), Waffen (1.350–3.150) und Runen.
- **Runen:** zwei Typen (Sword, Shield), je 4 Reihen (ab 1, 5, 10, 15 gekauften Rängen). Pro Reihe wird eine Rune ausgerüstet,
  jede hat 5 Ränge.

| Reihe | Kosten/Rang | Sword | Shield |
| --- | --- | --- | --- |
| 1+ | 1.350 | **Power** +2 % Dmg/Rang · **Alacrity** +2 % Fire/Reload · **Mysticism** 2 % Burn/Freeze-Chance | **Vigilance** +3 % Vision/Pickup · **Tenacity** bei ≤ 50 % HP +3 % Fire Rate/Knockback · **Courage** Rückstoß nach Nachladen, +2 % Reload |
| 5+ | 3.150 | **Aftershock** letzte Kugel: Fläche 20 %/Rang · **Elemental Barrage** nach 50 Burn/Freeze: Fire/Reload +50 % für 1 s/Rang · **Close Combat** +3 %/Rang Schaden im Sichtfeld | **Momentum** nach XP-Aufnahme 1 s Move +7 %/Rang · **Agility** Dodge +2 %/Rang · **Seismic Ward** 2 Rückstoß-Totems alle 10 s (−1 s/Rang) |
| 10+ | 6.300 | **Glass Cannon** Start mit halben HP, Dmg und Fire Rate +5 %/Rang · **Wild Magic** 5 %/Rang Status springt beim Tod über · **Gun Glyph** Glyphe alle 10 s (−1 s/Rang), 6 Kugeln à 10 % | **Blessing** Start mit Holy Shield, −5 s/Rang Ladezeit · **Healing** jeder 1.500. Kill heilt (−100/Rang) · **Premonition** Dodge-Cap +3 %/Rang |
| 15+ | 12.800 | **Cadence** jeder 3. Schuss unendlich Pierce, doppelte Größe, +20 %/Rang · **Ethereal** alle 50 Kills 2 s/Rang keine Munition verbrauchen · **Dedication** mit genau 1 Beschwörung Summon +10 %/Rang | **Growth** 1 HP alle 5 Level, XP +4 %/Rang · **Body and Soul** Soul Heart alle 300 s · **Wind Shield** blockt 1 Geschoss, lädt in 10 s (−1 s/Rang) |

---

## 7. Detailwerte

### 7.1 Beschwörungen und Fähigkeiten

| Quelle | Werte |
| --- | --- |
| Dragon (Dragon Egg) | schlüpft nach 3 min; Schaden 20, 0,5 Angriffe/s, 3 Feuerbälle pro Angriff (je 1 Burn-Stapel), Pierce 1, zielt auf den Mauszeiger |
| Electro Bug | Blitz 22 × (1 + Blitz-Multiplikator) × (1 + Summon Damage), 0,33 Angriffe/s × (1 + Summon Attack Speed), 2 Ziele |
| Electro Mage | Blitz auf den Gegner, der dem Mauszeiger am nächsten ist; Grundwert 22, mit Electro Mastery **34** |
| Ghost Friend | 8 × (1 + Summon Damage), Bullet Speed 2,5 × (1 + Bullet Speed), Pierce 999; Rate laut Upgrade-Seite 1,25/s, Detailseite 0,33/s (alt) ⚠ |
| Magic Lens | Schaden der Kugel × 1,3 × (1 + Summon Damage) |
| Fire Starter | Feuerball 40 + 1 Burn-Stapel in großer Fläche |
| Splinter | 3 Kugeln à 10 % Bullet Damage |
| Holy Shield | blockt 1 Treffer, stößt beim Brechen Gegner weg, zählt nicht als „getroffen“ |
| Hina: Schattenklon | Bullet Damage × 3, 0,5 Angriffe/s, Knockback 15, Pierce 99.999, Dauer 6 s; Dash = 6 × Laufgeschwindigkeit |
| Abby: Fähigkeit | doppelte Feuerrate der Waffe, Lauftempo bleibt |
| Luna: Schwarzes Loch | 1 s, kein Limit an angezogenen Gegnern, Elites betroffen, Bosse immun |
| Dasher: Hirschform | alle 10 s, unverwundbar, 100 pro überranntem Gegner; am Ende großer Rückstoß, Geschosse im Radius werden gelöscht |

### 7.2 Specialize (Shana: nächstes Upgrade dreifach)

| Upgrade | dreifache Wirkung |
| --- | --- |
| Dragon Egg, Electro Bug, Ghost Friend, Magic Lens | 3 statt 1 |
| Electro Mage | 3 Blitze jeden 2. Schuss |
| Fire Starter | 3 Feuerbälle jeden 5. Schuss |
| Splinter | 9 statt 3 Kugeln |
| Glare | 45 statt 15 Schaden pro Sekunde |
| Blazing Speed | Move Speed +30 %, 3 Burn-Stapel |
| Shana's Halo | Fire Rate und Reload +150 %, Vision +225 % |
| Holy Shield | keine zusätzliche Wirkung |
| Endlos | 2^(n+1) − 1 Kopien bei n Specialize in Folge |

### 7.3 Was das Wiki nicht nennt

- **Lauftempo** des Spielers und der Gegner (es gibt nur relative Angaben wie „schnell“ und die Darkness-Prozente)
- **Kontaktschaden:** Leben zählt in Treffern, ein Treffer kostet 1 HP. Ausnahmen mit Zahlen: Sploder-Explosion 50 / 80 / 100 (nach Phase), Mysterious Tree 1
- Unverwundbarkeitszeit nach einem Treffer, Geschosstempo und Schaden der Fernkämpfer (Lurker, Eyebat, Cultist), Boss-Angriffswerte
- Reichweiten, Sicht- und Aufsammelradius in absoluten Einheiten
- Endlos-Tabellen für Temple und Pumpkin Patch

Diese Werte müssten aus dem Spiel selbst gemessen werden.

---

## 8. Erkenntnisse für OMGO Zombies

| Thema | 20 Minutes Till Dawn | OMGO Zombies heute | Folgerung |
| --- | --- | --- | --- |
| Gegner gleichzeitig | bis **600** pro Session, mehrere Sessions parallel | max 90 | Selbst Twin-Stick mit manuellem Zielen verträgt Hunderte. Der Test mit `CAP` 140/200/260 ist eher vorsichtig. |
| Grundgegner-HP | 24 → 250 in 16 Minuten | Walker 65 → ~180 bis Welle 20 | Gleiche Idee: schwache Masse, HP-Kurve flacher als die Spielerkraft |
| Treffer bis zum Tod (Startwaffe) | 2 | 3 | passt |
| Spielerleben | 2–7 Treffer | 100 HP, Schaden je Gegner | Unser System bleibt. Eingehender Schaden muss aber gut lesbar sein. |
| Upgrade-Aufbau | 25 Bäume × 4, jedes Upgrade **einmalig**, Stufe 3 erst nach Stufe 2 | 12 Karten mit Stufen | Bäume mit Freischaltung erzeugen Ziele („ich will Stufe 3“). Für unsere Element-Bäume übernehmen. |
| Synergien | 12, brauchen 2–3 bestimmte Upgrades aus verschiedenen Bäumen | keine | bestätigt die Duo-Synergien |
| Kartenwahl | **5 Karten**, Shana: 1× neu würfeln | 3 Karten | Mit vielen Bäumen sind mehr Karten pro Wahl nötig, sonst kommen Synergien zu selten. 4 Karten testen. |
| Element-Auslöser | sehr oft an den **Schussrhythmus** gebunden: jeder 2./3./5./6. Schuss, letzte Kugel, nach dem Nachladen, im Stehen, bei XP-Aufnahme | – | bestätigt die Handling-Perks. Zusätzlich „jeder n-te Schuss“-Perks aufnehmen. |
| Statusschaden | meist **flach** (Burn 3/s, Blitz 22), eigene Multiplikatoren | – | Unser Plan skaliert mit dem Trefferschaden. Das ist einfacher zu balancieren über 50+ Wellen, weil flache Werte bei endloser Skalierung irgendwann wertlos werden. Beibehalten. |
| Prozent-HP-Effekte | Frostbite 15 % (Boss 1 %), Shatter 7 %, Soul Link 80 % (keine Bosse) | – | bestätigt die Boss-Regel 1/10 bzw. Boss-Ausnahme |
| Freeze | 1,5 s, Boss 0,3 s | – | unser Plan (1,0 s, Boss nicht einfrierbar) ist strenger. Boss 0,3 s ist eine gute Alternative. |
| Keystones | Tomes mit klarem Nachteil, nur vom Boss | – | Keystones als Boss-Belohnung statt zufälliger Legendär-Karte |
| Waffen-Evolution | bei Level 20, 1 aus 3 pro Waffe | Waffe Stufe 5 + Bedingung | 3 Wege pro Waffe ergeben mehr Vielfalt als eine feste Evolution |
| Endlos-Skalierung | alle 10 min: +5 × Grund-HP, +20 % Grundtempo | quadratische HP-Kurve | lineare Schübe in festen Abständen sind leicht lesbar |
| Elites | feste Zeiten, Truhe mit Spezial-Upgrade | Elite-Variante jedes Typs ab Welle 15 | ein besonderer Mini-Boss mit Belohnung alle paar Wellen |
| Ausweichen | Dodge als Stat (Cap 60–70 %), Holy Shield als Ein-Treffer-Schutz | Rüstung | Einmal-Schild mit Ladezeit ist ein interessanter Verteidigungsbaum |

**Noch nicht im Plan, aber übertragbar:**

- „Jeder n-te Schuss“-Effekte (Electro Mage jeder 2., Fire Starter jeder 5., Scarlett jeder 3.)
- Munition zurückgewinnen als Belohnung (Energized, Recharge, Siege, Charged Up) – passt zu unserem Nachladen
- Kugeln aus getöteten Gegnern (Splinter) – erzeugt Kettenreaktionen in dichten Horden
- „Bonus wächst, bis man getroffen wird“ (In the Wind, Kunoichi) – belohnt gutes Ausweichen
- Nachteil-Upgrades, die durch die Stat-Formel wirklich wehtun (negative Boni multiplizieren sich)

Nicht ausgewertet: Erfolge (Achievements), entfernte Inhalte, kosmetische Details, Mobile-Unterschiede.
