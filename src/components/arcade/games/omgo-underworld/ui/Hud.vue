<!--
  HUD: Minimap (dreht mit der Kamera), Bezirk, Uhrzeit/Tag, Bargeld, Gesundheit/Rüstung/Ausdauer,
  Interaktionshinweis und Tacho beim Fahren. Werte kommen ~10× pro Sekunde aus der Engine (store.hud),
  die Minimap zeichnet mit jedem Bild aus der vorab gerenderten Stadtkarte.
  Milestone 3: Fahndungssterne (blinken, solange die Polizei sucht), Waffe/Munition, Auftrag mit Restzeit,
  Fortschrittsbalken (Aufbrechen, Festnahme, Überfall), Fadenkreuz/Zielerfassung, Polizei und Ziel auf der Minimap.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { clockText } from '../shared/state.js'

const props = defineProps({ map: { type: Object, default: null } })
const store = useUnderworldStore()
const hud = store.hud
const mini = ref(null)

const clock = computed(() => clockText(hud.minute))
const cash = computed(() => `$${Math.floor(hud.cash).toLocaleString('de-DE')}`)
const kmh = computed(() => Math.round(hud.speed * 3.6))
const nightIcon = computed(() =>
  hud.night > 0.5
    ? 'mdi-weather-night'
    : hud.night > 0.1
      ? 'mdi-weather-sunset'
      : 'mdi-white-balance-sunny',
)
/** Restzeit des Auftrags (Spielminuten → h:mm), bei Tagesaufträgen ohne Anzeige */
const missionLeft = computed(() => {
  const m = hud.mission
  if (!m || m.left > 1000) return ''
  return `${Math.floor(m.left / 60)}:${String(Math.floor(m.left % 60)).padStart(2, '0')} h`
})
const progressPct = computed(() => Math.round(Math.min(1, hud.progress?.t ?? 0) * 100))

let raf = 0
// Spieler-Position weich nachführen (HUD-Werte kommen nur 10× pro Sekunde)
const smooth = { x: 0, z: 0, yaw: 0, cam: 0, init: false }
function draw() {
  raf = requestAnimationFrame(draw)
  const c = mini.value
  const m = props.map?.map
  if (!c || !m) return
  if (c.width !== 352) {
    c.width = 352
    c.height = 352
  }
  const g = c.getContext('2d')
  const k = 0.25
  if (!smooth.init)
    Object.assign(smooth, { x: hud.x, z: hud.z, yaw: hud.yaw, cam: hud.camYaw, init: true })
  smooth.x += (hud.x - smooth.x) * k
  smooth.z += (hud.z - smooth.z) * k
  const dw = ((hud.camYaw - smooth.cam + Math.PI * 3) % (Math.PI * 2)) - Math.PI
  smooth.cam += dw * k
  const dy = ((hud.yaw - smooth.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
  smooth.yaw += dy * k
  const zoom = hud.vehicle ? 0.75 + Math.min(0.35, hud.speed / 120) : 0.95
  const [px, pz] = m.toPx(smooth.x, smooth.z)
  g.save()
  g.fillStyle = '#10141b'
  g.fillRect(0, 0, 352, 352)
  g.translate(176, 176)
  // Karte so drehen, dass „oben“ der Blickrichtung der Kamera entspricht (vorwärts = (−sin yaw, −cos yaw))
  g.rotate(smooth.cam)
  g.scale(1 / zoom, 1 / zoom)
  g.drawImage(m.canvas, -px, -pz)
  // feste Orte
  for (const l of props.map.landmarks) {
    const [lx, lz] = m.toPx(l.x, l.z)
    g.fillStyle = l.id === 'home' ? '#8cf06a' : '#ffd23f'
    g.beginPath()
    g.arc(lx - px, lz - pz, 7 * zoom, 0, Math.PI * 2)
    g.fill()
  }
  // Suchgebiet der Polizei (pulsierender Kreis um die letzte bekannte Position)
  if (hud.search) {
    const [sx, sz] = m.toPx(hud.search.x, hud.search.z)
    const k = m.toPx(hud.search.x + hud.search.r, hud.search.z)[0] - sx
    g.fillStyle = `rgba(255, 60, 80, ${0.12 + 0.06 * Math.sin(performance.now() / 300)})`
    g.strokeStyle = 'rgba(255, 90, 110, 0.7)'
    g.lineWidth = 2 * zoom
    g.beginPath()
    g.arc(sx - px, sz - pz, k, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }
  // Polizei (blinkt rot/blau), Gangster rot
  const blink = Math.floor(performance.now() / 250) % 2 === 0
  for (const u of hud.police) {
    const [ux, uz] = m.toPx(u.x, u.z)
    g.fillStyle = u.color ?? (u.kind === 'thug' ? '#ff4d5a' : blink ? '#3f7bff' : '#ff3a4a')
    g.beginPath()
    g.arc(ux - px, uz - pz, (u.kind === 'car' ? 9 : 6) * zoom, 0, Math.PI * 2)
    g.fill()
  }
  // Auftragsziel: lila; außerhalb der Minimap am Rand festgehalten
  const t = hud.mission?.target
  if (t) {
    const [tx, tz] = m.toPx(t.x, t.z)
    let dx = tx - px
    let dz = tz - pz
    const lim = 160 * zoom
    const d = Math.hypot(dx, dz)
    if (d > lim) {
      dx *= lim / d
      dz *= lim / d
    }
    g.fillStyle = '#b36bff'
    g.strokeStyle = '#fff'
    g.lineWidth = 3 * zoom
    g.beginPath()
    g.arc(dx, dz, 11 * zoom, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }
  g.restore()
  // Spielerpfeil (Bildschirmkoordinaten)
  g.save()
  g.translate(176, 176)
  g.rotate(-(smooth.yaw - smooth.cam) + Math.PI)
  g.fillStyle = '#ff3fa4'
  g.strokeStyle = '#fff'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(0, -14)
  g.lineTo(9, 10)
  g.lineTo(0, 5)
  g.lineTo(-9, 10)
  g.closePath()
  g.fill()
  g.stroke()
  g.restore()
}
onMounted(() => (raf = requestAnimationFrame(draw)))
onBeforeUnmount(() => cancelAnimationFrame(raf))

// Norden-Markierung am Rand der Minimap (Welt −z, mit der Karte gedreht)
const north = computed(() => {
  const a = hud.camYaw
  return { left: `${50 + Math.sin(a) * 44}%`, top: `${50 - Math.cos(a) * 44}%` }
})
</script>

<template>
  <div class="uw-hud">
    <div class="uw-hud__tl">
      <div class="uw-minimap">
        <canvas ref="mini" />
        <div class="uw-minimap__n" :style="north">N</div>
      </div>
      <div v-if="hud.district" class="uw-panel uw-hud__district">{{ hud.district }}</div>
      <div
        v-if="hud.territory"
        class="uw-panel uw-hud__territory"
        :style="{ borderColor: hud.territory.color ?? '', color: hud.territory.color ?? '' }"
      >
        {{ hud.territory.name
        }}<template v-if="hud.territory.owner"> · {{ hud.territory.owner }}</template>
      </div>
    </div>

    <div class="uw-hud__tr">
      <div class="uw-panel uw-clock">
        <i class="mdi" :class="nightIcon" />
        <b>{{ clock }}</b>
        <span class="uw-label">Tag {{ hud.day }}</span>
        <i
          v-if="hud.weather"
          class="mdi uw-clock__weather"
          :class="hud.weather.icon"
          :title="hud.weather.name"
        />
      </div>
      <div class="uw-cash">{{ cash }}</div>
      <div v-if="hud.wanted > 0" class="uw-stars" :class="{ 'uw-stars--search': hud.evading }">
        <i
          v-for="n in 5"
          :key="n"
          class="mdi"
          :class="n <= hud.wanted ? 'mdi-star on' : 'mdi-star-outline'"
        />
      </div>
      <div v-if="hud.mission" class="uw-panel uw-objective">
        <div class="uw-label">
          <i class="mdi" :class="hud.mission.icon" /> {{ hud.mission.title }}
        </div>
        <b>{{ hud.mission.text }}</b>
        <span v-if="missionLeft" class="uw-objective__time">{{ missionLeft }}</span>
      </div>
    </div>

    <div
      v-if="hud.progress"
      class="uw-panel uw-progress"
      :class="{ 'uw-progress--warn': hud.progress.warn }"
    >
      <span>{{ hud.progress.label }}</span>
      <div class="uw-bar__track">
        <div class="uw-bar__fill" :style="{ width: `${progressPct}%` }" />
      </div>
    </div>
    <div
      v-if="hud.reticle"
      class="uw-reticle"
      :style="{ left: `${hud.reticle.x}px`, top: `${hud.reticle.y}px` }"
    />
    <div
      v-if="hud.lock"
      class="uw-lock"
      :style="{ left: `${hud.lock.x}%`, top: `${hud.lock.y}%` }"
    />

    <div class="uw-panel uw-hud__bl">
      <div class="uw-bar">
        <i class="mdi mdi-heart" style="color: var(--uw-red)" />
        <div class="uw-bar__track">
          <div
            class="uw-bar__fill"
            :style="{ width: `${hud.health}%`, background: 'var(--uw-red)' }"
          />
        </div>
      </div>
      <div v-if="hud.armor > 0" class="uw-bar">
        <i class="mdi mdi-shield" style="color: var(--uw-cyan)" />
        <div class="uw-bar__track">
          <div
            class="uw-bar__fill"
            :style="{ width: `${hud.armor}%`, background: 'var(--uw-cyan)' }"
          />
        </div>
      </div>
      <div class="uw-bar">
        <i class="mdi mdi-run-fast" style="color: var(--uw-green)" />
        <div class="uw-bar__track">
          <div
            class="uw-bar__fill"
            :style="{
              width: `${hud.stamina}%`,
              background: hud.stamina < 25 ? 'var(--uw-gold)' : 'var(--uw-green)',
            }"
          />
        </div>
      </div>
    </div>

    <div v-if="hud.hint" class="uw-panel uw-hud__hint">
      <span class="uw-key">{{ hud.hint.key }}</span>
      {{ hud.hint.text }}
    </div>

    <div class="uw-hud__br">
      <div v-if="!hud.vehicle && hud.weapon && !hud.inside" class="uw-panel uw-weapon">
        <i class="mdi" :class="hud.weapon.icon" />
        <div>
          <div class="uw-label">{{ hud.weapon.name }}</div>
          <b v-if="hud.weapon.gun">
            {{ hud.weapon.reloading ? '…' : hud.weapon.mag
            }}<small> / {{ hud.weapon.reserve }}</small>
          </b>
        </div>
      </div>
      <div v-if="hud.vehicle" class="uw-panel uw-speed">
        <div class="uw-label">{{ hud.vehicle }}</div>
        <b>{{ kmh }}</b
        ><span>km/h</span>
      </div>
      <div v-else-if="hud.crouch" class="uw-panel uw-speed">
        <span class="uw-label">Geduckt</span>
      </div>
    </div>
  </div>
</template>
