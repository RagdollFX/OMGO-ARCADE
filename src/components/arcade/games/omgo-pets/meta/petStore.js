// Pet-State von OMGO PETS: tierbezogene Werte (Bedürfnisse, Namen, Looks) und Desktop-Pet-Einstellungen.
//
// Aufgabenteilung (keine doppelte Datenhaltung):
//   ArcadeStore (stores/arcade.js)  Credits, Cases, Inventar – auch Futtervorrat, Cosmetics und Tierarten (pet-<id>)
//   dieser Store                    Bedürfnisse, Namen, ausgerüstete Looks je Tier, aktives Tier, Einstellungen
//
// Pet Hub (Arcade) und Desktop Pet (App.vue) lesen denselben reaktiven Store – Änderungen sind sofort überall
// sichtbar, über das storage-Event auch in anderen Tabs. Gespeichert wird über denselben Adapter-Typ wie der
// ArcadeStore (core/persistence.js), nur unter eigenem Schlüssel.
//
// Dieser Store lädt kein three.js und ist klein genug für das Haupt-Bundle (Einstellungs-Schalter im Creative Manager).
import { defineStore, acceptHMRUpdate } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { useArcadeStore } from '../../../../../stores/arcade.js'
import { createLocalStorageAdapter, createMemoryAdapter } from '../../../core/persistence.js'
import { progressStorage } from '../../../core/account.js'
import { GAME_ID, PETS_GAME, FREE_SNACK, STARTER_KIT, CATCH_GAME } from '../shared/game.js'
import { ITEM_BY_ID, FOOD_BY_ID, FOODS, LOOK_SLOTS, lookSlotOf } from '../shared/items.js'
import { SPECIES, STARTER_SPECIES, AVAILABLE_SPECIES, getSpecies, petItemId } from '../shared/species.js'
import { createPetState, sanitizePet, simulate, applyFood, applyInteraction, moodOf } from '../shared/needs.js'

export const PETS_STORAGE_KEY = 'omg-pets-state'
export const DESKTOP_MIN_POSITION = 0.75
export const DESKTOP_DEFAULT_POSITION = 0.9
const VERSION = 1
const TICK_MS = 20 * 1000

let adapterOverride = null
/** Nur für Tests: Speicher-Adapter festlegen (vor dem ersten usePetsStore()). */
export function setPetsAdapter(a) {
  adapterOverride = a
}
function getAdapter() {
  if (adapterOverride) return adapterOverride
  return typeof globalThis.localStorage !== 'undefined' ? createLocalStorageAdapter(PETS_STORAGE_KEY, progressStorage) : createMemoryAdapter()
}

export function defaultSettings() {
  return {
    desktop: {
      enabled: false, // wird bei der Adoption eingeschaltet (Benutzer kann es dort abwählen)
      size: 1, // 0.6 … 1.6
      reducedMotion: false,
      interactions: true,
      particles: true,
      sound: false, // im Arbeitsalltag standardmäßig stumm
      dance: true, // tanzt zur Arcade-Musik, wenn sie im Creative Manager weiterläuft
      position: DESKTOP_DEFAULT_POSITION, // Anteil der Fensterbreite
    },
    hub: { sound: true, volume: 0.6, quality: 'high' },
  }
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

function mergeSettings(raw) {
  const s = defaultSettings()
  if (!isObject(raw)) return s
  for (const section of Object.keys(s)) {
    if (!isObject(raw[section])) continue
    for (const [k, v] of Object.entries(raw[section])) if (k in s[section] && typeof v === typeof s[section][k]) s[section][k] = v
  }
  s.desktop.size = Math.min(1.6, Math.max(0.6, s.desktop.size))
  s.desktop.position = Math.min(1, Math.max(DESKTOP_MIN_POSITION, s.desktop.position))
  return s
}

export const usePetsStore = defineStore('omgo-pets', () => {
  const arcade = useArcadeStore()
  arcade.registerGame(PETS_GAME)
  const adapter = getAdapter()

  // ---------- State ----------
  const adopted = ref(false)
  const activeId = ref(STARTER_SPECIES)
  const pets = ref({}) // speciesId → Pet-State (shared/needs.js)
  const settings = reactive(defaultSettings())
  const freeSnackAt = ref(0)
  const catchCredits = ref({ day: '', amount: 0 })
  // Flüchtig (nicht gespeichert): Signale an das Verhalten (Begrüßung nach Abwesenheit, Kommandos aus dem Menü)
  const greeting = ref(false)
  const now = ref(Date.now())

  function snapshot() {
    return {
      version: VERSION,
      adopted: adopted.value,
      activeId: activeId.value,
      pets: pets.value,
      settings,
      freeSnackAt: freeSnackAt.value,
      catchCredits: catchCredits.value,
    }
  }

  function apply(raw) {
    const t = Date.now()
    adopted.value = !!raw?.adopted
    const next = {}
    for (const [id, p] of Object.entries(isObject(raw?.pets) ? raw.pets : {})) {
      if (SPECIES[id] && SPECIES[id].available !== false) next[id] = sanitizePet(p, id, t)
    }
    pets.value = next
    activeId.value = typeof raw?.activeId === 'string' && next[raw.activeId] ? raw.activeId : STARTER_SPECIES
    Object.assign(settings, mergeSettings(raw?.settings))
    freeSnackAt.value = Number.isFinite(raw?.freeSnackAt) ? raw.freeSnackAt : 0
    catchCredits.value = isObject(raw?.catchCredits) ? { day: String(raw.catchCredits.day ?? ''), amount: Number(raw.catchCredits.amount) || 0 } : { day: '', amount: 0 }
  }

  let lastJson = null
  function persist() {
    try {
      const json = JSON.stringify(snapshot())
      if (json === lastJson) return
      lastJson = json
      adapter.save(JSON.parse(json))
    } catch {
      // nur für diese Sitzung
    }
  }

  // ---------- Besitz (immer über den ArcadeStore) ----------

  const ownsSpecies = (id) => arcade.owns(GAME_ID, petItemId(id))
  const ownedSpecies = computed(() => AVAILABLE_SPECIES.filter((s) => ownsSpecies(s.id)).map((s) => s.id))

  /** Pet-States für neu freigeschaltete Tiere anlegen, Futterpakete auspacken. */
  function reconcile() {
    for (const id of ownedSpecies.value) {
      if (!pets.value[id]) pets.value[id] = createPetState(id, getSpecies(id).name)
    }
    if (!pets.value[activeId.value]) activeId.value = ownedSpecies.value[0] ?? STARTER_SPECIES
    unpackAll()
  }

  function unpackAll() {
    for (const [itemId, entry] of Object.entries(arcade.inventoryOf(GAME_ID))) {
      const item = ITEM_BY_ID[itemId]
      if (item?.category !== 'pack') continue
      const count = entry.count
      if (arcade.consumeItem(GAME_ID, itemId, count).ok) arcade.grantItem(GAME_ID, item.unpack.food, item.unpack.amount * count)
    }
  }

  // ---------- Getter ----------

  const active = computed(() => pets.value[activeId.value] ?? null)
  const activeSpecies = computed(() => getSpecies(active.value?.species ?? STARTER_SPECIES))
  const mood = computed(() => (active.value ? moodOf(active.value) : 'content'))
  const desktopVisible = computed(() => adopted.value && settings.desktop.enabled && !!active.value)

  /** Look eines Tiers, nur mit Gegenständen, die (noch) im Besitz sind. */
  function lookOf(id = activeId.value) {
    const look = pets.value[id]?.look ?? {}
    const out = {}
    for (const slot of LOOK_SLOTS) {
      const itemId = look[slot]
      const item = ITEM_BY_ID[itemId]
      if (item && lookSlotOf(item) === slot && arcade.owns(GAME_ID, itemId)) out[slot] = itemId
    }
    return out
  }
  const activeLook = computed(() => lookOf(activeId.value))

  const foodStock = computed(() =>
    FOODS.map((f) => ({ ...f, count: arcade.itemCount(GAME_ID, f.id) })).filter((f) => f.count > 0),
  )
  const totalFood = computed(() => foodStock.value.reduce((n, f) => n + f.count, 0))

  // ---------- Zeit ----------

  function tick(initial = false) {
    const t = Date.now()
    now.value = t
    for (const [id, pet] of Object.entries(pets.value)) {
      // Nicht aktive Tiere ruhen im Hub: sie werden wie "offline" gerechnet (gedeckelt, nie unter die Untergrenze)
      if (id !== activeId.value && t - pet.lastUpdate < 60 * 60 * 1000) continue
      const res = simulate(pet, t)
      if (id === activeId.value && res.welcomeBack && initial) greeting.value = true
      if (id === activeId.value) pet.lastSeen = t
    }
  }

  let timer = null
  function startClock() {
    if (timer || typeof window === 'undefined') return
    timer = setInterval(() => adopted.value && tick(), TICK_MS)
    document.addEventListener?.('visibilitychange', onVisible)
  }
  function onVisible() {
    if (document.visibilityState === 'visible' && adopted.value) tick(true)
  }

  // ---------- Aktionen ----------

  const fail = (error) => ({ ok: false, error })
  function bumpStat(key, n = 1) {
    const stats = arcade.games[GAME_ID]?.stats
    if (stats) stats[key] = (stats[key] ?? 0) + n
  }

  /** Starter-Axolotl adoptieren (kostenlos) – inklusive kleiner Futter-Startausstattung. */
  function adopt(name, { desktop = true } = {}) {
    if (!ownsSpecies(STARTER_SPECIES)) arcade.grantItem(GAME_ID, petItemId(STARTER_SPECIES))
    if (!adopted.value) for (const k of STARTER_KIT) arcade.grantItem(GAME_ID, k.item, k.amount)
    const pet = (pets.value[STARTER_SPECIES] ??= createPetState(STARTER_SPECIES, ''))
    pet.name = (name || '').trim().slice(0, 18) || 'Axel'
    activeId.value = STARTER_SPECIES
    adopted.value = true
    settings.desktop.enabled = desktop
    freeSnackAt.value = Date.now()
    reconcile()
    return pet
  }

  function setActive(id) {
    if (!ownsSpecies(id)) return false
    if (!pets.value[id]) pets.value[id] = createPetState(id, getSpecies(id).name)
    tick()
    activeId.value = id
    pets.value[id].lastUpdate = Date.now()
    return true
  }

  function rename(id, name) {
    const pet = pets.value[id]
    const clean = String(name ?? '').trim().slice(0, 18)
    if (!pet || !clean) return false
    pet.name = clean
    return true
  }

  /** Füttern: Vorrat im ArcadeStore prüfen und verbrauchen, dann Bedürfnisse anwenden. */
  function feed(foodId, id = activeId.value) {
    const food = FOOD_BY_ID[foodId]
    const pet = pets.value[id]
    if (!food) return fail('Unbekanntes Futter')
    if (!pet) return fail('Kein Haustier')
    tick()
    const used = arcade.consumeItem(GAME_ID, foodId, 1)
    if (!used.ok) return fail('Kein Vorrat mehr')
    pet.sleeping = false
    const { wasHungry } = applyFood(pet, food)
    bumpStat('feeds')
    return { ok: true, food, wasHungry, remaining: used.remaining }
  }

  function interact(kind, id = activeId.value) {
    const pet = pets.value[id]
    if (!pet) return 0
    tick()
    const gain = applyInteraction(pet, kind)
    if (kind === 'pet') bumpStat('pets')
    else if (kind === 'play') bumpStat('plays')
    else if (kind === 'trick') bumpStat('tricks')
    return gain
  }

  function setSleeping(sleeping, id = activeId.value) {
    const pet = pets.value[id]
    if (!pet || pet.sleeping === sleeping) return
    tick()
    pet.sleeping = sleeping
  }

  /** Energie für Aktivität verbrauchen (Laufen, Spielen) – klein und gedeckelt. */
  function spendEnergy(amount, id = activeId.value) {
    const pet = pets.value[id]
    if (pet) pet.energy = Math.max(0, pet.energy - amount)
  }

  /** Cosmetic/Effekt ausrüsten (itemId null = ablegen). Nur Gegenstände im Besitz. */
  function equip(slot, itemId, id = activeId.value) {
    const pet = pets.value[id]
    if (!pet || !LOOK_SLOTS.includes(slot)) return false
    if (itemId == null) {
      delete pet.look[slot]
      return true
    }
    const item = ITEM_BY_ID[itemId]
    if (!item || lookSlotOf(item) !== slot || !arcade.owns(GAME_ID, itemId)) return false
    pet.look[slot] = itemId
    return true
  }

  // ---------- Gratis-Snacks ----------
  const freeSnackReadyAt = computed(() => freeSnackAt.value + FREE_SNACK.cooldownMs)
  const freeSnackReady = computed(() => now.value >= freeSnackReadyAt.value && arcade.itemCount(GAME_ID, FREE_SNACK.food) < FREE_SNACK.maxStock)

  function claimFreeSnack() {
    now.value = Date.now()
    if (!freeSnackReady.value) return fail('Noch nicht wieder verfügbar')
    const res = arcade.grantItem(GAME_ID, FREE_SNACK.food, FREE_SNACK.amount)
    if (!res.ok) return res
    freeSnackAt.value = Date.now()
    return { ok: true, food: FOOD_BY_ID[FREE_SNACK.food], amount: FREE_SNACK.amount }
  }

  // ---------- Cases ----------

  /**
   * Case kaufen und öffnen – Abbuchung und Ziehung über ArcadeStore.openCase (Ergebnis steht vor der Animation fest).
   * Futterpakete werden direkt in Futter umgewandelt, neue Tierarten bekommen einen Pet-State.
   */
  function openCase(caseId) {
    const res = arcade.openCase(GAME_ID, caseId)
    if (!res.ok) return res
    const item = res.item
    let unpacked = null
    if (item.category === 'pack') {
      arcade.consumeItem(GAME_ID, item.id, 1)
      arcade.grantItem(GAME_ID, item.unpack.food, item.unpack.amount)
      unpacked = { food: FOOD_BY_ID[item.unpack.food], amount: item.unpack.amount }
    }
    if (item.category === 'pet' && !res.duplicate) {
      if (!pets.value[item.species]) pets.value[item.species] = createPetState(item.species, getSpecies(item.species).name)
      bumpStat('petsUnlocked')
    }
    return { ...res, unpacked }
  }

  // ---------- Minispiel ----------

  const catchCreditsLeft = computed(() => {
    const day = new Date(now.value).toISOString().slice(0, 10)
    const used = catchCredits.value.day === day ? catchCredits.value.amount : 0
    return Math.max(0, CATCH_GAME.dailyCreditCap - used)
  })

  /** Runde "Leckerli fangen" verbuchen: kleine, täglich gedeckelte Credit-Belohnung über den ArcadeStore. */
  function awardCatch(caught) {
    const day = new Date().toISOString().slice(0, 10)
    if (catchCredits.value.day !== day) catchCredits.value = { day, amount: 0 }
    const room = Math.max(0, CATCH_GAME.dailyCreditCap - catchCredits.value.amount)
    const credits = Math.min(room, Math.floor(caught * CATCH_GAME.creditsPerTreat))
    if (credits > 0) {
      arcade.earnCredits(credits, { gameId: GAME_ID, reason: 'pets:catch' })
      catchCredits.value.amount += credits
    }
    arcade.recordSession(GAME_ID, { add: { treatsCaught: caught }, max: { bestCatch: caught }, history: { mode: 'catch', caught, credits } })
    const pet = active.value
    if (pet && caught > 0) applyInteraction(pet, 'play')
    return { credits, capped: room <= credits }
  }

  function resetDesktopPosition() {
    settings.desktop.position = defaultSettings().desktop.position
  }

  // ---------- Laden ----------
  apply(adapter.load())
  if (adopted.value) {
    reconcile()
    tick(true)
  }
  persist()
  watch([adopted, activeId, pets, freeSnackAt, catchCredits], persist, { deep: true })
  watch(settings, persist, { deep: true })
  adapter.subscribe?.((raw) => {
    apply(raw)
    lastJson = JSON.stringify(snapshot())
  })
  startClock()

  return {
    // State
    adopted, activeId, pets, settings, greeting, now, freeSnackAt,
    // Getter
    active, activeSpecies, activeLook, mood, desktopVisible, ownedSpecies, foodStock, totalFood, freeSnackReady, freeSnackReadyAt, catchCreditsLeft,
    // Aktionen
    adopt, setActive, rename, feed, interact, setSleeping, spendEnergy, equip, lookOf, ownsSpecies,
    claimFreeSnack, openCase, awardCatch, tick, reconcile, resetDesktopPosition,
    arcade,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(usePetsStore, import.meta.hot))
