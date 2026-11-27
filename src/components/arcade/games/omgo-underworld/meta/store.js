// Spielstand-Store von OMGO UNDERWORLD (Pinia).
//
//   dieser Store   Spielstand (versioniert, IndexedDB mit Sicherung), Einstellungen (localStorage), Oberflächen-
//                  zustand (Bildschirm, Pause, Karte, HUD-Werte, Meldungen), Speichern/Laden/Neues Spiel
//   ArcadeStore    globale Arcade-Credits (nur Meilensteine, einmalig), Statistiken für den Highscore im Automaten
//
// Der Spielstand ist ein rohes Objekt (markRaw), das die Engine 60× pro Sekunde liest und schreibt – ohne Vue-Proxys.
import { defineStore, acceptHMRUpdate } from 'pinia'
import { markRaw, reactive, ref, shallowRef } from 'vue'
import { useArcadeStore } from '../../../../../stores/arcade.js'
import {
  GAME_ID,
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  QUALITY_LEVELS,
  VIEW_DISTANCES,
  TIME,
  CITY,
} from '../shared/config.js'
import { UNDERWORLD_GAME } from '../shared/game.js'
import { createGameState } from '../shared/state.js'
import { loadSave, serialize } from '../shared/save.js'
import { newMilestones } from '../shared/milestones.js'
import { getCity } from '../shared/cityGen.js'
import { createSaveStorage } from './saveStorage.js'

let storageOverride = null
/** Nur für Tests: Speicher festlegen (vor init()) */
export function setUnderworldStorage(s) {
  storageOverride = s
}

const sharedCity = () => getCity(CITY.seed)

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return s
  for (const [k, v] of Object.entries(raw)) if (k in s && typeof v === typeof s[k]) s[k] = v
  for (const k of ['master', 'sfx', 'ambient']) s[k] = Math.min(1, Math.max(0, s[k]))
  if (!QUALITY_LEVELS.includes(s.quality)) s.quality = DEFAULT_SETTINGS.quality
  if (!VIEW_DISTANCES.includes(s.viewDistance)) s.viewDistance = DEFAULT_SETTINGS.viewDistance
  if (!TIME.dayLengths.includes(s.dayLength)) s.dayLength = DEFAULT_SETTINGS.dayLength
  return s
}

function loadSettings() {
  try {
    return sanitizeSettings(JSON.parse(globalThis.localStorage?.getItem(SETTINGS_KEY) ?? 'null'))
  } catch {
    return sanitizeSettings(null)
  }
}

export const useUnderworldStore = defineStore('omgo-underworld', () => {
  const arcade = useArcadeStore()
  arcade.registerGame(UNDERWORLD_GAME)
  let storage = null

  const state = shallowRef(null)
  const settings = reactive(loadSettings())
  const ui = reactive({
    screen: 'boot',
    paused: false,
    map: false,
    debug: settings.debug,
    confirmNew: false,
    // hält das Spiel an: shop | sleep | ko | busted | wholesale | pawn | garage | mixer | packer | phone | inventory
    modal: null,
    modalData: null,
  })
  const hud = reactive({
    // Unterwelt (Milestone 3)
    wanted: 0,
    evading: false,
    weapon: null,
    mission: null,
    progress: null,
    police: [],
    rep: 0,
    places: null,
    lock: null,
    reticle: null,
    territory: null, // Gebiet unter dem Spieler (Milestone 4)
    search: null, // Suchgebiet der Polizei { x, z, r }
    weather: null,
    inside: false,
    down: false,
    cash: 0,
    health: 100,
    armor: 0,
    stamina: 100,
    day: 1,
    minute: 0,
    district: '',
    districtId: null,
    x: 0,
    z: 0,
    yaw: 0,
    camYaw: 0,
    speed: 0,
    vehicle: null,
    hint: null,
    crouch: false,
    night: 0,
  })
  const save = reactive({
    exists: false,
    savedAt: 0,
    day: 1,
    cash: 0,
    playTime: 0,
    notice: null,
    error: null,
    busy: false,
    kind: '',
  })
  const toasts = ref([])
  let toastId = 1

  function toast(text, kind = 'info') {
    const id = toastId++
    toasts.value = [...toasts.value.slice(-3), { id, text, kind }]
    setTimeout(
      () => (toasts.value = toasts.value.filter((t) => t.id !== id)),
      kind === 'success' ? 4500 : 3400,
    )
  }

  function describe(s) {
    save.savedAt = s.savedAt ?? 0
    save.day = s.clock.day
    save.cash = s.player.cash
    save.playTime = s.playTime
  }

  /** Spielstand laden (main → bei Fehler backup). Danach liegt immer ein gültiger Zustand vor. */
  async function init() {
    storage = storageOverride ?? (await createSaveStorage())
    save.kind = storage.kind
    const city = sharedCity()
    let loaded = null
    let rawMain = null
    try {
      rawMain = await storage.load('main')
      loaded = loadSave(rawMain, city)
    } catch (e) {
      save.error = String(e?.message ?? e)
    }
    if (!loaded && rawMain != null) {
      // Hauptstand beschädigt oder aus einer neueren Version → Sicherung versuchen
      try {
        loaded = loadSave(await storage.load('backup'), city)
        if (loaded)
          save.notice = 'Der letzte Spielstand war beschädigt – die Sicherung wurde geladen.'
      } catch {
        loaded = null
      }
      if (!loaded)
        save.notice =
          'Der Spielstand konnte nicht gelesen werden. Ein neues Spiel wird beim nächsten Speichern angelegt.'
    }
    if (loaded?.repaired.length && !save.notice)
      save.notice = 'Der Spielstand wurde repariert (ungültige Werte zurückgesetzt).'
    save.exists = !!loaded
    state.value = markRaw(loaded?.state ?? createGameState(city))
    describe(state.value)
    ui.screen = 'title'
  }

  /** Neues Spiel (ersetzt den Stand im Speicher erst beim nächsten Speichern) */
  function newGame() {
    state.value = markRaw(createGameState(sharedCity()))
    state.value.clock.minute = TIME.start
    describe(state.value)
  }

  /** Speichern. Vorher muss die Engine ihren Zustand geschrieben haben (engine.writeState()). */
  async function persist({ manual = false } = {}) {
    if (!state.value || !storage || save.busy) return false
    save.busy = true
    try {
      const data = serialize(state.value)
      await storage.save(data)
      state.value.savedAt = data.savedAt
      save.exists = true
      save.error = null
      describe(state.value)
      if (manual) toast('Spiel gespeichert.', 'success')
      return true
    } catch (e) {
      save.error = String(e?.message ?? e)
      toast('Speichern fehlgeschlagen – der Fortschritt gilt nur für diese Sitzung.', 'warn')
      return false
    } finally {
      save.busy = false
    }
  }

  function updateSettings(patch) {
    Object.assign(settings, sanitizeSettings({ ...settings, ...patch }))
    try {
      globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify({ ...settings }))
    } catch {
      // nicht speicherbar: gilt für diese Sitzung
    }
  }

  // ---------- Arcade-Credits (gemeinsames System) ----------
  const arcadeStats = () => arcade.gameStats(GAME_ID)

  /** Einmalige Credits für einen Meilenstein – im ArcadeStore vermerkt (gilt auch für spätere neue Spiele) */
  function grantOnce(id, amount, reason) {
    const s = arcadeStats()
    const flag = `ms:${id}`
    if (s[flag]) return 0
    const res = arcade.earnCredits(amount, { gameId: GAME_ID, reason })
    if (!res.ok) return 0
    s[flag] = 1
    return amount
  }

  /** Langsame Weltlogik (1 Hz): Meilensteine, Bestwerte für den Highscore */
  function tickWorld() {
    const st = state.value
    if (!st) return
    for (const m of newMilestones(st)) {
      st.milestones.push(m.id)
      const credits = grantOnce(m.id, m.credits, `underworld:milestone:${m.id}`)
      toast(`Meilenstein „${m.title}“${credits ? ` · +${credits} Arcade-Credits` : ''}`, 'success')
    }
    const s = arcadeStats()
    s.bestCash = Math.max(s.bestCash ?? 0, st.player.cash)
    s.bestDay = Math.max(s.bestDay ?? 0, st.clock.day)
  }

  /** Sitzung beim Verlassen verbuchen */
  function recordSession() {
    const st = state.value
    if (!st) return
    arcade.recordSession(GAME_ID, {
      max: { bestCash: st.player.cash, bestDay: st.clock.day },
      add: { driven: Math.round(st.stats.driven) },
    })
  }

  return {
    state,
    settings,
    ui,
    hud,
    save,
    toasts,
    arcade,
    init,
    newGame,
    persist,
    updateSettings,
    toast,
    tickWorld,
    recordSession,
    grantOnce,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useUnderworldStore, import.meta.hot))
