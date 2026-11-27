<!--
  Reiter CHATS (wie die Direktnachrichten bei Discord): alle Direkt- und Gruppenchats, neueste oben,
  mit Vorschau, Ungelesen-Zähler und laufenden Anrufen. "+" erstellt eine Gruppe.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import ConvAvatar from '../parts/ConvAvatar.vue'
import chatsLogo from '../chats-logo.webp'
import PickFriends from '../parts/PickFriends.vue'
import { social, me, callIn, conversationTitle, createGroup } from '../../core/social.js'

const emit = defineEmits(['open'])

const picking = ref(false)
const filter = ref('')
const now = ref(Date.now())
let clock = null

const list = computed(() => {
  const f = filter.value.trim().toLowerCase()
  return social.conversations.filter((c) => !f || conversationTitle(c).toLowerCase().includes(f))
})

function preview(c) {
  const m = c.last
  if (!m) return c.kind === 'group' ? 'Gruppe erstellt' : ''
  if (m.kind === 'system') return m.text
  if (m.kind === 'invite') return m.from === me() ? 'Du hast eine Lobby-Einladung gesendet' : '🎮 Lobby-Einladung'
  const who = m.from === me() ? 'Du' : c.kind === 'group' ? c.members.find((x) => x.id === m.from)?.username : null
  return who ? `${who}: ${m.text}` : m.text
}

function shortTime(at) {
  const diff = (now.value - at) / 1000
  if (diff < 60) return 'jetzt'
  if (diff < 3600) return `${Math.floor(diff / 60)} min`
  if (diff < 86400) return new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return new Date(at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
}

async function create(ids, name) {
  picking.value = false
  const id = await createGroup(ids, name)
  if (id) emit('open', id)
}

onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 30000)))
onBeforeUnmount(() => clearInterval(clock))
</script>

<template>
  <section class="page">
    <header class="head">
      <div class="brand brand--img">
        <h1 class="brand__title"><img :src="chatsLogo" alt="Chats" class="brand__img" draggable="false" /></h1>
        <span class="brand__sub">{{ social.conversations.length }} AKTIV</span>
      </div>
      <button type="button" class="icon-btn icon-btn--round" aria-label="Neue Gruppe" title="Neue Gruppe" :disabled="!social.friends.length" @click="picking = true">
        <v-icon icon="mdi-account-multiple-plus" size="20" />
      </button>
    </header>

    <div class="search">
      <v-icon icon="mdi-magnify" size="18" />
      <input v-model="filter" class="search__input" placeholder="Chats durchsuchen …" aria-label="Chats durchsuchen" />
    </div>

    <ul class="list">
      <li v-if="!social.conversations.length" class="empty">
        <v-icon icon="mdi-forum-outline" size="44" />
        <p>Noch keine Chats.<br />Schreib einem Freund oder erstelle mit <b>+</b> eine Gruppe.</p>
      </li>
      <li v-for="c in list" :key="c.id" class="row">
        <button type="button" class="row__open" @click="emit('open', c.id)">
          <ConvAvatar :conversation="c" />
          <span class="row__main">
            <span class="row__name">
              {{ conversationTitle(c) }}
              <span v-if="c.kind === 'group'" class="row__count">{{ c.members.length }}</span>
            </span>
            <span class="row__sub" :class="{ 'row__sub--unread': c.unread, 'row__sub--system': c.last?.kind === 'system' }">{{ preview(c) }}</span>
          </span>
          <span class="row__side">
            <span class="row__time">{{ shortTime(c.lastAt) }}</span>
            <span v-if="callIn(c.id)" class="tag tag--live">
              <v-icon icon="mdi-phone-in-talk" size="11" />
              {{ callIn(c.id).participants.length }}
            </span>
            <span v-else-if="c.unread" class="badge">{{ c.unread > 99 ? '99+' : c.unread }}</span>
          </span>
        </button>
      </li>
    </ul>

    <Transition name="sheet">
      <PickFriends v-if="picking" title="NEUE GRUPPE" confirm="GRUPPE ERSTELLEN" with-name @done="create" @close="picking = false" />
    </Transition>
  </section>
</template>
