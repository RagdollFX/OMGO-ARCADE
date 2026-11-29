// Gegenstände von OMGO FARM. Jeder Gegenstand hat ein Voxel-Icon (icon = Modellschlüssel, assets/index.js).
//
//   cat    tool | seed | sapling | produce | animal | resource | forage | feed | decor | machine | artisan
//   price  Kaufpreis im Shop (fehlt = nicht kaufbar) · sell: Verkaufspreis (fehlt = nicht verkaufbar)
//   stack  maximale Stapelgröße (Werkzeuge 1)
import { CROPS } from './crops.js'
import { MACHINES, RECIPES } from './processing.js'
import { OBJECTS, TREE_DAYS } from './objects.js'
import { HELPERS as HELPER_INFO, helperValue } from './helperInfo.js'

const base = {
  hoe: {
    name: 'Hacke',
    cat: 'tool',
    tool: 'hoe',
    stack: 1,
    icon: 'tool:hoe',
    desc: 'Lockert Wiesenboden zu einem Beet auf. Entfernt auch Unkraut und Wildblumen.',
  },
  can: {
    name: 'Gießkanne',
    cat: 'tool',
    tool: 'can',
    stack: 1,
    icon: 'tool:can',
    desc: 'Bewässert Beete. Am Teich oder Brunnen wieder auffüllen.',
  },
  axe: {
    name: 'Axt',
    cat: 'tool',
    tool: 'axe',
    stack: 1,
    icon: 'tool:axe',
    desc: 'Fällt Bäume, Büsche und Baumstümpfe.',
  },
  pickaxe: {
    name: 'Spitzhacke',
    cat: 'tool',
    tool: 'pickaxe',
    stack: 1,
    icon: 'tool:pickaxe',
    desc: 'Baut Steine ab und ebnet leere Beete wieder ein.',
  },

  egg: {
    name: 'Ei',
    cat: 'animal',
    sell: 45,
    icon: 'item:egg',
    desc: 'Frisch gelegt von deinen Hühnern.',
  },
  milk: {
    name: 'Milch',
    cat: 'animal',
    sell: 95,
    icon: 'item:milk',
    desc: 'Cremige Milch von deinen Kühen.',
  },
  wool: {
    name: 'Wolle',
    cat: 'animal',
    sell: 150,
    icon: 'item:wool',
    desc: 'Weiche Wolle von deinen Schafen.',
  },

  wood: {
    name: 'Holz',
    cat: 'resource',
    sell: 3,
    icon: 'item:wood',
    desc: 'Baumaterial für Gebäude und Dekorationen.',
  },
  stone: {
    name: 'Stein',
    cat: 'resource',
    sell: 3,
    icon: 'item:stone',
    desc: 'Baumaterial für Gebäude und Werkzeug-Upgrades.',
  },
  fiber: {
    name: 'Fasern',
    cat: 'resource',
    sell: 1,
    icon: 'item:fiber',
    desc: 'Pflanzenfasern aus gejätetem Unkraut.',
  },
  apple: { name: 'Apfel', cat: 'forage', sell: 22, icon: 'item:apple', desc: 'Knackig und süß.' },
  mushroom: {
    name: 'Waldpilz',
    cat: 'forage',
    sell: 24,
    icon: 'item:mushroom',
    desc: 'Wächst im Schatten der Bäume.',
  },
  hay: {
    name: 'Heu',
    cat: 'feed',
    price: 8,
    sell: 2,
    icon: 'item:hay',
    desc: 'Futter für deine Tiere. Auch Weizen eignet sich als Futter.',
  },

  bench: {
    name: 'Holzbank',
    cat: 'decor',
    object: 'bench',
    price: 140,
    sell: 40,
    icon: 'decor:bench',
    desc: 'Ein gemütlicher Platz zum Ausruhen. [E] zum Hinsetzen.',
  },
  lantern: {
    name: 'Laterne',
    cat: 'decor',
    object: 'lantern',
    price: 180,
    sell: 50,
    icon: 'decor:lantern',
    desc: 'Leuchtet nachts warm und gemütlich.',
  },
  planter: {
    name: 'Blumenkübel',
    cat: 'decor',
    object: 'planter',
    price: 90,
    sell: 25,
    icon: 'decor:planter',
    desc: 'Bunte Blumen in einem Holzkübel.',
  },
  crate: {
    name: 'Holzkiste',
    cat: 'decor',
    object: 'crate',
    price: 40,
    sell: 10,
    icon: 'decor:crate',
    desc: 'Eine Kiste voller Äpfel.',
  },
  barrel: {
    name: 'Fass',
    cat: 'decor',
    object: 'barrel',
    price: 60,
    sell: 15,
    icon: 'decor:barrel',
    desc: 'Ein solides Holzfass.',
  },
  scarecrow: {
    name: 'Vogelscheuche',
    cat: 'decor',
    object: 'scarecrow',
    price: 120,
    sell: 30,
    icon: 'decor:scarecrow',
    desc: 'Wacht freundlich über deine Felder.',
  },
  fence: {
    name: 'Gartenzaun',
    cat: 'decor',
    object: 'fence',
    price: 6,
    sell: 1,
    icon: 'decor:fence',
    desc: 'Verbindet sich automatisch mit benachbarten Zäunen.',
  },
  path: {
    name: 'Pflasterweg',
    cat: 'decor',
    object: 'path',
    price: 4,
    sell: 1,
    icon: 'path:1',
    desc: 'Hübsche Pflastersteine für Wege.',
  },
}

// Hofprodukte (aus Geräten) – deutlich mehr wert als die Zutaten
const ARTISAN = {
  jam: { sell: 150, desc: 'Süße Marmelade aus frischen Erdbeeren.' },
  sauce: { sell: 190, desc: 'Herzhafte Soße aus sonnenreifen Tomaten.' },
  cheese: { sell: 230, desc: 'Würziger Käse aus deiner Käsepresse.' },
  flour: { sell: 95, desc: 'Fein gemahlen – Zutat für Brot und Kuchen.' },
  bread: { sell: 260, desc: 'Knuspriges Bauernbrot aus dem Steinofen.' },
  pie: { sell: 720, desc: 'Der berühmte Kürbiskuchen – ein Festessen.' },
  cloth: { sell: 560, desc: 'Weicher, bunter Wollstoff vom Webstuhl.' },
  oil: { sell: 360, desc: 'Goldenes Sonnenblumenöl, kalt gepresst.' },
}
const artisan = {}
for (const [id, a] of Object.entries(ARTISAN)) {
  const recipe = Object.values(RECIPES).find((r) => r.out === id)
  artisan[id] = {
    name: recipe.name,
    cat: 'artisan',
    sell: a.sell,
    icon: `item:${id}`,
    desc: a.desc,
  }
}
const machines = {}
for (const [type, mc] of Object.entries(MACHINES))
  machines[type] = {
    name: OBJECTS[type].name,
    cat: 'machine',
    object: type,
    stack: 9,
    sell: Math.floor(mc.cost.coins / 2),
    icon: `machine:${type}`,
    desc: `${mc.desc} Platzieren wie Deko, mit der Spitzhacke wieder aufheben.`,
  }

// Hofhelfer (Automatisierung) – Kosten/Wirkung in helpers.js, hier nur als Gegenstand
const helpers = {}
for (const [type, h] of Object.entries(HELPER_INFO))
  helpers[type] = {
    name: OBJECTS[type].name,
    cat: 'helper',
    object: type,
    stack: 9,
    sell: Math.floor(helperValue(type) / 2),
    icon: `helper:${type}`,
    desc: `${h.desc} Platzieren wie Deko, mit der Spitzhacke wieder aufheben.`,
  }

// Setzlinge: günstig, wachsen in TREE_DAYS Nächten (ohne Gießen) zum ausgewachsenen Baum
const SAPLINGS = {
  pine: { name: 'Tannen-Setzling', price: 12 },
  birch: { name: 'Birken-Setzling', price: 12 },
  oak: { name: 'Eichen-Setzling', price: 15 },
  cherry: { name: 'Kirschbaum-Setzling', price: 20 },
  apple: { name: 'Apfelbaum-Setzling', price: 30, extra: ' Ausgewachsen trägt er Äpfel.' },
}
const saplings = {}
for (const [kind, sp] of Object.entries(SAPLINGS))
  saplings[`sapling-${kind}`] = {
    name: sp.name,
    cat: 'sapling',
    tree: `tree-${kind}`,
    price: sp.price,
    sell: Math.floor(sp.price / 2),
    icon: `sapling:${kind}`,
    desc: `Auf ein freies Feld pflanzen – wächst jede Nacht eine Stufe und ist nach ${TREE_DAYS} Tagen ein ausgewachsener Baum. Früher fällen bringt weniger Holz.${sp.extra ?? ''}`,
  }

const SEED_NAMES = {
  carrot: 'Karottensamen',
  potato: 'Saatkartoffeln',
  wheat: 'Weizensaat',
  strawberry: 'Erdbeersamen',
  tomato: 'Tomatensamen',
  sunflower: 'Sonnenblumenkerne',
  pumpkin: 'Kürbissamen',
}
const seeds = {}
const produce = {}
for (const c of Object.values(CROPS)) {
  seeds[`seed-${c.id}`] = {
    name: SEED_NAMES[c.id] ?? `${c.name}-Samen`,
    cat: 'seed',
    crop: c.id,
    price: c.seed,
    sell: Math.max(1, Math.floor(c.seed / 2)),
    icon: `item:seed:${c.id}`,
    desc: `${c.note}. Reif nach ${c.days} bewässerten Tagen${c.regrow ? `, danach alle ${c.regrow} Tage erneut` : ''}.`,
  }
  produce[c.id] = {
    name: c.name,
    cat: 'produce',
    sell: c.sell,
    icon: `item:${c.id}`,
    desc: `Frisch geerntet. Verkaufswert ${c.sell} Taler.`,
  }
}

export const ITEMS = Object.fromEntries(
  Object.entries({
    ...base,
    ...seeds,
    ...saplings,
    ...produce,
    ...artisan,
    ...machines,
    ...helpers,
  }).map(([id, it]) => [id, { id, stack: 99, ...it }]),
)

export const CATEGORY_NAMES = {
  tool: 'Werkzeug',
  seed: 'Saatgut',
  sapling: 'Setzling',
  produce: 'Ernte',
  animal: 'Tierprodukt',
  resource: 'Material',
  forage: 'Fundstück',
  feed: 'Futter',
  decor: 'Dekoration',
  machine: 'Gerät',
  helper: 'Hofhelfer',
  artisan: 'Hofprodukt',
}

export const getItem = (id) => ITEMS[id] ?? null
export const isFeed = (id) => id === 'hay' || id === 'wheat'
