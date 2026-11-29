// OMGO ARCADE – Admin-Cheats.
//
// Admins (users.is_admin in der Datenbank, vergeben mit `npm run arcade:admin -- <Name>`) bekommen vom Server
// user.admin = true. Nur dann zeigt der Automat das Admin-Panel (AdminPanel.vue, Taste F9).
//
// Die Cheats schreiben über dieselben Stores bzw. progressStorage-Schlüssel wie die Spiele selbst – der Stand wird
// also ganz normal mit dem Account gespeichert. Läuft das Spiel gerade, wirken Credits, Inventar und Farm sofort;
// Rekorde, Zombie-Skins und die Crawler-Sammlung liest das Spiel beim nächsten Start.
//
// ⚠ Das Admin-Recht steuert nur, wer das Panel sieht. Spielstände prüft der Server nicht (core/persistence.js).
//
// Jede Aktion: { id, label, hint?, input?: { value, min? }, run(arg) → Meldung (String) }. Die Spielmodule werden
// erst beim Ausführen geladen, damit das Panel das Haupt-Bundle nicht aufbläht.
import { account, progressStorage } from './account.js'
import { useArcadeStore } from '../../../stores/arcade.js'

export const isAdmin = () => !!account.user?.admin && !account.user.guest

const fmt = (n) => Math.round(n).toLocaleString('de-DE')
const toInt = (v) => Math.max(0, Math.floor(Number(String(v).replace(/[^\d]/g, '')) || 0))

function readJson(key, fallback) {
  try {
    const raw = progressStorage.getItem(key)
    return raw == null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

/** Rekord setzen (nur erhöhen, ein Cheat soll keinen echten Bestwert löschen). */
function raiseRecord(key, value) {
  const now = Number(readJson(key, 0)) || 0
  if (value <= now) return `Rekord bleibt bei ${fmt(now)}`
  progressStorage.setItem(key, String(value))
  return `Rekord auf ${fmt(value)} gesetzt (gilt beim nächsten Start)`
}

// ---------- Credits ----------
const MAX_CREDITS = 1_000_000_000

function addCredits(amount) {
  const arcade = useArcadeStore()
  amount = Math.min(amount, MAX_CREDITS - arcade.credits)
  if (amount <= 0) return `Kontostand: ${fmt(arcade.credits)} Credits`
  arcade.earnCredits(amount, { reason: 'admin' })
  return `+${fmt(amount)} Credits · Kontostand ${fmt(arcade.credits)}`
}

function setCredits(target) {
  const arcade = useArcadeStore()
  target = Math.min(toInt(target), MAX_CREDITS)
  const diff = target - arcade.credits
  if (diff > 0) arcade.earnCredits(diff, { reason: 'admin' })
  else if (diff < 0) arcade.spendCredits(-diff, { reason: 'admin' })
  return `Kontostand: ${fmt(arcade.credits)} Credits`
}

// ---------- Inventar (ArcadeStore) ----------
/**
 * Alle Gegenstände eines Spiels ins Inventar legen. Verbrauchsgüter (consumable(item) = Stückzahl) werden
 * aufgestockt, alles andere nur einmal vergeben. skip(item) = gar nicht vergeben.
 */
function grantAll(def, { consumable = () => 0, skip = () => false } = {}) {
  const arcade = useArcadeStore()
  arcade.registerGame(def) // idempotent
  let added = 0
  for (const item of def.items) {
    if (skip(item)) continue
    const stack = consumable(item)
    if (stack > 0) {
      if (arcade.grantItem(def.id, item.id, stack).ok) added++
    } else if (!arcade.owns(def.id, item.id) && arcade.grantItem(def.id, item.id).ok) added++
  }
  return added
}

const itemsMsg = (n) => (n ? `${n} Gegenstände freigeschaltet` : 'Schon alles im Inventar')

const warfareDef = async () => (await import('../games/omgo-warfare/meta/profile.js')).WARFARE_GAME
const racingDef = async () => (await import('../games/omgo-racing/meta/game.js')).RACING_GAME
const crawlerDef = async () => (await import('../games/omgo-crawler/meta.js')).CRAWLER_GAME
const petsDef = async () => (await import('../games/omgo-pets/shared/game.js')).PETS_GAME

const PET_FOOD_STACK = 50
const petGrantOptions = {
  consumable: (item) => (item.category === 'food' ? PET_FOOD_STACK : 0),
  skip: (item) => item.category === 'pack', // Pakete packt der Pet-Store sofort zu Futter aus
}

async function petsStore() {
  const { usePetsStore } = await import('../games/omgo-pets/meta/petStore.js')
  return usePetsStore()
}

// ---------- Farm ----------
async function withFarm(fn) {
  const { useFarmStore } = await import('../games/omgo-farm/meta/farmStore.js')
  const farm = useFarmStore()
  if (!farm.state) farm.load()
  const msg = await fn(farm.state, farm)
  farm.touch()
  farm.save()
  return msg
}

// ---------- Aktionen ----------
export const GLOBAL_ACTIONS = [
  { id: 'credits-1k', label: '+1.000 Credits', run: () => addCredits(1_000) },
  { id: 'credits-100k', label: '+100.000 Credits', run: () => addCredits(100_000) },
  { id: 'credits-1m', label: '+1.000.000 Credits', run: () => addCredits(1_000_000) },
  { id: 'credits-set', label: 'Credits setzen', input: { value: 1_000_000 }, run: setCredits },
  {
    id: 'all-items',
    label: 'Alle Items in allen Spielen',
    hint: 'Skins, Waffen, Cosmetics, Tiere',
    async run() {
      let n = 0
      n += grantAll(await warfareDef())
      n += grantAll(await racingDef())
      n += grantAll(await crawlerDef())
      n += grantAll(await petsDef(), petGrantOptions)
      ;(await petsStore()).reconcile()
      return itemsMsg(n)
    },
  },
]

export const GAME_ACTIONS = {
  'omgo-warfare': [{ id: 'skins', label: 'Alle Waffen-Skins', run: async () => itemsMsg(grantAll(await warfareDef())) }],

  'omgo-racing': [{ id: 'cosmetics', label: 'Alle Kart-Cosmetics', run: async () => itemsMsg(grantAll(await racingDef())) }],

  'omgo-pets': [
    {
      id: 'all',
      label: 'Alle Tiere, Looks & Effekte',
      async run() {
        const n = grantAll(await petsDef(), { ...petGrantOptions, consumable: () => 0, skip: (i) => i.category === 'pack' || i.category === 'food' })
        ;(await petsStore()).reconcile()
        return itemsMsg(n)
      },
    },
    {
      id: 'food',
      label: `Futter +${PET_FOOD_STACK} (alle Sorten)`,
      async run() {
        const def = await petsDef()
        grantAll(def, { consumable: () => PET_FOOD_STACK, skip: (i) => i.category !== 'food' })
        return `Je Sorte +${PET_FOOD_STACK} Futter`
      },
    },
    {
      id: 'needs',
      label: 'Alle Bedürfnisse & Bindung auf 100',
      async run() {
        const store = await petsStore()
        store.reconcile()
        const pets = Object.values(store.pets)
        for (const pet of pets) {
          Object.assign(pet, { hunger: 100, happiness: 100, energy: 100, bond: 100, sleeping: false, lastUpdate: Date.now() })
        }
        return pets.length ? `${pets.length} Tier(e) rundum glücklich` : 'Noch kein Tier adoptiert'
      },
    },
  ],

  'omgo-farm': [
    {
      id: 'coins',
      label: 'Taler hinzufügen',
      input: { value: 100_000 },
      run: (v) =>
        withFarm((st) => {
          st.coins = Math.min(1e9, (st.coins ?? 0) + toInt(v))
          return `Farm-Taler: ${fmt(st.coins)}`
        }),
    },
    {
      id: 'level',
      label: 'Max. Level (alles freischalten)',
      run: () =>
        withFarm(async (st, farm) => {
          const { LEVEL_MAX, xpForLevel, gainXp, levelOf } = await import('../games/omgo-farm/shared/levels.js')
          const need = xpForLevel(LEVEL_MAX) - (st.xp ?? 0)
          if (need <= 0) return `Schon Level ${levelOf(st.xp)}`
          const events = gainXp(st, need)
          const last = events.at(-1)
          if (last) farm.handleEvents([last]) // nur ein Level-Up-Banner statt 29
          return `Level ${LEVEL_MAX} · Level-Boni ausgezahlt`
        }),
    },
    {
      id: 'tools',
      label: 'Werkzeuge max. & Kanne voll',
      run: () =>
        withFarm(async (st) => {
          const { TOOL_LEVELS } = await import('../games/omgo-farm/shared/config.js')
          for (const [tool, levels] of Object.entries(TOOL_LEVELS)) st.tools[tool] = levels.length
          st.tools.water = TOOL_LEVELS.can.at(-1).capacity
          return 'Alle Werkzeuge auf der höchsten Stufe'
        }),
    },
    {
      id: 'items',
      label: 'Saatgut & Material auffüllen',
      hint: 'soweit Platz im Inventar ist',
      run: () =>
        withFarm(async (st) => {
          const [{ ITEMS }, { addItem, countItem }] = await Promise.all([import('../games/omgo-farm/shared/items.js'), import('../games/omgo-farm/shared/inventory.js')])
          let n = 0
          let full = false
          // je Sorte auf einen vollen Stapel auffüllen (nicht bei jedem Klick einen weiteren dazu)
          for (const it of Object.values(ITEMS)) {
            if (it.cat !== 'seed' && it.cat !== 'resource') continue
            const want = (it.stack ?? 99) - countItem(st.inventory, it.id)
            if (want <= 0) continue
            const left = addItem(st.inventory, it.id, want)
            if (left < want) n++
            if (left > 0) full = true
          }
          return `${n ? `${n} Sorten aufgefüllt` : 'Schon alles aufgefüllt'}${full ? ' · Inventar voll' : ''}`
        }),
    },
  ],

  'omgo-crawler': [
    { id: 'weapons', label: 'Alle Nahkampfwaffen', run: async () => itemsMsg(grantAll(await crawlerDef())) },
    {
      id: 'unlocks',
      label: 'Alle Item-Freischaltungen',
      hint: 'hebt die Zähler auf die nötigen Werte',
      async run() {
        const [{ ITEMS }, { GAME_ID }] = await Promise.all([import('../games/omgo-crawler/items.js'), import('../games/omgo-crawler/config.js')])
        const arcade = useArcadeStore()
        arcade.registerGame(await crawlerDef())
        const stats = (arcade.games[GAME_ID] ??= { stats: {}, history: [] }).stats
        let n = 0
        for (const item of Object.values(ITEMS)) {
          const u = item.unlock
          if (!u || (stats[u.stat] ?? 0) >= u.min) continue
          stats[u.stat] = u.min
          n++
        }
        return n ? `${n} Items freigeschaltet` : 'Schon alles freigeschaltet'
      },
    },
    {
      id: 'collection',
      label: 'Sammlung komplett',
      async run() {
        const [{ ITEM_IDS }, { DISCOVERED_KEY }] = await Promise.all([import('../games/omgo-crawler/items.js'), import('../games/omgo-crawler/config.js')])
        progressStorage.setItem(DISCOVERED_KEY, JSON.stringify(ITEM_IDS))
        return `${ITEM_IDS.length} Items entdeckt (gilt beim nächsten Start)`
      },
    },
    {
      id: 'record',
      label: 'Rekord setzen',
      input: { value: 999_999 },
      run: async (v) => raiseRecord((await import('../games/omgo-crawler/config.js')).BEST_KEY, toInt(v)),
    },
  ],

  'omgo-zombies': [
    {
      id: 'skins',
      label: 'Alle Skins',
      async run() {
        const { SKINS, SKINS_KEY } = await import('../games/omgo-zombies/config.js')
        progressStorage.setItem(SKINS_KEY, JSON.stringify(SKINS.filter((s) => s.id !== 'default').map((s) => s.id)))
        return `${SKINS.length - 1} Skins freigeschaltet (gilt beim nächsten Start)`
      },
    },
    {
      id: 'record',
      label: 'Rekord setzen',
      input: { value: 999_999 },
      run: async (v) => raiseRecord((await import('../games/omgo-zombies/config.js')).BEST_KEY, toInt(v)),
    },
  ],

  'omgo-dash': [
    { id: 'record', label: 'Endlos-Rekord setzen (m)', input: { value: 99_999 }, run: (v) => raiseRecord('omg-run-best-endless', toInt(v)) },
  ],

  'omgo-memory': [
    {
      id: 'record',
      label: 'Rekord setzen',
      input: { value: 999_999 },
      run: async (v) => raiseRecord((await import('../games/omgo-memory/rules.js')).BEST_KEY, toInt(v)),
    },
  ],

  'omgo-slice': [
    {
      id: 'record',
      label: 'Rekord setzen',
      input: { value: 999_999 },
      run: async (v) => raiseRecord((await import('../games/omgo-slice/rules.js')).BEST_KEY, toInt(v)),
    },
  ],
}

// ---------- Fortschritt eines Spiels zurücksetzen ----------
// Löscht Inventar, Ausrüstung, Statistiken/Verlauf des Spiels im ArcadeStore und die eigenen Spielstände
// (progressStorage-Schlüssel, Farm-/Pet-Store). Credits bleiben: sie gehören allen Spielen gemeinsam.
// Einstellungen (Grafik, Tasten …) liegen im localStorage des Browsers und bleiben ebenfalls.
// Nur bei beendetem Spiel (notWhileRunning), sonst speichert das laufende Spiel seinen alten Stand gleich wieder.

function resetArcadeGame(def) {
  const arcade = useArcadeStore()
  if (def.items) arcade.registerGame(def) // Spiele ohne Katalog (Rekorde-Spiele) nicht anmelden
  const id = def.id
  const registered = arcade.getGame(id)
  arcade.inventory[id] = {}
  arcade.equipped[id] = Object.fromEntries((registered?.slots ?? []).map((s) => [s, registered.defaultItem]))
  arcade.games[id] = { stats: { ...(registered?.stats ?? {}) }, history: [] }
}

const removeKeys = (keys) => keys.forEach((k) => progressStorage.removeItem(k))

const RESETS = {
  'omgo-warfare': async () => resetArcadeGame(await warfareDef()),
  'omgo-racing': async () => {
    resetArcadeGame(await racingDef())
    removeKeys(['omg-racing-ghosts'])
  },
  'omgo-crawler': async () => {
    const { BEST_KEY, BEST_FLOOR_KEY, DISCOVERED_KEY } = await import('../games/omgo-crawler/config.js')
    resetArcadeGame(await crawlerDef())
    removeKeys([BEST_KEY, BEST_FLOOR_KEY, DISCOVERED_KEY])
  },
  'omgo-pets': async () => {
    const [{ STARTER_SPECIES }, store] = await Promise.all([import('../games/omgo-pets/shared/species.js'), petsStore()])
    resetArcadeGame(await petsDef())
    store.pets = {}
    store.activeId = STARTER_SPECIES
    store.adopted = false
    store.freeSnackAt = 0
    store.settings.desktop.enabled = false // ohne Tier kein Desktop-Pet
  },
  'omgo-farm': async () => {
    const [{ FARM_GAME }, { useFarmStore }] = await Promise.all([import('../games/omgo-farm/shared/game.js'), import('../games/omgo-farm/meta/farmStore.js')])
    resetArcadeGame(FARM_GAME) // auch ausgezahlte Meilensteine und das Tageslimit
    const farm = useFarmStore()
    if (!farm.state) farm.load()
    farm.resetFarm()
  },
  'omgo-zombies': async () => {
    const c = await import('../games/omgo-zombies/config.js')
    resetArcadeGame({ id: 'omgo-zombies' })
    removeKeys([c.BEST_KEY, c.BEST_WAVE_KEY, c.RUNS_KEY, c.SKINS_KEY, c.SKIN_KEY])
  },
  'omgo-dash': async () => {
    resetArcadeGame({ id: 'omgo-dash' })
    removeKeys(['omg-run-best', 'omg-run-best-endless'])
  },
  'omgo-memory': async () => {
    const { BEST_KEY, BEST_ROUND_KEY } = await import('../games/omgo-memory/rules.js')
    resetArcadeGame({ id: 'omgo-memory' })
    removeKeys([BEST_KEY, BEST_ROUND_KEY])
  },
  'omgo-slice': async () => {
    const { BEST_KEY, BEST_COMBO_KEY } = await import('../games/omgo-slice/rules.js')
    resetArcadeGame({ id: 'omgo-slice' })
    removeKeys([BEST_KEY, BEST_COMBO_KEY])
  },
}

for (const [gameId, reset] of Object.entries(RESETS)) {
  ;(GAME_ACTIONS[gameId] ??= []).push({
    id: 'reset',
    label: 'Fortschritt zurücksetzen',
    hint: 'Inventar, Spielstand, Rekorde und Statistiken dieses Spiels – Credits bleiben',
    danger: true,
    notWhileRunning: true,
    async run() {
      await reset()
      return 'Fortschritt gelöscht'
    },
  })
}
