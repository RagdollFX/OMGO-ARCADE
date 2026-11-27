<!--
  Case-Shop von OMGO RACING. Kauf und Ziehung laufen über den gemeinsamen ArcadeStore (openCase):
  eine Abbuchung, Ziehung nach den zentralen Drop-Tabellen, Gegenstand ins gemeinsame Inventar.
  Keine Echtgeldkäufe – nur Credits aus den Arcade-Spielen.
-->
<script setup>
import { ref, computed, inject } from 'vue'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { CASES, SLOT_NAMES } from '../shared/cosmetics.js'
import { getAudio } from '../client/audio.js'
import { itemThumb } from './itemThumbs.js'
import CaseOpening from './CaseOpening.vue'

const emit = defineEmits(['back', 'garage'])
const profile = inject('racingProfile')
const arcade = profile.arcade

const selected = ref(CASES[0].id)
const opening = ref(null) // { caseDef, result }
const busy = ref(false)
const error = ref(null)
const caseDef = computed(() => arcade.casesOf('omgo-racing').find((c) => c.id === selected.value))
const contents = computed(() => arcade.caseContents('omgo-racing', caseDef.value))
const chanceOf = (rar) => {
  const list = contents.value[rar]
  if (!list.length) return 0
  return list.reduce((s, it) => s + arcade.itemChance('omgo-racing', caseDef.value, it.id), 0)
}
const pct = (p) => (p >= 0.1 ? (p * 100).toFixed(0) : (p * 100).toFixed(1)) + ' %'

function open(c = caseDef.value) {
  // Doppelklick-Schutz: Sperre wird gesetzt, BEVOR gebucht wird
  if (busy.value) return
  busy.value = true
  error.value = null
  const res = profile.openCase(c.id)
  if (!res.ok) {
    error.value = res.error
    busy.value = false
    return
  }
  getAudio().play('buy')
  opening.value = { caseDef: c, result: res }
}
function close() {
  opening.value = null
  busy.value = false
}
function again() {
  const c = opening.value.caseDef
  opening.value = null
  busy.value = false
  requestAnimationFrame(() => open(c))
}
</script>

<template>
  <div class="r-screen shop">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>CASE-SHOP</h2>
      <v-spacer />
      <span class="r-credits" title="Gemeinsame Credits aller Arcade-Spiele"><v-icon size="16">mdi-hexagon-multiple-outline</v-icon>{{ profile.state.credits }}</span>
      <v-btn size="small" prepend-icon="mdi-garage-variant" @click="emit('garage')">Garage</v-btn>
    </div>

    <div class="shop__cases">
      <button
        v-for="c in CASES"
        :key="c.id"
        type="button"
        class="shop__case"
        :class="{ 'shop__case--on': selected === c.id }"
        :style="{ '--c1': c.colors[0], '--c2': c.colors[1] }"
        @click="selected = c.id"
      >
        <div class="shop__crate"><v-icon size="44">{{ c.icon }}</v-icon></div>
        <strong>{{ c.name }}</strong>
        <small>{{ c.description }}</small>
        <span class="shop__price"><v-icon size="15">mdi-hexagon-multiple-outline</v-icon>{{ c.price }}</span>
      </button>
    </div>

    <div class="shop__detail r-panel">
      <div class="shop__odds">
        <div v-for="rar in RARITY_ORDER" :key="rar" class="shop__odd" :class="`rarity-${rar}`" v-show="contents[rar].length">
          <i />
          <span class="r-rarity">{{ RARITIES[rar].name }}</span>
          <b>{{ pct(chanceOf(rar)) }}</b>
        </div>
      </div>
      <div class="shop__buy">
        <span v-if="error" class="shop__err">{{ error }}</span>
        <v-btn color="primary" size="large" prepend-icon="mdi-package-variant" :disabled="busy || !arcade.canAfford(caseDef.price)" @click="open()">
          {{ caseDef.name }} öffnen · {{ caseDef.price }}
        </v-btn>
      </div>
    </div>

    <div class="r-label">Mögliche Belohnungen ({{ caseDef.items.length }})</div>
    <div class="shop__grid">
      <template v-for="rar in RARITY_ORDER.slice().reverse()" :key="rar">
        <div v-for="it in contents[rar]" :key="it.id" class="r-item-card" :class="`rarity-${it.rarity}`" :title="`${it.name} · ${pct(arcade.itemChance('omgo-racing', caseDef, it.id))}`">
          <img :src="itemThumb(it.id)" alt="" loading="lazy" draggable="false" />
          <span class="r-item-name">{{ it.name }}</span>
          <span class="r-item-sub">{{ SLOT_NAMES[it.slot] }}<v-icon v-if="profile.owns(it.id)" size="12" color="#c6ff3a"> mdi-check</v-icon></span>
        </div>
      </template>
    </div>

    <CaseOpening v-if="opening" :key="opening.result.item.id + Math.random()" :case-def="opening.caseDef" :result="opening.result" @close="close" @again="again" />
  </div>
</template>

<style scoped>
.shop__cases { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
.shop__case {
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px; text-align: left; cursor: pointer; font: inherit;
  color: var(--r-text); border-radius: var(--r-radius); border: 1px solid var(--r-line); box-shadow: 0 3px 0 #0a0820;
  background: linear-gradient(160deg, color-mix(in srgb, var(--c1) 70%, var(--r-panel)), var(--r-panel) 70%);
}
.shop__case--on { border-color: var(--c2); box-shadow: 0 0 0 2px var(--c2), 0 3px 0 #0a0820; }
.shop__crate { width: 64px; height: 64px; display: grid; place-items: center; border-radius: 8px; background: linear-gradient(135deg, var(--c1), var(--c2)); box-shadow: inset 0 -4px 0 rgb(0 0 0 / 30%); color: #fff; }
.shop__case strong { font-size: 15px; }
.shop__case small { font-size: 12px; color: var(--r-muted); line-height: 1.35; }
.shop__price { margin-top: auto; display: inline-flex; align-items: center; gap: 4px; color: var(--r-gold); font-weight: 800; }
.shop__detail { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; }
.shop__odds { display: flex; flex-wrap: wrap; gap: 14px; }
.shop__odd { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.shop__odd i { width: 10px; height: 10px; border-radius: 2px; background: var(--rar); }
.shop__buy { display: flex; align-items: center; gap: 10px; }
.shop__err { color: var(--r-red); font-size: 13px; }
.shop__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
</style>
