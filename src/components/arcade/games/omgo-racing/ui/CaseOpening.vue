<!--
  Case-Opening: horizontale Rolle (Beschleunigen, langes Abbremsen), Auflösung mit 3D-Vorschau.
  Der Gewinn (props.result) wurde vorher im ArcadeStore gezogen und gebucht – die Rolle ist nur Optik
  und bleibt exakt auf diesem Gegenstand stehen.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount, inject } from 'vue'
import gsap from 'gsap'
import { RARITIES, RARITY_ORDER } from '../../../core/rarities.js'
import { rollLoot } from '../../../core/loot.js'
import { COSMETIC_BY_ID, SLOT_NAMES, resolveLook } from '../shared/cosmetics.js'
import { getAudio } from '../client/audio.js'
import { itemThumb } from './itemThumbs.js'
import KartPreview from './KartPreview.vue'

const props = defineProps({ caseDef: { type: Object, required: true }, result: { type: Object, required: true } })
const emit = defineEmits(['close', 'again'])
const profile = inject('racingProfile')
const audio = getAudio()

const ITEM_W = 168
const WIN_INDEX = 48
const reel = ref([])
const trackRef = ref(null)
const windowRef = ref(null)
const phase = ref('spin')
const shake = ref(false)
let tl = null
let lastIdx = -1

const item = computed(() => props.result.item)
const rarity = computed(() => RARITIES[item.value.rarity])
const rarityIdx = computed(() => RARITY_ORDER.indexOf(item.value.rarity))
const equipped = computed(() => profile.state.equipped[item.value.slot] === item.value.id)
const canAgain = computed(() => profile.state.credits >= props.caseDef.price)
const previewLook = computed(() => resolveLook({ ...profile.equippedCosmetics(), [item.value.slot]: item.value.id }))

function buildReel() {
  const contents = profile.arcade.caseContents('omgo-racing', props.caseDef)
  const list = []
  for (let i = 0; i < WIN_INDEX + 8; i++) {
    if (i === WIN_INDEX) {
      list.push(item.value)
      continue
    }
    const tease = i > WIN_INDEX - 4 && i < WIN_INDEX + 3 && Math.random() < 0.35 && ['legendary', 'epic'].find((k) => contents[k].length)
    list.push(tease ? contents[tease][Math.floor(Math.random() * contents[tease].length)] : rollLoot(props.caseDef, COSMETIC_BY_ID, Math.random))
  }
  reel.value = list.map((it, i) => ({ key: i, it }))
}

function spin() {
  const center = (windowRef.value?.clientWidth ?? 800) / 2
  const jitter = (Math.random() - 0.5) * (ITEM_W - 30)
  const target = WIN_INDEX * ITEM_W + ITEM_W / 2 - center + jitter
  const s = { x: 0 }
  const apply = () => {
    if (trackRef.value) trackRef.value.style.transform = `translate3d(${-s.x}px,0,0)`
    const idx = Math.floor((s.x + center) / ITEM_W)
    if (idx !== lastIdx) {
      lastIdx = idx
      audio.play('tick')
    }
  }
  tl = gsap.timeline({ onComplete: reveal })
  tl.to(s, { x: target / 6, duration: 0.8, ease: 'power2.in', onUpdate: apply })
  tl.to(s, { x: target, duration: 5.6, ease: 'power3.out', onUpdate: apply })
  tl.to({}, { duration: 0.4 })
}

function reveal() {
  phase.value = 'reveal'
  audio.play('reveal', null, 1, rarityIdx.value)
  if (rarityIdx.value >= 3) {
    shake.value = true
    setTimeout(() => (shake.value = false), 600)
  }
}

const skip = () => tl?.progress(1)
const equip = () => profile.equip(item.value.slot, item.value.id)

onMounted(() => {
  buildReel()
  requestAnimationFrame(spin)
})
onBeforeUnmount(() => tl?.kill())

const burst = Array.from({ length: 30 }, (_, i) => ({ i, a: (i / 30) * 360, d: 140 + Math.random() * 160, s: 6 + Math.random() * 9, delay: Math.random() * 0.15 }))
</script>

<template>
  <div class="open" :class="[`rarity-${item.rarity}`, { 'open--shake': shake }]">
    <div class="open__title">{{ caseDef.name.toUpperCase() }}</div>
    <div v-show="phase === 'spin'" ref="windowRef" class="open__window">
      <div ref="trackRef" class="open__track">
        <div v-for="r in reel" :key="r.key" class="open__item r-item-card" :class="`rarity-${r.it.rarity}`">
          <img :src="itemThumb(r.it.id)" alt="" draggable="false" />
          <span class="r-item-name">{{ r.it.name }}</span>
        </div>
      </div>
      <div class="open__marker" />
      <div class="open__fade" />
    </div>
    <v-btn v-if="phase === 'spin'" variant="text" size="small" @click="skip">Überspringen</v-btn>

    <div v-if="phase === 'reveal'" class="open__result r-panel">
      <div v-if="rarityIdx >= 3" class="open__burst" :style="{ '--rc': rarity.color }">
        <i v-for="b in burst" :key="b.i" :style="{ '--a': `${b.a}deg`, '--d': `${b.d}px`, '--s': `${b.s}px`, animationDelay: `${b.delay}s` }" />
      </div>
      <div class="open__preview"><KartPreview :look="previewLook" :focus="item.slot" :glow="rarity.color" /></div>
      <div class="open__info">
        <div class="open__rarity r-rarity">{{ rarity.name }}</div>
        <div class="open__name">{{ item.name }}</div>
        <div class="open__slot">{{ SLOT_NAMES[item.slot] }}</div>
        <div v-if="result.duplicate" class="open__dupe">Duplikat – {{ result.refund }} Credits zurück</div>
        <div v-else class="open__new">Neu im Inventar!</div>
        <div class="open__actions">
          <v-btn v-if="!equipped" color="primary" prepend-icon="mdi-check-bold" @click="equip">Ausrüsten</v-btn>
          <v-btn v-else disabled prepend-icon="mdi-check">Ausgerüstet</v-btn>
          <v-btn prepend-icon="mdi-replay" :disabled="!canAgain" @click="emit('again')">Nochmal ({{ caseDef.price }})</v-btn>
          <v-btn variant="text" @click="emit('close')">Schließen</v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.open { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 16px; padding: 16px; overflow: auto; background: radial-gradient(ellipse at 50% 40%, #2a2358, var(--r-bg) 70%); }
.open--shake { animation: open-shake 0.08s linear 6; }
@keyframes open-shake { 25% { translate: 4px -3px; } 75% { translate: -4px 3px; } }
.open__title { font-family: var(--r-pixel); font-size: 14px; color: var(--r-gold); }
.open__window { position: relative; width: min(900px, calc(100% - 30px)); height: 160px; overflow: hidden; border-radius: var(--r-radius); border: 1px solid var(--r-line); background: rgb(0 0 0 / 35%); }
.open__track { position: absolute; top: 10px; left: 0; display: flex; will-change: transform; }
.open__item { flex: 0 0 160px; margin: 0 4px; height: 138px; }
.open__item img { height: 108px; aspect-ratio: auto; }
.open__marker { position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; margin-left: -1.5px; background: var(--r-gold); box-shadow: 0 0 12px var(--r-gold); }
.open__fade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(90deg, var(--r-bg), transparent 22%, transparent 78%, var(--r-bg)); }
.open__result { position: relative; display: grid; grid-template-columns: minmax(280px, 460px) minmax(220px, 320px); gap: 22px; align-items: center; padding: 16px; animation: open-in 0.25s ease-out; }
@keyframes open-in { from { transform: translateY(8px); opacity: 0; } }
.open__preview { height: 300px; }
.open__info { display: flex; flex-direction: column; gap: 8px; }
.open__rarity { font-size: 13px; font-weight: 800; letter-spacing: 0.15em; text-transform: uppercase; }
.open__name { font-family: var(--r-title); font-style: italic; font-size: 30px; line-height: 1.05; }
.open__slot { color: var(--r-muted); font-size: 13px; }
.open__dupe { color: var(--r-gold); font-size: 13px; }
.open__new { color: var(--r-lime); font-size: 13px; font-weight: 700; }
.open__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.open__burst { position: absolute; left: 30%; top: 50%; pointer-events: none; }
.open__burst i { position: absolute; width: var(--s); height: var(--s); background: var(--rc); box-shadow: 0 0 10px var(--rc); animation: open-burst 1.1s cubic-bezier(0.1, 0.8, 0.3, 1) forwards; }
@keyframes open-burst { from { transform: rotate(var(--a)) translateX(0); opacity: 1; } to { transform: rotate(var(--a)) translateX(var(--d)) rotate(180deg); opacity: 0; } }
@container (max-width: 710px) { .open__result { grid-template-columns: 1fr; } .open__preview { height: 200px; } }
</style>
