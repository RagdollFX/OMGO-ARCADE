<!--
  Stadtkarte (M): ganze Stadt aus der vorab gezeichneten Karte, Ebene „Bezirke“ eingefärbt, feste Orte, eigene
  Position, Auftragsziel (lila), Ebene „Gebiete“ (Besitzer je Gebiet in Gangfarbe, Einsätze/Angriffe markiert).
  Ein Klick zeigt Bezirk bzw. Gebiet. Milestone 5: Ebenen „Immobilien“ (eigene grün, Hauptquartier pink, zu
  verkaufen grau), „Fahrzeuge“ (eigene Autos) und „Orte“ (Händler, Garage, Pfandhaus, Gang-Hauptquartiere).
-->
<script setup>
import { onMounted, ref, watch } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { DISTRICTS, cellDistrict } from '../shared/districts.js'
import { CITY } from '../shared/config.js'
import { MAP_PAD, MAP_SCALE } from '../client/cityMap.js'
import { TERRITORIES, TILE, territoryAt, terrState } from '../shared/territories.js'
import { RIVAL_BY_ID, RIVALS } from '../shared/gangs.js'
import { propertyCatalog } from '../shared/properties.js'
import { TERRITORY_BY_ID } from '../shared/territories.js'

const props = defineProps({ map: { type: Object, required: true } })
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const canvas = ref(null)
const showDistricts = ref(false)
const showTerritories = ref(true)
const showProps = ref(true)
const showCars = ref(true)
const showPlaces = ref(true)
const ownerColor = (o) =>
  o === 'player' ? (store.state.gang?.color ?? '#ff3fa4') : o ? RIVAL_BY_ID[o].color : null
const ownerName = (o) =>
  o === 'player' ? (store.state.gang?.name ?? 'Du') : o ? RIVAL_BY_ID[o].name : 'Niemand'
const picked = ref(null)
const legend = Object.entries(DISTRICTS)

function draw() {
  const c = canvas.value
  if (!c) return
  const m = props.map.map
  const size = 1024
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  const s = size / m.size
  g.drawImage(m.canvas, 0, 0, size, size)
  if (showDistricts.value) {
    g.globalAlpha = 0.28
    for (let j = 0; j < CITY.grid; j++)
      for (let i = 0; i < CITY.grid; i++) {
        g.fillStyle = DISTRICTS[cellDistrict(i, j)].map
        const [x, z] = m.toPx(i * CITY.cell, j * CITY.cell)
        g.fillRect(x * s, z * s, CITY.cell * MAP_SCALE * s, CITY.cell * MAP_SCALE * s)
      }
    g.globalAlpha = 1
  }
  if (showTerritories.value) {
    const span = CITY.cell * TILE * MAP_SCALE * s
    const st = store.state
    const fights = new Set([
      ...(st.gang?.ops ?? []).map((o) => o.target),
      ...(st.gang?.threats ?? []).map((t) => t.target),
    ])
    g.font = '12px "Press Start Compact", monospace'
    g.textAlign = 'center'
    for (const T of TERRITORIES) {
      const owner = terrState(st, T.id).owner
      const [x, z] = m.toPx(T.ti * CITY.cell * TILE, T.tj * CITY.cell * TILE)
      const c = ownerColor(owner)
      if (c) {
        g.globalAlpha = 0.3
        g.fillStyle = c
        g.fillRect(x * s, z * s, span, span)
      }
      g.globalAlpha = 0.9
      g.strokeStyle = fights.has(T.id) ? '#ff4d5a' : (c ?? 'rgba(255,255,255,0.25)')
      g.lineWidth = fights.has(T.id) ? 4 : 1.5
      g.strokeRect(x * s + 2, z * s + 2, span - 4, span - 4)
      g.globalAlpha = 0.75
      g.fillStyle = '#fff'
      g.fillText(T.name, x * s + span / 2, z * s + span - 8)
    }
    g.globalAlpha = 1
  }
  const st = store.state
  const dot = (x, z, r, color, square = false) => {
    const [px, pz] = m.toPx(x, z)
    g.fillStyle = color
    g.beginPath()
    if (square) g.rect(px * s - r, pz * s - r, r * 2, r * 2)
    else g.arc(px * s, pz * s, r, 0, Math.PI * 2)
    g.fill()
  }
  if (showProps.value) {
    const owned = new Map((st.properties ?? []).map((h) => [h.id, h]))
    for (const p of propertyCatalog(props.map.city)) {
      const h = owned.get(p.id)
      const hq = st.gang?.hqProperty === p.id
      if (h) {
        dot(p.door.x, p.door.z, hq ? 7 : 5.5, '#000', true)
        dot(p.door.x, p.door.z, hq ? 5.5 : 4, hq ? '#ff3fa4' : '#8cf06a', true)
      } else dot(p.door.x, p.door.z, 2.2, 'rgba(220,220,220,0.55)', true)
    }
  }
  if (showCars.value)
    for (const v of st.vehicles ?? []) {
      dot(v.x, v.z, 5, '#000')
      dot(v.x, v.z, 3.6, '#ff7a2f')
    }
  if (showPlaces.value) {
    const pl = store.hud.places ?? {}
    for (const [k, c] of [
      ['wholesale', '#5aff9a'],
      ['garage', '#ffb03a'],
      ['pawn', '#38e1ff'],
    ])
      if (pl[k]) {
        dot(pl[k].x, pl[k].z, 6, '#000')
        dot(pl[k].x, pl[k].z, 4.5, c)
      }
    for (const r of RIVALS) {
      const T = TERRITORY_BY_ID[r.hq]
      dot(T.cx, T.cz, 8, '#000')
      dot(T.cx, T.cz, 6, r.color)
    }
  }
  g.font = '13px "Press Start Compact", monospace'
  g.textAlign = 'center'
  for (const l of props.map.landmarks) {
    const [x, z] = m.toPx(l.x, l.z)
    g.fillStyle = l.id === 'home' ? '#8cf06a' : '#ffd23f'
    g.beginPath()
    g.arc(x * s, z * s, 5, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fff'
    g.shadowColor = '#000'
    g.shadowBlur = 4
    g.fillText(l.name, x * s, z * s - 9)
    g.shadowBlur = 0
  }
  // Auftragsziel
  const t = store.hud.mission?.target
  if (t) {
    const [tx, tz] = m.toPx(t.x, t.z)
    g.strokeStyle = '#b36bff'
    g.lineWidth = 3
    g.beginPath()
    g.arc(tx * s, tz * s, 9, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = '#b36bff'
    g.beginPath()
    g.arc(tx * s, tz * s, 4, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fff'
    g.shadowColor = '#000'
    g.shadowBlur = 4
    g.fillText(t.label, tx * s, tz * s - 14)
    g.shadowBlur = 0
  }
  const [px, pz] = m.toPx(store.hud.x, store.hud.z)
  g.save()
  g.translate(px * s, pz * s)
  g.rotate(-store.hud.yaw + Math.PI)
  g.fillStyle = '#ff3fa4'
  g.strokeStyle = '#fff'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(0, -11)
  g.lineTo(7, 8)
  g.lineTo(0, 4)
  g.lineTo(-7, 8)
  g.closePath()
  g.fill()
  g.stroke()
  g.restore()
}

function onClick(e) {
  const r = e.currentTarget.getBoundingClientRect()
  const m = props.map.map
  const wx = ((e.clientX - r.left) / r.width) * (m.size / MAP_SCALE) - MAP_PAD
  const wz = ((e.clientY - r.top) / r.height) * (m.size / MAP_SCALE) - MAP_PAD
  const d = cellDistrict(Math.floor(wx / CITY.cell), Math.floor(wz / CITY.cell))
  const T = territoryAt(wx, wz)
  if (showTerritories.value && T) {
    const owner = terrState(store.state, T.id).owner
    picked.value = {
      id: T.id,
      name: T.name,
      desc: `${DISTRICTS[T.district].name} · Besitzer: ${ownerName(owner)}`,
      police: T.security,
      wealth: DISTRICTS[T.district].wealth,
    }
    return
  }
  picked.value = d === 'edge' ? null : { id: d, ...DISTRICTS[d] }
}

onMounted(draw)
watch([showDistricts, showTerritories, showProps, showCars, showPlaces], draw)
</script>

<template>
  <div class="uw-overlay" @click.self="emit('close')">
    <div class="uw-panel uw-map">
      <canvas ref="canvas" @click="onClick" />
      <div class="uw-panel uw-map__legend">
        <label style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px">
          <input v-model="showDistricts" type="checkbox" />
          Bezirke
        </label>
        <label style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px">
          <input v-model="showTerritories" type="checkbox" />
          Gebiete
        </label>
        <label style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px">
          <input v-model="showProps" type="checkbox" />
          Immobilien
        </label>
        <label style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px">
          <input v-model="showCars" type="checkbox" />
          Fahrzeuge
        </label>
        <label style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px">
          <input v-model="showPlaces" type="checkbox" />
          Orte
        </label>
        <div v-for="[id, d] in legend" :key="id">
          <i :style="{ background: d.map }" />{{ d.name }}
        </div>
        <div style="margin-top: 6px"><i style="background: #8cf06a" />Dein Apartment</div>
        <div><i style="background: #ffd23f" />Bekannte Orte</div>
      </div>
      <div
        v-if="picked"
        class="uw-panel"
        style="position: absolute; left: 12px; top: 12px; padding: 10px 14px; max-width: 260px"
      >
        <div style="font-size: 18px; font-weight: 700">{{ picked.name }}</div>
        <div style="font-size: 13px; color: var(--uw-muted); margin-top: 4px">
          {{ picked.desc }}
        </div>
        <div class="uw-label" style="margin-top: 8px">
          Polizeipräsenz {{ Math.round(picked.police * 100) }} % · Wohlstand
          {{ Math.round(picked.wealth * 100) }} %
        </div>
      </div>
      <div class="uw-map__close">
        <span class="uw-key">M</span> / <span class="uw-key">ESC</span> schließen · Klick auf einen
        Bezirk für Details
      </div>
    </div>
  </div>
</template>
