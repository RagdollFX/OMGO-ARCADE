<!-- Renn-HUD: Position, Runde, Zeit, Tempo, Item (mit Roulette), Drift-Boost, Drift-Wertung (DriftMeter), Minimap, Countdown, Meldungen. -->
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ITEMS, ITEM_ORDER } from '../shared/items.js'
import { formatTime } from '../shared/math.js'
import RaceMinimap from './RaceMinimap.vue'
import flag from './art/instruments/finish.png'
import caution from './art/instruments/caution.png'
import { settings, keyLabel } from '../meta/settings.js'
import { getAudio } from '../client/audio.js'
import DriftMeter from './DriftMeter.vue'
import Speedometer from './Speedometer.vue'

const props = defineProps({ hud: { type: Object, required: true }, trackId: { type: String, required: true }, overview: Boolean })
const h = props.hud
const audio = getAudio()

const countdownText = computed(() => {
  if (h.phase === 'countdown') return String(Math.max(1, Math.ceil(h.timer)))
  // h.time als Abhängigkeit, damit "GO!" wieder verschwindet
  if (h.go && h.time < 1.5 && Date.now() - h.go < 900) return 'GO!'
  return null
})

const lightRow = computed(() => countdownText.value === 'GO!' ? 3 : Math.max(0, 3 - Number(countdownText.value)))

// Item-Roulette: wechselnde Symbole, bis das Item feststeht
const rouletteItem = ref('turbo')
const itemStyle = computed(() => {
  const index = ITEM_ORDER.indexOf(h.roulette ? rouletteItem.value : h.item)
  return { backgroundPosition: (index % 5) * 25 + '% ' + Math.floor(index / 5) * 100 + '%' }
})
let rouletteTimer = null
watch(
  () => h.roulette,
  (on) => {
    clearInterval(rouletteTimer)
    if (!on) return
    let i = 0
    rouletteTimer = setInterval(() => {
      rouletteItem.value = ITEM_ORDER[i++ % ITEM_ORDER.length]
      audio.play('roulette')
    }, 70)
  },
)

onBeforeUnmount(() => clearInterval(rouletteTimer))
</script>

<template>
  <div class="hud">
    <div v-if="h.boost" class="hud__boost" aria-hidden="true" />
    <div v-if="h.mode !== 'timetrial'" class="hud__pos" role="img" :aria-label="`Position ${h.place ?? 1} von ${h.racers}`">
      <div class="hud__standing"><b class="hud__place" :class="`hud__place--${h.place}`">{{ h.place ?? 1 }}</b><span class="hud__of">/ {{ h.racers }}</span></div>
    </div>
    <div class="hud__laps">
      <div class="hud__chrono" role="img" :aria-label="`Runde ${h.lap ?? 1} von ${h.laps}, Zeit ${formatTime(h.time ?? 0)}`">
        <div class="hud__lap-value">{{ h.lap ?? 1 }}<small>/ {{ h.laps }}</small></div>
        <time class="hud__time">{{ formatTime(h.time ?? 0) }}</time>
      </div>
      <dl v-if="h.lastLap || h.bestLap || h.ghostTime" class="hud__splits race-strip">
        <div v-if="h.lastLap"><dt>Letzte</dt><dd>{{ formatTime(h.lastLap) }}</dd></div>
        <div v-if="h.bestLap"><dt>Beste</dt><dd>{{ formatTime(h.bestLap) }}</dd></div>
        <div v-if="h.ghostTime"><dt>Ghost</dt><dd>{{ formatTime(h.ghostTime) }}</dd></div>
      </dl>
    </div>
    <div v-if="h.roulette || ITEMS[h.item]" class="hud__item" :class="{ 'hud__item--spin': h.roulette }">
      <span class="hud__item-art" :style="itemStyle" aria-hidden="true" />
      <span v-if="!h.roulette && h.itemCount > 1" class="hud__count">×{{ h.itemCount }}</span>
      <span v-if="!h.roulette && h.item" class="hud__itemname">{{ ITEMS[h.item].name }}</span>
      <span v-if="!h.roulette && h.item" class="hud__key">{{ keyLabel(settings.keys.item) }}</span>
    </div>
    <Speedometer :speed="h.speed" :charge="h.charge" :tier="h.tier" />
    <RaceMinimap :track-id="trackId" :dots="h.dots" />
    <DriftMeter v-if="h.phase === 'race'" :ds="h.ds" />

    <div v-if="countdownText" class="hud__start">
      <div class="hud__start-lights" aria-hidden="true" :style="{ backgroundPositionY: lightRow * 100 / 3 + '%' }" />
      <b class="hud__count-big" :class="{ 'hud__count-big--go': countdownText === 'GO!' }">{{ countdownText }}</b>
    </div>
    <div v-if="h.phase === 'intro'" class="hud__intro race-strip"><img :src="flag" alt="">{{ h.trackName }}</div>
    <div v-if="h.message" class="hud__msg race-strip" :class="`hud__msg--${h.message.kind}`">{{ h.message.text }}</div>
    <div v-if="h.wrongWay && !h.finishedLocal" class="hud__wrong race-strip"><img :src="caution" alt="">FALSCHE RICHTUNG</div>

    <div v-if="overview" class="hud__overview race-panel">
      <h3>RENNÜBERSICHT</h3>
      <ol>
        <li v-for="s in h.standings" :key="s.id" :class="{ 'hud__me': s.local }">
          <span class="hud__ov-place">{{ s.place }}</span><i :style="{ background: s.color }" />
          <span class="hud__ov-name">{{ s.name }}</span>
          <span class="hud__ov-lap">{{ s.finished ? formatTime(s.finishTime) : `R${s.lap}` }}</span>
        </li>
      </ol>
    </div>
    <div v-if="settings.gameplay.showFps" class="hud__fps race-strip">{{ h.fps }} FPS</div>
  </div>
</template>

<style scoped>
.hud { --hud-x:clamp(5px,1.3cqw,18px); --hud-y:clamp(5px,1.5cqh,14px); position:absolute; inset:0; pointer-events:none; color:#e4eee2; font-family:var(--r-pixel); }
.hud__pos,.hud__chrono,.hud__item,.hud__start-lights { background-position:center; background-size:100% 100%; background-repeat:no-repeat; image-rendering:pixelated; }
.hud__pos { position:absolute; top:var(--hud-y); left:var(--hud-x); width:clamp(85px,12.5cqw,152px); aspect-ratio:112/49; container-type:inline-size; background-image:url('./art/instruments/position.png'); }
.hud__standing { position:absolute; inset:41% 7% 15% 37%; display:flex; align-items:center; justify-content:space-between; gap:2%; }
.hud__place { color:#fff4cc; font-size:16cqw; }.hud__place--1 { color:#ffcd64; }.hud__place--2 { color:#e4f2f4; }.hud__place--3 { color:#ffa56c; }
.hud__of { font-size:7cqw; color:#a7bfc4; white-space:nowrap; }
.hud__laps { position:absolute; right:var(--hud-x); top:var(--hud-y); width:clamp(110px,15.5cqw,184px); }
.hud__chrono { position:relative; width:100%; aspect-ratio:139/60; background-image:url('./art/instruments/chrono.png'); container-type:inline-size; }
.hud__lap-value { position:absolute; inset:11% 8% auto 52%; display:flex; align-items:baseline; justify-content:flex-end; gap:.35em; color:#fff4d7; font-size:11cqw; line-height:1.3; }
.hud__lap-value small { color:#afc5c5; font-size:.60em; }
.hud__time { position:absolute; inset:54% 7% 15% 22%; display:grid; place-content:center; color:#143837; font-size:7.35cqw; white-space:nowrap; }
.hud__splits { margin:2px 0 0; font:700 clamp(9px,1cqw,12px)/1.35 'Press Start Compact',monospace; }.hud__splits div { display:flex; justify-content:space-between; gap:4px; }.hud__splits dt { color:#a9d9d1; }.hud__splits dd { margin:0; }
.hud__item { position:absolute; top:var(--hud-y); left:50%; transform:translateX(-50%); width:min(clamp(44px,6cqw,69px),13cqh); aspect-ratio:56/54; display:grid; place-items:center; background-image:url('./art/instruments/item.png'); }
.hud__item-art { width:72%; aspect-ratio:1; background-image:url('./art/powerups.webp'); background-size:500% 200%; }
.hud__item--spin { filter:drop-shadow(0 0 3px #ffc353); }
.hud__count,.hud__key,.hud__itemname { position:absolute; background:#10212d; padding:3px 4px; font-size:clamp(7px,.8cqw,10px); line-height:1.35; }
.hud__count { right:-4px; bottom:2px; color:#ffda82; }.hud__key { left:-5px; top:-2px; background:#ffc353; color:#15232c; }
.hud__itemname { top:100%; white-space:nowrap; color:#d2f5eb; }
.hud__start,.hud__intro,.hud__msg,.hud__wrong,.hud__overview,.hud__fps { position:absolute; left:50%; transform:translateX(-50%); text-align:center; }
.hud__start { top:40%; transform:translate(-50%,-45%); display:grid; justify-items:center; gap:5px; }
.hud__start-lights { width:clamp(90px,14cqw,166px); aspect-ratio:3; background-image:url('./art/instruments/launch.png'); background-size:100% 400%; }
.hud__count-big { font-size:clamp(28px,5cqw,58px); color:#fff0b7; text-shadow:3px 3px #101820,-2px 0 #101820,0 -2px #101820; }.hud__count-big--go { color:#a3ffce; }
.hud__intro { top:23%; }.hud__msg { top:25%; }.hud__wrong { top:57%; color:#ffe091; }
.hud__intro,.hud__msg,.hud__wrong { max-width:82%; width:max-content; font-size:clamp(9px,1.4cqw,17px); line-height:1.5; }
.hud__wrong img,.hud__intro img { height:1.5em; margin-right:.6em; vertical-align:middle; image-rendering:pixelated; }
.hud__msg--good { color:#b5f5b9; }.hud__msg--bad { color:#ff9b8c; }.hud__msg--gold,.hud__msg--final,.hud__msg--tier2 { color:#ffd67e; }
.hud__msg--tier1 { color:#8deeff; }.hud__msg--tier3 { color:#e7b8ff; }
.hud__boost { position:absolute; inset:0; opacity:.48; z-index:0; }
.hud__boost::before,.hud__boost::after { content:''; position:absolute; top:5%; bottom:5%; width:6%; background:url('./art/instruments/rush.png') center/100% 100% no-repeat; image-rendering:pixelated; }.hud__boost::after { right:0; transform:scaleX(-1); }
.hud__overview { z-index:3; top:50%; transform:translate(-50%,-50%); width:min(360px,90%); max-height:91%; overflow:auto; pointer-events:auto; text-align:left; }
.hud__overview h3 { margin:0; color:#ffda82; font:inherit; font-size:12px; }.hud__overview ol { list-style:none; margin:8px 0 0; padding:0; }
.hud__overview li { display:grid; grid-template-columns:23px 9px 1fr auto; align-items:center; gap:7px; padding:3px 5px; font:700 13px/1.35 'Press Start Compact',monospace; }.hud__overview li i { width:8px; height:8px; }.hud__me { background:#244c51; }
.hud__ov-place,.hud__ov-lap { font-family:'Press Start Compact',monospace; font-variant-numeric:tabular-nums; }.hud__ov-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hud__fps { bottom:5px; font-size:8px; }
@container (max-height:400px) { .hud__overview li { padding-block:1px; }.hud__intro { top:22%; }.hud__start { top:43%; } }
@container (max-width:450px) { .hud__intro,.hud__msg { top:27%; } }
</style>
