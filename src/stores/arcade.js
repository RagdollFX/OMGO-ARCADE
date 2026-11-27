// ArcadeStore: gemeinsame Grundlage aller Arcade-Spiele.
//
//   Credits      ein Konto für alle Spiele (earnCredits / spendCredits / canAfford)
//   Inventar     Gegenstände je Spiel: inventory[gameId][itemId] = { count, firstAt } (grantItem / consumeItem)
//   Ausrüstung   equipped[gameId][slot] = itemId
//   Cases/Drops  openCase / rollDrop / grantItem – Ziehung über core/loot.js, Seltenheiten aus core/rarities.js
//   Statistiken  global (stats) und je Spiel (games[gameId].stats / .history), recordSession
//
// Ein Spiel meldet sich beim Start mit registerGame({ id, items, cases, slots, … }) an und wickelt danach
// Credits, Cases und Inventar ausschließlich über diesen Store ab. Beispiel: games/omgo-warfare/meta/profile.js.
//
// Gespeichert wird über einen austauschbaren Adapter (core/persistence.js) – heute localStorage, später eine
// Server-API. Alle Arcade-Spiele lesen denselben reaktiven Store, Änderungen sind daher sofort überall sichtbar
// (auch in anderen Tabs über das storage-Event).
import { defineStore, acceptHMRUpdate } from 'pinia'
import { computed, markRaw, ref, watch } from 'vue'
import { DROP_TABLES, DUPLICATE_REFUND, isValidOdds } from '../components/arcade/core/rarities.js'
import { lootChance, lootContents, rollLoot, secureRandom } from '../components/arcade/core/loot.js'
import { getArcadeAdapter } from '../components/arcade/core/persistence.js'
import { runLegacyMigrations } from '../components/arcade/core/migrations.js'

const VERSION = 1
const TRANSACTION_LIMIT = 50
const DEFAULT_HISTORY_LIMIT = 10

// Statistiken, die der Store für jedes Spiel selbst führt
const GAME_BASE_STATS = { sessions: 0, creditsEarned: 0, creditsSpent: 0, casesOpened: 0, drops: 0 }
const GLOBAL_STATS = { sessionsPlayed: 0, creditsEarned: 0, creditsSpent: 0, casesOpened: 0, drops: 0 }

function emptyState() {
  return {
    version: VERSION,
    credits: 0,
    inventory: {},
    equipped: {},
    games: {},
    stats: { ...GLOBAL_STATS },
    transactions: [],
    migrations: [],
  }
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const nonNeg = (v) => Math.max(0, Math.floor(Number(v) || 0))

/** Strukturprüfung ohne Spielkataloge (Spiele sind zur Ladezeit evtl. noch nicht registriert). */
function sanitize(raw) {
  const s = emptyState()
  if (!isObject(raw)) return s
  s.credits = Math.min(Number.MAX_SAFE_INTEGER, nonNeg(raw.credits))
  for (const [gameId, items] of Object.entries(isObject(raw.inventory) ? raw.inventory : {})) {
    if (!isObject(items)) continue
    s.inventory[gameId] = {}
    for (const [itemId, v] of Object.entries(items)) {
      s.inventory[gameId][itemId] = { count: Math.max(1, nonNeg(v?.count)), firstAt: Number(v?.firstAt) || Date.now() }
    }
  }
  for (const [gameId, slots] of Object.entries(isObject(raw.equipped) ? raw.equipped : {})) {
    if (!isObject(slots)) continue
    s.equipped[gameId] = Object.fromEntries(Object.entries(slots).filter(([, id]) => typeof id === 'string'))
  }
  for (const [gameId, g] of Object.entries(isObject(raw.games) ? raw.games : {})) {
    if (!isObject(g)) continue
    const stats = Object.fromEntries(
      Object.entries(isObject(g.stats) ? g.stats : {}).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.max(0, v)]),
    )
    s.games[gameId] = { stats, history: Array.isArray(g.history) ? g.history.slice(0, 50) : [] }
  }
  if (isObject(raw.stats)) for (const k of Object.keys(s.stats)) s.stats[k] = nonNeg(raw.stats[k])
  if (Array.isArray(raw.transactions)) s.transactions = raw.transactions.filter(isObject).slice(0, TRANSACTION_LIMIT)
  if (Array.isArray(raw.migrations)) s.migrations = raw.migrations.filter((m) => typeof m === 'string')
  return s
}

const isValidAmount = (amount) => Number.isSafeInteger(amount) && amount > 0
const fail = (error) => ({ ok: false, error })

export const useArcadeStore = defineStore('arcade', () => {
  const adapter = getArcadeAdapter()

  // ---------- State ----------
  const credits = ref(0)
  const inventory = ref({})
  const equipped = ref({})
  const games = ref({})
  const stats = ref({ ...GLOBAL_STATS })
  const transactions = ref([])
  const migrations = ref([])
  const ready = ref(false)
  const syncError = ref(null)

  // Registrierte Spiele (Kataloge, nicht gespeichert): gameId → Definition
  const registry = markRaw(new Map())

  function snapshot() {
    return {
      version: VERSION,
      credits: credits.value,
      inventory: inventory.value,
      equipped: equipped.value,
      games: games.value,
      stats: stats.value,
      transactions: transactions.value,
      migrations: migrations.value,
    }
  }

  function apply(raw) {
    const s = sanitize(raw)
    credits.value = s.credits
    inventory.value = s.inventory
    equipped.value = s.equipped
    games.value = s.games
    stats.value = s.stats
    transactions.value = s.transactions
    migrations.value = s.migrations
    for (const def of registry.values()) prepareGame(def)
  }

  function persist() {
    try {
      const result = adapter.save(JSON.parse(JSON.stringify(snapshot())))
      if (result?.then) result.then(() => (syncError.value = null), (e) => (syncError.value = e))
    } catch (e) {
      syncError.value = e
    }
  }

  function finishLoad(raw) {
    apply(raw)
    const state = snapshot()
    if (runLegacyMigrations(state, adapter)) apply(state)
    ready.value = true
    persist()
    watch([credits, inventory, equipped, games, stats, transactions, migrations], persist, { deep: true })
  }

  const loaded = adapter.load()
  if (loaded?.then) loaded.then(finishLoad, (e) => ((syncError.value = e), finishLoad(null)))
  else finishLoad(loaded)
  adapter.subscribe?.((raw) => apply(raw))

  // ---------- Spiele ----------

  /**
   * Meldet ein Spiel an (idempotent, bei jedem Spielstart aufrufen).
   * @param def.id            eindeutige Spiel-ID (wie in games.js)
   * @param def.name          Anzeigename
   * @param def.items         Cosmetics: [{ id, rarity, … }]
   * @param def.slotOf        (item) → Slot, in den der Gegenstand ausgerüstet wird (Standard: item.slot)
   * @param def.slots         alle Slots des Spiels
   * @param def.defaultItem   Gegenstand, der in jedem Slot immer verfügbar ist (Standard: 'default')
   * @param def.cases         [{ id, name, price, items: [itemId], odds | dropTable, dupeRefund? }]
   * @param def.stats         Startwerte der spielspezifischen Statistiken
   * @param def.historyLimit  Anzahl gespeicherter Verlaufseinträge
   */
  function registerGame(def) {
    if (!def?.id) throw new Error('registerGame: id fehlt')
    const items = def.items ?? []
    const game = {
      id: def.id,
      name: def.name ?? def.id,
      items,
      itemById: Object.fromEntries(items.map((i) => [i.id, i])),
      slotOf: def.slotOf ?? ((item) => item.slot),
      slots: def.slots ?? [],
      defaultItem: def.defaultItem ?? 'default',
      stats: { ...GAME_BASE_STATS, ...def.stats },
      historyLimit: def.historyLimit ?? DEFAULT_HISTORY_LIMIT,
      cases: [],
      caseById: {},
    }
    for (const c of def.cases ?? []) {
      const odds = c.odds ?? DROP_TABLES[c.dropTable]
      if (!isValidOdds(odds)) throw new Error(`${def.id}/${c.id}: ungültige Drop-Wahrscheinlichkeiten`)
      if (!isValidAmount(c.price)) throw new Error(`${def.id}/${c.id}: ungültiger Preis`)
      const unknown = c.items.filter((id) => !game.itemById[id])
      if (unknown.length) throw new Error(`${def.id}/${c.id}: unbekannte Gegenstände ${unknown.join(', ')}`)
      const caseDef = { dupeRefund: DUPLICATE_REFUND, ...c, odds }
      game.cases.push(caseDef)
      game.caseById[c.id] = caseDef
    }
    registry.set(def.id, markRaw(game))
    prepareGame(game)
    return game
  }

  /** Legt die Spielbereiche an und repariert ungültige Ausrüstung (z. B. nach einer Migration). */
  function prepareGame(game) {
    const inv = (inventory.value[game.id] ??= {})
    const eq = (equipped.value[game.id] ??= {})
    const g = (games.value[game.id] ??= { stats: {}, history: [] })
    for (const [k, v] of Object.entries(game.stats)) g.stats[k] ??= v
    for (const slot of game.slots) {
      const id = eq[slot]
      const item = game.itemById[id]
      if (!id || (id !== game.defaultItem && (!item || !inv[id] || game.slotOf(item) !== slot))) eq[slot] = game.defaultItem
    }
  }

  function requireGame(gameId) {
    const game = registry.get(gameId)
    if (!game) throw new Error(`Arcade-Spiel "${gameId}" ist nicht registriert`)
    return game
  }

  const getGame = (gameId) => registry.get(gameId) ?? null

  // ---------- Credits ----------

  const balance = computed(() => credits.value)
  const canAfford = (amount) => isValidAmount(amount) && credits.value >= amount

  function log(type, amount, gameId, reason) {
    transactions.value.unshift({ id: `${Date.now().toString(36)}-${Math.floor(secureRandom() * 1e9).toString(36)}`, at: Date.now(), type, amount, gameId: gameId ?? null, reason: reason ?? null, balance: credits.value })
    if (transactions.value.length > TRANSACTION_LIMIT) transactions.value.length = TRANSACTION_LIMIT
  }

  function gameStatsRef(gameId) {
    return gameId ? (games.value[gameId] ??= { stats: {}, history: [] }).stats : null
  }

  function credit(amount, type, gameId, reason) {
    if (amount === 0) return { ok: true, balance: credits.value }
    if (!isValidAmount(amount)) return fail('Ungültiger Betrag')
    if (credits.value + amount > Number.MAX_SAFE_INTEGER) return fail('Kontostand zu hoch')
    credits.value += amount
    if (type === 'earn') {
      stats.value.creditsEarned += amount
      const gs = gameStatsRef(gameId)
      if (gs) gs.creditsEarned = (gs.creditsEarned ?? 0) + amount
    }
    log(type, amount, gameId, reason)
    return { ok: true, balance: credits.value }
  }

  /** Credits gutschreiben (verdient durch Spielen). amount: positive Ganzzahl, 0 wird ignoriert. */
  const earnCredits = (amount, { gameId, reason } = {}) => credit(amount, 'earn', gameId, reason)

  /** Credits abbuchen. Schlägt fehl (ohne Änderung), wenn das Guthaben nicht reicht. */
  function spendCredits(amount, { gameId, reason } = {}) {
    if (!isValidAmount(amount)) return fail('Ungültiger Betrag')
    if (credits.value < amount) return fail('Nicht genug Credits')
    credits.value -= amount
    stats.value.creditsSpent += amount
    const gs = gameStatsRef(gameId)
    if (gs) gs.creditsSpent = (gs.creditsSpent ?? 0) + amount
    log('spend', amount, gameId, reason)
    return { ok: true, balance: credits.value }
  }

  // ---------- Inventar ----------

  const inventoryOf = (gameId) => (inventory.value[gameId] ??= {})
  const equippedOf = (gameId) => (equipped.value[gameId] ??= {})
  const owns = (gameId, itemId) => !!inventory.value[gameId]?.[itemId]
  const itemCount = (gameId, itemId) => inventory.value[gameId]?.[itemId]?.count ?? 0

  /**
   * Gegenstand ins Inventar legen. duplicate = war schon vorhanden (Anzahl wird erhöht).
   * amount: Stückzahl (Standard 1), z. B. für Verbrauchsgegenstände wie Futter in OMGO PETS.
   */
  function grantItem(gameId, itemId, amount = 1) {
    const game = requireGame(gameId)
    const item = game.itemById[itemId]
    if (!item) return fail('Unbekannter Gegenstand')
    if (!isValidAmount(amount)) return fail('Ungültige Anzahl')
    const inv = inventoryOf(gameId)
    const owned = inv[itemId]
    if (owned) owned.count += amount
    else inv[itemId] = { count: amount, firstAt: Date.now() }
    return { ok: true, item, duplicate: !!owned }
  }

  /**
   * Verbrauchsgegenstand aus dem Inventar nehmen (z. B. Futter). Schlägt ohne Änderung fehl, wenn nicht genug
   * vorhanden ist. Bei Anzahl 0 verschwindet der Eintrag; ausgerüstete Gegenstände fallen auf den Standard zurück.
   */
  function consumeItem(gameId, itemId, amount = 1) {
    const game = requireGame(gameId)
    if (!game.itemById[itemId]) return fail('Unbekannter Gegenstand')
    if (!isValidAmount(amount)) return fail('Ungültige Anzahl')
    const inv = inventoryOf(gameId)
    const owned = inv[itemId]
    if (!owned || owned.count < amount) return fail('Nicht genug im Inventar')
    owned.count -= amount
    if (owned.count <= 0) {
      delete inv[itemId]
      const eq = equippedOf(gameId)
      for (const [slot, id] of Object.entries(eq)) if (id === itemId) eq[slot] = game.defaultItem
    }
    return { ok: true, remaining: inv[itemId]?.count ?? 0 }
  }

  function equip(gameId, slot, itemId) {
    const game = requireGame(gameId)
    if (itemId !== game.defaultItem) {
      const item = game.itemById[itemId]
      if (!item || !owns(gameId, itemId) || game.slotOf(item) !== slot) return false
    } else if (game.slots.length && !game.slots.includes(slot)) return false
    equippedOf(gameId)[slot] = itemId
    return true
  }

  /** Nur ausgerüstete Gegenstände, die nicht der Standard sind ({ slot: itemId }). */
  function equippedItems(gameId) {
    const game = requireGame(gameId)
    return Object.fromEntries(Object.entries(equippedOf(gameId)).filter(([, id]) => id !== game.defaultItem))
  }

  // ---------- Cases & Drops ----------

  const casesOf = (gameId) => requireGame(gameId).cases
  const caseContents = (gameId, caseDef) => lootContents(caseDef, requireGame(gameId).itemById)
  const itemChance = (gameId, caseDef, itemId) => lootChance(caseDef, itemId, requireGame(gameId).itemById)

  /**
   * Case kaufen und öffnen. Das Ergebnis steht fest, bevor eine Animation startet.
   * Duplikate werden mit dupeRefund × Preis vergütet. random ist nur für Tests austauschbar.
   */
  function openCase(gameId, caseId, { random = secureRandom } = {}) {
    const game = requireGame(gameId)
    const c = game.caseById[caseId]
    if (!c) return fail('Unbekannte Case')
    const item = rollLoot(c, game.itemById, random)
    if (!item) return fail('Die Case ist leer')
    const paid = spendCredits(c.price, { gameId, reason: `case:${caseId}` })
    if (!paid.ok) return paid
    const { duplicate } = grantItem(gameId, item.id)
    let refund = 0
    if (duplicate) {
      refund = Math.round(c.price * c.dupeRefund)
      if (refund > 0) credit(refund, 'refund', gameId, `duplicate:${item.id}`)
    }
    stats.value.casesOpened++
    const gs = gameStatsRef(gameId)
    gs.casesOpened = (gs.casesOpened ?? 0) + 1
    return { ok: true, item, duplicate, refund, case: c }
  }

  /**
   * Zufälliger Drop (z. B. nach einer Runde). chance = Wahrscheinlichkeit, dass überhaupt etwas fällt.
   * Pool: alle Gegenstände des Spiels mit droppable !== false, oder eine eigene Liste von IDs.
   */
  function rollDrop(gameId, { chance = 1, dropTable = 'reward', odds, items, random = secureRandom } = {}) {
    const game = requireGame(gameId)
    if (random() >= chance) return { ok: true, item: null }
    const source = { items: items ?? game.items.filter((i) => i.droppable !== false).map((i) => i.id), odds: odds ?? DROP_TABLES[dropTable] }
    if (!isValidOdds(source.odds)) return fail('Ungültige Drop-Wahrscheinlichkeiten')
    const item = rollLoot(source, game.itemById, random)
    if (!item) return { ok: true, item: null }
    const res = grantItem(gameId, item.id)
    stats.value.drops++
    const gs = gameStatsRef(gameId)
    gs.drops = (gs.drops ?? 0) + 1
    return res
  }

  // ---------- Statistiken ----------

  const gameStats = (gameId) => games.value[gameId]?.stats ?? {}
  const gameHistory = (gameId) => games.value[gameId]?.history ?? []

  /**
   * Abgeschlossene Runde verbuchen.
   * @param add      Zähler, die addiert werden ({ kills: 3 })
   * @param max      Bestwerte, die nur steigen ({ bestKills: 3 })
   * @param min      Bestwerte, die nur fallen ({ 'best:valley': 91.5 } – z. B. Bestzeiten; 0/fehlend = noch keiner)
   * @param history  Verlaufseintrag (at wird ergänzt)
   */
  function recordSession(gameId, { add = {}, max = {}, min = {}, history } = {}) {
    const game = registry.get(gameId)
    const g = (games.value[gameId] ??= { stats: {}, history: [] })
    g.stats.sessions = (g.stats.sessions ?? 0) + 1
    for (const [k, v] of Object.entries(add)) if (Number.isFinite(v) && v > 0) g.stats[k] = (g.stats[k] ?? 0) + v
    for (const [k, v] of Object.entries(max)) if (Number.isFinite(v)) g.stats[k] = Math.max(g.stats[k] ?? 0, v)
    for (const [k, v] of Object.entries(min)) if (Number.isFinite(v) && v > 0) g.stats[k] = g.stats[k] > 0 ? Math.min(g.stats[k], v) : v
    if (history) {
      g.history.unshift({ at: Date.now(), ...history })
      g.history.length = Math.min(g.history.length, game?.historyLimit ?? DEFAULT_HISTORY_LIMIT)
    }
    stats.value.sessionsPlayed++
  }

  /** Gesammelte Gegenstände über alle Spiele (verschiedene IDs). */
  const totalItems = computed(() => Object.values(inventory.value).reduce((n, inv) => n + Object.keys(inv).length, 0))

  return {
    // State
    credits, inventory, equipped, games, stats, transactions, migrations, ready, syncError,
    // Getter
    balance, totalItems,
    // Spiele
    registerGame, getGame,
    // Credits
    canAfford, earnCredits, spendCredits,
    // Inventar
    inventoryOf, equippedOf, owns, itemCount, grantItem, consumeItem, equip, equippedItems,
    // Cases & Drops
    casesOf, caseContents, itemChance, openCase, rollDrop,
    // Statistiken
    gameStats, gameHistory, recordSession,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useArcadeStore, import.meta.hot))
