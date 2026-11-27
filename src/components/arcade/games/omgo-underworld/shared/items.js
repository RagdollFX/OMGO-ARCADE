// Gegenstände von OMGO UNDERWORLD (reine Daten). Alle Substanzen sind erfunden; die Herstellung ist abstrakt.
//
//   ingredient  Grundstoffe vom Großhändler (Pier 8)
//   bulk        Rohware aus der Mischstation (muss verpackt werden)
//   product     verpackte Ware, verkaufbar an Passanten (Qualität 0 … 1 bestimmt den Preis)
//   weapon      Waffen (shared/weapons.js); ammo = Munition je Kaliber
//   gear        Ausrüstung (Schutzweste wird beim Kauf angelegt)
//   equipment   Produktionsgeräte für das Apartment (werden aufgestellt, nicht getragen)
//   mission     Auftragsware (Paket einer Kurierfahrt)
// weight in kg: begrenzt, was der Spieler tragen kann.
export const ITEMS = {
  // Grundstoffe
  powder: {
    name: 'Basispulver',
    cat: 'ingredient',
    price: 18,
    weight: 0.5,
    icon: 'mdi-flask-outline',
  },
  aroma: {
    name: 'Aroma-Extrakt',
    cat: 'ingredient',
    price: 24,
    weight: 0.3,
    icon: 'mdi-water-outline',
  },
  binder: {
    name: 'Bindemittel',
    cat: 'ingredient',
    price: 30,
    weight: 0.4,
    icon: 'mdi-cube-outline',
  },
  crystal: {
    name: 'Kristallsalz',
    cat: 'ingredient',
    price: 55,
    weight: 0.3,
    icon: 'mdi-diamond-outline',
  },
  bags: {
    name: 'Tütchen (20 Stk.)',
    cat: 'ingredient',
    price: 10,
    weight: 0.1,
    icon: 'mdi-package-variant',
  },
  // Rohware und Ware (fiktiv)
  'bulk-neon': {
    name: 'Neon Dust (Rohware)',
    cat: 'bulk',
    weight: 1,
    product: 'neon',
    icon: 'mdi-shaker-outline',
  },
  'bulk-velvet': {
    name: 'Velvet Haze (Rohware)',
    cat: 'bulk',
    weight: 1,
    product: 'velvet',
    icon: 'mdi-shaker-outline',
  },
  'bulk-static': {
    name: 'Blue Static (Rohware)',
    cat: 'bulk',
    weight: 1,
    product: 'static',
    icon: 'mdi-shaker-outline',
  },
  neon: {
    name: 'Neon Dust',
    cat: 'product',
    base: 32,
    weight: 0.05,
    risk: 1,
    color: '#ff3fa4',
    icon: 'mdi-star-four-points',
  },
  velvet: {
    name: 'Velvet Haze',
    cat: 'product',
    base: 52,
    weight: 0.05,
    risk: 1.4,
    color: '#b36bff',
    icon: 'mdi-star-four-points',
  },
  static: {
    name: 'Blue Static',
    cat: 'product',
    base: 85,
    weight: 0.05,
    risk: 2,
    color: '#38e1ff',
    icon: 'mdi-star-four-points',
  },
  // Waffen und Munition
  bat: { name: 'Baseballschläger', cat: 'weapon', price: 120, weight: 1, icon: 'mdi-baseball-bat' },
  pistol: { name: 'Pistole', cat: 'weapon', price: 650, weight: 1, icon: 'mdi-pistol' },
  smg: { name: 'Maschinenpistole', cat: 'weapon', price: 2400, weight: 2.5, icon: 'mdi-pistol' },
  shotgun: { name: 'Schrotflinte', cat: 'weapon', price: 1800, weight: 3.5, icon: 'mdi-pistol' },
  'ammo-9mm': {
    name: '9-mm-Munition (30)',
    cat: 'ammo',
    price: 45,
    weight: 0.3,
    rounds: 30,
    icon: 'mdi-ammunition',
  },
  'ammo-shell': {
    name: 'Schrot (12)',
    cat: 'ammo',
    price: 60,
    weight: 0.4,
    rounds: 12,
    icon: 'mdi-ammunition',
  },
  vest: { name: 'Schutzweste', cat: 'gear', price: 350, weight: 0, icon: 'mdi-shield' },
  // Auftragsware (Kurierfahrten) – illegal, geht bei Festnahme verloren
  package: { name: 'Paket (heiß)', cat: 'mission', weight: 2, icon: 'mdi-package-variant-closed' },
  // Banküberfall: Ausrüstung (Spielressource) und Beutesäcke (heiß, gehen bei Festnahme verloren)
  heistkit: {
    name: 'Einbruchsausrüstung',
    cat: 'tool',
    price: 4500,
    weight: 6,
    icon: 'mdi-toolbox',
  },
  loot: { name: 'Beutesack (.000)', cat: 'mission', weight: 3, value: 5000, icon: 'mdi-sack' },
  // Geräte (Apartment)
  mixer: {
    name: 'Mischstation',
    cat: 'equipment',
    price: 450,
    weight: 0,
    icon: 'mdi-blender-outline',
  },
  packer: {
    name: 'Verpackungstisch',
    cat: 'equipment',
    price: 180,
    weight: 0,
    icon: 'mdi-table-furniture',
  },
}

export const CARRY = 25 // kg

/** Ist ein Gegenstand illegal (geht bei Festnahme verloren)? */
export const isIllegal = (id) =>
  ['bulk', 'product', 'mission'].includes(ITEMS[id]?.cat) || ['smg', 'shotgun'].includes(id)
