<script setup>
import { computed } from 'vue'
import { DRIFT } from '../shared/config.js'

const props = defineProps({
  speed: { type: Number, default: 0 }, // m/s from the racing simulation
  charge: { type: Number, default: 0 },
  tier: { type: Number, default: 0 },
})

// The dial artwork covers 0–450 km/h over 264°. The outer LEDs span 308°.
const kmh = computed(() => Math.round(Math.abs(props.speed) * 3.6))
const needleAngle = computed(() => -132 + 264 * Math.min(kmh.value / 450, 1))
const chargeFraction = computed(() => Math.max(0, Math.min(1, props.charge / DRIFT.tiers.at(-1))))
const chargePercent = computed(() => Math.round(chargeFraction.value * 100))
const chargeLabel = computed(() => [DRIFT.tierNames[props.tier - 1], chargePercent.value + ' %'].filter(Boolean).join(', '))
const colors = ['#b8ede0', '#9cf9ff', '#ffe395', '#f1b9ff']
const tierLabels = ['DRIFT', 'MINI', 'SUPER', 'ULTRA']
// The eleventh sprite is an unlit digit on the LCD glass.
const digits = computed(() => String(kmh.value).padStart(3, ' ').split('').map(c => c === ' ' ? 10 : Number(c)))
</script>

<template>
  <div class="speedometer" role="group" aria-label="Tacho">
    <div
      class="speedometer__ring"
      role="progressbar"
      aria-label="Drift-Boost"
      :aria-valuenow="chargePercent"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuetext="chargeLabel"
      :style="{ '--sweep': chargeFraction * 308 + 'deg', backgroundPositionY: props.tier * 100 / 3 + '%' }"
    />
    <div class="speedometer__needle" aria-hidden="true" :style="{ transform: 'rotate(' + needleAngle + 'deg)' }" />
    <div class="speedometer__pivot" aria-hidden="true" />
    <div class="speedometer__lcd" role="img" :aria-label="kmh + ' km/h'">
      <i v-for="(digit, index) in digits" :key="index" :style="{ backgroundPositionX: digit * 10 + '%' }" />
    </div>
    <span class="speedometer__tier" aria-hidden="true" :style="{ color: colors[props.tier] }">{{ tierLabels[props.tier] }}</span>
  </div>
</template>

<style scoped>
.speedometer {
  position: absolute;
  right: clamp(6px, 1.3cqw, 18px);
  bottom: clamp(6px, 1.5cqh, 14px);
  width: min(clamp(120px, 18cqw, 200px), 36cqh);
  aspect-ratio: 1;
  container-type: inline-size;
  background: url('./art/speedometer/dial.png') center / contain no-repeat;
  image-rendering: pixelated;
  filter: drop-shadow(0 2px 3px #07121abf);
}
.speedometer__ring {
  position: absolute;
  inset: 0;
  background: url('./art/speedometer/boost.png') 0 0 / 100% 400% no-repeat;
  mask-image: conic-gradient(from 206deg, #000 0deg var(--sweep), transparent var(--sweep) 360deg);
}
.speedometer__needle {
  position: absolute;
  left: 46.5625%;
  top: 14.6875%;
  width: 6.875%;
  height: 41.25%;
  transform-origin: 50% 85.6061%;
  background: url('./art/speedometer/pointer.png') center / contain no-repeat;
}
.speedometer__pivot {
  position: absolute;
  left: 45.3125%;
  top: 45.3125%;
  width: 9.375%;
  height: 9.375%;
  background: url('./art/speedometer/pivot.png') center / contain no-repeat;
}
.speedometer__lcd {
  position: absolute;
  top: 64.375%;
  left: 36%;
  width: 28%;
  height: 9.375%;
  display: flex;
  justify-content: center;
  gap: .65cqw;
}
.speedometer__lcd i {
  width: 26.786%;
  height: 100%;
  background: url('./art/speedometer/lcd.png') 0 0 / 1100% 100% no-repeat;
}
.speedometer__tier {
  position: absolute;
  inset: 87% 0 auto;
  text-align: center;
  font: 400 4.65cqw/1.3 var(--r-pixel);
  text-shadow: none;
}
</style>
