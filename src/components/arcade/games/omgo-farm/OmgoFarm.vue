<!--
  OMGO FARM – gemütliches isometrisches Micro-Voxel-Farming im OMGO Arcade.

  Aufbau:
    shared/   Spiellogik ohne Vue/three.js: Pflanzen, Gegenstände, Welt, Felder, Tiere, Wirtschaft, Ziele, Spielstand
    voxel/    Voxel-Modellierung (VoxelModel) und Greedy Mesher mit Ambient Occlusion
    assets/   prozedurale Voxel-Modelle (Natur, Pflanzen, Gebäude, Deko, Farmer, Tiere, Gegenstände, Gelände)
    render/   three.js-Darstellung: Bibliothek (Worker), Materialien, Instancing, Boden, Himmel, Wetter, Partikel
    client/   Engine (Schleife, Kamera, Interaktion), Eingaben, Kollisionen, Farmer, Tiere, Audio
    meta/     Pinia-Store: Spielstand (versioniert), Einstellungen, Anbindung an den ArcadeStore (Credits)
    ui/       Vue-Oberfläche: HUD, Hotbar, Inventar, Shop, Bauen, Aufgaben, Tiere, Pause
-->
<script setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import '../../core/fonts.js'
import './ui/farm.css'
import { useFarmStore } from './meta/farmStore.js'
import { createEngine } from './client/engine.js'
import { WEATHER } from './shared/config.js'
import { ITEMS, CATEGORY_NAMES } from './shared/items.js'
import { levelProgress } from './shared/levels.js'
import { canDeliver } from './shared/orders.js'
import Hotbar from './ui/Hotbar.vue'
import InventoryPanel from './ui/InventoryPanel.vue'
import ShopPanel from './ui/ShopPanel.vue'
import BuildPanel from './ui/BuildPanel.vue'
import GoalsPanel from './ui/GoalsPanel.vue'
import AnimalsPanel from './ui/AnimalsPanel.vue'
import MachinePanel from './ui/MachinePanel.vue'
import QuarryPanel from './ui/QuarryPanel.vue'
import PauseMenu from './ui/PauseMenu.vue'
import FarmBanner from './ui/FarmBanner.vue'
import inventoryIcon from './ui/art/sprites/inventory.png'
import shopIcon from './ui/art/sprites/shop.png'
import buildIcon from './ui/art/sprites/build.png'
import goalsIcon from './ui/art/sprites/goals.png'
import animalsIcon from './ui/art/sprites/animals.png'
import pauseIcon from './ui/art/sprites/pause.png'
import sunnyIcon from './ui/art/sprites/sunny.png'
import cloudyIcon from './ui/art/sprites/cloudy.png'
import rainIcon from './ui/art/sprites/rain.png'
import nightIcon from './ui/art/sprites/night.png'

const emit = defineEmits(['exit'])
const store = useFarmStore()
store.load()
store.ui.panel = null
store.ui.paused = false

const rootRef = ref(null)
const canvasRef = ref(null)
const engine = shallowRef(null)
const loading = reactive({
  done: 0,
  total: 1,
  phase: 'Farm wird vorbereitet',
  ready: false,
  error: null,
})
const hint = ref('')
const crop = ref(null)
const welcome = ref(store.isNew)
const askSleep = ref(false)
const night = reactive({ show: false, text: '', summary: null })

const PANELS = {
  inventory: { title: 'Inventar', icon: inventoryIcon, comp: InventoryPanel, key: 'I' },
  shop: { title: 'Marktstand', icon: shopIcon, comp: ShopPanel },
  build: { title: 'Bauen', icon: buildIcon, comp: BuildPanel, key: 'B' },
  goals: { title: 'Aufgaben', icon: goalsIcon, comp: GoalsPanel, key: 'J' },
  animals: { title: 'Tiere', icon: animalsIcon, comp: AnimalsPanel },
  machine: { title: 'Gerät', icon: buildIcon, comp: MachinePanel },
  quarry: { title: 'Steinbruch', icon: buildIcon, comp: QuarryPanel },
}
const panelProps = computed(() => {
  const d = store.ui.panelData ?? {}
  if (store.ui.panel === 'shop') return { tab: d.tab ?? 'orders' }
  if (store.ui.panel === 'build') return { tab: d.tab ?? 'buildings', region: d.region ?? null }
  if (['animals', 'machine', 'quarry'].includes(store.ui.panel)) return { uid: d.uid ?? null }
  return {}
})

// ---------- HUD ----------
const coins = computed(() => {
  store.rev
  return store.state.coins
})
const clockText = computed(() => {
  const t = store.clock.time % (24 * 60)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
})
const isNight = computed(() => store.clock.time >= 20 * 60 || store.clock.time < 6 * 60)
const dayProgress = computed(() => Math.min(1, (store.clock.time - 360) / (1560 - 360)))
const weather = computed(() => WEATHER[store.clock.weather] ?? WEATHER.sunny)
const weatherIcons = { sunny: sunnyIcon, cloudy: cloudyIcon, rain: rainIcon }
const level = computed(() => {
  store.rev
  return levelProgress(store.state.xp ?? 0)
})
const ordersReady = computed(() => {
  store.rev
  return (store.state.orders?.slots ?? []).filter((o) => canDeliver(store.state, o)).length
})
const levelTitle = computed(
  () =>
    `Farm-Level ${level.value.level}` +
    (level.value.need ? ` · ${level.value.cur} / ${level.value.need} XP` : ''),
)
const celebration = computed(() =>
  store.celebration
    ? {
        ...store.celebration,
        unlocks: store.celebration.unlocks.map((u) => ({
          ...u,
          img: u.icon ? store.iconOf(u.icon) : null,
        })),
      }
    : null,
)
const tasksOpen = computed(() => {
  store.rev
  return (store.state.goals.daily?.tasks ?? []).filter((t) => !t.done).length
})

// ---------- Tooltip & Zeiger (Bildschirm des Automaten kann skaliert sein) ----------
const tip = reactive({ show: false, x: 0, y: 0, def: null, item: null })
function rootPoint(clientX, clientY) {
  const el = rootRef.value
  const r = el.getBoundingClientRect()
  const scale = r.width / el.offsetWidth || 1
  return {
    x: (clientX - r.left) / scale,
    y: (clientY - r.top) / scale,
    w: el.offsetWidth,
    h: el.offsetHeight,
  }
}
provide('farmPointer', (e) => rootPoint(e.clientX, e.clientY))
provide('farmTooltip', {
  show(def, e, item) {
    if (!def) return
    const r = e.currentTarget.getBoundingClientRect()
    const p = rootPoint(r.left + r.width / 2, r.top)
    tip.def = def
    tip.item = item
    tip.x = Math.min(p.w - 240, Math.max(8, p.x - 115))
    tip.y = p.y
    tip.show = true
  },
  hide() {
    tip.show = false
  },
})

// ---------- Menüs ----------
function openPanel(id, data = null) {
  if (!PANELS[id]) return
  engine.value?.cancelPlacement()
  store.ui.paused = false
  store.ui.panel = id
  store.ui.panelData = data
  tip.show = false
  engine.value?.playSound('ui')
}
function closePanel() {
  store.ui.panel = null
  store.ui.panelData = null
  tip.show = false
}
function togglePanel(id) {
  if (!loading.ready || welcome.value || night.show) return
  if (store.ui.panel === id) closePanel()
  else openPanel(id)
}
function onEscape() {
  if (!loading.ready) return
  if (welcome.value) return (welcome.value = false)
  if (askSleep.value) return (askSleep.value = false)
  if (engine.value?.cancelPlacement()) return
  if (store.ui.panel) return closePanel()
  store.ui.paused = !store.ui.paused
}
function startPlacement(type) {
  closePanel()
  engine.value?.startPlacement(type)
  store.toast('Wähle einen freien Platz für dein Gebäude.', 'info')
}

/** Steinbruch geleert oder ausgebaut: Modell (Stufe) und Vorrat-Anzeige aktualisieren, Fenster bleibt offen */
function onQuarryChanged() {
  engine.value?.refresh('world')
  engine.value?.playSound('pickup')
}

/** Gerät befüllt/abgebrochen: Darstellung (Dampf, Anzeige) aktualisieren */
function onProcessed() {
  engine.value?.refresh('machines')
  engine.value?.playSound('place')
  closePanel()
}

// ---------- Schlafen ----------
function sleepNow() {
  askSleep.value = false
  engine.value?.sleep()
}

function onEngineEvent(type, data) {
  switch (type) {
    case 'progress':
      loading.done = data.done
      loading.total = data.total
      loading.phase = data.phase
      break
    case 'ready':
      loading.ready = true
      engine.value?.applySettings()
      break
    case 'error':
      loading.error = String(data?.message ?? data)
      break
    case 'toast':
      store.toast(data.text, data.kind)
      break
    case 'gain':
      store.addFeed(data)
      break
    case 'hint':
      hint.value = data
      break
    case 'crop':
      crop.value = data
      break
    case 'openPanel':
      openPanel(data.panel, data)
      break
    case 'togglePanel':
      togglePanel(data)
      break
    case 'askSleep':
      askSleep.value = true
      break
    case 'escape':
      onEscape()
      break
    case 'sleepStart':
      closePanel()
      askSleep.value = false
      night.summary = null
      night.text = data.forced ? 'Puh … was für ein langer Tag.' : 'Gute Nacht …'
      night.show = true
      break
    case 'sleepEnd':
      night.summary = data
      setTimeout(() => (night.show = false), data.helpers ? 2800 : 1700)
      break
    default:
  }
}

function exitGame() {
  store.save()
  store.recordSession()
  emit('exit')
}
function resetFarm() {
  store.resetFarm()
  store.ui.paused = false
  // Engine mit dem neuen Hof neu aufbauen
  engine.value?.dispose()
  loading.ready = false
  loading.done = 0
  welcome.value = true
  engine.value = createEngine({ canvas: canvasRef.value, store, onEvent: onEngineEvent })
}

// Änderungen aus der Oberfläche an die Engine geben (Tiere gekauft, Land gekauft)
let lastAnimals = store.state.animals.length
let lastRegions = Object.keys(store.state.regions).length
watch(
  () => store.rev,
  () => {
    const a = store.state.animals.length
    const r = Object.keys(store.state.regions).length
    if (a !== lastAnimals) engine.value?.refresh('animals')
    if (r !== lastRegions) engine.value?.refresh('world')
    lastAnimals = a
    lastRegions = r
  },
)
// Level-Aufstieg: Fanfare (egal ob durch Ernte in der Welt oder durch einen Auftrag im Menü)
watch(
  () => store.celebration?.level,
  (lv) => lv && engine.value?.playSound('build'),
)
watch(
  () => ({ ...store.settings }),
  () => engine.value?.applySettings(),
  { deep: true },
)

const onHide = () => document.visibilityState === 'hidden' && store.save()
const onUnload = () => store.save()

onMounted(() => {
  engine.value = createEngine({ canvas: canvasRef.value, store, onEvent: onEngineEvent })
  // Entwicklung: Zugriff für automatisierte Tests (nicht im Produktions-Build)
  if (import.meta.env.DEV) window.__omgoFarm = { engine: () => engine.value, store }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('beforeunload', onUnload)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onHide)
  window.removeEventListener('beforeunload', onUnload)
  store.save()
  store.recordSession()
  engine.value?.dispose()
  engine.value = null
  store.ui.panel = null
  store.ui.paused = false
  if (import.meta.env.DEV) delete window.__omgoFarm
})

const TIPS = [
  'Bewässerte Beete sind dunkler – nur sie lassen Pflanzen wachsen.',
  'Bei Regen gießt das Wetter für dich.',
  'Erdbeeren und Tomaten kannst du mehrfach ernten.',
  'Kürbisse brauchen Geduld – und bringen am meisten ein.',
  'Am Marktstand verkaufst du deine Ernte.',
  'Im Haus schläfst du bis zum nächsten Morgen.',
  'Aufträge am Marktstand zahlen mehr als der Direktverkauf – und bringen XP und Credits.',
  'Mit jedem Farm-Level schaltest du neue Pflanzen, Gebäude oder Geräte frei.',
]
const tipText = TIPS[Math.floor(Math.random() * TIPS.length)]
const itemName = (id) => ITEMS[id]?.name ?? id
const itemIcon = (id) => store.iconOf(ITEMS[id]?.icon)
</script>

<template>
  <v-theme-provider theme="omgTheme">
    <div ref="rootRef" class="farm" @contextmenu.prevent>
      <canvas ref="canvasRef" class="farm__canvas" tabindex="0" />

      <!-- Laden -->
      <transition name="fpanel">
        <div v-if="!loading.ready" class="load">
          <div class="load__card f-card f-window">
            <FarmBanner />
            <div class="load__bar">
              <i :style="{ width: `${(loading.done / Math.max(1, loading.total)) * 100}%` }" />
            </div>
            <div class="f-muted load__phase">
              {{ loading.error ? 'Die Farm konnte nicht geladen werden.' : `${loading.phase} …` }}
            </div>
            <div v-if="loading.error" class="load__error">{{ loading.error }}</div>
            <div class="load__tip">{{ tipText }}</div>
            <button v-if="loading.error" type="button" class="f-btn" @click="emit('exit')">
              Zurück zum Arcade
            </button>
          </div>
        </div>
      </transition>

      <template v-if="loading.ready">
        <!-- Uhr, Tag, Wetter -->
        <div class="hud-clock f-card">
          <div class="hud-clock__icon" :class="{ 'hud-clock__icon--night': isNight }">
            <img
              :src="isNight ? nightIcon : (weatherIcons[store.clock.weather] ?? sunnyIcon)"
              alt=""
            />
          </div>
          <div>
            <div class="hud-clock__time">{{ clockText }}</div>
            <div class="hud-clock__day">Tag {{ store.clock.day }} · {{ weather.name }}</div>
            <div class="hud-clock__arc"><i :style="{ width: `${dayProgress * 100}%` }" /></div>
          </div>
        </div>

        <!-- Geld & Menü -->
        <div class="hud-top">
          <div class="hud-money f-card">
            <button
              type="button"
              class="hud-level"
              :title="levelTitle"
              :aria-label="levelTitle"
              @click="togglePanel('goals')"
            >
              <b>{{ level.level }}</b>
              <i class="hud-level__bar"><i :style="{ width: `${level.frac * 100}%` }" /></i>
            </button>
            <span class="f-coin" title="Farm-Taler"><i />{{ coins.toLocaleString('de-DE') }}</span>
            <span class="hud-money__credits" title="Globale Arcade-Credits"
              ><v-icon size="14">mdi-hexagon-multiple-outline</v-icon
              >{{ store.arcade.credits }}</span
            >
          </div>
          <div class="hud-menu f-card">
            <button
              v-for="(p, id) in {
                inventory: PANELS.inventory,
                shop: PANELS.shop,
                build: PANELS.build,
                goals: PANELS.goals,
              }"
              :key="id"
              type="button"
              class="hud-menu__btn"
              :class="{ 'hud-menu__btn--on': store.ui.panel === id }"
              :title="`${p.title}${p.key ? ` [${p.key}]` : ''}`"
              :aria-label="p.title"
              :aria-pressed="store.ui.panel === id"
              @click="togglePanel(id)"
            >
              <img :src="p.icon" alt="" />
              <i v-if="id === 'goals' && tasksOpen" class="hud-menu__dot">{{ tasksOpen }}</i>
              <i
                v-if="id === 'shop' && ordersReady"
                class="hud-menu__dot hud-menu__dot--go"
                title="Lieferbare Aufträge"
                >{{ ordersReady }}</i
              >
            </button>
            <button
              type="button"
              class="hud-menu__btn"
              title="Pause [ESC]"
              @click="store.ui.paused = true"
            >
              <img :src="pauseIcon" alt="" />
            </button>
          </div>
        </div>

        <Hotbar />
        <transition name="ftoast">
          <div v-if="hint && !store.ui.panel && !store.ui.paused" class="hud-hint">{{ hint }}</div>
        </transition>
        <transition name="ftoast">
          <div
            v-if="crop && !store.ui.panel && !store.ui.paused"
            class="hud-crop f-card"
            :class="{ 'hud-crop--ripe': crop.ripe }"
          >
            <img v-if="itemIcon(crop.id)" :src="itemIcon(crop.id)" alt="" />
            <div class="hud-crop__info">
              <div class="hud-crop__title">
                {{ crop.name }}
                <span>{{ crop.ripe ? 'Erntereif!' : `Tag ${crop.g} / ${crop.days}` }}</span>
              </div>
              <div class="hud-crop__bar">
                <i :style="{ width: `${(crop.g / crop.days) * 100}%` }" />
              </div>
              <div v-if="!crop.ripe" class="hud-crop__state">
                <template v-if="crop.greenhouse">
                  <v-icon size="12">mdi-greenhouse</v-icon>Gewächshaus bewässert
                </template>
                <template v-else-if="crop.watered">
                  <v-icon size="12" color="#5aa7e0">mdi-water</v-icon>Gegossen · noch
                  {{ crop.days - crop.g }} {{ crop.days - crop.g === 1 ? 'Tag' : 'Tage' }}
                </template>
                <template v-else>
                  <v-icon size="12" color="#c98a3a">mdi-water-off</v-icon>Braucht Wasser
                </template>
              </div>
            </div>
          </div>
        </transition>

        <!-- Fundstücke -->
        <div class="hud-feed">
          <transition-group name="ffeed">
            <div v-for="f in store.feed" :key="f.key" class="hud-feed__row f-card">
              <img v-if="itemIcon(f.id)" :src="itemIcon(f.id)" alt="" />
              <strong>+{{ f.n }}</strong> {{ itemName(f.id) }}
            </div>
          </transition-group>
        </div>

        <!-- Level-Aufstieg -->
        <transition name="flevel">
          <div
            v-if="celebration"
            :key="celebration.level"
            class="levelup f-card f-window"
            role="status"
            @click="store.celebration = null"
          >
            <div class="levelup__rays" aria-hidden="true" />
            <div class="levelup__kicker">Level-Aufstieg!</div>
            <div class="levelup__level">{{ celebration.level }}</div>
            <div class="levelup__bonus">
              <span class="f-coin"><i />+{{ celebration.coins }}</span> Bonus
            </div>
            <div v-if="celebration.unlocks.length" class="levelup__unlocks">
              <span class="levelup__new">Neu:</span>
              <span v-for="u in celebration.unlocks" :key="u.name" class="levelup__unlock">
                <img v-if="u.img" :src="u.img" alt="" />
                <v-icon v-else size="16">{{ u.mdi ?? 'mdi-lock-open-variant' }}</v-icon>
                {{ u.name }}
              </span>
            </div>
          </div>
        </transition>

        <!-- Meldungen -->
        <div class="hud-toasts">
          <transition-group name="ftoast">
            <div
              v-for="t in store.toasts"
              :key="t.id"
              class="hud-toast f-card"
              :class="`hud-toast--${t.kind}`"
            >
              {{ t.text }}
            </div>
          </transition-group>
        </div>

        <!-- Menüs -->
        <div v-if="store.ui.panel" class="f-scrim" @pointerdown="closePanel" />
        <transition name="fpanel">
          <section
            v-if="store.ui.panel"
            :key="store.ui.panel"
            class="f-panel f-card f-window"
            :class="`f-panel--${store.ui.panel}`"
          >
            <header class="f-panel__head">
              <img :src="PANELS[store.ui.panel].icon" alt="" />
              <h2>{{ PANELS[store.ui.panel].title }}</h2>
              <span
                v-if="store.ui.panel === 'shop' || store.ui.panel === 'build'"
                class="f-coin panel-coins"
                ><i />{{ coins.toLocaleString('de-DE') }}</span
              >
              <span class="panel-spacer" />
              <button
                type="button"
                class="f-btn f-btn--small"
                aria-label="Schließen"
                @click="closePanel"
              >
                <v-icon size="18">mdi-close</v-icon>
              </button>
            </header>
            <div
              class="f-panel__body"
              :class="{ 'f-panel__body--flush': ['shop', 'build'].includes(store.ui.panel) }"
            >
              <component
                :is="PANELS[store.ui.panel].comp"
                v-bind="panelProps"
                @place="startPlacement"
                @shop="
                  openPanel('shop', { tab: store.ui.panel === 'animals' ? 'animals' : 'decor' })
                "
                @expanded="closePanel"
                @processed="onProcessed"
                @changed="onQuarryChanged"
              />
            </div>
          </section>
        </transition>

        <!-- Tooltip -->
        <div
          v-if="tip.show && tip.def"
          class="f-tooltip f-card"
          :style="{
            left: `${tip.x}px`,
            top: `${tip.y}px`,
            transform: 'translateY(calc(-100% - 8px))',
          }"
        >
          <strong>{{ tip.def.name }}</strong>
          <span class="f-chip">{{ CATEGORY_NAMES[tip.def.cat] }}</span>
          <div class="tip-desc">{{ tip.def.desc }}</div>
          <div v-if="tip.def.sell && tip.def.cat !== 'tool'" class="tip-price">
            Verkauf: <span class="f-coin"><i />{{ tip.def.sell }}</span
            ><template v-if="tip.item && tip.item.n > 1">
              · gesamt {{ tip.def.sell * tip.item.n }}</template
            >
          </div>
        </div>

        <!-- Schlafen? -->
        <transition name="fpanel">
          <div v-if="askSleep" class="ask f-card f-window">
            <img class="ask__moon" :src="nightIcon" alt="" />
            <h3>Schlafen gehen?</h3>
            <p class="f-muted">
              Der Tag endet. Über Nacht wachsen deine bewässerten Pflanzen und die Tiere bereiten
              ihre Produkte vor.
            </p>
            <div class="ask__btns">
              <button type="button" class="f-btn" @click="askSleep = false">
                Noch wach bleiben
              </button>
              <button type="button" class="f-btn f-btn--primary" @click="sleepNow">Schlafen</button>
            </div>
          </div>
        </transition>

        <!-- Begrüßung -->
        <transition name="fpanel">
          <div v-if="welcome" class="welcome f-card f-window">
            <FarmBanner />
            <h2>Willkommen auf deinem Hof!</h2>
            <p>
              Ein kleines Farmhaus, ein Teich, ein paar vorbereitete Beete – und jede Menge Unkraut.
              Baue Gemüse an, erfülle die Wünsche der Dorfbewohner am Marktstand und mach den Hof
              Stück für Stück zu deinem Zuhause. Jedes Farm-Level schaltet Neues frei.
            </p>
            <ul>
              <li><kbd>WASD</kbd> laufen · <kbd>Shift</kbd> rennen · <kbd>Mausrad</kbd> zoomen</li>
              <li>
                <kbd>1–9</kbd> Werkzeug wählen · <kbd>Klick</kbd> benutzen ·
                <kbd>E</kbd> interagieren
              </li>
            </ul>
            <p class="welcome__cycle">Hacken → Säen → Gießen → Schlafen → Ernten → Liefern</p>
            <button type="button" class="f-btn f-btn--primary" @click="welcome = false">
              Los geht's
            </button>
          </div>
        </transition>

        <PauseMenu
          v-if="store.ui.paused"
          @resume="store.ui.paused = false"
          @exit="exitGame"
          @reset="resetFarm"
          @changed="engine?.applySettings()"
        />
      </template>

      <!-- Nacht-Überblendung -->
      <transition name="night">
        <div v-if="night.show" class="night">
          <div v-if="!night.summary" class="night__text">{{ night.text }}</div>
          <div v-else class="night__text">
            <div class="night__day">Tag {{ night.summary.day }}</div>
            <div class="night__sub">
              {{ WEATHER[night.summary.weather]?.name
              }}<template v-if="night.summary.ripe">
                · {{ night.summary.ripe }} Pflanzen erntereif</template
              ><template v-if="night.summary.products">
                · {{ night.summary.products }} Tierprodukte bereit</template
              >
            </div>
            <div v-if="night.summary.helpers" class="night__helpers">
              <span v-if="night.summary.helpers.watered"
                ><v-icon size="14">mdi-sprinkler-variant</v-icon
                >{{ night.summary.helpers.watered }} Beete gegossen</span
              >
              <span v-if="night.summary.helpers.fed"
                ><v-icon size="14">mdi-barley</v-icon>{{ night.summary.helpers.fed }} Tiere
                gefüttert</span
              >
              <span v-if="night.summary.helpers.collected"
                ><v-icon size="14">mdi-egg</v-icon
                >{{ night.summary.helpers.collected }} Tierprodukte eingesammelt</span
              >
              <span v-if="night.summary.helpers.harvested"
                ><v-icon size="14">mdi-basket</v-icon>{{ night.summary.helpers.harvested }} Stück
                geerntet</span
              >
              <span v-if="night.summary.helpers.quarried"
                ><v-icon size="14">mdi-pickaxe</v-icon>{{ night.summary.helpers.quarried }} Stein im
                Steinbruch</span
              >
            </div>
          </div>
        </div>
      </transition>
    </div>
  </v-theme-provider>
</template>

<style scoped>
.load {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  background: #9bb9a3;
}
.load__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: min(380px, calc(100% - 32px));
  padding: 20px;
  max-height: calc(100% - 16px);
  overflow: auto;
  text-align: center;
}
.load__card .farm-banner {
  margin: -20px -20px 6px;
}
.load__bar {
  width: 100%;
  height: 12px;
  border: 2px solid var(--f-edge);
  background: var(--f-panel-2);
  overflow: hidden;
}
.load__bar i {
  display: block;
  height: 100%;
  background: repeating-linear-gradient(90deg, #548257 0 8px, #79a361 8px 10px);
  transition: width 0.2s;
}
.load__phase {
  font-size: 13px;
}
.load__tip {
  font-size: 13px;
  font-weight: 700;
}
.load__error {
  font-size: 11px;
  color: var(--f-red);
  max-height: 80px;
  overflow: auto;
}

.hud-clock {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px 8px 10px;
}
.hud-clock__icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  background: #365d4d;
  box-shadow: inset 2px 2px #284636;
}
.hud-clock__icon img,
.hud-menu__btn img {
  width: 32px;
  height: 32px;
  image-rendering: pixelated;
}
.hud-clock__icon--night {
  background: #2c3463;
}
.hud-clock__time {
  font-family: var(--f-pixel);
  font-size: 15px;
  line-height: 1.3;
}
.hud-clock__day {
  font-size: 12px;
  font-weight: 700;
  color: var(--f-muted);
}
.hud-clock__arc {
  width: 110px;
  height: 4px;
  margin-top: 4px;
  background: rgb(125 88 52 / 14%);
  overflow: hidden;
}
.hud-clock__arc i {
  display: block;
  height: 100%;
  background: #b87a39;
}

.hud-top {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 5;
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.hud-money {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 14px;
  font-size: 15px;
}
.hud-money__credits {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 800;
  font-size: 13px;
  color: #7a6aa8;
}
.night__helpers {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  margin-top: 8px;
  font-size: 14px;
  opacity: 0.92;
}
.night__helpers span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.hud-level {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.hud-level b {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 2px solid #67482d;
  background: radial-gradient(circle at 35% 30%, #ffe8a3, #e5ac45 70%);
  box-shadow: inset -2px -2px #c98a2a;
  color: #3d2a18;
  font: 400 10px/1 var(--f-pixel);
}
.hud-level__bar {
  display: block;
  width: 46px;
  height: 7px;
  border: 1px solid #83694f;
  background: rgb(125 88 52 / 16%);
  overflow: hidden;
}
.hud-level__bar i {
  display: block;
  height: 100%;
  background: #5aa0b2;
  transition: width 0.4s;
}
.hud-menu__dot--go {
  right: auto;
  left: -2px;
  background: #9fd27f;
  color: #2c3f22;
}
.levelup {
  position: absolute;
  top: 16%;
  left: 50%;
  z-index: 40;
  min-width: 260px;
  max-width: min(440px, calc(100% - 32px));
  padding: 14px 20px 16px;
  overflow: hidden;
  text-align: center;
  transform: translateX(-50%);
  cursor: pointer;
}
.levelup__rays {
  position: absolute;
  inset: -60%;
  z-index: 0;
  background: repeating-conic-gradient(rgb(255 218 131 / 35%) 0 10deg, transparent 10deg 20deg);
  animation: levelup-spin 14s linear infinite;
  pointer-events: none;
}
.levelup > :not(.levelup__rays) {
  position: relative;
  z-index: 1;
}
.levelup__kicker {
  font: 400 11px/1.4 var(--f-pixel);
  color: #7d5834;
  letter-spacing: 1px;
}
.levelup__level {
  margin: 6px auto 4px;
  font: 400 40px/1.1 var(--f-pixel);
  color: #3d2a18;
  text-shadow: 3px 3px 0 #e5ac45;
}
.levelup__bonus {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 800;
}
.levelup__unlocks {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 13px;
}
.levelup__new {
  font-weight: 800;
}
.levelup__unlock {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 2px 4px;
  border: 1px solid var(--f-line);
  background: #fff3da;
  font-weight: 700;
}
.levelup__unlock img {
  width: 24px;
  height: 24px;
}
.flevel-enter-active {
  transition:
    transform 0.45s cubic-bezier(0.2, 1.6, 0.4, 1),
    opacity 0.25s;
}
.flevel-leave-active {
  transition:
    transform 0.3s,
    opacity 0.3s;
}
.flevel-enter-from {
  opacity: 0;
  transform: translateX(-50%) scale(0.6);
}
.flevel-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-20px);
}
@keyframes levelup-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .levelup__rays {
    animation: none;
  }
}
.hud-menu {
  display: flex;
  gap: 2px;
  padding: 4px;
}
.hud-menu__btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid #83694f;
  box-shadow:
    inset 1px 2px #fff2d5,
    inset -2px -2px #c7aa80;
  background: #efdab0;
  color: var(--f-text);
  cursor: pointer;
}
.hud-menu__btn:hover,
.hud-menu__btn--on {
  background: #ffe29a;
}
.hud-menu__dot {
  position: absolute;
  top: -3px;
  right: -2px;
  min-width: 15px;
  height: 15px;
  border: 1px solid #67482d;
  background: #ffda83;
  color: #422e24;
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
  line-height: 15px;
}

.hud-hint {
  position: absolute;
  left: 50%;
  bottom: 88px;
  translate: -50% 0;
  z-index: 5;
  padding: 5px 14px;
  border: 2px solid #77937a;
  background: #28483b;
  color: #fff8ee;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}

.hud-crop {
  position: absolute;
  left: 50%;
  bottom: 124px;
  translate: -50% 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 220px;
  padding: 7px 10px;
  pointer-events: none;
}
.hud-crop img {
  width: 34px;
  height: 34px;
  flex: none;
}
.hud-crop__info {
  flex: 1;
  min-width: 0;
}
.hud-crop__title {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
  font-weight: 800;
}
.hud-crop__title span {
  font-size: 11px;
  opacity: 0.75;
}
.hud-crop__bar {
  height: 8px;
  margin: 4px 0 3px;
  background: #ead9bf;
  overflow: hidden;
}
.hud-crop__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--f-green);
  transition: width 0.3s;
}
.hud-crop__state {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  opacity: 0.85;
}
.hud-crop--ripe .hud-crop__title span {
  color: #d08a1e;
  opacity: 1;
}
.hud-crop--ripe .hud-crop__bar i {
  background: var(--f-gold);
}

.hud-feed {
  position: absolute;
  left: 12px;
  bottom: 14px;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: none;
}
.hud-feed__row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px 4px 6px;
  font-size: 13px;
}
.hud-feed__row img {
  width: 28px;
  height: 28px;
}

.hud-toasts {
  position: absolute;
  top: 70px;
  left: 50%;
  translate: -50% 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.hud-toast {
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 700;
  max-width: 560px;
  text-align: center;
}
.hud-toast--success {
  background: #f1f8e9;
  border-color: rgb(111 174 85 / 45%);
}
.hud-toast--warn {
  background: #fff1e6;
  border-color: rgb(217 87 79 / 35%);
}

.farm .f-panel--inventory {
  width: min(560px, calc(100% - 32px));
}
.farm .f-panel__body--flush {
  padding: 0;
}
.panel-spacer {
  flex: 1;
}
.panel-coins {
  margin-left: 6px;
}
.tip-desc {
  margin: 4px 0;
  color: var(--f-muted);
}
.tip-price {
  font-weight: 700;
}

.ask,
.welcome {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(420px, calc(100% - 32px));
  padding: 20px;
  max-height: calc(100% - 16px);
  overflow: auto;
  text-align: center;
}
.ask h3,
.welcome h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
}
.ask p,
.welcome p {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
}
.ask__btns {
  display: flex;
  gap: 8px;
  margin-top: 6px;
}
.welcome {
  width: min(500px, calc(100% - 24px));
  text-align: left;
  align-items: stretch;
  gap: 10px;
}
.welcome .farm-banner {
  margin: -20px -20px 3px;
}
.ask__moon {
  width: 48px;
  height: 48px;
  background: #314b4d;
}
.welcome .welcome__cycle {
  font-size: 12px;
  color: var(--f-green-d);
  font-weight: 750;
}
.welcome ul {
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid #a28256;
  background: var(--f-panel-2);
  list-style: none;
  font-size: 13px;
  line-height: 1.9;
}
.welcome kbd {
  padding: 1px 6px;
  border: 1px solid var(--f-line-2);
  background: #fffdf8;
  font: inherit;
  font-weight: 800;
  font-size: 12px;
}

.night {
  position: absolute;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: center;
  background: radial-gradient(circle at 50% 40%, #2a2f5e, #10132a);
  color: #f3ecff;
  text-align: center;
}
.night__text {
  font-size: 20px;
  font-weight: 800;
}
.night__day {
  font-family: var(--f-pixel);
  font-size: 22px;
  margin-bottom: 10px;
  color: #ffe08a;
}
.night__sub {
  font-size: 14px;
  opacity: 0.85;
}
.night-enter-active {
  transition: opacity 1s ease;
}
.night-leave-active {
  transition: opacity 1.2s ease;
}
.night-enter-from,
.night-leave-to {
  opacity: 0;
}

@container (max-width: 700px) {
  .hud-money {
    font-size: 13px;
    padding: 7px 10px;
  }
  .hud-clock__arc {
    width: 80px;
  }
  .hud-hint {
    bottom: 70px;
    font-size: 11px;
  }
  .hud-crop {
    bottom: 102px;
  }
}
@container (max-width: 580px) {
  .hud-top {
    flex-direction: column;
    align-items: flex-end;
    gap: 5px;
  }
  .hud-clock {
    gap: 6px;
    padding: 5px 8px;
  }
  .hud-clock__arc {
    width: 72px;
  }
  .hud-menu__btn {
    width: 30px;
    height: 30px;
  }
  .hud-menu__btn img {
    width: 26px;
    height: 26px;
  }
  .hud-hint {
    max-width: calc(100% - 18px);
    text-align: center;
    white-space: normal;
  }
  .hud-feed {
    bottom: 108px;
  }
}
</style>
