<!--
  OMGO CRAWLER – kleines Item-Abzeichen fürs HUD, die Tab-Übersicht und die Sammlung.
  Farbe und Umriss kommen aus dem icon des Items (items.js), dazu zwei Buchstaben aus dem Namen.
  Ohne Item (unentdeckt) bleibt nur eine dunkle Silhouette.
-->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  icon: { type: Object, default: null },
  name: { type: String, default: '' },
  size: { type: Number, default: 26 },
  hidden: { type: Boolean, default: false },
})
const ROUND = new Set(['sphere', 'heart', 'coin', 'torus', 'hook', 'skull', 'jar'])
const DIAMOND = new Set(['tetra', 'octa', 'spiky', 'cone', 'blade'])
const shape = computed(() => (props.hidden || !props.icon ? 'square' : ROUND.has(props.icon.shape) ? 'round' : DIAMOND.has(props.icon.shape) ? 'diamond' : 'square'))
const letters = computed(() => {
  if (props.hidden) return '?'
  const words = props.name.split(/[\s-]+/).filter((w) => /^[A-Za-zÄÖÜäöü]/.test(w) && w.length > 2)
  const src = words.length ? words[words.length - 1] : props.name
  return src.slice(0, 2).toUpperCase()
})
const style = computed(() => ({ '--ic': props.hidden ? '#3a3034' : props.icon?.color ?? '#888', '--sz': `${props.size}px` }))
</script>

<template>
  <span class="badge" :class="[`badge--${shape}`, { 'badge--hidden': hidden }]" :style="style" :title="hidden ? '' : name">
    <i />
    <b>{{ letters }}</b>
  </span>
</template>

<style scoped>
.badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--sz);
  height: var(--sz);
  flex: none;
}
.badge i {
  position: absolute;
  inset: 0;
  border: 2px solid var(--ic);
  background: radial-gradient(circle at 35% 30%, var(--ic), color-mix(in srgb, var(--ic) 35%, #000));
  box-shadow: 0 0 8px color-mix(in srgb, var(--ic) 60%, transparent);
}
.badge--round i {
  border-radius: 50%;
}
.badge--diamond i {
  inset: 14%;
  transform: rotate(45deg);
}
.badge--hidden i {
  background: #140c0e;
  box-shadow: none;
}
.badge b {
  position: relative;
  font-family: var(--c-font, monospace);
  font-weight: normal;
  font-size: calc(var(--sz) * 0.3);
  color: #fff;
  text-shadow: 1px 1px 0 #000, -1px -1px 0 #000;
}
.badge--hidden b {
  color: #5a4a4e;
  text-shadow: none;
}
</style>
