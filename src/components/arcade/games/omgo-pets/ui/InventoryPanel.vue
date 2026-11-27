<!--
  Inventar von OMGO PETS – direkt aus dem gemeinsamen ArcadeStore (inventory['omgo-pets']).
-->
<script setup>
import { computed } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { FOODS, COSMETICS, EFFECTS, PET_ITEMS } from '../shared/items.js'
import { RARITY_ORDER } from '../../../core/rarities.js'
import { GAME_ID } from '../shared/game.js'
import { itemThumb } from '../client/thumbs.js'

const emit = defineEmits(['open'])
const store = usePetsStore()

const byRarity = (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity)
const owned = (list) => list.filter((i) => store.arcade.owns(GAME_ID, i.id)).map((i) => ({ ...i, count: store.arcade.itemCount(GAME_ID, i.id) })).sort(byRarity)
const sections = computed(() => [
  { id: 'food', title: 'Futter', items: owned(FOODS), total: FOODS.length, open: 'feed', empty: 'Kein Futter – hol dir Gratis-Snacks oder öffne eine Food Case.' },
  { id: 'cosmetic', title: 'Cosmetics', items: owned(COSMETICS), total: COSMETICS.length, open: 'wardrobe', empty: 'Noch keine Cosmetics – sie stecken in der Cosmetic Case.' },
  { id: 'effect', title: 'Effekte', items: owned(EFFECTS), total: EFFECTS.length, open: 'wardrobe', empty: 'Noch keine Effekte – sie stecken in der Effects Case.' },
  { id: 'pet', title: 'Haustiere', items: owned(PET_ITEMS), total: PET_ITEMS.length, open: 'pets', empty: '' },
])
</script>

<template>
  <div>
    <div class="p-muted">Credits, Cases und Inventar teilt OMGO PETS mit allen OMGO-Arcade-Spielen.</div>
    <template v-for="s in sections" :key="s.id">
      <div class="p-section inv__head">
        <span>{{ s.title }}</span>
        <span>{{ s.id === 'food' ? store.totalFood : `${s.items.length} / ${s.total}` }}</span>
      </div>
      <div v-if="s.items.length" class="p-grid inv__grid">
        <button v-for="it in s.items" :key="it.id" type="button" class="p-item" :class="`rarity-${it.rarity}`" :title="it.name" @click="emit('open', s.open)">
          <span v-if="s.id === 'food' || it.count > 1" class="p-item__badge">×{{ it.count }}</span>
          <img :src="itemThumb(it.id)" alt="" loading="lazy" />
          <span class="p-item__name">{{ it.name }}</span>
        </button>
      </div>
      <div v-else class="p-muted">{{ s.empty }}</div>
    </template>
  </div>
</template>

<style scoped>
.inv__head {
  display: flex;
  justify-content: space-between;
}
.inv__grid {
  grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
}
</style>
