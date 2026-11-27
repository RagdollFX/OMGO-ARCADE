<!--
  Avatar im Handy: Initiale auf einer Farbe aus dem Namen (immer gleich für denselben Spieler).
  status: null | online | game | offline (Punkt unten rechts), speaking: grüner Ring wie bei Discord.
-->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, default: '' },
  size: { type: Number, default: 44 },
  status: { type: String, default: null },
  speaking: { type: Boolean, default: false },
  muted: { type: Boolean, default: false },
})

const COLORS = ['#ff3fa4', '#2fd3ff', '#ffc531', '#8a5cff', '#3ee08f', '#ff7a3d', '#ff5a7a', '#4d8bff']

const style = computed(() => {
  let h = 0
  for (const ch of props.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return {
    '--avatar': COLORS[h % COLORS.length],
    '--size': `${props.size}px`,
  }
})
</script>

<template>
  <span class="avatar" :class="{ 'avatar--speaking': speaking, 'avatar--off': status === 'offline' }" :style="style" aria-hidden="true">
    {{ name?.[0]?.toUpperCase() ?? '?' }}
    <span v-if="status" class="avatar__dot" :class="`avatar__dot--${status}`" />
    <span v-if="muted" class="avatar__muted"><v-icon icon="mdi-microphone-off" size="11" /></span>
  </span>
</template>
