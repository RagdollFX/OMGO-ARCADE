<!--
  Garderobe: Cosmetics und Effekte ansehen, anprobieren (auch noch nicht freigeschaltete – nur als Vorschau)
  und ausrüsten. Die Kamera zoomt dabei auf das Tier (ziehen = drehen, Mausrad = zoomen).
  Ausgerüstet wird je Tier im Pet-State; Besitz prüft immer der ArcadeStore. Rein optisch.
-->
<script setup>
import { ref, computed, inject, onMounted, onBeforeUnmount } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { COSMETICS, EFFECTS, LOOK_SLOTS, SLOT_NAMES, SLOT_ICONS, CASES } from '../shared/items.js'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { GAME_ID } from '../shared/game.js'
import { itemThumb } from '../client/thumbs.js'

const emit = defineEmits(['open'])
const store = usePetsStore()
const hub = inject('petsHub')

const slot = ref('hat')
const preview = ref(null) // itemId oder 'none'

const items = computed(() =>
  [...COSMETICS, ...EFFECTS]
    .filter((i) => i.slot === slot.value)
    .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity))
    .map((i) => ({ ...i, owned: store.arcade.owns(GAME_ID, i.id) })),
)
const equipped = computed(() => store.activeLook[slot.value] ?? null)
const ownedCount = (s) => [...COSMETICS, ...EFFECTS].filter((i) => i.slot === s && store.arcade.owns(GAME_ID, i.id)).length
const selected = computed(() => items.value.find((i) => i.id === preview.value) ?? null)
const sourceCase = computed(() => CASES.find((c) => selected.value && c.items.includes(selected.value.id)))
const speciesId = computed(() => store.active?.species ?? store.activeId)

function applyPreview() {
  const look = { ...store.activeLook }
  if (preview.value === 'none') delete look[slot.value]
  else if (preview.value) look[slot.value] = preview.value
  hub.value?.pet.avatar.setLook(look, speciesId.value)
}

function select(item) {
  preview.value = item ? item.id : 'none'
  applyPreview()
  if (item && item.category === 'effect') hub.value?.pet.demo(item.slot)
}

function equip() {
  if (!selected.value?.owned) return
  store.equip(slot.value, selected.value.id)
  preview.value = null
}
function unequip() {
  store.equip(slot.value, null)
  preview.value = null
}
function pickSlot(s) {
  slot.value = s
  preview.value = null
  hub.value?.pet.sync()
}

onMounted(() => hub.value?.focusPet(true))
onBeforeUnmount(() => {
  hub.value?.focusPet(false)
  hub.value?.pet.sync() // Vorschau verwerfen, ausgerüsteten Look wiederherstellen
})
</script>

<template>
  <div>
    <div class="ward__slots">
      <button
        v-for="s in LOOK_SLOTS"
        :key="s"
        type="button"
        class="ward__slot"
        :class="{ 'ward__slot--on': slot === s }"
        :title="SLOT_NAMES[s]"
        @click="pickSlot(s)"
      >
        <v-icon size="18">{{ SLOT_ICONS[s] }}</v-icon>
        <span>{{ SLOT_NAMES[s] }}</span>
        <small>{{ ownedCount(s) }}</small>
      </button>
    </div>

    <div class="p-grid">
      <button type="button" class="p-item" :class="{ 'p-item--on': preview ? preview === 'none' : !equipped }" @click="select(null)">
        <div class="ward__none"><v-icon size="34">mdi-close-circle-outline</v-icon></div>
        <span class="p-item__name">{{ slot === 'skin' ? 'Natürlich' : 'Ohne' }}</span>
      </button>
      <button
        v-for="it in items"
        :key="it.id"
        type="button"
        class="p-item"
        :class="[`rarity-${it.rarity}`, { 'p-item--locked': !it.owned, 'p-item--on': preview ? preview === it.id : equipped === it.id }]"
        @click="select(it)"
      >
        <v-icon v-if="!it.owned" class="p-item__lock" size="14">mdi-lock</v-icon>
        <v-icon v-else-if="equipped === it.id" class="p-item__lock" size="14" color="#7ef0c8">mdi-check-circle</v-icon>
        <img :src="itemThumb(it.id, speciesId)" alt="" loading="lazy" />
        <span class="p-item__name">{{ it.name }}</span>
      </button>
    </div>

    <div v-if="selected" class="ward__detail p-card">
      <div>
        <div class="p-rarity" :class="`rarity-${selected.rarity}`">{{ RARITIES[selected.rarity].name }}</div>
        <strong>{{ selected.name }}</strong>
        <div v-if="!selected.owned" class="p-muted">Noch nicht freigeschaltet – Vorschau. Enthalten in: {{ sourceCase?.name }}</div>
      </div>
      <v-btn v-if="selected.owned && equipped !== selected.id" color="primary" size="small" prepend-icon="mdi-check-bold" @click="equip">Ausrüsten</v-btn>
      <v-btn v-else-if="selected.owned" size="small" variant="tonal" prepend-icon="mdi-close" @click="unequip">Ablegen</v-btn>
      <v-btn v-else size="small" variant="tonal" prepend-icon="mdi-treasure-chest" @click="emit('open', 'shop')">Zu den Cases</v-btn>
    </div>
    <div v-else-if="preview === 'none' && equipped" class="ward__detail p-card">
      <span class="p-muted">Ohne {{ SLOT_NAMES[slot] }}</span>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-close" @click="unequip">Ablegen</v-btn>
    </div>
    <div class="p-muted ward__hint">Ziehen dreht die Ansicht, Mausrad zoomt. Cosmetics sind rein optisch.</div>
  </div>
</template>

<style scoped>
.ward__slots {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-bottom: 12px;
}
.ward__slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 2px;
  border-radius: 10px;
  border: 1px solid var(--p-line);
  background: rgb(255 255 255 / 4%);
  color: var(--p-muted);
  font: inherit;
  font-size: 10px;
  cursor: pointer;
}
.ward__slot small {
  position: absolute;
  top: 3px;
  right: 6px;
  font-size: 9px;
  opacity: 0.7;
}
.ward__slot--on {
  border-color: var(--p-pink);
  background: rgb(255 143 179 / 16%);
  color: var(--p-text);
}
.ward__none {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  opacity: 0.6;
}
.ward__detail {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding: 10px 12px;
}
.ward__hint {
  margin-top: 8px;
  font-size: 12px;
}
</style>
