// Meilensteine und Tagesaufgaben – zusammen mit den Aufträgen (orders.js) die Quellen für globale Arcade-Credits.
//
// Schutz gegen Credit-Farming:
//   • Meilensteine gibt es genau einmal (zusätzlich im ArcadeStore vermerkt, überlebt einen Neustart der Farm).
//   • Tagesaufgaben und Aufträge verlangen echte Arbeit (ernten, gießen, liefern …) und geben Credits nur
//     bis zum gemeinsamen Tageslimit CREDITS.dailyCap pro Kalendertag – auch wenn man im Spiel viele Tage durchschläft.
//     Darüber hinaus belohnen sie mit Farm-Talern.
// Ausgezahlt wird im Store (meta/farmStore.js) über den vorhandenen ArcadeStore (earnCredits).
import { CREDITS } from './config.js'
import { CROP_LIST } from './crops.js'
import { levelOf } from './levels.js'

// Gerätetypen (hier ohne Import von processing.js, um Zyklen zu vermeiden)
const MACHINE_TYPES = { kettle: 1, mill: 1, cheesepress: 1, oilpress: 1, oven: 1, loom: 1 }

export const MILESTONES = [
  {
    id: 'first-harvest',
    title: 'Erste Ernte',
    desc: 'Ernte deine erste Pflanze.',
    stat: 'harvested',
    target: 1,
    credits: 10,
  },
  {
    id: 'harvest-50',
    title: 'Fleißige Hände',
    desc: 'Ernte 50 Pflanzen.',
    stat: 'harvested',
    target: 50,
    credits: 20,
  },
  {
    id: 'harvest-300',
    title: 'Erntekönig',
    desc: 'Ernte 300 Pflanzen.',
    stat: 'harvested',
    target: 300,
    credits: 40,
  },
  {
    id: 'all-crops',
    title: 'Bunter Garten',
    desc: 'Ernte jede Pflanzenart mindestens einmal.',
    stat: 'cropKinds',
    target: CROP_LIST.length,
    credits: 40,
  },
  {
    id: 'coins-1000',
    title: 'Erste Tausend',
    desc: 'Verdiene insgesamt 1.000 Taler.',
    stat: 'coinsEarned',
    target: 1000,
    credits: 15,
  },
  {
    id: 'coins-10000',
    title: 'Gut im Geschäft',
    desc: 'Verdiene insgesamt 10.000 Taler.',
    stat: 'coinsEarned',
    target: 10000,
    credits: 40,
  },
  {
    id: 'coins-50000',
    title: 'Farm-Magnat',
    desc: 'Verdiene insgesamt 50.000 Taler.',
    stat: 'coinsEarned',
    target: 50000,
    credits: 80,
  },
  {
    id: 'lumberjack',
    title: 'Holzfäller',
    desc: 'Fälle 15 Bäume.',
    stat: 'felled',
    target: 15,
    credits: 15,
  },
  {
    id: 'first-building',
    title: 'Baumeister',
    desc: 'Errichte dein erstes Gebäude.',
    stat: 'built',
    target: 1,
    credits: 20,
  },
  {
    id: 'first-animal',
    title: 'Neue Freunde',
    desc: 'Kaufe dein erstes Tier.',
    stat: 'animalsBought',
    target: 1,
    credits: 20,
  },
  {
    id: 'animal-products',
    title: 'Tierisch gut',
    desc: 'Sammle 30 Tierprodukte.',
    stat: 'products',
    target: 30,
    credits: 25,
  },
  {
    id: 'decorator',
    title: 'Gemütlich eingerichtet',
    desc: 'Platziere 10 Dekorationen.',
    stat: 'decor',
    target: 10,
    credits: 15,
  },
  {
    id: 'first-craft',
    title: 'Hofmanufaktur',
    desc: 'Stelle dein erstes Hofprodukt her (Gerät aus der Werkstatt).',
    stat: 'crafted',
    target: 1,
    credits: 20,
  },
  {
    id: 'craft-40',
    title: 'Feinkostladen',
    desc: 'Stelle 40 Hofprodukte her.',
    stat: 'crafted',
    target: 40,
    credits: 40,
  },
  {
    id: 'expand-1',
    title: 'Neues Land',
    desc: 'Kaufe ein neues Grundstück.',
    stat: 'expansions',
    target: 1,
    credits: 30,
  },
  {
    id: 'expand-all',
    title: 'Großgrundbesitz',
    desc: 'Kaufe alle Grundstücke.',
    stat: 'expansions',
    target: 2,
    credits: 50,
  },
  {
    id: 'first-order',
    title: 'Erster Kunde',
    desc: 'Erfülle deinen ersten Auftrag am Marktstand.',
    stat: 'orders',
    target: 1,
    credits: 15,
  },
  {
    id: 'orders-30',
    title: 'Beliebter Hof',
    desc: 'Erfülle 30 Aufträge.',
    stat: 'orders',
    target: 30,
    credits: 40,
  },
  {
    id: 'level-5',
    title: 'Aufsteiger',
    desc: 'Erreiche Farm-Level 5.',
    stat: 'level',
    target: 5,
    credits: 20,
  },
  {
    id: 'level-10',
    title: 'Meisterbauer',
    desc: 'Erreiche Farm-Level 10.',
    stat: 'level',
    target: 10,
    credits: 50,
  },
  {
    id: 'week',
    title: 'Eine Woche Farmleben',
    desc: 'Erreiche Tag 7.',
    stat: 'days',
    target: 7,
    credits: 10,
  },
  {
    id: 'month',
    title: 'Alte Farmhand',
    desc: 'Erreiche Tag 28.',
    stat: 'days',
    target: 28,
    credits: 30,
  },
]

const TASKS = [
  { type: 'harvest', title: (n) => `Ernte ${n} Pflanzen`, range: [4, 12], coins: 60 },
  { type: 'water', title: (n) => `Gieße ${n} Beete`, range: [6, 18], coins: 40 },
  { type: 'plant', title: (n) => `Pflanze ${n} Samen`, range: [4, 12], coins: 40 },
  {
    type: 'sell',
    title: (n) => `Verkaufe Waren für ${n} Taler`,
    range: [120, 600],
    step: 20,
    coins: 80,
  },
  {
    type: 'chop',
    title: (n) => `Fälle ${n}× Holz (Bäume, Büsche, Stümpfe)`,
    range: [2, 5],
    coins: 50,
  },
  { type: 'mine', title: (n) => `Baue ${n} Steine ab`, range: [2, 4], coins: 50 },
  {
    type: 'collect',
    title: (n) => `Sammle ${n} Tierprodukte`,
    range: [2, 6],
    coins: 70,
    needs: 'animals',
  },
  {
    type: 'order',
    title: (n) => `Erfülle ${n} ${n === 1 ? 'Auftrag' : 'Aufträge'} am Marktstand`,
    range: [1, 3],
    coins: 60,
  },
  { type: 'pet', title: (n) => `Streichle ${n} Tiere`, range: [1, 4], coins: 40, needs: 'animals' },
  {
    type: 'craft',
    title: (n) => `Stelle ${n} Hofprodukte her`,
    range: [1, 4],
    coins: 90,
    needs: 'machines',
  },
]
export const TASK_BY_TYPE = Object.fromEntries(TASKS.map((t) => [t.type, t]))

export function newDailyTasks(state, rng) {
  const hasAnimals = state.animals?.length > 0
  const hasMachines = state.objects?.some((o) => o.type in MACHINE_TYPES)
  const pool = TASKS.filter(
    (t) =>
      !t.needs || (t.needs === 'animals' && hasAnimals) || (t.needs === 'machines' && hasMachines),
  )
  const tasks = []
  while (tasks.length < CREDITS.tasksPerDay && pool.length) {
    const t = pool.splice(Math.floor(rng() * pool.length), 1)[0]
    const step = t.step ?? 1
    let n = t.range[0] + Math.floor(rng() * ((t.range[1] - t.range[0]) / step + 1)) * step
    if (t.type === 'pet') n = Math.min(n, state.animals.length)
    tasks.push({ type: t.type, n, p: 0, done: false })
  }
  return { day: state.day, tasks }
}

/** Fortschritt einer Tagesaufgabe zählen; erledigte Aufgaben werden als Event gemeldet. */
export function trackProgress(state, type, amount, events = []) {
  const daily = state.goals?.daily
  if (!daily || amount <= 0) return events
  for (const t of daily.tasks) {
    if (t.type !== type || t.done) continue
    t.p = Math.min(t.n, t.p + amount)
    if (t.p >= t.n) {
      t.done = true
      events.push({ type: 'task', task: t })
    }
  }
  return events
}

/** Statistikwert für Meilensteine */
export function statValue(state, stat) {
  if (stat === 'level') return levelOf(state.xp ?? 0)
  if (stat === 'cropKinds')
    return Object.keys(state.stats.crops ?? {}).filter((k) => state.stats.crops[k] > 0).length
  return state.stats[stat] ?? 0
}

/** Neu erreichte Meilensteine (noch nicht in state.goals.done). claimed: zusätzlich bereits global ausgezahlte IDs. */
export function newMilestones(state, claimed = () => false) {
  return MILESTONES.filter(
    (m) =>
      !state.goals.done.includes(m.id) && statValue(state, m.stat) >= m.target && !claimed(m.id),
  )
}

export const dateKey = (now = Date.now()) => {
  const d = new Date(now)
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
}

/**
 * Wie viele Credits dürfen heute (Kalendertag) noch über Tagesaufgaben vergeben werden?
 * ledger = { day: YYYYMMDD, amount } – wird vom Store im ArcadeStore geführt.
 */
export function creditsAllowed(ledger, want, now = Date.now()) {
  const today = dateKey(now)
  const used = ledger?.day === today ? ledger.amount : 0
  return Math.max(0, Math.min(want, CREDITS.dailyCap - used))
}
