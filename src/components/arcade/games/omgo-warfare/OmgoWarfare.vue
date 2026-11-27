<!--
  OMGO WARFARE: schneller 3D-Arena-Shooter im Voxel-Stil für das OMG Arcade.
  Solo gegen Bots (komplett im Browser) oder LAN-Multiplayer über den lokalen Arena-Server.

  Aufbau:
    shared/   Spiellogik ohne Browser/three.js (Movement, Waffen, Match, Bots, Navigation, Protokoll)
              – läuft identisch im Browser und auf dem Node-Server (server/warfare-server.mjs)
    client/   Darstellung (three.js), Eingabe, Sound, Sitzungen (lokal / Netzwerk)
    meta/     Einstellungen, Profil (Credits, Inventar)
    ui/       Vue-Oberfläche (Menü, Lobby, HUD, Shop, Inventar, Einstellungen)

  Diese Komponente schaltet zwischen den Bildschirmen um und hält Verbindung und Profil.
-->
<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount, provide } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import '../../core/fonts.js'
import './ui/arena.css'
import { playerName } from '../../core/account.js'
import { useProfile } from './meta/profile.js'
import { createConnection, clearArenaHash } from './client/net/connection.js'
import { createLocalSession, createNetSession } from './client/sessions.js'
import { reportLobby } from '../../core/social.js'
import { computeRewards } from './shared/rewards.js'
import { disposeThumbRenderer } from './ui/skinThumbs.js'
import MainMenu from './ui/MainMenu.vue'
import SoloSetup from './ui/SoloSetup.vue'
import MultiplayerView from './ui/MultiplayerView.vue'
import GameView from './ui/GameView.vue'
import ResultsView from './ui/ResultsView.vue'
import CaseShop from './ui/CaseShop.vue'
import InventoryView from './ui/InventoryView.vue'
import SettingsView from './ui/SettingsView.vue'

const props = defineProps({
  // Start über Einladungslink: { lobby: 'ABCDE' }
  launch: { type: Object, default: null },
})
const emit = defineEmits(['exit'])

const profile = useProfile()
provide('arenaProfile', profile)

const rootRef = ref(null)
const screen = ref('menu')
// Hintergrundmusik leiser, solange gespielt wird (Geräusche sind hier wichtig)
useMusicDuck(() => screen.value === 'game')
const session = shallowRef(null)
const conn = shallowRef(null)
// Lobby-Code an die Freundesliste melden: Freunde sehen "Lobby offen" und können beitreten bzw. eingeladen werden
watch(
  () => conn.value?.state.lobby?.code ?? null,
  (code) => reportLobby('omgo-warfare', code),
)
const results = ref(null)
const resultMode = ref('solo')
const lastSolo = ref(null)
const fullscreen = ref(false)
const joinCode = ref(props.launch?.lobby ?? null)

const isMultiplayer = computed(() => !!conn.value)

// ---------- Solo ----------
function startSolo(matchSettings) {
  lastSolo.value = matchSettings
  session.value = createLocalSession({ settings: matchSettings, name: playerName(), skins: profile.equippedSkins() })
  results.value = null
  screen.value = 'game'
}

// ---------- Multiplayer ----------
function openMultiplayer() {
  if (!conn.value) {
    conn.value = createConnection({ name: playerName(), skins: profile.equippedSkins() })
    conn.value.on('start', (msg) => {
      session.value?.dispose()
      session.value = createNetSession(conn.value, msg)
      results.value = null
      screen.value = 'game'
    })
  }
  screen.value = 'multiplayer'
}

function closeMultiplayer() {
  conn.value?.close()
  conn.value = null
  session.value = null
  screen.value = 'menu'
}

// ---------- Matchende ----------
function onMatchEnd({ results: res, reward }) {
  const mp = session.value?.kind === 'net'
  const me = res?.find((r) => r.id === session.value.localId)
  let earned = reward
  if (!mp && me) {
    // Solo: Belohnung lokal berechnen (siehe Hinweis in meta/profile.js)
    const st = session.value.match.settings
    earned = computeRewards(me, {
      solo: true,
      difficulty: st.difficulty,
      participants: res.length,
      playedRatio: 1,
    })
    // Nur abgeschlossene Matches zählen: wer vorzeitig verlässt, bekommt nichts
    if (session.value.match.endReason === 'quit') earned = { total: 0, items: [] }
  }
  if (me && earned) profile.awardMatch(me, earned, { mode: mp ? 'multiplayer' : 'solo' })
  results.value = { list: res ?? [], me, reward: earned, localId: session.value.localId }
  resultMode.value = mp ? 'multiplayer' : 'solo'
  screen.value = 'results'
}

function leaveGame() {
  const s = session.value
  if (s?.kind === 'net') {
    // Multiplayer: zurück in die Lobby (die Verbindung bleibt bestehen)
    conn.value?.send({ t: 'leave' })
    session.value = null
    screen.value = 'multiplayer'
  } else {
    session.value = null
    screen.value = 'menu'
  }
}

function afterResults(action) {
  session.value?.dispose?.()
  session.value = null
  if (action === 'again' && lastSolo.value) startSolo(lastSolo.value)
  else if (action === 'lobby' && conn.value) screen.value = 'multiplayer'
  else if (conn.value) closeMultiplayer()
  else screen.value = 'menu'
}

function go(target) {
  if (target === 'multiplayer') openMultiplayer()
  else screen.value = target
}

// ---------- Vollbild ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else rootRef.value?.requestFullscreen?.()
}
function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement === rootRef.value
  // Strg ist die Slide-Taste: im Vollbild Browser-Kürzel wie Strg+W abfangen (Keyboard Lock, Chromium).
  // Nur einzelne Tasten sperren, damit Esc (Pause, Vollbild verlassen) normal funktioniert.
  try {
    if (fullscreen.value) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyT', 'KeyN', 'KeyR'])?.catch?.(() => {})
    else navigator.keyboard?.unlock?.()
  } catch {
    // Keyboard Lock nicht verfügbar
  }
}

// ---------- Schutz vor versehentlichem Schließen (z. B. Strg+W beim Sliden) ----------
function onBeforeUnload(e) {
  if (screen.value !== 'game') return
  e.preventDefault()
  e.returnValue = ''
}

// ---------- ESC: im Spiel nicht den Arcade-Dialog schließen ----------
function onKeyCapture(e) {
  if (e.key !== 'Escape') return
  if (screen.value === 'menu') return // im Hauptmenü darf ESC den Automaten schließen
  e.stopImmediatePropagation()
  if (screen.value === 'game') return // GameView pausiert selbst (Pointer Lock)
  if (['solo', 'shop', 'inventory', 'settings'].includes(screen.value)) screen.value = 'menu'
}

onMounted(() => {
  window.addEventListener('keydown', onKeyCapture, true)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  window.addEventListener('beforeunload', onBeforeUnload)
  if (joinCode.value) {
    clearArenaHash()
    openMultiplayer()
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyCapture, true)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  window.removeEventListener('beforeunload', onBeforeUnload)
  try {
    navigator.keyboard?.unlock?.()
  } catch {
    // Keyboard Lock nicht verfügbar
  }
  if (document.fullscreenElement === rootRef.value) document.exitFullscreen()
  conn.value?.close()
  disposeThumbRenderer()
})
</script>

<template>
  <v-theme-provider theme="omgDark">
    <div ref="rootRef" class="arena arena-root" :class="{ 'arena-root--fs': fullscreen }">
      <GameView
        v-if="screen === 'game' && session"
        :key="session.seed + '-' + session.localId"
        :session="session"
        :fullscreen="fullscreen"
        @end="onMatchEnd"
        @leave="leaveGame"
        @fullscreen="toggleFullscreen"
      />

      <MainMenu
        v-else-if="screen === 'menu'"
        :fullscreen="fullscreen"
        @go="go"
        @exit="emit('exit')"
        @fullscreen="toggleFullscreen"
      />

      <SoloSetup v-else-if="screen === 'solo'" @start="startSolo" @back="screen = 'menu'" />

      <MultiplayerView
        v-else-if="screen === 'multiplayer' && conn"
        :conn="conn"
        :join-code="joinCode"
        @joined="joinCode = null"
        @back="closeMultiplayer"
      />

      <ResultsView
        v-else-if="screen === 'results' && results"
        :results="results"
        :mode="resultMode"
        @next="afterResults"
      />

      <CaseShop v-else-if="screen === 'shop'" @back="screen = 'menu'" @inventory="screen = 'inventory'" />
      <InventoryView v-else-if="screen === 'inventory'" @back="screen = 'menu'" @shop="screen = 'shop'" />
      <SettingsView v-else-if="screen === 'settings'" @back="screen = 'menu'" />

      <div v-if="isMultiplayer && screen !== 'game' && conn.state.status === 'reconnecting'" class="arena-root__net">
        Verbindung unterbrochen – verbinde neu …
      </div>
    </div>
  </v-theme-provider>
</template>

<style scoped>
.arena-root {
  position: relative;
  z-index: 1;
  width: 100%;
  /* Füllt den Bildschirm des Automaten */
  height: 100%;
  overflow: hidden;
  container-type: inline-size;
  background: var(--a-ink);
  user-select: none;
}

.arena-root--fs {
  height: 100vh;
  border-radius: 0;
}

.arena-root__net {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: var(--a-radius);
  background: #673539;
  color: var(--a-text);
  font-size: 12px;
  font-weight: 700;
}
</style>
