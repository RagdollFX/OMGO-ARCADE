<!--
  Füttern: Futter aus dem gemeinsamen Inventar (ArcadeStore) auswählen → erscheint im Napf → Tier frisst.
  Ohne Vorrat ist nichts auswählbar; kostenloser Snack-Nachschub alle paar Stunden.
-->
<script setup>
import { computed, inject } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { FOODS } from '../shared/items.js'
import { FREE_SNACK, GAME_ID } from '../shared/game.js'
import { itemThumb } from '../client/thumbs.js'

const emit = defineEmits(['toast', 'open'])
const store = usePetsStore()
const hub = inject('petsHub')

const foods = computed(() => FOODS.map((f) => ({ ...f, count: store.arcade.itemCount(GAME_ID, f.id) })))
const freeIn = computed(() => {
  const ms = store.freeSnackReadyAt - store.now
  if (ms <= 0) return null
  const h = Math.floor(ms / 3.6e6)
  const m = Math.ceil((ms % 3.6e6) / 60000)
  return h ? `${h} h ${m} min` : `${m} min`
})

function feed(f) {
  if (f.count <= 0) return
  const res = hub.value.feed(f.id)
  if (!res.ok) emit('toast', res.error)
}

function claim() {
  store.now = Date.now()
  const res = store.claimFreeSnack()
  emit('toast', res.ok ? `+${res.amount} ${res.food.name}` : res.error)
}
</script>

<template>
  <div>
    <div class="p-muted">Wähle ein Futter – es landet im Napf, und {{ store.active?.name }} läuft hin.</div>
    <div class="feed">
      <button
        v-for="f in foods"
        :key="f.id"
        type="button"
        class="p-item feed__item"
        :class="[`rarity-${f.rarity}`, { 'p-item--locked': f.count <= 0 }]"
        :disabled="f.count <= 0 || hub?.pet.hasFood"
        :title="f.description"
        @click="feed(f)"
      >
        <span class="p-item__badge">×{{ f.count }}</span>
        <img :src="itemThumb(f.id)" alt="" />
        <span class="p-item__name">{{ f.name }}</span>
        <span class="feed__stats">
          <span v-if="f.hunger"><v-icon size="11">mdi-food-drumstick</v-icon>+{{ f.hunger }}</span>
          <span v-if="f.happiness"><v-icon size="11">mdi-emoticon-happy</v-icon>+{{ f.happiness }}</span>
          <span v-if="f.energy"><v-icon size="11">mdi-lightning-bolt</v-icon>+{{ f.energy }}</span>
        </span>
      </button>
    </div>

    <div class="p-section">Nachschub</div>
    <div class="feed__more">
      <v-btn v-if="store.freeSnackReady" color="primary" size="small" prepend-icon="mdi-gift" @click="claim">Gratis-Snacks (+{{ FREE_SNACK.amount }})</v-btn>
      <span v-else class="p-muted">
        {{ freeIn ? `Gratis-Snacks wieder in ${freeIn}` : `Gratis-Snacks gibt es, solange weniger als ${FREE_SNACK.maxStock} Fischsnacks im Vorrat sind.` }}
      </span>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-treasure-chest" @click="emit('open', 'shop')">Food Case</v-btn>
    </div>
  </div>
</template>

<style scoped>
.feed {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.feed__item:disabled {
  cursor: not-allowed;
  opacity: 0.55;
  transform: none;
}
.feed__stats {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  font-size: 10px;
  color: var(--p-muted);
}
.feed__more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
</style>
