// OMGO CRAWLER: Itemsystem – Daten und reine Logik (ohne three.js, in Node testbar).
// Konzept: docs/crawler-itemsystem.md. Vorbild sind die Mechaniken von The Binding of Isaac (Pools, Qualität,
// keine Doppelten, Raumtypen, Pakte, Wandlungen), Items und Effekte sind eigene Entwürfe.
//
// Ein Item:
//   type     passive | active | talisman
//   quality  0–4 (selten = hoch; tiefer im Verlies häufiger)
//   pools    { pool: Gewicht } – aus welchen Quellen es kommen kann
//   tags     Set-Tags für Wandlungen (schneide/wucht/blut/knall/aas) und Waffen-Affinität (schneide/wucht/stich)
//   short    Kurztext (Flavour), desc: was das Item genau macht – beides sieht der Spieler (Banner, Sockel-Hinweis,
//            Tab-Übersicht, Sammlung)
//   add/mul  Werte-Boni (siehe computeStats), when: { kind, add, mul } nur mit passender Waffenart
//   pickup   einmalig beim Aufheben: maxHp, heal ('full' oder Zahl), armor
//   effects  Schlüssel der Effekt-Handler im Engine (engine.js, EFFECTS)
//   charge   Ladung aktiver Items (Kills)
//   unlock   { stat, min } – Freischaltung über die Spielstatistik; ohne unlock von Anfang an im Pool
//   icon     { shape, color } – Darstellung auf dem Sockel und im HUD

export const ITEMS = {
  // ---------- Passiv: Werte ----------
  wetzstein: { name: 'Wetzstein', short: 'Schärfer.', desc: '+12 % Schaden. Mit Schneidwaffen gehen Gliedmaßen leichter ab.', type: 'passive', quality: 1, pools: { schatz: 1, kraemer: 1 }, tags: ['schneide'], mul: { damage: 1.12 }, when: { kind: 'cut', add: { limbMult: 0.3 } }, icon: { shape: 'box', color: '#9aa3ad' } },
  bleigewicht: { name: 'Bleigewicht im Griff', short: 'Schwer liegt es in der Hand.', desc: '+30 % Wucht (mehr Rückstoß und Hitstop), −6 % Schlagtempo.', type: 'passive', quality: 1, pools: { schatz: 1, kraemer: 1 }, tags: ['wucht'], mul: { weight: 1.3, swing: 0.94 }, icon: { shape: 'cyl', color: '#5d6670' } },
  langer_stiel: { name: 'Langer Stiel', short: 'Ein Stück weiter.', desc: '+0,4 m Reichweite im Nahkampf.', type: 'passive', quality: 1, pools: { schatz: 1, kraemer: 1 }, tags: ['stich'], add: { range: 0.4 }, icon: { shape: 'stick', color: '#8a5a34' } },
  kaffeesatz: { name: 'Kaffeesatz', short: 'Hellwach.', desc: '+8 % Lauftempo.', type: 'passive', quality: 0, pools: { kraemer: 1, boss: 1 }, tags: [], mul: { move: 1.08 }, icon: { shape: 'sphere', color: '#3a2414' } },
  eingelegtes_herz: { name: 'Eingelegtes Herz', short: 'Schlägt noch.', desc: '+20 Max-Leben und heilt dich voll.', type: 'passive', quality: 1, pools: { boss: 1, schrein: 1 }, tags: ['aas'], pickup: { maxHp: 20, heal: 'full' }, icon: { shape: 'heart', color: '#c4161c' } },
  lederschuerze: { name: 'Lederschürze', short: 'Hält was ab.', desc: '+20 Panzer. Panzer fängt Schaden ab, bevor du Leben verlierst.', type: 'passive', quality: 1, pools: { kraemer: 1, schrein: 1 }, tags: ['schneide'], pickup: { armor: 20 }, icon: { shape: 'plate', color: '#6a3a1e' } },
  trockenfleisch: { name: 'Trockenfleisch', short: 'Zäh, aber nahrhaft.', desc: '+10 Max-Leben, heilt 10.', type: 'passive', quality: 0, pools: {}, tags: ['aas'], pickup: { maxHp: 10, heal: 10 }, icon: { shape: 'box', color: '#7a2a1a' } },
  sehnenwickel: { name: 'Sehnenwickel', short: 'Locker im Handgelenk.', desc: '+15 % Schlagtempo, 0,1 s mehr Zeit für die nächste Kombo.', type: 'passive', quality: 2, pools: { schatz: 1, boss: 1 }, tags: [], mul: { swing: 1.15 }, add: { comboWindow: 0.1 }, icon: { shape: 'torus', color: '#d8b8a0' } },
  gluckspfennig: { name: 'Zerkratzter Glückspfennig', short: 'Kopf oder Zahl?', desc: '+1 Glück: mehr Zähne, Schlüssel und Ampullen von Gegnern.', type: 'passive', quality: 1, pools: { schatz: 1, kraemer: 1 }, tags: [], add: { luck: 1 }, icon: { shape: 'coin', color: '#c8a040' } },
  schweres_schuhwerk: { name: 'Schweres Schuhwerk', short: 'Aus dem Weg.', desc: 'Ausweichen kostet 25 % weniger Ausdauer. Wen du beim Ausweichen rammst, der wird umgestoßen.', type: 'passive', quality: 2, pools: { boss: 1 }, tags: ['wucht'], mul: { dodgeCost: 0.75 }, effects: ['dashKnock'], unlock: { stat: 'bestFloor', min: 3 }, icon: { shape: 'box', color: '#2a2a2a' } },

  // ---------- Passiv: Effekte ----------
  rostige_kerbe: { name: 'Rostige Kerbe', short: 'Die Wunde will nicht zu.', desc: 'Nahkampf-Treffer lassen Gegner bluten: 12 Schaden über 3 s.', type: 'passive', quality: 2, pools: { schatz: 1 }, tags: ['schneide'], effects: ['bleed'], icon: { shape: 'tetra', color: '#8a4a2a' } },
  zuendkapseln: { name: 'Zündkapseln', short: 'Lose Teile gehen hoch.', desc: 'Abgetrennte Gliedmaßen explodieren nach 0,8 s (40 Schaden, 2,5 m). Steh nicht zu nah dran.', type: 'passive', quality: 3, pools: { schatz: 1, geheim: 1 }, tags: ['knall'], effects: ['limbBomb'], unlock: { stat: 'severs', min: 500 }, icon: { shape: 'cyl', color: '#ff6a1a' } },
  kettenreaktion: { name: 'Kettenreaktion', short: 'Einer platzt, alle platzen.', desc: 'Zerplatzt ein Gegner, explodiert er (45 Schaden, 3 m) und kann weitere zum Platzen bringen.', type: 'passive', quality: 3, pools: { geheim: 1, blut: 1 }, tags: ['knall'], effects: ['chainBlast'], unlock: { stat: 'explodes', min: 200 }, icon: { shape: 'octa', color: '#ff3a10' } },
  blutegelglas: { name: 'Blutegelglas', short: 'Sie trinken für dich.', desc: '+3 Leben für jeden Nahkampf-Kill.', type: 'passive', quality: 2, pools: { schatz: 1, blut: 1 }, tags: ['blut'], add: { lifesteal: 3 }, icon: { shape: 'jar', color: '#6a0a14' } },
  kopfgeld: { name: 'Kopfgeld', short: 'Köpfe zahlen sich aus.', desc: 'Jede Enthauptung bringt 2 Zähne und +50 Punkte.', type: 'passive', quality: 1, pools: { schatz: 1, kraemer: 1 }, tags: [], effects: ['bounty'], icon: { shape: 'skull', color: '#e8e0d0' } },
  fleischhaken: { name: 'Fleischhaken', short: 'Komm her.', desc: 'Ein aufgeladener Wuchtschlag zieht den getroffenen Gegner zu dir heran.', type: 'passive', quality: 2, pools: { schatz: 1, boss: 1 }, tags: [], effects: ['hook'], icon: { shape: 'hook', color: '#9aa3ad' } },
  autobatterie: { name: 'Autobatterie', short: 'Der dritte kribbelt.', desc: 'Der 3. Schlag der Kombo springt als Blitz auf bis zu 3 Gegner in der Nähe über (25 Schaden).', type: 'passive', quality: 3, pools: { schatz: 1, geheim: 1 }, tags: [], effects: ['lightning'], unlock: { stat: 'bestFloor', min: 7 }, icon: { shape: 'box', color: '#3a8aff' } },
  dornenhemd: { name: 'Dornenhemd', short: 'Wer anfasst, blutet.', desc: 'Wer dich im Nahkampf trifft, erleidet 20 Schaden.', type: 'passive', quality: 2, pools: { schrein: 1, kraemer: 1 }, tags: [], effects: ['thorns'], icon: { shape: 'spiky', color: '#4a6a2a' } },
  rasierschuhe: { name: 'Rasierschuhe', short: 'Rutsch rein.', desc: 'Beim Sliden schneidest du Gegnern in die Beine (30 Schaden, Beine können abreißen).', type: 'passive', quality: 2, pools: { schatz: 1 }, tags: ['schneide'], effects: ['slideCut'], unlock: { stat: 'bestFloor', min: 4 }, icon: { shape: 'tetra', color: '#c8d0d8' } },
  wirbelgurt: { name: 'Wirbelgurt', short: 'Mitten durch.', desc: 'Wen du beim Ausweichen durchquerst, erleidet 35 Schnittschaden.', type: 'passive', quality: 3, pools: { boss: 1, blut: 1 }, tags: [], effects: ['dashCut'], unlock: { stat: 'bossKills', min: 3 }, icon: { shape: 'torus', color: '#a01a1a' } },
  geisterarm: { name: 'Geisterarm', short: 'Du bist nicht allein.', desc: 'Jeder 4. Schlag trifft kurz darauf ein zweites Mal als Geisterschlag (60 % Schaden).', type: 'passive', quality: 3, pools: { geheim: 1 }, tags: [], effects: ['ghostArm'], unlock: { stat: 'runs', min: 25 }, icon: { shape: 'stick', color: '#8ae8ff' } },
  galle: { name: 'Galle im Magen', short: 'Es kommt hoch.', desc: 'Wenn du Schaden nimmst, spuckst du Säure nach vorn (30 Schaden).', type: 'passive', quality: 2, pools: { geheim: 1, blut: 1 }, tags: ['aas'], effects: ['bile'], unlock: { stat: 'kills', min: 1000 }, icon: { shape: 'sphere', color: '#8aff3a' } },
  fresslust: { name: 'Fresslust', short: 'Mehr davon.', desc: 'Blut-Globs füllen die Blutphiole doppelt so schnell. Health-Kisten geben keine Phiolen-Ladung mehr, sondern heilen nur halb so viel direkt.', type: 'passive', quality: 1, pools: { schatz: 1 }, tags: ['blut', 'aas'], effects: ['gluttony'], icon: { shape: 'sphere', color: '#ff2a3a' } },
  nagelgurt: { name: 'Nagelgurt', short: 'Es klimpert.', desc: 'Gegner lassen deutlich öfter Munition fallen (+8 %).', type: 'passive', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['ammoDrops'], icon: { shape: 'cyl', color: '#4a5562' } },
  schlachterehre: { name: 'Schlachterehre', short: 'Gnadenstoß.', desc: 'Gegner unter 20 % Leben werden vom nächsten Nahkampf-Treffer enthauptet (nicht bei Bossen).', type: 'passive', quality: 3, pools: { boss: 1 }, tags: ['schneide'], effects: ['execute'], unlock: { stat: 'decaps', min: 300 }, icon: { shape: 'blade', color: '#d8303a' } },
  schaedelplatte: { name: 'Zersplitterte Schädelplatte', short: 'Klingeln im Kopf.', desc: 'Kopftreffer mit stumpfen Waffen betäuben 1 s.', type: 'passive', quality: 2, pools: { schatz: 1 }, tags: ['wucht'], effects: ['skullStun'], unlock: { stat: 'bestFloor', min: 5 }, icon: { shape: 'plate', color: '#d8d0c0' } },

  // ---------- Qualität 4 ----------
  zweites_herz: { name: 'Zweites Herz', short: 'Noch nicht.', desc: 'Wenn du stirbst, stehst du einmal mit 50 Leben wieder auf.', type: 'passive', quality: 4, pools: { blut: 1, schrein: 1 }, tags: [], effects: ['revive'], unlock: { stat: 'bestFloor', min: 10 }, icon: { shape: 'heart', color: '#ffd84a' } },
  blutmond: { name: 'Blutmond', short: 'Hunger.', desc: '+50 % Schaden. Nach 5 s ohne Kampf verlierst du 1 Leben pro Sekunde (nie unter 1). Jeder Kill heilt 5.', type: 'passive', quality: 4, pools: { blut: 1 }, tags: ['blut'], mul: { damage: 1.5 }, effects: ['bloodMoon'], unlock: { stat: 'pacts', min: 5 }, icon: { shape: 'sphere', color: '#ff1a1a' } },
  schuerze_schlaechter: { name: 'Schürze des Schlächters', short: 'Jetzt bist du er.', desc: '+2 Durchschlag (mehr Gegner pro Schlag). Wer in 8 m sieht, wie du jemanden zerstückelst, flieht 2 s.', type: 'passive', quality: 4, pools: { schlaechter: 1 }, tags: ['schneide'], add: { cleave: 2 }, effects: ['fearGore'], unlock: { stat: 'bossKills', min: 1 }, icon: { shape: 'plate', color: '#d8d0c0' } },
  zeitgerinnsel: { name: 'Zeitgerinnsel', short: 'Alles wird zäh.', desc: '3 Kills innerhalb von 2 s: Die Welt läuft 3 s in Zeitlupe, du bleibst normal schnell.', type: 'passive', quality: 4, pools: { blut: 1, geheim: 1 }, tags: [], effects: ['timeClot'], unlock: { stat: 'bestFloor', min: 15 }, icon: { shape: 'octa', color: '#7a0a2a' } },

  // ---------- Aktiv (Taste E, Ladung = Kills) ----------
  knochenwuerfel: { name: 'Knochenwürfel', short: 'Noch mal.', desc: 'Würfelt alle Item-Sockel im Umkreis von 10 m neu.', type: 'active', quality: 3, charge: 4, pools: { schatz: 0.7, geheim: 1 }, tags: [], effects: ['reroll'], unlock: { stat: 'runs', min: 10 }, icon: { shape: 'box', color: '#e8e0d0' } },
  fleischwolf: { name: 'Fleischwolf', short: 'Nichts verkommt.', desc: 'Alle Leichen im Umkreis von 10 m werden zu Blut-Globs (füllen die Blutphiole).', type: 'active', quality: 2, charge: 3, pools: { schatz: 1, boss: 1 }, tags: ['aas'], effects: ['grinder'], icon: { shape: 'cyl', color: '#9aa3ad' } },
  kreischglocke: { name: 'Kreischglocke', short: 'Lauft.', desc: 'Alle Gegner im Umkreis von 10 m fliehen 4 s vor dir (Bosse 1,5 s).', type: 'active', quality: 1, charge: 2, pools: { schatz: 1, kraemer: 1 }, tags: [], effects: ['bell'], icon: { shape: 'cone', color: '#c8a040' } },
  wutspritze: { name: 'Wutspritze', short: 'Rot sehen.', desc: '6 s doppeltes Schlagtempo. Treffer lösen eine kurze Zeitlupe aus.', type: 'active', quality: 2, charge: 4, pools: { schatz: 1, blut: 1 }, tags: ['blut'], effects: ['rage'], unlock: { stat: 'transforms', min: 1 }, icon: { shape: 'stick', color: '#ff2a2a' } },
  leichenzuender: { name: 'Leichenzünder', short: 'Die Toten knallen.', desc: 'Die nächste Leiche in Blickrichtung (bis 15 m) explodiert: 60 Schaden im Umkreis von 3,5 m.', type: 'active', quality: 2, charge: 2, pools: { schatz: 1, geheim: 1 }, tags: ['knall'], effects: ['corpseBomb'], icon: { shape: 'cyl', color: '#ff6a1a' } },
  enterkette: { name: 'Enterkette', short: 'Hab dich.', desc: 'Zieht dich zum anvisierten Gegner (bis 14 m). Der Aufprall betäubt ihn 1,2 s.', type: 'active', quality: 2, charge: 2, pools: { schatz: 1, boss: 1 }, tags: ['stich'], effects: ['grapple'], unlock: { stat: 'bestFloor', min: 6 }, icon: { shape: 'hook', color: '#5d6670' } },

  // ---------- Talismane ----------
  abgenagter_finger: { name: 'Abgenagter Finger', short: 'Zeigt auf Zähne.', desc: '+10 % Chance auf Zähne von Gegnern.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['toothLuck'], icon: { shape: 'stick', color: '#e8d8c0' } },
  schluesselbund: { name: 'Rostiger Schlüsselbund', short: 'Immer einer dabei.', desc: 'Zu Beginn jeder Ebene bekommst du 1 Schlüssel.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['keyring'], icon: { shape: 'torus', color: '#8a5a34' } },
  milchzahn: { name: 'Milchzahn', short: 'Wer sammelt, gewinnt.', desc: 'Jede Enthauptung gibt +0,1 Glück bis zum Ende der Ebene.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['milkTooth'], unlock: { stat: 'decaps', min: 100 }, icon: { shape: 'cone', color: '#ffffff' } },
  totenkopfnadel: { name: 'Totenkopfnadel', short: 'Für die Großen.', desc: '+20 % Schaden gegen Bosse und Elite-Gegner.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['bossBane'], icon: { shape: 'skull', color: '#c8c0b0' } },
  verbogener_nagel: { name: 'Verbogener Nagel', short: 'Volle Kisten.', desc: 'Munitionskisten enthalten 50 % mehr.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1 }, tags: [], effects: ['fullCrates'], icon: { shape: 'stick', color: '#4a5562' } },
  kerzenstummel: { name: 'Kerzenstummel', short: 'Licht findet Risse.', desc: 'Bei eingeschalteter Lampe (F) leuchten brüchige Mauern.', type: 'talisman', quality: 1, pools: { kraemer: 1, truhe: 1, geheim: 0.5 }, tags: [], effects: ['candle'], unlock: { stat: 'secrets', min: 1 }, icon: { shape: 'cyl', color: '#f0e0b0' } },
}
for (const [id, it] of Object.entries(ITEMS)) {
  it.id = id
  it.tags ??= []
  it.effects ??= []
}
export const ITEM_IDS = Object.keys(ITEMS)

/** Was ein Item genau macht (für Banner, Sockel, Tab-Übersicht, Sammlung) – bei aktiven Items mit Ladung */
export function describe(id) {
  const it = ITEMS[id]
  if (!it) return ''
  if (it.type === 'active') return `${it.desc} Lädt sich mit ${it.charge} Kills auf (Taste E).`
  return it.desc
}
export const FILLER_ITEM = 'trockenfleisch'

// ---------- Wandlungen (3 verschiedene Items mit demselben Set-Tag) ----------
export const SETS = {
  metzger: { tag: 'schneide', name: 'METZGER', short: 'Alles fällt auseinander.', desc: 'Mit Schneidwaffen gehen Gliedmaßen viel leichter ab.', when: { kind: 'cut', add: { limbMult: 1.2 } }, effects: [] },
  knochenbrecher: { tag: 'wucht', name: 'KNOCHENBRECHER', short: 'Der Boden bebt.', desc: 'Ein voll aufgeladener Wuchtschlag löst eine Schockwelle nach vorn aus (20 Schaden, Rückstoß, Betäubung).', effects: ['shockwave'] },
  blutsauger: { tag: 'blut', name: 'BLUTSAUGER', short: 'Es ruft nach dir.', desc: 'Blut-Globs fliegen dir aus 8 m zu, +2 Leben für jeden Nahkampf-Kill.', add: { lifesteal: 2 }, effects: ['globMagnet'] },
  sprengmeister: { tag: 'knall', name: 'SPRENGMEISTER', short: 'Feuer ist ein Freund.', desc: 'Eigene Explosionen schaden dir nicht mehr und sind 30 % größer.', effects: ['blastProof'] },
  aasfresser: { tag: 'aas', name: 'AASFRESSER', short: 'Nichts verkommt.', desc: 'Leichen in deiner Nähe heilen dich langsam (bis zu 20 Leben je Leiche).', effects: ['carrion'] },
}
export const SET_SIZE = 3

/** Aktive Wandlungen aus den bisher gesammelten Items (Passive und Aktive; Doppelte zählen nicht) */
export function activeSets(collectedIds) {
  const counts = {}
  for (const id of new Set(collectedIds)) {
    const it = ITEMS[id]
    if (!it || it.type === 'talisman') continue
    for (const t of it.tags) counts[t] = (counts[t] ?? 0) + 1
  }
  return Object.keys(SETS).filter((k) => (counts[SETS[k].tag] ?? 0) >= SET_SIZE)
}

/** Wie viele Items fehlen je Set noch (für Tests/Debug) */
export function setProgress(collectedIds) {
  const out = {}
  for (const [k, s] of Object.entries(SETS)) out[k] = [...new Set(collectedIds)].filter((id) => ITEMS[id] && ITEMS[id].type !== 'talisman' && ITEMS[id].tags.includes(s.tag)).length
  return out
}

// ---------- Werte ----------
// Ablauf: Basiswerte → flache Boni addieren → Multiplikatoren multiplizieren → Grenzen.
export const STAT_CAPS = { swing: 2, rangeAdd: 1.2, move: 7, dashCdMin: 0.35, cleaveMax: 8, dodgeCostMin: 0.4 }

function collectMods(sources, kind) {
  const add = {}
  const mul = {}
  const put = (a, m) => {
    for (const [k, v] of Object.entries(a ?? {})) add[k] = (add[k] ?? 0) + v
    for (const [k, v] of Object.entries(m ?? {})) mul[k] = (mul[k] ?? 1) * v
  }
  for (const s of sources) {
    if (!s) continue
    put(s.add, s.mul)
    if (s.when && (!s.when.kind || s.when.kind === kind)) put(s.when.add, s.when.mul)
  }
  return { add, mul }
}

/**
 * Endwerte für Waffe und Spieler.
 * @param weapon  Nahkampfwaffe aus MELEE (damage, speed, range, weight, cleave, limbMult, lifesteal, kind)
 * @param player  { speed, dashCooldown, comboWindow }
 * @param sources Items, Wandlungen und Zeit-Effekte – alles mit add/mul/when
 */
export function computeStats(weapon, player, sources = []) {
  const { add, mul } = collectMods(sources, weapon.kind)
  const m = (k) => mul[k] ?? 1
  const a = (k) => add[k] ?? 0
  const swing = Math.min(STAT_CAPS.swing, m('swing'))
  return {
    damage: weapon.damage * m('damage'),
    damageMul: m('damage'),
    speed: (weapon.speed ?? 1) * swing,
    range: weapon.range + Math.min(STAT_CAPS.rangeAdd, a('range')),
    weight: (weapon.weight ?? 1) * m('weight'),
    cleave: Math.min(STAT_CAPS.cleaveMax, (weapon.cleave ?? 1) + a('cleave')),
    limbMult: (weapon.limbMult ?? 1) + a('limbMult'),
    lifesteal: (weapon.lifesteal ?? 0) + a('lifesteal'),
    move: Math.min(STAT_CAPS.move, player.speed * m('move')),
    dashCd: Math.max(STAT_CAPS.dashCdMin, player.dashCooldown * m('dashCd')),
    dodgeCost: Math.max(STAT_CAPS.dodgeCostMin, m('dodgeCost')), // Multiplikator auf die Ausdauerkosten des Ausweichens
    comboWindow: player.comboWindow + a('comboWindow'),
    luck: a('luck'),
  }
}

// ---------- Freischaltungen ----------
export const UNLOCK_STATS = ['runs', 'kills', 'severs', 'bestFloor', 'decaps', 'explodes', 'bossKills', 'pacts', 'secrets', 'transforms']
export const isUnlocked = (item, stats = {}) => !item.unlock || (stats[item.unlock.stat] ?? 0) >= item.unlock.min
export function unlockedItems(stats = {}) {
  return new Set(ITEM_IDS.filter((id) => isUnlocked(ITEMS[id], stats)))
}
/** Items, die durch den Wechsel von before zu after neu freigeschaltet wurden */
export function newlyUnlocked(before = {}, after = {}) {
  return ITEM_IDS.filter((id) => !isUnlocked(ITEMS[id], before) && isUnlocked(ITEMS[id], after))
}

// ---------- Pools ----------
export const POOLS = ['schatz', 'kraemer', 'boss', 'blut', 'schrein', 'geheim', 'truhe', 'schlaechter']
// in diesen Pools wird ein gesehenes Item nur seltener (×0,5), sonst fliegt es aus dem Pool
const SOFT_POOLS = new Set(['kraemer', 'truhe'])
const KIND_TAG = { cut: 'schneide', blunt: 'wucht', pierce: 'stich' }

/** Tiefenfaktor: starke Items (Qualität ≥ 3) sind oben selten, tief unten häufiger */
export function depthFactor(quality, floor) {
  if (quality < 3) return 1
  const f = floor >= 11 ? 1.5 : floor >= 6 ? 1 : 0.5
  return quality === 4 ? f * 0.6 : f
}

/**
 * Pools eines Runs.
 * @param unlocked Set der freigeschalteten Item-IDs
 * @param kind     Waffenart der Nahkampfwaffe (cut/blunt/pierce): passende Items ×1,3
 */
export function createPools(unlocked = new Set(ITEM_IDS), kind = 'cut') {
  const weights = {}
  for (const p of POOLS) weights[p] = new Map()
  for (const id of ITEM_IDS) {
    if (!unlocked.has(id)) continue
    for (const [p, w] of Object.entries(ITEMS[id].pools)) if (weights[p] && w > 0) weights[p].set(id, w)
  }
  const affinity = KIND_TAG[kind]
  const taken = new Set()

  function candidates(pool, floor, type, exclude) {
    const list = []
    for (const [id, w] of weights[pool] ?? []) {
      const it = ITEMS[id]
      if (taken.has(id) || exclude?.has(id) || (type && it.type !== type)) continue
      const weight = w * depthFactor(it.quality, floor) * (affinity && it.tags.includes(affinity) ? 1.3 : 1)
      if (weight > 0) list.push([id, weight])
    }
    return list
  }

  return {
    /** gewichtet ziehen; leerer Pool → schatz → Füll-Item. Das Item gilt als gesehen. */
    draw(pool, { floor = 1, rng = Math.random, type = null, exclude = null } = {}) {
      let src = pool
      let list = candidates(pool, floor, type, exclude)
      if (!list.length && pool !== 'schatz') {
        src = 'schatz'
        list = candidates('schatz', floor, type, exclude)
      }
      if (!list.length) return type && type !== 'passive' ? null : FILLER_ITEM
      const total = list.reduce((s, [, w]) => s + w, 0)
      let r = rng() * total
      let pick = list[list.length - 1][0]
      for (const [id, w] of list) {
        r -= w
        if (r <= 0) {
          pick = id
          break
        }
      }
      this.seen(pick, src)
      return pick
    },
    seen(id, pool) {
      const map = weights[pool]
      if (!map?.has(id)) return
      if (SOFT_POOLS.has(pool)) map.set(id, map.get(id) * 0.5)
      else map.delete(id)
    },
    /** aufgenommen: aus allen Pools */
    take(id) {
      taken.add(id)
      for (const p of POOLS) weights[p].delete(id)
    },
    /** zurücklegen (z. B. Knochenwürfel würfelt ein Item weg, das man nie hatte): bleibt gesehen */
    has(pool, id) {
      return weights[pool]?.has(id) ?? false
    },
    size(pool) {
      return weights[pool]?.size ?? 0
    },
  }
}

// ---------- Raumtypen, Preise, Drops ----------
export const ROOMS = {
  treasureLockedFrom: 2, // ab dieser Ebene braucht die Schatzkammer einen Schlüssel
  treasureChoiceFrom: 8, // ab hier zwei Sockel, nur einer nehmbar
  shop: { from: 2, chance: 0.7 },
  secret: { from: 1, chance: 0.35 },
  curse: { from: 3, chance: 0.25, cost: 10 },
  pit: { from: 4, chance: 0.2, waves: 3 },
  chest: { chance: 0.3 },
  key: { from: 2, chance: 0.85 },
}

export const PRICES = { item: 15, talisman: 8, ampulle: 4, key: 5, health: 3 }

export const DROPS = {
  // weniger Gegner je Ebene (combat.js COMBAT.density) → höhere Chancen je Kill, damit die Wirtschaft gleich bleibt
  toothKill: 0.15,
  toothDecap: 0.5,
  toothCrush: [1, 2],
  keyKill: 0.055,
  ampulleKill: 0.028,
  luck: 0.02, // je Glückspunkt mehr auf alle Drop-Chancen
}

export const CHARGE = { kill: 1, decap: 1 }

// ---------- Blutaltar / Reliquienschrein ----------
export const PACT = { base: 0.25, noDamage: 0.3, firstBoss: 0.15, shrine: 0.4, skipBonus: 0.15, price: [10, 10, 15, 20, 35], priceLow: 15, minMaxHp: 10, lowMaxHp: 30 }

/**
 * Chance auf eine Pakt-Nische, wenn das Tor aufgeht (nur Ebenen mit Boss oder Elite).
 * @returns {{ chance, shrine }} chance = es erscheint etwas, shrine = Anteil Reliquienschrein
 */
export function pactChance({ bossFloor = false, eliteFloor = false, damaged = true, firstBoss = false, pactsTaken = 0, skipped = 0 } = {}) {
  if (!bossFloor && !eliteFloor) return { chance: 0, shrine: 0 }
  const chance = Math.min(1, PACT.base + (damaged ? 0 : PACT.noDamage) + (firstBoss ? PACT.firstBoss : 0))
  const shrine = pactsTaken > 0 ? 0 : Math.min(0.9, PACT.shrine + skipped * PACT.skipBonus)
  return { chance, shrine }
}

/** Preis eines Blutpakts: Max-HP, oder Zähne, wenn zu wenig Max-HP übrig sind */
export function pactPrice(item, maxHp) {
  const hp = PACT.price[item.quality] ?? PACT.price[3]
  if (maxHp <= PACT.lowMaxHp || maxHp - hp < PACT.minMaxHp) return { teeth: PACT.priceLow }
  return { hp }
}

// ---------- Ampullen ----------
export const AMPULLEN = {
  heilung: { name: 'Heilung', good: true, desc: 'Heilt 40 Leben.' },
  blutrausch: { name: 'Blutrausch', good: true, desc: '10 s lang +30 % Schaden.' },
  panzer: { name: 'Panzerhaut', good: true, desc: '+15 Panzer.' },
  hellsicht: { name: 'Hellsicht', good: true, desc: 'Brüchige Mauern dieser Ebene leuchten.' },
  glueck: { name: 'Glück', good: true, desc: '+1 Glück für den Rest des Runs.' },
  brechreiz: { name: 'Brechreiz', good: true, desc: 'Du spuckst dreimal Säure nach vorn (je 30 Schaden).' },
  schwindel: { name: 'Schwindel', good: false, desc: '5 s lang schwankt die Kamera.' },
  bleifuss: { name: 'Bleifuß', good: false, desc: '−10 % Lauftempo bis zur nächsten Ebene.' },
}
export const AMPULLE_COLORS = [
  { id: 'rot', color: '#e0202a' },
  { id: 'gruen', color: '#4ae03a' },
  { id: 'blau', color: '#3a7aff' },
  { id: 'gelb', color: '#ffd02a' },
  { id: 'violett', color: '#a04aff' },
  { id: 'weiss', color: '#f0f0f0' },
]
export const AMPULLE_SLOTS = 2

/** Farbe → Effekt, pro Run zufällig (6 der 8 Effekte, mindestens ein schlechter) */
export function assignAmpullen(rng = Math.random) {
  const keys = Object.keys(AMPULLEN)
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[keys[i], keys[j]] = [keys[j], keys[i]]
  }
  const chosen = keys.slice(0, AMPULLE_COLORS.length)
  if (!chosen.some((k) => !AMPULLEN[k].good)) chosen[chosen.length - 1] = 'schwindel'
  return Object.fromEntries(AMPULLE_COLORS.map((c, i) => [c.id, chosen[i]]))
}
