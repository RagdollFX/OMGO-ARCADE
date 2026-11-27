<!--
  Multiplayer: Verbindung zum lokalen Arena-Server, Lobby erstellen/beitreten und Lobby-Ansicht
  (Spieler, Einstellungen, Einladungslink, Start durch den Lobby-Leader).
-->
<script setup>
import { ref, computed, watch } from 'vue'
import { MATCH_DEFAULTS, MODES, BOT_DIFFICULTY } from '../shared/config.js'
import { MAPS } from '../shared/maps/index.js'
import { inviteLink, serverUrl } from '../client/net/connection.js'
import { openPhone } from '../../../core/social.js'
import { isGuest } from '../../../core/account.js'
import { useLobbyBrowser } from '../client/net/lobbyBrowser.js'
import MatchSettingsForm from './MatchSettingsForm.vue'

const props = defineProps({
  conn: { type: Object, required: true },
  joinCode: { type: String, default: null },
})
const emit = defineEmits(['back', 'joined'])

const st = props.conn.state
const code = ref(props.joinCode ?? '')
const copied = ref(false)
const lobby = computed(() => st.lobby)
const isHost = computed(() => lobby.value && lobby.value.hostId === st.clientId)
const invite = computed(() => (lobby.value ? inviteLink(lobby.value.code, st.lan) : null))
const maxBots = computed(() => Math.max(0, (lobby.value?.maxPlayers ?? 12) - (lobby.value?.members.length ?? 1)))

// Einladungslink: automatisch beitreten, sobald die Verbindung steht
watch(
  () => st.status,
  (s) => {
    if (s === 'open' && props.joinCode && !lobby.value) {
      props.conn.send({ t: 'join', code: props.joinCode })
      emit('joined')
    }
  },
  { immediate: true },
)

function create() {
  st.error = null
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem('omg-warfare-solo') || '{}')
  } catch {
    // egal
  }
  props.conn.send({ t: 'create', settings: { ...MATCH_DEFAULTS, ...saved } })
}

function join() {
  st.error = null
  if (code.value.trim().length >= 4) props.conn.send({ t: 'join', code: code.value.trim().toUpperCase() })
}

// Server-Browser
const { lobbies: openLobbies, loaded: listLoaded, refresh: refreshList } = useLobbyBrowser(props.conn)
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function joinListed(l) {
  st.error = null
  props.conn.send({ t: 'join', code: l.code })
}

function setPublic(on) {
  props.conn.send({ t: 'visibility', public: !!on })
}

function leave() {
  props.conn.send({ t: 'leave' })
}

function updateSettings(next) {
  props.conn.send({ t: 'settings', settings: next })
}

function start() {
  props.conn.send({ t: 'start' })
}

async function copy() {
  try {
    await navigator.clipboard.writeText(invite.value.url)
  } catch {
    // Fallback ohne Clipboard-API (z. B. http im LAN)
    const ta = document.createElement('textarea')
    ta.value = invite.value.url
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
  copied.value = true
  setTimeout(() => (copied.value = false), 1600)
}
</script>

<template>
  <div class="a-screen mp">
    <div class="a-head">
      <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" @click="emit('back')">Menü</v-btn>
      <h2>{{ lobby ? `LOBBY ${lobby.code}` : 'MULTIPLAYER' }}</h2>
      <v-spacer />
      <span v-if="st.status === 'open'" class="mp__status mp__status--ok"><i />Verbunden · {{ Math.round(st.rtt) }} ms</span>
      <span v-else-if="st.status === 'reconnecting' || st.status === 'connecting'" class="mp__status"><i />Verbinde …</span>
      <span v-else class="mp__status mp__status--err"><i />Keine Verbindung</span>
    </div>

    <!-- Verbindungsprobleme -->
    <div v-if="st.status === 'error'" class="mp__center">
      <div class="a-panel mp__card">
        <v-icon size="40" color="error">mdi-lan-disconnect</v-icon>
        <p>{{ st.error }}</p>
        <ul class="mp__help">
          <li>Auf dem Host-Rechner <code>npm run warfare</code> starten (Vite im LAN + Arena-Server).</li>
          <li>Mitspieler öffnen die App über die LAN-Adresse des Hosts, z. B. <code>http://192.168.x.y:5173</code>.</li>
          <li>Ggf. die Windows-Firewall für Node.js im privaten Netzwerk freigeben.</li>
          <li>Verbindungsziel: <code>{{ serverUrl() }}</code></li>
        </ul>
        <v-btn color="primary" prepend-icon="mdi-refresh" @click="conn.retry()">Erneut verbinden</v-btn>
      </div>
    </div>

    <div v-else-if="st.status !== 'open' && !lobby" class="mp__center">
      <v-progress-circular indeterminate color="primary" />
      <span class="mp__muted">Verbinde mit dem Arena-Server …</span>
    </div>

    <!-- Lobby erstellen / beitreten -->
    <div v-else-if="!lobby" class="mp__center">
      <div class="mp__choices">
        <div class="a-panel mp__card">
          <v-icon size="40" color="primary">mdi-plus-box-multiple</v-icon>
          <div class="a-title mp__card-title">LOBBY ERSTELLEN</div>
          <p>Du wirst Lobby-Leader, lädst Mitspieler per Link ein und startest das Match.</p>
          <v-btn color="primary" size="large" @click="create">Erstellen</v-btn>
        </div>
        <div class="a-panel mp__card">
          <v-icon size="40" color="info">mdi-login-variant</v-icon>
          <div class="a-title mp__card-title">LOBBY BEITRETEN</div>
          <v-text-field
            v-model="code"
            label="Lobby-Code"
            variant="outlined"
            density="comfortable"
            maxlength="8"
            hide-details
            class="mp__code"
            @keydown.enter="join"
          />
          <v-btn color="primary" size="large" :disabled="code.trim().length < 4" @click="join">Beitreten</v-btn>
        </div>
      </div>
      <p v-if="st.error" class="mp__error">{{ st.error }}</p>

      <!-- Server-Browser -->
      <div class="a-panel mp__browser">
        <div class="mp__browser-head">
          <div class="a-label">Offene Lobbys ({{ openLobbies.length }})</div>
          <v-spacer />
          <v-btn size="small" variant="text" icon="mdi-refresh" title="Aktualisieren" @click="refreshList" />
        </div>
        <div v-if="!listLoaded" class="mp__muted mp__browser-empty">Lade Lobbys …</div>
        <div v-else-if="!openLobbies.length" class="mp__muted mp__browser-empty">
          Gerade keine öffentliche Lobby – erstelle eine und lade Mitspieler ein.
        </div>
        <template v-else>
        <div v-for="l in openLobbies" :key="l.code" class="mp__row">
          <div class="mp__row-main">
            <span class="mp__row-host"><v-icon size="16" color="primary">mdi-crown</v-icon>{{ l.host }}</span>
            <span class="mp__row-meta">
              {{ MAPS[l.map]?.name ?? l.map }} · {{ MODES[l.mode]?.name ?? l.mode }} · {{ l.bots }} Bots ({{ BOT_DIFFICULTY[l.difficulty]?.name ?? l.difficulty }})
            </span>
          </div>
          <span class="mp__row-state" :class="{ 'mp__row-state--live': l.state === 'playing' }">
            {{ l.state === 'playing' ? `Läuft · ${fmtTime(l.timeLeft ?? 0)}` : 'Wartet' }}
          </span>
          <span class="mp__row-count"><v-icon size="16">mdi-account-multiple</v-icon>{{ l.players }}/{{ l.maxPlayers }}</span>
          <v-btn size="small" color="primary" :disabled="l.players >= l.maxPlayers" @click="joinListed(l)">
            {{ l.players >= l.maxPlayers ? 'Voll' : 'Beitreten' }}
          </v-btn>
        </div>
        </template>
      </div>
    </div>

    <!-- Lobby -->
    <div v-else class="mp__lobby">
      <div class="mp__left">
        <div class="a-panel mp__invite">
          <div class="a-label">Einladungslink</div>
          <div class="mp__link">
            <code>{{ invite.url }}</code>
            <v-btn size="small" color="primary" :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'" @click="copy">
              {{ copied ? 'Kopiert' : 'Kopieren' }}
            </v-btn>
          </div>
          <div class="mp__code-big">Code: <b class="a-title">{{ lobby.code }}</b></div>
          <!-- Freundesliste im Handy: Freunde direkt in diese Lobby einladen -->
          <v-btn v-if="!isGuest()" size="small" color="primary" variant="tonal" prepend-icon="mdi-account-multiple-plus" class="mp__friends" @click="openPhone('friends')">
            Freunde einladen
          </v-btn>
          <v-switch
            v-if="isHost"
            :model-value="lobby.public !== false"
            color="primary"
            density="compact"
            hide-details
            class="mp__public"
            :label="lobby.public !== false ? 'Öffentlich im Server-Browser' : 'Privat – nur per Code/Link'"
            @update:model-value="setPublic"
          />
          <div v-else class="mp__muted mp__public-info">
            <v-icon size="14">{{ lobby.public !== false ? 'mdi-earth' : 'mdi-lock' }}</v-icon>
            {{ lobby.public !== false ? 'Öffentlich im Server-Browser' : 'Private Lobby' }}
          </div>
          <p v-if="invite.local" class="mp__warn">
            Achtung: Der Server meldet keine LAN-Adresse. Andere Rechner können „localhost“ nicht erreichen –
            öffne die App über die Netzwerkadresse dieses Rechners.
          </p>
        </div>

        <div class="a-panel mp__players a-scroll">
          <div class="a-label">Spieler ({{ lobby.members.length }} / {{ lobby.maxPlayers }}) · Bots: {{ lobby.settings.bots }}</div>
          <div v-for="m in lobby.members" :key="m.id" class="mp__player" :class="{ 'mp__player--off': !m.connected }">
            <v-icon size="18" :color="m.host ? 'primary' : undefined">{{ m.host ? 'mdi-crown' : 'mdi-account' }}</v-icon>
            <span class="mp__player-name">{{ m.name }}<em v-if="m.id === st.clientId"> (du)</em></span>
            <span class="mp__player-ping">{{ m.connected ? `${m.ping} ms` : 'getrennt' }}</span>
          </div>
          <div v-for="n in lobby.settings.bots" :key="`bot-${n}`" class="mp__player mp__player--bot">
            <v-icon size="18">mdi-robot</v-icon>
            <span class="mp__player-name">Bot {{ n }}</span>
            <span class="mp__player-ping">{{ lobby.settings.difficulty }}</span>
          </div>
        </div>
      </div>

      <div class="a-panel mp__settings a-scroll">
        <div class="a-label mp__settings-title">
          Match-Einstellungen
          <span v-if="!isHost"> – nur der Lobby-Leader kann sie ändern</span>
        </div>
        <MatchSettingsForm :model-value="lobby.settings" :disabled="!isHost" :max-bots="maxBots" @update:model-value="updateSettings" />
        <div class="mp__actions">
          <v-btn v-if="isHost" color="primary" size="large" prepend-icon="mdi-play" :disabled="!!lobby.match" @click="start">Match starten</v-btn>
          <span v-else class="mp__muted">Warte auf den Lobby-Leader …</span>
          <span v-if="lobby.match" class="mp__muted">Match läuft ({{ lobby.match.timeLeft }} s übrig)</span>
          <v-spacer />
          <v-btn variant="text" color="error" prepend-icon="mdi-exit-run" @click="leave">Lobby verlassen</v-btn>
        </div>
        <p v-if="st.error" class="mp__error">{{ st.error }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--a-muted);
}

.mp__status i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--a-gold);
}

.mp__status--ok i {
  background: var(--a-green);
}

.mp__status--err i {
  background: var(--a-red);
}

.mp__center {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  overflow-y: auto;
  gap: 14px;
}

.mp__choices {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  justify-content: center;
}

.mp__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: min(320px, 100%);
  padding: 22px;
  text-align: center;
}

.mp__card p {
  margin: 0;
  font-size: 13px;
  color: var(--a-muted);
}

.mp__card-title {
  font-size: 22px;
}

.mp__code {
  width: 100%;
}

.mp__code :deep(input) {
  text-transform: uppercase;
  letter-spacing: 0.3em;
  text-align: center;
  font-family: var(--a-font);
}

.mp__help {
  margin: 0;
  padding-left: 18px;
  text-align: left;
  font-size: 12px;
  line-height: 1.6;
  color: var(--a-muted);
}

.mp__error {
  margin: 0;
  color: var(--a-red);
  font-size: 13px;
}

.mp__warn {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--a-gold);
}

.mp__muted {
  font-size: 13px;
  color: var(--a-muted);
}

.mp__lobby {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(260px, 360px) minmax(0, 1fr);
  gap: 14px;
}

.mp__left {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

.mp__invite {
  padding: 14px 16px;
}

.mp__friends {
  margin-top: 10px;
}

.mp__link {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.mp__link code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.35);
  font-size: 12px;
  user-select: all;
}

.mp__code-big {
  margin-top: 10px;
  font-size: 13px;
  color: var(--a-muted);
}

.mp__code-big b {
  margin-left: 6px;
  font-size: 16px;
  font-weight: 400;
  color: var(--a-gold);
  letter-spacing: 0.15em;
}

.mp__players {
  flex: 1;
  min-height: 0;
  padding: 14px 16px;
}

.mp__player {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid var(--a-line);
  font-size: 13px;
}

.mp__player-name {
  flex: 1;
}

.mp__player-name em {
  color: var(--a-muted);
  font-style: normal;
}

.mp__player-ping {
  font-size: 11px;
  color: var(--a-muted);
}

.mp__player--off {
  color: var(--a-muted);
}

.mp__player--bot {
  color: var(--a-muted);
}

.mp__settings {
  min-height: 0;
  padding: 16px 18px;
}

.mp__settings-title {
  margin-bottom: 12px;
}

.mp__actions {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 18px;
}

code {
  font-family: 'Press Start Compact', monospace;
}

.mp__browser {
  width: min(760px, 100%);
  padding: 12px 16px;
}

.mp__browser-head {
  display: flex;
  align-items: center;
  margin-bottom: 4px;
}

.mp__browser-empty {
  padding: 10px 0 4px;
}

.mp__row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 9px 0;
  border-top: 1px solid var(--a-line);
  font-size: 13px;
}

.mp__row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mp__row-host {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
}

.mp__row-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--a-muted);
}

.mp__row-state {
  font-size: 12px;
  color: var(--a-green);
  white-space: nowrap;
}

.mp__row-state--live {
  color: var(--a-gold);
}

.mp__row-count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 52px;
  white-space: nowrap;
}

.mp__public {
  margin-top: 6px;
}

.mp__public-info {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
}

@container (max-width: 800px) {
  .mp__lobby {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: max-content;
    overflow-y: auto;
  }
}
</style>
