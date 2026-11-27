<!--
  OMGO ARCADE: Inhalt des Handy-Displays (PhoneRig.vue). Gebaut für 360 px Breite (wird vom PhoneRig skaliert).
  Zustand und Server-Verbindung: core/social.js. Styles für alle Ansichten: phone.css.

  Aufbau: Statusleiste (neben der Notch) · Anrufleiste (wenn ich telefoniere und woanders bin) ·
  Reiter FREUNDE / CHATS / ANFRAGEN (unten) oder ein offener Chat · darüber Klingel-Screen, Einladungs-Banner, Meldungen.
-->
<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import './phone.css'
import Avatar from './parts/Avatar.vue'
import FriendsView from './views/FriendsView.vue'
import ChatsView from './views/ChatsView.vue'
import RequestsView from './views/RequestsView.vue'
import ConversationView from './views/ConversationView.vue'
import { games } from '../games'
import {
  social,
  incomingCall,
  myCall,
  conversation,
  conversationTitle,
  openDm,
  joinCall,
  declineCall,
  dismissInvite,
} from '../core/social.js'

defineProps({ active: { type: Boolean, default: true } })
const emit = defineEmits(['launch', 'close'])

const tab = ref('friends') // friends | chats | requests
const openId = ref(null) // offener Chat
const now = ref(Date.now())
let clock = null

const gameTitle = (id) => games.find((g) => g.id === id)?.title ?? id
const gameIcon = (id) => games.find((g) => g.id === id)?.icon

const chatUnread = computed(() => social.conversations.reduce((n, c) => n + c.unread, 0))

async function openFriend(friendId) {
  const id = await openDm(friendId)
  if (id) openId.value = id
}

function openConversation(id) {
  openId.value = id
}

function launch(game, lobby) {
  emit('launch', game, lobby)
}

// Anruf in eine Gruppe umgezogen o. Ä.: dorthin springen
watch(
  () => social.navigate,
  (nav) => {
    if (nav?.conversationId) openId.value = nav.conversationId
    social.navigate = null
  },
)

// Aus einer Spiel-Lobby geöffnet: direkt die Freundesliste
watch(
  () => social.phoneRequest,
  () => {
    if (social.phoneTab) {
      tab.value = social.phoneTab
      openId.value = null
    }
  },
)

// Offener Chat verschwindet (Gruppe verlassen): zurück zur Liste
watch(
  () => openId.value && !conversation(openId.value) && social.status === 'online',
  (gone) => {
    if (gone) openId.value = null
  },
)

// ---------- Anrufleiste ----------
const barCall = computed(() => (myCall.value && myCall.value.conversationId !== openId.value ? myCall.value : null))
const callTime = (c) => {
  const s = Math.max(0, Math.floor((now.value - c.startedAt) / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

// ---------- Klingeln ----------
const ringConv = computed(() => (incomingCall.value ? conversation(incomingCall.value.conversationId) : null))
const caller = computed(() => incomingCall.value?.participants[0] ?? null)

async function accept() {
  const c = incomingCall.value
  if (!c) return
  openId.value = c.conversationId
  await joinCall(c.id)
}

// ---------- Statusleiste ----------
const clockText = computed(() => new Date(now.value).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }))

onMounted(() => {
  clock = setInterval(() => (now.value = Date.now()), 1000)
})
onBeforeUnmount(() => clearInterval(clock))
</script>

<template>
  <div class="app" @keydown.esc.stop="openId ? (openId = null) : emit('close')">
    <!-- Statusleiste links und rechts neben der Notch -->
    <div class="statusbar" aria-hidden="true">
      <span>{{ clockText }}</span>
      <span class="statusbar__right">
        <v-icon v-if="myCall" icon="mdi-phone-in-talk" size="11" class="statusbar__call" />
        <span class="net" :class="`net--${social.status}`"><i /><i /><i /><i /></span>
        <span class="battery"><i /></span>
      </span>
    </div>

    <!-- Laufender Anruf, während ich woanders bin -->
    <Transition name="drop">
      <button v-if="barCall" type="button" class="callbar" @click="openId = barCall.conversationId">
        <span class="callbar__pulse" />
        <span class="callbar__text">
          <b>{{ conversationTitle(conversation(barCall.conversationId)) || 'Anruf' }}</b>
          <span>{{ barCall.participants.length }} im Anruf · {{ callTime(barCall) }}</span>
        </span>
        <v-icon icon="mdi-chevron-right" size="20" />
      </button>
    </Transition>

    <div class="screen">
      <div v-if="social.status === 'connecting' && !social.friends.length && !openId" class="empty">
        <div class="spinner" />
        <p>Verbinde …</p>
      </div>
      <div v-else-if="(social.status === 'error' || social.status === 'offline') && !openId" class="empty">
        <v-icon icon="mdi-wifi-off" size="40" />
        <p>{{ social.error ?? 'Kein Netz. Der Arcade-Server ist nicht erreichbar – verbinde neu …' }}</p>
      </div>

      <ConversationView v-else-if="openId" :id="openId" :key="openId" @back="openId = null" @open="openConversation" @launch="launch" />
      <FriendsView v-else-if="tab === 'friends'" @open-dm="openFriend" @launch="launch" />
      <ChatsView v-else-if="tab === 'chats'" @open="openConversation" />
      <RequestsView v-else />
    </div>

    <!-- Reiter unten -->
    <nav v-if="!openId" class="nav" role="tablist">
      <button type="button" role="tab" class="nav__tab" :class="{ 'nav__tab--on': tab === 'friends' }" :aria-selected="tab === 'friends'" @click="tab = 'friends'">
        <v-icon icon="mdi-account-multiple" size="22" />
        <span>FREUNDE</span>
      </button>
      <button type="button" role="tab" class="nav__tab" :class="{ 'nav__tab--on': tab === 'chats' }" :aria-selected="tab === 'chats'" @click="tab = 'chats'">
        <v-icon icon="mdi-forum" size="22" />
        <span>CHATS</span>
        <span v-if="chatUnread" class="badge nav__badge">{{ chatUnread > 99 ? '99+' : chatUnread }}</span>
        <span v-else-if="myCall" class="nav__live" />
      </button>
      <button type="button" role="tab" class="nav__tab" :class="{ 'nav__tab--on': tab === 'requests' }" :aria-selected="tab === 'requests'" @click="tab = 'requests'">
        <v-icon icon="mdi-account-clock" size="22" />
        <span>ANFRAGEN</span>
        <span v-if="social.incoming.length" class="badge nav__badge">{{ social.incoming.length }}</span>
      </button>
    </nav>

    <!-- Einladungen (Banner oben) -->
    <TransitionGroup name="banner" tag="div" class="banners">
      <div v-for="inv in social.invites" :key="inv.key" class="banner">
        <img v-if="gameIcon(inv.game)" :src="gameIcon(inv.game)" alt="" class="banner__icon" />
        <span class="banner__text">
          <b>{{ inv.from.username }}</b> lädt dich in die Lobby <b>{{ inv.lobby }}</b> ein ({{ gameTitle(inv.game) }})
        </span>
        <span class="banner__actions">
          <button type="button" class="pill pill--gold" @click="(dismissInvite(inv.key), launch(inv.game, inv.lobby))">BEITRETEN</button>
          <button type="button" class="round round--small" aria-label="Ablehnen" @click="dismissInvite(inv.key)"><v-icon icon="mdi-close" size="16" /></button>
        </span>
      </div>
    </TransitionGroup>

    <!-- Eingehender Anruf -->
    <Transition name="call">
      <div v-if="incomingCall" class="ring">
        <span class="ring__label">{{ ringConv?.kind === 'group' ? 'OMGO GRUPPENANRUF' : 'OMGO CALL' }}</span>
        <div class="ring__who">
          <span class="ring__waves" aria-hidden="true"><i /><i /><i /></span>
          <Avatar :name="caller?.username ?? '?'" :size="112" class="ring__avatar" />
        </div>
        <div class="ring__name">{{ caller?.username }}</div>
        <div v-if="ringConv?.kind === 'group'" class="ring__group">in {{ conversationTitle(ringConv) }} · {{ incomingCall.participants.length }} im Anruf</div>
        <div class="ring__status">Eingehender Anruf</div>
        <div class="ring__buttons">
          <button type="button" class="ring-btn ring-btn--no" aria-label="Ablehnen" @click="declineCall(incomingCall.id)">
            <span class="ring-btn__disc"><v-icon icon="mdi-phone-hangup" size="30" /></span>
            <span>ABLEHNEN</span>
          </button>
          <button type="button" class="ring-btn ring-btn--yes" aria-label="Annehmen" @click="accept">
            <span class="ring-btn__disc"><v-icon icon="mdi-phone" size="30" /></span>
            <span>ANNEHMEN</span>
          </button>
        </div>
      </div>
    </Transition>

    <!-- Meldungen -->
    <TransitionGroup name="toast" tag="div" class="toasts">
      <div v-for="t in social.toasts" :key="t.key" class="toast" :class="`toast--${t.kind}`">{{ t.text }}</div>
    </TransitionGroup>

    <div class="home-bar" aria-hidden="true" />
  </div>
</template>
