<!--
  OMGO ARCADE: Musik-App auf dem Handy (PhoneRig.vue). Gebaut für 360 px Breite (wird vom PhoneRig skaliert).
  Bedient die Hintergrundmusik der Spielhalle (core/menuMusic.js): lokale Songs aus menu-music/ oder eine
  eingefügte YouTube-Playlist. Die Musik läuft weiter, wenn das Handy weggesteckt wird.

  Aufbau (angelehnt an gängige Musik-Apps): Statusleiste · Reiter SONGS / YOUTUBE · "Läuft gerade" mit Cover,
  Fortschritt und Steuerung · darunter die Songliste bzw. das Feld für den YouTube-Link.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import './phone.css'
import {
  menuMusic,
  toggleMenuMusic,
  skipMenuMusic,
  playLocalTrack,
  seekMenuMusic,
  setMusicSource,
  setYoutubeUrl,
  clearYoutube,
  parseYoutube,
  searchYoutube,
  playYoutubeResult,
  startTabSync,
  stopTabSync,
} from '../core/menuMusic.js'

const emit = defineEmits(['close'])

const tab = ref(menuMusic.source === 'youtube' ? 'youtube' : 'songs')
const linkInput = ref('') // Suchbegriff oder Link
const results = ref([])
const searching = ref(false)
const searchError = ref('')
const searchedFor = ref('')
const picked = ref('') // zuletzt angetipptes Ergebnis
let searchRun = 0
const seeking = ref(null) // Wert des Schiebereglers während des Ziehens
const now = ref(Date.now())
let clock = null

const clockText = computed(() => new Date(now.value).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }))

const isYoutube = computed(() => menuMusic.source === 'youtube')
const isPlaying = computed(() => menuMusic.enabled && menuMusic.playing)
const hasYoutube = computed(() => !!menuMusic.youtube.url)

const title = computed(() => {
  if (menuMusic.title) return menuMusic.title
  if (isYoutube.value) return menuMusic.youtube.loading ? 'Lade YouTube …' : 'YouTube'
  return menuMusic.trackCount ? 'Bereit' : 'Keine Songs'
})
const subtitle = computed(() => {
  if (isYoutube.value) {
    const { index, count } = menuMusic.youtube
    return count > 1 && index >= 0 ? `YouTube-Playlist · ${index + 1} / ${count}` : 'YouTube'
  }
  return `OMGO Arcade · ${menuMusic.trackCount} ${menuMusic.trackCount === 1 ? 'Song' : 'Songs'}`
})

// Cover für lokale Songs: Farbverlauf aus dem Titel, damit jeder Song "sein" Cover hat
function hue(text) {
  let h = 0
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}
const coverStyle = computed(() => {
  if (menuMusic.cover) return { backgroundImage: `url(${menuMusic.cover})` }
  const h = hue(menuMusic.title || 'omgo')
  return {
    backgroundImage: `radial-gradient(circle at 30% 25%, hsl(${(h + 40) % 360} 90% 65%), transparent 55%), linear-gradient(135deg, hsl(${h} 80% 45%), hsl(${(h + 200) % 360} 70% 18%))`,
  }
})

const progressValue = computed(() => seeking.value ?? menuMusic.time)
const progressPct = computed(() => (menuMusic.duration ? (progressValue.value / menuMusic.duration) * 100 : 0))

function fmt(t) {
  if (!Number.isFinite(t) || t < 0) t = 0
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function onSeekInput(e) {
  seeking.value = Number(e.target.value)
}
function onSeekChange(e) {
  seekMenuMusic(Number(e.target.value))
  seeking.value = null
}

const inputIsLink = computed(() => !!parseYoutube(linkInput.value))

// Ein Feld für beides: Link → direkt abspielen, sonst auf YouTube suchen
async function submitLink() {
  const text = linkInput.value.trim()
  if (!text) return
  if (parseYoutube(text)) {
    if (setYoutubeUrl(text, 'Eigener Link')) linkInput.value = ''
    return
  }
  const run = ++searchRun
  searching.value = true
  searchError.value = ''
  try {
    const items = await searchYoutube(text)
    if (run !== searchRun) return
    results.value = items
    searchedFor.value = text
    if (!items.length) searchError.value = `Nichts gefunden für „${text}“.`
  } catch (err) {
    if (run === searchRun) searchError.value = err.message
  } finally {
    if (run === searchRun) searching.value = false
  }
}

function pick(item) {
  picked.value = item.id
  playYoutubeResult(item, results.value)
}

function clearSearch() {
  linkInput.value = ''
  results.value = []
  searchError.value = ''
  searchedFor.value = ''
}

function useSource(source) {
  setMusicSource(source)
}

onMounted(() => {
  clock = setInterval(() => (now.value = Date.now()), 1000)
})
onBeforeUnmount(() => clearInterval(clock))
</script>

<template>
  <div class="app music" @keydown.esc.stop="emit('close')">
    <div class="statusbar" aria-hidden="true">
      <span>{{ clockText }}</span>
      <span class="statusbar__right">
        <v-icon v-if="isPlaying" icon="mdi-music-note" size="11" class="music__status-note" />
        <span class="battery"><i /></span>
      </span>
    </div>

    <header class="music__head">
      <span class="music__brand"><v-icon icon="mdi-music-circle" size="22" /> OMGO MUSIC</span>
      <div class="music__chips" role="tablist">
        <button type="button" role="tab" class="music__chip" :class="{ 'music__chip--on': tab === 'songs' }" :aria-selected="tab === 'songs'" @click="tab = 'songs'">
          Songs
        </button>
        <button type="button" role="tab" class="music__chip" :class="{ 'music__chip--on': tab === 'youtube' }" :aria-selected="tab === 'youtube'" @click="tab = 'youtube'">
          <v-icon icon="mdi-youtube" size="14" /> YouTube
        </button>
      </div>
    </header>

    <!-- Läuft gerade -->
    <section class="music__now" aria-label="Läuft gerade">
      <div class="music__cover" :class="{ 'music__cover--yt': !!menuMusic.cover, 'music__cover--spin': isPlaying && !menuMusic.cover }" :style="coverStyle">
        <v-icon v-if="!menuMusic.cover" icon="mdi-music" size="56" class="music__cover-icon" />
      </div>

      <div class="music__meta">
        <div class="music__title" :title="title">{{ title }}</div>
        <div class="music__sub">
          {{ subtitle }}
          <span v-if="menuMusic.duck < 1 && isPlaying" class="music__duck" title="Im Spiel leiser, damit du die Geräusche hörst">
            <v-icon icon="mdi-volume-low" size="11" /> leiser im Spiel
          </span>
        </div>
      </div>

      <div class="music__progress">
        <div class="music__bar" :style="{ '--pct': `${progressPct}%` }">
          <input
            type="range"
            min="0"
            :max="menuMusic.duration || 1"
            step="0.5"
            :value="progressValue"
            :disabled="!menuMusic.duration"
            aria-label="Position im Song"
            @input="onSeekInput"
            @change="onSeekChange"
          />
        </div>
        <div class="music__times">
          <span>{{ fmt(progressValue) }}</span>
          <span>{{ fmt(menuMusic.duration) }}</span>
        </div>
      </div>

      <div class="music__controls">
        <button type="button" class="music__ctl" aria-label="Vorheriger Song" @click="skipMenuMusic(-1)">
          <v-icon icon="mdi-skip-previous" size="34" />
        </button>
        <button type="button" class="music__play" :aria-label="isPlaying ? 'Pause' : 'Abspielen'" @click="toggleMenuMusic">
          <v-icon :icon="menuMusic.enabled ? 'mdi-pause' : 'mdi-play'" size="34" />
        </button>
        <button type="button" class="music__ctl" aria-label="Nächster Song" @click="skipMenuMusic(1)">
          <v-icon icon="mdi-skip-next" size="34" />
        </button>
      </div>
      <div v-if="menuMusic.blocked && menuMusic.enabled" class="music__hint">Tippe irgendwo, damit die Musik startet.</div>

      <!-- YouTube-Ton ist für die Seite unhörbar: auf Wunsch den Tab-Ton freigeben, damit Berge und Desktop Pet mitgehen -->
      <div v-if="isYoutube && menuMusic.tabSyncSupported" class="music__sync">
        <button
          type="button"
          class="music__sync-btn"
          :class="{ 'music__sync-btn--on': menuMusic.tabSync === 'on' }"
          :disabled="menuMusic.tabSync === 'starting'"
          :aria-pressed="menuMusic.tabSync === 'on'"
          @click="menuMusic.tabSync === 'on' ? stopTabSync() : startTabSync()"
        >
          <v-icon :icon="menuMusic.tabSync === 'on' ? 'mdi-waveform' : 'mdi-image-filter-hdr'" size="16" />
          {{ menuMusic.tabSync === 'on' ? 'Synchron · aus' : menuMusic.tabSync === 'starting' ? 'Warte auf Freigabe …' : 'Berge & Pet mit YouTube synchronisieren' }}
        </button>
        <p v-if="menuMusic.tabSyncError" class="music__sync-error">{{ menuMusic.tabSyncError }}</p>
        <p v-else-if="menuMusic.tabSync === 'off'" class="music__sync-note">Der Browser fragt, ob der Ton dieses Tabs geteilt werden darf – „Diesen Tab“ und „Tab-Audio teilen“ wählen.</p>
      </div>
    </section>

    <!-- Songliste -->
    <section v-if="tab === 'songs'" class="music__list" aria-label="Songs">
      <div class="music__list-head">
        <span>Arcade-Playlist</span>
        <button v-if="isYoutube" type="button" class="music__link-btn" @click="useSource('local')">
          <v-icon icon="mdi-shuffle-variant" size="14" /> Shuffle starten
        </button>
        <span v-else class="music__shuffle"><v-icon icon="mdi-shuffle-variant" size="14" /> Shuffle</span>
      </div>
      <p v-if="!menuMusic.trackCount" class="music__empty">Lege Songs in den Ordner <b>menu-music</b>, dann erscheinen sie hier.</p>
      <button
        v-for="(t, i) in menuMusic.tracks"
        :key="t + i"
        type="button"
        class="music__track"
        :class="{ 'music__track--on': !isYoutube && menuMusic.trackIndex === i }"
        @click="playLocalTrack(i)"
      >
        <span class="music__track-art" :style="{ '--h': hue(t) }">
          <span v-if="!isYoutube && menuMusic.trackIndex === i && isPlaying" class="music__eq" aria-hidden="true"><i /><i /><i /></span>
          <v-icon v-else icon="mdi-music-note" size="16" />
        </span>
        <span class="music__track-text">
          <b>{{ t }}</b>
          <small>OMGO Arcade</small>
        </span>
      </button>
    </section>

    <!-- YouTube -->
    <section v-else class="music__list music__yt" aria-label="YouTube">
      <form class="music__form" role="search" @submit.prevent="submitLink">
        <div class="music__field">
          <v-icon :icon="inputIsLink ? 'mdi-link-variant' : 'mdi-magnify'" size="18" />
          <input
            id="omg-yt-link"
            v-model="linkInput"
            type="search"
            placeholder="Suchen oder Link einfügen"
            aria-label="Auf YouTube suchen oder Link einfügen"
            autocomplete="off"
            spellcheck="false"
            enterkeyhint="search"
          />
          <button v-if="linkInput || results.length" type="button" class="music__clear" aria-label="Leeren" @click="clearSearch">
            <v-icon icon="mdi-close-circle" size="16" />
          </button>
        </div>
        <button type="submit" class="music__submit" :disabled="!linkInput.trim() || searching">
          {{ inputIsLink ? 'ABSPIELEN' : searching ? 'SUCHE …' : 'SUCHEN' }}
        </button>
      </form>

      <p v-if="menuMusic.youtube.error" class="music__error">{{ menuMusic.youtube.error }}</p>
      <p v-if="searchError" class="music__error">{{ searchError }}</p>

      <div v-if="hasYoutube && !results.length" class="music__yt-card" :class="{ 'music__yt-card--on': isYoutube }">
        <v-icon icon="mdi-youtube" size="26" class="music__yt-logo" />
        <span class="music__yt-text">
          <b>{{ isYoutube ? 'Läuft als Hintergrundmusik' : 'Zuletzt gehört' }}</b>
          <small :title="menuMusic.youtube.url">{{ menuMusic.youtube.label || menuMusic.youtube.url }}</small>
        </span>
        <span class="music__yt-actions">
          <button v-if="!isYoutube" type="button" class="music__round" aria-label="YouTube abspielen" @click="useSource('youtube')">
            <v-icon icon="mdi-play" size="18" />
          </button>
          <button type="button" class="music__round music__round--dim" aria-label="Playlist entfernen" @click="clearYoutube">
            <v-icon icon="mdi-close" size="18" />
          </button>
        </span>
      </div>

      <!-- Suchergebnisse -->
      <div v-if="searching && !results.length" class="music__searching"><span class="music__spinner" /> Suche auf YouTube …</div>
      <template v-if="results.length">
        <div class="music__list-head music__results-head">
          <span>Ergebnisse</span>
          <small>{{ searchedFor }}</small>
        </div>
        <button
          v-for="item in results"
          :key="item.type + item.id"
          type="button"
          class="music__result"
          :class="{ 'music__result--on': isYoutube && picked === item.id }"
          @click="pick(item)"
        >
          <span class="music__result-thumb" :class="{ 'music__result-thumb--list': item.type === 'playlist' }">
            <img v-if="item.thumb" :src="item.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" draggable="false" />
            <span v-if="item.type === 'playlist'" class="music__result-badge"><v-icon icon="mdi-playlist-play" size="14" />{{ item.count || '' }}</span>
            <span v-else-if="item.duration" class="music__result-badge">{{ item.duration }}</span>
          </span>
          <span class="music__track-text">
            <b class="music__result-title">{{ item.title }}</b>
            <small>{{ item.type === 'playlist' ? 'Playlist · ' : '' }}{{ item.channel }}</small>
          </span>
          <span v-if="isYoutube && picked === item.id && isPlaying" class="music__eq" aria-hidden="true"><i /><i /><i /></span>
        </button>
      </template>

      <p v-if="!results.length" class="music__note">
        Suche nach Songs, Künstlern oder Playlists – oder füge einen YouTube-Link ein. Tippst du ein Video an, laufen
        danach die übrigen Ergebnisse. Playlists werden gemischt. Die Musik läuft weiter, wenn du das Handy wegsteckst.
      </p>
    </section>

    <div class="home-bar" aria-hidden="true" />
  </div>
</template>

<style scoped>
.music {
  --green: #1ed760;
  --sp-bg: #121212;
  --sp-card: rgba(255, 255, 255, 0.06);

  background:
    radial-gradient(120% 45% at 50% 0%, rgba(30, 215, 96, 0.22), transparent 65%),
    linear-gradient(180deg, #10161a, var(--sp-bg) 45%, #0a0a0a);
}

.music__status-note {
  color: var(--green);
}

.music__head {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 10px;
  padding: 8px 18px 6px;
}

.music__brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: var(--pixel);
  font-size: 10px;
  letter-spacing: 1px;
  color: var(--green);
}

.music__chips {
  display: flex;
  gap: 8px;
}

.music__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 13px;
  font-weight: 600;
  transition: background 0.15s;
}

.music__chip:hover {
  background: rgba(255, 255, 255, 0.18);
}

.music__chip--on,
.music__chip--on:hover {
  background: var(--green);
  color: #000 !important;
}

/* ---------- Läuft gerade ---------- */
.music__now {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  padding: 8px 22px 6px;
}

.music__cover {
  display: grid;
  place-items: center;
  width: 176px;
  height: 176px;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6);
}

.music__cover--yt {
  background-size: 133% auto; /* YouTube-Vorschaubilder haben schwarze Balken oben und unten */
}

.music__cover--spin .music__cover-icon {
  animation: music-bob 2.4s ease-in-out infinite;
}

.music__cover-icon {
  color: rgba(255, 255, 255, 0.85);
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.4));
}

.music__meta {
  align-self: stretch;
  margin-top: 16px;
}

.music__title {
  overflow: hidden;
  font-size: 19px;
  font-weight: 800;
  line-height: 1.25;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-transform: capitalize;
}

.music__sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--muted);
  font-size: 12px;
}

.music__duck {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(30, 215, 96, 0.15);
  color: var(--green);
  font-size: 10px;
  font-weight: 700;
}

.music__progress {
  align-self: stretch;
  margin-top: 12px;
}

.music__bar {
  position: relative;
  height: 14px;
}

.music__bar::before,
.music__bar::after {
  content: '';
  position: absolute;
  top: 5px;
  left: 0;
  height: 4px;
  border-radius: 2px;
  pointer-events: none;
}

.music__bar::before {
  right: 0;
  background: rgba(255, 255, 255, 0.2);
}

.music__bar::after {
  width: var(--pct);
  background: #fff;
}

.music__bar:hover::after {
  background: var(--green);
}

.music__bar input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  margin: 0;
  background: none;
  cursor: pointer;
  appearance: none;
}

.music__bar input::-webkit-slider-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  opacity: 0;
  appearance: none;
}

.music__bar input::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: 0;
  border-radius: 50%;
  background: #fff;
  opacity: 0;
}

.music__bar:hover input::-webkit-slider-thumb {
  opacity: 1;
}

.music__bar:hover input::-moz-range-thumb {
  opacity: 1;
}

.music__bar input:disabled {
  cursor: default;
}

.music__times {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.music__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 26px;
  margin-top: 4px;
}

.music__ctl {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border: 0;
  border-radius: 50%;
  background: none;
  transition: transform 0.12s;
}

.music__ctl:active,
.music__play:active {
  transform: scale(0.92);
}

.music__play {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border: 0;
  border-radius: 50%;
  background: #fff;
  color: #000 !important;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
  transition: transform 0.12s;
}

.music__play:hover {
  transform: scale(1.05);
}

.music__sync {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}

.music__sync-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 999px;
  background: none;
  font-size: 11px;
  font-weight: 700;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.music__sync-btn:hover:not(:disabled) {
  border-color: var(--green);
}

.music__sync-btn--on {
  border-color: var(--green);
  background: rgba(30, 215, 96, 0.15);
  color: var(--green) !important;
}

.music__sync-note,
.music__sync-error {
  max-width: 290px;
  font-size: 10px;
  line-height: 1.35;
  text-align: center;
  color: var(--muted);
}

.music__sync-error {
  color: #ff8fa3;
}

.music__hint {
  margin-top: 6px;
  color: var(--green);
  font-size: 11px;
}

/* ---------- Liste ---------- */
.music__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 8px 10px 22px;
  padding: 10px 8px;
  border-radius: 12px;
  background: var(--sp-card);
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}

.music__list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 6px 8px;
  font-size: 14px;
  font-weight: 800;
}

.music__shuffle,
.music__link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--green);
  font-size: 11px;
  font-weight: 700;
}

.music__link-btn {
  padding: 4px 10px;
  border: 1px solid var(--green);
  border-radius: 999px;
  background: none;
  color: var(--green) !important;
}

.music__empty,
.music__note {
  padding: 4px 6px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
}

.music__track {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: left;
}

.music__track:hover {
  background: rgba(255, 255, 255, 0.07);
}

.music__track-art {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 6px;
  background: linear-gradient(135deg, hsl(var(--h) 75% 45%), hsl(calc(var(--h) + 200) 70% 18%));
}

.music__track-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.music__track-text b {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-transform: capitalize;
}

.music__track-text small {
  color: var(--muted);
  font-size: 11px;
}

.music__track--on .music__track-text b {
  color: var(--green);
}

.music__eq {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
}

.music__eq i {
  width: 3px;
  height: 100%;
  border-radius: 1px;
  background: var(--green);
  transform-origin: bottom;
  animation: music-eq 0.9s ease-in-out infinite;
}

.music__eq i:nth-child(2) {
  animation-delay: -0.3s;
}

.music__eq i:nth-child(3) {
  animation-delay: -0.6s;
}

/* ---------- YouTube ---------- */
.music__form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 4px;
}

.music__label {
  font-size: 13px;
  font-weight: 700;
}

.music__field {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 8px;
  background: #fff;
  color: #333;
}

.music__field input {
  flex: 1;
  min-width: 0;
  height: 40px;
  border: 0;
  background: none;
  color: #111;
  font: inherit;
  font-size: 13px;
  outline: none;
}

.music__field input::-webkit-search-cancel-button {
  display: none;
}

.music__clear {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: #777 !important;
}

.music__searching {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 6px;
  color: var(--muted);
  font-size: 12px;
}

.music__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-top-color: var(--green);
  border-radius: 50%;
  animation: music-spin 0.8s linear infinite;
}

@keyframes music-spin {
  to {
    transform: rotate(360deg);
  }
}

.music__results-head {
  margin-top: 12px;
}

.music__results-head small {
  overflow: hidden;
  max-width: 55%;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.music__result {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: left;
}

.music__result:hover {
  background: rgba(255, 255, 255, 0.07);
}

.music__result-thumb {
  position: relative;
  flex: none;
  overflow: hidden;
  width: 80px;
  height: 45px;
  border-radius: 6px;
  background: #222;
}

.music__result-thumb--list {
  box-shadow:
    3px -3px 0 -1px #444,
    6px -6px 0 -2px #333;
  overflow: visible;
}

.music__result-thumb img {
  width: 100%;
  height: 100%;
  border-radius: 6px;
  object-fit: cover;
}

.music__result-badge {
  position: absolute;
  right: 3px;
  bottom: 3px;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.8);
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
}

.music__result-title {
  display: -webkit-box;
  white-space: normal !important;
  text-transform: none !important;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  font-size: 13px !important;
  line-height: 1.25;
}

.music__result--on .music__result-title {
  color: var(--green);
}

.music__submit {
  align-self: flex-start;
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: var(--green);
  color: #000 !important;
  font-family: var(--pixel);
  font-size: 9px;
  letter-spacing: 1px;
}

.music__error {
  margin: 8px 4px 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 77, 109, 0.15);
  color: #ff8fa3;
  font-size: 12px;
}

.music__yt-card {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 12px 4px 4px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.25);
}

.music__yt-card--on {
  border-color: rgba(30, 215, 96, 0.5);
}

.music__yt-logo {
  flex: none;
  color: #ff0033;
}

.music__yt-text {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}

.music__yt-text b {
  font-size: 13px;
}

.music__yt-text small {
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.music__yt-actions {
  display: flex;
  gap: 6px;
}

.music__round {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--green);
  color: #000 !important;
}

.music__round--dim {
  background: rgba(255, 255, 255, 0.12);
  color: #fff !important;
}

.music__note {
  margin-top: 10px;
}

@keyframes music-eq {
  0%,
  100% {
    transform: scaleY(0.3);
  }
  50% {
    transform: scaleY(1);
  }
}

@keyframes music-bob {
  0%,
  100% {
    transform: translateY(0) rotate(-4deg);
  }
  50% {
    transform: translateY(-6px) rotate(4deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .music__eq i,
  .music__cover-icon {
    animation: none !important;
  }
}
</style>
