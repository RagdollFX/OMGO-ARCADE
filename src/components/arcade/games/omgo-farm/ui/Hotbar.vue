<!-- Hotbar: neun Plätze am unteren Rand, Tasten 1–9 oder Klick wählen den Gegenstand in der Hand. -->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { INVENTORY } from '../shared/config.js'
import ItemSlot from './ItemSlot.vue'

const store = useFarmStore()
const slots = computed(() => {
  store.rev
  return store.state.inventory.slots.slice(0, INVENTORY.hotbar).map((s) => (s ? { ...s } : null))
})
const selected = computed(() => {
  store.rev
  return store.state.selected
})
</script>

<template>
  <div class="hotbar f-card">
    <ItemSlot
      v-for="(s, i) in slots"
      :key="i"
      :item="s"
      :index="i"
      :active="selected === i"
      :key-label="String(i + 1)"
      @click="store.select(i)"
    />
  </div>
</template>

<style scoped>
.hotbar {
  position: absolute;
  left: 50%;
  bottom: 12px;
  translate: -50% 0;
  display: flex;
  gap: 6px;
  padding: 8px;
  max-width: calc(100% - 12px);
  z-index: 5;
}
@container (max-width: 640px) {
  .hotbar { gap: 3px; padding: 5px; }
  .hotbar :deep(.f-slot) {
    width: min(42px, calc((100cqw - 52px) / 9));
    height: auto;
    aspect-ratio: 1;
  }
  .hotbar :deep(.f-slot img) {
    width: 85%;
    height: 85%;
  }
}
</style>
