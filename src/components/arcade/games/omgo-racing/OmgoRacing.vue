<!--
  OMGO RACING: 3D-Arcade-Kart-Racer im Voxel-Stil für das OMG Arcade.
  Offline gegen Bots (Quick Race, Grand Prix, Time Trial – komplett im Browser, dauerhaft verfügbar)
  oder LAN-Multiplayer über den bestehenden Arena-Server von OMGO WARFARE (Pfad /racing-ws).

  Aufbau:
    shared/   Spiellogik ohne Browser/three.js: Strecken, Fahrphysik, Rennen, Items, Bots, Protokoll,
              Cosmetics, Belohnungen – identisch im Browser und auf dem Server (server/racing-lobby.mjs)
    client/   Darstellung (three.js), Kamera, Effekte, Sound, Eingabe, Sitzungen (lokal / Netzwerk), Ghosts
    meta/     Anbindung an den gemeinsamen ArcadeStore (Credits, Cases, Inventar), Einstellungen
    ui/       Vue-Oberfläche

  Diese Komponente schaltet zwischen den Bildschirmen um und hält Profil, Verbindung und Grand-Prix-Stand.
-->
<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount, provide } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import '../../core/fonts.js'
import './ui/racing.css'
import { useProfile } from './meta/profile.js'
import { settings } from './meta/settings.js'
import { playerName as accountName } from '../../core/account.js'
import { NET, GP_POINTS, RACE } from './shared/config.js'
import { pickBotNames } from '../../botNames.js'
import { GP_TRACKS } from './shared/tracks/index.js'
import { randomBotCosmetics } from './shared/cosmetics.js'
import { computeRaceRewards, computeGrandPrixBonus } from './shared/rewards.js'
import { createLocalSession, createNetSession } from './client/sessions.js'
import { saveGhost } from './client/ghost.js'
import { getAudio } from './client/audio.js'
import { clearPaintCache } from './client/textures.js'
import { createConnection } from '../omgo-warfare/client/net/connection.js'
import { reportLobby } from '../../core/social.js'
import { disposeThumbRenderer } from './ui/itemThumbs.js'
import MainMenu from './ui/MainMenu.vue'
import RaceSetup from './ui/RaceSetup.vue'
import GameView from './ui/GameView.vue'
import ResultsView from './ui/ResultsView.vue'
import MultiplayerView from './ui/MultiplayerView.vue'
import GarageView from './ui/GarageView.vue'
import CaseShop from './ui/CaseShop.vue'
import InventoryView from './ui/InventoryView.vue'
import SettingsView from './ui/SettingsView.vue'

const props = defineProps({ launch: { type: Object, default: null } })
const emit = defineEmits(['exit'])

const profile = useProfile()
provide('racingProfile', profile)

const rootRef = ref(null)
const screen = ref('menu')
const setupMode = ref('quick')
const session = shallowRef(null)
const conn = shallowRef(null)
// Lobby-Code an die Freundesliste melden: Freunde sehen "Lobby offen" und können beitreten bzw. eingeladen werden
watch(
  () => conn.value?.state.lobby?.code ?? null,
  (code) => reportLobby('omgo-racing', code),
)
const results = ref(null)
const gp = ref(null) // { settings, index, standings: Map(name → { name, points, local }) }
const lastSettings = ref(null)
const fullscreen = ref(false)
const joinCode = ref(props.launch?.lobby ?? null)
// Fahrername = Benutzername des Arcade-Accounts (nicht änderbar)
const playerName = computed(() => accountName())
const sessionKey = ref(0)

// ---------- Offline ----------
function botRacers(count, difficulty) {
  const names = pickBotNames(count)
  return Array.from({ length: count }, (_, i) => ({
    name: names[i],
    isBot: true,
    difficulty,
    cosmetics: randomBotCosmetics(Math.random),
  }))
}

function startLocal(st, racers) {
  lastSettings.value = st
  const me = { id: 1, name: playerName.value || 'Du', isBot: false, cosmetics: profile.equippedCosmetics() }
  let list = racers
  if (!list) {
    const bots = st.mode === 'timetrial' ? [] : botRacers(st.bots, st.difficulty)
    // Startaufstellung: Spieler startet hinten (mehr Action beim Überholen)
    list = [...bots, me]
  }
  list = list.map((r, i) => ({ ...r, id: r.id ?? (r === me ? 1 : i + 2) }))
  session.value = createLocalSession({ settings: st, racers: list, localId: 1 })
  sessionKey.value++
  results.value = null
  screen.value = 'game'
}

function startSetup(st) {
  if (setupMode.value === 'grandprix') {
    const bots = botRacers(st.bots, st.difficulty)
    gp.value = {
      settings: { ...st, mode: 'race' },
      index: 0,
      bots,
      standings: new Map([[playerName.value || 'Du', { name: playerName.value || 'Du', points: 0, local: true }], ...bots.map((b) => [b.name, { name: b.name, points: 0, local: false }])]),
    }
    startGrandPrixRace()
  } else {
    gp.value = null
    startLocal({ ...st, mode: setupMode.value === 'timetrial' ? 'timetrial' : 'race' })
  }
}

function startGrandPrixRace() {
  const g = gp.value
  const st = { ...g.settings, track: GP_TRACKS[g.index] }
  // Startaufstellung nach Gesamtwertung: Führender startet hinten
  const me = { id: 1, name: playerName.value || 'Du', isBot: false, cosmetics: profile.equippedCosmetics() }
  const all = [...g.bots, me]
  all.sort((a, b) => (g.standings.get(a.name)?.points ?? 0) - (g.standings.get(b.name)?.points ?? 0))
  all.reverse()
  startLocal(st, all.map((r, i) => ({ ...r, id: r === me ? 1 : i + 2 })))
}

function onRaceEnd(list) {
  const s = session.value
  const mp = s?.kind === 'net'
  const me = list.find((r) => r.id === s.localId)
  const track = s.track.id
  const mode = s.mode
  let reward = null
  let records = null
  if (mp) {
    reward = s.ended?.reward ?? { total: 0, items: [] }
    if (me) profile.awardRace(me, reward, { mode: 'race', track, participants: list.length })
  } else if (me) {
    const prevBest = profile.bestTime(track)
    const prevLap = profile.bestLap(track)
    const personalBest = mode === 'timetrial' && me.finished && me.time && (!prevBest || me.time < prevBest)
    const lapRecord = !!me.bestLap && (!prevLap || me.bestLap < prevLap)
    reward = computeRaceRewards(me, {
      mode,
      participants: list.length,
      laps: s.laps,
      difficulty: s.settings.difficulty,
      humans: 1,
      personalBest: mode !== 'timetrial' ? false : personalBest,
      bestLapRecord: lapRecord && !!prevLap,
    })
    let ghostSaved = false
    if (mode === 'timetrial' && me.finished && s.recorder) ghostSaved = saveGhost(track, s.laps, me.time, s.recorder, playerName.value)
    profile.awardRace(me, reward, { mode, track, participants: list.length })
    records = { personalBest, lapRecord, time: me.time, lap: me.bestLap, prevBest, prevLap, ghostSaved }
  }

  let gpView = null
  if (gp.value && !mp) {
    const g = gp.value
    for (const r of list) {
      const key = r.id === 1 ? playerName.value || 'Du' : r.name
      const entry = g.standings.get(key)
      if (!entry) continue
      entry.last = GP_POINTS[r.place - 1] ?? 0
      entry.points += entry.last
    }
    const standings = [...g.standings.values()].sort((a, b) => b.points - a.points)
    const final = g.index >= GP_TRACKS.length - 1
    let bonus = null
    if (final) {
      const place = standings.findIndex((x) => x.local) + 1
      bonus = computeGrandPrixBonus(place, g.settings.difficulty, standings.length)
      profile.awardGrandPrix(place, bonus)
    }
    gpView = { index: g.index, total: GP_TRACKS.length, standings: standings.map((x) => ({ ...x })), final, bonus }
  }

  results.value = { list, localId: s.localId, reward, mode, track, records, gp: gpView, kind: s.kind }
  screen.value = 'results'
}

function afterResults(action) {
  const wasNet = session.value?.kind === 'net'
  session.value = null
  if (action === 'gpNext' && gp.value) {
    gp.value.index++
    startGrandPrixRace()
  } else if (action === 'again') {
    if (gp.value) {
      setupMode.value = 'grandprix'
      startSetup(gp.value.settings)
    } else if (lastSettings.value) startLocal(lastSettings.value)
  } else if (action === 'lobby' && conn.value) screen.value = 'multiplayer'
  else if (action === 'garage') screen.value = 'garage'
  else {
    gp.value = null
    if (wasNet) closeMultiplayer()
    screen.value = 'menu'
  }
}

function leaveGame() {
  const s = session.value
  session.value = null
  if (s?.kind === 'net') {
    screen.value = 'multiplayer'
  } else {
    gp.value = null
    screen.value = 'menu'
  }
}

function restart() {
  if (gp.value) startGrandPrixRace()
  else if (lastSettings.value) startLocal(lastSettings.value)
}

// ---------- Multiplayer ----------
function openMultiplayer() {
  if (!conn.value) {
    conn.value = createConnection({
      name: playerName.value || 'Fahrer',
      skins: profile.equippedCosmetics(),
      net: { path: NET.path, protocolVersion: NET.protocolVersion, tokenKey: NET.tokenKey },
      profileField: 'cosmetics',
    })
    conn.value.on('start', (msg) => {
      session.value = createNetSession(conn.value, msg)
      sessionKey.value++
      results.value = null
      gp.value = null
      screen.value = 'game'
    })
  }
  screen.value = 'multiplayer'
}
function closeMultiplayer() {
  conn.value?.close()
  conn.value = null
  if (session.value?.kind === 'net') session.value = null
  screen.value = 'menu'
}
// Cosmetics ändern sich (Garage) → Server informieren, damit andere sie sehen
watch(
  () => JSON.stringify(profile.equippedCosmetics()),
  () => conn.value?.updateProfile({ skins: profile.equippedCosmetics() }),
)

function go(target) {
  getAudio().resume()
  if (['quick', 'grandprix', 'timetrial'].includes(target)) {
    setupMode.value = target
    screen.value = 'setup'
  } else if (target === 'multiplayer') openMultiplayer()
  else screen.value = target
}

// ---------- Vollbild / ESC ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else rootRef.value?.requestFullscreen?.()
}
function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement === rootRef.value
}
function onKeyCapture(e) {
  if (e.key !== 'Escape') return
  if (screen.value === 'menu') return // ESC im Hauptmenü darf den Automaten schließen
  e.stopImmediatePropagation()
  if (screen.value === 'game') return // GameView pausiert selbst
  if (['setup', 'garage', 'shop', 'inventory', 'settings'].includes(screen.value)) screen.value = 'menu'
}

// Hintergrundmusik leiser, solange gespielt wird (Geräusche sind hier wichtig)
useMusicDuck(() => screen.value === 'game')

onMounted(() => {
  window.addEventListener('keydown', onKeyCapture, true)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  if (joinCode.value) {
    const url = new URL(location.href)
    if (url.hash.startsWith('#racing')) {
      url.hash = ''
      history.replaceState(history.state, '', url)
    }
    openMultiplayer()
  }
  // Audio startet erst nach einer Nutzerinteraktion (Autoplay-Regeln der Browser)
  const once = () => {
    getAudio().resume()
    window.removeEventListener('pointerdown', once)
  }
  window.addEventListener('pointerdown', once)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyCapture, true)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (document.fullscreenElement === rootRef.value) document.exitFullscreen()
  conn.value?.close()
  getAudio().music.stop()
  disposeThumbRenderer()
  clearPaintCache()
})

void RACE
</script>

<template>
  <v-theme-provider theme="omgDark">
    <div ref="rootRef" class="racing racing-root" :class="{ 'racing-root--fs': fullscreen }">
      <GameView
        v-if="screen === 'game' && session"
        :key="sessionKey"
        :session="session"
        :fullscreen="fullscreen"
        :gp-info="gp ? { index: gp.index, total: GP_TRACKS.length } : null"
        @end="onRaceEnd"
        @leave="leaveGame"
        @restart="restart"
        @fullscreen="toggleFullscreen"
      />
      <MainMenu v-else-if="screen === 'menu'" :player-name="playerName" :fullscreen="fullscreen" @go="go" @exit="emit('exit')" @fullscreen="toggleFullscreen" />
      <RaceSetup v-else-if="screen === 'setup'" :key="setupMode" :mode="setupMode" @start="startSetup" @back="screen = 'menu'" />
      <MultiplayerView v-else-if="screen === 'multiplayer' && conn" :conn="conn" :join-code="joinCode" @joined="joinCode = null" @back="closeMultiplayer" />
      <ResultsView v-else-if="screen === 'results' && results" :data="results" @next="afterResults" />
      <GarageView v-else-if="screen === 'garage'" @back="screen = 'menu'" @shop="screen = 'shop'" />
      <CaseShop v-else-if="screen === 'shop'" @back="screen = 'menu'" @garage="screen = 'garage'" />
      <InventoryView v-else-if="screen === 'inventory'" @back="screen = 'menu'" @shop="screen = 'shop'" @garage="screen = 'garage'" />
      <SettingsView v-else-if="screen === 'settings'" @back="screen = 'menu'" />

      <div v-if="conn && screen !== 'game' && conn.state.status === 'reconnecting'" class="racing-root__net">Verbindung unterbrochen – verbinde neu …</div>
    </div>
  </v-theme-provider>
</template>

<style scoped>
.racing-root {
  position: relative;
  z-index: 1;
  width: 100%;
  /* Füllt den Bildschirm des Automaten */
  height: 100%;
  overflow: hidden;
  container-type: inline-size;
  background: var(--r-bg);
  user-select: none;
}
.racing-root--fs { height: 100vh; }
.racing-root__net { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); padding: 6px 14px; border-radius: 6px; background: #5a2440; font-size: 12px; font-weight: 700; }
</style>
