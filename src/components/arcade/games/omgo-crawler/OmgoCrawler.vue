<!--
  OMGO CRAWLER: First-Person-Dungeon-Slayer im Micro-Voxel-Stil (PBR, Volumetrics, Ragdolls, Softbodies, Blut als Flüssigkeit, Stoff). Ebene um Ebene durch zufällig erzeugte Verliese,
  Gegner aus einzeln abtrennbaren Körperteilen (Kopf, Arme, Beine) mit Stümpfen, Knochen, Blutfontänen,
  Blutflecken an Boden und Wänden; zu viel Schaden auf einmal lässt Gegner zerplatzen.
  Sind 75 % einer Ebene erledigt, öffnet sich das Höllentor zur nächsten. Alle 5 Ebenen: der Schlächter.

  Aufbau: dungeon.js (Generator, Kollision, Sichtlinien – Node-testbar), config.js (Balancing), engine.js (Schleife),
  models/ (Voxel-Modelle: Figuren mit Anatomie, Level, Deko, Tiere, Waffen), voxels.js (Schneiden/Löcher/Zusammenführen),
  enemies.js (Figuren, Animation, Verletzungen), physics.js (Ragdolls, cannon-es), softpieces.js (Softbody-Teile),
  blood.js + blood.worker.js (Fluid), cloth.js (Stoff), life.js (Atmosphäre, Tiere), world.js (Level), pbr.js (Materialien),
  post.js (Volumetrics, Bloom), viewmodel.js (Ego-Waffen), audio.js.

  Steuerung: Klick fängt die Maus, WASD laufen, Maus zielt, Linksklick schlägt/schießt, Leertaste/Shift/
  Rechtsklick sprintet, 1–3/Q/E/Mausrad wechselt die Waffe, P/ESC pausiert.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import { progressStorage } from '../../core/account.js'
import { useArcadeStore } from '../../../../stores/arcade.js'
import '../../core/fonts.js'
import { BEST_FLOOR_KEY, BEST_KEY, GAME_ID, runCredits } from './config.js'
import { createGame } from './engine.js'
import { CRAWLER_GAME, equippedMelee } from './meta.js'
import CrawlerArmory from './ui/CrawlerArmory.vue'

const emit = defineEmits(['exit'])

const stageRef = ref(null)
const canvasRef = ref(null)
const loading = ref(0)
const hud = ref(null)
const locked = ref(false)
useMusicDuck(() => hud.value?.mode === 'play')
let game = null

const arcade = useArcadeStore()
arcade.registerGame(CRAWLER_GAME)
// Waffenkammer (Loadout / Kisten) im Titel- und Todesbildschirm
const armory = ref(null)
const credits = computed(() => arcade.credits)
const meleeName = computed(() => CRAWLER_GAME.items.find((i) => i.id === equippedMelee(arcade))?.name ?? 'Holzfälleraxt')
function onEquip(id) {
  game?.setLoadout(id)
}

const readNumber = (key) => {
  try {
    return Number(progressStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}
const writeNumber = (key, value) => {
  try {
    progressStorage.setItem(key, String(value))
  } catch {
    // ohne Speicher gilt der Rekord nur für diese Sitzung
  }
}

function onGameOver(r) {
  const prevBest = readNumber(BEST_KEY)
  const prevFloor = readNumber(BEST_FLOOR_KEY)
  const newBest = r.score > prevBest
  if (newBest) writeNumber(BEST_KEY, r.score)
  if (r.floor > prevFloor) writeNumber(BEST_FLOOR_KEY, r.floor)
  const credits = runCredits(r)
  try {
    if (credits > 0) arcade.earnCredits(credits, { gameId: GAME_ID, reason: 'crawler:run' })
    arcade.recordSession(GAME_ID, {
      add: { runs: 1, kills: r.kills, severs: r.severs },
      max: { bestScore: r.score, bestFloor: r.floor },
      history: { score: r.score, floor: r.floor, kills: r.kills },
    })
  } catch {
    // Statistik ist Beiwerk – das Spiel läuft weiter
  }
  document.exitPointerLock?.()
  return { credits, newBest, best: Math.max(prevBest, r.score), bestFloor: Math.max(prevFloor, r.floor) }
}

const hpRatio = computed(() => (hud.value ? hud.value.hp / hud.value.maxHp : 1))
const playing = computed(() => hud.value?.mode === 'play' || hud.value?.mode === 'fade')
const hurtStyle = computed(() => {
  const h = hud.value
  if (!h) return {}
  const low = h.hp < 30 ? 0.25 + Math.sin(Date.now() / 200) * 0.05 : 0
  return { opacity: Math.min(0.9, h.hurt * 0.7 + low) }
})
const hurtArrow = computed(() => (hud.value?.hurtDir == null ? null : { transform: `translate(-50%, -50%) rotate(${hud.value.hurtDir}rad)` }))

function lockPointer() {
  const el = stageRef.value
  if (!el?.requestPointerLock) return
  try {
    const p = el.requestPointerLock()
    p?.catch?.(() => {})
  } catch {
    // Pointer Lock nicht erlaubt (z. B. im iframe) – Umsehen funktioniert dann über Mausbewegung
  }
}

function begin() {
  if (!game) return
  if (hud.value?.mode === 'dead') game.restart()
  else game.start()
  lockPointer()
}

function onPointerDown(event) {
  const mode = hud.value?.mode
  if (armory.value) return
  if (mode === 'title' || mode === 'paused') return begin()
  if (mode === 'dead') return
  if (!locked.value) lockPointer()
  if (event.button === 2) return game?.dash()
  if (event.button !== 0) return
  game?.setFiring(true)
}

function onPointerUp(event) {
  if (event.button === 0) game?.setFiring(false)
}

function onMouseMove(event) {
  if (!playing.value) return
  // ohne Pointer Lock nur über der Spielfläche
  if (!locked.value && !stageRef.value?.contains(event.target)) return
  game?.look(event.movementX || 0, event.movementY || 0)
}

let wheelLock = 0
function onWheel(event) {
  if (Math.abs(event.deltaY) < 10 || Date.now() < wheelLock) return
  wheelLock = Date.now() + 140
  game?.cycleWeapon(Math.sign(event.deltaY))
}

const MOVE = new Set(['ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function onKeyDown(event) {
  if (MOVE.has(event.code)) {
    event.preventDefault()
    game?.setKey(event.code, true)
    return
  }
  const mode = hud.value?.mode
  if (/^Digit[1-3]$/.test(event.code)) game?.selectSlot(Number(event.code.slice(5)))
  else if (event.code === 'KeyQ') game?.cycleWeapon(-1)
  else if (event.code === 'KeyE') game?.cycleWeapon(1)
  else if (event.code === 'KeyP') game?.togglePause()
  else if (event.code === 'Space') {
    event.preventDefault()
    if (mode === 'play') game?.dash()
  } else if (['ControlLeft', 'ControlRight', 'KeyC'].includes(event.code)) {
    event.preventDefault()
    if (!event.repeat) game?.slide()
  } else if (event.code === 'KeyF' && !event.repeat) game?.toggleLight()
  else if (event.code === 'KeyR' && mode === 'play' && !event.repeat) game?.reload()
  else if (event.code === 'Enter' || (event.code === 'KeyR' && mode === 'dead')) {
    if (mode !== 'play' && !armory.value) begin()
  }
}

function onKeyUp(event) {
  if (MOVE.has(event.code)) game?.setKey(event.code, false)
}

// ESC pausiert, statt den Arcade-Dialog zu schließen
function onKeyCapture(event) {
  if (event.key !== 'Escape') return
  const mode = hud.value?.mode
  if (mode !== 'play' && mode !== 'fade') return
  event.stopImmediatePropagation()
  event.preventDefault()
  game?.pause()
  document.exitPointerLock?.()
}

function onLockChange() {
  locked.value = document.pointerLockElement === stageRef.value
  if (!locked.value && hud.value?.mode === 'play') game?.pause()
}

function onBlur() {
  game?.pause()
}

onMounted(() => {
  game = createGame(canvasRef.value, {
    onLoading: (p) => (loading.value = p),
    onHud: (v) => (hud.value = v),
    onGameOver,
    getLoadout: () => equippedMelee(arcade),
    best: { score: readNumber(BEST_KEY), floor: readNumber(BEST_FLOOR_KEY) },
  })
  window.addEventListener('keydown', onKeyCapture, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('pointerup', onPointerUp)
  document.addEventListener('pointerlockchange', onLockChange)
})

onBeforeUnmount(() => {
  if (document.pointerLockElement === stageRef.value) document.exitPointerLock?.()
  game?.destroy()
  game = null
  window.removeEventListener('keydown', onKeyCapture, true)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('pointerup', onPointerUp)
  document.removeEventListener('pointerlockchange', onLockChange)
})

const pad = (n, len = 7) => String(n).padStart(len, '0')
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
</script>

<template>
  <div class="crawler">
    <div
      ref="stageRef"
      class="crawler__stage"
      :class="{ 'crawler__stage--play': playing }"
      @pointerdown.prevent="onPointerDown"
      @wheel.prevent="onWheel"
      @contextmenu.prevent
    >
      <canvas ref="canvasRef" class="crawler__canvas" aria-label="OMGO CRAWLER – Spielfeld" />
      <div v-if="playing" class="crawler__cross"><i /><i /><i /><i /></div>
      <div v-if="playing && hud?.charge > 0" class="crawler__charge" :class="{ full: hud.charge >= 1 }"><i :style="{ width: `${hud.charge * 100}%` }" /></div>
      <div class="crawler__hurt" :style="hurtStyle" />
      <div v-if="hurtArrow && playing" class="crawler__hurt-dir" :style="hurtArrow"><span /></div>
      <div v-if="hud?.fade" class="crawler__fade" :style="{ opacity: hud.fade }" />
    </div>

    <!-- Laden -->
    <div v-if="!hud || loading < 1" class="crawler__screen crawler__screen--load">
      <div class="crawler__logo"><span class="crawler__logo-top">OMGO</span><span class="crawler__logo-main">CRAWLER</span></div>
      <div class="crawler__load"><div :style="{ width: `${loading * 100}%` }" /></div>
      <div class="crawler__load-text">VOXEL WERDEN GESCHMIEDET …</div>
    </div>

    <template v-if="hud && loading >= 1">
      <!-- Oben links: Ebene, Gegner -->
      <div class="crawler__top-left">
        <div class="crawler__floor">EBENE {{ hud.floor }}</div>
        <div class="crawler__sub">
          <template v-if="hud.exitOpen"><span class="crawler__open">TOR OFFEN</span></template>
          <template v-else>NOCH {{ hud.need }} KILLS BIS ZUM TOR</template>
        </div>
        <div class="crawler__sub">{{ hud.left }} GEGNER ÜBRIG</div>
      </div>

      <!-- Oben Mitte: Boss -->
      <div v-if="hud.boss && playing" class="crawler__boss">
        <div class="crawler__boss-name">{{ hud.boss.name }}</div>
        <div class="crawler__boss-bar"><div :style="{ width: `${hud.boss.hp * 100}%` }" /></div>
      </div>

      <!-- Oben rechts: Punkte, zurück -->
      <div class="crawler__top-right">
        <v-btn prepend-icon="mdi-arrow-left" variant="text" color="white" size="small" @click="emit('exit')">Arcade</v-btn>
        <div class="crawler__score">{{ pad(hud.score) }}</div>
        <div class="crawler__best">HI {{ pad(hud.best) }}</div>
      </div>

      <!-- Gore-Feed -->
      <TransitionGroup name="feed" tag="div" class="crawler__feed">
        <div v-for="f in hud.feed" :key="f.id" class="crawler__feed-item" :style="{ color: f.color }">{{ f.text }}</div>
      </TransitionGroup>

      <div v-if="hud.message && hud.mode !== 'title'" class="crawler__message">{{ hud.message }}</div>

      <!-- Unten links: Leben -->
      <div v-if="hud.mode !== 'title'" class="crawler__health" :class="{ 'crawler__health--low': hpRatio < 0.3 }">
        <div class="crawler__hp-num">{{ hud.hp }}</div>
        <div class="crawler__hp-bar"><div :style="{ width: `${hpRatio * 100}%` }" /></div>
        <div class="crawler__dash" :class="{ on: hud.dashReady }">{{ hud.movement }}</div>
      </div>

      <!-- Unten rechts: Waffen -->
      <div v-if="hud.mode !== 'title'" class="crawler__weapons">
        <div class="crawler__ammo">
          <span class="crawler__ammo-name">{{ hud.weapon.name }}</span>
          <span class="crawler__ammo-num" :class="{ empty: hud.weapon.ammo === 0 }">{{ hud.weapon.ammo == null ? '∞' : `${hud.weapon.ammo} / ${hud.weapon.reserve}` }}</span>
        </div>
        <div class="crawler__slots">
          <span v-for="w in hud.weapons" :key="w.id" class="crawler__slot" :class="{ active: w.active, locked: !w.owned }">{{ w.slot }}</span>
        </div>
      </div>

      <!-- Titel -->
      <CrawlerArmory v-if="armory && (hud.mode === 'title' || hud.mode === 'dead')" :tab="armory" @close="armory = null" @equip="onEquip" />
      <div v-else-if="hud.mode === 'title'" class="crawler__screen" @pointerdown.prevent="begin">
        <div class="crawler__logo">
          <span class="crawler__logo-top">OMGO</span>
          <span class="crawler__logo-main">CRAWLER</span>
        </div>
        <p class="crawler__tagline">Steig hinab. Hack dich durch. Nichts bleibt in einem Stück.</p>
        <div class="crawler__controls">
          <div><b>WASD</b> laufen</div>
          <div><b>MAUS</b> umsehen</div>
          <div><b>KLICK</b> zuschlagen (3er-Kombo) / schießen</div>
          <div><b>HALTEN</b> Wuchtschlag aufladen</div>
          <div><b>SHIFT</b> rennen · <b>STRG / C</b> sliden</div>
          <div><b>LEERTASTE</b> Dash · <b>F</b> Taschenlampe · <b>R</b> nachladen</div>
          <div><b>1 2 3</b> Nahkampf · Schrotflinte · Nagler</div>
          <div><b>ESC</b> Pause</div>
        </div>
        <p class="crawler__hint">Munition ist selten – das Verlies gehört dem Nahkampf. Nahkampf-Kills geben Leben.</p>
        <div class="crawler__armory-row" @pointerdown.stop>
          <button class="crawler__menu-btn" @click="armory = 'loadout'">LOADOUT · {{ meleeName.toUpperCase() }}</button>
          <button class="crawler__menu-btn crawler__menu-btn--gold" @click="armory = 'cases'">KISTEN · {{ credits }} CREDITS</button>
        </div>
        <div class="crawler__start">KLICKEN ZUM STARTEN</div>
        <div v-if="hud.best" class="crawler__record">REKORD {{ pad(hud.best) }} · EBENE {{ hud.bestFloor }}</div>
      </div>

      <!-- Pause -->
      <div v-else-if="hud.mode === 'paused'" class="crawler__screen crawler__screen--dim" @pointerdown.prevent="begin">
        <div class="crawler__title">PAUSE</div>
        <div class="crawler__start">KLICKEN ZUM WEITERSPIELEN</div>
        <v-btn class="crawler__btn" variant="outlined" color="white" size="small" @pointerdown.stop @click="emit('exit')">Zurück zum Arcade</v-btn>
      </div>

      <!-- Tod -->
      <div v-else-if="hud.mode === 'dead'" class="crawler__screen crawler__screen--dead">
        <div class="crawler__title crawler__title--dead">DU BIST TOT</div>
        <div class="crawler__stats">
          <div><span>EBENE</span><b>{{ hud.floor }}</b></div>
          <div><span>KILLS</span><b>{{ hud.kills }}</b></div>
          <div><span>GLIEDMASSEN AB</span><b>{{ hud.severs }}</b></div>
          <div><span>ENTHAUPTET</span><b>{{ hud.decaps }}</b></div>
          <div><span>ZERFETZT</span><b>{{ hud.explodes }}</b></div>
          <div><span>ZEIT</span><b>{{ clock(hud.time) }}</b></div>
          <div class="crawler__stats-total"><span>PUNKTE</span><b>{{ hud.score }}</b></div>
        </div>
        <div v-if="hud.result?.newBest" class="crawler__newbest">NEUER REKORD!</div>
        <div v-if="hud.result?.credits" class="crawler__credits">+{{ hud.result.credits }} CREDITS</div>
        <div class="crawler__buttons">
          <v-btn class="crawler__btn" variant="flat" color="#c4161c" @click="begin">Nochmal (R)</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="#ffd84a" @click="armory = 'cases'">Kisten · {{ credits }}</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="white" @click="armory = 'loadout'">Loadout</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="white" @click="emit('exit')">Arcade</v-btn>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.crawler {
  --c-font: 'Press Start 2P', ui-monospace, monospace;
  --c-red: #ff2a2a;
  --c-blood: #a8121a;
  --c-gold: #ffd84a;

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #050307;
  color: #fff;
  font-family: var(--c-font);
  user-select: none;
}

.crawler__stage {
  position: absolute;
  inset: 0;
  cursor: pointer;
}
.crawler__stage--play {
  cursor: none;
}

.crawler__canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}
/* Fadenkreuz: vier kurze Striche */
.crawler__cross {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
}
.crawler__cross i {
  position: absolute;
  background: rgba(255, 240, 225, 0.85);
  box-shadow: 0 0 2px #000;
}
.crawler__cross i:nth-child(1) { left: -11px; top: -1px; width: 6px; height: 2px; }
.crawler__cross i:nth-child(2) { left: 5px; top: -1px; width: 6px; height: 2px; }
.crawler__cross i:nth-child(3) { left: -1px; top: -11px; width: 2px; height: 6px; }
.crawler__cross i:nth-child(4) { left: -1px; top: 5px; width: 2px; height: 6px; }

/* Aufladen des Wuchtschlags unter dem Fadenkreuz */
.crawler__charge {
  position: absolute;
  left: 50%;
  top: calc(50% + 22px);
  width: 70px;
  height: 5px;
  margin-left: -35px;
  border: 1px solid rgba(255, 255, 255, 0.6);
  background: rgba(0, 0, 0, 0.5);
  pointer-events: none;
}
.crawler__charge i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #ffb03a, #ff2a1a);
}
.crawler__charge.full {
  box-shadow: 0 0 10px #ff3a1a;
  animation: blink 0.2s steps(2) infinite;
}
.crawler__armory-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}
.crawler__menu-btn {
  font-family: var(--c-font);
  font-size: 9px;
  padding: 11px 14px;
  border: 2px solid #ff4a3a;
  background: rgba(90, 6, 10, 0.75);
  color: #fff;
  cursor: pointer;
}
.crawler__menu-btn--gold {
  border-color: var(--c-gold);
  color: var(--c-gold);
  background: rgba(40, 24, 0, 0.7);
}
.crawler__menu-btn:hover {
  filter: brightness(1.25);
}

.crawler__load {
  width: min(60vw, 420px);
  height: 12px;
  border: 2px solid #fff;
  background: rgba(0, 0, 0, 0.6);
}
.crawler__load div {
  height: 100%;
  background: linear-gradient(#ff4a3a, #8a0a10);
  transition: width 0.2s;
}
.crawler__load-text {
  font-size: 9px;
  color: #c8b8b8;
}
.crawler__screen--load {
  background: #050307;
  cursor: default;
}

.crawler__hurt {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(ellipse at center, transparent 35%, rgba(150, 0, 10, 0.55) 70%, rgba(90, 0, 5, 0.95) 100%);
}
.crawler__hurt-dir {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
}
.crawler__hurt-dir span {
  position: absolute;
  left: -40px;
  top: -150px;
  width: 80px;
  height: 14px;
  background: var(--c-red);
  clip-path: polygon(0 100%, 50% 0, 100% 100%);
  opacity: 0.85;
}
.crawler__fade {
  position: absolute;
  inset: 0;
  background: #2a0004;
  pointer-events: none;
}

.crawler__top-left,
.crawler__top-right,
.crawler__boss,
.crawler__feed,
.crawler__message,
.crawler__health,
.crawler__weapons {
  position: absolute;
  pointer-events: none;
  text-shadow: 2px 2px 0 #000;
}

.crawler__top-left {
  top: 14px;
  left: 16px;
}
.crawler__floor {
  font-size: 14px;
  color: var(--c-gold);
}
.crawler__sub {
  margin-top: 8px;
  font-size: 8px;
  color: #d8c8c8;
}
.crawler__open {
  color: var(--c-red);
  animation: blink 0.8s steps(2) infinite;
}

.crawler__top-right {
  top: 8px;
  right: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  pointer-events: auto;
}
.crawler__top-right :deep(.v-btn) {
  font-family: var(--c-font);
  font-size: 8px;
}
.crawler__score {
  font-size: 14px;
}
.crawler__best {
  font-size: 8px;
  color: #b0a0a0;
}

.crawler__boss {
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  width: min(46vw, 420px);
  text-align: center;
}
.crawler__boss-name {
  font-size: 10px;
  color: var(--c-red);
  margin-bottom: 6px;
}
.crawler__boss-bar {
  height: 10px;
  border: 2px solid #fff;
  background: rgba(0, 0, 0, 0.6);
}
.crawler__boss-bar div {
  height: 100%;
  background: linear-gradient(#ff3a2a, #8a0a10);
}

.crawler__feed {
  top: 34%;
  right: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  font-size: 9px;
}
.feed-enter-active,
.feed-leave-active {
  transition: all 0.25s steps(4);
}
.feed-enter-from {
  opacity: 0;
  transform: translateX(30px);
}
.feed-leave-to {
  opacity: 0;
}

.crawler__message {
  top: 22%;
  left: 50%;
  transform: translateX(-50%);
  font-size: clamp(10px, 1.6vw, 16px);
  color: var(--c-gold);
  white-space: nowrap;
  animation: pop 0.3s steps(3);
}

.crawler__health {
  left: 16px;
  bottom: 14px;
}
.crawler__hp-num {
  font-size: 28px;
  color: #fff;
}
.crawler__health--low .crawler__hp-num {
  color: var(--c-red);
  animation: blink 0.5s steps(2) infinite;
}
.crawler__hp-bar {
  margin-top: 6px;
  width: clamp(120px, 20vw, 200px);
  height: 10px;
  border: 2px solid #fff;
  background: rgba(0, 0, 0, 0.6);
}
.crawler__hp-bar div {
  height: 100%;
  background: linear-gradient(#ff4a4a, #9a0c12);
  transition: width 0.15s steps(3);
}
.crawler__dash {
  margin-top: 6px;
  font-size: 7px;
  color: #555;
}
.crawler__dash.on {
  color: #8ae8ff;
}

.crawler__weapons {
  right: 16px;
  bottom: 14px;
  text-align: right;
}
.crawler__ammo {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.crawler__ammo-name {
  font-size: 9px;
  color: #d8c8c8;
}
.crawler__ammo-num {
  font-size: 26px;
  color: var(--c-gold);
}
.crawler__ammo-num.empty {
  color: var(--c-red);
}
.crawler__slots {
  margin-top: 8px;
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.crawler__slot {
  width: 22px;
  height: 22px;
  line-height: 20px;
  text-align: center;
  font-size: 9px;
  border: 2px solid #666;
  color: #aaa;
  background: rgba(0, 0, 0, 0.5);
}
.crawler__slot.active {
  border-color: var(--c-gold);
  color: var(--c-gold);
}
.crawler__slot.locked {
  opacity: 0.3;
}

.crawler__screen {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px;
  text-align: center;
  background: radial-gradient(ellipse at center, rgba(40, 0, 6, 0.55), rgba(0, 0, 0, 0.85));
  cursor: pointer;
}
.crawler__screen--dim {
  background: rgba(0, 0, 0, 0.65);
}
.crawler__screen--dead {
  background: radial-gradient(ellipse at center, rgba(90, 0, 8, 0.6), rgba(10, 0, 0, 0.92));
  cursor: default;
}

.crawler__logo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  line-height: 1;
}
.crawler__logo-top {
  font-size: clamp(16px, 2.6vw, 26px);
  color: var(--c-gold);
  text-shadow: 3px 3px 0 #6a3a00;
}
.crawler__logo-main {
  font-size: clamp(30px, 6vw, 64px);
  color: var(--c-red);
  text-shadow:
    4px 4px 0 #3a0004,
    0 0 18px rgba(255, 30, 30, 0.6);
  letter-spacing: 2px;
}
.crawler__tagline {
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: clamp(13px, 1.5vw, 17px);
  color: #e8d0d0;
  margin: 0;
}
.crawler__controls {
  display: grid;
  grid-template-columns: repeat(2, auto);
  gap: 10px 32px;
  font-size: 8px;
  color: #c8b8b8;
  text-align: left;
}
.crawler__controls b {
  color: var(--c-gold);
  font-weight: normal;
  margin-right: 6px;
}
.crawler__hint {
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 13px;
  color: #ff8a7a;
  margin: 0;
}
.crawler__start {
  font-size: 12px;
  color: #fff;
  animation: blink 1s steps(2) infinite;
}
.crawler__record {
  font-size: 8px;
  color: #b0a0a0;
}

.crawler__title {
  font-size: clamp(22px, 4vw, 40px);
  color: var(--c-gold);
  text-shadow: 3px 3px 0 #000;
}
.crawler__title--dead {
  color: var(--c-red);
  text-shadow:
    4px 4px 0 #2a0004,
    0 0 20px rgba(255, 0, 0, 0.6);
}
.crawler__stats {
  display: grid;
  gap: 8px;
  min-width: min(80vw, 340px);
  font-size: 9px;
}
.crawler__stats div {
  display: flex;
  justify-content: space-between;
  gap: 24px;
}
.crawler__stats span {
  color: #c8b8b8;
}
.crawler__stats b {
  font-weight: normal;
  color: #fff;
}
.crawler__stats-total {
  margin-top: 6px;
  padding-top: 8px;
  border-top: 2px solid rgba(255, 255, 255, 0.3);
  font-size: 12px;
}
.crawler__stats-total b {
  color: var(--c-gold) !important;
}
.crawler__newbest {
  font-size: 12px;
  color: var(--c-gold);
  animation: blink 0.6s steps(2) infinite;
}
.crawler__credits {
  font-size: 10px;
  color: #8affa0;
}
.crawler__buttons {
  display: flex;
  gap: 12px;
}
.crawler__btn {
  font-family: var(--c-font) !important;
  font-size: 9px !important;
  letter-spacing: 0 !important;
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}
@keyframes pop {
  from {
    transform: translateX(-50%) scale(1.6);
  }
  to {
    transform: translateX(-50%) scale(1);
  }
}
</style>
