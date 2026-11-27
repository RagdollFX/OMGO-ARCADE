<!-- Inventar: alle eigenen Racing-Cosmetics aus dem gemeinsamen ArcadeStore, filterbar, mit Ausrüsten. -->
<script setup>
import { ref, computed, inject } from 'vue'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { COSMETICS, SLOT_GROUPS, SLOT_NAMES } from '../shared/cosmetics.js'
import { itemThumb } from './itemThumbs.js'

const emit = defineEmits(['back', 'shop', 'garage'])
const profile = inject('racingProfile')
const filter = ref('all')
const sort = ref('rarity')

const owned = computed(() => {
  const inv = profile.state.inventory
  let list = COSMETICS.filter((c) => inv[c.id])
  if (filter.value !== 'all') list = list.filter((c) => SLOT_GROUPS.find((g) => g.id === filter.value).slots.includes(c.slot))
  if (sort.value === 'rarity') list.sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity))
  else list.sort((a, b) => (inv[b.id].firstAt ?? 0) - (inv[a.id].firstAt ?? 0))
  return list
})
const isOn = (it) => profile.state.equipped[it.slot] === it.id
const byRarity = computed(() => Object.fromEntries(RARITY_ORDER.map((r) => [r, COSMETICS.filter((c) => c.rarity === r && profile.state.inventory[c.id]).length])))
</script>

<template>
  <div class="r-screen inv">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>INVENTAR</h2>
      <v-spacer />
      <span class="r-credits"><v-icon size="16">mdi-hexagon-multiple-outline</v-icon>{{ profile.state.credits }}</span>
      <v-btn size="small" prepend-icon="mdi-garage-variant" @click="emit('garage')">Garage</v-btn>
    </div>

    <div class="inv__bar">
      <v-btn-group density="comfortable">
        <v-btn :active="filter === 'all'" @click="filter = 'all'">Alle</v-btn>
        <v-btn v-for="g in SLOT_GROUPS" :key="g.id" :active="filter === g.id" :prepend-icon="g.icon" @click="filter = g.id">{{ g.name }}</v-btn>
      </v-btn-group>
      <v-btn-group density="comfortable">
        <v-btn :active="sort === 'rarity'" @click="sort = 'rarity'">Seltenheit</v-btn>
        <v-btn :active="sort === 'new'" @click="sort = 'new'">Neueste</v-btn>
      </v-btn-group>
      <div class="inv__stats">
        <span v-for="r in RARITY_ORDER" :key="r" :class="`rarity-${r}`" class="r-rarity">{{ RARITIES[r].name }} {{ byRarity[r] }}</span>
      </div>
    </div>

    <div v-if="!owned.length" class="inv__empty r-panel">
      <v-icon size="44" color="#8a84b8">mdi-treasure-chest-outline</v-icon>
      <p>Noch keine Cosmetics. Fahr Rennen, sammle Credits und öffne Cases!</p>
      <v-btn color="primary" prepend-icon="mdi-package-variant-closed" @click="emit('shop')">Zum Case-Shop</v-btn>
    </div>
    <div v-else class="inv__grid">
      <button v-for="it in owned" :key="it.id" type="button" class="r-item-card inv__card" :class="[`rarity-${it.rarity}`, { 'inv__card--on': isOn(it) }]" @click="profile.equip(it.slot, isOn(it) ? 'default' : it.id)">
        <img :src="itemThumb(it.id)" alt="" loading="lazy" draggable="false" />
        <span class="r-item-name">{{ it.name }}</span>
        <span class="r-item-sub">{{ SLOT_NAMES[it.slot] }} · <span class="r-rarity">{{ RARITIES[it.rarity].name }}</span></span>
        <span v-if="profile.state.inventory[it.id].count > 1" class="inv__count">×{{ profile.state.inventory[it.id].count }}</span>
        <span class="inv__equip">{{ isOn(it) ? 'Ausgerüstet' : 'Ausrüsten' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.inv__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.inv__stats { display: flex; flex-wrap: wrap; gap: 10px; margin-left: auto; font-size: 12px; font-weight: 700; }
.inv__empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 30px; text-align: center; color: var(--r-muted); }
.inv__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
.inv__card { cursor: pointer; font: inherit; padding: 0; }
.inv__card--on { outline: 2px solid var(--r-cyan); }
.inv__count { position: absolute; right: 6px; top: 6px; padding: 1px 6px; border-radius: 999px; background: rgb(0 0 0 / 55%); font-size: 11px; font-weight: 800; }
.inv__equip { margin: 0 8px 8px; font-size: 11px; font-weight: 800; color: var(--r-cyan); }
</style>
