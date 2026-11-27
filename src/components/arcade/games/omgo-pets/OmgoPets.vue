<!--
  OMGO PETS – Pet Hub: gemütliches 3D-Zimmer mit dem aktiven Haustier, Bedürfnissen, Füttern, Spielen,
  Garderobe, Cases, Inventar und Haustier-Auswahl.

  Aufbau:
    shared/    Daten ohne Vue/three.js: Tierarten, Gegenstände/Cases, Bedürfnisse, Spielkonstanten
    meta/      Pet-State (Pinia) – arbeitet für Credits, Cases und Inventar mit dem gemeinsamen ArcadeStore
    render/    Voxel-Modelle (Axolotl + parametrische Tiere), Cosmetics, Partikel, prozedurale Animation
    behavior/  Verhaltenslogik (Zustandsautomat, gewichtete Entscheidungen, Cooldowns)
    client/    Szenen (Hub-Zimmer, Controller), Laute, Vorschaubilder
    ui/        Vue-Oberfläche des Hubs
-->
<script setup>
import { ref, shallowRef, computed, watch, provide, onMounted, onBeforeUnmount } from 'vue'
import '../../core/fonts.js'
import './ui/pets.css'
import { usePetsStore } from './meta/petStore.js'
import { createHubScene } from './client/hubScene.js'
import { disposeThumbs } from './client/thumbs.js'
import { playSound } from './client/audio.js'
import { bondLevel, MOOD_LABELS } from './shared/needs.js'
import { CATCH_GAME } from './shared/game.js'
import FeedPanel from './ui/FeedPanel.vue'
import PlayPanel from './ui/PlayPanel.vue'
import WardrobePanel from './ui/WardrobePanel.vue'
import ShopPanel from './ui/ShopPanel.vue'
import InventoryPanel from './ui/InventoryPanel.vue'
import PetsPanel from './ui/PetsPanel.vue'
import HubSettings from './ui/HubSettings.vue'
import CaseOpening from './ui/CaseOpening.vue'

const emit = defineEmits(['exit'])
const store = usePetsStore()
store.reconcile()
store.tick()

const canvasRef = ref(null)
const hub = shallowRef(null)
const mode = ref(null)
provide('petsHub', hub)
provide('petsMode', mode)

const panel = ref(null)
const opening = ref(null)
const toast = ref('')
const catchHud = ref(null) // { left, caught }
const adoptName = ref('Axel')

const PANELS = {
  feed: { title: 'Füttern', icon: 'mdi-food-drumstick', comp: FeedPanel },
  play: { title: 'Spielen', icon: 'mdi-tennis-ball', comp: PlayPanel },
  wardrobe: { title: 'Garderobe', icon: 'mdi-hanger', comp: WardrobePanel },
  shop: { title: 'Cases', icon: 'mdi-treasure-chest', comp: ShopPanel },
  inventory: { title: 'Inventar', icon: 'mdi-bag-personal', comp: InventoryPanel },
  pets: { title: 'Haustiere', icon: 'mdi-paw', comp: PetsPanel },
  settings: { title: 'Einstellungen', icon: 'mdi-cog', comp: HubSettings },
}

const pet = computed(() => store.active)
const bond = computed(() => bondLevel(pet.value?.bond ?? 0))
const volume = computed(() => (store.settings.hub.sound ? store.settings.hub.volume : 0))
const NEEDS = [
  { k: 'hunger', label: 'Hunger', icon: 'mdi-food-drumstick', color: '#ff9f43' },
  { k: 'happiness', label: 'Laune', icon: 'mdi-emoticon-happy', color: '#ff8fb3' },
  { k: 'energy', label: 'Energie', icon: 'mdi-lightning-bolt', color: '#7ac8ff' },
]

function showToast(text) {
  toast.value = text
  clearTimeout(showToast.t)
  showToast.t = setTimeout(() => (toast.value = ''), 2800)
}

function onHubEvent(type, data) {
  switch (type) {
    case 'mode':
      mode.value = data.mode
      if (data.mode !== 'catch') catchHud.value = null
      if (data.mode === 'ball') showToast('Klicke auf den Boden, um den Ball zu werfen.')
      if (data.mode === 'chase') showToast('Lauf weg! Dein Tier jagt jetzt den Mauszeiger.')
      break
    case 'catchTick':
      catchHud.value = { left: Math.ceil(data.left), caught: data.caught }
      break
    case 'treatCaught':
      playSound('coin', {}, volume.value * 0.7)
      break
    case 'catchEnd':
      showToast(`${data.caught} Leckerli gefangen!${data.credits ? ` +${data.credits} Credits` : data.capped ? ' (Tageslimit für Credits erreicht)' : ''}`)
      break
    case 'chaseCatch':
      showToast(`Gefangen! (${data.count})`)
      break
    case 'chaseEnd':
      showToast(`Fangen beendet – ${data.count}× erwischt.`)
      break
    case 'fed':
      if (data.res.ok) showToast(`${pet.value?.name} hat ${data.food.name} gegessen${data.res.wasHungry ? ' – endlich satt!' : '.'}`)
      else showToast(data.res.error)
      break
    default:
      break
  }
}

function buildScene() {
  hub.value?.dispose()
  hub.value = createHubScene({
    canvas: canvasRef.value,
    store,
    options: () => ({ volume: volume.value, quality: store.settings.hub.quality }),
    onEvent: onHubEvent,
  })
  if (store.greeting && store.adopted) {
    store.greeting = false
    hub.value.pet.brain.greet()
  }
}

function adopt() {
  store.adopt(adoptName.value, { desktop: false })
  hub.value?.pet.sync()
  hub.value?.pet.brain.greet()
  playSound('greet', { pitch: 1.25 }, volume.value)
  showToast(`Willkommen zu Hause, ${store.active.name}!`)
}

function openPanel(id) {
  if (panel.value === id) return (panel.value = null)
  if (mode.value) hub.value?.setMode(null)
  panel.value = id
}

function onOpening(o) {
  playSound('buy', {}, volume.value)
  opening.value = o
}
function closeOpening() {
  opening.value = null
}
function again() {
  const c = opening.value.caseDef
  opening.value = null
  requestAnimationFrame(() => {
    const res = store.openCase(c.id)
    if (!res.ok) return showToast(res.error)
    onOpening({ caseDef: c, result: res })
  })
}

function onKey(e) {
  if (e.code !== 'Escape') return
  if (opening.value) return
  if (mode.value) hub.value?.setMode(null)
  else if (panel.value) panel.value = null
  else return
  e.stopPropagation()
}

watch(() => [store.activeId, store.activeLook], () => panel.value !== 'wardrobe' && hub.value?.pet.sync(), { deep: true })
watch(() => store.activeId, () => hub.value?.pet.sync())
watch(() => store.settings.hub.quality, buildScene)

onMounted(() => {
  buildScene()
  window.addEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  clearTimeout(showToast.t)
  hub.value?.dispose()
  hub.value = null
  disposeThumbs()
})
</script>

<template>
  <v-theme-provider theme="omgDark">
    <div class="pets">
    <canvas ref="canvasRef" class="pets__canvas" />

    <!-- Adoption beim ersten Start -->
    <div v-if="!store.adopted" class="adopt">
      <div class="adopt__card p-card">
        <div class="p-title">OMGO PETS</div>
        <h2>Ein kleines Axolotl sucht ein Zuhause!</h2>
        <p class="p-muted">
          Es ist neugierig, verspielt und tiefenentspannt – ganz ohne Stress: Es wird höchstens mal hungrig oder müde und freut sich immer, wenn du zurückkommst.
        </p>
        <v-text-field v-model="adoptName" label="Wie soll es heißen?" variant="outlined" density="comfortable" maxlength="18" hide-details @keydown.enter="adopt" />
        <v-btn color="primary" size="large" block prepend-icon="mdi-heart" :disabled="!adoptName.trim()" @click="adopt">Adoptieren (kostenlos)</v-btn>
      </div>
    </div>

    <template v-else>
      <!-- Kopfzeile -->
      <header class="hud-top">
        <v-btn size="small" variant="tonal" prepend-icon="mdi-arrow-left" @click="emit('exit')">Arcade</v-btn>
        <span class="p-title">OMGO PETS</span>
        <v-spacer />
        <span class="p-credits" title="Gemeinsame Credits aller Arcade-Spiele"><v-icon size="15">mdi-hexagon-multiple-outline</v-icon>{{ store.arcade.credits }}</span>
      </header>

      <!-- Bedürfnisse -->
      <section v-if="pet" class="hud-needs p-card">
        <div class="hud-needs__name">
          <strong>{{ pet.name }}</strong>
          <span class="p-muted">{{ store.activeSpecies.name }} {{ MOOD_LABELS[store.mood] }}</span>
        </div>
        <div v-for="n in NEEDS" :key="n.k" class="hud-need" :title="`${n.label}: ${Math.round(pet[n.k])} %`">
          <v-icon :icon="n.icon" size="15" :color="n.color" />
          <span class="hud-need__label">{{ n.label }}</span>
          <v-progress-linear :model-value="pet[n.k]" :color="n.color" height="8" rounded bg-color="rgba(255,255,255,0.12)" />
        </div>
        <div class="hud-need" :title="`Bindung: ${Math.round(pet.bond)} / 100`">
          <v-icon icon="mdi-heart-multiple" size="15" color="#7ef0c8" />
          <span class="hud-need__label">Bindung</span>
          <v-progress-linear :model-value="pet.bond" color="#7ef0c8" height="8" rounded bg-color="rgba(255,255,255,0.12)" />
        </div>
        <div class="hud-needs__bond">{{ bond.name }}<span v-if="bond.next"> · nächste Stufe bei {{ bond.next }}</span></div>
      </section>

      <!-- Minispiel-Anzeige -->
      <div v-if="catchHud" class="hud-game p-card">
        <v-icon color="#ffd166">mdi-fish</v-icon>
        <strong>{{ catchHud.caught }}</strong>
        <span class="p-muted">{{ catchHud.left }} s</span>
        <v-btn size="x-small" variant="text" @click="hub?.setMode(null)">Abbrechen</v-btn>
      </div>
      <div v-else-if="mode" class="hud-game p-card">
        <span>{{ mode === 'ball' ? 'Ball-Modus: Klick auf den Boden wirft den Ball' : 'Fangen: Dein Tier jagt den Mauszeiger' }}</span>
        <v-btn size="x-small" variant="text" @click="hub?.setMode(null)">Beenden</v-btn>
      </div>

      <!-- Aktionsleiste -->
      <nav class="hud-dock p-card">
        <button
          v-for="(p, id) in PANELS"
          :key="id"
          type="button"
          class="hud-dock__btn"
          :class="{ 'hud-dock__btn--on': panel === id }"
          @click="openPanel(id)"
        >
          <v-icon size="22">{{ p.icon }}</v-icon>
          <span>{{ p.title }}</span>
          <i v-if="id === 'feed' && pet && pet.hunger < 30" class="hud-dock__dot" />
        </button>
      </nav>

      <!-- Seitenpanel -->
      <transition name="panel">
        <aside v-if="panel" :key="panel" class="hud-panel p-card">
          <div class="hud-panel__head">
            <v-icon size="18">{{ PANELS[panel].icon }}</v-icon>
            <strong>{{ PANELS[panel].title }}</strong>
            <v-spacer />
            <v-btn icon="mdi-close" size="x-small" variant="text" aria-label="Schließen" @click="panel = null" />
          </div>
          <div class="hud-panel__body">
            <component :is="PANELS[panel].comp" @toast="showToast" @open="openPanel" @opening="onOpening" />
          </div>
        </aside>
      </transition>

      <transition name="toast">
        <div v-if="toast" class="hud-toast">{{ toast }}</div>
      </transition>

      <CaseOpening
        v-if="opening"
        :key="opening.result.item.id + Date.now()"
        :case-def="opening.caseDef"
        :result="opening.result"
        :volume="volume"
        @close="closeOpening"
        @again="again"
        @activated="(opening = null), showToast(`${store.active.name} ist jetzt dein Begleiter!`)"
      />
    </template>
    </div>
  </v-theme-provider>
</template>

<style scoped>
.adopt {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center end;
  padding: 24px 5%;
  background: linear-gradient(90deg, transparent 30%, rgb(20 14 34 / 55%));
}
.adopt__card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, 100%);
  padding: 22px;
}
.adopt__card h2 {
  margin: 0;
  font-size: 22px;
  line-height: 1.2;
}

.hud-top {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  pointer-events: none;
}
.hud-top > * {
  pointer-events: auto;
}

.hud-needs {
  position: absolute;
  top: 56px;
  left: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 230px;
  padding: 12px;
}
.hud-needs__name {
  display: flex;
  flex-direction: column;
  margin-bottom: 2px;
}
.hud-needs__name strong {
  font-size: 17px;
}
.hud-need {
  display: grid;
  grid-template-columns: 16px 58px 1fr;
  align-items: center;
  gap: 6px;
}
.hud-need__label {
  font-size: 12px;
  color: var(--p-muted);
}
.hud-needs__bond {
  font-size: 11px;
  color: var(--p-mint);
}

.hud-game {
  position: absolute;
  top: 12px;
  left: 50%;
  translate: -50% 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  font-size: 13px;
}
.hud-game strong {
  font-family: var(--p-pixel);
  font-size: 14px;
  color: var(--p-gold);
}

.hud-dock {
  position: absolute;
  bottom: 12px;
  left: 50%;
  translate: -50% 0;
  display: flex;
  gap: 2px;
  padding: 6px;
  max-width: calc(100% - 24px);
  overflow-x: auto;
}
.hud-dock__btn {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 70px;
  padding: 6px 8px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: var(--p-muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.hud-dock__btn:hover {
  background: rgb(255 255 255 / 7%);
  color: var(--p-text);
}
.hud-dock__btn--on {
  background: rgb(255 143 179 / 18%);
  color: var(--p-text);
}
.hud-dock__dot {
  position: absolute;
  top: 5px;
  right: 18px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--p-orange);
  box-shadow: 0 0 8px var(--p-orange);
}

.hud-panel {
  position: absolute;
  top: 56px;
  right: 12px;
  bottom: 86px;
  display: flex;
  flex-direction: column;
  width: min(440px, calc(100% - 270px));
  min-width: 300px;
}
.hud-panel__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--p-line);
}
.hud-panel__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px;
}

.hud-toast {
  position: absolute;
  bottom: 96px;
  left: 50%;
  translate: -50% 0;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgb(20 14 34 / 88%);
  border: 1px solid var(--p-line);
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}

.panel-enter-active,
.panel-leave-active {
  transition: opacity 0.18s, translate 0.18s;
}
.panel-enter-from,
.panel-leave-to {
  opacity: 0;
  translate: 16px 0;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s, translate 0.2s;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  translate: -50% 8px;
}

@container (max-width: 760px) {
  .hud-needs {
    width: 190px;
  }
  .hud-panel {
    left: 12px;
    width: auto;
    min-width: 0;
    top: auto;
    height: 55%;
  }
  .hud-dock__btn {
    min-width: 54px;
    font-size: 9px;
  }
}
</style>
