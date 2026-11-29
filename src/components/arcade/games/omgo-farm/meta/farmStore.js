// Spielstand-Store von OMGO FARM (Pinia).
//
// Aufgabenteilung:
//   dieser Store   kompletter Farm-Spielstand (versioniert, eigener Speicherschlüssel), Einstellungen,
//                  UI-Zustand (Menüs, Toasts), Aktionen aus der Oberfläche (Shop, Inventar, Bauen)
//   ArcadeStore    globale Arcade-Credits (nur über earnCredits), Statistiken für den Highscore,
//                  Merker für bereits ausgezahlte Meilensteine und das tägliche Credit-Limit
//
// Der eigentliche Spielstand ist ein rohes Objekt (markRaw), das die Engine 60× pro Sekunde liest und
// schreibt – ohne Vue-Proxys. Die Oberfläche hört auf den Zähler `rev`, der nach jeder Änderung steigt.
// Gespeichert wird über denselben Adapter-Typ wie der ArcadeStore (core/persistence.js).
import { defineStore, acceptHMRUpdate } from 'pinia'
import { markRaw, reactive, ref, shallowRef } from 'vue'
import { useArcadeStore } from '../../../../../stores/arcade.js'
import { createLocalStorageAdapter, createMemoryAdapter } from '../../../core/persistence.js'
import { progressStorage } from '../../../core/account.js'
import { GAME_ID, SAVE_KEY, CREDITS } from '../shared/config.js'
import { FARM_GAME } from '../shared/game.js'
import { createFarmState, DEFAULT_SETTINGS } from '../shared/farm.js'
import { loadSave, serialize, sanitizeSettings } from '../shared/save.js'
import {
  MILESTONES,
  TASK_BY_TYPE,
  newMilestones,
  dateKey,
  creditsAllowed,
} from '../shared/goals.js'
import {
  buyItem,
  sellSlot,
  sellAllProduce,
  upgradeTool,
  buyExpansion,
  buyAnimal,
  buildingStatus,
  BUILDINGS,
  pay,
  buyMachine,
  buyHelper,
} from '../shared/economy.js'
import { startJob, cancelJob, RECIPES } from '../shared/processing.js'
import { emptyHelper, upgradeQuarry } from '../shared/helpers.js'
import { moveSlot, quickMove } from '../shared/inventory.js'
import { ITEMS } from '../shared/items.js'
import { REGION_BY_ID } from '../shared/world.js'
import { deliverOrder, discardOrder, CUSTOMER_BY_ID } from '../shared/orders.js'
import { unlocksAt } from '../shared/unlocks.js'

let adapterOverride = null
/** Nur für Tests: Speicher-Adapter festlegen (vor dem ersten useFarmStore()). */
export function setFarmAdapter(a) {
  adapterOverride = a
}
function getAdapter() {
  if (adapterOverride) return adapterOverride
  return typeof globalThis.localStorage !== 'undefined'
    ? createLocalStorageAdapter(SAVE_KEY, progressStorage)
    : createMemoryAdapter()
}

export const useFarmStore = defineStore('omgo-farm', () => {
  const arcade = useArcadeStore()
  arcade.registerGame(FARM_GAME)
  const adapter = getAdapter()

  const state = shallowRef(null)
  const settings = reactive({ ...DEFAULT_SETTINGS })
  const rev = ref(0)
  const isNew = ref(false)
  const clock = reactive({ day: 1, time: 360, weather: 'sunny', water: 0 })
  const ui = reactive({ panel: null, panelData: null, paused: false })
  const toasts = ref([])
  const feed = ref([])
  const icons = shallowRef({})
  const celebration = ref(null) // Level-Up-Banner { level, coins, unlocks }
  let celebrateTimer = null
  let dirty = false
  let toastId = 1

  // ---------- Laden / Speichern ----------
  function load() {
    let raw = null
    try {
      raw = adapter.load()
    } catch {
      raw = null
    }
    const loaded = loadSave(raw)
    isNew.value = !loaded
    state.value = markRaw(loaded?.state ?? createFarmState())
    Object.assign(settings, loaded?.settings ?? sanitizeSettings(null))
    syncClock(state.value)
    rev.value++
    if (!loaded) save()
  }

  function save() {
    if (!state.value) return
    try {
      adapter.save(serialize(state.value, { ...settings }))
      dirty = false
    } catch {
      // Speicher voll/gesperrt: Fortschritt gilt nur für diese Sitzung
    }
  }

  /** Neue Farm (Einstellungen bleiben). Bereits ausgezahlte Meilensteine bleiben im ArcadeStore vermerkt. */
  function resetFarm() {
    state.value = markRaw(createFarmState())
    isNew.value = true
    save()
    rev.value++
  }

  function touch() {
    dirty = true
    rev.value++
  }
  const isDirty = () => dirty

  function syncClock({ day, time, weather, water }) {
    clock.day = day
    clock.time = Math.floor(time / 10) * 10
    clock.weather = weather ?? clock.weather
    if (water !== undefined) clock.water = water
  }

  function updateSettings(patch) {
    Object.assign(settings, sanitizeSettings({ ...settings, ...patch }))
    dirty = true
  }

  // ---------- Meldungen ----------
  function toast(text, kind = 'info') {
    const id = toastId++
    toasts.value = [...toasts.value.slice(-3), { id, text, kind }]
    setTimeout(
      () => (toasts.value = toasts.value.filter((t) => t.id !== id)),
      kind === 'success' ? 4200 : 3200,
    )
  }
  function addFeed(items) {
    for (const [id, n] of items) {
      const key = toastId++
      feed.value = [...feed.value.slice(-4), { key, id, n }]
      setTimeout(() => (feed.value = feed.value.filter((f) => f.key !== key)), 2600)
    }
  }

  // ---------- Arcade-Credits (gemeinsames System) ----------
  const arcadeStats = () => arcade.gameStats(GAME_ID)

  /** Gedeckelte Credits (Tagesaufgaben + Aufträge): zusammen höchstens CREDITS.dailyCap je Kalendertag */
  function grantCapped(amount, reason) {
    const s = arcadeStats()
    const today = dateKey()
    const ledger = { day: s.creditsDay, amount: s.creditsToday ?? 0 }
    const allowed = creditsAllowed(ledger, amount)
    if (allowed <= 0) return 0
    const res = arcade.earnCredits(allowed, { gameId: GAME_ID, reason })
    if (!res.ok) return 0
    if (s.creditsDay !== today) {
      s.creditsDay = today
      s.creditsToday = 0
    }
    s.creditsToday += allowed
    return allowed
  }

  /** Einmalige Credits (Meilensteine) – im ArcadeStore vermerkt, damit eine neue Farm sie nicht erneut auszahlt */
  function grantOnce(id, amount, reason) {
    const s = arcadeStats()
    const flag = `ms:${id}`
    if (s[flag]) return 0
    const res = arcade.earnCredits(amount, { gameId: GAME_ID, reason })
    if (!res.ok) return 0
    s[flag] = 1
    return amount
  }

  function completeTask(task) {
    const st = state.value
    const def = TASK_BY_TYPE[task.type]
    st.coins += def?.coins ?? 0
    const credits = grantCapped(CREDITS.taskReward, `farm:task:${task.type}`)
    toast(
      `Tagesaufgabe erledigt: ${def?.title(task.n) ?? ''} · +${def?.coins ?? 0} Taler${credits ? ` · +${credits} Credits` : ' (Credit-Limit für heute erreicht)'}`,
      'success',
    )
    touch()
  }

  /** Level-Aufstieg feiern (Banner mit Freischaltungen). Der Taler-Bonus ist schon gutgeschrieben. */
  function celebrate({ level, coins }) {
    celebration.value = { level, coins, unlocks: unlocksAt(level) }
    clearTimeout(celebrateTimer)
    celebrateTimer = setTimeout(() => (celebration.value = null), 5200)
    touch()
  }

  /** Events aus Spiellogik-Aufrufen der Oberfläche (Aufgaben erledigt, Level erreicht) */
  function handleEvents(events = []) {
    for (const e of events) {
      if (e.type === 'task') completeTask(e.task)
      else if (e.type === 'levelUp') celebrate(e)
    }
  }

  function checkMilestones() {
    const st = state.value
    const fresh = newMilestones(st)
    for (const m of fresh) {
      st.goals.done.push(m.id)
      const credits = grantOnce(m.id, m.credits, `farm:milestone:${m.id}`)
      toast(`Meilenstein „${m.title}“${credits ? ` · +${credits} Arcade-Credits` : ''}`, 'success')
    }
    // Statistiken für den Highscore im Arcade
    const s = arcadeStats()
    s.bestDay = Math.max(s.bestDay ?? 0, st.day)
    s.harvested = Math.max(s.harvested ?? 0, st.stats.harvested)
    s.farmCoins = Math.max(s.farmCoins ?? 0, st.stats.coinsEarned)
    if (fresh.length) touch()
  }

  /** Spielsitzung beim Verlassen im ArcadeStore verbuchen */
  function recordSession() {
    const st = state.value
    if (!st) return
    arcade.recordSession(GAME_ID, {
      max: { bestDay: st.day, harvested: st.stats.harvested, farmCoins: st.stats.coinsEarned },
    })
  }

  // ---------- Aktionen aus der Oberfläche ----------
  const result = (res, ok) => {
    if (res.ok) {
      if (ok) toast(ok, 'success')
      touch()
      checkMilestones()
    } else if (res.error) toast(res.error, 'warn')
    return res
  }

  function buy(id, qty = 1) {
    const res = buyItem(state.value, id, qty)
    if (res.ok) addFeed([[id, qty]])
    return result(res)
  }
  function sell(index, qty = null) {
    const s = state.value.inventory.slots[index]
    const name = s ? ITEMS[s.id]?.name : ''
    const res = sellSlot(state.value, index, qty)
    handleEvents(res.events)
    return result(res, res.ok ? `${res.n}× ${name} verkauft · +${res.total} Taler` : null)
  }
  function sellAll() {
    const res = sellAllProduce(state.value)
    handleEvents(res.events)
    if (!res.ok)
      return result({
        ok: false,
        error:
          'Nichts zu verkaufen – Ernte, Tier- und Hofprodukte sowie Fundstücke werden verkauft.',
      })
    return result(res, `${res.n} Waren verkauft · +${res.total} Taler`)
  }

  // ---------- Auftragsbrett ----------
  function deliver(k) {
    const res = deliverOrder(state.value, k)
    if (!res.ok) return result(res)
    const o = res.order
    const credits = grantCapped(o.credits, `farm:order:${o.who}`)
    handleEvents(res.events)
    return result(
      res,
      `${CUSTOMER_BY_ID[o.who]?.name ?? 'Kunde'} ist begeistert! · +${o.coins} Taler · +${o.xp} XP${credits ? ` · +${credits} Credits` : ' (Credit-Limit für heute erreicht)'}`,
    )
  }
  const discard = (k) =>
    result(discardOrder(state.value, k), 'Auftrag abgelehnt – bald kommt ein neuer Kunde.')

  const upgrade = (tool) => result(upgradeTool(state.value, tool), 'Werkzeug verbessert!')
  const expand = (regionId) =>
    result(buyExpansion(state.value, regionId), `${REGION_BY_ID[regionId]?.name} gehört jetzt dir!`)
  const adopt = (kind, name) => {
    const res = buyAnimal(state.value, kind, name)
    return result(res, res.ok ? `${res.animal.name} ist eingezogen!` : null)
  }
  const buildCheck = (type) => buildingStatus(state.value, type)
  /** Kosten beim Platzieren abbuchen (Engine ruft das beim Bestätigen auf) */
  function payBuilding(type) {
    const b = BUILDINGS[type]
    const st = buildingStatus(state.value, type)
    if (!st.ok) return st
    if (!pay(state.value, b.cost)) return { ok: false, error: 'Nicht genug Material' }
    touch()
    return { ok: true }
  }
  function buyDevice(type) {
    const res = buyMachine(state.value, type)
    if (res.ok) addFeed([[type, 1]])
    return result(
      res,
      res.ok ? `${ITEMS[type].name} gekauft – wähle es in der Hotbar und platziere es.` : null,
    )
  }
  function buyHelperItem(type) {
    const res = buyHelper(state.value, type)
    if (res.ok) addFeed([[type, 1]])
    return result(
      res,
      res.ok ? `${ITEMS[type].name} gekauft – wähle ihn in der Hotbar und stelle ihn auf.` : null,
    )
  }
  /** Gerät befüllen: Zutaten für n Portionen einlegen */
  function process(uid, recipeId, n = 1) {
    const res = startJob(state.value, uid, recipeId, n)
    return result(res, res.ok ? `${RECIPES[recipeId].name} wird hergestellt …` : null)
  }
  const cancelProcess = (uid) => result(cancelJob(state.value, uid), 'Zutaten zurückgenommen')

  const objectByUid = (uid) => state.value.objects.find((o) => o.uid === uid) ?? null
  /** Steinbruch leeren: Stein ins Inventar, XP gutschreiben */
  function collectQuarry(uid) {
    const o = objectByUid(uid)
    if (!o) return result({ ok: false, error: 'Diesen Steinbruch gibt es nicht mehr.' })
    const res = emptyHelper(state.value, o)
    if (res.ok) {
      addFeed(res.items)
      handleEvents(res.events)
    }
    return result(res)
  }
  /** Aufgestellten Steinbruch ausbauen */
  function improveQuarry(uid) {
    const res = upgradeQuarry(state.value, objectByUid(uid))
    return result(res, res.ok ? `Steinbruch auf Stufe ${res.tier} ausgebaut!` : null)
  }

  function move(from, to, amount = null) {
    if (moveSlot(state.value.inventory, from, to, amount)) touch()
  }
  function quick(from) {
    if (quickMove(state.value.inventory, from)) touch()
  }
  function select(i) {
    state.value.selected = i
    touch()
  }

  function setIcons(map) {
    icons.value = markRaw(map)
  }
  const iconOf = (key) => icons.value[key] ?? null

  return {
    state,
    settings,
    rev,
    isNew,
    clock,
    ui,
    toasts,
    feed,
    icons,
    celebration,
    arcade,
    load,
    save,
    resetFarm,
    touch,
    isDirty,
    syncClock,
    updateSettings,
    toast,
    addFeed,
    completeTask,
    celebrate,
    handleEvents,
    grantCapped,
    checkMilestones,
    recordSession,
    buy,
    sell,
    sellAll,
    deliver,
    discard,
    upgrade,
    expand,
    adopt,
    buildCheck,
    payBuilding,
    buyDevice,
    buyHelperItem,
    process,
    cancelProcess,
    collectQuarry,
    improveQuarry,
    move,
    quick,
    select,
    setIcons,
    iconOf,
    MILESTONES,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useFarmStore, import.meta.hot))
