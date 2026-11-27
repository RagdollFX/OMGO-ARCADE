<!-- Streckenumriss als SVG (Hauptlinie + Abzweigungen, Start/Ziel). -->
<script setup>
import { computed } from 'vue'
import { getTrack } from '../shared/tracks/index.js'

const props = defineProps({ trackId: { type: String, required: true }, color: { type: String, default: '#3ef0ff' } })

const data = computed(() => {
  const t = getTrack(props.trackId)
  const b = t.bounds
  const w = b.maxX - b.minX
  const h = b.maxZ - b.minZ
  const s = 100 / Math.max(w, h)
  const ox = (100 - w * s) / 2
  const oy = (100 - h * s) / 2
  const pt = (x, z) => `${(ox + (x - b.minX) * s).toFixed(1)},${(oy + (b.maxZ - z) * s).toFixed(1)}`
  const line = (p) => {
    const pts = []
    for (let i = 0; i < p.n; i += 3) pts.push(pt(p.x[i], p.z[i]))
    if (p.closed) pts.push(pt(p.x[0], p.z[0]))
    else pts.push(pt(p.x[p.n - 1], p.z[p.n - 1]))
    return pts.join(' ')
  }
  const start = pt(t.main.x[0], t.main.z[0]).split(',')
  return { main: line(t.main), branches: t.paths.slice(1).map((p) => ({ id: p.id, pts: line(p), hidden: p.hidden })), start }
})
</script>

<template>
  <svg viewBox="-6 -6 112 112" class="outline" aria-hidden="true">
    <polyline :points="data.main" fill="none" stroke="#0a0820" stroke-width="9" stroke-linejoin="round" />
    <polyline :points="data.main" fill="none" :stroke="color" stroke-width="4.5" stroke-linejoin="round" />
    <polyline v-for="b in data.branches" :key="b.id" :points="b.pts" fill="none" :stroke="b.hidden ? '#b65cff' : '#ffcf3a'" stroke-width="2.4" :stroke-dasharray="b.hidden ? '2 2' : '0'" />
    <rect :x="+data.start[0] - 3" :y="+data.start[1] - 3" width="6" height="6" fill="#fff" stroke="#0a0820" />
  </svg>
</template>

<style scoped>
.outline { width: 100%; height: 100%; display: block; }
</style>
