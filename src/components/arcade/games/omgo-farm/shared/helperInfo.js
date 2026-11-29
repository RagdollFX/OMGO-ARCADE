// Daten der Hofhelfer (ohne Abhängigkeiten, damit items.js sie ohne Import-Zyklus lesen kann).
// Logik und Beschreibung des Ablaufs: helpers.js.
//
//   minLevel  ab diesem Farm-Level in der Werkstatt · cost: { coins, wood, stone }
//   area      Sprinkler: 'plus' (4 Nachbarn) | 'square' (mit radius) · capacity: Füllmenge
export const HELPER_INFO = {
  sprinkler: {
    minLevel: 3,
    cost: { coins: 120, wood: 5, stone: 10 },
    area: 'plus',
    desc: 'Gießt jeden Morgen die 4 Beete direkt neben sich (oben, unten, links, rechts).',
  },
  trough: {
    minLevel: 4,
    cost: { coins: 400, wood: 30, stone: 0 },
    capacity: 60,
    desc: 'Mit [E] Heu oder Weizen einfüllen – füttert über Nacht alle Tiere, die du nicht gefüttert hast.',
  },
  'sprinkler-2': {
    minLevel: 6,
    cost: { coins: 450, wood: 5, stone: 25 },
    area: 'square',
    radius: 1,
    desc: 'Gießt jeden Morgen alle 8 Beete im 3×3-Feld um sich herum.',
  },
  collector: {
    minLevel: 7,
    cost: { coins: 1500, wood: 40, stone: 20 },
    capacity: 200,
    desc: 'Sammelt jeden Morgen die Eier, Milch und Wolle aller Tiere ein. Mit [E] leeren.',
  },
  'sprinkler-3': {
    minLevel: 9,
    cost: { coins: 1400, wood: 0, stone: 50 },
    area: 'square',
    radius: 2,
    desc: 'Gießt jeden Morgen alle 24 Beete im 5×5-Feld um sich herum.',
  },
  harvester: {
    minLevel: 10,
    cost: { coins: 3000, wood: 50, stone: 40 },
    capacity: 200,
    radius: 2,
    desc: 'Erntet jeden Morgen alle reifen Pflanzen im 5×5-Feld um sich herum in seinen Korb. Mit [E] leeren.',
  },
}
export const HELPERS = HELPER_INFO
