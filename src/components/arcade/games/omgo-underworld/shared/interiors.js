// Begehbare Gebäude (reine Daten und Spiellogik).
//
// Innenräume sind eigene, kleine Räume abseits der Stadt (wie eine Bühne), betreten über die Tür eines Gebäudes:
//   home  eigenes Apartment: schlafen bis zum Morgen (Gesundheit/Ausdauer voll, Spielstand wird gesichert)
//   food  Imbiss/Laden (alle Läden mit Essens-Schild): Verkäufer, Essen kaufen heilt bzw. gibt Ausdauer;
//         mit gezogener Waffe lässt sich die Kasse ausrauben
//   pawn  Pfandhaus: Waffen, Munition, Schutzweste
//   bank  Schalterhalle der First Liberty Bank mit Tresor – nur während eines Überfalls (shared/heists.js)
// Aktionspunkte mit requires erscheinen erst, wenn das Gerät gekauft ist (Mischstation, Verpackungstisch).
// Lokale Koordinaten: x = 0 … w, z = 0 … d (Meter), die Tür liegt in der Wand bei z = d.
import { PLAYER } from './config.js'

export const INTERIORS = {
  home: {
    name: 'Dein Apartment',
    w: 9,
    d: 7,
    spawn: { x: 4.5, z: 5.9, yaw: Math.PI },
    spots: [
      { id: 'door', x: 4.5, z: 6.6, r: 1.2, action: 'exit', label: 'Verlassen' },
      { id: 'bed', x: 1.7, z: 1.9, r: 1.5, action: 'sleep', label: 'Schlafen' },
      {
        id: 'mixer',
        x: 1.3,
        z: 4.0,
        r: 1.1,
        action: 'mixer',
        label: 'Mischstation',
        requires: 'mixer',
      },
      {
        id: 'packer',
        x: 1.3,
        z: 5.7,
        r: 1.0,
        action: 'packer',
        label: 'Verpackungstisch',
        requires: 'packer',
      },
    ],
  },
  food: {
    name: 'Laden',
    w: 11,
    d: 8,
    spawn: { x: 5.5, z: 6.9, yaw: Math.PI },
    clerk: { x: 5.5, z: 1.4, yaw: 0 },
    spots: [
      { id: 'door', x: 5.5, z: 7.6, r: 1.2, action: 'exit', label: 'Verlassen' },
      { id: 'counter', x: 5.5, z: 3.4, r: 1.6, action: 'shop', label: 'Einkaufen' },
    ],
  },
  bank: {
    name: 'First Liberty Bank',
    w: 16,
    d: 12,
    spawn: { x: 8, z: 10.8, yaw: Math.PI },
    clerks: [
      { x: 4.5, z: 2.6, yaw: 0 },
      { x: 8, z: 2.6, yaw: 0 },
      { x: 11.5, z: 2.6, yaw: 0 },
      { x: 3, z: 7.5, yaw: 1.2 },
      { x: 13, z: 8, yaw: -1.4 },
    ],
    spots: [
      { id: 'door', x: 8, z: 11.6, r: 1.3, action: 'exit', label: 'Verlassen' },
      { id: 'vault', x: 8, z: 1.2, r: 1.7, action: 'vault', label: 'Tresor knacken' },
    ],
  },
  pawn: {
    name: 'Pfandhaus',
    w: 11,
    d: 8,
    spawn: { x: 5.5, z: 6.9, yaw: Math.PI },
    clerk: { x: 5.5, z: 1.4, yaw: 0 },
    spots: [
      { id: 'door', x: 5.5, z: 7.6, r: 1.2, action: 'exit', label: 'Verlassen' },
      { id: 'counter', x: 5.5, z: 3.4, r: 1.6, action: 'pawn', label: 'Waffen & Ausrüstung' },
    ],
  },
}

/** Schilder, hinter denen ein begehbarer Laden liegt */
export const FOOD_SIGNS = new Set([
  'PIZZA',
  'DINER',
  'DELI',
  'NOODLE',
  'KEBAB',
  'SUSHI',
  'BURGER',
  'DONUTS',
  'MARKET',
  '24H',
  'TACOS',
  'LIQUOR',
])

export const SHOP_ITEMS = [
  { id: 'sandwich', name: 'Sandwich', desc: '+20 Gesundheit', price: 12, heal: 20 },
  { id: 'meal', name: 'Warme Mahlzeit', desc: '+55 Gesundheit', price: 30, heal: 55 },
  {
    id: 'energy',
    name: 'Energydrink',
    desc: 'Ausdauer voll, 90 s doppelte Erholung',
    price: 6,
    stamina: true,
    boost: 90,
  },
]

/** Kaufen: Geld abziehen, Wirkung anwenden. Rückgabe { ok, error? } */
export function buyItem(state, id) {
  const item = SHOP_ITEMS.find((i) => i.id === id)
  if (!item) return { ok: false, error: 'Unbekannter Artikel' }
  const p = state.player
  if (p.cash < item.price) return { ok: false, error: 'Nicht genug Bargeld' }
  if (item.heal && p.health >= 100) return { ok: false, error: 'Du bist satt und gesund.' }
  p.cash -= item.price
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + item.price
  if (item.heal) p.health = Math.min(100, p.health + item.heal)
  if (item.stamina) p.stamina = PLAYER.staminaMax
  if (item.boost) p.boost = Math.max(p.boost ?? 0, item.boost)
  return { ok: true, item }
}

/** Schlafen bis 8:00 (heute, falls noch vor 8 Uhr, sonst morgen). Rückgabe: geschlafene Minuten */
export function sleepMinutes(minute) {
  const wake = 8 * 60
  return minute < wake - 30 ? wake - minute : 1440 - minute + wake
}

/** Krankenhausrechnung nach K.O.: Grundgebühr + 5 % des Bargelds, nie mehr als vorhanden */
export function hospitalBill(cash) {
  return Math.min(cash, 150 + Math.floor(cash * 0.05))
}

/** Schaden bei einem Zusammenstoß mit einem Auto (Tempo in m/s) */
export const carHitDamage = (speed) => Math.round(Math.min(65, Math.max(6, (speed - 2.5) * 4.6)))
