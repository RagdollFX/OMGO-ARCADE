<!--
  OMG Arcade: Spielauswahl im Stil eines alten Arcade-Automaten, geöffnet über "Bored?" im Header.
  Rahmen wie die übrigen Dialoge der App (v-card mit Titelzeile), darin ein Bildschirm im Arcade-Look.
  Auf dem Bildschirm läuft entweder das Karussell mit den Spielen aus games.js oder das gestartete Spiel.

  Bedienung im Karussell: wischen/ziehen, Mausrad oder Pfeiltasten. Das Karussell ist eine endlose Reihe:
  nach dem letzten Spiel kommt wieder das erste, die Anordnung bleibt dabei gleich.
  Klick auf das ausgewählte Icon oder Enter startet das Spiel, Klick auf ein anderes Icon wählt es aus.

  Neben dem Automaten liegt der Handy-Button: Er hält das Handy mit der Freundesliste vor den Automaten
  (phone/PhoneRig.vue, core/social.js). Einladungen und "Beitreten" starten von dort aus ein Spiel (launchGame).
-->
<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import './core/fonts.js'
import { games } from './games'
import cabinetFrame from './cabinet-frame.webp'
import zoomPlusIcon from './zoom-plus.png'
import zoomMinusIcon from './zoom-minus.png'
import messengerIcon from './phone/messenger-icon.webp'
import musicIcon from './phone/music-icon.webp'
import burgerBase from './phone/burger/base.webp'
import burgerBarTop from './phone/burger/bar-top.webp'
import burgerBarMid from './phone/burger/bar-mid.webp'
import burgerBarBottom from './phone/burger/bar-bottom.webp'
import { useArcadeStore } from '../../stores/arcade.js'
import { account, logout, isGuest } from './core/account.js'
import AccountGate from './AccountGate.vue'
import AdminPanel from './AdminPanel.vue'
import { isAdmin } from './core/admin.js'
import PhoneRig from './phone/PhoneRig.vue'
import SynthwaveBackdrop from './SynthwaveBackdrop.vue'
import { menuMusic, toggleMenuMusic, skipMenuMusic, useMenuMusic } from './core/menuMusic.js'
import ChaseHud from './menu/ChaseHud.vue'
import { chaseGame, startChaseGame, isChaseActive } from './menu/chaseGame.js'
import {
  social,
  unreadTotal,
  incomingCall,
  myCall,
  connectSocial,
  disconnectSocial,
  setPresence,
  dismissInvite,
} from './core/social.js'

const props = defineProps({
  // Spiel direkt starten (z. B. Einladungslink zur OMGO-ARENA-Lobby) und Startparameter dafür
  initialGame: { type: String, default: null },
  launch: { type: Object, default: null },
})
const emit = defineEmits(['close'])

// Gemeinsames Credit-Konto aller Arcade-Spiele
const arcade = useArcadeStore()

// Direkt gestartetes Spiel vorne, sonst bei jedem Öffnen ein zufälliges
const requestedIndex = games.findIndex((g) => g.id === props.initialGame)
const initialIndex = requestedIndex >= 0 ? requestedIndex : Math.floor(Math.random() * games.length)
// Position im endlosen Karussell (ganzzahlig, unbegrenzt); das ausgewählte Spiel ist position mod Anzahl
const position = ref(initialIndex)
const drag = ref(0) // laufende Wischbewegung in Karten-Breiten
const dragging = ref(false)
const activeGame = shallowRef(props.initialGame ? games[initialIndex] : null)
const launchParams = shallowRef(props.launch)
const launchFor = ref(props.launch ? props.initialGame : null) // Spiel, für das launchParams gelten
const gameKey = ref(0) // hochzählen = Spiel neu starten (z. B. Einladung in eine andere Lobby)
const phoneOpen = ref(false)
const phoneApp = ref('friends') // App auf dem Handy: friends | music
const dockOpen = ref(false) // Burger-Menü unten links aufgeklappt
const dockRef = ref(null)

// Hintergrundmusik läuft durchgehend, solange der Automat offen ist (auch in den Spielen)
useMenuMusic()

function openPhone(app) {
  if (app === 'friends' && isGuest()) return // Gäste haben keinen Messenger
  phoneApp.value = app
  phoneOpen.value = true
  dockOpen.value = false
}

function onBurger() {
  if (phoneOpen.value) {
    phoneOpen.value = false
    dockOpen.value = false
  } else dockOpen.value = !dockOpen.value
}

// Burger-Button: Panel+Rahmen und die drei Striche sind einzelne Ebenen (phone/burger/*.webp, alle 256×256,
// deckungsgleich übereinander, aus PhotoCraft burger-button.psd). Die Animation Burger ↔ X läuft per CSS
// über die Klasse arcade__phone-btn--open (siehe .arcade__burger-bar).

// Klick neben das aufgeklappte Menü klappt es zu
function onDockOutside(e) {
  if (dockOpen.value && !dockRef.value?.contains(e.target)) dockOpen.value = false
}
onMounted(() => window.addEventListener('pointerdown', onDockOutside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', onDockOutside, true))

// ---------- Zoom des Automaten (− links, + rechts unter den Blitzen), im Browser gespeichert ----------
const ZOOM_KEY = 'omg-arcade:zoom'
const ZOOM_MIN = 0.8
const ZOOM_MAX = 1.6
const ZOOM_STEP = 0.1
const zoom = ref(
  (() => {
    try {
      const z = Number(localStorage.getItem(ZOOM_KEY))
      return z >= ZOOM_MIN && z <= ZOOM_MAX ? z : 1
    } catch {
      return 1
    }
  })(),
)
function setZoom(delta) {
  zoom.value = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom.value + delta)) * 10) / 10
  try {
    localStorage.setItem(ZOOM_KEY, String(zoom.value))
  } catch {
    // nur für diese Sitzung
  }
}
const scoreVersion = ref(0) // erhöht sich nach jedem Spiel, damit der Highscore neu gelesen wird
const trackRef = ref(null)

const wrap = (i) => ((i % games.length) + games.length) % games.length
const index = computed(() => wrap(position.value)) // ausgewähltes Spiel
const selected = computed(() => games[index.value])

// Sichtbare Plätze rund um die Mitte. Jeder Platz ist eine eigene Karte (key = Platz), damit beim
// Weiterdrehen keine Karte quer über den Bildschirm zurückspringt, sondern am Rand neue nachkommen.
const VISIBLE = 5
const slots = computed(() => {
  const center = position.value - drag.value
  const from = Math.floor(center) - VISIBLE
  const to = Math.ceil(center) + VISIBLE
  const list = []
  for (let slot = from; slot <= to; slot++) list.push({ slot, game: games[wrap(slot)] })
  return list
})

// ---------- Bildschirmgröße ----------
// Spiele mit minHeight werden in dieser Höhe gerendert und auf den Bildschirm verkleinert,
// wenn er niedriger ist – so passt ihre Oberfläche immer ganz hinein, ohne Scrollen.
const contentRef = ref(null)
const screenSize = ref({ width: 0, height: 0 })
let screenObserver = null

const stageStyle = computed(() => {
  const { width, height } = screenSize.value
  const minHeight = activeGame.value?.minHeight
  if (!minHeight || !height || height >= minHeight) return null
  const scale = height / minHeight
  return {
    width: `${width / scale}px`,
    height: `${minHeight}px`,
    transform: `scale(${scale})`,
  }
})

const highscore = computed(() => {
  scoreVersion.value // Abhängigkeit für die Neuberechnung
  const game = selected.value
  if (game.comingSoon) return '------'
  // Ein Fehler beim Lesen darf nie das Rendern der Spielauswahl abbrechen – sonst reagiert das Karussell
  // auf diesem Spiel nicht mehr (Scrollen bleibt hängen, "zurück zum Arcade" zeigt nichts an).
  let score = 0
  try {
    score = Number(game.highscore()) || 0
  } catch (error) {
    console.error(`Highscore von ${game.id} konnte nicht gelesen werden`, error)
  }
  return `${String(score).padStart(6, '0')} ${game.unit}`
})

function select(slot) {
  position.value = slot
}

function startSelected() {
  if (selected.value.comingSoon || !account.user) return
  activeGame.value = selected.value
}

function exitGame() {
  activeGame.value = null
  launchParams.value = null
  launchFor.value = null
  scoreVersion.value++
}

/** Spiel aus der Freundesliste starten (Einladung annehmen, Freund beitreten), optional direkt in eine Lobby. */
function launchGame(gameId, lobby = null) {
  const i = games.findIndex((g) => g.id === gameId)
  const game = games[i]
  if (!game || game.comingSoon || !account.user) return
  phoneOpen.value = false
  position.value += (((i - index.value) % games.length) + games.length) % games.length // Karussell mitdrehen
  launchParams.value = lobby ? { lobby } : null
  launchFor.value = lobby ? game.id : null
  activeGame.value = game
  gameKey.value++
}

function acceptInvite(inv) {
  dismissInvite(inv.key)
  launchGame(inv.game, inv.lobby)
}

const gameTitle = (id) => games.find((g) => g.id === id)?.title ?? id

// Freunde sehen, was gerade läuft (Racing/Warfare melden zusätzlich ihren Lobby-Code)
watch(
  () => (account.user ? (activeGame.value?.id ?? null) : null),
  (id) => setPresence(id),
  { immediate: true },
)

// Eingehender Anruf: Handy kommt von selbst hoch
watch(
  () => incomingCall.value?.id,
  (id) => {
    if (id) openPhone('friends')
  },
)

// Ein Spiel will das Handy (z. B. "Freunde einladen" in der Lobby)
watch(
  () => social.phoneRequest,
  () => openPhone('friends'),
)

// Lage einer Karte relativ zur Mitte, für Position, Drehung und Tiefe im CSS
function cardStyle(slot) {
  const offset = slot - position.value + drag.value
  return {
    '--offset': offset,
    '--abs': Math.abs(offset),
    zIndex: 100 - Math.round(Math.abs(offset) * 10),
  }
}

// ---------- Wischen und Ziehen ----------
let startX = 0
let moved = false

// Abstand zwischen zwei Karten in px, muss zu --spacing im CSS passen
const spacing = () => Math.min(240, Math.max(100, (trackRef.value?.clientWidth ?? 800) * 0.26))

function onPointerDown(event) {
  if (event.button !== 0) return
  dragging.value = true
  moved = false
  startX = event.clientX
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(event) {
  const dx = event.clientX - startX
  if (Math.abs(dx) > 8) moved = true
  drag.value = dx / spacing()
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  select(Math.round(position.value - drag.value))
  drag.value = 0
  dragging.value = false
}

// Klick auf eine Karte: ausgewählte startet, andere wird ausgewählt. Nach dem Wischen kein Klick.
function onCardClick(slot) {
  if (moved) return
  if (slot === position.value) startSelected()
  else select(slot)
}

let wheelLock = 0
function onWheel(event) {
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  if (Math.abs(delta) < 20 || Date.now() < wheelLock) return
  wheelLock = Date.now() + 280
  select(position.value + Math.sign(delta))
}

// ---------- Admin-Panel (nur Admin-Accounts, F9 – auch im Spiel) ----------
const adminOpen = ref(false)
function onAdminKey(event) {
  if (event.code !== 'F9' || !isAdmin()) return
  event.preventDefault()
  event.stopImmediatePropagation()
  adminOpen.value = !adminOpen.value
}

// ---------- Tastatur (nur im Karussell, im Spiel steuert das Spiel) ----------
function onKeyDown(event) {
  if (adminOpen.value) return
  if (activeGame.value || !account.user || phoneOpen.value || isChaseActive()) return // im INPUT TEST steuert das Spiel
  if (event.code === 'ArrowLeft') select(position.value - 1)
  else if (event.code === 'ArrowRight') select(position.value + 1)
  else if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault()
    startSelected()
  } else return
}

onMounted(() => {
  // Hintergrund neben dem Automaten (Dialog-Container, s. .arcade-dialog im globalen CSS)
  document.documentElement.style.setProperty('--arcade-backdrop', `url("${cabinetFrame}")`)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keydown', onAdminKey, true)
  if (account.user) connectSocial()
  screenObserver = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    screenSize.value = { width, height }
  })
  screenObserver.observe(contentRef.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keydown', onAdminKey, true)
  if (account.user) disconnectSocial()
  screenObserver?.disconnect()
  onPointerUp()
})
</script>

<template>
  <div class="arcade" role="dialog" aria-label="OMGO-Arcade" :style="{ '--zoom': zoom }">
    <!-- Bildschirm: liegt hinter dem Automaten-Rahmen, genau im durchsichtigen Ausschnitt -->
    <div class="arcade__screen" :class="{ 'arcade__screen--game': activeGame && account.user }">
      <!-- Sichtbarer Bereich: die Blende hat runde Ecken -->
      <div ref="contentRef" class="arcade__content">
        <!-- Ohne Account kein Spiel: Fortschritt liegt auf dem Server -->
        <AccountGate v-if="!account.user" />

        <div v-else-if="activeGame" class="arcade__stage" :style="stageStyle">
          <component
            :is="activeGame.component"
            :key="gameKey"
            v-bind="launchParams && activeGame.id === launchFor ? { launch: launchParams } : {}"
            @exit="exitGame"
          />
        </div>

        <div v-else class="arcade__select" :class="{ 'arcade__select--game': chaseGame.mode !== 'menu' }">
          <SynthwaveBackdrop />
          <!-- Minispiel INPUT TEST: Menü ausgeblendet, HUD darüber -->
          <ChaseHud />

          <div class="arcade__topline">
            <span>SELECT GAME</span>
            <span class="arcade__player">
              <span
                :title="
                  account.syncError ?? (isGuest() ? 'Gast: Fortschritt wird nur in diesem Browser gespeichert' : 'Fortschritt wird auf dem Server gespeichert')
                "
              >
                <span v-if="account.syncError" class="arcade__sync-error">⚠ </span>P1: {{ account.user.username }}
              </span>
              <button type="button" class="arcade__logout" @click="logout">{{ isGuest() ? 'LOGIN' : 'LOGOUT' }}</button>
              <span class="arcade__player-ctrl" role="group" aria-label="Menümusik">
                <button
                  :disabled="menuMusic.trackCount < 2"
                  type="button"
                  class="arcade__logout arcade__music arcade__music-skip"
                  title="Vorheriger Song"
                  aria-label="Vorheriger Song"
                  @click="skipMenuMusic(-1)"
                >
                  <v-icon icon="mdi-chevron-left" size="12" />
                </button>
                <button
                  type="button"
                  class="arcade__logout arcade__music"
                  :class="{ 'arcade__music--off': !menuMusic.enabled }"
                  :aria-pressed="!menuMusic.enabled"
                  :title="`${menuMusic.enabled ? 'Pause' : 'Abspielen'}${menuMusic.title ? ` · ${menuMusic.title}` : ''}`"
                  @click="toggleMenuMusic"
                >
                  <v-icon :icon="menuMusic.enabled ? 'mdi-pause' : 'mdi-play'" size="10" />
                  MUSIC
                </button>
                <button
                  :disabled="menuMusic.trackCount < 2"
                  type="button"
                  class="arcade__logout arcade__music arcade__music-skip"
                  title="Nächster Song"
                  aria-label="Nächster Song"
                  @click="skipMenuMusic(1)"
                >
                  <v-icon icon="mdi-chevron-right" size="12" />
                </button>
              </span>
              <button type="button" class="arcade__logout arcade__music" title="Flucht vor der Polizei – mit Tastatur oder Controller" @click="startChaseGame">
                <v-icon icon="mdi-gamepad-variant" size="10" />
                INPUT TEST
              </button>
            </span>
            <span :aria-label="`${arcade.credits} Credits`">CREDITS: {{ arcade.credits }}</span>
          </div>

          <!-- Karussell -->
          <div
            ref="trackRef"
            class="arcade__track"
            :class="{ 'arcade__track--dragging': dragging }"
            role="listbox"
            aria-label="Spiele"
            @pointerdown="onPointerDown"
            @wheel.prevent="onWheel"
          >
            <button
              v-for="{ slot, game } in slots"
              :key="slot"
              type="button"
              class="arcade__card"
              :class="{
                'arcade__card--selected': slot === position,
                'arcade__card--soon': game.comingSoon,
              }"
              :style="cardStyle(slot)"
              role="option"
              :aria-selected="slot === position"
              :aria-label="game.title"
              @click="onCardClick(slot)"
            >
              <img v-if="game.icon" :src="game.icon" :alt="game.title" draggable="false" />
              <span v-else class="arcade__soon">
                <span class="arcade__soon-mark">?</span>
                <span>COMING<br />SOON</span>
              </span>
            </button>
          </div>

          <!-- Infos zum ausgewählten Spiel -->
          <div class="arcade__info">
            <div class="arcade__title">{{ selected.title }}</div>
            <div class="arcade__score">
              <span class="arcade__score-label">HIGHSCORE</span>
              <span class="arcade__score-value">{{ highscore }}</span>
            </div>
            <div class="arcade__press" :class="{ 'arcade__press--off': selected.comingSoon }">
              {{ selected.comingSoon ? 'NOT AVAILABLE' : 'PRESS START' }}
            </div>
          </div>

          <div class="arcade__dots" aria-hidden="true">
            <span
              v-for="(game, i) in games"
              :key="game.id"
              :class="{ 'arcade__dot--active': i === index }"
            />
          </div>
        </div>
      </div>

      <!-- Röhren-Effekt: Scanlines und dunkle Ecken -->
      <div class="arcade__crt" aria-hidden="true" />
    </div>

    <!-- Automaten-Rahmen über dem Bildschirm; Klicks gehen durch auf den Bildschirm -->
    <img class="arcade__frame" :src="cabinetFrame" alt="" aria-hidden="true" draggable="false" />

    <!-- Zoom: − links und + rechts unter den Blitzen am Automaten -->
    <button
      type="button"
      class="arcade__zoom-btn arcade__zoom-btn--minus"
      aria-label="Herauszoomen"
      title="Herauszoomen"
      :disabled="zoom <= ZOOM_MIN"
      @click="setZoom(-ZOOM_STEP)"
    >
      <img :src="zoomMinusIcon" alt="" draggable="false" />
    </button>
    <button
      type="button"
      class="arcade__zoom-btn arcade__zoom-btn--plus"
      aria-label="Heranzoomen"
      title="Heranzoomen"
      :disabled="zoom >= ZOOM_MAX"
      @click="setZoom(ZOOM_STEP)"
    >
      <img :src="zoomPlusIcon" alt="" draggable="false" />
    </button>

    <button type="button" class="arcade__close" aria-label="Schließen" @click="emit('close')">
      <v-icon icon="mdi-close-thick" size="20" />
    </button>

    <!-- Admin: Cheats für Credits und alle Spiele (core/admin.js) -->
    <template v-if="isAdmin()">
      <button
        type="button"
        class="arcade__admin"
        :class="{ 'arcade__admin--on': adminOpen }"
        :aria-pressed="adminOpen"
        title="Admin-Panel (F9)"
        @click="adminOpen = !adminOpen"
      >
        ADMIN
      </button>
      <AdminPanel :open="adminOpen" :game-id="activeGame?.id ?? null" @close="adminOpen = false" />
    </template>

    <!-- Handy mit Freundesliste: Button außerhalb des Automaten -->
    <template v-if="account.user">
      <div class="arcade__phone-dock">
        <TransitionGroup name="arcade-invite" tag="div" class="arcade__invites">
          <div v-for="inv in phoneOpen ? [] : social.invites" :key="inv.key" class="arcade__invite">
            <span><b>{{ inv.from.username }}</b> lädt dich in die Lobby <b>{{ inv.lobby }}</b> ein ({{ gameTitle(inv.game) }})</span>
            <span class="arcade__invite-actions">
              <button type="button" class="arcade__invite-go" @click="acceptInvite(inv)">SPIELEN</button>
              <button type="button" class="arcade__invite-x" aria-label="Ablehnen" @click="dismissInvite(inv.key)">
                <v-icon icon="mdi-close" size="14" />
              </button>
            </span>
          </div>
        </TransitionGroup>

        <!-- Burger-Menü: Apps fürs Handy -->
        <div ref="dockRef" class="arcade__burger-wrap">
          <Transition name="arcade-apps">
            <div v-if="dockOpen" class="arcade__apps" role="menu">
              <button v-if="!isGuest()" type="button" class="arcade__app" role="menuitem" @click="openPhone('friends')">
                <span class="arcade__app-icon">
                  <img :src="messengerIcon" alt="" draggable="false" />
                  <span v-if="unreadTotal" class="arcade__phone-badge arcade__app-badge">{{ unreadTotal > 99 ? '99+' : unreadTotal }}</span>
                  <span class="arcade__phone-online" :class="{ 'arcade__phone-online--on': social.status === 'online' }" />
                </span>
                <span class="arcade__app-label">MESSENGER</span>
              </button>
              <button type="button" class="arcade__app" role="menuitem" @click="openPhone('music')">
                <span class="arcade__app-icon arcade__app-icon--music">
                  <img :src="musicIcon" alt="" draggable="false" />
                  <span v-if="menuMusic.playing" class="arcade__app-eq" aria-hidden="true"><i /><i /><i /></span>
                </span>
                <span class="arcade__app-label">MUSIK</span>
              </button>
            </div>
          </Transition>

          <button
            type="button"
            class="arcade__phone-btn arcade__burger"
            :class="{
              'arcade__phone-btn--open': phoneOpen || dockOpen,
              'arcade__phone-btn--ring': incomingCall,
              'arcade__phone-btn--call': myCall && !incomingCall,
            }"
            :aria-label="phoneOpen ? 'Handy wegstecken' : dockOpen ? 'Menü schließen' : 'Menü öffnen'"
            :aria-expanded="phoneOpen || dockOpen"
            aria-haspopup="menu"
            @click="onBurger"
          >
            <span class="arcade__burger-art" aria-hidden="true">
              <img :src="burgerBase" alt="" draggable="false" />
              <img :src="burgerBarTop" class="arcade__burger-bar arcade__burger-bar--top" alt="" draggable="false" />
              <img :src="burgerBarMid" class="arcade__burger-bar arcade__burger-bar--mid" alt="" draggable="false" />
              <img :src="burgerBarBottom" class="arcade__burger-bar arcade__burger-bar--bottom" alt="" draggable="false" />
            </span>
            <span v-if="myCall" class="arcade__phone-label">IM CALL</span>
            <span v-if="unreadTotal && !phoneOpen && !dockOpen" class="arcade__phone-badge">{{ unreadTotal > 99 ? '99+' : unreadTotal }}</span>
          </button>
        </div>
      </div>

      <PhoneRig :open="phoneOpen" :app="phoneApp" @close="phoneOpen = false" @launch="launchGame" />
    </template>
  </div>
</template>

<style scoped>
.arcade {
  /* Farben aus der App (overrides.css): Gelb als Leuchtfarbe, Blau für den Bildschirm */
  --arcade-gold: var(--color-primary);
  --arcade-gold-glow: color-mix(in srgb, var(--color-primary) 45%, transparent);
  --arcade-blue: color-mix(in srgb, var(--color-info) 45%, #fff); /* helles Neon-Blau */
  --arcade-body: var(--color-secondary);
  --arcade-body-dark: color-mix(in srgb, var(--color-secondary) 50%, #000);
  --arcade-body-deep: color-mix(in srgb, var(--color-secondary) 25%, #000);
  --arcade-ink: color-mix(in srgb, var(--color-secondary) 10%, #000);
  --arcade-font: 'Press Start 2P', ui-monospace, monospace;
  /* Fließtext ohne eigene Schrift: Pixelify; Press Start hat keinen Fettschnitt – nicht künstlich verfetten */
  font-family: 'Arcade Sans', sans-serif;
  font-synthesis: none;

  /* Rahmenbild 2635 × 2147 px, herangezoomt: sichtbar ist nur der Ausschnitt von --crop-top bis
     --crop-bottom (Anteil der Bildhöhe) – oben knapp über dem Logo, unten unterhalb von Joysticks
     und Knöpfen. Der Rest ragt aus dem Fenster, dafür wird der Bildschirm größer. */
  --crop-top: 0.065;
  --crop-bottom: 0.77;
  --cabinet-height: calc(
    min(calc(100vw * 2147 / 2635), calc(100dvh / (var(--crop-bottom) - var(--crop-top)))) * var(--zoom, 1)
  );

  /* Zoom-Anker: dieser Anteil der Bildhöhe steht in der Fenstermitte. Ohne Zoom die Mitte des Ausschnitts
     (wie bisher), beim Heranzoomen wandert er zum Bildschirm – oben wird dann das Logo angeschnitten,
     unten geht es nicht weiter Richtung Joysticks. */
  --anchor: calc(
    (var(--crop-top) + var(--crop-bottom)) / 2 + clamp(0, (var(--zoom, 1) - 1) / 0.4, 1) * 0.04 /* höchstens bis zur Bildschirmmitte */
  );

  position: relative;
  flex: none; /* v-dialog ordnet den Inhalt als Spalte an – sonst wird der Automat in der Höhe gestaucht */
  width: calc(var(--cabinet-height) * 2635 / 2147);
  height: var(--cabinet-height);
  margin-top: calc(50dvh - var(--cabinet-height) * var(--anchor));
  margin-bottom: calc(50dvh - var(--cabinet-height) * (1 - var(--anchor)));
  user-select: none;
}

/* ---------- Rahmen ---------- */
.arcade__frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
  filter: drop-shadow(0 20px 40px rgba(0, 0, 0, 0.6));
}

/* Zoom-Tasten (zoom-minus.webp / zoom-plus.webp) links und rechts unter den Blitzen.
   Lage in Anteilen des Rahmenbilds, wandern beim Zoomen mit. */
.arcade__zoom-btn {
  position: absolute;
  top: 58.9%;
  z-index: 3;
  width: 4%;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  filter: drop-shadow(0 0 6px rgba(255, 63, 164, 0.55));
  transition:
    transform 0.12s,
    filter 0.12s;
}

.arcade__zoom-btn--minus {
  left: 12.1%;
}

.arcade__zoom-btn--plus {
  right: 12.1%;
}

.arcade__zoom-btn img {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}

.arcade__zoom-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  filter: drop-shadow(0 0 10px rgba(47, 211, 255, 0.85));
}

.arcade__zoom-btn:active:not(:disabled) {
  transform: translateY(2px) scale(0.95);
  filter: drop-shadow(0 0 4px rgba(255, 63, 164, 0.6)) brightness(0.9);
}

.arcade__zoom-btn:disabled {
  opacity: 0.4;
  filter: grayscale(0.6);
  cursor: default;
}

.arcade__zoom-btn:focus-visible {
  outline: 2px solid var(--arcade-gold);
  outline-offset: 2px;
  border-radius: 18%;
}

.arcade__admin {
  position: fixed;
  top: 20px;
  right: 64px;
  z-index: 3;
  height: 28px;
  padding: 0 10px;
  border: 2px solid #ff3fa4;
  border-radius: 14px;
  background: rgba(10, 4, 20, 0.85);
  color: #ff3fa4;
  font-family: 'Press Start Compact', monospace;
  font-size: 9px;
  letter-spacing: 1px;
  cursor: pointer;
}

.arcade__admin:hover,
.arcade__admin--on {
  background: #ff3fa4;
  color: #140a24;
  box-shadow: 0 0 12px #ff3fa4;
}

.arcade__close {
  position: fixed; /* an der Fensterecke, auch wenn der Automat herangezoomt ist */
  top: 14px;
  right: 14px;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 2px solid #ff3fa4;
  border-radius: 50%;
  background: rgba(10, 4, 20, 0.85);
  color: #fff;
  box-shadow: 0 0 12px #ff3fa4;
  cursor: pointer;
}

.arcade__close:hover {
  background: #ff3fa4;
}

.arcade__close:focus-visible {
  outline: 3px solid var(--arcade-blue);
  outline-offset: 3px;
}

/* ---------- Handy-Button (außerhalb des Automaten, unten links im Fenster) ---------- */
.arcade__phone-dock {
  position: fixed;
  left: 18px;
  bottom: 18px;
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.arcade__phone-btn {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 84px;
  height: 84px;
  padding: 0;
  border: 0;
  border-radius: 22px;
  background: none;
  color: #fff;
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--arcade-blue) 60%, transparent));
  font-family: var(--arcade-font);
  cursor: pointer;
  transition:
    transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1.4),
    filter 0.2s;
}

.arcade__phone-icon {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}

.arcade__phone-btn:hover {
  transform: translateY(-3px) rotate(-4deg);
}

.arcade__phone-btn:active {
  transform: translateY(1px) scale(0.96);
}

.arcade__phone-btn:focus-visible {
  outline: 3px solid var(--arcade-gold);
  outline-offset: 3px;
}

.arcade__phone-btn--open {
  filter: drop-shadow(0 0 14px #ff3fa4);
}

.arcade__phone-btn--ring {
  filter: drop-shadow(0 0 16px #3ee08f);
  animation: arcade-phone-ring 0.9s ease-in-out infinite;
}

/* Im Anruf (auch bei weggestecktem Handy): grün leuchten */
.arcade__phone-btn--call {
  filter: drop-shadow(0 0 14px #3ee08f);
}

.arcade__phone-label {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  padding: 3px 6px;
  border-radius: 6px;
  background: #0a0414;
  font-size: 7px;
  letter-spacing: 1px;
  color: #3ee08f;
  white-space: nowrap;
}

.arcade__phone-badge {
  position: absolute;
  top: -8px;
  right: -8px;
  display: grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: 2px solid #0a0414;
  border-radius: 999px;
  background: #ff3fa4;
  box-shadow: 0 0 10px #ff3fa4;
  font-family: 'Press Start Compact', monospace;
  font-size: 12px;
  font-weight: 800;
  animation: arcade-badge 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.6);
}

.arcade__phone-online {
  position: absolute;
  top: 8px;
  left: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #5a5070;
}

.arcade__phone-online--on {
  background: #3ee08f;
  box-shadow: 0 0 6px #3ee08f;
}

/* Burger-Button und aufgeklapptes App-Menü */
.arcade__burger-wrap {
  position: relative;
}

.arcade__burger {
  width: 72px;
  height: 72px;
  filter: drop-shadow(0 0 10px color-mix(in srgb, #b04dff 55%, transparent));
}

.arcade__burger-art {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Alle Ebenen sind 256×256 und deckungsgleich: Striche liegen mittig bei 31.25 %, 50 % und 68.75 % der Höhe
   (Abstand 18.75 %). */
.arcade__burger-art img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

/* Zurück zum Burger: erst zurückdrehen, dann auseinanderfahren, dann wächst der mittlere Strich wieder */
.arcade__burger-bar {
  transition:
    rotate 160ms ease-out,
    translate 140ms ease-out 140ms,
    scale 140ms ease-out 200ms,
    opacity 100ms linear 200ms;
}

.arcade__burger-bar--top {
  transform-origin: 50% 31.25%;
}

.arcade__burger-bar--mid {
  transform-origin: 50% 50%;
}

.arcade__burger-bar--bottom {
  transform-origin: 50% 68.75%;
}

/* Zum X: mittlerer Strich zieht sich zusammen, oben/unten fahren zur Mitte und drehen sich (mit leichtem Überschwingen) */
.arcade__phone-btn--open .arcade__burger-bar {
  transition:
    scale 140ms ease-in,
    opacity 100ms linear 60ms,
    translate 140ms ease-in 60ms,
    rotate 240ms cubic-bezier(0.3, 1.6, 0.55, 1) 200ms;
}

.arcade__phone-btn--open .arcade__burger-bar--mid {
  scale: 0 1;
  opacity: 0;
}

.arcade__phone-btn--open .arcade__burger-bar--top {
  translate: 0 18.75%;
  rotate: 45deg;
}

.arcade__phone-btn--open .arcade__burger-bar--bottom {
  translate: 0 -18.75%;
  rotate: -45deg;
}

@media (prefers-reduced-motion: reduce) {
  .arcade__burger-bar,
  .arcade__phone-btn--open .arcade__burger-bar {
    transition: none;
  }
}

.arcade__apps {
  position: absolute;
  left: 0;
  bottom: calc(100% + 12px);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px;
  border: 1px solid color-mix(in srgb, var(--arcade-blue) 50%, transparent);
  border-radius: 20px;
  background: rgba(14, 7, 26, 0.94);
  box-shadow: 0 0 24px color-mix(in srgb, var(--arcade-blue) 35%, transparent);
  backdrop-filter: blur(6px);
  transform-origin: bottom left;
}

.arcade__app {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 14px 6px 6px;
  border: 0;
  border-radius: 16px;
  background: none;
  color: #fff;
  font-family: var(--arcade-font);
  font-size: 9px;
  letter-spacing: 1px;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s;
}

.arcade__app:hover,
.arcade__app:focus-visible {
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

.arcade__app:hover .arcade__app-label {
  color: var(--arcade-gold);
}

.arcade__app-icon {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 58px;
  height: 58px;
}

.arcade__app-icon img {
  width: 100%;
  height: 100%;
}

/* Gleicher Neon-Schein für alle App-Icons */
.arcade__app-icon img {
  filter: drop-shadow(0 0 8px rgba(190, 80, 255, 0.55));
}

.arcade__app-badge {
  top: -6px;
  right: -6px;
  min-width: 20px;
  height: 20px;
  font-size: 10px;
}

/* Kleiner Equalizer als Plakette am Musik-Icon, solange Musik läuft */
.arcade__app-eq {
  position: absolute;
  top: -6px;
  right: -6px;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 22px;
  padding: 5px 5px;
  border: 2px solid #0a0414;
  border-radius: 999px;
  background: #1ed760;
  box-shadow: 0 0 8px rgba(30, 215, 96, 0.6);
}

.arcade__app-eq i {
  background: #0a0414 !important;
}

.arcade__app-eq i {
  width: 3px;
  height: 100%;
  border-radius: 1px;
  background: #fff;
  transform-origin: bottom;
  animation: arcade-eq 0.9s ease-in-out infinite;
}

.arcade__app-eq i:nth-child(2) { animation-delay: -0.3s; }
.arcade__app-eq i:nth-child(3) { animation-delay: -0.6s; }

@keyframes arcade-eq {
  0%,
  100% {
    transform: scaleY(0.3);
  }
  50% {
    transform: scaleY(1);
  }
}

.arcade-apps-enter-active,
.arcade-apps-leave-active {
  transition:
    transform 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.25),
    opacity 0.18s;
}

.arcade-apps-enter-from,
.arcade-apps-leave-to {
  transform: translateY(12px) scale(0.85);
  opacity: 0;
}

.arcade__invites {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.arcade__invite {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 250px;
  padding: 10px 12px;
  border: 1px solid var(--arcade-gold);
  border-radius: 14px;
  background: rgba(20, 10, 34, 0.95);
  box-shadow: 0 0 16px var(--arcade-gold-glow);
  color: #fff;
  font-size: 13px;
  line-height: 1.35;
}

.arcade__invite-actions {
  display: flex;
  gap: 6px;
}

.arcade__invite-go,
.arcade__invite-x {
  border: 0;
  border-radius: 8px;
  cursor: pointer;
}

.arcade__invite-go {
  flex: 1;
  padding: 7px;
  background: var(--arcade-gold);
  color: #140a22;
  font-family: var(--arcade-font);
  font-size: 8px;
}

.arcade__invite-x {
  width: 30px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}

.arcade-invite-enter-active,
.arcade-invite-leave-active {
  transition:
    transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2),
    opacity 0.25s;
}

.arcade-invite-enter-from,
.arcade-invite-leave-to {
  transform: translateX(-30px);
  opacity: 0;
}

@keyframes arcade-phone-ring {
  0%,
  50%,
  100% {
    transform: rotate(0);
  }
  10%,
  30% {
    transform: rotate(-10deg);
  }
  20%,
  40% {
    transform: rotate(10deg);
  }
}

@keyframes arcade-badge {
  from {
    transform: scale(0);
  }
}

/* ---------- Bildschirm ---------- */
/* Durchsichtiger Ausschnitt im Rahmenbild: x 1150–2688, y 573–1402 von 2635 × 2147 px (vor dem Zuschnitt 3840 × 2160).
   Leicht größer, damit an den Kanten kein Spalt zum Rahmen bleibt. */
.arcade__screen {
  position: absolute;
  left: 20.6%;
  top: 26.15%;
  width: 58.7%;
  height: 38.95%;
  z-index: 1;
  overflow: hidden;
  background: var(--arcade-ink);
  color: #fff;
  font-family: var(--arcade-font);
}

.arcade__content {
  position: absolute;
  inset: 2.5% 2.5% 1.5%;
  overflow: hidden;
  /* Größen in der Auswahl richten sich nach dem Bildschirm (cqw/cqh), nicht nach dem Fenster */
  container-type: size;
}

.arcade__stage {
  width: 100%;
  height: 100%;
  transform-origin: 0 0;
}

.arcade__crt {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 3px),
    radial-gradient(ellipse at center, transparent 55%, rgba(0, 0, 0, 0.65) 100%);
  border-radius: inherit;
  animation: arcade-scan 8s linear infinite;
}

/* Im Spiel nur ganz leichte Scanlines, damit die Grafik klar bleibt */
.arcade__screen--game .arcade__crt {
  opacity: 0.35;
}

/* ---------- Auswahl ---------- */
.arcade__select {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  padding: 3cqh 16px 4cqh;
  background: var(--arcade-ink);
}

.arcade__topline {
  position: relative;
  display: flex;
  justify-content: space-between;
  width: 100%;
  font-size: 10px;
  color: var(--arcade-blue);
  text-shadow: 0 0 8px var(--arcade-blue);
}

.arcade__player {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.arcade__sync-error {
  color: #ff5a7a;
}

.arcade__logout {
  padding: 3px 6px;
  border: 1px solid currentColor;
  border-radius: 3px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 8px;
  cursor: pointer;
}

.arcade__logout:hover {
  color: var(--arcade-gold);
}

.arcade__music {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.arcade__music--off {
  opacity: 0.5;
}
.arcade__player-ctrl {
  display: inline-flex;
  align-items: stretch;
  gap: 3px;
}
.arcade__music-skip {
  padding: 1px 2px;
}
.arcade__music-skip:disabled {
  opacity: 0.35;
  cursor: default;
  color: inherit;
}

/* INPUT TEST: Kopfzeile, Karussell, Infos und Punkte ausblenden, nur Szene und HUD bleiben */
.arcade__select > :not(.synth):not(.hud) {
  transition: opacity 0.5s, transform 0.5s;
}

.arcade__select--game > :not(.synth):not(.hud) {
  opacity: 0;
  transform: translateY(2cqh);
  pointer-events: none;
  visibility: hidden;
  transition: opacity 0.5s, transform 0.5s, visibility 0s 0.5s;
}

.arcade__track {
  --spacing: clamp(100px, 26%, 240px);
  --card: clamp(80px, 36cqh, 250px);

  position: relative;
  flex: 1;
  width: 100%;
  min-height: calc(var(--card) + 6cqh);
  perspective: 900px;
  cursor: grab;
  touch-action: pan-y;
}

.arcade__track--dragging {
  cursor: grabbing;
}

.arcade__card {
  position: absolute;
  top: 52%;
  left: 50%;
  width: var(--card);
  aspect-ratio: 1;
  margin: calc(var(--card) / -2) 0 0 calc(var(--card) / -2);
  padding: 0;
  border: 0;
  border-radius: 20%;
  background: none;
  transform: translateX(calc(var(--spacing) * var(--offset))) translateZ(calc(var(--abs) * -160px))
    rotateY(calc(var(--offset) * -32deg));
  /* Ganz außen ausblenden, damit am Rand nachkommende Karten nicht aufploppen */
  opacity: calc((1 - min(var(--abs), 2.5) * 0.3) * clamp(0, 4.5 - var(--abs), 1));
  transition:
    transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.15),
    opacity 0.35s;
  cursor: pointer;
  -webkit-box-reflect: below 10px linear-gradient(transparent 70%, rgba(255, 255, 255, 0.18));
}

/* Abdunkeln auf dem Inhalt statt auf der Karte: Chrome setzt -webkit-box-reflect als Compositor-Filter um.
   Ein laufender filter-Übergang auf demselben Element ersetzt diese Filterliste, und die Spiegelung
   verschwindet, solange der Übergang läuft (also bei jedem Einrasten). */
.arcade__card > * {
  filter: brightness(calc(1 - min(var(--abs), 1) * 0.45));
  transition: filter 0.35s;
}

.arcade__track--dragging .arcade__card,
.arcade__track--dragging .arcade__card > * {
  transition: none;
}

.arcade__card img {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  pointer-events: none;
}

.arcade__card--selected {
  animation: arcade-float 2.4s ease-in-out infinite;
}

.arcade__card--selected img,
.arcade__card--selected .arcade__soon {
  box-shadow:
    0 0 0 3px var(--arcade-gold),
    0 0 24px var(--arcade-gold),
    0 0 60px var(--arcade-gold-glow);
}

.arcade__card:focus-visible {
  outline: 3px solid var(--arcade-blue);
  outline-offset: 6px;
}

.arcade__soon {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background:
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.03) 0 10px, transparent 10px 20px),
    linear-gradient(160deg, var(--arcade-body-dark), var(--arcade-ink));
  box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.55);
  font-family: var(--arcade-font);
  font-size: clamp(8px, 1.6cqw, 13px);
  line-height: 1.6;
}

.arcade__soon-mark {
  font-size: clamp(28px, 10cqh, 64px);
  color: var(--arcade-blue);
  text-shadow: 0 0 16px var(--arcade-blue);
}

.arcade__info {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(6px, 2cqh, 12px);
  margin-top: clamp(6px, 2cqh, 18px);
  text-align: center;
}

.arcade__title {
  font-size: clamp(12px, 4.5cqh, 22px);
  color: #fff;
  text-shadow:
    0 0 6px var(--arcade-blue),
    0 0 18px var(--arcade-blue);
}

.arcade__score {
  display: flex;
  align-items: baseline;
  gap: 14px;
  font-size: clamp(9px, 3cqh, 14px);
}

.arcade__score-label {
  color: var(--arcade-blue);
  text-shadow: 0 0 8px var(--arcade-blue);
}

.arcade__score-value {
  color: var(--arcade-gold);
  text-shadow: 0 0 8px var(--arcade-gold);
}

.arcade__press {
  font-size: 11px;
  color: var(--arcade-gold);
  animation: arcade-blink 1.1s steps(1) infinite;
}

.arcade__press--off {
  color: rgba(255, 255, 255, 0.4);
  animation: none;
}

.arcade__dots {
  position: relative;
  display: flex;
  gap: 8px;
  margin-top: clamp(6px, 2cqh, 12px);
}

.arcade__dots span {
  width: 8px;
  height: 8px;
  background: rgba(255, 255, 255, 0.25);
}

.arcade__dots .arcade__dot--active {
  background: var(--arcade-gold);
  box-shadow: 0 0 8px var(--arcade-gold);
}

/* ---------- Animationen ---------- */
@keyframes arcade-blink {
  50% {
    opacity: 0;
  }
}

@keyframes arcade-float {
  50% {
    translate: 0 -8px;
  }
}

@keyframes arcade-scan {
  to {
    background-position:
      0 -60px,
      0 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .arcade * {
    animation: none !important;
  }
}

/* Schmale Fenster: Rahmen weglassen, damit der Bildschirm nutzbar groß bleibt */
@media (max-width: 700px) {
  .arcade__zoom-btn {
    display: none;
  }

  .arcade {
    width: 100vw;
    height: 100dvh;
    margin: 0;
  }

  .arcade__frame {
    display: none;
  }

  .arcade__close {
    top: auto;
    right: auto;
    bottom: 12px;
    left: 12px;
  }

  .arcade__phone-dock {
    left: auto;
    right: 12px;
    bottom: 12px;
    align-items: flex-end;
  }

  .arcade__phone-btn {
    width: 56px;
    height: 56px;
  }

  .arcade__apps {
    left: auto;
    right: 0;
    transform-origin: bottom right;
  }

  .arcade__screen,
  .arcade__content {
    inset: 0;
    width: auto;
    height: auto;
  }
}
</style>

<style>
/* Dialog um den Automaten: ohne Rand und Hintergrund, darf das ganze Fenster nutzen */
/* Container füllt das ganze Fenster (keine Kante zur Seite dahinter); der Automat bleibt mittig im selben
   Ausschnitt. Daneben: dasselbe Automatenbild weichgezeichnet und abgedunkelt, damit es nahtlos weitergeht. */
.arcade-dialog > .v-overlay__content {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  /* !important: v-dialog setzt Breite/Maximalbreite als Inline-Style */
  width: 100vw !important;
  height: 100dvh !important;
  margin: 0 !important;
  max-width: 100vw !important;
  max-height: 100dvh !important;
  box-shadow: none;
  overflow: hidden;
  background: #07030f;
}

.arcade-dialog > .v-overlay__content::before {
  content: '';
  position: absolute;
  inset: -6%;
  background: var(--arcade-backdrop) center 38% / cover no-repeat;
  filter: blur(28px) brightness(0.38) saturate(1.25);
  pointer-events: none;
}

.arcade-dialog > .v-overlay__scrim {
  background: #05020c;
  opacity: 0.85;
}
</style>
