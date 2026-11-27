<!-- Drift-Anzeige: Winkelbogen mit Nadel (Zonen: zu wenig / gut / perfekt / überdreht), laufende Combo-Punkte mit
     Multiplikator und nach jeder Combo die Bewertung (oder „Kontakt!“ bei Wandberührung). Daten: client/driftScore.js -->
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { DRIFT_SCORE } from '../client/driftScore.js'

const props = defineProps({ ds: { type: Object, default: null } })

const fmt = (n) => Math.round(n).toLocaleString('de-DE')

// Bogen: −90° (links) … +90° (rechts); Winkel des Autos auf die Nadel abgebildet (Vorzeichen = Driftrichtung)
const { minAngle, idealAngle, overAngle } = DRIFT_SCORE
const angle = computed(() => Math.max(-90, Math.min(90, props.ds?.angle ?? 0)))
const absAngle = computed(() => Math.abs(angle.value))
const zone = computed(() => {
  const a = absAngle.value
  if (a < minAngle) return 'none'
  if (a < idealAngle) return 'good'
  if (a < overAngle) return 'perfect'
  return 'over'
})
const visible = computed(() => !!props.ds && (props.ds.active || absAngle.value > minAngle))

// Ergebnis nach einer Combo kurz einblenden
const result = ref(null)
let timer = null
watch(
  () => props.ds?.last?.id,
  () => {
    if (!props.ds?.last) return
    result.value = props.ds.last
    clearTimeout(timer)
    timer = setTimeout(() => (result.value = null), 2200)
  },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="dm">
    <transition name="dm-fade">
      <div v-if="visible" class="dm__gauge" :class="`dm__gauge--${zone}`">
        <div class="dm__dial" role="img" :aria-label="`Driftwinkel ${Math.round(angle)} Grad`">
          <span class="dm__needle" :style="{ transform: 'rotate(' + angle + 'deg)' }" />
          <span class="dm__pivot" />
          <span class="dm__angle">{{ Math.round(absAngle) }}°</span>
        </div>
        <div v-if="ds.active" class="dm__combo race-strip">
          <b>{{ fmt(ds.combo) }}</b>
          <span class="dm__mult" :class="{ 'dm__mult--max': ds.mult >= 5 }">×{{ ds.mult.toFixed(1) }}</span>
        </div>
      </div>
    </transition>
    <transition name="dm-pop">
      <div v-if="result && !ds?.active" :key="result.id" class="dm__result race-strip" :class="{ 'dm__result--fail': result.failed }">
        <div class="dm__grade">{{ result.grade }}</div>
        <div class="dm__points">{{ result.failed ? '−' : '+' }}{{ fmt(result.points) }}</div>
      </div>
    </transition>
    <div v-if="ds && ds.total > 0" class="dm__total race-strip">DRIFT {{ fmt(ds.total) }}</div>
  </div>
</template>

<style scoped>
.dm { position:absolute; left:var(--hud-x); top:calc(var(--hud-y) + clamp(44px,5.6cqw,69px)); display:grid; justify-items:start; gap:3px; pointer-events:none; font-family:var(--r-pixel); }
.dm__gauge { display:grid; justify-items:center; }
.dm__dial { position:relative; width:min(clamp(80px,9.5cqw,123px),22cqh); aspect-ratio:98/50; background:url('./art/instruments/drift.png') center/contain no-repeat; image-rendering:pixelated; }
.dm__needle { position:absolute; left:47%; bottom:10%; width:6%; height:64%; transform-origin:center bottom; background:url('./art/speedometer/pointer.png') center/100% 100% no-repeat; }
.dm__pivot { position:absolute; width:9%; aspect-ratio:1; left:45.5%; top:81%; background:url('./art/speedometer/pivot.png') center/contain no-repeat; }
.dm__angle,.dm__combo,.dm__result,.dm__total { font-size:clamp(7px,.88cqw,11px); line-height:1.45; color:#dbeae3; }
.dm__angle { position:absolute; bottom:12%; right:7%; background:#10202b; }
.dm__combo { display:flex; gap:8px; }.dm__mult,.dm__grade { color:#ffd785; }.dm__points,.dm__mult--max,.dm__gauge--perfect .dm__angle { color:#b7f5b9; }
.dm__gauge--over .dm__angle,.dm__result--fail :is(.dm__grade,.dm__points) { color:#ff938a; }
.dm__result { max-width:clamp(95px,15cqw,185px); overflow-wrap:anywhere; }.dm__total { color:#b7d9d1; font-size:clamp(6px,.68cqw,9px); }
.dm-fade-enter-active,.dm-fade-leave-active,.dm-pop-enter-active,.dm-pop-leave-active { transition:opacity .15s; }
.dm-fade-enter-from,.dm-fade-leave-to,.dm-pop-enter-from,.dm-pop-leave-to { opacity:0; }
@container (max-height:330px) { .dm__total { display:none; } }
</style>
