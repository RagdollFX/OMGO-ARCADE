<!--
  Reiter FREUNDE: Spieler hinzufügen, Freundesliste mit Status.
  Bin ich in einer Multiplayer-Lobby, hat jeder Online-Freund einen EINLADEN-Knopf (wie bei Steam);
  ist ein Freund in einer Lobby, kann ich BEITRETEN. Tippen auf einen Freund öffnet den Direktchat.
-->
<script setup>
import { ref, computed } from 'vue'
import Avatar from '../parts/Avatar.vue'
import friendsLogo from '../friends-logo.webp'
import { games } from '../../games'
import { account } from '../../core/account.js'
import { social, addFriend, canInvite, inviteToLobby } from '../../core/social.js'

const emit = defineEmits(['open-dm', 'launch'])

const addName = ref('')
const sent = ref({}) // friendId → Zeitpunkt der Einladung (Knopf zeigt kurz "GESENDET")

const gameTitle = (id) => games.find((g) => g.id === id)?.title ?? id
const gameIcon = (id) => games.find((g) => g.id === id)?.icon

const inLobby = computed(() => canInvite())

const sorted = computed(() =>
  [...social.friends].sort(
    (a, b) => Number(b.online) - Number(a.online) || Number(!!b.presence?.game) - Number(!!a.presence?.game) || a.username.localeCompare(b.username),
  ),
)
const onlineCount = computed(() => social.friends.filter((f) => f.online).length)

function statusOf(f) {
  if (!f.online) return 'offline'
  return f.presence?.game ? 'game' : 'online'
}

function statusText(f) {
  if (!f.online) return 'offline'
  const parts = []
  if (f.presence?.game) parts.push(`spielt ${gameTitle(f.presence.game)}`)
  else parts.push('online · im Arcade')
  if (f.inCall) parts.push('im Anruf')
  return parts.join(' · ')
}

/** Freund ist in derselben Lobby wie ich */
const together = (f) => f.presence?.lobby && f.presence.lobby === social.presence.lobby

function submitAdd() {
  const name = addName.value.trim()
  if (!name) return
  addFriend(name)
  addName.value = ''
}

function invite(f) {
  if (inviteToLobby({ friend: f.id })) {
    sent.value = { ...sent.value, [f.id]: Date.now() }
    setTimeout(() => {
      const { [f.id]: _, ...rest } = sent.value
      sent.value = rest
    }, 8000)
  }
}
</script>

<template>
  <section class="page">
    <header class="head">
      <div class="brand brand--img">
        <h1 class="brand__title"><img :src="friendsLogo" alt="Friends" class="brand__img" draggable="false" /></h1>
      </div>
      <div class="me-chip">
        <Avatar :name="account.user?.username" :size="28" />
        <span class="me-chip__name">{{ account.user?.username }}</span>
        <span class="dot" :class="{ 'dot--on': social.status === 'online' }" />
      </div>
    </header>

    <form class="add" @submit.prevent="submitAdd">
      <v-icon icon="mdi-account-plus" size="18" class="add__icon" />
      <input v-model="addName" class="add__input" maxlength="16" placeholder="Spieler hinzufügen …" autocomplete="off" spellcheck="false" aria-label="Benutzername des Spielers" />
      <button type="submit" class="add__btn" :disabled="!addName.trim() || social.status !== 'online'">ADD</button>
    </form>

    <!-- In einer Lobby: Freunde direkt einladen -->
    <div v-if="inLobby" class="lobby-card">
      <img v-if="gameIcon(social.presence.game)" :src="gameIcon(social.presence.game)" alt="" />
      <span class="lobby-card__text">
        <b>{{ gameTitle(social.presence.game) }} · Lobby {{ social.presence.lobby }}</b>
        <span>Lade Freunde direkt in deine Lobby ein</span>
      </span>
      <v-icon icon="mdi-account-arrow-down" size="22" class="lobby-card__icon" />
    </div>

    <div class="section-label">
      <span>FREUNDE</span>
      <span class="section-label__count">{{ onlineCount }} ONLINE</span>
    </div>

    <ul class="list">
      <li v-if="!social.friends.length" class="empty">
        <v-icon icon="mdi-account-group" size="44" />
        <p>Noch keine Freunde.<br />Füge Spieler oben über ihren Benutzernamen hinzu.</p>
      </li>
      <li v-for="f in sorted" :key="f.id" class="row" :class="{ 'row--off': !f.online }">
        <button type="button" class="row__open" :aria-label="`Chat mit ${f.username}`" @click="emit('open-dm', f.id)">
          <Avatar :name="f.username" :status="statusOf(f)" />
          <span class="row__main">
            <span class="row__name">
              {{ f.username }}
              <v-icon v-if="f.inCall" icon="mdi-phone-in-talk" size="13" class="row__call" />
            </span>
            <span class="row__sub" :class="{ 'row__sub--game': f.presence?.game }">{{ statusText(f) }}</span>
          </span>
        </button>
        <span class="row__side">
          <template v-if="inLobby && f.online">
            <span v-if="together(f)" class="tag tag--cyan">IN DEINER LOBBY</span>
            <button v-else type="button" class="pill" :class="sent[f.id] ? 'pill--done' : 'pill--gold'" :disabled="!!sent[f.id]" @click="invite(f)">
              <v-icon :icon="sent[f.id] ? 'mdi-check-bold' : 'mdi-email-arrow-right'" size="13" />
              {{ sent[f.id] ? 'GESENDET' : 'EINLADEN' }}
            </button>
          </template>
          <button v-else-if="f.presence?.lobby" type="button" class="pill pill--cyan" @click="emit('launch', f.presence.game, f.presence.lobby)">BEITRETEN</button>
        </span>
      </li>
    </ul>
  </section>
</template>
