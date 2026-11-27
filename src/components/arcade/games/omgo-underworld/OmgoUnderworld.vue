<!--
  OMGO UNDERWORLD – isometrisches Micro-Voxel-Open-World-Crime-Spiel im OMGO Arcade (Singleplayer).

  Aufbau:
    shared/   Spiellogik ohne Vue/three.js (Node-testbar): Konfiguration, Bezirke, deterministische Stadtgenerierung
              (cityGen + lots), Kollision, Fußgänger-Bewegung, Fahrzeug-Adapter auf den Rig von OMGO RACING,
              Spielstand (versioniert, Migrationen), Meilensteine (Arcade-Credits)
    voxel/    Brush (rastergebundener Quader-Emitter für Architektur), Fassaden-Bausteine, Gebäudetypen, Boden,
              Pixelschrift, Chunk-Mesh (LOD 0/1)
    assets/   VoxelModels in Detailstufe 2: Figur (Rig), Fahrzeuge (Profil-Voxelisierung, Lack per Palettentausch),
              Props und Vegetation
    render/   three.js: Worker-Pool + Geometrie-Cache, PBR-Voxel-Materialien (Durchblick, Nässe, Fensterlicht),
              Licht/Tageszeit, Nachbearbeitung, Chunk-Streaming, Instancing, Qualitätsstufen
    client/   Engine (Schleife mit mehreren Takten), Kamera, Eingaben, Figur-/Fahrzeugdarstellung, Spielfiguren-
              Logik (Ein-/Aussteigen), Audio, Stadtkarte
    meta/     Pinia-Store (Spielstand in IndexedDB mit Sicherung, Einstellungen, HUD) + Anbindung an den ArcadeStore
    ui/       Vue-Oberfläche: Titel, HUD mit Minimap, Karte, Pause, Einstellungen, Steuerung

  Wesentliche Entscheidungen:
    • Voxelraster 1/16 m (Architektur) mit Detailstufe 1/32 m (Figuren, Autos, Kleinkram) und 1/8 m (Baumkronen) –
      alle Raster deckungsgleich, Props nur in Vierteldrehungen.
    • Gebäude sind keine dichten Volumen, sondern rastergebundene Quader (Brush): gleiche Geometrie wie ein
      gemeshtes Voxelvolumen, aber Kosten nur je Detail. Voxel-Fasen/-Nuancen entstehen im Shader aus aVox.
    • Ein Chunk = ein Block (64 m). Meshes im Worker, LOD 0 nah / LOD 1 fern, je Block und Material ein Draw Call;
      wiederholte Objekte instanziert.
    • Fahrzeuge fahren mit integrateRig() aus OMGO RACING (cannon-es RaycastVehicle); OMGO RACING selbst bleibt
      unverändert (nur der Export kam hinzu).
    • Arcade-Credits ausschließlich über einmalige Meilensteine (meta/store.js grantOnce), nie Ingame-Dollar-Umtausch.
    • Belebte Stadt (Milestone 2): Verkehr kinematisch auf Fahrspuren mit Ampelphasen (shared/roads.js, traffic.js),
      nur das gefahrene Auto nutzt den Rig. Passanten als Zustandsautomat auf Gehwegringen (shared/crowd.js),
      gezeichnet GPU-animiert und instanziert (render/crowd.js: ein Draw Call je Outfit). Beides nur im Umkreis
      des Spielers, Dichte nach Bezirk, Uhrzeit, Wetter und Qualitätsstufe.
    • Wetter: deterministischer Tagesplan (shared/weather.js), Regen/Spritzer im Shader (render/rain.js), Nässe und
      Pfützen über die Materialien, Gewitter mit Blitz und Donner.
    • Innenräume sind eigene Bühnen abseits der Stadt (client/interiors.js); Wände zur Kamera werden ausgeblendet.
    • Unterwelt (Milestone 3): reine Logik in shared/ (items, inventory, economy, production, weapons, wanted,
      police, missions), verbunden über client/crime.js (Zeugen, Fahndung, Handel, Überfall) mit client/combat.js
      (Zielen, Schießen, Nahkampf) und client/missions.js. Polizei/Gangster: Zustandsautomaten, Streifenwagen
      kinematisch über das Straßenraster, Spawns nur außerhalb des Bildes; Einheiten GPU-instanziert wie die
      Passanten. Straftaten zählen nur mit Zeugen; Festnahme kostet Geld und illegale Ware, nie den Spielstand.
    • Gang-Imperium (Milestone 4): reine Logik in shared/ (territories: 5 × 5 Gebiete mit Einfluss je Gang, gangs:
      eigene Gang + vier KI-Gangs + Diplomatie, crew: Mitarbeiter mit Rollen/Attributen/Lohn/Moral/Loyalität,
      empire: Hintergrund-Simulation in Spielstunden, rivalAi: KI-Gangs, operations: Einsätze und Gebietskämpfe,
      gangUnits: KI bewaffneter Gruppen gegeneinander). client/gangWorld.js zeigt dieselben Zustände als echte NPCs
      (Dealer an ihrer Ecke, Begleitschutz, Producer im Apartment, Posten der KI-Gangs) und trägt Kämpfe in
      Spielernähe sichtbar aus – weit weg rechnet die Simulation mit denselben Mitgliedern und Verlusten.
    • Empire Expansion (Milestone 5): Immobilien aus echten Gebäuden der Stadt (shared/properties.js: kaufen,
      mieten, ausbauen, Lager/Linien/Plätze/Sicherheit/Entdeckungsrisiko), Hauptquartier mit Ausbauten (hq.js,
      Leuchtschild render/hqBanner.js, freie Leute vor der Tür), Produktionsstätten mit mehreren Linien, Razzien und
      Bestechung (empire.js), Marktereignisse (market.js), Garage/Händler/Tuning/Lack/neue Fahrzeugtypen (garage.js,
      vehicles.js), Banküberfall in Phasen (heists.js, client/heist.js, Innenraum „bank“), weitere Missionsarten
      (missionsExtra.js: Schutzgeld, Sabotage, Lieutenant, Eskorte, Konvoi, Großbestellung), Smartphone mit Apps.
    • Feinschliff (Milestone 6): Umfall-/Nachlade-/Treffer-Animationen, Polizei bekämpft eingreifende Gangmitglieder,
      Suchradius auf der Minimap, Club-Bässe und Herzschlag, Balancing per Langzeitsimulation (Regressionstest),
      Fehlerfänger im Spielablauf (Meldung statt stillem Hänger).
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import '../../core/fonts.js'
import './ui/underworld.css'
import { useUnderworldStore } from './meta/store.js'
import { createEngine } from './client/engine.js'
import { AUTOSAVE_SECONDS } from './shared/config.js'
import TitleScreen from './ui/TitleScreen.vue'
import Hud from './ui/Hud.vue'
import WorldMap from './ui/WorldMap.vue'
import PauseMenu from './ui/PauseMenu.vue'
import ModalPanel from './ui/ModalPanel.vue'
import { padNavigate, padPrimary } from './ui/padNav.js'

const emit = defineEmits(['exit'])
const store = useUnderworldStore()
const canvasRef = ref(null)
const engine = shallowRef(null)
const loading = ref({ phase: 'Die Stadt erwacht', done: 0, total: 1, ready: false, error: null })
const map = shallowRef(null)
const banner = ref(null)
const stats = ref(null)
const fade = ref(false)
const place = ref(null)
const hurt = ref(0)
const crime = ref(null)
let crimeTimer = 0
let fadeTimer = 0
let hurtTimer = 0
let bannerTimer = 0
let saveTimer = 0
let autosaveT = 0
let leaving = false

const progress = computed(() =>
  Math.round((loading.value.done / Math.max(1, loading.value.total)) * 100),
)
const playing = computed(() => store.ui.screen === 'play')
// Hintergrundmusik leiser, solange gespielt wird (Geräusche sind hier wichtig)
useMusicDuck(() => store.ui.screen === 'play')

function onEngineEvent(type, data) {
  switch (type) {
    case 'progress':
      loading.value = { ...loading.value, ...data }
      break
    case 'ready':
      loading.value = { ...loading.value, ready: true }
      engine.value?.applySettings()
      break
    case 'error':
      loading.value = { ...loading.value, error: String(data?.message ?? data) }
      break
    case 'map':
      map.value = data
      break
    case 'hud':
      Object.assign(store.hud, data)
      break
    case 'district':
      banner.value = data
      clearTimeout(bannerTimer)
      bannerTimer = setTimeout(() => (banner.value = null), 3200)
      break
    case 'toast':
      store.toast(data.text, data.kind)
      break
    case 'stats':
      stats.value = data
      break
    case 'escape':
      onEscape()
      break
    case 'toggleMap':
      if (playing.value && !store.ui.paused) store.ui.map = !store.ui.map
      break
    case 'toggleDebug':
      store.updateSettings({ debug: !store.settings.debug })
      break
    case 'interior':
      // kurzes Abblenden beim Betreten/Verlassen
      fade.value = true
      clearTimeout(fadeTimer)
      fadeTimer = setTimeout(() => (fade.value = false), 280)
      place.value = data?.name ?? null
      break
    case 'spot':
      store.ui.modal = ['shop', 'sleep', 'pawn', 'mixer', 'packer'].includes(data.action)
        ? data.action
        : null
      store.ui.modalData = { name: place.value }
      break
    case 'modal':
      if (!store.ui.modal) {
        store.ui.modal = data.kind
        store.ui.modalData = data
        engine.value?.playSound('ui')
      }
      break
    case 'crime':
      crime.value = data
      clearTimeout(crimeTimer)
      crimeTimer = setTimeout(() => (crime.value = null), 2600)
      break
    case 'mission':
      if (data.done)
        store.toast(
          `Auftrag erledigt: ${data.title} · +$${data.reward.toLocaleString('de-DE')} · Ruf +${data.rep}`,
          'success',
        )
      else store.toast(`${data.title}: ${data.fail}`, 'warn')
      saveNow()
      break
    case 'saveNow':
      saveNow()
      break
    case 'busted':
      store.ui.modal = 'busted'
      store.ui.modalData = data
      saveNow()
      break
    case 'damage':
      hurt.value = Math.min(1, 0.35 + data.amount / 60)
      clearTimeout(hurtTimer)
      hurtTimer = setTimeout(() => (hurt.value = 0), 450)
      break
    case 'ko':
      store.ui.modal = 'ko'
      store.ui.modalData = { fee: data.fee, goods: data.goods }
      saveNow()
      break
    case 'pad':
      onPad(data.action)
      break
  }
}

/** Controller in Menüs (Titel, Pause, Karte): Navigation, Bestätigen, Zurück */
const rootRef = ref(null)
function onPad(action) {
  const root = rootRef.value
  if (!root) return
  if (store.ui.modal && (action === 'back' || action === 'start')) return closeModal()
  if (action === 'back' || action === 'select') {
    if (store.ui.map) store.ui.map = false
    else if (store.ui.paused && action === 'back') resume()
    return
  }
  if (action === 'start') {
    if (store.ui.map) store.ui.map = false
    else if (store.ui.paused) resume()
    else if (store.ui.screen === 'title') padPrimary(root)
    return
  }
  if (padNavigate(root, action) && action !== 'accept') engine.value?.playSound('ui')
}

function closeModal() {
  store.ui.modal = null
  store.ui.modalData = null
  engine.value?.playSound('uiBack')
}
function onSlept(minutes) {
  closeModal()
  fade.value = true
  setTimeout(() => (fade.value = false), 700)
  const h = Math.floor(minutes / 60)
  store.toast(`Guten Morgen – ${h} Stunden geschlafen. Spiel gespeichert.`, 'success')
  saveNow()
}

async function saveNow(manual = false) {
  engine.value?.writeState()
  const ok = await store.persist({ manual })
  if (ok && manual) engine.value?.playSound('save')
}

function onEscape() {
  if (!playing.value) return
  if (store.ui.modal) return closeModal()
  if (store.ui.map) return (store.ui.map = false)
  if (store.ui.paused) return resume()
  pause()
}
function pause() {
  store.ui.paused = true
  engine.value?.playSound('ui')
  saveNow()
}
function resume() {
  store.ui.paused = false
  engine.value?.playSound('uiBack')
}

function startPlay() {
  store.ui.screen = 'play'
  store.ui.paused = false
  store.ui.map = false
  engine.value?.setMode('play')
  engine.value?.resumeAudio()
}
function continueGame() {
  startPlay()
}
function newGame() {
  store.newGame()
  engine.value?.reload()
  startPlay()
  saveNow()
  store.toast(
    'Willkommen in der Stadt. $500 in der Tasche – H öffnet dein Handy, dort warten die ersten Aufträge.',
    'info',
  )
}
async function toTitle() {
  await saveNow()
  store.ui.paused = false
  store.ui.map = false
  store.ui.screen = 'title'
  engine.value?.setMode('title')
}
async function exitArcade() {
  if (leaving) return
  leaving = true
  if (store.ui.screen === 'play') await saveNow()
  store.recordSession()
  emit('exit')
}

function onVisibility() {
  if (document.hidden && playing.value) saveNow()
}

onMounted(async () => {
  store.ui.screen = 'boot'
  await store.init()
  if (leaving || !canvasRef.value) return
  engine.value = createEngine({ canvas: canvasRef.value, store, onEvent: onEngineEvent })
  // Nur in der Entwicklung: Zugriff für Laufzeittests (Playwright)
  if (import.meta.env.DEV) globalThis.__underworld = engine.value
  saveTimer = setInterval(() => {
    if (playing.value && !store.ui.paused && loading.value.ready) {
      if (++autosaveT >= AUTOSAVE_SECONDS) {
        autosaveT = 0
        saveNow()
      }
    }
  }, 1000)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  clearInterval(saveTimer)
  clearTimeout(bannerTimer)
  clearTimeout(crimeTimer)
  document.removeEventListener('visibilitychange', onVisibility)
  if (engine.value) {
    // Schließen des Automaten ohne Menü: Stand sichern (asynchron, ohne auf die Datenbank zu warten)
    if (store.ui.screen === 'play' && !leaving) {
      engine.value.writeState()
      store.persist()
      store.recordSession()
    }
    engine.value.dispose()
    engine.value = null
    if (import.meta.env.DEV) delete globalThis.__underworld
  }
  store.ui.screen = 'boot'
})

const statsText = computed(() => {
  const s = stats.value
  if (!s) return ''
  return [
    `FPS        ${s.fps.toFixed(0)}  (${s.ms.toFixed(1)} ms CPU)`,
    `Draw Calls ${s.calls}`,
    `Dreiecke   ${(s.triangles / 1000).toFixed(0)} k`,
    `Geometrien ${s.geometries}`,
    `Chunks     ${s.chunks.lod0} nah · ${s.chunks.lod1} fern · ${s.chunks.pending} laden`,
    `Vierecke   ${(s.chunks.quads / 1000).toFixed(0)} k (Blöcke)`,
    `Props      ${s.props}`,
    `Lichter    ${s.lights}`,
    `NPCs aktiv ${s.npcs}  (davon ${s.units} bewaffnet)`,
    `Polizei    ${s.police} Wagen`,
    `Worker     ${s.queue} Aufträge`,
    `Qualität   ${s.quality}`,
  ].join('\n')
})
</script>

<template>
  <div ref="rootRef" class="uw">
    <canvas ref="canvasRef" class="uw__canvas" tabindex="0" />

    <Transition name="uw-fade">
      <div v-if="!loading.ready && !loading.error" class="uw-loading">
        <div class="uw-loading__box">
          <div class="uw-logo" style="text-align: center">
            <div class="uw-logo__small">OMGO</div>
            <div class="uw-logo__big" style="font-size: 54px">UNDERWORLD</div>
          </div>
          <div class="uw-loading__bar"><span :style="{ width: `${progress}%` }" /></div>
          <div class="uw-label">{{ loading.phase }} · {{ progress }} %</div>
        </div>
      </div>
    </Transition>

    <div v-if="loading.error" class="uw-error">
      <div>
        <div class="uw-logo__small">FEHLER</div>
        <p style="margin: 16px 0">OMGO UNDERWORLD konnte nicht gestartet werden.</p>
        <p class="uw-label" style="max-width: 520px">{{ loading.error }}</p>
        <button class="uw-btn" style="width: auto; margin: 20px auto 0" @click="exitArcade">
          Zurück zum Arcade
        </button>
      </div>
    </div>

    <template v-if="loading.ready">
      <Transition name="uw-fade">
        <TitleScreen
          v-if="store.ui.screen === 'title'"
          @continue="continueGame"
          @new="newGame"
          @exit="exitArcade"
          @settings="engine?.applySettings()"
        />
      </Transition>

      <template v-if="playing">
        <Hud :map="map" />
        <div
          class="uw-vignette"
          :style="{
            opacity: Math.max(hurt, store.hud.health < 30 ? (30 - store.hud.health) / 45 : 0),
          }"
        />
        <ModalPanel v-if="store.ui.modal" :engine="engine" @close="closeModal" @slept="onSlept" />
        <Transition name="uw-fade">
          <div v-if="crime" class="uw-crime"><i class="mdi mdi-alert" /> {{ crime.name }}</div>
        </Transition>
        <Transition name="uw-banner">
          <div v-if="banner" :key="banner.id" class="uw-banner">
            <b>{{ banner.name }}</b>
            <span>{{ banner.desc }}</span>
          </div>
        </Transition>
        <WorldMap v-if="store.ui.map && map" :map="map" @close="store.ui.map = false" />
        <PauseMenu
          v-if="store.ui.paused"
          @resume="resume"
          @save="saveNow(true)"
          @title="toTitle"
          @exit="exitArcade"
          @settings="engine?.applySettings()"
        />
      </template>

      <div v-if="store.settings.debug && stats" class="uw-panel uw-debug">{{ statsText }}</div>
    </template>

    <div class="uw-blackout" :class="{ on: fade }" />
    <div class="uw-toasts">
      <TransitionGroup name="uw-fade">
        <div
          v-for="t in store.toasts"
          :key="t.id"
          class="uw-panel uw-toast"
          :class="`uw-toast--${t.kind}`"
        >
          {{ t.text }}
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>
