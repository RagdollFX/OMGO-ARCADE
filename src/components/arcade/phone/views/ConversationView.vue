<!--
  Ein Chat (direkt oder Gruppe). Läuft darin ein Anruf, steht oben das Anruf-Panel (Teilnehmer, wer spricht,
  stumm, Freunde hinzufügen, auflegen) – darunter geht der Chat normal weiter, man schreibt also auch während des Anrufs.
  Anrufstart/-ende und Gruppenänderungen stehen als Systemzeilen im Verlauf, Lobby-Einladungen als Karte mit BEITRETEN.
-->
<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import Avatar from '../parts/Avatar.vue'
import ConvAvatar from '../parts/ConvAvatar.vue'
import PickFriends from '../parts/PickFriends.vue'
import { games } from '../../games'
import {
  social,
  me,
  conversation,
  conversationTitle,
  otherMember,
  callIn,
  viewConversation,
  loadOlder,
  sendMessage,
  canInvite,
  inviteToLobby,
  startCall,
  joinCall,
  declineCall,
  leaveCall,
  toggleMute,
  addToCall,
  addToGroup,
  leaveGroup,
  renameGroup,
  createGroup,
  removeFriend,
  MAX_GROUP,
} from '../../core/social.js'

const props = defineProps({ id: { type: Number, required: true } })
const emit = defineEmits(['back', 'open', 'launch'])

const INVITE_TTL = 2 * 60 * 60 * 1000 // Lobby-Einladungen gelten 2 Stunden

const draft = ref('')
const sheet = ref(null) // null | menu | add-group | add-call | new-group | rename
const renameText = ref('')
const now = ref(Date.now())
const messagesRef = ref(null)
const inputRef = ref(null)
let clock = null

const conv = computed(() => conversation(props.id))
const box = computed(() => social.messages[props.id] ?? { list: [], done: false, loading: true })
const call = computed(() => callIn(props.id))
const inCall = computed(() => !!call.value && call.value.id === social.myCallId)
const ringingMe = computed(() => call.value?.ringing.includes(me()) && !inCall.value)
const other = computed(() => otherMember(conv.value))
const friend = computed(() => social.friends.find((f) => f.id === other.value?.id) ?? null)
const isGroup = computed(() => conv.value?.kind === 'group')
const canTalk = computed(() => isGroup.value || !!friend.value)

const gameTitle = (id) => games.find((g) => g.id === id)?.title ?? id
const gameIcon = (id) => games.find((g) => g.id === id)?.icon
const nameOf = (id) => conv.value?.members.find((m) => m.id === id)?.username ?? social.friends.find((f) => f.id === id)?.username ?? '?'

const subtitle = computed(() => {
  if (!conv.value) return ''
  if (isGroup.value) {
    const online = conv.value.members.filter((m) => m.id === me() || social.friends.find((f) => f.id === m.id)?.online).length
    return `${conv.value.members.length} Mitglieder · ${online} online`
  }
  const f = friend.value
  if (!f) return 'nicht mehr befreundet'
  if (!f.online) return 'offline'
  return f.presence?.game ? `spielt ${gameTitle(f.presence.game)}` : 'online · im Arcade'
})

// ---------- Verlauf ----------
/** Nachrichten mit Gruppierung: Absendername nur beim ersten Beitrag einer Folge, Datumszeile bei neuem Tag. */
const items = computed(() => {
  const out = []
  let prev = null
  for (const m of box.value.list) {
    const day = new Date(m.at).toDateString()
    if (!prev || new Date(prev.at).toDateString() !== day) out.push({ key: `d${m.id}`, type: 'day', label: dayLabel(m.at) })
    const first = !prev || prev.from !== m.from || prev.kind !== 'text' || m.at - prev.at > 5 * 60 * 1000
    out.push({ key: m.id, type: m.kind, m, mine: m.from === me(), first })
    prev = m
  }
  return out
})

function dayLabel(at) {
  const d = new Date(at)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86400000)
  if (d.toDateString() === today.toDateString()) return 'HEUTE'
  if (d.toDateString() === yesterday.toDateString()) return 'GESTERN'
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const time = (at) => new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })

/** Gelesen: im Direktchat vom anderen, in Gruppen "gesehen von n" an meiner letzten Nachricht. */
const lastMine = computed(() => [...box.value.list].reverse().find((m) => m.from === me() && m.kind !== 'system')?.id ?? null)
function readBy(m) {
  const reads = conv.value?.reads ?? {}
  return conv.value.members.filter((x) => x.id !== me() && (reads[x.id] ?? 0) >= m.id)
}

function systemIcon(m) {
  const kind = m.data?.call
  if (kind === 'start') return 'mdi-phone-outgoing'
  if (kind === 'end') return 'mdi-phone-hangup'
  if (kind === 'missed') return 'mdi-phone-missed'
  if (kind === 'declined') return 'mdi-phone-cancel'
  if (/verlassen/.test(m.text)) return 'mdi-account-arrow-right'
  if (/hinzugefügt/.test(m.text)) return 'mdi-account-plus'
  if (/umbenannt|Gruppennamen/.test(m.text)) return 'mdi-pencil'
  return 'mdi-account-group'
}

const inviteExpired = (m) => now.value - m.at > INVITE_TTL
const inviteIsMine = (m) => m.data?.lobby && m.data.lobby === social.presence.lobby

function scrollDown(force = false) {
  nextTick(() => {
    const el = messagesRef.value
    if (!el) return
    if (force || el.scrollHeight - el.scrollTop - el.clientHeight < 140) el.scrollTop = el.scrollHeight
  })
}

let keepOffset = null
function onScroll() {
  const el = messagesRef.value
  if (el && el.scrollTop < 40 && !box.value.done && !box.value.loading) {
    keepOffset = el.scrollHeight - el.scrollTop
    loadOlder(props.id)
  }
}

watch(
  () => box.value.list.length,
  (n, old) => {
    const el = messagesRef.value
    if (keepOffset != null && el) {
      nextTick(() => {
        el.scrollTop = el.scrollHeight - keepOffset
        keepOffset = null
      })
    } else scrollDown(!old)
  },
)

watch(
  () => props.id,
  (id) => {
    viewConversation(id)
    sheet.value = null
    draft.value = ''
    scrollDown(true)
  },
  { immediate: true },
)

function send() {
  if (draft.value.trim() && sendMessage(props.id, draft.value)) {
    draft.value = ''
    scrollDown(true)
  }
}

// ---------- Anruf ----------
const callTime = computed(() => {
  if (!call.value) return ''
  const s = Math.max(0, Math.floor((now.value - call.value.startedAt) / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

const ringingOthers = computed(() => (call.value?.ringing ?? []).filter((id) => id !== me()))
const callMemberIds = computed(() => [...(call.value?.participants.map((p) => p.id) ?? []), ...(call.value?.ringing ?? [])])
const room = computed(() => MAX_GROUP - (conv.value?.members.length ?? 0))

function onAddToCall(ids) {
  sheet.value = null
  addToCall(ids)
}

// ---------- Menü ----------
const memberIds = computed(() => conv.value?.members.map((m) => m.id) ?? [])

function onAddToGroup(ids) {
  sheet.value = null
  addToGroup(props.id, ids)
}

async function onNewGroup(ids, name) {
  sheet.value = null
  const id = await createGroup([other.value.id, ...ids], name)
  if (id) emit('open', id)
}

function startRename() {
  renameText.value = conv.value?.name ?? ''
  sheet.value = 'rename'
}

function saveRename() {
  renameGroup(props.id, renameText.value)
  sheet.value = null
}

function onLeave() {
  leaveGroup(props.id)
  emit('back')
}

function onRemoveFriend() {
  if (friend.value) removeFriend(friend.value.id)
  sheet.value = null
}

function invite() {
  inviteToLobby({ conversationId: props.id })
}

onMounted(() => {
  clock = setInterval(() => (now.value = Date.now()), 1000)
  nextTick(() => inputRef.value?.focus())
})
onBeforeUnmount(() => {
  clearInterval(clock)
  viewConversation(null)
})
</script>

<template>
  <section v-if="conv" class="page page--chat">
    <header class="chat-head">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="emit('back')"><v-icon icon="mdi-chevron-left" size="28" /></button>
      <ConvAvatar :conversation="conv" :size="32" />
      <span class="chat-head__main">
        <span class="row__name">{{ conversationTitle(conv) }}</span>
        <span class="row__sub" :class="{ 'row__sub--game': friend?.presence?.game }">{{ subtitle }}</span>
      </span>
      <button
        type="button"
        class="icon-btn icon-btn--call"
        :aria-label="call ? 'Anruf beitreten' : 'Anrufen'"
        :title="call ? 'Anruf beitreten' : 'Anrufen'"
        :disabled="!canTalk || inCall"
        @click="startCall(id)"
      >
        <v-icon :icon="call ? 'mdi-phone-in-talk' : 'mdi-phone'" size="20" />
      </button>
      <button type="button" class="icon-btn icon-btn--invite" aria-label="In meine Lobby einladen" :title="canInvite() ? 'In meine Lobby einladen' : 'Du bist in keiner Lobby'" :disabled="!canTalk || !canInvite()" @click="invite">
        <v-icon icon="mdi-gamepad-variant" size="20" />
      </button>
      <button type="button" class="icon-btn" aria-label="Mehr" @click="sheet = sheet === 'menu' ? null : 'menu'"><v-icon icon="mdi-dots-vertical" size="20" /></button>
    </header>

    <!-- ===== Anruf in diesem Chat ===== -->
    <Transition name="drop">
      <div v-if="call" class="callpanel" :class="{ 'callpanel--in': inCall }">
        <div class="callpanel__top">
          <span class="callpanel__live"><i />{{ inCall ? 'VOICE' : 'LÄUFT' }}</span>
          <span class="callpanel__time">{{ callTime }}</span>
        </div>
        <div class="callpanel__people">
          <div v-for="p in call.participants" :key="p.id" class="callpanel__person">
            <Avatar :name="p.username" :size="46" :speaking="!!social.speaking[p.id]" :muted="p.muted" />
            <span>{{ p.id === me() ? 'Du' : p.username }}</span>
          </div>
          <div v-for="rid in ringingOthers" :key="`r${rid}`" class="callpanel__person callpanel__person--ringing">
            <Avatar :name="nameOf(rid)" :size="46" />
            <span>klingelt …</span>
          </div>
        </div>
        <div class="callpanel__controls">
          <template v-if="inCall">
            <button type="button" class="cbtn" :class="{ 'cbtn--on': social.muted }" :aria-pressed="social.muted" :title="social.muted ? 'Stummschaltung aufheben' : 'Stummschalten'" @click="toggleMute">
              <v-icon :icon="social.muted ? 'mdi-microphone-off' : 'mdi-microphone'" size="20" />
            </button>
            <button type="button" class="cbtn" title="Freunde hinzufügen" :disabled="room <= 0 && isGroup" @click="sheet = 'add-call'">
              <v-icon icon="mdi-account-plus" size="20" />
            </button>
            <button type="button" class="cbtn cbtn--end" title="Auflegen" @click="leaveCall"><v-icon icon="mdi-phone-hangup" size="20" /></button>
          </template>
          <template v-else>
            <button type="button" class="pill pill--green pill--big" @click="joinCall(call.id)"><v-icon icon="mdi-phone" size="15" /> BEITRETEN</button>
            <button v-if="ringingMe" type="button" class="pill pill--red pill--big" @click="declineCall(call.id)">ABLEHNEN</button>
          </template>
        </div>
      </div>
    </Transition>

    <!-- ===== Verlauf ===== -->
    <div ref="messagesRef" class="messages" @scroll.passive="onScroll">
      <div v-if="box.loading && !box.list.length" class="messages__more">lade …</div>
      <div v-else-if="box.done && !box.list.length" class="empty empty--chat">
        <ConvAvatar :conversation="conv" :size="76" :show-status="false" />
        <p>
          Das ist der Anfang deines Chats mit <b>{{ conversationTitle(conv) }}</b>. Sag hallo! 👋
        </p>
      </div>
      <div v-else-if="box.loading" class="messages__more">lade …</div>

      <template v-for="it in items" :key="it.key">
        <div v-if="it.type === 'day'" class="day"><span>{{ it.label }}</span></div>

        <div v-else-if="it.type === 'system'" class="sysline" :class="{ 'sysline--call': it.m.data?.call, 'sysline--missed': it.m.data?.call === 'missed' }">
          <v-icon :icon="systemIcon(it.m)" size="14" />
          <span>{{ it.m.text }}</span>
          <time>{{ time(it.m.at) }}</time>
        </div>

        <div v-else-if="it.type === 'invite'" class="invite-card" :class="{ 'invite-card--mine': it.mine }">
          <div class="invite-card__head">
            <img v-if="gameIcon(it.m.data?.game)" :src="gameIcon(it.m.data?.game)" alt="" />
            <span>
              <small>{{ it.mine ? 'DU HAST EINGELADEN' : `${nameOf(it.m.from).toUpperCase()} LÄDT EIN` }}</small>
              <b>{{ gameTitle(it.m.data?.game) }}</b>
              <span>Lobby {{ it.m.data?.lobby }} · {{ time(it.m.at) }}</span>
            </span>
          </div>
          <button v-if="inviteIsMine(it.m)" type="button" class="pill pill--ghost pill--block" disabled>DU BIST IN DIESER LOBBY</button>
          <button v-else-if="inviteExpired(it.m)" type="button" class="pill pill--ghost pill--block" disabled>ABGELAUFEN</button>
          <button v-else type="button" class="pill pill--gold pill--block" @click="emit('launch', it.m.data.game, it.m.data.lobby)">BEITRETEN</button>
        </div>

        <div v-else class="bubble" :class="[it.mine ? 'bubble--me' : 'bubble--them', { 'bubble--first': it.first }]">
          <span v-if="isGroup && !it.mine && it.first" class="bubble__author">{{ nameOf(it.m.from) }}</span>
          <span class="bubble__text">{{ it.m.text }}</span>
          <span class="bubble__meta">
            {{ time(it.m.at) }}
            <v-icon v-if="it.mine && !isGroup" :icon="readBy(it.m).length ? 'mdi-check-all' : 'mdi-check'" size="12" :class="{ bubble__read: readBy(it.m).length }" />
          </span>
          <span v-if="it.mine && isGroup && it.m.id === lastMine && readBy(it.m).length" class="bubble__seen">
            gesehen von {{ readBy(it.m).length === conv.members.length - 1 ? 'allen' : readBy(it.m).map((x) => x.username).join(', ') }}
          </span>
        </div>
      </template>
    </div>

    <form class="composer" @submit.prevent="send">
      <input
        ref="inputRef"
        v-model="draft"
        class="composer__input"
        maxlength="500"
        :disabled="!canTalk"
        :placeholder="canTalk ? `Nachricht an ${conversationTitle(conv)}` : 'Ihr seid nicht mehr befreundet'"
        autocomplete="off"
        aria-label="Nachricht"
      />
      <button type="submit" class="composer__send" :disabled="!draft.trim() || social.status !== 'online'" aria-label="Senden"><v-icon icon="mdi-send" size="20" /></button>
    </form>

    <!-- ===== Blätter ===== -->
    <Transition name="sheet">
      <div v-if="sheet === 'menu'" class="sheet-wrap" @click.self="sheet = null">
        <div class="sheet">
          <div class="sheet__head"><span class="sheet__title">{{ conversationTitle(conv) }}</span></div>
          <template v-if="isGroup">
            <div class="members">
              <span v-for="m in conv.members" :key="m.id" class="members__item">
                <Avatar :name="m.username" :size="26" />
                {{ m.id === me() ? 'Du' : m.username }}
              </span>
            </div>
            <button type="button" class="menu-item" :disabled="room <= 0" @click="sheet = 'add-group'">
              <v-icon icon="mdi-account-plus" size="22" /><span><b>Mitglieder hinzufügen</b><small>noch {{ room }} Plätze frei</small></span>
            </button>
            <button type="button" class="menu-item" @click="startRename">
              <v-icon icon="mdi-pencil" size="22" /><span><b>Gruppe umbenennen</b><small>{{ conv.name || 'ohne Namen' }}</small></span>
            </button>
            <button type="button" class="menu-item menu-item--danger" @click="onLeave">
              <v-icon icon="mdi-exit-run" size="22" /><span><b>Gruppe verlassen</b><small>Du bekommst keine Nachrichten mehr</small></span>
            </button>
          </template>
          <template v-else>
            <button type="button" class="menu-item" :disabled="!friend" @click="sheet = 'new-group'">
              <v-icon icon="mdi-account-multiple-plus" size="22" /><span><b>Gruppe erstellen</b><small>mit {{ other?.username }} und weiteren Freunden</small></span>
            </button>
            <button v-if="friend" type="button" class="menu-item menu-item--danger" @click="onRemoveFriend">
              <v-icon icon="mdi-account-remove" size="22" /><span><b>Freund entfernen</b><small>Der Chatverlauf bleibt erhalten</small></span>
            </button>
          </template>
        </div>
      </div>
    </Transition>

    <Transition name="sheet">
      <div v-if="sheet === 'rename'" class="sheet-wrap" @click.self="sheet = null">
        <form class="sheet" @submit.prevent="saveRename">
          <div class="sheet__head"><span class="sheet__title">GRUPPE UMBENENNEN</span></div>
          <input v-model="renameText" class="field" maxlength="32" placeholder="Gruppenname" />
          <button type="submit" class="btn btn--primary btn--block">SPEICHERN</button>
        </form>
      </div>
    </Transition>

    <Transition name="sheet">
      <PickFriends v-if="sheet === 'add-group'" title="HINZUFÜGEN" confirm="HINZUFÜGEN" :exclude="memberIds" :max="room" @done="onAddToGroup" @close="sheet = null" />
    </Transition>
    <Transition name="sheet">
      <PickFriends v-if="sheet === 'new-group'" title="NEUE GRUPPE" confirm="GRUPPE ERSTELLEN" with-name :exclude="memberIds" :max="MAX_GROUP - 2" @done="onNewGroup" @close="sheet = null" />
    </Transition>
    <Transition name="sheet">
      <PickFriends
        v-if="sheet === 'add-call'"
        :title="isGroup ? 'ZUM ANRUF HOLEN' : 'ZUM ANRUF HINZUFÜGEN'"
        :confirm="isGroup ? 'ANRUFEN' : 'GRUPPENANRUF STARTEN'"
        :exclude="[me(), ...callMemberIds]"
        :max="isGroup ? MAX_GROUP - callMemberIds.length : MAX_GROUP - 2"
        @done="onAddToCall"
        @close="sheet = null"
      />
    </Transition>
  </section>
  <section v-else class="page">
    <div class="empty">
      <p>Dieser Chat ist nicht mehr verfügbar.</p>
      <button type="button" class="pill pill--ghost" @click="emit('back')">ZURÜCK</button>
    </div>
  </section>
</template>
