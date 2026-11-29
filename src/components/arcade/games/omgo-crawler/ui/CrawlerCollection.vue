<!--
  OMGO CRAWLER – Sammlung: alle Items des Verlieses. Entdeckte (schon einmal aufgehoben) zeigen Icon, Name,
  Kurztext und Wirkung, alle anderen nur eine Silhouette.
  Gesperrte Items sehen aus wie unentdeckte; dass es mehr gibt, verrät nur der Zähler.
-->
<script setup>
import { computed, ref } from 'vue'
import { describe, ITEMS, ITEM_IDS } from '../items.js'
import ItemBadge from './ItemBadge.vue'

const props = defineProps({ discovered: { type: Array, default: () => [] } })
const emit = defineEmits(['close'])

const GROUPS = [
  ['passive', 'GEGENSTÄNDE'],
  ['active', 'AKTIV · TASTE E'],
  ['talisman', 'TALISMANE'],
]
const found = computed(() => new Set(props.discovered))
const groups = computed(() => GROUPS.map(([type, label]) => ({ type, label, items: ITEM_IDS.filter((id) => ITEMS[id].type === type && id !== 'trockenfleisch').map((id) => ({ ...ITEMS[id], seen: found.value.has(id) })) })))
const total = ITEM_IDS.length - 1
const count = computed(() => ITEM_IDS.filter((id) => id !== 'trockenfleisch' && found.value.has(id)).length)
const sel = ref(null)
</script>

<template>
  <div class="coll" @pointerdown.stop>
    <div class="coll__head">
      <div class="coll__title">SAMMLUNG</div>
      <div class="coll__count">{{ count }} / {{ total }} ENTDECKT</div>
      <button class="coll__close" @click="emit('close')">ZURÜCK</button>
    </div>
    <div class="coll__body">
      <div v-for="g in groups" :key="g.type" class="coll__group">
        <div class="coll__label">{{ g.label }}</div>
        <div class="coll__grid">
          <button v-for="it in g.items" :key="it.id" class="coll__cell" :class="{ on: sel === it.id, seen: it.seen }" @click="sel = it.seen ? it.id : null">
            <ItemBadge :icon="it.icon" :name="it.name" :size="38" :hidden="!it.seen" />
          </button>
        </div>
      </div>
    </div>
    <div class="coll__detail">
      <template v-if="sel">
        <ItemBadge :icon="ITEMS[sel].icon" :name="ITEMS[sel].name" :size="44" />
        <div>
          <div class="coll__name">{{ ITEMS[sel].name.toUpperCase() }}</div>
          <div class="coll__short">„{{ ITEMS[sel].short }}“</div>
          <div class="coll__desc">{{ describe(sel) }}</div>
        </div>
      </template>
      <div v-else class="coll__hint">Im Verlies liegt mehr, als du bisher gesehen hast.</div>
    </div>
  </div>
</template>

<style scoped>
.coll {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 22px;
  background: radial-gradient(ellipse at 50% 30%, rgba(60, 4, 10, 0.94), rgba(6, 2, 4, 0.98));
  font-family: var(--c-font);
  color: #e8dada;
  cursor: default;
  overflow: auto;
}
.coll__head {
  display: flex;
  align-items: center;
  gap: 16px;
}
.coll__title {
  font-size: 16px;
  color: var(--c-gold);
}
.coll__count {
  font-size: 9px;
  color: #c8a8a8;
}
.coll__close {
  margin-left: auto;
  font-family: inherit;
  font-size: 11px;
  padding: 9px 14px;
  border: 2px solid #5a2a2e;
  background: rgba(0, 0, 0, 0.4);
  color: #c8a8a8;
  cursor: pointer;
}
.coll__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
}
.coll__label {
  font-size: 8px;
  color: #a08888;
  margin-bottom: 8px;
}
.coll__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.coll__cell {
  padding: 6px;
  border: 2px solid #2a1418;
  background: rgba(0, 0, 0, 0.4);
  cursor: default;
}
.coll__cell.seen {
  cursor: pointer;
}
.coll__cell.on {
  border-color: var(--c-gold);
}
.coll__detail {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 10px 14px;
  border: 2px solid #3a1a1e;
  background: rgba(0, 0, 0, 0.45);
}
.coll__name {
  font-size: 11px;
  color: #fff;
}
.coll__short {
  margin-top: 8px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 14px;
  color: #ff8a7a;
}
.coll__desc {
  margin-top: 6px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 14px;
  color: #fff;
}
.coll__hint {
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 13px;
  color: #a08888;
}
</style>
