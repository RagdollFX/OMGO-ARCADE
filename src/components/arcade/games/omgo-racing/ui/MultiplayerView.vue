<!--
  LAN-Multiplayer: Verbindung zum bestehenden Arena-Server (gleicher Prozess wie OMGO WARFARE, Pfad /racing-ws),
  Lobby erstellen/beitreten, Spielerübersicht, Einstellungen (nur Lobby-Leader), Einladungslink, Start.
-->
<script setup>
import { ref, computed, watch } from 'vue'
import { RACE_DEFAULTS, RACE, NET, BOT_DIFFICULTY, ITEM_FREQUENCY } from '../shared/config.js'
import { TRACK_DEFS } from '../shared/tracks/index.js'
import { inviteLink, serverUrl } from '../../omgo-warfare/client/net/connection.js'
import { useLobbyBrowser } from '../../omgo-warfare/client/net/lobbyBrowser.js'
import { settings } from '../meta/settings.js'
import RaceSettingsForm from './RaceSettingsForm.vue'
import { openPhone } from '../../../core/social.js'
import { isGuest } from '../../../core/account.js'

const props = defineProps({ conn: { type: Object, required: true }, joinCode: { type: String, default: null } })
const emit = defineEmits(['back', 'joined'])

const st = props.conn.state
const code = ref(props.joinCode ?? '')
const copied = ref(false)
const lobby = computed(() => st.lobby)
const isHost = computed(() => lobby.value && lobby.value.hostId === st.clientId)
const invite = computed(() => (lobby.value ? inviteLink(lobby.value.code, st.lan, 'racing') : null))
const maxBots = computed(() => Math.max(0, RACE.maxRacers - (lobby.value?.members.length ?? 1)))
const racing = computed(() => lobby.value?.state === 'racing')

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
  const saved = settings.lastSetup?.quick ?? {}
  props.conn.send({ t: 'create', settings: { ...RACE_DEFAULTS, ...saved, mode: 'race' } })
}
function join() {
  st.error = null
  if (code.value.trim().length >= 4) props.conn.send({ t: 'join', code: code.value.trim().toUpperCase() })
}
// Server-Browser
const { lobbies: openLobbies, loaded: listLoaded, refresh: refreshList } = useLobbyBrowser(props.conn)
function joinListed(l) {
  st.error = null
  props.conn.send({ t: 'join', code: l.code })
}
const setPublic = (on) => props.conn.send({ t: 'visibility', public: !!on })

const leave = () => props.conn.send({ t: 'leave' })
const update = (next) => props.conn.send({ t: 'settings', settings: next })
const start = () => props.conn.send({ t: 'start' })

async function copy() {
  try {
    await navigator.clipboard.writeText(invite.value.url)
  } catch {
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
  <div class="r-screen mp">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>{{ lobby ? `LOBBY ${lobby.code}` : 'MULTIPLAYER' }}</h2>
      <v-spacer />
      <span v-if="st.status === 'open'" class="mp__status mp__status--ok"><i />Verbunden · {{ Math.round(st.rtt) }} ms</span>
      <span v-else-if="st.status === 'connecting' || st.status === 'reconnecting'" class="mp__status"><i />Verbinde …</span>
      <span v-else class="mp__status mp__status--err"><i />Keine Verbindung</span>
    </div>

    <div v-if="st.status === 'error'" class="mp__center">
      <div class="r-panel mp__card">
        <v-icon size="40" color="#ff5a6a">mdi-lan-disconnect</v-icon>
        <p>{{ st.error }}</p>
        <ul class="mp__help">
          <li>Auf dem Host-Rechner <code>npm run racing</code> (oder <code>npm run warfare</code>) starten – derselbe Server bedient beide Spiele.</li>
          <li>Mitspieler öffnen die App über die LAN-Adresse des Hosts, z. B. <code>http://192.168.x.y:5173</code>. Keine Installation nötig.</li>
          <li>Ggf. die Windows-Firewall für Node.js im privaten Netzwerk freigeben.</li>
          <li>Verbindungsziel: <code>{{ serverUrl(NET.path) }}</code></li>
          <li>Offline-Rennen gegen Bots funktionieren jederzeit ohne Server (Quick Race, Grand Prix, Time Trial).</li>
        </ul>
        <v-btn color="primary" prepend-icon="mdi-refresh" @click="conn.retry()">Erneut verbinden</v-btn>
      </div>
    </div>

    <div v-else-if="st.status !== 'open' && !lobby" class="mp__center">
      <v-progress-circular indeterminate color="#3ef0ff" />
      <span class="mp__muted">Verbinde mit dem Host-Server …</span>
    </div>

    <div v-else-if="!lobby" class="mp__center">
      <div class="mp__choices">
        <div class="r-panel mp__card">
          <v-icon size="40" color="#ffcf3a">mdi-plus-box-multiple</v-icon>
          <strong class="mp__title">LOBBY ERSTELLEN</strong>
          <p>Du wirst Lobby-Leader: Strecke wählen, Bots auffüllen, Mitspieler einladen, Rennen starten.</p>
          <v-btn color="primary" size="large" @click="create">Erstellen</v-btn>
        </div>
        <div class="r-panel mp__card">
          <v-icon size="40" color="#3ef0ff">mdi-login-variant</v-icon>
          <strong class="mp__title">LOBBY BEITRETEN</strong>
          <v-text-field v-model="code" label="Lobby-Code" variant="outlined" density="comfortable" maxlength="8" hide-details class="mp__code" @keydown.enter="join" />
          <v-btn color="secondary" size="large" :disabled="code.trim().length < 4" @click="join">Beitreten</v-btn>
        </div>
      </div>
      <p v-if="st.error" class="mp__error">{{ st.error }}</p>

      <!-- Server-Browser -->
      <div class="r-panel mp__browser">
        <div class="mp__browser-head">
          <div class="r-label">Offene Lobbys ({{ openLobbies.length }})</div>
          <v-spacer />
          <v-btn size="small" variant="text" icon="mdi-refresh" title="Aktualisieren" @click="refreshList" />
        </div>
        <div v-if="!listLoaded" class="mp__muted">Lade Lobbys …</div>
        <div v-else-if="!openLobbies.length" class="mp__muted">Gerade keine öffentliche Lobby – erstelle eine und lade Mitspieler ein.</div>
        <template v-else>
          <div v-for="l in openLobbies" :key="l.code" class="mp__row">
            <div class="mp__row-main">
              <span class="mp__row-host"><v-icon size="16" color="#ffcf3a">mdi-crown</v-icon>{{ l.host }}</span>
              <span class="mp__row-meta">
                {{ TRACK_DEFS[l.track]?.name ?? l.track }} · {{ l.laps }} Runden · Items {{ ITEM_FREQUENCY[l.items]?.name ?? l.items }} ·
                {{ l.bots }} Bots ({{ BOT_DIFFICULTY[l.difficulty]?.name ?? l.difficulty }})
              </span>
            </div>
            <span class="mp__row-state" :class="{ 'mp__row-state--live': l.state === 'racing' }">
              {{ l.state === 'racing' ? 'Rennen läuft' : 'Wartet' }}
            </span>
            <span class="mp__row-count"><v-icon size="16">mdi-account-multiple</v-icon>{{ l.players }}/{{ l.maxPlayers }}</span>
            <v-btn size="small" color="primary" :disabled="l.players >= l.maxPlayers" @click="joinListed(l)">
              {{ l.players >= l.maxPlayers ? 'Voll' : l.state === 'racing' ? 'Zuschauen' : 'Beitreten' }}
            </v-btn>
          </div>
        </template>
      </div>
    </div>

    <div v-else class="mp__lobby">
      <div class="mp__left">
        <div class="r-panel mp__players">
          <div class="r-label">Fahrer ({{ lobby.members.length }}/{{ lobby.maxPlayers }})</div>
          <div v-for="m in lobby.members" :key="m.id" class="mp__player" :class="{ 'mp__player--me': m.id === st.clientId }">
            <v-icon size="18" :color="m.host ? '#ffcf3a' : '#b9b3e0'">{{ m.host ? 'mdi-crown' : 'mdi-account' }}</v-icon>
            <span>{{ m.name }}</span>
            <small v-if="!m.connected" class="mp__muted">getrennt</small>
            <small v-else class="mp__muted">{{ m.ping }} ms</small>
          </div>
          <div v-for="n in Math.min(lobby.settings.bots, maxBots)" :key="'b' + n" class="mp__player mp__player--bot">
            <v-icon size="18" color="#8a84b8">mdi-robot</v-icon><span>Bot ({{ lobby.settings.difficulty }})</span>
          </div>
        </div>
        <div class="r-panel mp__invite">
          <div class="r-label">Einladen</div>
          <code>{{ invite.url }}</code>
          <p v-if="invite.local" class="mp__warn">Achtung: Link zeigt auf localhost – öffne die App über die LAN-IP, damit andere beitreten können.</p>
          <div class="mp__invite-actions">
            <!-- Freundesliste im Handy: Freunde direkt in diese Lobby einladen -->
            <v-btn v-if="!isGuest()" size="small" color="primary" prepend-icon="mdi-account-multiple-plus" @click="openPhone('friends')">Freunde einladen</v-btn>
            <v-btn size="small" :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'" @click="copy">{{ copied ? 'Kopiert' : 'Link kopieren' }}</v-btn>
          </div>
          <v-switch
            v-if="isHost"
            :model-value="lobby.public !== false"
            color="primary"
            density="compact"
            hide-details
            :label="lobby.public !== false ? 'Öffentlich im Server-Browser' : 'Privat – nur per Code/Link'"
            @update:model-value="setPublic"
          />
          <small v-else class="mp__muted">
            <v-icon size="14">{{ lobby.public !== false ? 'mdi-earth' : 'mdi-lock' }}</v-icon>
            {{ lobby.public !== false ? 'Öffentlich im Server-Browser' : 'Private Lobby' }}
          </small>
        </div>
      </div>
      <div class="mp__right">
        <RaceSettingsForm :model-value="lobby.settings" mode="lobby" :disabled="!isHost || racing" :max-bots="maxBots" @update:model-value="update" />
        <div class="mp__actions">
          <v-btn variant="text" @click="leave">Lobby verlassen</v-btn>
          <span v-if="racing" class="mp__muted">Rennen läuft …</span>
          <v-btn v-else-if="isHost" color="primary" size="large" prepend-icon="mdi-flag-checkered" @click="start">Rennen starten</v-btn>
          <span v-else class="mp__muted">Warte auf den Lobby-Leader …</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp__status { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--r-muted); }
.mp__status i { width: 8px; height: 8px; border-radius: 50%; background: var(--r-gold); }
.mp__status--ok i { background: var(--r-lime); }
.mp__status--err i { background: var(--r-red); }
.mp__center { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 12px; }
.mp__choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 300px)); gap: 14px; justify-content: center; width: 100%; }
.mp__card { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px; text-align: center; max-width: 620px; }
.mp__card p { margin: 0; color: var(--r-muted); font-size: 13px; }
.mp__title { font-family: var(--r-title); font-style: italic; font-size: 20px; }
.mp__code { width: 100%; }
.mp__help { text-align: left; font-size: 13px; color: var(--r-muted); display: grid; gap: 4px; }
.mp__invite-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.mp__help code, .mp__invite code { color: var(--r-cyan); word-break: break-all; }
.mp__error { color: var(--r-red); }
.mp__muted { color: var(--r-muted); font-size: 13px; }
.mp__lobby { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 14px; }
.mp__left { display: flex; flex-direction: column; gap: 12px; }
.mp__players, .mp__invite { padding: 12px; display: flex; flex-direction: column; gap: 6px; }
.mp__player { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 4px; font-weight: 700; }
.mp__player small { margin-left: auto; }
.mp__player--me { background: rgb(62 240 255 / 14%); }
.mp__player--bot { color: var(--r-muted); font-weight: 500; }
.mp__warn { margin: 0; font-size: 12px; color: var(--r-gold); }
.mp__right { display: flex; flex-direction: column; gap: 14px; }
.mp__actions { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
.mp__browser { width: min(760px, 100%); padding: 12px 14px; display: flex; flex-direction: column; }
.mp__browser-head { display: flex; align-items: center; }
.mp__row { display: flex; align-items: center; gap: 14px; padding: 8px 0; border-top: 1px solid rgb(255 255 255 / 10%); font-size: 13px; }
.mp__row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mp__row-host { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; }
.mp__row-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--r-muted); }
.mp__row-state { font-size: 12px; color: var(--r-lime); white-space: nowrap; }
.mp__row-state--live { color: var(--r-gold); }
.mp__row-count { display: inline-flex; align-items: center; gap: 4px; min-width: 52px; white-space: nowrap; }
@container (max-width: 760px) { .mp__lobby { grid-template-columns: 1fr; } }
</style>
