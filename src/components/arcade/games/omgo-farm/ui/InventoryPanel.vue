<!--
  Inventar: Hotbar + Rucksack als Raster. Ziehen verschiebt/stapelt/tauscht, Rechts-Ziehen nimmt den halben
  Stapel, Shift-Klick schiebt zwischen Hotbar und Rucksack. Das Spiel läuft im Hintergrund weiter.
-->
<script setup>
import { computed, inject, onBeforeUnmount, ref } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { INVENTORY } from '../shared/config.js'
import { ITEMS } from '../shared/items.js'
import ItemSlot from './ItemSlot.vue'

const store = useFarmStore()
const tip = inject('farmTooltip', null)
const rootPos = inject('farmPointer')
const slots = computed(() => {
  store.rev
  return store.state.inventory.slots.map((s) => (s ? { ...s } : null))
})
const hot = computed(() => slots.value.slice(0, INVENTORY.hotbar))
const bag = computed(() => slots.value.slice(INVENTORY.hotbar))

const drag = ref(null) // { from, id, n, half, x, y, over }
let startX = 0
let startY = 0
let moved = false

function slotUnder(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]')
  return el ? Number(el.dataset.slot) : null
}

function onDown(e, index) {
  const s = slots.value[index]
  if (!s) return
  if (e.button === 0 && e.shiftKey) {
    store.quick(index)
    return
  }
  if (e.button !== 0 && e.button !== 2) return
  e.preventDefault()
  tip?.hide()
  startX = e.clientX
  startY = e.clientY
  moved = false
  const half = e.button === 2 && s.n > 1
  const p = rootPos(e)
  drag.value = {
    from: index,
    id: s.id,
    n: half ? Math.ceil(s.n / 2) : s.n,
    half,
    x: p.x,
    y: p.y,
    over: null,
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}
function onMove(e) {
  if (!drag.value) return
  if (Math.hypot(e.clientX - startX, e.clientY - startY) > 4) moved = true
  const p = rootPos(e)
  drag.value.x = p.x
  drag.value.y = p.y
  drag.value.over = slotUnder(e)
}
function onUp(e) {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  const d = drag.value
  drag.value = null
  if (!d) return
  const to = slotUnder(e)
  if (to === null || to === d.from) {
    // einfacher Klick auf die Hotbar wählt den Platz
    if (!moved && d.from < INVENTORY.hotbar) store.select(d.from)
    return
  }
  store.move(d.from, to, d.half ? d.n : null)
}
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
})

const dragIcon = computed(() => (drag.value ? store.iconOf(ITEMS[drag.value.id].icon) : null))
</script>

<template>
  <div class="inv" @contextmenu.prevent>
    <div class="inv__label">Hotbar <span class="f-muted">(1–9)</span></div>
    <div class="inv__grid">
      <ItemSlot
        v-for="(s, i) in hot"
        :key="`h${i}`"
        :item="s"
        :index="i"
        :active="store.state.selected === i"
        :key-label="String(i + 1)"
        :drop="drag?.over === i"
        :style="{ opacity: drag && drag.from === i && !drag.half ? 0.35 : 1 }"
        @pointerdown="onDown($event, i)"
      />
    </div>
    <div class="inv__label">Rucksack</div>
    <div class="inv__grid">
      <ItemSlot
        v-for="(s, k) in bag"
        :key="`b${k}`"
        :item="s"
        :index="k + 9"
        :drop="drag?.over === k + 9"
        :style="{ opacity: drag && drag.from === k + 9 && !drag.half ? 0.35 : 1 }"
        @pointerdown="onDown($event, k + 9)"
      />
    </div>
    <p class="inv__help f-muted">
      Ziehen: verschieben &amp; stapeln · Rechts ziehen: halber Stapel · Shift-Klick: zwischen
      Hotbar und Rucksack
    </p>
    <Teleport to=".farm" :disabled="!drag">
      <div v-if="drag" class="inv__drag" :style="{ left: `${drag.x}px`, top: `${drag.y}px` }">
        <img v-if="dragIcon" :src="dragIcon" alt="" />
        <span v-if="drag.n > 1">{{ drag.n }}</span>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.inv__label {
  margin: 4px 0 6px;
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.inv__grid {
  display: grid;
  grid-template-columns: repeat(9, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;
}
.inv__help {
  margin: 4px 0 0;
  font-size: 12px;
}
.inv__drag {
  position: absolute;
  z-index: 80;
  width: 48px;
  height: 48px;
  translate: -50% -50%;
  pointer-events: none;
  filter: drop-shadow(0 6px 6px rgb(70 45 20 / 35%));
}
.inv__drag img {
  width: 48px;
  height: 48px;
}
.inv__drag span {
  position: absolute;
  right: 0;
  bottom: 0;
  font-weight: 800;
  color: #fff;
  text-shadow:
    0 1px 0 #5a3e2b,
    0 0 3px #5a3e2b;
}
.inv__grid :deep(.f-slot) {
  width: 100%;
  height: auto;
  aspect-ratio: 1;
}
.inv__grid :deep(.f-slot img) {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 82%;
  height: 82%;
  object-fit: contain;
}
@container (max-width: 480px) {
  .inv__grid { gap: 3px; }
}
</style>
