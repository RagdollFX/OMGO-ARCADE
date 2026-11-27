<!-- Ergebnis: Platzierungen, Zeiten, schnellste Runde, verdiente Credits, Rekorde, Grand-Prix-Wertung. -->
<script setup>
import { computed, onMounted } from 'vue'
import { formatTime } from '../shared/math.js'
import { TRACK_DEFS } from '../shared/tracks/index.js'
import { COSMETIC_BY_ID } from '../shared/cosmetics.js'
import finishFlag from './art/instruments/finish.png'
import './raceInstruments.css'
import { getAudio } from '../client/audio.js'

const props = defineProps({
  data: { type: Object, required: true }, // { list, localId, reward, mode, track, records, gp, kind }
})
const emit = defineEmits(['next'])

const me = computed(() => props.data.list.find((r) => r.id === props.data.localId))
const fastest = computed(() => {
  let best = null
  for (const r of props.data.list) if (r.bestLap && (!best || r.bestLap < best.bestLap)) best = r
  return best
})
const gp = computed(() => props.data.gp)
const kartName = (r) => COSMETIC_BY_ID[r.cosmetics?.body]?.name ?? 'Werkslack'
const title = computed(() => {
  if (gp.value?.final) return gp.value.standings[0]?.local ? 'MEISTER!' : 'GRAND PRIX BEENDET'
  if (props.data.mode === 'timetrial') return 'ZEITFAHREN'
  if (!me.value) return 'ERGEBNIS'
  return me.value.place === 1 ? 'SIEG!' : `PLATZ ${me.value.place}`
})

onMounted(() => {
  if (me.value?.place === 1 || props.data.records?.personalBest) getAudio().play('finish')
})
</script>

<template>
  <div class="r-screen res">
    <div class="r-head race-panel">
      <img class="res__finish-art" :src="finishFlag" alt="">
      <h2>{{ title }}</h2>
      <span class="res__track">{{ TRACK_DEFS[data.track]?.name }}</span>
      <v-spacer />
      <span v-if="data.reward" class="r-credits race-strip"><i class="race-icon race-icon--credit" aria-hidden="true" />+{{ data.reward.total }}</span>
    </div>

    <div class="res__grid">
      <div class="race-panel res__table">
        <div class="res__row res__row--head">
          <span>#</span><span>Fahrer</span><span>Kart</span><span>Gesamt</span><span>Beste Runde</span>
        </div>
        <div v-for="r in data.list" :key="r.id" class="res__row" :class="{ 'res__row--me': r.id === data.localId }">
          <span class="res__place" :class="`res__place--${Math.min(r.place, 4)}`">{{ r.place }}</span>
          <span class="res__name"><i :style="{ background: r.color }" />{{ r.name }}</span>
          <span class="res__muted">{{ kartName(r) }}</span>
          <span>{{ r.time ? formatTime(r.time) : '–' }}<small v-if="!r.finished" class="res__muted"> (gesch.)</small></span>
          <span :class="{ 'res__fast': fastest && fastest.id === r.id }">{{ r.bestLap ? formatTime(r.bestLap) : '–' }}<i v-if="fastest && fastest.id === r.id" class="race-icon race-icon--timer" aria-hidden="true" /></span>
        </div>
      </div>

      <div class="res__side">
        <div v-if="data.reward" class="race-panel res__card">
          <div class="r-label">Verdiente Credits</div>
          <div v-for="(it, i) in data.reward.items" :key="i" class="res__line"><span>{{ it.label }}</span><b>+{{ it.amount }}</b></div>
          <div v-if="!data.reward.items.length" class="res__muted">Keine Credits (Rennen abgebrochen)</div>
          <div class="res__total"><span>Gesamt</span><b>+{{ data.reward.total }}</b></div>
          <div class="res__muted res__shared">Credits gelten in allen Arcade-Spielen.</div>
        </div>
        <div v-if="data.records" class="race-panel res__card">
          <div class="r-label">Persönliche Rekorde</div>
          <div v-if="data.records.personalBest" class="res__record"><i class="race-icon race-icon--star" aria-hidden="true" /> Neue Bestzeit: {{ formatTime(data.records.time) }}</div>
          <div v-if="data.records.lapRecord" class="res__record"><i class="race-icon race-icon--timer" aria-hidden="true" /> Neuer Rundenrekord: {{ formatTime(data.records.lap) }}</div>
          <div v-if="data.records.ghostSaved" class="res__record"><i class="race-icon race-icon--ghost" aria-hidden="true" /> Ghost gespeichert</div>
          <div v-if="!data.records.personalBest && !data.records.lapRecord" class="res__muted">
            Bestzeit {{ data.records.prevBest ? formatTime(data.records.prevBest) : '–' }} · Rundenrekord {{ data.records.prevLap ? formatTime(data.records.prevLap) : '–' }}
          </div>
        </div>
        <div v-if="gp" class="race-panel res__card">
          <div class="r-label">Grand Prix – Gesamtwertung (Rennen {{ gp.index + 1 }}/{{ gp.total }})</div>
          <div v-for="(s, i) in gp.standings" :key="s.name" class="res__line" :class="{ 'res__row--me': s.local }">
            <span><b>{{ i + 1 }}.</b> {{ s.name }} <small v-if="s.last" class="res__muted">+{{ s.last }}</small></span><b>{{ s.points }}</b>
          </div>
          <div v-if="gp.final && gp.bonus" class="res__total"><span>Pokal-Bonus</span><b>+{{ gp.bonus.total }}</b></div>
        </div>
      </div>
    </div>

    <div class="res__actions">
      <template v-if="gp && !gp.final">
        <v-btn variant="text" @click="emit('next', 'menu')">Grand Prix abbrechen</v-btn>
        <v-btn color="primary" size="large" @click="emit('next', 'gpNext')"><i class="race-icon race-icon--flag" aria-hidden="true" />Nächstes Rennen</v-btn>
      </template>
      <template v-else-if="data.kind === 'net'">
        <v-btn variant="text" @click="emit('next', 'menu')">Multiplayer verlassen</v-btn>
        <v-btn color="primary" size="large" @click="emit('next', 'lobby')"><i class="race-icon race-icon--exit" aria-hidden="true" />Zur Lobby</v-btn>
      </template>
      <template v-else>
        <v-btn variant="text" @click="emit('next', 'menu')">Hauptmenü</v-btn>
        <v-btn @click="emit('next', 'garage')"><i class="race-icon race-icon--garage" aria-hidden="true" />Garage</v-btn>
        <v-btn color="primary" size="large" @click="emit('next', 'again')"><i class="race-icon race-icon--replay" aria-hidden="true" />{{ gp ? 'Neuer Grand Prix' : 'Nochmal' }}</v-btn>
      </template>
    </div>
  </div>
</template>

<style scoped>
.res__track { color: var(--r-muted); font-weight: 700; }
.res__grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(240px, 1fr); gap: 14px; }
.res__table { padding: 6px; display: grid; gap: 2px; align-self: start; }
.res__row { display: grid; grid-template-columns: 34px minmax(0, 1.4fr) minmax(0, 1fr) 100px 120px; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 4px; font-variant-numeric: tabular-nums; font-size: 14px; }
.res__row--head { font-size: 11px; color: var(--r-muted); text-transform: uppercase; letter-spacing: 0.08em; }
.res__row--me { background: rgb(62 240 255 / 14%); }
.res__place { font-family: var(--r-title); font-style: italic; font-size: 20px; }
.res__place--1 { color: var(--r-gold); }
.res__place--2 { color: #dfe7f2; }
.res__place--3 { color: #ff9a5a; }
.res__name { display: flex; align-items: center; gap: 8px; font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.res__name i { width: 10px; height: 10px; border-radius: 2px; flex: none; }
.res__muted { color: var(--r-muted); font-size: 12px; }
.res__fast { color: var(--r-cyan); }
.res__side { display: flex; flex-direction: column; gap: 12px; }
.res__card { padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
.res__line { display: flex; justify-content: space-between; gap: 10px; font-size: 14px; padding: 2px 4px; border-radius: 4px; }
.res__line b { color: var(--r-gold); }
.res__total { display: flex; justify-content: space-between; border-top: 1px solid var(--r-line); padding-top: 6px; font-weight: 800; }
.res__total b { color: var(--r-gold); font-size: 18px; }
.res__shared { margin-top: 2px; }
.res__record { display: flex; gap: 6px; align-items: center; font-weight: 700; }
.res__actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; margin-top: auto; }
@container (max-width: 760px) {
  .res__grid { grid-template-columns: 1fr; }
  .res__row { grid-template-columns: 28px 1fr 80px 90px; }
  .res__row > :nth-child(3) { display: none; }
}
.racing .res .r-head { min-height:54px; padding:8px 12px; }
.racing .res .r-head h2 { font:clamp(14px,2cqw,26px)/1.5 var(--r-pixel); color:#ffdb85; }
.res__finish-art { width:clamp(24px,3.7cqw,44px); image-rendering:pixelated; }
.res .r-label,.res__row--head { font-family:var(--r-pixel); font-size:8px; line-height:1.6; color:#a6d4c5; }
.res .res__place { font:clamp(10px,1.4cqw,16px)/1.5 var(--r-pixel); }
.res__table,.res__card { min-width:0; }.res__row--me { border-left:2px solid #78dacc; }
@container (max-width:450px) { .res__row { gap:4px; padding-inline:2px; grid-template-columns:22px 1fr 68px 67px; font-size:11px; }.res__row--head { font:700 10px/1.5 'Press Start Compact',monospace; } }
</style>
