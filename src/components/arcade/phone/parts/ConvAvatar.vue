<!-- Bild einer Konversation: Direktchat = Avatar des Freundes, Gruppe = zwei überlappende Avatare. -->
<script setup>
import { computed } from 'vue'
import Avatar from './Avatar.vue'
import { social, me } from '../../core/social.js'

const props = defineProps({
  conversation: { type: Object, required: true },
  size: { type: Number, default: 44 },
  showStatus: { type: Boolean, default: true },
})

const others = computed(() => props.conversation.members.filter((m) => m.id !== me()))

function status(id) {
  const f = social.friends.find((x) => x.id === id)
  if (!f) return null
  if (!f.online) return 'offline'
  return f.presence?.game ? 'game' : 'online'
}
</script>

<template>
  <Avatar
    v-if="conversation.kind === 'dm'"
    :name="others[0]?.username ?? '?'"
    :size="size"
    :status="showStatus ? status(others[0]?.id) : null"
  />
  <span v-else class="conv-avatar" :style="{ '--size': `${size}px` }" aria-hidden="true">
    <Avatar :name="others[0]?.username ?? '?'" :size="Math.round(size * 0.68)" class="conv-avatar__a" />
    <Avatar :name="others[1]?.username ?? conversation.name ?? '?'" :size="Math.round(size * 0.68)" class="conv-avatar__b" />
    <span v-if="others.length > 2" class="conv-avatar__more">+{{ others.length - 1 }}</span>
  </span>
</template>
