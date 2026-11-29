// OMGO ZOMBIES: Katalog des Upgrade-Systems – 25 Bäume mit je 4 Upgrades, 12 Synergien,
// 12 Relikte (Boss-Belohnung) und je 3 Evolutionen pro Waffe (ab Level 20). Kein three.js.
//
// Aufbau jedes Baums: Stufe 1 → zwei Stufe-2-Upgrades → Stufe 3 (eines der beiden Stufe-2-Upgrades reicht).
// Jedes Upgrade gibt es einmal; ab Level 20 dürfen Upgrades ohne `once` bis zu 3× genommen werden.
//
// mods: Werte-Änderungen, ausgewertet mit der Stat-Formel (progression.js):
//   { s, p }  Prozent (+0.3 = +30 %, −0.25 = −25 %)  → positive addieren sich, negative multiplizieren sich
//   { s, f }  flacher Bonus, wird nach den Prozenten addiert
//   { s, x }  Faktor auf den Grundwert (z. B. verdoppelt die Grund-Projektile)
// fx: Verhaltensschalter für engine.js; mehrfach genommene Upgrades zählen hoch.
//
// Stat-Schlüssel: damage, flatDamage, allDamage, rate, reload, mag, projectiles, spread (Grad), pierce,
// bounce, bulletSpeed, size, knockback, range, moveSpeed, walk, hearts, dodge, dodgeCap, pickup, vision,
// charSize, summonDamage, summonRate, burnDamage, lightningDamage, lightningArea, freezeDuration,
// curseDamage, xpGain

export const GROUPS = {
  weapon: { name: 'WAFFE', color: '#ffc547' },
  summon: { name: 'BESCHWÖRUNG', color: '#a46bff' },
  status: { name: 'STATUS', color: '#5ef0ff' },
  defense: { name: 'VERTEIDIGUNG', color: '#b6ff3a' },
  general: { name: 'ALLGEMEIN', color: '#ff9a4a' },
}

export const TREES = [
  // ---------- Waffe ----------
  {
    id: 'aim', name: 'PRÄZISION', group: 'weapon', icon: 'mdi-crosshairs-gps',
    nodes: [
      { id: 'steadyAim', tier: 1, name: 'STEADY AIM', text: 'Geschosstempo +30 %, Streuung −15°', mods: [{ s: 'bulletSpeed', p: 0.3 }, { s: 'spread', f: -15 }] },
      { id: 'piercer', tier: 2, name: 'PIERCER', text: 'Geschosstempo +15 %, Durchschlag +1', mods: [{ s: 'bulletSpeed', p: 0.15 }, { s: 'pierce', f: 1 }] },
      { id: 'marksman', tier: 2, name: 'MARKSMAN', text: 'Geschosstempo +25 %, Schaden +15 %', mods: [{ s: 'bulletSpeed', p: 0.25 }, { s: 'damage', p: 0.15 }] },
      { id: 'executioner', tier: 3, once: true, name: 'EXECUTIONER', text: 'Getroffene Gegner unter 20 % HP sterben sofort (keine Bosse)', fx: { executioner: 1 } },
    ],
  },
  {
    id: 'power', name: 'DURCHSCHLAGSKRAFT', group: 'weapon', icon: 'mdi-bullet',
    nodes: [
      { id: 'heavyRounds', tier: 1, name: 'HEAVY ROUNDS', text: 'Schaden +40 %, Rückstoß +20 %', mods: [{ s: 'damage', p: 0.4 }, { s: 'knockback', p: 0.2 }] },
      { id: 'magnum', tier: 2, name: 'MAGNUM', text: 'Schaden +45 %, Geschossgröße +40 %', mods: [{ s: 'damage', p: 0.45 }, { s: 'size', p: 0.4 }] },
      { id: 'shrapnel', tier: 2, name: 'SHRAPNEL', text: 'Getötete Gegner zerplatzen in 3 Kugeln à 10 % Schaden', fx: { shrapnel: 1 } },
      { id: 'harvest', tier: 3, name: 'HARVEST ROUNDS', text: 'Schaden +20 %, Durchschlag +1, Kills verbrauchen keinen Durchschlag', mods: [{ s: 'damage', p: 0.2 }, { s: 'pierce', f: 1 }], fx: { harvest: 1 } },
    ],
  },
  {
    id: 'rate', name: 'FEUERRATE', group: 'weapon', icon: 'mdi-flash',
    nodes: [
      { id: 'hairTrigger', tier: 1, name: 'HAIR TRIGGER', text: 'Feuerrate +25 %', mods: [{ s: 'rate', p: 0.25 }] },
      { id: 'lightweight', tier: 2, name: 'LIGHTWEIGHT', text: 'Feuerrate +15 %, Magazin +1, Geschosstempo +15 %', mods: [{ s: 'rate', p: 0.15 }, { s: 'mag', f: 1 }, { s: 'bulletSpeed', p: 0.15 }] },
      { id: 'ricochet', tier: 2, name: 'RICOCHET', text: 'Abpraller +1, Feuerrate +10 %', mods: [{ s: 'bounce', f: 1 }, { s: 'rate', p: 0.1 }] },
      { id: 'entrench', tier: 3, once: true, name: 'ENTRENCH', text: 'Schießen im Stehen verbraucht mit 40 % Chance keine Munition', fx: { entrench: 1 } },
    ],
  },
  {
    id: 'multi', name: 'MEHRFACHSCHUSS', group: 'weapon', icon: 'mdi-dots-triangle',
    nodes: [
      { id: 'twinShot', tier: 1, name: 'TWIN SHOT', text: 'Projektile +1, Streuung +10°, Schaden −10 %', mods: [{ s: 'projectiles', f: 1 }, { s: 'spread', f: 10 }, { s: 'damage', p: -0.1 }] },
      { id: 'novaMag', tier: 2, name: 'NOVA MAG', text: 'Die letzte Kugel feuert zusätzlich 10 Kugeln im Kreis à 15 % Schaden', fx: { novaMag: 1 } },
      { id: 'rearGuard', tier: 2, name: 'REAR GUARD', text: 'Jeder Schuss feuert eine zusätzliche Kugel nach hinten', fx: { rearGuard: 1 } },
      { id: 'volleyFire', tier: 3, name: 'VOLLEY FIRE', text: 'Projektile +1, Streuung +15°, Schaden −25 %, verdoppelt die Grund-Projektile', mods: [{ s: 'projectiles', f: 1, x: 2 }, { s: 'spread', f: 15 }, { s: 'damage', p: -0.25 }] },
    ],
  },
  {
    id: 'reload', name: 'NACHLADEN', group: 'weapon', icon: 'mdi-ammunition',
    nodes: [
      { id: 'sleight', tier: 1, name: 'SLEIGHT OF HAND', text: 'Nachladetempo +20 %, Feuerrate +5 %', mods: [{ s: 'reload', p: 0.2 }, { s: 'rate', p: 0.05 }] },
      { id: 'bandolier', tier: 2, name: 'BANDOLIER', text: 'Nachladetempo +10 %, Magazin +2', mods: [{ s: 'reload', p: 0.1 }, { s: 'mag', f: 2 }] },
      { id: 'freshMag', tier: 2, name: 'FRESH MAG', text: 'Nachladetempo +5 %, 1 s nach dem Nachladen +50 % Schaden', mods: [{ s: 'reload', p: 0.05 }], fx: { freshMag: 1 } },
      { id: 'killRush', tier: 3, name: 'KILL RUSH', text: '+5 % Nachladetempo pro Kill, setzt sich beim Nachladen zurück', fx: { killRush: 1 } },
    ],
  },

  // ---------- Beschwörungen ----------
  {
    id: 'drake', name: 'DRACHE', group: 'summon', icon: 'mdi-egg-easter',
    nodes: [
      { id: 'drakeEgg', tier: 1, name: 'DRAKE EGG', text: 'Ein Ei, aus dem nach 3 Minuten ein Drache schlüpft (3 Feuerbälle à 22, brennen)', fx: { drake: 1 } },
      { id: 'elderDrake', tier: 2, name: 'ELDER DRAKE', text: 'Drache +16 Schaden pro Minute (auch im Ei)', fx: { elderDrake: 1 } },
      { id: 'warDrake', tier: 2, name: 'WAR DRAKE', text: 'Drache +10 % Angriffstempo pro Minute (auch im Ei)', fx: { warDrake: 1 } },
      { id: 'drakeBond', tier: 3, name: 'DRAKE BOND', text: 'Deine Kugeln machen +10 % des Drachenschadens', fx: { drakeBond: 1 } },
    ],
  },
  {
    id: 'spirit', name: 'GEIST', group: 'summon', icon: 'mdi-ghost',
    nodes: [
      { id: 'spirit', tier: 1, name: 'SPIRIT', text: 'Ein Geist schießt durchschlagende Geschosse (9 Schaden, 1,25/s)', fx: { spirit: 1 } },
      { id: 'kindred', tier: 2, name: 'KINDRED SPIRIT', text: 'Feuerrate +10 %, der Geist profitiert von deiner Feuerrate', mods: [{ s: 'rate', p: 0.1 }], fx: { kindred: 1 } },
      { id: 'hexSpirit', tier: 2, name: 'HEX SPIRIT', text: 'Geist-Geschosse brennen (2 Stapel) und lösen deine Treffer-Effekte aus', fx: { hexSpirit: 1 } },
      { id: 'spiritVolley', tier: 3, name: 'SPIRIT VOLLEY', text: 'Geister feuern +1 Geschoss', fx: { spiritVolley: 1 } },
    ],
  },
  {
    id: 'lens', name: 'LINSE', group: 'summon', icon: 'mdi-circle-double',
    nodes: [
      { id: 'focusLens', tier: 1, name: 'FOCUS LENS', text: 'Eine Linse kreist um dich; Kugeln hindurch +30 % Schaden und Größe', fx: { lens: 1 } },
      { id: 'flareLens', tier: 2, name: 'FLARE LENS', text: 'Kugeln durch die Linse entzünden', fx: { flareLens: 1 } },
      { id: 'prism', tier: 2, name: 'PRISM', text: 'Kugeln durch die Linse prallen +2-mal ab', fx: { prism: 1 } },
      { id: 'focalPoint', tier: 3, once: true, name: 'FOCAL POINT', text: 'Alle Linseneffekte verdoppelt, Linse halb so groß', fx: { focal: 1 } },
    ],
  },
  {
    id: 'blade', name: 'KREISKLINGE', group: 'summon', icon: 'mdi-sword',
    nodes: [
      { id: 'orbitBlade', tier: 1, name: 'ORBIT BLADE', text: 'Eine Klinge kreist um dich und trifft für 44 Schaden', fx: { blade: 1 } },
      { id: 'shadowEdge', tier: 2, name: 'SHADOW EDGE', text: 'Die Klinge verflucht, Fluchschaden +15 %', mods: [{ s: 'curseDamage', p: 0.15 }], fx: { shadowEdge: 1 } },
      { id: 'galeEdge', tier: 2, name: 'GALE EDGE', text: 'Lauftempo +10 %, Klinge skaliert mit Lauftempo', mods: [{ s: 'moveSpeed', p: 0.1 }], fx: { galeEdge: 1 } },
      { id: 'bladeMastery', tier: 3, name: 'BLADE MASTERY', text: 'Schaden +10 %, Klinge skaliert mit Waffenschaden', mods: [{ s: 'damage', p: 0.1 }], fx: { bladeMastery: 1 } },
    ],
  },
  {
    id: 'spear', name: 'SPEERE', group: 'summon', icon: 'mdi-spear',
    nodes: [
      { id: 'warSpears', tier: 1, name: 'WAR SPEARS', text: '2 Speere fliegen auf Gegner (22 Schaden, 0,77/s)', fx: { spear: 1 } },
      { id: 'hallowedSpear', tier: 2, name: 'HALLOWED SPEAR', text: 'Speere +11 Schaden pro Max-Herz', fx: { hallowedSpear: 1 } },
      { id: 'soulSiphon', tier: 2, name: 'SOUL SIPHON', text: 'Jeder 500. Beschwörungs-Kill gibt ein Seelenherz', fx: { soulSiphon: 1 } },
      { id: 'soulLance', tier: 3, name: 'SOUL LANCE', text: 'Speere +16 Schaden pro erhaltenem Seelenherz', fx: { soulLance: 1 } },
    ],
  },
  {
    id: 'trainer', name: 'ABRICHTUNG', group: 'summon', icon: 'mdi-whistle',
    nodes: [
      { id: 'handler', tier: 1, name: 'HANDLER', text: 'Beschwörungsschaden +30 %', mods: [{ s: 'summonDamage', p: 0.3 }] },
      { id: 'pulse', tier: 2, name: 'PULSE', text: 'Beschwörungsschaden +20 %, Beschwörungen pulsieren alle 2 s (55 Flächenschaden)', mods: [{ s: 'summonDamage', p: 0.2 }], fx: { pulse: 1 } },
      { id: 'feeding', tier: 2, name: 'FEEDING TIME', text: '+1 % Beschwörungsschaden pro 15 Kills', fx: { feeding: 1 } },
      { id: 'leeches', tier: 3, name: 'LEECHES', text: 'Beschwörungsschaden +10 %, jeder 500. Beschwörungs-Kill heilt 1 Herz', mods: [{ s: 'summonDamage', p: 0.1 }], fx: { leeches: 1 } },
    ],
  },
  {
    id: 'frenzy', name: 'RASEREI', group: 'summon', icon: 'mdi-paw',
    nodes: [
      { id: 'frenzy', tier: 1, name: 'FRENZY', text: 'Angriffstempo der Beschwörungen +30 %', mods: [{ s: 'summonRate', p: 0.3 }] },
      { id: 'hellspawn', tier: 2, name: 'HELLSPAWN', text: 'Angriffstempo +20 %, Beschwörungen entzünden', mods: [{ s: 'summonRate', p: 0.2 }], fx: { hellspawn: 1 } },
      { id: 'stormspawn', tier: 2, name: 'STORMSPAWN', text: 'Angriffstempo +20 %, 30 % Chance auf Blitz', mods: [{ s: 'summonRate', p: 0.2 }], fx: { stormspawn: 1 } },
      { id: 'cull', tier: 3, name: 'CULL', text: 'Angriffstempo +15 %, 15 % Chance auf Sofort-Kill (keine Bosse)', mods: [{ s: 'summonRate', p: 0.15 }], fx: { cull: 1 } },
    ],
  },

  // ---------- Status ----------
  {
    id: 'electro', name: 'ELEKTRO', group: 'status', icon: 'mdi-lightning-bolt',
    nodes: [
      { id: 'stormCaller', tier: 1, name: 'STORM CALLER', text: 'Jeder 2. Schuss ruft einen Blitz auf einen Gegner nahe dem Fadenkreuz (24)', fx: { stormCaller: 1 } },
      { id: 'sparkBug', tier: 2, name: 'SPARK BUG', text: 'Ein Käfer ruft Blitze auf 2 Gegner', fx: { sparkBug: 1 } },
      { id: 'capacitor', tier: 2, name: 'CAPACITOR', text: 'Blitztreffer füllen mit 20 % Chance 3 Munition auf', fx: { capacitor: 1 } },
      { id: 'stormMastery', tier: 3, name: 'STORM MASTERY', text: 'Blitzschaden +13, Blitzfläche +75 %', mods: [{ s: 'lightningDamage', f: 13 }, { s: 'lightningArea', p: 0.75 }] },
    ],
  },
  {
    id: 'ice', name: 'FROST', group: 'status', icon: 'mdi-snowflake',
    nodes: [
      { id: 'frostTouch', tier: 1, name: 'FROST TOUCH', text: '35 % Chance, Gegner 1,5 s einzufrieren (Boss 0,3 s)', fx: { frostTouch: 1 } },
      { id: 'frostbite', tier: 2, name: 'FROSTBITE', text: 'Einfrieren kostet 15 % Max-HP (Boss 1 %)', fx: { frostbite: 1 } },
      { id: 'iceShards', tier: 2, name: 'ICE SHARDS', text: 'Die letzte Kugel feuert zusätzlich 3 Eissplitter, die einfrieren', fx: { iceShards: 1 } },
      { id: 'shatter', tier: 3, name: 'SHATTER', text: 'Gefrorene explodieren beim Tod (7 % ihrer Max-HP als Fläche)', fx: { shatter: 1 } },
    ],
  },
  {
    id: 'pyro', name: 'FEUER', group: 'status', icon: 'mdi-fire',
    nodes: [
      { id: 'kindle', tier: 1, name: 'KINDLE', text: '50 % Chance auf Brennen (3,3/s, 4 s, stapelt)', fx: { kindle: 1 } },
      { id: 'fireball', tier: 2, name: 'FIREBALL', text: 'Jeder 5. Schuss ein Feuerball: 44 Schaden und Brennen in großer Fläche', fx: { fireball: 1 } },
      { id: 'blaze', tier: 2, name: 'BLAZE', text: 'Brandschaden +35 %', mods: [{ s: 'burnDamage', p: 0.35 }] },
      { id: 'warmGlow', tier: 3, name: 'WARM GLOW', text: 'Jeder Brand-Tick heilt mit 1 : 2.000 Chance 1 Herz', fx: { warmGlow: 1 } },
    ],
  },
  {
    id: 'dark', name: 'DUNKELHEIT', group: 'status', icon: 'mdi-skull-outline',
    nodes: [
      { id: 'hex', tier: 1, name: 'HEX', text: '35 % Chance auf Fluch: nach 0,75 s 200 % Waffenschaden', fx: { hex: 1 } },
      { id: 'doom', tier: 2, name: 'DOOM', text: 'Fluch +100 % Waffenschaden', mods: [{ s: 'curseDamage', f: 1 }] },
      { id: 'wither', tier: 2, name: 'WITHER', text: 'Verfluchte nehmen +30 % Schaden', fx: { wither: 1 } },
      { id: 'ritual', tier: 3, name: 'RITUAL', text: '+1 % Schaden pro 10 Fluch-Kills', fx: { ritual: 1 } },
    ],
  },
  {
    id: 'holy', name: 'LICHT', group: 'status', icon: 'mdi-white-balance-sunny',
    nodes: [
      { id: 'smite', tier: 1, name: 'SMITE', text: 'Nach der letzten Kugel trifft ein Lichtschlag alles in der Nähe (22)', fx: { smite: 1 } },
      { id: 'righteous', tier: 2, name: 'RIGHTEOUS', text: 'Lichtschlag +11 Schaden pro aktuellem Herz', fx: { righteous: 1 } },
      { id: 'justice', tier: 2, name: 'JUSTICE', text: '+1 Max-Herz pro 500 Lichtschlag-Kills (höchstens 3)', fx: { justice: 1 } },
      { id: 'angelic', tier: 3, name: 'ANGELIC', text: 'Alle 500 Lichtschlag-Kills 1 Herz Heilung', fx: { angelic: 1 } },
    ],
  },

  // ---------- Verteidigung ----------
  {
    id: 'health', name: 'LEBEN', group: 'defense', icon: 'mdi-heart',
    nodes: [
      { id: 'vitality', tier: 1, name: 'VITALITY', text: '+1 Max-Herz', mods: [{ s: 'hearts', f: 1 }] },
      { id: 'anger', tier: 2, name: 'ANGER', text: 'Nach einem Treffer 30 s Schaden und Feuerrate +75 % (alle 60 s)', fx: { anger: 1 } },
      { id: 'giant', tier: 2, name: 'GIANT', text: '+2 Max-Herzen, Figur +25 % größer', mods: [{ s: 'hearts', f: 2 }, { s: 'charSize', p: 0.25 }] },
      { id: 'regeneration', tier: 3, name: 'REGENERATION', text: 'Heilt 1 Herz alle 90 s', fx: { regeneration: 1 } },
    ],
  },
  {
    id: 'shield', name: 'SCHILD', group: 'defense', icon: 'mdi-shield-cross',
    nodes: [
      { id: 'aegis', tier: 1, once: true, name: 'AEGIS', text: 'Ein Schild blockt einen Treffer und lädt in 2 Minuten neu', fx: { aegis: 1 } },
      { id: 'blessed', tier: 2, name: 'BLESSED', text: 'Nachladen und Lauftempo +25 %, solange der Schild steht', fx: { blessed: 1 } },
      { id: 'wrath', tier: 2, name: 'WRATH', text: 'Solange der Schild steht, jede Sekunde ein Blitz', fx: { wrath: 1 } },
      { id: 'stalwart', tier: 3, once: true, name: 'STALWART', text: 'Der Schild lädt in 1 Minute neu', fx: { stalwart: 1 } },
    ],
  },
  {
    id: 'evade', name: 'AUSWEICHEN', group: 'defense', icon: 'mdi-run',
    nodes: [
      { id: 'evasion', tier: 1, name: 'EVASION', text: 'Ausweichen +20 %', mods: [{ s: 'dodge', f: 0.2 }] },
      { id: 'nimble', tier: 2, name: 'NIMBLE', text: 'Ausweichen +10 %, Lauftempo +10 %', mods: [{ s: 'dodge', f: 0.1 }, { s: 'moveSpeed', p: 0.1 }] },
      { id: 'tiny', tier: 2, name: 'TINY', text: 'Ausweichen +5 %, Figur 25 % kleiner', mods: [{ s: 'dodge', f: 0.05 }, { s: 'charSize', p: -0.25 }] },
      { id: 'reflex', tier: 3, name: 'REFLEX', text: 'Lauftempo +15 %, Ausweichen wächst mit Lauftempo-Boni', mods: [{ s: 'moveSpeed', p: 0.15 }], fx: { reflex: 1 } },
    ],
  },
  {
    id: 'soul', name: 'SEELE', group: 'defense', icon: 'mdi-heart-half-full',
    nodes: [
      { id: 'soulShield', tier: 1, name: 'SOUL SHIELD', text: '1 Seelenherz, alle 90 s ein weiteres (höchstens 3). Seelenherzen schlucken einen Treffer', fx: { soulShield: 1, soulGrant: 1 } },
      { id: 'soulExpand', tier: 2, name: 'SOUL EXPAND', text: '1 Seelenherz, Höchstzahl +2', fx: { soulExpand: 1, soulGrant: 1 } },
      { id: 'soulPower', tier: 2, name: 'SOUL POWER', text: '+10 % Schaden pro Seelenherz', fx: { soulPower: 1 } },
      { id: 'soulLink', tier: 3, once: true, name: 'SOUL LINK', text: '1 Seelenherz; geht eins verloren, verlieren alle Gegner 80 % Max-HP (keine Bosse)', fx: { soulLink: 1, soulGrant: 1 } },
    ],
  },

  // ---------- Allgemein ----------
  {
    id: 'pickup', name: 'SAMMLER', group: 'general', icon: 'mdi-magnet',
    nodes: [
      { id: 'magnetism', tier: 1, name: 'MAGNETISM', text: 'Einsammelradius +50 %', mods: [{ s: 'pickup', p: 0.5 }] },
      { id: 'recharge', tier: 2, name: 'RECHARGE', text: 'Einsammelradius +20 %, XP füllen mit 10 % Chance 1 Munition auf', mods: [{ s: 'pickup', p: 0.2 }], fx: { recharge: 1 } },
      { id: 'scholar', tier: 2, name: 'SCHOLAR', text: 'Einsammelradius +30 %, Sichtweite +25 %, XP +10 %', mods: [{ s: 'pickup', p: 0.3 }, { s: 'vision', p: 0.25 }, { s: 'xpGain', p: 0.1 }] },
      { id: 'thrill', tier: 3, name: 'THRILL', text: 'Einsammelradius +30 %, nach XP-Aufnahme 1 s Feuerrate +50 %', mods: [{ s: 'pickup', p: 0.3 }], fx: { thrill: 1 } },
    ],
  },
  {
    id: 'speed', name: 'TEMPO', group: 'general', icon: 'mdi-run-fast',
    nodes: [
      { id: 'haste', tier: 1, name: 'HASTE', text: 'Lauftempo +20 %, Feuerrate +5 %', mods: [{ s: 'moveSpeed', p: 0.2 }, { s: 'rate', p: 0.05 }] },
      { id: 'blazing', tier: 2, name: 'BLAZING', text: 'Lauftempo +10 %, entzündet beim Laufen Gegner in der Nähe (häufiger, je schneller)', mods: [{ s: 'moveSpeed', p: 0.1 }], fx: { blazing: 1 } },
      { id: 'runGun', tier: 2, name: 'RUN & GUN', text: 'Lauftempo beim Schießen +100 %', mods: [{ s: 'walk', p: 1 }] },
      { id: 'tailwind', tier: 3, name: 'TAILWIND', text: 'Alle 10 s Schaden und Lauftempo +10 % (bis 40 %), weg bei Treffer', fx: { tailwind: 1 } },
    ],
  },
  {
    id: 'glare', name: 'BLICK', group: 'general', icon: 'mdi-eye',
    nodes: [
      { id: 'glare', tier: 1, name: 'GLARE', text: 'Sichtweite +25 %, alle Gegner in Sichtweite nehmen 16 Schaden pro Sekunde', mods: [{ s: 'vision', p: 0.25 }], fx: { glare: 1 } },
      { id: 'intenseGlare', tier: 2, name: 'INTENSE GLARE', text: 'Sichtweite +25 %, Blickschaden ×2', mods: [{ s: 'vision', p: 0.25 }], fx: { intenseGlare: 1 } },
      { id: 'sightMagic', tier: 2, name: 'SIGHT MAGIC', text: 'Sichtweite +15 %, der Blick löst Treffer-Effekte aus', mods: [{ s: 'vision', p: 0.15 }], fx: { sightMagic: 1 } },
      { id: 'saccade', tier: 3, name: 'SACCADE', text: 'Sichtweite +25 %, der Blick trifft doppelt so oft', mods: [{ s: 'vision', p: 0.25 }], fx: { saccade: 1 } },
    ],
  },
  {
    id: 'aero', name: 'WIND', group: 'general', icon: 'mdi-weather-windy',
    nodes: [
      { id: 'gust', tier: 1, name: 'GUST', text: 'Alle 2 s eine Windböe, 22 Schaden alle 0,5 s', fx: { gust: 1 } },
      { id: 'windborne', tier: 2, name: 'WINDBORNE', text: 'Lauftempo +15 %, Böen skalieren mit Lauftempo', mods: [{ s: 'moveSpeed', p: 0.15 }], fx: { windborne: 1 } },
      { id: 'eyeStorm', tier: 2, name: 'EYE OF THE STORM', text: 'Alle 2 s doppelter Böenschaden um dich herum, Böen +6', fx: { eyeStorm: 1 } },
      { id: 'aeroMastery', tier: 3, name: 'AERO MASTERY', text: 'Böen +16 Schaden', fx: { aeroMastery: 1 } },
    ],
  },
]

// Alle Upgrades mit Baum-Bezug
export const UPGRADES = Object.fromEntries(
  TREES.flatMap((tree) => tree.nodes.map((node) => [node.id, { ...node, tree: tree.id }])),
)
export const TREE_BY_ID = Object.fromEntries(TREES.map((t) => [t.id, t]))

// ---------- Synergien: erscheinen nur, wenn alle Voraussetzungen gewählt sind ----------
export const SYNERGIES = [
  { id: 'hollowPoints', name: 'HOLLOW POINTS', text: 'Kugeln +11 Schaden (flach)', needs: ['harvest', 'lightweight'], mods: [{ s: 'flatDamage', f: 11 }] },
  { id: 'steamBurn', name: 'STEAM BURN', text: 'Einfrieren entzündet auch (2 Stapel)', needs: ['blaze', 'frostbite'], fx: { steamBurn: 1 } },
  {
    id: 'gunsmith', name: 'GUNSMITH', text: 'Schaden +30 %, Feuerrate +15 %, Nachladen +15 %, Magazin +1, Durchschlag +1',
    needs: ['bandolier', 'heavyRounds', 'hairTrigger'],
    mods: [{ s: 'damage', p: 0.3 }, { s: 'rate', p: 0.15 }, { s: 'reload', p: 0.15 }, { s: 'mag', f: 1 }, { s: 'pierce', f: 1 }],
  },
  { id: 'shortMag', name: 'SHORT MAG', text: 'Nachladen +75 %, Schaden +50 %, Magazin −4', needs: ['novaMag', 'freshMag'], mods: [{ s: 'reload', p: 0.75 }, { s: 'damage', p: 0.5 }, { s: 'mag', f: -4 }] },
  { id: 'flashpoint', name: 'FLASHPOINT', text: 'Blitz auf brennende Gegner löst eine Explosion aus (27)', needs: ['stormMastery', 'fireball'], fx: { flashpoint: 1 } },
  { id: 'bunker', name: 'BUNKER', text: 'Projektile +2, Feuerrate +25 %, Lauftempo −25 %', needs: ['entrench', 'volleyFire'], mods: [{ s: 'projectiles', f: 2 }, { s: 'rate', p: 0.25 }, { s: 'moveSpeed', p: -0.25 }] },
  {
    id: 'packLeader', name: 'PACK LEADER', text: 'Beschwörungsschaden und -tempo +35 %, Waffenschaden −35 %',
    needs: ['spiritVolley', 'bladeMastery'], mods: [{ s: 'summonDamage', p: 0.35 }, { s: 'summonRate', p: 0.35 }, { s: 'damage', p: -0.35 }],
  },
  { id: 'plague', name: 'PLAGUE', text: 'Fluch-Kills verfluchen Gegner in der Nähe', needs: ['ritual', 'harvest'], fx: { plague: 1 } },
  { id: 'dynamo', name: 'DYNAMO', text: 'Bei Munitionsgewinn 2 s Feuerrate +35 %', needs: ['recharge', 'capacitor'], fx: { dynamo: 1 } },
  { id: 'shadowStep', name: 'SHADOW STEP', text: 'Alle 10 s Feuerrate +10 % und Durchschlag +1 (bis 4×), weg bei Treffer', needs: ['tailwind', 'executioner'], fx: { shadowStep: 1 } },
  { id: 'crusader', name: 'CRUSADER', text: 'Lichtschlag-Kills verkürzen die Schild-Ladezeit um 1 s', needs: ['aegis', 'justice'], fx: { crusader: 1 } },
  { id: 'colossus', name: 'COLOSSUS', text: '+2 Max-Herzen, Lauftempo +25 %, Figur +25 % größer', needs: ['giant', 'angelic'], mods: [{ s: 'hearts', f: 2 }, { s: 'moveSpeed', p: 0.25 }, { s: 'charSize', p: 0.25 }] },
]
export const SYNERGY_BY_ID = Object.fromEntries(SYNERGIES.map((s) => [s.id, s]))

// ---------- Relikte: Boss-Belohnung, 1 aus 3. Fast jedes hat einen Nachteil ----------
export const RELICS = [
  { id: 'rElastic', name: 'RELIKT: GUMMI', text: 'Abpraller +2, Schaden −25 %, −1 Max-Herz', mods: [{ s: 'bounce', f: 2 }, { s: 'damage', p: -0.25 }, { s: 'hearts', f: -1 }] },
  { id: 'rStorm', name: 'RELIKT: STURM', text: 'Nachladen +25 %, Schaden −16 %, die letzte Kugel ruft Blitze in der Nähe', mods: [{ s: 'reload', p: 0.25 }, { s: 'damage', p: -0.16 }], fx: { stormRelic: 1 } },
  { id: 'rElements', name: 'RELIKT: ELEMENTE', text: 'Brand-, Blitzschaden und Freeze-Dauer +35 %', mods: [{ s: 'burnDamage', p: 0.35 }, { s: 'lightningDamage', p: 0.35 }, { s: 'freezeDuration', p: 0.35 }] },
  { id: 'rGlass', name: 'RELIKT: GLAS', text: 'Aller Schaden ×2, kein Ausweichen mehr, jeder Treffer tötet sofort', mods: [{ s: 'allDamage', x: 2 }, { s: 'dodgeCap', p: -1 }], fx: { glass: 1 } },
  { id: 'rMight', name: 'RELIKT: STÄRKE', text: '+1 Max-Herz, +2 Schaden pro Max-Herz', mods: [{ s: 'hearts', f: 1 }], fx: { might: 1 } },
  {
    id: 'rPower', name: 'RELIKT: WUCHT', text: 'Schaden +50 %, Geschossgröße +100 %, Durchschlag +1, Feuerrate −25 %, −1 Max-Herz',
    mods: [{ s: 'damage', p: 0.5 }, { s: 'size', p: 1 }, { s: 'pierce', f: 1 }, { s: 'rate', p: -0.25 }, { s: 'hearts', f: -1 }],
  },
  {
    id: 'rRage', name: 'RELIKT: ZORN', text: 'Feuerrate +60 %, Streuung +60°, Schaden −50 %, Rückstoß −95 %, verdreifacht das Grund-Magazin',
    mods: [{ s: 'rate', p: 0.6 }, { s: 'spread', f: 60 }, { s: 'damage', p: -0.5 }, { s: 'knockback', p: -0.95 }, { s: 'mag', x: 3 }],
  },
  { id: 'rSpeed', name: 'RELIKT: EILE', text: 'Lauftempo +50 %, −1 Max-Herz', mods: [{ s: 'moveSpeed', p: 0.5 }, { s: 'hearts', f: -1 }] },
  {
    id: 'rStillness', name: 'RELIKT: STILLE', text: 'Kein Laufen beim Schießen, Schaden +100 %, Geschossgröße +100 %, Projektile +1',
    mods: [{ s: 'walk', p: -1 }, { s: 'damage', p: 1 }, { s: 'size', p: 1 }, { s: 'projectiles', f: 1 }],
  },
  { id: 'rSummoning', name: 'RELIKT: RUF', text: 'Beschwörungsschaden und -tempo +50 %, Nachladen −50 %', mods: [{ s: 'summonDamage', p: 0.5 }, { s: 'summonRate', p: 0.5 }, { s: 'reload', p: -0.5 }] },
  { id: 'rVitality', name: 'RELIKT: LEBENSKRAFT', text: '+4 Max-Herzen, Ausweichen −25 %', mods: [{ s: 'hearts', f: 4 }, { s: 'dodge', f: -0.25 }] },
  { id: 'rWind', name: 'RELIKT: RÜCKENWIND', text: 'Lauftempo +10 %, aller Schaden skaliert mit Lauftempo-Boni, Schaden −15 %', mods: [{ s: 'moveSpeed', p: 0.1 }, { s: 'allDamage', p: -0.15 }], fx: { windScale: 1 } },
]
export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]))

// ---------- Evolutionen: ab Level 20, 1 aus 3 für die eigene Waffe ----------
export const EVOLUTIONS = {
  pistol: [
    { id: 'deadeye', name: 'DEADEYE', text: '30 % Chance auf dreifachen Schaden', fx: { deadeye: 1 } },
    { id: 'carom', name: 'CAROM', text: 'Abpraller +1, +20 % Schaden pro Abpraller', mods: [{ s: 'bounce', f: 1 }], fx: { carom: 1 } },
    { id: 'hammerFan', name: 'HAMMER FAN', text: 'Erste und letzte Kugel des Magazins +3 Projektile', fx: { hammerFan: 1 } },
  ],
  smg: [
    { id: 'sparkMag', name: 'SPARK MAG', text: 'Jeder 10. Schuss eine Welle aus 5 Blitzen', fx: { sparkMag: 1 } },
    { id: 'cryoRounds', name: 'CRYO ROUNDS', text: '10 % Freeze-Chance, +300 % Schaden gegen Gefrorene', fx: { cryoRounds: 1 } },
    { id: 'incendiary', name: 'INCENDIARY', text: '20 % Chance auf Brennen (2 Stapel) in kleiner Fläche', fx: { incendiary: 1 } },
  ],
  shotgun: [
    {
      id: 'breacher', name: 'BREACHER', text: 'Schaden +200 %, Projektile +2, Durchschlag +2, Größe +200 %, Streuung +50°, Reichweite −40 %',
      mods: [{ s: 'damage', p: 2 }, { s: 'projectiles', f: 2 }, { s: 'pierce', f: 2 }, { s: 'size', p: 2 }, { s: 'spread', f: 50 }, { s: 'range', p: -0.4 }],
    },
    { id: 'doubleBarrel', name: 'DOUBLE BARREL', text: 'Magazin +2, ein zweiter Lauf feuert nach hinten', mods: [{ s: 'mag', f: 2 }], fx: { backVolley: 1 } },
    { id: 'slug', name: 'SLUG', text: 'Nur noch 1 Projektil, Größe +400 %; jedes weitere Projektil wird zu +50 % Schaden', mods: [{ s: 'size', p: 4 }], fx: { slug: 1 } },
  ],
  rifle: [
    { id: 'minigun', name: 'MINIGUN', text: 'Feuerrate +100 %, dreifaches Grund-Magazin, Streuung +8°, Schaden −25 %', mods: [{ s: 'rate', p: 1 }, { s: 'mag', x: 3 }, { s: 'spread', f: 8 }, { s: 'damage', p: -0.25 }] },
    { id: 'longshot', name: 'LONGSHOT', text: 'Schaden +60 %, Durchschlag +2, Geschosstempo +50 %, Feuerrate −25 %', mods: [{ s: 'damage', p: 0.6 }, { s: 'pierce', f: 2 }, { s: 'bulletSpeed', p: 0.5 }, { s: 'rate', p: -0.25 }] },
    { id: 'stormRifle', name: 'STORM RIFLE', text: 'Jeder Treffer hat 15 % Chance auf einen Blitz', fx: { stormRifle: 1 } },
  ],
  sniper: [
    { id: 'railgun', name: 'RAILGUN', text: 'Unbegrenzter Durchschlag, Geschosstempo +100 %, Größe +50 %', mods: [{ s: 'pierce', f: 99 }, { s: 'bulletSpeed', p: 1 }, { s: 'size', p: 0.5 }] },
    { id: 'cryoRail', name: 'CRYO RAIL', text: 'Jeder Treffer friert ein, +50 % Schaden gegen Gefrorene', fx: { cryoRail: 1 } },
    { id: 'scout', name: 'SCOUT', text: 'Lauftempo +25 %, Lauftempo beim Schießen +100 %, Schaden skaliert mit Lauftempo', mods: [{ s: 'moveSpeed', p: 0.25 }, { s: 'walk', p: 1 }], fx: { windScale: 1 } },
  ],
  flamer: [
    { id: 'overclock', name: 'OVERCLOCK', text: 'Der Tank füllt sich, wenn du nicht schießt; Nachladen −70 %; unter 75 % Tank doppelter Brand', mods: [{ s: 'reload', p: -0.7 }], fx: { overclock: 1 } },
    { id: 'heatwave', name: 'HEATWAVE', text: 'Halbe Feuerrate, +8 Grundschaden, Brand skaliert mit Waffenschaden', mods: [{ s: 'rate', p: -0.5 }, { s: 'flatDamage', f: 8 }], fx: { heatwave: 1 } },
    { id: 'firestorm', name: 'FIRESTORM', text: 'Jeder 3. Kill hinterlässt brennenden Boden', fx: { combustion: 1 } },
  ],
  rocket: [
    { id: 'cluster', name: 'CLUSTER', text: 'Raketen zerfallen in 5 kleine Bomben à 20 % Schaden', fx: { cluster: 1 } },
    { id: 'napalm', name: 'NAPALM', text: 'Größe +30 %, Tempo −30 %, hinterlässt 3 s Brandfläche (50 % Schaden pro Sekunde)', mods: [{ s: 'size', p: 0.3 }, { s: 'bulletSpeed', p: -0.3 }], fx: { napalm: 1 } },
    { id: 'thunderhead', name: 'THUNDERHEAD', text: 'Jede Explosion ruft 3 Blitze in der Nähe', fx: { thunderhead: 1 } },
  ],
}
export const EVOLUTION_BY_ID = Object.fromEntries(
  Object.entries(EVOLUTIONS).flatMap(([weapon, list]) => list.map((e) => [e.id, { ...e, weapon }])),
)
