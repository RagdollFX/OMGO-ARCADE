<!--
  OMGO CRAWLER – Waffenkammer: Loadout (Nahkampfwaffe wählen) und Kisten (Cases für Arcade-Credits).
  Kaufen/Ziehen/Buchen übernimmt der ArcadeStore (openCase); die Rolle ist nur Optik und bleibt exakt auf dem
  gezogenen Gegenstand stehen. Vorschaubilder sind die echten Voxel-Modelle (weaponThumbs.js).
-->
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import gsap from 'gsap'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { rollLoot } from '../../../core/loot.js'
import { useArcadeStore } from '../../../../../stores/arcade.js'
import { CASES, GAME_ID, MELEE, MELEE_ORDER } from '../config.js'
import { ITEM_BY_ID, MELEE_SLOT, equippedMelee, ownsMelee } from '../meta.js'
import { weaponThumb } from './weaponThumbs.js'

const props = defineProps({ tab: { type: String, default: 'loadout' } })
const emit = defineEmits(['close', 'equip'])
const arcade = useArcadeStore()

const tab = ref(props.tab)
const credits = computed(() => arcade.credits)
const equipped = computed(() => equippedMelee(arcade))
const selected = ref(equipped.value)
const weapons = computed(() =>
  MELEE_ORDER.map((id) => ({ ...MELEE[id], owned: ownsMelee(arcade, id), count: arcade.itemCount(GAME_ID, id) })),
)
const sel = computed(() => weapons.value.find((w) => w.id === selected.value) ?? weapons.value[0])
const KIND = { cut: 'Klinge – trennt sauber', blunt: 'Stumpf – zermalmt, Köpfe platzen', pierce: 'Spitze – bohrt tief' }
const bars = (w) => [
  ['SCHADEN', w.damage / 125],
  ['TEMPO', w.speed / 1.35],
  ['REICHWEITE', w.range / 3.4],
  ['WUCHT', w.weight / 2.3],
  ['DURCHSCHLAG', w.cleave / 4],
]
const rarity = (id) => RARITIES[id] ?? RARITIES.common

function equip(id) {
  if (!ownsMelee(arcade, id)) return
  arcade.equip(GAME_ID, MELEE_SLOT, id)
  emit('equip', id)
}

// ---------- Kisten ----------
const cases = CASES.map((c) => ({ ...c, def: arcade.casesOf(GAME_ID).find((x) => x.id === c.id) }))
const contents = (c) => {
  const groups = arcade.caseContents(GAME_ID, c.def)
  return RARITY_ORDER.filter((r) => c.def.odds[r] > 0 && groups[r]?.length).map((r) => ({ rarity: r, chance: c.def.odds[r], items: groups[r] }))
}
const error = ref('')
const opening = ref(null) // { caseDef, result, reel, phase }
const trackRef = ref(null)
const windowRef = ref(null)
const ITEM_W = 150
const WIN_INDEX = 42
let tl = null

function openCase(c) {
  error.value = ''
  const result = arcade.openCase(GAME_ID, c.id)
  if (!result.ok) {
    error.value = result.error ?? 'Nicht genug Credits'
    return
  }
  const reel = []
  for (let i = 0; i < WIN_INDEX + 7; i++) {
    const it = i === WIN_INDEX ? result.item : rollLoot(c.def, ITEM_BY_ID, Math.random)
    reel.push({ key: i, it: MELEE[it.id] ?? it })
  }
  opening.value = { c, result, reel, phase: 'spin' }
  requestAnimationFrame(() => requestAnimationFrame(spin))
}

let audioCtx = null
function tick(freq = 900, vol = 0.05) {
  try {
    audioCtx ??= new AudioContext()
    const o = audioCtx.createOscillator()
    const g = audioCtx.createGain()
    o.type = 'square'
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, audioCtx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05)
    o.connect(g).connect(audioCtx.destination)
    o.start()
    o.stop(audioCtx.currentTime + 0.06)
  } catch {
    // ohne Audio
  }
}

function spin() {
  const center = (windowRef.value?.clientWidth ?? 800) / 2
  const target = WIN_INDEX * ITEM_W + ITEM_W / 2 - center + (Math.random() - 0.5) * (ITEM_W - 30)
  const s = { x: 0 }
  let last = -1
  const apply = () => {
    if (trackRef.value) trackRef.value.style.transform = `translate3d(${-s.x}px,0,0)`
    const idx = Math.floor((s.x + center) / ITEM_W)
    if (idx !== last) {
      last = idx
      tick()
    }
  }
  tl = gsap.timeline({ onComplete: reveal })
  tl.to(s, { x: target / 6, duration: 0.7, ease: 'power2.in', onUpdate: apply })
  tl.to(s, { x: target, duration: 5, ease: 'power3.out', onUpdate: apply })
  tl.to({}, { duration: 0.3 })
}

function reveal() {
  if (!opening.value) return
  opening.value.phase = 'reveal'
  const r = RARITY_ORDER.indexOf(opening.value.result.item.rarity)
  ;[0, 1, 2].slice(0, r + 1).forEach((k) => setTimeout(() => tick(400 + k * 200 + r * 120, 0.08), k * 90))
}

const skip = () => tl?.progress(1)
const closeOpening = () => {
  tl?.kill()
  opening.value = null
}
onBeforeUnmount(() => {
  tl?.kill()
  audioCtx?.close().catch(() => {})
})
</script>

<template>
  <div class="armory" @pointerdown.stop>
    <div class="armory__head">
      <div class="armory__tabs">
        <button :class="{ on: tab === 'loadout' }" @click="tab = 'loadout'">LOADOUT</button>
        <button :class="{ on: tab === 'cases' }" @click="tab = 'cases'">KISTEN</button>
      </div>
      <div class="armory__credits">{{ credits }} CREDITS</div>
      <button class="armory__close" @click="emit('close')">✕</button>
    </div>

    <!-- Loadout -->
    <div v-if="tab === 'loadout'" class="armory__loadout">
      <div class="armory__grid">
        <button
          v-for="w in weapons"
          :key="w.id"
          class="card"
          :class="{ locked: !w.owned, active: w.id === equipped, sel: w.id === selected }"
          :style="{ '--rc': rarity(w.rarity).color }"
          @click="selected = w.id"
          @dblclick="equip(w.id)"
        >
          <img :src="weaponThumb(w.id)" alt="" draggable="false" />
          <span class="card__name">{{ w.owned ? w.name : '???' }}</span>
          <span class="card__rarity">{{ rarity(w.rarity).name }}</span>
          <span v-if="w.id === equipped" class="card__tag">AUSGERÜSTET</span>
          <span v-else-if="!w.owned" class="card__tag card__tag--lock">GESPERRT</span>
        </button>
      </div>
      <div class="armory__detail" :style="{ '--rc': rarity(sel.rarity).color }">
        <img class="armory__big" :class="{ locked: !sel.owned }" :src="weaponThumb(sel.id)" alt="" />
        <div class="armory__rarity">{{ rarity(sel.rarity).name }}</div>
        <div class="armory__name">{{ sel.name }}</div>
        <div class="armory__kind">{{ KIND[sel.kind] }}{{ sel.twoHanded ? ' · beidhändig' : '' }}</div>
        <p class="armory__desc">{{ sel.desc }}</p>
        <div class="armory__bars">
          <div v-for="[label, v] in bars(sel)" :key="label" class="bar">
            <span>{{ label }}</span>
            <i><b :style="{ width: `${Math.min(100, v * 100)}%` }" /></i>
          </div>
        </div>
        <div v-if="sel.lifesteal" class="armory__perk">KILLS HEILEN +{{ sel.lifesteal }}</div>
        <button v-if="sel.owned && sel.id !== equipped" class="armory__btn" @click="equip(sel.id)">AUSRÜSTEN</button>
        <div v-else-if="sel.owned" class="armory__btn armory__btn--done">AUSGERÜSTET</div>
        <button v-else class="armory__btn armory__btn--alt" @click="tab = 'cases'">IN KISTEN ZU FINDEN</button>
      </div>
    </div>

    <!-- Kisten -->
    <div v-else class="armory__cases">
      <div v-for="c in cases" :key="c.id" class="case" :style="{ '--c1': c.colors[0], '--c2': c.colors[1] }">
        <div class="case__box"><span>{{ c.name.toUpperCase() }}</span></div>
        <p class="case__desc">{{ c.description }}</p>
        <div class="case__contents">
          <div v-for="g in contents(c)" :key="g.rarity" class="case__group" :style="{ '--rc': rarity(g.rarity).color }">
            <span class="case__chance">{{ rarity(g.rarity).name }} {{ (g.chance * 100).toFixed(g.chance < 0.02 ? 1 : 0) }}%</span>
            <img v-for="it in g.items" :key="it.id" :src="weaponThumb(it.id)" :title="it.name" alt="" />
          </div>
        </div>
        <button class="armory__btn" :disabled="credits < c.price" @click="openCase(c)">ÖFFNEN · {{ c.price }}</button>
      </div>
      <div v-if="error" class="armory__error">{{ error }}</div>
    </div>

    <!-- Öffnen -->
    <div v-if="opening" class="open" :style="{ '--rc': rarity(opening.result.item.rarity).color }">
      <div class="open__title">{{ opening.c.name.toUpperCase() }}</div>
      <div v-show="opening.phase === 'spin'" ref="windowRef" class="open__window">
        <div ref="trackRef" class="open__track">
          <div v-for="r in opening.reel" :key="r.key" class="open__item" :style="{ '--rc': rarity(r.it.rarity).color }">
            <img :src="weaponThumb(r.it.id)" alt="" draggable="false" />
            <span>{{ r.it.name }}</span>
          </div>
        </div>
        <div class="open__marker" />
      </div>
      <button v-if="opening.phase === 'spin'" class="armory__link" @click="skip">ÜBERSPRINGEN</button>
      <div v-else class="open__result">
        <img class="open__big" :src="weaponThumb(opening.result.item.id)" alt="" />
        <div class="armory__rarity">{{ rarity(opening.result.item.rarity).name }}</div>
        <div class="armory__name">{{ MELEE[opening.result.item.id].name }}</div>
        <div v-if="opening.result.duplicate" class="open__dupe">DUPLIKAT – {{ opening.result.refund }} CREDITS ZURÜCK</div>
        <div v-else class="open__new">NEU IN DER WAFFENKAMMER!</div>
        <div class="open__actions">
          <button v-if="equipped !== opening.result.item.id" class="armory__btn" @click="equip(opening.result.item.id)">AUSRÜSTEN</button>
          <div v-else class="armory__btn armory__btn--done">AUSGERÜSTET</div>
          <button class="armory__btn armory__btn--alt" :disabled="credits < opening.c.price" @click="openCase(opening.c)">NOCHMAL · {{ opening.c.price }}</button>
          <button class="armory__link" @click="closeOpening">SCHLIESSEN</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.armory {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  padding: 18px 22px;
  gap: 14px;
  background: radial-gradient(ellipse at 50% 30%, rgba(60, 4, 10, 0.94), rgba(6, 2, 4, 0.98));
  font-family: var(--c-font);
  color: #e8dada;
  cursor: default;
  overflow: auto;
}
.armory__head {
  display: flex;
  align-items: center;
  gap: 16px;
}
.armory__tabs {
  display: flex;
  gap: 8px;
}
.armory__tabs button,
.armory__close {
  font-family: inherit;
  font-size: 11px;
  padding: 9px 14px;
  border: 2px solid #5a2a2e;
  background: rgba(0, 0, 0, 0.4);
  color: #c8a8a8;
  cursor: pointer;
}
.armory__tabs button.on {
  border-color: var(--c-gold);
  color: var(--c-gold);
}
.armory__credits {
  margin-left: auto;
  font-size: 11px;
  color: #8affa0;
}
.armory__close {
  padding: 9px 12px;
}

.armory__loadout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 360px);
  gap: 18px;
  min-height: 0;
  flex: 1;
}
.armory__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
  align-content: start;
}
.card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 8px 12px;
  border: 2px solid color-mix(in srgb, var(--rc) 45%, #000);
  background: linear-gradient(180deg, color-mix(in srgb, var(--rc) 16%, transparent), rgba(0, 0, 0, 0.55));
  color: inherit;
  font-family: inherit;
  cursor: pointer;
  transition: transform 0.1s;
}
.card:hover {
  transform: translateY(-2px);
}
.card.sel {
  border-color: var(--rc);
  box-shadow: 0 0 16px color-mix(in srgb, var(--rc) 50%, transparent);
}
.card img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
}
.card.locked img {
  filter: brightness(0) drop-shadow(0 0 1px rgba(255, 255, 255, 0.35));
}
.card__name {
  font-size: 8px;
  text-align: center;
}
.card__rarity {
  font-size: 7px;
  color: var(--rc);
}
.card__tag {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 6px;
  padding: 3px 4px;
  background: var(--c-gold);
  color: #1a0a00;
}
.card__tag--lock {
  background: #3a2a2e;
  color: #aa8a8a;
}

.armory__detail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 2px solid color-mix(in srgb, var(--rc) 60%, #000);
  background: rgba(0, 0, 0, 0.45);
}
.armory__big {
  width: 100%;
  max-height: 220px;
  object-fit: contain;
  filter: drop-shadow(0 0 18px color-mix(in srgb, var(--rc) 45%, transparent));
}
.armory__big.locked {
  filter: brightness(0) drop-shadow(0 0 2px rgba(255, 255, 255, 0.4));
}
.armory__rarity {
  font-size: 9px;
  color: var(--rc);
}
.armory__name {
  font-size: 14px;
  color: #fff;
}
.armory__kind {
  font-size: 8px;
  color: #c8a8a8;
}
.armory__desc {
  margin: 0;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 14px;
  color: #e0c8c8;
}
.armory__bars {
  display: grid;
  gap: 7px;
}
.bar {
  display: grid;
  grid-template-columns: 110px 1fr;
  align-items: center;
  font-size: 7px;
  color: #b89898;
}
.bar i {
  height: 8px;
  border: 1px solid #5a2a2e;
  background: rgba(0, 0, 0, 0.5);
}
.bar b {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #8a0a10, #ff4a3a);
}
.armory__perk {
  font-size: 8px;
  color: #ff8a5a;
}
.armory__btn {
  font-family: inherit;
  font-size: 10px;
  padding: 12px 14px;
  border: 2px solid #ff4a3a;
  background: #8a0a10;
  color: #fff;
  cursor: pointer;
  text-align: center;
}
.armory__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.armory__btn--done {
  border-color: #5a5a5a;
  background: transparent;
  color: #aaa;
  cursor: default;
}
.armory__btn--alt {
  border-color: var(--c-gold);
  background: transparent;
  color: var(--c-gold);
}
.armory__link {
  font-family: inherit;
  font-size: 8px;
  border: 0;
  background: none;
  color: #c8a8a8;
  cursor: pointer;
  padding: 8px;
}
.armory__error {
  font-size: 9px;
  color: #ff6a5a;
}

.armory__cases {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
  align-content: start;
}
.case {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 2px solid var(--c2);
  background: linear-gradient(180deg, color-mix(in srgb, var(--c1) 70%, transparent), rgba(0, 0, 0, 0.6));
}
.case__box {
  height: 90px;
  display: grid;
  place-items: center;
  border: 3px solid var(--c2);
  background: repeating-linear-gradient(90deg, var(--c1) 0 12px, color-mix(in srgb, var(--c1) 70%, #000) 12px 24px);
  box-shadow: inset 0 0 24px rgba(0, 0, 0, 0.7), 0 0 18px color-mix(in srgb, var(--c2) 35%, transparent);
}
.case__box span {
  font-size: 11px;
  color: #fff;
  text-shadow: 2px 2px 0 #000;
}
.case__desc {
  margin: 0;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 14px;
}
.case__contents {
  display: grid;
  gap: 6px;
}
.case__group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  border-left: 3px solid var(--rc);
  padding-left: 6px;
}
.case__chance {
  font-size: 7px;
  color: var(--rc);
  width: 100%;
}
.case__group img {
  width: 40px;
  height: 40px;
  object-fit: contain;
  background: rgba(0, 0, 0, 0.35);
}

.open {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 16px;
  background: radial-gradient(ellipse at 50% 40%, #3a0608, #060203 70%);
}
.open__title {
  font-size: 14px;
  color: var(--c-gold);
}
.open__window {
  position: relative;
  width: min(900px, calc(100% - 30px));
  height: 170px;
  overflow: hidden;
  border: 2px solid #5a2a2e;
  background: rgba(0, 0, 0, 0.45);
}
.open__track {
  position: absolute;
  top: 10px;
  left: 0;
  display: flex;
  will-change: transform;
}
.open__item {
  flex: 0 0 142px;
  margin: 0 4px;
  height: 148px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border: 2px solid var(--rc);
  background: linear-gradient(180deg, color-mix(in srgb, var(--rc) 22%, transparent), rgba(0, 0, 0, 0.6));
  font-size: 7px;
}
.open__item img {
  width: 110px;
  height: 110px;
  object-fit: contain;
}
.open__marker {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 3px;
  margin-left: -1.5px;
  background: var(--c-gold);
  box-shadow: 0 0 12px var(--c-gold);
}
.open__result {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  animation: open-in 0.3s ease-out;
}
.open__big {
  width: min(320px, 60vw);
  aspect-ratio: 1;
  object-fit: contain;
  filter: drop-shadow(0 0 28px var(--rc));
}
.open__dupe {
  font-size: 9px;
  color: #c8a8a8;
}
.open__new {
  font-size: 10px;
  color: #8affa0;
}
.open__actions {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
}
@keyframes open-in {
  from {
    transform: scale(0.6);
    opacity: 0;
  }
}
@media (max-width: 760px) {
  .armory__loadout {
    grid-template-columns: 1fr;
  }
}
</style>
