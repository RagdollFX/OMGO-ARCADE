<!-- Ein Inventarplatz: Voxel-Icon, Anzahl, Tastenkürzel, Füllstand (Gießkanne) und Tooltip beim Überfahren. -->
<script setup>
import { computed, inject } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { ITEMS } from '../shared/items.js'
import { TOOL_LEVELS } from '../shared/config.js'

const props = defineProps({
  item: { type: Object, default: null },
  index: { type: Number, required: true },
  active: { type: Boolean, default: false },
  keyLabel: { type: String, default: '' },
  drop: { type: Boolean, default: false },
})
const store = useFarmStore()
const tip = inject('farmTooltip', null)
const def = computed(() => (props.item ? ITEMS[props.item.id] : null))
const icon = computed(() => (def.value ? store.iconOf(def.value.icon) : null))
const water = computed(() => {
  if (def.value?.tool !== 'can') return null
  store.rev
  const cap = TOOL_LEVELS.can[store.state.tools.can - 1].capacity
  return Math.round((store.clock.water / cap) * 100)
})
</script>

<template>
  <div
    class="f-slot"
    :class="{ 'f-slot--active': active, 'f-slot--drop': drop }"
    :data-slot="index"
    @mouseenter="tip?.show(def, $event, item)"
    @mouseleave="tip?.hide()"
  >
    <img v-if="icon" :src="icon" :alt="def.name" draggable="false" />
    <span v-else-if="def" class="f-slot__fallback">{{ def.name.slice(0, 2) }}</span>
    <span v-if="keyLabel" class="f-slot__key">{{ keyLabel }}</span>
    <span v-if="item && item.n > 1" class="f-slot__n">{{ item.n }}</span>
    <span v-if="water !== null" class="f-slot__bar"><i :style="{ width: `${water}%` }" /></span>
  </div>
</template>

<style scoped>
.f-slot__fallback {
  font-weight: 800;
  font-size: 13px;
}
</style>
