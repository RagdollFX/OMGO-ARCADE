<!--
  Case-Shop: Cases mit Preis, Vorschau der möglichen Skins und offenen Drop-Wahrscheinlichkeiten.
  Credits gibt es ausschließlich durch Spielen – es gibt keine Käufe mit echtem Geld.
-->
<script setup>
import { ref, computed, inject } from 'vue'
import { CASES, RARITIES, RARITY_ORDER, caseContents, skinChance } from '../shared/skins.js'
import { WEAPONS } from '../shared/config.js'
import { DUPLICATE_REFUND } from '../../../core/rarities.js'
import { getAudio } from '../client/audio.js'
import { skinThumb } from './skinThumbs.js'
import CaseOpening from './CaseOpening.vue'
import standardCase from './art/sprites/case.png'
import neonCase from './art/sprites/case-neon.png'
import prestigeCase from './art/sprites/case-prestige.png'

const caseArt = { standard: standardCase, neon: neonCase, prestige: prestigeCase }

const emit = defineEmits(['back', 'inventory'])
const profile = inject('arenaProfile')
const p = profile.state

const selected = ref(CASES[0].id)
const opening = ref(null) // { caseDef, result }
const error = ref(null)

const current = computed(() => CASES.find((c) => c.id === selected.value))
const contents = computed(() => {
  const c = caseContents(current.value)
  return RARITY_ORDER.filter((r) => c[r].length).map((r) => ({
    rarity: RARITIES[r],
    odds: current.value.odds[r],
    skins: c[r].map((s) => ({ ...s, thumb: skinThumb(s.id, s.weapon), chance: skinChance(current.value, s.id), owned: !!p.inventory[s.id] })),
  }))
})

const pct = (v) => `${(v * 100).toLocaleString('de-DE', { maximumFractionDigits: v < 0.01 ? 2 : 1 })} %`

function open(caseId = selected.value) {
  error.value = null
  const c = CASES.find((x) => x.id === caseId)
  // Ergebnis wird hier bestimmt – vor jeder Animation
  const res = profile.openCase(caseId)
  if (!res.ok) {
    error.value = res.error
    return
  }
  getAudio().play('buy')
  opening.value = { caseDef: c, result: res }
}

function again() {
  const id = opening.value.caseDef.id
  opening.value = null
  requestAnimationFrame(() => open(id))
}
</script>

<template>
  <div class="a-screen shop">
    <div class="a-head">
      <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" @click="emit('back')">Menü</v-btn>
      <h2>CASE-SHOP</h2>
      <v-spacer />
      <v-btn variant="text" size="small" prepend-icon="mdi-treasure-chest" @click="emit('inventory')">Inventar</v-btn>
      <span class="a-credits"><img class="a-coin" src="./art/sprites/credit.png" width="18" height="15" alt="" />{{ p.credits }}</span>
    </div>

    <div class="shop__body">
      <div class="shop__cases">
        <button
          v-for="c in CASES"
          :key="c.id"
          type="button"
          class="shop__case"
          :aria-pressed="c.id === selected"
          :class="{ 'shop__case--active': c.id === selected }"
          @click="selected = c.id"
        >
          <img class="shop__box" :src="caseArt[c.id] || standardCase" alt="" width="84" height="60" />
          <div class="shop__case-name a-title">{{ c.name }}</div>
          <div class="shop__case-desc">{{ c.description }}</div>
          <div class="shop__case-price"><img class="a-coin" src="./art/sprites/credit.png" width="18" height="15" alt="" />{{ c.price }}</div>
        </button>
      </div>

      <div class="a-panel shop__detail">
        <div class="shop__detail-head">
          <div>
            <div class="a-label">Inhalt und Wahrscheinlichkeiten</div>
            <div class="shop__odds">
              <span class="a-rarity-text" v-for="g in contents" :key="g.rarity.id" :style="{ '--r': g.rarity.color }">{{ g.rarity.name }} {{ pct(g.odds) }}</span>
            </div>
          </div>
          <v-btn
            color="primary"
            size="large"
            prepend-icon="mdi-lock-open-variant"
            :disabled="p.credits < current.price"
            @click="open()"
          >
            Öffnen · {{ current.price }}
          </v-btn>
        </div>
        <p v-if="p.credits < current.price" class="shop__need">
          Dir fehlen {{ current.price - p.credits }} Credits. Credits gibt es für abgeschlossene Matches, Kills und Siege.
        </p>
        <p v-if="error" class="shop__need">{{ error }}</p>

        <div class="shop__list a-scroll">
          <div v-for="g in contents" :key="g.rarity.id" class="shop__group">
            <div class="shop__group-title a-rarity-text" :style="{ '--r': g.rarity.color }">
              {{ g.rarity.name }} · {{ pct(g.odds) }} gesamt
            </div>
            <div class="shop__skins">
              <div v-for="s in g.skins" :key="s.id" class="a-skin-card shop__skin" :class="`rarity-${s.rarity}`">
                <img :src="s.thumb" :alt="s.name" draggable="false" />
                <div class="shop__skin-info">
                  <b>{{ s.name }}</b>
                  <span>{{ WEAPONS[s.weapon].short }} · {{ pct(s.chance) }}</span>
                </div>
                <v-icon v-if="s.owned" class="shop__owned" size="16" title="Bereits im Inventar">mdi-check-circle</v-icon>
              </div>
            </div>
          </div>
          <p class="shop__fine">
            Innerhalb einer Seltenheit ist jeder Skin gleich wahrscheinlich. Doppelte Skins werden automatisch in
            {{ Math.round((current.dupeRefund ?? DUPLICATE_REFUND) * 100) }} % des Case-Preises zurückgewandelt. Skins sind rein kosmetisch.
          </p>
        </div>
      </div>
    </div>

    <CaseOpening
      v-if="opening"
      :key="opening.result.skin.id + Math.random()"
      :case-def="opening.caseDef"
      :result="opening.result"
      @close="opening = null"
      @again="again"
    />
  </div>
</template>

<style scoped>
.shop__body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 14px;
}

.shop__cases {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}

.shop__case {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px;
  border-radius: var(--a-radius);
  border: 2px solid var(--a-line);
  background: var(--a-panel);
  color: var(--a-text);
  cursor: pointer;
  text-align: center;
}

.shop__case--active {
  border-color: var(--a-gold);
  background: var(--a-panel-2);
}

.shop__box { image-rendering: pixelated; object-fit: contain; margin: 3px 0 6px; }
.shop__case:hover .shop__box { transform: translateY(-2px); }
.shop__case-name {
  font-size: 18px;
}

.shop__case-desc {
  font-size: 12px;
  color: var(--a-muted);
}

.shop__case-price {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--a-font);
  font-size: 12px;
  color: var(--a-gold);
}

.shop__detail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 14px 16px;
}

.shop__detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.shop__odds {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 6px;
  font-size: 13px;
  font-weight: 700;
}

.shop__need {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--a-gold);
}

.shop__list {
  flex: 1;
  min-height: 0;
  margin-top: 12px;
}

.shop__group {
  margin-bottom: 14px;
}

.shop__group-title {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.shop__skins {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}

.shop__skin-info {
  display: flex;
  flex-direction: column;
  padding: 4px 8px 6px;
  font-size: 12px;
}

.shop__skin-info span {
  color: var(--a-muted);
  font-size: 12px;
}

.shop__owned {
  position: absolute;
  top: 6px;
  right: 6px;
  color: var(--a-green);
}

.shop__fine {
  font-size: 12px;
  color: var(--a-muted);
}
@container (max-width: 750px) {
  .shop__body { display: flex; flex-direction: column; overflow-y: auto; }
  .shop__cases { flex: none; flex-direction: row; overflow-x: auto; }
  .shop__case { flex: 1 0 140px; padding: 10px; }
  .shop__detail { flex: none; }
  .shop__detail-head { flex-wrap: wrap; }
  .shop__skins { grid-template-columns: repeat(auto-fill, minmax(min(128px, 100%), 1fr)); }
}
</style>
