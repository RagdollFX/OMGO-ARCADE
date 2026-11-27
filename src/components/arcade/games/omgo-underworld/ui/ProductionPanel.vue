<!--
  Produktion im Apartment (shared/production.js):
    mixer   Rezept wählen → Geschicklichkeitsspiel (Zeiger im grünen Bereich stoppen) → Charge reift über Spielzeit →
            abholen (Rohware)
    packer  Rohware zu verkaufsfertiger Ware verpacken
  Mit dem Controller: Schaltflächen per Steuerkreuz, A löst aus (auch "Stopp" im Geschicklichkeitsspiel).
-->
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { ITEMS } from '../shared/items.js'

const props = defineProps({
  engine: { type: Object, default: null },
  kind: { type: String, required: true },
})
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const tick = ref(0)
const msg = ref('')
const api = computed(() => props.engine?.crime ?? null)
const info = computed(() => {
  void tick.value
  return api.value?.production() ?? null
})
const bulk = computed(() => {
  void tick.value
  return store.state.inventory.filter((s) => ITEMS[s.id]?.cat === 'bulk')
})

// Geschicklichkeitsspiel
const game = ref(null) // { recipe, needle }
let raf = 0
let t0 = 0
function startGame(r) {
  msg.value = ''
  game.value = { recipe: r.id, name: r.name, needle: 0 }
  t0 = performance.now()
  const loop = (now) => {
    if (!game.value) return
    // Zeiger pendelt immer schneller hin und her
    const t = (now - t0) / 1000
    game.value.needle = 0.5 + 0.5 * Math.sin(t * (2.6 + t * 0.35))
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)
}
function stopGame() {
  cancelAnimationFrame(raf)
  const g = game.value
  game.value = null
  const res = api.value?.startMix(g.recipe, g.needle)
  msg.value = res?.ok
    ? `Charge angesetzt – Qualität ${Math.round(res.q * 100)} %.`
    : (res?.error ?? 'Fehler')
  tick.value++
}
onBeforeUnmount(() => cancelAnimationFrame(raf))

function collect() {
  const res = api.value?.collect()
  msg.value = res?.ok ? `${res.units}× ${ITEMS[res.item].name} abgeholt.` : res?.error
  tick.value++
}
function pack() {
  const res = api.value?.pack()
  msg.value = res?.ok ? `${res.units} Einheiten verpackt – bereit für die Straße.` : res?.error
  tick.value++
}
const fmtLeft = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)
</script>

<template>
  <div class="uw-panel uw-modal uw-confirm uw-modal--wide">
    <template v-if="kind === 'mixer' && info">
      <div class="uw-logo__small">MISCHSTATION</div>
      <template v-if="game">
        <h2 style="margin: 2px 0 4px">{{ game.name }}</h2>
        <p>Stopp den Zeiger möglichst in der Mitte – das bestimmt die Qualität.</p>
        <div class="uw-meter">
          <div class="uw-meter__needle" :style="{ left: `${game.needle * 100}%` }" />
        </div>
        <button class="uw-btn uw-btn--primary" @click="stopGame">
          <i class="mdi mdi-stop" />Stopp!
        </button>
      </template>
      <template v-else-if="info.job">
        <h2 style="margin: 2px 0 4px">{{ info.job.name }}</h2>
        <p>
          Qualität {{ Math.round(info.job.q * 100) }} % ·
          {{ info.job.progress >= 1 ? 'fertig' : `noch ${fmtLeft(info.job.left)} (Spielzeit)` }}
        </p>
        <div class="uw-bar__track" style="height: 10px">
          <div
            class="uw-bar__fill"
            :style="{ width: `${info.job.progress * 100}%`, background: 'var(--uw-green)' }"
          />
        </div>
        <button class="uw-btn uw-btn--primary" :disabled="info.job.progress < 1" @click="collect">
          <i class="mdi mdi-hand-extended" />Charge abholen
        </button>
      </template>
      <template v-else>
        <p>Wähle ein Rezept. Die Zutaten gibt es am Pier 8.</p>
        <div v-for="r in info.recipes" :key="r.id" class="uw-row">
          <i class="mdi mdi-flask" />
          <div class="uw-row__grow">
            <b>{{ r.name }}</b>
            <small>
              <span
                v-for="(n, id) in r.inputs"
                :key="id"
                :style="{ color: r.have[id] >= n ? '' : 'var(--uw-red)' }"
              >
                {{ n }}× {{ ITEMS[id].name }} ({{ r.have[id] }}) ·
              </span>
              {{ r.units }} Einheiten · {{ fmtLeft(r.minutes) }}
            </small>
          </div>
          <button
            class="uw-btn uw-btn--small"
            :disabled="!r.check.ok"
            :title="r.check.error"
            @click="startGame(r)"
          >
            Mischen
          </button>
        </div>
      </template>
    </template>

    <template v-else-if="kind === 'packer'">
      <div class="uw-logo__small">VERPACKUNGSTISCH</div>
      <p v-if="!bulk.length">Keine Rohware dabei. Hol erst eine Charge an der Mischstation ab.</p>
      <div v-for="s in bulk" :key="`${s.id}:${s.q}`" class="uw-row">
        <i class="mdi mdi-shaker-outline" />
        <div class="uw-row__grow">
          {{ s.n }}× {{ ITEMS[s.id].name }}
          <small>Qualität {{ Math.round((s.q ?? 0) * 100) }} %</small>
        </div>
      </div>
      <button class="uw-btn uw-btn--primary" :disabled="!bulk.length" @click="pack">
        <i class="mdi mdi-package-variant" />Alles verpacken
      </button>
    </template>

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn" @click="emit('close')"><i class="mdi mdi-close" />Fertig</button>
  </div>
</template>
