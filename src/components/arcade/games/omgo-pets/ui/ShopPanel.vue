<!--
  Case-Shop von OMGO PETS. Kauf und Ziehung laufen ausschließlich über den gemeinsamen ArcadeStore
  (openCase: Abbuchung der spielübergreifenden Credits, Ziehung nach den zentralen Drop-Tabellen, Ergebnis
  steht vor der Animation fest). Mögliche Inhalte und Wahrscheinlichkeiten werden offen angezeigt.
  Keine Echtgeldkäufe – nur Credits aus den Arcade-Spielen.
-->
<script setup>
import { ref, computed } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { CASES } from '../shared/items.js'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { GAME_ID } from '../shared/game.js'
import { speciesOfItem } from '../shared/species.js'
import { itemThumb } from '../client/thumbs.js'

const emit = defineEmits(['opening', 'toast'])
const store = usePetsStore()
const arcade = store.arcade

const selected = ref(CASES[0].id)
const caseDef = computed(() => arcade.casesOf(GAME_ID).find((c) => c.id === selected.value))
const meta = computed(() => CASES.find((c) => c.id === selected.value))
const contents = computed(() => arcade.caseContents(GAME_ID, caseDef.value))
const chanceOfRarity = (rar) => contents.value[rar].reduce((s, it) => s + arcade.itemChance(GAME_ID, caseDef.value, it.id), 0)
const pct = (p) => (p >= 0.1 ? (p * 100).toFixed(0) : p >= 0.01 ? (p * 100).toFixed(1) : (p * 100).toFixed(2)) + ' %'
const owned = (id) => arcade.owns(GAME_ID, id)
const canAfford = computed(() => arcade.credits >= caseDef.value.price)

let busy = false
function open() {
  // Doppelklick-Schutz: Sperre vor der Buchung
  if (busy) return
  busy = true
  const res = store.openCase(caseDef.value.id)
  busy = false
  if (!res.ok) return emit('toast', res.error)
  emit('opening', { caseDef: { ...caseDef.value, ...meta.value }, result: res })
}
</script>

<template>
  <div>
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
        <div class="shop__crate"><v-icon size="30">{{ c.icon }}</v-icon></div>
        <strong>{{ c.name }}</strong>
        <span class="shop__price"><v-icon size="13">mdi-hexagon-multiple-outline</v-icon>{{ c.price }}</span>
      </button>
    </div>

    <div class="shop__detail p-card">
      <div class="shop__head">
        <div>
          <strong>{{ meta.name }}</strong>
          <div class="p-muted">{{ meta.description }}</div>
        </div>
        <v-btn color="primary" :disabled="!canAfford" prepend-icon="mdi-lock-open-variant" @click="open">
          Öffnen · {{ caseDef.price }}
        </v-btn>
      </div>
      <div v-if="!canAfford" class="shop__poor">
        Nicht genug Credits. Credits verdienst du in allen OMGO-Arcade-Spielen (z. B. WARFARE, RACING) oder bei „Leckerli fangen“.
      </div>
      <div v-if="caseDef.dupeRefund > 0" class="p-muted shop__dupe">Duplikate: {{ Math.round(caseDef.price * caseDef.dupeRefund) }} Credits zurück.</div>

      <template v-for="rar in [...RARITY_ORDER].reverse()" :key="rar">
        <div v-if="contents[rar].length" class="shop__rar" :class="`rarity-${rar}`">
          <div class="shop__rar-head">
            <span class="p-rarity">{{ RARITIES[rar].name }}</span>
            <span class="p-muted">{{ pct(chanceOfRarity(rar)) }} · je {{ pct(chanceOfRarity(rar) / contents[rar].length) }}</span>
          </div>
          <div class="p-grid shop__items">
            <div v-for="it in contents[rar]" :key="it.id" class="p-item" :class="`rarity-${it.rarity}`" :title="it.name">
              <v-icon v-if="owned(it.id) && it.category !== 'pack'" class="p-item__lock" size="13" color="#7ef0c8">mdi-check-circle</v-icon>
              <img :src="itemThumb(it.id)" alt="" loading="lazy" />
              <span class="p-item__name">{{ it.category === 'pet' ? `${it.name}` : it.name }}</span>
              <span v-if="it.category === 'pet' && speciesOfItem(it.id)" class="p-muted shop__tag">Neues Tier</span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.shop__cases {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.shop__case {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 4px;
  border-radius: 12px;
  border: 1px solid var(--p-line);
  background: rgb(255 255 255 / 4%);
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.shop__case--on {
  border-color: var(--c1);
  background: linear-gradient(160deg, color-mix(in srgb, var(--c1) 30%, transparent), color-mix(in srgb, var(--c2) 22%, transparent));
}
.shop__crate {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: linear-gradient(160deg, var(--c1), var(--c2));
  color: #fff;
  box-shadow: inset 0 -4px 0 rgb(0 0 0 / 20%);
}
.shop__price {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--p-gold);
  font-family: var(--p-pixel);
  font-size: 9px;
}
.shop__detail {
  margin-top: 10px;
  padding: 12px;
}
.shop__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.shop__poor {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgb(255 159 67 / 15%);
  color: #ffd8b0;
  font-size: 12px;
}
.shop__dupe {
  margin-top: 6px;
  font-size: 12px;
}
.shop__rar {
  margin-top: 12px;
}
.shop__rar-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 6px;
}
.shop__items {
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
}
.shop__tag {
  font-size: 10px;
}
</style>
