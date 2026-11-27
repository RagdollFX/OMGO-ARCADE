<!--
  Garage: Kart und Fahrer anpassen. 3D-Modell drehen/zoomen, je Slot aus den eigenen Cosmetics wählen.
  Ausrüsten läuft über den gemeinsamen ArcadeStore (equip) – sichtbar in Garage, Offline-Rennen und Multiplayer.
-->
<script setup>
import { ref, computed, inject } from 'vue'
import { SLOT_GROUPS, SLOT_NAMES, SLOT_ICONS, COSMETICS, resolveLook } from '../shared/cosmetics.js'
import { RARITIES } from '../../../core/rarities.js'
import { itemThumb } from './itemThumbs.js'
import { getAudio } from '../client/audio.js'
import KartPreview from './KartPreview.vue'

const emit = defineEmits(['back', 'shop'])
const profile = inject('racingProfile')

const group = ref('kart')
const slot = ref('body')
const hover = ref(null)
const slots = computed(() => SLOT_GROUPS.find((g) => g.id === group.value).slots)
const equipped = computed(() => profile.state.equipped)
const items = computed(() => COSMETICS.filter((c) => c.slot === slot.value))
const owned = (id) => profile.owns(id)
// Vorschau: ausgerüstet + Hover (auch nicht besessene Teile zur Ansicht)
const look = computed(() => {
  const eq = { ...profile.equippedCosmetics() }
  if (hover.value) eq[hover.value.slot] = hover.value.id
  return resolveLook(eq)
})
void equipped

function pickGroup(id) {
  group.value = id
  slot.value = SLOT_GROUPS.find((g) => g.id === id).slots[0]
}
function equip(item) {
  if (item && !owned(item.id)) return
  profile.equip(slot.value, item ? item.id : 'default')
  getAudio().play('click')
}
const isOn = (item) => (profile.state.equipped[slot.value] ?? 'default') === (item ? item.id : 'default')
const ownedCount = computed(() => items.value.filter((i) => owned(i.id)).length)
</script>

<template>
  <div class="r-screen garage">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>GARAGE</h2>
      <v-spacer />
      <span class="r-credits"><v-icon size="16">mdi-hexagon-multiple-outline</v-icon>{{ profile.state.credits }}</span>
      <v-btn size="small" prepend-icon="mdi-package-variant-closed" @click="emit('shop')">Case-Shop</v-btn>
    </div>

    <div class="garage__body">
      <div class="garage__stage r-panel">
        <KartPreview :look="look" :focus="slot" />
        <div class="garage__note"><v-icon size="14">mdi-information-outline</v-icon> Rein optisch – Cosmetics ändern keine Fahrwerte.</div>
      </div>

      <div class="garage__side">
        <v-btn-group density="comfortable">
          <v-btn v-for="g in SLOT_GROUPS" :key="g.id" :active="group === g.id" :prepend-icon="g.icon" @click="pickGroup(g.id)">{{ g.name }}</v-btn>
        </v-btn-group>
        <div class="garage__slots">
          <button v-for="s in slots" :key="s" type="button" class="garage__slot" :class="{ 'garage__slot--on': slot === s }" @click="slot = s">
            <v-icon size="18">{{ SLOT_ICONS[s] }}</v-icon>{{ SLOT_NAMES[s] }}
          </button>
        </div>
        <div class="r-label">{{ SLOT_NAMES[slot] }} · {{ ownedCount }}/{{ items.length }} freigeschaltet</div>
        <div class="garage__grid">
          <button type="button" class="r-item-card rarity-common garage__card" :class="{ 'garage__card--on': isOn(null) }" @click="equip(null)">
            <img :src="itemThumb('default:' + slot)" alt="" draggable="false" />
            <span class="r-item-name">Werksausstattung</span>
            <span class="r-item-sub">Immer verfügbar</span>
            <v-icon v-if="isOn(null)" class="garage__check" size="20">mdi-check-circle</v-icon>
          </button>
          <button
            v-for="it in items"
            :key="it.id"
            type="button"
            class="r-item-card garage__card"
            :class="[`rarity-${it.rarity}`, { 'garage__card--on': isOn(it), 'garage__card--locked': !owned(it.id) }]"
            :title="owned(it.id) ? it.name : `${it.name} – aus Cases erhältlich`"
            @click="equip(it)"
            @mouseenter="hover = it"
            @mouseleave="hover = null"
            @focus="hover = it"
            @blur="hover = null"
          >
            <img :src="itemThumb(it.id)" alt="" draggable="false" loading="lazy" />
            <span class="r-item-name">{{ it.name }}</span>
            <span class="r-item-sub r-rarity">{{ RARITIES[it.rarity].name }}</span>
            <v-icon v-if="isOn(it)" class="garage__check" size="20">mdi-check-circle</v-icon>
            <v-icon v-else-if="!owned(it.id)" class="garage__lock" size="18">mdi-lock</v-icon>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.garage__body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(300px, 1fr); gap: 14px; }
.garage__stage { position: relative; min-height: 280px; overflow: hidden; background: radial-gradient(ellipse at 50% 70%, #2a2358, #120f2a); }
.garage__note { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: var(--r-muted); }
.garage__side { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.garage__slots { display: flex; flex-wrap: wrap; gap: 6px; }
.garage__slot { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; border: 1px solid var(--r-line); background: var(--r-panel); color: var(--r-text); font: 700 12px 'Press Start Compact',monospace; cursor: pointer; }
.garage__slot--on { border-color: var(--r-cyan); background: rgb(62 240 255 / 16%); }
.garage__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; overflow: auto; padding-right: 4px; min-height: 0; }
.garage__card { cursor: pointer; font: inherit; padding: 0; transition: transform 0.1s; }
.garage__card:hover { transform: translateY(-2px); }
.garage__card--on { outline: 2px solid var(--r-cyan); }
.garage__card--locked img { filter: grayscale(0.85) brightness(0.55); }
.garage__card--locked { cursor: not-allowed; }
.garage__check { position: absolute; right: 6px; top: 6px; color: var(--r-cyan); }
.garage__lock { position: absolute; right: 6px; top: 6px; color: var(--r-muted); }
@container (max-width: 760px) { .garage__body { grid-template-columns: 1fr; } .garage__stage { min-height: 240px; } }
</style>
