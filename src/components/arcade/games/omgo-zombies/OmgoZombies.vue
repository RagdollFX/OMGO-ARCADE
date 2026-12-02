<!--
  OMGO ZOMBIES: endloser Top-down-Arena-Shooter mit Roguelike-Build. Vor dem Run wählt man eine Waffe.
  Zombies geben XP, jedes Level-up bietet 5 Karten aus 25 Upgrade-Bäumen und Synergien,
  Level 20 die Waffen-Evolution (1 aus 3). Alle 10 Wellen ein Boss (der Koloss), der ein Relikt hinterlässt.
  Spiellogik und three.js-Darstellung in engine.js, Katalog in upgrades.js, Stat-Formel und Karten in
  progression.js, Balancing in config.js, Bestenliste/Skins in records.js.

  Steuerung: WASD/Pfeile laufen, Maus zielt, Linksklick (halten) schießt, Rechtsklick/F stellt eine
  Barrikade auf, R lädt nach, P pausiert. Waffenwahl: 1–7, Level-up: 1–5 oder Klick.
  Touch (Handy): linke Bildschirmhälfte = Bewegungs-Stick, rechte Hälfte = Ziel-Stick (halten feuert,
  mit Zielhilfe), Buttons für Nachladen, Barrikade und Pause.
-->
<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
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
const showHelp = computed(() => hud.value && !hud.value.select && hud.value.wave <= 1 && hud.value.kills < 6 && !hud.value.over && !hud.value.choice)
const choiceTitle = computed(() => {
  const c = hud.value?.choice
  if (!c) return ''
  return c.source === 'boss' ? 'BOSS-BELOHNUNG' : c.source === 'evolution' ? 'EVOLUTION!' : `LEVEL ${hud.value.level}!`
})
const choiceSub = computed(() => {
  const c = hud.value?.choice
  if (!c) return ''
  const base = c.source === 'boss' ? 'Wähle ein Relikt' : c.source === 'evolution' ? 'Wähle die Evolution deiner Waffe' : 'Wähle ein Upgrade'
  return c.more ? `${base} · noch ${c.more} danach` : base
})

function onKeyDown(event) {
  const h = hud.value
  if (MOVE_KEYS.has(event.code)) {
    event.preventDefault()
    game?.setKey(event.code, true)
    return
  }
  // Waffenwahl und Level-up-Auswahl haben Vorrang
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)
  if (h?.select) {
    if (digit && h.select[digit[1] - 1]) game?.chooseWeapon(h.select[digit[1] - 1].id)
    else if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault()
      game?.chooseWeapon((h.select.find((w) => w.last) ?? h.select[0]).id)
    }
    return
  }
  if (h?.choice) {
    if (digit) game?.chooseCard(Number(digit[1]) - 1)
    return
  }
  if (event.code === 'KeyF') game?.placeBarricade()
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
  if (hud.value.select) return
  event.stopImmediatePropagation()
  event.preventDefault()
  if (!hud.value.choice) game?.togglePause()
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

function onBlur() {
  releaseSticks()
  game?.pause()
}

// ---------- Touch-Steuerung ----------
const STICK_RADIUS = 56 // px, so weit lässt sich der Knopf ziehen
const isTouch = ref(typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches)
// Schwebende Sticks: erscheinen dort, wo der Daumen aufsetzt
const sticks = reactive({
  move: { id: null, x0: 0, y0: 0, dx: 0, dy: 0 },
  aim: { id: null, x0: 0, y0: 0, dx: 0, dy: 0 },
})
const touchActive = computed(
  () => isTouch.value && !!hud.value && !hud.value.select && !hud.value.choice && !hud.value.paused && !hud.value.over,
)

function stickFor(id) {
  if (sticks.move.id === id) return 'move'
  if (sticks.aim.id === id) return 'aim'
  return null
}

function onTouchDown(event) {
  if (event.pointerType === 'mouse') return
  const rect = event.currentTarget.getBoundingClientRect()
  const side = event.clientX - rect.left < rect.width / 2 ? 'move' : 'aim'
  const st = sticks[side]
  if (st.id != null) return
  event.currentTarget.setPointerCapture?.(event.pointerId)
  Object.assign(st, { id: event.pointerId, x0: event.clientX - rect.left, y0: event.clientY - rect.top, dx: 0, dy: 0 })
  if (side === 'move') game?.setMove(0, 0)
  else {
    game?.setAimStick(null)
    game?.setFiring(true)
  }
}

function onTouchMove(event) {
  const side = stickFor(event.pointerId)
  if (!side) return
  const rect = event.currentTarget.getBoundingClientRect()
  const st = sticks[side]
  let dx = event.clientX - rect.left - st.x0
  let dy = event.clientY - rect.top - st.y0
  const len = Math.hypot(dx, dy)
  if (len > STICK_RADIUS) {
    // Der Stick wandert mit, wenn der Daumen weiter rutscht
    st.x0 += (dx / len) * (len - STICK_RADIUS)
    st.y0 += (dy / len) * (len - STICK_RADIUS)
    dx = (dx / len) * STICK_RADIUS
    dy = (dy / len) * STICK_RADIUS
  }
  st.dx = dx
  st.dy = dy
  if (side === 'move') {
    // kleine Totzone, danach analog
    const k = Math.hypot(dx, dy) < 6 ? 0 : 1 / STICK_RADIUS
    game?.setMove(dx * k, dy * k)
  } else if (Math.hypot(dx, dy) > 8) game?.setAimStick(dx, dy)
}

function onTouchUp(event) {
  const side = stickFor(event.pointerId)
  if (!side) return
  sticks[side].id = null
  if (side === 'move') game?.setMove(null)
  else {
    game?.setAimStick(null)
    game?.setFiring(false)
  }
}

function releaseSticks() {
  if (sticks.move.id != null) game?.setMove(null)
  if (sticks.aim.id != null) {
    game?.setAimStick(null)
    game?.setFiring(false)
  }
  sticks.move.id = sticks.aim.id = null
}

const stickStyle = (st) => ({ left: `${st.x0}px`, top: `${st.y0}px` })
const knobStyle = (st) => ({ transform: `translate(${st.dx}px, ${st.dy}px)` })

// Jede Berührung schaltet die Touch-Steuerung ein, ein Mausklick wieder aus
let lastDownAt = 0
function onAnyPointer(event) {
  lastDownAt = performance.now()
  if (event.pointerType === 'touch' || event.pointerType === 'pen') isTouch.value = true
  else if (event.pointerType === 'mouse') isTouch.value = false
}

// Overlays (Level-up, Pause, Game Over) lösen die Sticks. Der Feuer-Daumen, der beim Aufgehen einer
// Auswahl noch auf dem Bildschirm liegt, darf beim Loslassen keine Karte wählen: es zählt nur ein
// Finger, der danach neu aufsetzt (plus eine kurze Sperre gegen hektisches Weitertippen)
let choiceOpenedAt = 0
// Kennung des gerade offenen Overlays; ändert sich auch bei zwei Level-ups direkt hintereinander
const overlayKey = computed(() => {
  const h = hud.value
  if (!h) return ''
  if (h.choice) return `choice:${h.choice.source}:${h.choice.cards.map((c) => c.title).join(',')}:${h.level}`
  if (h.select) return 'select'
  if (h.over) return 'over'
  return h.paused ? 'paused' : ''
})
watch(overlayKey, (key) => {
  if (!key) return
  releaseSticks()
  choiceOpenedAt = performance.now()
})
const freshTap = (lock) => !isTouch.value || (lastDownAt > choiceOpenedAt && performance.now() - choiceOpenedAt > lock)
function pickCard(i) {
  if (freshTap(350)) game?.chooseCard(i)
}
function pickWeapon(id) {
  if (freshTap(250)) game?.chooseWeapon(id)
}

function onVisibility() {
  if (document.hidden) onBlur()
}

onMounted(() => {
  game = createGame(canvasRef.value, { onHud: (value) => (hud.value = value) })
  window.addEventListener('keydown', onKeyCapture, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('pointerdown', onAnyPointer, true)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  game?.destroy()
  window.removeEventListener('keydown', onKeyCapture, true)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
  window.removeEventListener('pointerdown', onAnyPointer, true)
  document.removeEventListener('visibilitychange', onVisibility)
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
      @contextmenu.prevent
    />

    <!-- Touch: Fläche für die beiden Sticks (links laufen, rechts zielen und feuern) -->
    <div
      v-if="touchActive"
      class="zombies__touch"
      @pointerdown.prevent="onTouchDown"
      @pointermove="onTouchMove"
      @pointerup="onTouchUp"
      @pointercancel="onTouchUp"
      @contextmenu.prevent
    >
      <template v-for="(st, side) in sticks" :key="side">
        <div v-if="st.id != null" class="zombies__stick" :class="`zombies__stick--${side}`" :style="stickStyle(st)">
          <div class="zombies__stick-knob" :style="knobStyle(st)" />
        </div>
      </template>
      <div v-if="sticks.move.id == null" class="zombies__stick-hint zombies__stick-hint--move">LAUFEN</div>
      <div v-if="sticks.aim.id == null" class="zombies__stick-hint zombies__stick-hint--aim">ZIELEN<br />FEUER</div>
    </div>
    <div v-if="touchActive" class="zombies__touch-buttons">
      <button type="button" class="zombies__tbtn zombies__tbtn--small" aria-label="Pause" @pointerdown.stop.prevent="game?.togglePause()">
        <v-icon icon="mdi-pause" size="18" />
      </button>
      <button type="button" class="zombies__tbtn" aria-label="Nachladen" @pointerdown.stop.prevent="game?.reload()">
        <v-icon icon="mdi-reload" size="22" />
      </button>
      <button type="button" class="zombies__tbtn" aria-label="Barrikade" @pointerdown.stop.prevent="game?.placeBarricade()">
        <v-icon icon="mdi-wall" size="22" /><small>{{ hud.gadget }}</small>
      </button>
    </div>

    <template v-if="hud">
      <!-- Oben links: Leben, Level/XP, Punkte -->
      <div class="zombies__status">
        <div class="zombies__hp">
          <div class="zombies__hp-fill" :class="{ 'zombies__hp-fill--low': hpRatio < 0.3 }" :style="{ width: `${hpRatio * 100}%` }" />
          <span>{{ hud.hp }} / {{ hud.maxHp }} HP · {{ hud.hearts }}♥</span>
        </div>
        <div v-if="hud.defense.shield != null || hud.defense.soulMax || hud.defense.dodge" class="zombies__defense">
          <span v-if="hud.defense.shield != null" class="zombies__shield" :class="{ 'zombies__shield--up': hud.defense.shield >= 1 }">
            <v-icon icon="mdi-shield-cross" size="12" />
            <i :style="{ width: `${hud.defense.shield * 100}%` }" />
          </span>
          <span v-if="hud.defense.soulMax" class="zombies__souls">
            <i v-for="n in hud.defense.soulMax" :key="n" :class="{ on: n <= hud.defense.soul }" />
          </span>
          <span v-if="hud.defense.dodge" class="zombies__dodge">AUSWEICHEN {{ hud.defense.dodge }} %</span>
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

      <!-- Unten: Waffe, Barrikaden und aktive Boni -->
      <div v-if="!hud.select" class="zombies__weapons">
        <div v-if="hud.buffs.length" class="zombies__buffs">
          <span v-for="b in hud.buffs" :key="b">{{ b }}</span>
        </div>
        <div
          class="zombies__weapon zombies__weapon--active"
          :class="{ 'zombies__weapon--evo': hud.weapon.evo, 'zombies__weapon--empty': hud.weapon.mag === 0 }"
          :title="hud.weapon.name"
        >
          <span class="zombies__weapon-name">{{ hud.weapon.name }}</span>
          <span v-if="hud.weapon.evo" class="zombies__weapon-evo">{{ hud.weapon.evo }}</span>
          <span class="zombies__weapon-ammo">
            <template v-if="hud.weapon.reload != null">NACHLADEN</template>
            <template v-else>{{ hud.weapon.mag }}<small>/{{ hud.weapon.magSize }}</small></template>
          </span>
          <span v-if="hud.weapon.reload != null" class="zombies__weapon-reload"><span :style="{ width: `${hud.weapon.reload * 100}%` }" /></span>
        </div>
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
        <template v-if="isTouch">Links ziehen: laufen · Rechts ziehen: zielen und feuern (mit Zielhilfe) · Buttons: Nachladen, Barrikade</template>
        <template v-else>WASD laufen · Maus zielen · Klick schießen (im Schießen langsamer) · Rechtsklick/F Barrikade · R nachladen · P Pause</template>
      </div>

      <!-- Waffenwahl vor dem Run -->
      <div v-if="hud.select" class="zombies__overlay zombies__overlay--choice">
        <div class="zombies__choice-title">WÄHLE DEINE WAFFE</div>
        <div class="zombies__choice-sub">Eine Waffe für den ganzen Run · Evolution ab Level 20</div>
        <div class="zombies__cards">
          <button
            v-for="(w, i) in hud.select"
            :key="w.id"
            type="button"
            class="zombies__card zombies__card--gun"
            :class="{ 'zombies__card--last': w.last }"
            @click="pickWeapon(w.id)"
          >
            <span class="zombies__card-key">{{ i + 1 }}</span>
            <v-icon :icon="w.icon" size="30" class="zombies__card-icon" />
            <span class="zombies__card-title">{{ w.name }}</span>
            <span class="zombies__card-text">{{ w.text }}</span>
            <span class="zombies__gun-stats">
              <span>SCHADEN</span><b>{{ w.damage }}<template v-if="w.projectiles > 1">×{{ w.projectiles }}</template></b>
              <span>RATE</span><b>{{ w.rate }}/s</b>
              <span>MAGAZIN</span><b>{{ w.mag }}</b>
              <span>NACHLADEN</span><b>{{ w.reload }} s</b>
              <span>STREUUNG</span><b>{{ w.spread }}°</b>
              <span>DURCHSCHLAG</span><b>{{ w.pierce }}</b>
            </span>
          </button>
        </div>
      </div>

      <!-- Level-up: fünf Karten, Evolution: drei, Boss: drei Relikte -->
      <div v-if="hud.choice" class="zombies__overlay zombies__overlay--choice">
        <div class="zombies__choice-title" :class="{ 'zombies__choice-title--boss': hud.choice.source !== 'level' }">
          {{ choiceTitle }}
        </div>
        <div class="zombies__choice-sub">{{ choiceSub }}</div>
        <div class="zombies__cards">
          <button
            v-for="(card, i) in hud.choice.cards"
            :key="i"
            type="button"
            class="zombies__card"
            :class="`zombies__card--${card.kind}`"
            :style="{ '--card': card.color }"
            @click="pickCard(i)"
          >
            <span class="zombies__card-key">{{ i + 1 }}</span>
            <span class="zombies__card-tag">{{ card.tag }}</span>
            <v-icon :icon="card.icon" size="32" class="zombies__card-icon" />
            <span class="zombies__card-title">{{ card.title }}</span>
            <span class="zombies__card-text">{{ card.text }}</span>
            <span v-if="card.tier" class="zombies__card-tier">
              <i v-for="n in 3" :key="n" :class="{ on: n <= card.tier }" />
            </span>
          </button>
        </div>
      </div>

      <!-- Pause -->
      <div v-if="hud.paused" class="zombies__overlay zombies__overlay--menu">
        <div class="zombies__overlay-title">PAUSE</div>
        <div class="zombies__menu">
          <v-btn color="primary" class="zombies__btn" @click="game?.togglePause()">Weiter<template v-if="!isTouch"> (P / Esc)</template></v-btn>
          <v-btn variant="outlined" color="error" class="zombies__btn" @click="game?.giveUp()">Run aufgeben</v-btn>
        </div>
        <div v-if="hud.overview" class="zombies__build">
          <div class="zombies__build-head">
            {{ hud.overview.weapon }}<template v-if="hud.overview.evolution"> → {{ hud.overview.evolution }}</template>
          </div>
          <div v-if="!hud.overview.trees.length" class="zombies__build-empty">Noch keine Upgrades</div>
          <div class="zombies__build-trees">
            <div v-for="t in hud.overview.trees" :key="t.id" class="zombies__build-tree" :style="{ '--card': t.color }">
              <v-icon :icon="t.icon" size="14" />
              <span class="zombies__build-name">{{ t.name }}</span>
              <span class="zombies__build-nodes">
                <i v-for="n in t.nodes" :key="n.name" :class="{ on: n.count }" :title="n.name">{{ n.count > 1 ? n.count : '' }}</i>
              </span>
            </div>
          </div>
          <div v-if="hud.overview.synergies.length" class="zombies__build-line zombies__build-line--syn">SYNERGIEN: {{ hud.overview.synergies.join(' · ') }}</div>
          <div v-if="hud.overview.relics.length" class="zombies__build-line zombies__build-line--relic">RELIKTE: {{ hud.overview.relics.join(' · ') }}</div>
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
        <div v-if="hud.overview" class="zombies__build">
          <div class="zombies__build-head">
            {{ hud.overview.weapon }}<template v-if="hud.overview.evolution"> → {{ hud.overview.evolution }}</template>
          </div>
          <div v-if="!hud.overview.trees.length" class="zombies__build-empty">Noch keine Upgrades</div>
          <div class="zombies__build-trees">
            <div v-for="t in hud.overview.trees" :key="t.id" class="zombies__build-tree" :style="{ '--card': t.color }">
              <v-icon :icon="t.icon" size="14" />
              <span class="zombies__build-name">{{ t.name }}</span>
              <span class="zombies__build-nodes">
                <i v-for="n in t.nodes" :key="n.name" :class="{ on: n.count }" :title="n.name">{{ n.count > 1 ? n.count : '' }}</i>
              </span>
            </div>
          </div>
          <div v-if="hud.overview.synergies.length" class="zombies__build-line zombies__build-line--syn">SYNERGIEN: {{ hud.overview.synergies.join(' · ') }}</div>
          <div v-if="hud.overview.relics.length" class="zombies__build-line zombies__build-line--relic">RELIKTE: {{ hud.overview.relics.join(' · ') }}</div>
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
        <v-btn color="primary" class="zombies__btn" @click="game?.restart()">Neuer Run<template v-if="!isTouch"> (R)</template></v-btn>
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
  align-items: flex-end;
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


.zombies__weapon--gadget {
  min-width: 86px;
}

.zombies__weapon--empty .zombies__weapon-ammo {
  color: #ff5a5a;
}

/* ---------- Verteidigung und Boni ---------- */
.zombies__defense {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 7px;
}

.zombies__shield {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  width: 64px;
  height: 12px;
  padding-left: 2px;
  border: 1px solid rgba(255, 229, 138, 0.5);
  color: rgba(255, 229, 138, 0.6);
}

.zombies__shield i {
  position: absolute;
  left: 18px;
  bottom: 2px;
  max-width: 42px;
  height: 3px;
  background: rgba(255, 229, 138, 0.5);
}

.zombies__shield--up {
  border-color: #ffe58a;
  color: #ffe58a;
  box-shadow: 0 0 8px rgba(255, 229, 138, 0.6);
}

.zombies__shield--up i {
  background: #ffe58a;
}

.zombies__souls {
  display: flex;
  gap: 3px;
}

.zombies__souls i {
  width: 8px;
  height: 8px;
  border: 1px solid var(--z-purple);
  transform: rotate(45deg);
}

.zombies__souls i.on {
  background: var(--z-purple);
  box-shadow: 0 0 6px var(--z-purple);
}

.zombies__dodge {
  color: rgba(255, 255, 255, 0.75);
}

.zombies__buffs {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  white-space: nowrap;
  font-size: 7px;
}

.zombies__buffs span {
  padding: 3px 6px;
  background: rgba(10, 6, 24, 0.75);
  border: 1px solid var(--z-cyan);
  color: var(--z-cyan);
}

.zombies__weapon-evo {
  font-size: 6px;
  color: var(--z-pink);
  text-shadow: 0 0 8px var(--z-pink);
}

.zombies__weapon--active {
  min-width: 150px;
  cursor: default;
}

/* ---------- Karten: Stufe, Waffenwahl ---------- */
.zombies__card-tier {
  display: flex;
  gap: 4px;
  margin-top: auto;
}

.zombies__card-tier i {
  width: 8px;
  height: 8px;
  border: 1px solid var(--card);
}

.zombies__card-tier i.on {
  background: var(--card);
  box-shadow: 0 0 6px var(--card);
}

.zombies__card--synergy {
  border-width: 3px;
}

.zombies__card--gun {
  --card: var(--z-gold);
}

.zombies__card--last {
  --card: var(--z-green);
}

.zombies__gun-stats {
  display: grid;
  grid-template-columns: auto auto;
  gap: 4px 8px;
  width: 100%;
  margin-top: auto;
  font-size: 6px;
  text-align: left;
}

.zombies__gun-stats span {
  opacity: 0.6;
}

.zombies__gun-stats b {
  color: var(--card);
  font-weight: normal;
  text-align: right;
}

/* ---------- Build-Übersicht ---------- */
.zombies__build {
  width: min(560px, 100%);
  padding: 10px 12px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  background: rgba(0, 0, 0, 0.35);
  font-size: 7px;
}

.zombies__build-head {
  margin-bottom: 8px;
  color: var(--z-gold);
  text-align: center;
}

.zombies__build-empty {
  opacity: 0.6;
  text-align: center;
}

.zombies__build-trees {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 6px 10px;
}

.zombies__build-tree {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--card);
}

.zombies__build-name {
  flex: 1;
  white-space: nowrap;
}

.zombies__build-nodes {
  display: flex;
  gap: 3px;
}

.zombies__build-nodes i {
  display: grid;
  place-items: center;
  width: 10px;
  height: 10px;
  border: 1px solid var(--card);
  font-size: 5px;
  font-style: normal;
  color: #120a24;
}

.zombies__build-nodes i.on {
  background: var(--card);
}

.zombies__build-line {
  margin-top: 8px;
  line-height: 1.7;
}

.zombies__build-line--syn {
  color: #ff4d5a;
}

.zombies__build-line--relic {
  color: var(--z-pink);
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
  width: clamp(132px, 17vw, 176px);
  min-height: 200px;
  padding: 26px 10px 16px;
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

.zombies__card:nth-child(4) {
  animation-delay: 0.18s;
}

.zombies__card:nth-child(5) {
  animation-delay: 0.24s;
}

.zombies__card:hover,
.zombies__card:focus-visible {
  transform: translateY(-4px);
  box-shadow:
    0 0 24px color-mix(in srgb, var(--card) 70%, transparent),
    inset 0 0 22px color-mix(in srgb, var(--card) 25%, transparent);
  outline: none;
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

/* ---------- Touch-Steuerung ---------- */
.zombies__touch {
  position: absolute;
  inset: 0;
  touch-action: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

.zombies__stick {
  position: absolute;
  width: 112px;
  height: 112px;
  margin: -56px 0 0 -56px;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-radius: 50%;
  background: rgba(10, 4, 24, 0.25);
  pointer-events: none;
}

.zombies__stick--aim {
  border-color: color-mix(in srgb, var(--z-pink) 60%, transparent);
}

.zombies__stick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 48px;
  height: 48px;
  margin: -24px 0 0 -24px;
  border-radius: 50%;
  background: rgba(182, 255, 58, 0.55);
  box-shadow: 0 0 14px rgba(182, 255, 58, 0.6);
}

.zombies__stick--aim .zombies__stick-knob {
  background: color-mix(in srgb, var(--z-pink) 60%, transparent);
  box-shadow: 0 0 14px var(--z-pink);
}

.zombies__stick-hint {
  position: absolute;
  bottom: 18%;
  width: 92px;
  height: 92px;
  margin-left: -46px;
  display: grid;
  place-items: center;
  border: 2px dashed rgba(255, 255, 255, 0.18);
  border-radius: 50%;
  font-size: 7px;
  line-height: 1.8;
  text-align: center;
  color: rgba(255, 255, 255, 0.4);
  pointer-events: none;
}

.zombies__stick-hint--move {
  left: 15%;
}

.zombies__stick-hint--aim {
  left: 85%;
}

.zombies__touch-buttons {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.zombies__tbtn {
  position: relative;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-radius: 50%;
  background: rgba(10, 4, 24, 0.55);
  color: #fff;
  font-family: var(--z-font);
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}

.zombies__tbtn:active {
  background: rgba(182, 255, 58, 0.35);
}

.zombies__tbtn small {
  position: absolute;
  right: -2px;
  bottom: -2px;
  min-width: 18px;
  padding: 2px;
  border-radius: 9px;
  background: var(--z-gold);
  color: #120a24;
  font-size: 7px;
}

.zombies__tbtn--small {
  align-self: center;
  width: 40px;
  height: 40px;
}

/* ---------- Kleine Bildschirme (Handy quer und hoch) ---------- */
@media (max-width: 760px), (max-height: 520px) {
  .zombies__overlay {
    justify-content: safe center;
    gap: 10px;
    padding: 12px 8px;
  }

  .zombies__choice-sub {
    font-size: 7px;
  }

  .zombies__cards {
    gap: 8px;
  }

  .zombies__card {
    width: clamp(104px, 30vw, 150px);
    min-height: 0;
    gap: 6px;
    padding: 20px 6px 10px;
  }

  .zombies__card-title {
    font-size: 8px;
  }

  .zombies__card-text {
    font-size: 6px;
  }

  .zombies__gun-stats {
    font-size: 6px;
  }

  .zombies__status {
    top: 8px;
    left: 8px;
    gap: 5px;
  }

  .zombies__weapons {
    bottom: 6px;
    transform: translateX(-50%) scale(0.8);
    transform-origin: bottom center;
  }

  .zombies__help {
    bottom: 64px;
    font-size: 6px;
  }
}

/* Handy quer: alle sieben Waffen in einer Reihe, Karten ohne Leerraum */
@media (max-height: 520px) {
  .zombies__choice-title {
    font-size: 18px;
  }

  .zombies__cards {
    flex-wrap: nowrap;
    gap: 6px;
    max-width: 100%;
  }

  .zombies__card {
    flex: 1 1 0;
    min-width: 0;
    width: auto;
    max-width: 150px;
    padding: 18px 5px 8px;
  }

  .zombies__card--gun .zombies__card-text {
    display: none;
  }

  .zombies__card-tag {
    font-size: 5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .zombies * {
    animation: none !important;
  }
}
</style>
