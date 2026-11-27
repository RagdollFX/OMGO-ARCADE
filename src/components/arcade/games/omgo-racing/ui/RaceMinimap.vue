<script setup>
import { computed, ref, watchEffect } from 'vue'
import { getTrack } from '../shared/tracks/index.js'
import locator from './art/instruments/locator.png'

const props = defineProps({ trackId: { type: String, required: true }, dots: Array })
const width = 96, height = 82
const canvas = ref(null)
const projection = computed(() => {
  const track = getTrack(props.trackId)
  const b = track.bounds
  const scale = Math.min((width - 14) / (b.maxX - b.minX), (height - 12) / (b.maxZ - b.minZ))
  return {
    track,
    x: x => Math.round(width / 2 + (x - (b.minX + b.maxX) / 2) * scale),
    y: z => Math.round(height / 2 - (z - (b.minZ + b.maxZ) / 2) * scale),
  }
})
// The route only changes with the track. Racers move independently on the glass.
watchEffect(() => {
  const ctx = canvas.value?.getContext('2d')
  if (!ctx) return
  const { track, x, y } = projection.value
  ctx.clearRect(0, 0, width, height)
  ctx.lineJoin = 'round'
  for (const path of track.paths) {
    ctx.beginPath()
    ctx.moveTo(x(path.x[0]), y(path.z[0]))
    for (let i = 1; i < path.n; i++) ctx.lineTo(x(path.x[i]), y(path.z[i]))
    if (path.closed) ctx.closePath()
    ctx.lineWidth = path.kind === 'main' ? 5 : 3
    ctx.strokeStyle = '#071019'
    ctx.stroke()
    ctx.lineWidth = path.kind === 'main' ? 2.5 : 1.5
    ctx.strokeStyle = path.kind === 'main' ? '#b8ebd8' : '#e8b256'
    ctx.stroke()
  }
  const startX = x(track.main.x[0]), startY = y(track.main.z[0])
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#10202b' : '#fff6ce'
    ctx.fillRect(startX - 3 + i * 2, startY - 2 + j * 2, 2, 2)
  }
})
function markerStyle(dot) {
  return {
    left: projection.value.x(dot.x) / width * 100 + '%',
    top: projection.value.y(dot.z) / height * 100 + '%',
    '--heading': (dot.yaw ?? 0) + 'rad',
    '--driver': dot.color,
  }
}
</script>

<template>
  <div class="navigator" role="img" aria-label="Streckenkarte mit Rennpositionen">
    <div class="navigator__glass">
      <canvas ref="canvas" :width="width" :height="height" />
      <template v-for="dot in dots" :key="dot.id">
        <img v-if="dot.local" :src="locator" alt="" class="navigator__local" :style="markerStyle(dot)">
        <i v-else class="navigator__rival" :style="markerStyle(dot)" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.navigator { position:absolute; bottom:var(--hud-y); left:var(--hud-x); width:min(clamp(92px,13cqw,150px),31cqh); aspect-ratio:112/114; background:url('./art/instruments/navigator.png') center/contain no-repeat; image-rendering:pixelated; }
.navigator__glass { position:absolute; inset:9% 7.15% 19%; }
canvas { width:100%; height:100%; display:block; }
.navigator__rival,.navigator__local { position:absolute; transform:translate(-50%,-50%); }
.navigator__rival { width:5%; aspect-ratio:1; background:var(--driver); outline:1px solid #071019; }
.navigator__local { width:13.54%; z-index:1; transform:translate(-50%,-50%) rotate(var(--heading)); }
</style>
