<!--
  OMGO ZOMBIES: endloser Top-down-Arena-Shooter mit Roguelike-Build. Zombies geben XP, jedes Level-up
  bietet drei Upgrade-Karten (Werte, neue Waffen, Waffenstufen, Evolutionen, Mastery).
  Alle 10 Wellen ein Boss (der Koloss), der eine zusätzliche Upgrade-Auswahl hinterlässt.
  Spiellogik und three.js-Darstellung in engine.js, Build-Logik in progression.js,
  Balancing in config.js, Bestenliste/Skins in records.js.

  Steuerung: WASD/Pfeile laufen, Maus zielt, Linksklick (halten) schießt, Rechtsklick/F stellt eine
  Barrikade auf, 1–2/Q/E/Mausrad wechselt die Waffe, R lädt nach, P pausiert.
  Level-up: 1–3 oder Klick wählt eine Karte.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import { createGame } from './engine'

const emit = defineEmits(['exit'])

const canvasRef = ref(null)
const hud = ref(null)
// Hintergrundmusik leiser, solange gespielt wird (Geräusche sind hier wichtig)
useMusicDuck(() => !!hud.value)
let game = null

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

const hpRatio = computed(() => (hud.value ? Math.min(1, hud.value.hp / hud.value.maxHp) : 1))
const xpRatio = computed(() => (hud.value ? Math.min(1, hud.value.xp / hud.value.xpNext) : 0))
const showHelp = computed(() => hud.value && hud.value.wave <= 1 && hud.value.kills < 6 && !hud.value.over && !hud.value.choice)
const replacing = computed(() => hud.value?.choice?.replace != null)
const replaceCard = computed(() => (replacing.value ? hud.value.choice.cards[hud.value.choice.replace] : null))

function onKeyDown(event) {
  const h = hud.value
  if (MOVE_KEYS.has(event.code)) {
    event.preventDefault()
    game?.setKey(event.code, true)
    return
  }
  // Level-up-Auswahl hat Vorrang
  if (h?.choice) {
    const digit = /^Digit([1-3])$/.exec(event.code)
    if (digit) {
      const n = Number(digit[1])
      if (replacing.value) {
        if (n <= h.weapons.length) game?.chooseReplace(n - 1)
      } else game?.chooseCard(n - 1)
    }
    return
  }
  if (/^Digit[1-2]$/.test(event.code)) game?.selectSlot(Number(event.code.slice(5)))
  else if (event.code === 'KeyQ') game?.cycleWeapon(-1)
  else if (event.code === 'KeyE') game?.cycleWeapon(1)
  else if (event.code === 'KeyF') game?.placeBarricade()
  else if (event.code === 'KeyP') game?.togglePause()
  else if (event.code === 'KeyR') {
    if (h?.over) game?.restart()
    else game?.reload()
  } else if (event.code === 'Space' || event.code === 'Enter') {
    event.preventDefault()
    if (h?.over) game?.restart()
    else if (h?.paused) game?.togglePause()
  }
}

// ESC: während eines Runs pausieren bzw. die Waffenwahl abbrechen statt den Arcade-Dialog zu schließen
function onKeyCapture(event) {
  if (event.key !== 'Escape' || !hud.value || hud.value.over) return
  event.stopImmediatePropagation()
  event.preventDefault()
  if (replacing.value) game?.cancelReplace()
  else if (!hud.value.choice) game?.togglePause()
}

function onKeyUp(event) {
  if (MOVE_KEYS.has(event.code)) game?.setKey(event.code, false)
}

function onPointerMove(event) {
  const rect = canvasRef.value.getBoundingClientRect()
  game?.setPointer(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
}

function onPointerDown(event) {
  onPointerMove(event)
  if (hud.value?.paused) return game?.togglePause()
  if (event.button === 2) return game?.placeBarricade()
  if (event.button !== 0) return
  event.currentTarget.setPointerCapture?.(event.pointerId)
  game?.setFiring(true)
}

function onPointerUp() {
  game?.setFiring(false)
}

let wheelLock = 0
function onWheel(event) {
  if (Math.abs(event.deltaY) < 10 || Date.now() < wheelLock) return
  wheelLock = Date.now() + 120
  game?.cycleWeapon(Math.sign(event.deltaY))
}

function onBlur() {
  game?.pause()
}

onMounted(() => {
  game = createGame(canvasRef.value, { onHud: (value) => (hud.value = value) })
  window.addEventListener('keydown', onKeyCapture, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
})

onBeforeUnmount(() => {
  game?.destroy()
  window.removeEventListener('keydown', onKeyCapture, true)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
})

const pad = (n, len = 6) => String(n).padStart(len, '0')
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
</script>

<template>
  <div class="zombies">
    <canvas
      ref="canvasRef"
      class="zombies__canvas"
      aria-label="OMGO ZOMBIES – Spielfeld"
      @pointermove="onPointerMove"
      @pointerdown.prevent="onPointerDown"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel.prevent="onWheel"
      @contextmenu.prevent
    />

    <template v-if="hud">
      <!-- Oben links: Leben, Level/XP, Punkte -->
      <div class="zombies__status">
        <div class="zombies__hp">
          <div class="zombies__hp-fill" :class="{ 'zombies__hp-fill--low': hpRatio < 0.3 }" :style="{ width: `${hpRatio * 100}%` }" />
          <span>{{ hud.hp }} / {{ hud.maxHp }} HP</span>
        </div>
        <div class="zombies__xp">
          <span class="zombies__level">LV {{ hud.level }}</span>
          <div class="zombies__xp-bar"><div :style="{ width: `${xpRatio * 100}%` }" /></div>
        </div>
        <div class="zombies__score">{{ pad(hud.score) }}</div>
      </div>

      <!-- Oben Mitte: Welle -->
      <div class="zombies__wave">
        <div class="zombies__wave-title">WELLE {{ hud.wave || 1 }}</div>
        <div class="zombies__wave-sub">
          <template v-if="hud.breakTimer">NÄCHSTE IN {{ hud.breakTimer }}</template>
          <template v-else-if="hud.wave">{{ hud.left }} ZOMBIES</template>
        </div>
        <div v-if="hud.boss" class="zombies__boss">
          <div class="zombies__boss-name">{{ hud.boss.name }}</div>
          <div class="zombies__boss-bar"><div :style="{ width: `${hud.boss.hp * 100}%` }" /></div>
        </div>
      </div>

      <!-- Oben rechts: Highscore und zurück -->
      <div class="zombies__right">
        <v-btn prepend-icon="mdi-arrow-left" variant="text" color="white" size="small" @click="emit('exit')">
          Arcade
        </v-btn>
        <div class="zombies__best">HI {{ pad(hud.best) }}</div>
        <div class="zombies__best zombies__best--wave">BESTE WELLE {{ hud.bestWave }}</div>
      </div>

      <!-- Unten: Waffen und Barrikaden -->
      <div class="zombies__weapons">
        <button
          v-for="w in hud.weapons"
          :key="w.slot"
          type="button"
          class="zombies__weapon"
          :class="{ 'zombies__weapon--active': w.active, 'zombies__weapon--evo': w.evo, 'zombies__weapon--empty': w.mag === 0 }"
          :title="w.name"
          @click="game?.selectSlot(w.slot)"
        >
          <span class="zombies__weapon-slot">{{ w.slot }}</span>
          <span class="zombies__weapon-name">{{ w.name }}</span>
          <span class="zombies__weapon-level">
            <i v-for="n in 5" :key="n" :class="{ on: n <= w.level }" />
          </span>
          <span class="zombies__weapon-ammo">
            <template v-if="w.reload != null">NACHLADEN</template>
            <template v-else>{{ w.mag }}<small>/{{ w.magSize }}</small></template>
          </span>
          <span v-if="w.reload != null" class="zombies__weapon-reload"><span :style="{ width: `${w.reload * 100}%` }" /></span>
        </button>
        <button
          v-for="n in 2 - hud.weapons.length"
          :key="`empty-${n}`"
          type="button"
          class="zombies__weapon zombies__weapon--locked"
          title="Neue Waffen gibt es beim Level-up"
        >
          <span class="zombies__weapon-slot">{{ hud.weapons.length + n }}</span>
          <span class="zombies__weapon-name">FREI</span>
          <span class="zombies__weapon-ammo">—</span>
        </button>
        <button type="button" class="zombies__weapon zombies__weapon--gadget" title="Barrikade: Rechtsklick oder F" @click="game?.placeBarricade()">
          <span class="zombies__weapon-slot">F</span>
          <span class="zombies__weapon-name">BARRIKADE</span>
          <span class="zombies__weapon-ammo">{{ hud.gadget }}</span>
        </button>
      </div>

      <!-- Mitte: Ansagen -->
      <div v-if="hud.banner && !hud.choice" :key="hud.banner.title + hud.banner.sub" class="zombies__banner" :class="{ 'zombies__banner--boss': hud.banner.boss }">
        <div class="zombies__banner-title">{{ hud.banner.title }}</div>
        <div class="zombies__banner-sub">{{ hud.banner.sub }}</div>
      </div>
      <div v-if="hud.message && !hud.choice" :key="hud.message" class="zombies__message">{{ hud.message }}</div>

      <div v-if="showHelp && !hud.banner && !hud.message" class="zombies__help">
        WASD laufen · Maus zielen · Klick schießen · Rechtsklick/F Barrikade · R nachladen · 1–2 / Mausrad Waffe · P Pause
      </div>

      <!-- Level-up: drei Karten -->
      <div v-if="hud.choice" class="zombies__overlay zombies__overlay--choice">
        <div class="zombies__choice-title" :class="{ 'zombies__choice-title--boss': hud.choice.source === 'boss' }">
          {{ hud.choice.source === 'boss' ? 'BOSS-BELOHNUNG' : `LEVEL ${hud.level}!` }}
        </div>
        <template v-if="!replacing">
          <div class="zombies__choice-sub">Wähle ein Upgrade<template v-if="hud.choice.more"> · noch {{ hud.choice.more }} danach</template></div>
          <div class="zombies__cards">
            <button
              v-for="(card, i) in hud.choice.cards"
              :key="i"
              type="button"
              class="zombies__card"
              :class="`zombies__card--${card.kind}`"
              @click="game?.chooseCard(i)"
            >
              <span class="zombies__card-key">{{ i + 1 }}</span>
              <span class="zombies__card-tag">{{ card.tag }}</span>
              <v-icon :icon="card.icon" size="34" class="zombies__card-icon" />
              <span class="zombies__card-title">{{ card.title }}</span>
              <span class="zombies__card-text">{{ card.text }}</span>
            </button>
          </div>
        </template>
        <template v-else>
          <div class="zombies__choice-sub">{{ replaceCard.title }} – welche Waffe ersetzen?</div>
          <div class="zombies__cards">
            <button
              v-for="w in hud.weapons"
              :key="w.slot"
              type="button"
              class="zombies__card zombies__card--replace"
              @click="game?.chooseReplace(w.slot - 1)"
            >
              <span class="zombies__card-key">{{ w.slot }}</span>
              <span class="zombies__card-tag">STUFE {{ w.level }}</span>
              <v-icon icon="mdi-swap-horizontal" size="34" class="zombies__card-icon" />
              <span class="zombies__card-title">{{ w.name }}</span>
              <span class="zombies__card-text">wird durch {{ replaceCard.title }} ersetzt</span>
            </button>
          </div>
          <v-btn variant="text" color="white" class="zombies__btn" @click="game?.cancelReplace()">Zurück (Esc)</v-btn>
        </template>
      </div>

      <!-- Pause -->
      <div v-if="hud.paused" class="zombies__overlay zombies__overlay--menu">
        <div class="zombies__overlay-title">PAUSE</div>
        <div class="zombies__menu">
          <v-btn color="primary" class="zombies__btn" @click="game?.togglePause()">Weiter (P / Esc)</v-btn>
          <v-btn variant="outlined" color="error" class="zombies__btn" @click="game?.giveUp()">Run aufgeben</v-btn>
        </div>
        <div class="zombies__skins">
          <div class="zombies__skins-title">SKINS</div>
          <div class="zombies__skins-row">
            <button
              v-for="s in hud.skins"
              :key="s.id"
              type="button"
              class="zombies__skin"
              :class="{ 'zombies__skin--active': s.active, 'zombies__skin--locked': !s.unlocked, 'zombies__skin--rainbow': s.rainbow }"
              :style="{ '--skin': s.color }"
              :title="s.unlocked ? s.name : `Welle ${s.wave} überleben`"
              :disabled="!s.unlocked"
              @click="game?.setSkin(s.id)"
            >
              <span class="zombies__skin-swatch" />
              <span>{{ s.unlocked ? s.name : `W${s.wave}` }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Game Over mit Bestenliste -->
      <div v-if="hud.over && hud.result" class="zombies__overlay zombies__overlay--over">
        <div class="zombies__overlay-title zombies__overlay-title--over">{{ hud.result.aborted ? 'AUFGEGEBEN' : 'GAME OVER' }}</div>
        <div v-if="hud.result.newBestWave || hud.result.newBestScore" class="zombies__record">
          NEUER REKORD: {{ [hud.result.newBestWave && 'WELLE', hud.result.newBestScore && 'PUNKTE'].filter(Boolean).join(' + ') }}
        </div>
        <div class="zombies__stats">
          <span>WELLE</span><b>{{ hud.wave }}</b>
          <span>PUNKTE</span><b>{{ hud.score }}</b>
          <span>KILLS</span><b>{{ hud.kills }}</b>
          <span>BOSSE</span><b>{{ hud.bosses }}</b>
          <span>LEVEL</span><b>{{ hud.level }}</b>
          <span>ZEIT</span><b>{{ clock(hud.runTime) }}</b>
        </div>
        <div class="zombies__board">
          <div class="zombies__board-title">BESTENLISTE</div>
          <div class="zombies__board-row zombies__board-row--head">
            <span>#</span><span>WELLE</span><span>PUNKTE</span><span>LV</span><span>KILLS</span>
          </div>
          <div
            v-for="(run, i) in hud.result.runs"
            :key="i"
            class="zombies__board-row"
            :class="{ 'zombies__board-row--current': run.current }"
          >
            <span>{{ i + 1 }}</span><span>{{ run.wave }}{{ run.aborted ? '*' : '' }}</span><span>{{ run.score }}</span><span>{{ run.level }}</span><span>{{ run.kills }}</span>
          </div>
          <div v-if="hud.result.runs.some((r) => r.aborted)" class="zombies__board-note">* aufgegeben</div>
        </div>
        <div class="zombies__skins">
          <div class="zombies__skins-row">
            <button
              v-for="s in hud.skins"
              :key="s.id"
              type="button"
              class="zombies__skin"
              :class="{ 'zombies__skin--active': s.active, 'zombies__skin--locked': !s.unlocked, 'zombies__skin--rainbow': s.rainbow }"
              :style="{ '--skin': s.color }"
              :title="s.unlocked ? s.name : `Welle ${s.wave} überleben`"
              :disabled="!s.unlocked"
              @click="game?.setSkin(s.id)"
            >
              <span class="zombies__skin-swatch" />
              <span>{{ s.unlocked ? s.name : `W${s.wave}` }}</span>
            </button>
          </div>
        </div>
        <v-btn color="primary" class="zombies__btn" @click="game?.restart()">Neuer Run (R)</v-btn>
      </div>
    </template>
  </div>
</template>

<style scoped>
.zombies {
  --z-font: 'Press Start 2P', ui-monospace, monospace;
  --z-green: #b6ff3a;
  --z-cyan: #5ef0ff;
  --z-gold: var(--color-primary, #ffc547);
  --z-pink: #ff3dd8;
  --z-purple: #a46bff;

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #120a24;
  color: #fff;
  font-family: var(--z-font);
  user-select: none;
}

.zombies__canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  /* Fadenkreuz */
  cursor:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Cg fill='none' stroke='%23b6ff3a' stroke-width='2'%3E%3Ccircle cx='16' cy='16' r='9'/%3E%3Cpath d='M16 2v8M16 22v8M2 16h8M22 16h8'/%3E%3C/g%3E%3C/svg%3E")
      16 16,
    crosshair;
}

.zombies__status,
.zombies__wave,
.zombies__right,
.zombies__weapons,
.zombies__banner,
.zombies__message,
.zombies__help {
  position: absolute;
  pointer-events: none;
}

/* ---------- Oben links ---------- */
.zombies__status {
  top: 14px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.zombies__hp {
  position: relative;
  width: clamp(130px, 22vw, 220px);
  height: 18px;
  border: 2px solid rgba(255, 255, 255, 0.85);
  background: rgba(0, 0, 0, 0.5);
  font-size: 8px;
  line-height: 14px;
  text-align: center;
}

.zombies__hp span {
  position: relative;
}

.zombies__hp-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(180deg, #8dff5a, #2fbf3a);
  box-shadow: 0 0 10px #6dff3a;
  transition: width 0.15s;
}

.zombies__hp-fill--low {
  background: linear-gradient(180deg, #ff6a5a, #c01f2a);
  box-shadow: 0 0 10px #ff3a3a;
  animation: zombies-blink 0.5s steps(1) infinite;
}

.zombies__xp {
  display: flex;
  align-items: center;
  gap: 8px;
}

.zombies__level {
  font-size: 9px;
  color: var(--z-cyan);
  text-shadow: 0 0 8px var(--z-cyan);
  white-space: nowrap;
}

.zombies__xp-bar {
  flex: 1;
  height: 6px;
  background: rgba(255, 255, 255, 0.15);
}

.zombies__xp-bar div {
  height: 100%;
  background: linear-gradient(90deg, #45f0ff, var(--z-green));
  box-shadow: 0 0 8px rgba(69, 240, 255, 0.7);
  transition: width 0.15s;
}

.zombies__score {
  font-size: clamp(14px, 2vw, 20px);
  color: var(--z-gold);
  text-shadow: 0 0 10px var(--z-gold);
}

/* ---------- Oben Mitte ---------- */
.zombies__wave {
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}

.zombies__wave-title {
  font-size: clamp(12px, 1.8vw, 16px);
  color: var(--z-cyan);
  text-shadow: 0 0 10px var(--z-cyan);
}

.zombies__wave-sub {
  font-size: 8px;
  opacity: 0.8;
}

.zombies__boss {
  margin-top: 6px;
}

.zombies__boss-name {
  font-size: 10px;
  color: var(--z-pink);
  text-shadow: 0 0 10px var(--z-pink);
  margin-bottom: 4px;
}

.zombies__boss-bar {
  width: clamp(180px, 34vw, 380px);
  height: 12px;
  border: 2px solid var(--z-pink);
  background: rgba(0, 0, 0, 0.5);
  box-shadow: 0 0 14px rgba(255, 61, 216, 0.5);
}

.zombies__boss-bar div {
  height: 100%;
  background: linear-gradient(90deg, #a020ff, var(--z-pink));
  transition: width 0.1s;
}

/* ---------- Oben rechts ---------- */
.zombies__right {
  top: 8px;
  right: 8px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.zombies__right .v-btn {
  pointer-events: auto;
}

.zombies__best {
  padding-right: 10px;
  font-size: 9px;
  color: var(--z-gold);
}

.zombies__best--wave {
  font-size: 7px;
  color: rgba(255, 255, 255, 0.7);
}

/* ---------- Waffen ---------- */
.zombies__weapons {
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  max-width: calc(100% - 24px);
  flex-wrap: wrap;
  justify-content: center;
}

.zombies__weapon {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 112px;
  padding: 8px 8px 7px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  background: rgba(10, 6, 24, 0.75);
  color: #fff;
  font-family: var(--z-font);
  pointer-events: auto;
  cursor: pointer;
}

.zombies__weapon-slot {
  position: absolute;
  top: 2px;
  left: 4px;
  font-size: 7px;
  opacity: 0.6;
}

.zombies__weapon-name {
  font-size: 7px;
  white-space: nowrap;
}

.zombies__weapon-level {
  display: flex;
  gap: 3px;
}

.zombies__weapon-level i {
  width: 6px;
  height: 6px;
  background: rgba(255, 255, 255, 0.18);
}

.zombies__weapon-level i.on {
  background: var(--z-gold);
  box-shadow: 0 0 6px var(--z-gold);
}

.zombies__weapon-ammo {
  font-size: 10px;
  color: var(--z-gold);
}

.zombies__weapon-ammo small {
  font-size: 7px;
  opacity: 0.7;
}

.zombies__weapon-reload {
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: 3px;
  height: 2px;
  background: rgba(255, 255, 255, 0.15);
}

.zombies__weapon-reload span {
  display: block;
  height: 100%;
  background: var(--z-cyan);
}

.zombies__weapon--active {
  border-color: var(--z-green);
  box-shadow:
    0 0 12px rgba(182, 255, 58, 0.6),
    inset 0 0 10px rgba(182, 255, 58, 0.25);
}

.zombies__weapon--evo .zombies__weapon-name {
  color: var(--z-pink);
  text-shadow: 0 0 8px var(--z-pink);
}

.zombies__weapon--locked {
  opacity: 0.35;
  cursor: default;
}

.zombies__weapon--gadget {
  min-width: 86px;
}

.zombies__weapon--empty .zombies__weapon-ammo {
  color: #ff5a5a;
}

/* ---------- Ansagen ---------- */
.zombies__banner {
  top: 32%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  animation: zombies-pop 0.4s cubic-bezier(0.2, 1.4, 0.4, 1);
}

.zombies__banner-title {
  font-size: clamp(22px, 5vw, 46px);
  color: var(--z-green);
  text-shadow:
    0 0 12px var(--z-green),
    4px 4px 0 #2a0f3d;
}

.zombies__banner-sub {
  margin-top: 14px;
  font-size: clamp(9px, 1.5vw, 13px);
  color: #fff;
  text-shadow: 0 0 8px var(--z-cyan);
}

.zombies__banner--boss .zombies__banner-title,
.zombies__banner--boss .zombies__banner-sub {
  color: var(--z-pink);
  text-shadow:
    0 0 14px var(--z-pink),
    4px 4px 0 #2a0f3d;
  animation: zombies-shake 0.12s infinite;
}

.zombies__message {
  bottom: 100px;
  left: 50%;
  transform: translateX(-50%);
  font-size: clamp(9px, 1.4vw, 12px);
  color: var(--z-gold);
  text-shadow: 0 0 10px var(--z-gold);
  white-space: nowrap;
  animation: zombies-pop 0.3s ease-out;
}

.zombies__help {
  left: 50%;
  bottom: 94px;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  padding: 8px 14px;
  background: rgba(0, 0, 0, 0.55);
  font-family: inherit;
  font-size: 8px;
  line-height: 1.8;
  text-align: center;
}

/* ---------- Overlays ---------- */
.zombies__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px 16px;
  overflow-y: auto;
  background: rgba(10, 4, 24, 0.6);
  backdrop-filter: blur(2px);
}

.zombies__overlay--over {
  justify-content: flex-start;
  background: rgba(30, 4, 20, 0.78);
}

.zombies__overlay--choice {
  background: rgba(10, 4, 24, 0.72);
}

.zombies__overlay-title {
  font-size: clamp(22px, 5vw, 44px);
  color: var(--z-cyan);
  text-shadow: 0 0 14px var(--z-cyan);
}

.zombies__overlay-title--over {
  margin-top: auto;
  color: #ff4d5a;
  text-shadow:
    0 0 16px #ff4d5a,
    4px 4px 0 #2a0f3d;
}

.zombies__menu {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}

.zombies__btn {
  font-family: var(--z-font);
  font-size: 10px;
}

/* ---------- Level-up-Karten ---------- */
.zombies__choice-title {
  font-size: clamp(20px, 4.5vw, 38px);
  color: var(--z-cyan);
  text-shadow:
    0 0 14px var(--z-cyan),
    4px 4px 0 #2a0f3d;
  animation: zombies-pop 0.35s cubic-bezier(0.2, 1.4, 0.4, 1);
}

.zombies__choice-title--boss {
  color: var(--z-pink);
  text-shadow:
    0 0 14px var(--z-pink),
    4px 4px 0 #2a0f3d;
}

.zombies__choice-sub {
  font-size: 9px;
  opacity: 0.8;
  text-align: center;
}

.zombies__cards {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: center;
}

.zombies__card {
  --card: var(--z-cyan);
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: clamp(150px, 22vw, 200px);
  min-height: 210px;
  padding: 26px 12px 16px;
  border: 2px solid var(--card);
  background: linear-gradient(180deg, rgba(20, 12, 44, 0.95), rgba(10, 6, 24, 0.95));
  box-shadow:
    0 0 14px color-mix(in srgb, var(--card) 40%, transparent),
    inset 0 0 18px color-mix(in srgb, var(--card) 15%, transparent);
  color: #fff;
  font-family: var(--z-font);
  text-align: center;
  cursor: pointer;
  animation: zombies-pop 0.3s ease-out backwards;
  transition:
    transform 0.12s,
    box-shadow 0.12s;
}

.zombies__card:nth-child(2) {
  animation-delay: 0.06s;
}

.zombies__card:nth-child(3) {
  animation-delay: 0.12s;
}

.zombies__card:hover,
.zombies__card:focus-visible {
  transform: translateY(-4px);
  box-shadow:
    0 0 24px color-mix(in srgb, var(--card) 70%, transparent),
    inset 0 0 22px color-mix(in srgb, var(--card) 25%, transparent);
  outline: none;
}

.zombies__card--weapon {
  --card: var(--z-gold);
}

.zombies__card--weaponLevel {
  --card: #ff8a3b;
}

.zombies__card--evolution {
  --card: var(--z-pink);
}

.zombies__card--mastery {
  --card: var(--z-purple);
}

.zombies__card--heal {
  --card: var(--z-green);
}

.zombies__card--replace {
  --card: #ff5a5a;
}

.zombies__card-key {
  position: absolute;
  top: 6px;
  left: 8px;
  font-size: 8px;
  opacity: 0.6;
}

.zombies__card-tag {
  position: absolute;
  top: 6px;
  right: 8px;
  font-size: 6px;
  color: var(--card);
}

.zombies__card-icon {
  color: var(--card);
  filter: drop-shadow(0 0 8px var(--card));
}

.zombies__card-title {
  font-size: 9px;
  line-height: 1.5;
  color: var(--card);
}

.zombies__card-text {
  font-size: 7px;
  line-height: 1.8;
  opacity: 0.9;
}

/* ---------- Game Over ---------- */
.zombies__record {
  font-size: 10px;
  color: var(--z-gold);
  text-shadow: 0 0 10px var(--z-gold);
  animation: zombies-blink 0.8s steps(1) infinite;
}

.zombies__stats {
  display: grid;
  grid-template-columns: auto auto auto auto;
  gap: 10px 22px;
  font-size: 10px;
}

.zombies__stats b {
  color: var(--z-gold);
  text-align: right;
}

.zombies__board {
  width: min(420px, 100%);
  padding: 12px 14px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  background: rgba(0, 0, 0, 0.35);
  font-size: 8px;
}

.zombies__board-title {
  margin-bottom: 10px;
  color: var(--z-cyan);
  text-align: center;
}

.zombies__board-row {
  display: grid;
  grid-template-columns: 2em 1fr 1.6fr 1fr 1fr;
  gap: 6px;
  padding: 4px 0;
  text-align: right;
}

.zombies__board-row span:first-child {
  text-align: left;
  opacity: 0.6;
}

.zombies__board-row--head {
  opacity: 0.6;
  border-bottom: 1px solid rgba(255, 255, 255, 0.2);
}

.zombies__board-row--current {
  color: var(--z-gold);
  text-shadow: 0 0 8px var(--z-gold);
}

.zombies__board-note {
  margin-top: 6px;
  font-size: 6px;
  opacity: 0.6;
}

/* ---------- Skins ---------- */
.zombies__skins {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.zombies__skins-title {
  font-size: 8px;
  opacity: 0.7;
}

.zombies__skins-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: center;
}

.zombies__skin {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 6px;
  min-width: 58px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  background: rgba(10, 6, 24, 0.7);
  color: #fff;
  font-family: var(--z-font);
  font-size: 6px;
  cursor: pointer;
}

.zombies__skin-swatch {
  width: 18px;
  height: 18px;
  background: var(--skin);
  box-shadow: 0 0 8px var(--skin);
}

.zombies__skin--rainbow .zombies__skin-swatch {
  background: conic-gradient(#ff3a3a, #ffd700, #b6ff3a, #45f0ff, #a46bff, #ff3dd8, #ff3a3a);
}

.zombies__skin--active {
  border-color: var(--z-green);
  box-shadow: 0 0 10px rgba(182, 255, 58, 0.5);
}

.zombies__skin--locked {
  opacity: 0.35;
  cursor: default;
}

.zombies__skin--locked .zombies__skin-swatch {
  background: #333;
  box-shadow: none;
}

.zombies__overlay--over .zombies__btn {
  margin-bottom: auto;
}

@keyframes zombies-blink {
  50% {
    opacity: 0.4;
  }
}

@keyframes zombies-pop {
  from {
    opacity: 0;
    scale: 0.6;
  }
}

@keyframes zombies-shake {
  50% {
    translate: 1px -1px;
  }
}

@media (max-width: 640px) {
  .zombies__stats {
    grid-template-columns: auto auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .zombies * {
    animation: none !important;
  }
}
</style>
