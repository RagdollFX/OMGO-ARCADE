<!-- Inventar: alle Skins (gesammelt / fehlend), Filter nach Waffe und Seltenheit, 3D-Vorschau, Ausrüsten. -->
<script setup>
import { ref, computed, inject } from 'vue'
import { SKINS, RARITIES, RARITY_ORDER, DEFAULT_SKIN } from '../shared/skins.js'
import { WEAPONS, WEAPON_ORDER } from '../shared/config.js'
import { skinThumb } from './skinThumbs.js'
import SkinPreview from './SkinPreview.vue'

const emit = defineEmits(['back', 'shop'])
const profile = inject('arenaProfile')
const p = profile.state

const weapon = ref('all')
const rarity = ref('all')
const showMissing = ref(false)
const selected = ref(null)

const all = computed(() => {
  const defaults = WEAPON_ORDER.map((w) => ({ ...DEFAULT_SKIN, weapon: w, key: `default-${w}` }))
  return [...defaults, ...SKINS.map((s) => ({ ...s, key: s.id }))]
})

const list = computed(() =>
  all.value
    .filter((s) => weapon.value === 'all' || s.weapon === weapon.value)
    .filter((s) => rarity.value === 'all' || s.rarity === rarity.value)
    .map((s) => ({
      ...s,
      owned: s.id === 'default' || !!p.inventory[s.id],
      count: p.inventory[s.id]?.count ?? 0,
      equipped: p.equipped[s.weapon] === s.id,
    }))
    .filter((s) => s.owned || showMissing.value)
    .sort((a, b) => RARITIES[b.rarity].order - RARITIES[a.rarity].order || WEAPON_ORDER.indexOf(a.weapon) - WEAPON_ORDER.indexOf(b.weapon))
    .map((s) => ({ ...s, thumb: skinThumb(s.id, s.weapon) })),
)

const collected = computed(() => Object.keys(p.inventory).length)
const current = computed(() => {
  const s = selected.value ?? list.value[0]
  if (!s) return null
  return list.value.find((x) => x.key === s.key) ?? s
})

function equip(s) {
  profile.equip(s.weapon, s.id)
}
</script>

<template>
  <div class="a-screen inv">
    <div class="a-head">
      <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" @click="emit('back')">Menü</v-btn>
      <h2>INVENTAR</h2>
      <span class="inv__count">{{ collected }} / {{ SKINS.length }} gesammelt</span>
      <v-spacer />
      <v-btn variant="text" size="small" prepend-icon="mdi-package-variant-closed" @click="emit('shop')">Case-Shop</v-btn>
      <span class="a-credits"><img class="a-coin" src="./art/sprites/credit.png" width="18" height="15" alt="" />{{ p.credits }}</span>
    </div>

    <div class="inv__equipped">
      <div v-for="w in WEAPON_ORDER" :key="w" class="inv__eq" :class="`rarity-${p.equipped[w] === 'default' ? 'common' : SKINS.find((s) => s.id === p.equipped[w])?.rarity}`">
        <span class="a-label">{{ WEAPONS[w].short }}</span>
        <b>{{ p.equipped[w] === 'default' ? DEFAULT_SKIN.name : SKINS.find((s) => s.id === p.equipped[w])?.name }}</b>
      </div>
    </div>

    <div class="inv__filters">
      <v-btn-toggle v-model="weapon" mandatory density="compact" color="primary">
        <v-btn value="all">Alle</v-btn>
        <v-btn v-for="w in WEAPON_ORDER" :key="w" :value="w">{{ WEAPONS[w].short }}</v-btn>
      </v-btn-toggle>
      <v-btn-toggle v-model="rarity" mandatory density="compact" color="primary">
        <v-btn value="all">Jede Seltenheit</v-btn>
        <v-btn v-for="r in RARITY_ORDER" :key="r" :value="r" :class="`rarity-${r}`">{{ RARITIES[r].name }}</v-btn>
      </v-btn-toggle>
      <v-switch v-model="showMissing" color="primary" density="compact" hide-details label="Fehlende zeigen" />
    </div>

    <div class="inv__body">
      <div class="inv__grid a-scroll">
        <button
          v-for="s in list"
          :key="s.key"
          type="button"
          class="a-skin-card inv__card"
          :aria-pressed="current?.key === s.key"
          :class="[`rarity-${s.rarity}`, { 'inv__card--missing': !s.owned, 'inv__card--active': current?.key === s.key }]"
          @click="selected = s"
        >
          <img :src="s.thumb" :alt="s.name" draggable="false" />
          <div class="inv__card-info">
            <b>{{ s.name }}</b>
            <span>{{ WEAPONS[s.weapon].short }}<template v-if="s.count > 1"> · ×{{ s.count }}</template></span>
          </div>
          <v-icon v-if="s.equipped" class="inv__badge" size="18" title="Ausgerüstet">mdi-check-decagram</v-icon>
          <v-icon v-if="!s.owned" class="inv__badge inv__badge--lock" size="18">mdi-lock</v-icon>
        </button>
        <p v-if="!list.length" class="inv__empty">Keine Skins für diesen Filter. Öffne Cases im Case-Shop!</p>
      </div>

      <div v-if="current" class="a-panel inv__detail" :class="`rarity-${current.rarity}`">
        <div class="inv__preview">
          <SkinPreview :key="current.key" :skin-id="current.id" :weapon="current.weapon" :glow="RARITIES[current.rarity].color" />
        </div>
        <div class="inv__rarity a-rarity-text">{{ RARITIES[current.rarity].name }}</div>
        <div class="a-title inv__name">{{ current.name }}</div>
        <div class="inv__weapon">{{ WEAPONS[current.weapon].name }}<template v-if="current.fx"> · animierter Effekt</template></div>
        <v-btn v-if="current.equipped" variant="tonal" prepend-icon="mdi-check" disabled>Ausgerüstet</v-btn>
        <v-btn v-else-if="current.owned" color="primary" prepend-icon="mdi-check-bold" @click="equip(current)">Ausrüsten</v-btn>
        <div v-else class="inv__locked">Noch nicht gesammelt – erhältlich über Cases.</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inv__count {
  font-size: 12px;
  color: var(--a-muted);
}

.inv__equipped {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.inv__eq {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border-radius: var(--a-radius);
  background: var(--a-panel);
  border-left: 3px solid var(--r);
  font-size: 12px;
}

.inv__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.inv__body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 14px;
}

.inv__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  align-content: start;
  gap: 8px;
  padding-right: 4px;
}

.inv__card {
  color: var(--a-text);
  text-align: left;
  cursor: pointer;
  padding: 0;
}

.inv__card--active {
  outline: 2px solid var(--r);
  outline-offset: 1px;
}

.inv__card--missing img {
  filter: grayscale(1) brightness(0.45);
}

.inv__card-info {
  display: flex;
  flex-direction: column;
  padding: 4px 8px 6px;
  font-size: 12px;
}

.inv__card-info span {
  font-size: 12px;
  color: var(--a-muted);
}

.inv__badge {
  position: absolute;
  top: 6px;
  right: 6px;
  color: var(--a-gold);
}

.inv__badge--lock {
  color: var(--a-muted);
}

.inv__empty {
  grid-column: 1 / -1;
  color: var(--a-muted);
  font-size: 13px;
}

.inv__detail {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 16px;
  border-top: 3px solid var(--r);
}

.inv__preview {
  width: 100%;
  height: 200px;
}

.inv__rarity {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.inv__name {
  font-size: 15px;
}

.inv__weapon {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--a-muted);
}

.inv__locked {
  font-size: 12px;
  color: var(--a-muted);
}
.inv__filters .v-btn[class*="rarity-"] { border-bottom: 3px solid var(--r); }
.inv__detail { overflow-y: auto; }
@container (max-width: 760px) {
  .inv__equipped { display: flex; flex-wrap: wrap; }
  .inv__eq { flex: 1 1 85px; }
  .inv__body { display: flex; flex-direction: column; flex: none; }
  .inv__grid { max-height: 46vh; padding: 4px; grid-template-columns: repeat(auto-fill, minmax(125px, 1fr)); }
  .arena .inv { overflow-y: auto; }
  .inv__preview { height: 160px; }
}
</style>
