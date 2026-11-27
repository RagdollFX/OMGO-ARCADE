<!--
  Case-Opening: horizontale Rolle mit Beschleunigung, langem Abbremsen und Spannungsaufbau.
  WICHTIG: Der Gewinn (props.result) steht bereits fest, bevor die Animation startet. Die Rolle wird so
  gebaut, dass genau dieser Skin unter der Markierung stehen bleibt – die übrigen Felder sind nur Optik.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount, inject } from 'vue'
import gsap from 'gsap'
import { RARITIES, RARITY_ORDER, SKIN_BY_ID, caseContents } from '../shared/skins.js'
import { rollLoot } from '../../../core/loot.js'
import { WEAPONS } from '../shared/config.js'
import { getAudio } from '../client/audio.js'
import { skinThumb } from './skinThumbs.js'
import SkinPreview from './SkinPreview.vue'

const props = defineProps({
  caseDef: { type: Object, required: true },
  result: { type: Object, required: true }, // { skin, duplicate, refund }
})
const emit = defineEmits(['close', 'again'])
const profile = inject('arenaProfile')
const audio = getAudio()

const ITEM_W = 168
const WIN_INDEX = 52
const items = ref([])
const trackRef = ref(null)
const windowRef = ref(null)
const phase = ref('spin') // spin | reveal
const shake = ref(false)
let tl = null
let lastIndex = -1

const rarity = computed(() => RARITIES[props.result.skin.rarity])
const rarityIdx = computed(() => RARITY_ORDER.indexOf(props.result.skin.rarity))
const equipped = computed(() => profile.state.equipped[props.result.skin.weapon] === props.result.skin.id)
const canAgain = computed(() => profile.state.credits >= props.caseDef.price)

/** Füllfelder nach denselben Wahrscheinlichkeiten (nur Optik), der Gewinn an fester Stelle. */
function buildReel() {
  const contents = caseContents(props.caseDef)
  const list = []
  for (let i = 0; i < WIN_INDEX + 8; i++) {
    if (i === WIN_INDEX) {
      list.push(props.result.skin)
      continue
    }
    // Kurz vor dem Ziel gern seltene Felder zeigen – erhöht die Spannung
    const rare = i > WIN_INDEX - 4 && i < WIN_INDEX + 3 && Math.random() < 0.35 && ['legendary', 'epic'].find((k) => contents[k].length)
    if (rare) list.push(contents[rare][Math.floor(Math.random() * contents[rare].length)])
    else list.push(rollLoot(props.caseDef, SKIN_BY_ID, Math.random))
  }
  items.value = list.map((s, i) => ({ key: i, skin: s, thumb: skinThumb(s.id, s.weapon), rarity: RARITIES[s.rarity] }))
}

function spin() {
  phase.value = 'spin'
  const center = (windowRef.value?.clientWidth ?? 800) / 2
  // Zufällige Landeposition innerhalb des Gewinnfelds (nicht immer exakt mittig)
  const jitter = (Math.random() - 0.5) * (ITEM_W - 30)
  const target = WIN_INDEX * ITEM_W + ITEM_W / 2 - center + jitter
  const state = { x: 0 }
  const apply = () => {
    if (trackRef.value) trackRef.value.style.transform = `translate3d(${-state.x}px, 0, 0)`
    // Tick bei jedem Feld, das die Markierung passiert
    const idx = Math.floor((state.x + center) / ITEM_W)
    if (idx !== lastIndex) {
      lastIndex = idx
      audio.play('tick', null, 0.8)
    }
  }
  // Beschleunigen (power2.in) und dann lange abbremsen (power3.out), Übergang ohne Geschwindigkeitssprung
  const x1 = target / 6
  tl = gsap.timeline({ onComplete: reveal })
  tl.to(state, { x: x1, duration: 0.8, ease: 'power2.in', onUpdate: apply })
  tl.to(state, { x: target, duration: 6, ease: 'power3.out', onUpdate: apply })
  tl.to({}, { duration: 0.45 }) // kurzer Moment Stille vor der Auflösung
}

function reveal() {
  phase.value = 'reveal'
  audio.play('reveal', null, 1, rarityIdx.value)
  if (rarityIdx.value >= 3) {
    shake.value = true
    setTimeout(() => (shake.value = false), 600)
  }
}

function skip() {
  if (tl) tl.progress(1)
}

function equip() {
  profile.equip(props.result.skin.weapon, props.result.skin.id)
}

onMounted(() => {
  buildReel()
  requestAnimationFrame(spin)
})

onBeforeUnmount(() => tl?.kill())

const burst = Array.from({ length: 28 }, (_, i) => ({
  i,
  angle: (i / 28) * 360 + Math.random() * 8,
  dist: 140 + Math.random() * 160,
  delay: Math.random() * 0.15,
  size: 6 + Math.random() * 8,
}))
</script>

<template>
  <div class="open" :class="[`rarity-${result.skin.rarity}`, { 'open--shake': shake }]">
    <div class="a-title open__title">{{ caseDef.name.toUpperCase() }}</div>

    <!-- Rolle -->
    <div v-show="phase === 'spin'" ref="windowRef" class="open__window">
      <div ref="trackRef" class="open__track">
        <div v-for="it in items" :key="it.key" class="open__item a-skin-card" :class="`rarity-${it.skin.rarity}`">
          <img :src="it.thumb" alt="" draggable="false" />
          <span>{{ it.skin.name }}</span>
        </div>
      </div>
      <div class="open__marker" />
      <div class="open__fade" />
    </div>
    <v-btn v-if="phase === 'spin'" variant="text" size="small" @click="skip">Überspringen</v-btn>

    <!-- Ergebnis -->
    <div v-if="phase === 'reveal'" class="open__result">
      <div v-if="rarityIdx >= 3" class="open__burst" :style="{ '--rc': rarity.color }">
        <i
          v-for="b in burst"
          :key="b.i"
          :style="{ '--a': `${b.angle}deg`, '--d': `${b.dist}px`, '--s': `${b.size}px`, animationDelay: `${b.delay}s` }"
        />
      </div>
      <div class="open__preview">
        <SkinPreview :skin-id="result.skin.id" :weapon="result.skin.weapon" :glow="rarity.color" />
      </div>
      <div class="open__info">
        <div class="open__rarity a-rarity-text" :style="{ '--r': rarity.color }">{{ rarity.name }}</div>
        <div class="a-title open__name">{{ result.skin.name }}</div>
        <div class="open__weapon">{{ WEAPONS[result.skin.weapon].name }}</div>
        <div v-if="result.duplicate" class="open__dupe">Duplikat – umgewandelt in +{{ result.refund }} Credits</div>
        <div class="open__actions">
          <v-btn v-if="!equipped" color="primary" prepend-icon="mdi-check-bold" @click="equip">Ausrüsten</v-btn>
          <v-btn v-else variant="tonal" prepend-icon="mdi-check" disabled>Ausgerüstet</v-btn>
          <v-btn variant="tonal" prepend-icon="mdi-replay" :disabled="!canAgain" @click="emit('again')">
            Nochmal ({{ caseDef.price }})
          </v-btn>
          <v-btn variant="text" @click="emit('close')">Schließen</v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.open {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: 18px;
  background: var(--a-ink);
  padding: 16px;
  overflow: auto;
}

.open--shake {
  animation: open-shake 0.08s linear 6;
}

@keyframes open-shake {
  25% {
    translate: 4px -3px;
  }
  75% {
    translate: -4px 3px;
  }
}

.open__title {
  font-size: 16px;
  color: var(--a-gold);
}

.open__window {
  position: relative;
  width: min(900px, calc(100% - 40px));
  height: 150px;
  overflow: hidden;
  border-radius: var(--a-radius);
  border: 1px solid var(--a-line);
  background: rgba(0, 0, 0, 0.35);
}

.open__track {
  position: absolute;
  top: 10px;
  left: 0;
  display: flex;
  will-change: transform;
}

.open__item {
  flex: 0 0 160px;
  margin: 0 4px;
  height: 128px;
  display: flex;
  flex-direction: column;
}

.open__item img {
  height: 92px;
  aspect-ratio: auto;
}

.open__item span {
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.open__marker {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 3px;
  margin-left: -1.5px;
  background: var(--a-gold);
}

.open__marker::before,
.open__marker::after {
  content: '';
  position: absolute;
  left: 50%;
  border: 9px solid transparent;
  transform: translateX(-50%);
}

.open__marker::before {
  top: 0;
  border-top-color: var(--a-gold);
}

.open__marker::after {
  bottom: 0;
  border-bottom-color: var(--a-gold);
}

.open__fade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, rgba(6, 9, 20, 0.95), transparent 22%, transparent 78%, rgba(6, 9, 20, 0.95));
}

.open__result {
  position: relative;
  display: grid;
  grid-template-columns: minmax(280px, 460px) minmax(220px, 320px);
  align-items: center;
  gap: 24px;
  max-width: 100%;
  padding: 18px;
  border: 1px solid var(--a-line);
  background: var(--a-panel);
  border-radius: var(--a-radius);
  animation: open-in .22s ease-out;
}

@keyframes open-in {
  from {
    transform: translateY(6px);
  }
}

.open__burst {
  position: absolute;
  left: 30%;
  top: 50%;
  pointer-events: none;
}

.open__burst i {
  position: absolute;
  width: var(--s);
  height: var(--s);
  background: var(--rc);
  box-shadow: 0 0 10px var(--rc);
  animation: open-burst 1.1s cubic-bezier(0.1, 0.8, 0.3, 1) forwards;
}

@keyframes open-burst {
  from {
    transform: rotate(var(--a)) translateX(0) rotate(0);
    opacity: 1;
  }
  to {
    transform: rotate(var(--a)) translateX(var(--d)) rotate(180deg);
    opacity: 0;
  }
}

.open__preview {
  height: 280px;
}

.open__info {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.open__rarity {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.open__name {
  font-size: 20px;
}

.open__weapon {
  color: var(--a-muted);
  font-size: 13px;
}

.open__dupe {
  font-size: 13px;
  color: var(--a-gold);
}

.open__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
@container (max-width: 710px) {
  .open__result { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .open__preview { height: clamp(96px, 25vh, 170px); }
}
</style>
