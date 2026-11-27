<!--
  Case-Opening von OMGO PETS: horizontale Rolle (Beschleunigen, langes Abbremsen), danach die Auflösung.
  Der Gewinn (props.result) wurde vorher im ArcadeStore gezogen und gebucht – die Rolle ist nur Optik und
  bleibt exakt auf diesem Gegenstand stehen (gleiches Prinzip wie in OMGO WARFARE und OMGO RACING).
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import gsap from 'gsap'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { rollLoot } from '../../../core/loot.js'
import { ITEM_BY_ID, SLOT_NAMES, lookSlotOf } from '../shared/items.js'
import { GAME_ID } from '../shared/game.js'
import { getSpecies } from '../shared/species.js'
import { usePetsStore } from '../meta/petStore.js'
import { itemThumb } from '../client/thumbs.js'
import { playSound } from '../client/audio.js'

const props = defineProps({ caseDef: { type: Object, required: true }, result: { type: Object, required: true }, volume: { type: Number, default: 0.6 } })
const emit = defineEmits(['close', 'again', 'activated'])
const store = usePetsStore()

const ITEM_W = 132
const WIN_INDEX = 44
const reel = ref([])
const trackRef = ref(null)
const windowRef = ref(null)
const phase = ref('spin')
let tl = null
let lastIdx = -1

const item = computed(() => props.result.item)
const rarity = computed(() => RARITIES[item.value.rarity])
const rarityIdx = computed(() => RARITY_ORDER.indexOf(item.value.rarity))
const slot = computed(() => lookSlotOf(item.value))
const equipped = computed(() => slot.value && store.activeLook[slot.value] === item.value.id)
const canAgain = computed(() => store.arcade.credits >= props.caseDef.price)
const isActivePet = computed(() => item.value.category === 'pet' && store.activeId === item.value.species)

const kindText = computed(() => {
  const it = item.value
  if (it.category === 'pack') return `${props.result.unpacked?.amount ?? it.unpack.amount}× ${props.result.unpacked?.food?.name ?? ''} im Inventar`
  if (it.category === 'pet') return props.result.duplicate ? `Schon im Hub – ${props.result.refund} Credits zurück` : `${getSpecies(it.species).name} zieht bei dir ein!`
  if (props.result.duplicate) return `Duplikat – ${props.result.refund} Credits zurück`
  return `Neu: ${SLOT_NAMES[it.slot] ?? ''}`
})

function buildReel() {
  const contents = store.arcade.caseContents(GAME_ID, props.caseDef)
  const list = []
  for (let i = 0; i < WIN_INDEX + 7; i++) {
    if (i === WIN_INDEX) {
      list.push(item.value)
      continue
    }
    const tease = i > WIN_INDEX - 4 && i < WIN_INDEX + 3 && Math.random() < 0.35 && ['legendary', 'epic'].find((k) => contents[k].length)
    list.push(tease ? contents[tease][Math.floor(Math.random() * contents[tease].length)] : rollLoot(props.caseDef, ITEM_BY_ID, Math.random))
  }
  reel.value = list.map((it, i) => ({ key: i, it }))
}

function spin() {
  const center = (windowRef.value?.clientWidth ?? 700) / 2
  const jitter = (Math.random() - 0.5) * (ITEM_W - 30)
  const target = WIN_INDEX * ITEM_W + ITEM_W / 2 - center + jitter
  const s = { x: 0 }
  const apply = () => {
    if (trackRef.value) trackRef.value.style.transform = `translate3d(${-s.x}px,0,0)`
    const idx = Math.floor((s.x + center) / ITEM_W)
    if (idx !== lastIdx) {
      lastIdx = idx
      playSound('tick', {}, props.volume * 0.6)
    }
  }
  tl = gsap.timeline({ onComplete: reveal })
  tl.to(s, { x: target / 6, duration: 0.7, ease: 'power2.in', onUpdate: apply })
  tl.to(s, { x: target, duration: 4.8, ease: 'power3.out', onUpdate: apply })
  tl.to({}, { duration: 0.35 })
}

function reveal() {
  phase.value = 'reveal'
  playSound('reveal', {}, props.volume, rarityIdx.value)
}

const skip = () => tl?.progress(1)
const equip = () => store.equip(slot.value, item.value.id)
function activate() {
  store.setActive(item.value.species)
  emit('activated', item.value.species)
}

onMounted(() => {
  buildReel()
  requestAnimationFrame(spin)
})
onBeforeUnmount(() => tl?.kill())

const burst = Array.from({ length: 26 }, (_, i) => ({ i, a: (i / 26) * 360, d: 120 + Math.random() * 150, s: 6 + Math.random() * 8, delay: Math.random() * 0.15 }))
</script>

<template>
  <div class="open" :class="`rarity-${item.rarity}`">
    <div class="p-title">{{ caseDef.name.toUpperCase() }}</div>
    <div v-show="phase === 'spin'" ref="windowRef" class="open__window">
      <div ref="trackRef" class="open__track">
        <div v-for="r in reel" :key="r.key" class="open__item p-item" :class="`rarity-${r.it.rarity}`">
          <img :src="itemThumb(r.it.id)" alt="" draggable="false" />
          <span class="p-item__name">{{ r.it.name }}</span>
        </div>
      </div>
      <div class="open__marker" />
      <div class="open__fade" />
    </div>
    <v-btn v-if="phase === 'spin'" variant="text" size="small" @click="skip">Überspringen</v-btn>

    <div v-if="phase === 'reveal'" class="open__result p-card">
      <div v-if="rarityIdx >= 3" class="open__burst" :style="{ '--rc': rarity.color }">
        <i v-for="b in burst" :key="b.i" :style="{ '--a': `${b.a}deg`, '--d': `${b.d}px`, '--s': `${b.s}px`, animationDelay: `${b.delay}s` }" />
      </div>
      <div class="open__preview" :style="{ '--rc': rarity.color }"><img :src="itemThumb(item.id)" alt="" /></div>
      <div class="open__info">
        <div class="p-rarity">{{ rarity.name }}</div>
        <div class="open__name">{{ item.name }}</div>
        <div class="open__kind" :class="{ 'open__kind--dupe': result.duplicate }">{{ kindText }}</div>
        <div class="open__actions">
          <template v-if="slot">
            <v-btn v-if="!equipped" color="primary" size="small" prepend-icon="mdi-check-bold" @click="equip">Ausrüsten</v-btn>
            <v-btn v-else size="small" disabled prepend-icon="mdi-check">Ausgerüstet</v-btn>
          </template>
          <template v-if="item.category === 'pet'">
            <v-btn v-if="!isActivePet" color="primary" size="small" prepend-icon="mdi-paw" @click="activate">Als Begleiter wählen</v-btn>
            <v-btn v-else size="small" disabled prepend-icon="mdi-check">Aktiver Begleiter</v-btn>
          </template>
          <v-btn size="small" variant="tonal" color="#ffd166" prepend-icon="mdi-replay" :disabled="!canAgain" @click="emit('again')">Nochmal ({{ caseDef.price }})</v-btn>
          <v-btn size="small" variant="text" color="white" class="open__close" @click="emit('close')">Schließen</v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.open {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: 16px;
  padding: 16px;
  overflow: auto;
  background: radial-gradient(ellipse at 50% 40%, rgb(80 60 130 / 96%), rgb(24 18 40 / 98%) 70%);
}
.open__window {
  position: relative;
  width: min(820px, calc(100% - 20px));
  height: 150px;
  overflow: hidden;
  border-radius: var(--p-radius);
  border: 1px solid var(--p-line);
  background: rgb(0 0 0 / 30%);
}
.open__track {
  position: absolute;
  top: 10px;
  left: 0;
  display: flex;
  will-change: transform;
}
.open__item {
  flex: 0 0 124px;
  margin: 0 4px;
  height: 128px;
  cursor: default;
}
.open__item img {
  height: 86px;
}
.open__marker {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 3px;
  margin-left: -1.5px;
  background: var(--p-gold);
  box-shadow: 0 0 12px var(--p-gold);
}
.open__fade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, rgb(24 18 40), transparent 22%, transparent 78%, rgb(24 18 40));
}
.open__result {
  position: relative;
  display: grid;
  grid-template-columns: 220px minmax(200px, 300px);
  gap: 20px;
  align-items: center;
  padding: 16px;
  animation: open-in 0.25s ease-out;
}
@keyframes open-in {
  from {
    transform: translateY(8px) scale(0.97);
    opacity: 0;
  }
}
.open__preview {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border-radius: 16px;
  background: radial-gradient(circle, color-mix(in srgb, var(--rc) 40%, transparent), transparent 70%);
}
.open__preview img {
  width: 90%;
  animation: open-float 2.4s ease-in-out infinite;
}
@keyframes open-float {
  50% {
    translate: 0 -6px;
  }
}
.open__info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.open__name {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.1;
}
.open__kind {
  color: var(--p-mint);
  font-size: 13px;
  font-weight: 700;
}
.open__kind--dupe {
  color: var(--p-gold);
}
.open__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.open__burst {
  position: absolute;
  left: 120px;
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
    transform: rotate(var(--a)) translateX(0);
    opacity: 1;
  }
  to {
    transform: rotate(var(--a)) translateX(var(--d)) rotate(180deg);
    opacity: 0;
  }
}
@container (max-width: 620px) {
  .open__result {
    grid-template-columns: 1fr;
  }
}
</style>
