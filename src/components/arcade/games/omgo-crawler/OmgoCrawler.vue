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

  Itemsystem (nach dem Vorbild von The Binding of Isaac, Konzept: docs/crawler-itemsystem.md): items.js (Daten, Pools,
  Werte, Freischaltungen – Node-testbar), itemsys.js (Sockel, Sonderräume, Pakte, Effekte im Spiel).

  Steuerung: Klick fängt die Maus, WASD laufen, Maus zielt, Linksklick schlägt/schießt, Leertaste/Shift/
  Rechtsklick blockt (rechtzeitig: Parade), Leertaste weicht aus, R trinkt die Blutphiole (mit Schusswaffe:
  nachladen), 1–3/Mausrad wechselt die Waffe, E aktives Item, Q Ampulle, TAB (halten) Items und Werte, P/ESC pausiert.
  Kampfsystem (Souls-Stil): combat.js, Plan in docs/crawler-kampfsystem.md.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMusicDuck } from '../../core/menuMusic.js'
import { progressStorage } from '../../core/account.js'
import { useArcadeStore } from '../../../../stores/arcade.js'
import '../../core/fonts.js'
import { BEST_FLOOR_KEY, BEST_KEY, DISCOVERED_KEY, GAME_ID, runCredits } from './config.js'
import { createGame } from './engine.js'
import { ITEMS, newlyUnlocked, unlockedItems } from './items.js'
import { CRAWLER_GAME, equippedMelee } from './meta.js'
import { clientId, downloadRuns, flushRuns, storeRun } from './runlog-store.js'
import CrawlerArmory from './ui/CrawlerArmory.vue'
import CrawlerCollection from './ui/CrawlerCollection.vue'
import ItemBadge from './ui/ItemBadge.vue'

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

// ---------- Itemsystem: Freischaltungen und Sammlung ----------
const crawlerStats = () => ({ ...arcade.gameStats(GAME_ID) })
const readDiscovered = () => {
  try {
    const list = JSON.parse(progressStorage.getItem(DISCOVERED_KEY) || '[]')
    return Array.isArray(list) ? list.filter((id) => ITEMS[id]) : []
  } catch {
    return []
  }
}
const discovered = ref(readDiscovered())
function onDiscover(id) {
  if (discovered.value.includes(id)) return
  discovered.value = [...discovered.value, id]
  try {
    progressStorage.setItem(DISCOVERED_KEY, JSON.stringify(discovered.value))
  } catch {
    // ohne Speicher gilt die Sammlung nur für diese Sitzung
  }
}
const collection = ref(false)
const isDev = import.meta.env.DEV
const discoveredCount = computed(() => discovered.value.filter((id) => id !== 'trockenfleisch').length)

function onGameOver(r) {
  const prevBest = readNumber(BEST_KEY)
  const prevFloor = readNumber(BEST_FLOOR_KEY)
  const newBest = r.score > prevBest
  if (newBest) writeNumber(BEST_KEY, r.score)
  if (r.floor > prevFloor) writeNumber(BEST_FLOOR_KEY, r.floor)
  const credits = runCredits(r)
  let unlocked = []
  try {
    const before = crawlerStats()
    if (credits > 0) arcade.earnCredits(credits, { gameId: GAME_ID, reason: 'crawler:run' })
    arcade.recordSession(GAME_ID, {
      add: { runs: 1, kills: r.kills, severs: r.severs, decaps: r.decaps, explodes: r.explodes, bossKills: r.bossKills, pacts: r.pacts, secrets: r.secrets, transforms: r.transforms },
      max: { bestScore: r.score, bestFloor: r.floor },
      history: { score: r.score, floor: r.floor, kills: r.kills },
    })
    unlocked = newlyUnlocked(before, crawlerStats())
  } catch {
    // Statistik ist Beiwerk – das Spiel läuft weiter
  }
  document.exitPointerLock?.()
  return { credits, newBest, best: Math.max(prevBest, r.score), bestFloor: Math.max(prevFloor, r.floor), unlocked: unlocked.length }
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
  if (collection.value) return
  if (mode === 'title' || mode === 'paused') return begin()
  if (mode === 'dead') return
  if (!locked.value) lockPointer()
  if (event.button === 2) return game?.setGuard(true)
  if (event.button !== 0) return
  game?.setFiring(true)
}

function onPointerUp(event) {
  if (event.button === 0) game?.setFiring(false)
  if (event.button === 2) game?.setGuard(false)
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

// TAB gehalten: Items und Werte
const overview = ref(false)
const inv = computed(() => hud.value?.inv ?? null)
const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })
const statRows = computed(() => {
  const s = hud.value?.stats
  if (!s) return []
  return [
    ['SCHADEN', fmt(s.damage)],
    ['SCHLAGTEMPO', fmt(s.speed, 2)],
    ['REICHWEITE', `${fmt(s.range, 1)} M`],
    ['WUCHT', fmt(s.weight, 2)],
    ['DURCHSCHLAG', fmt(s.cleave)],
    ['LAUFTEMPO', fmt(s.move, 1)],
    ['GLÜCK', fmt(s.luck, 1)],
    ['LEBENSRAUB', fmt(s.lifesteal)],
  ]
})

const MOVE = new Set(['ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function onKeyDown(event) {
  if (MOVE.has(event.code)) {
    event.preventDefault()
    game?.setKey(event.code, true)
    return
  }
  const mode = hud.value?.mode
  if (/^Digit[1-3]$/.test(event.code)) game?.selectSlot(Number(event.code.slice(5)))
  else if (event.code === 'KeyE' && !event.repeat) game?.useActive()
  else if (event.code === 'KeyQ' && !event.repeat) game?.useAmpulle()
  else if (event.code === 'Tab') {
    event.preventDefault()
    overview.value = true
  } else if (event.code === 'KeyP') game?.togglePause()
  else if (event.code === 'Space') {
    event.preventDefault()
    if (mode === 'play' && !event.repeat) game?.dodge()
  } else if (['ControlLeft', 'ControlRight', 'KeyC'].includes(event.code)) {
    event.preventDefault()
    if (!event.repeat) game?.slide()
  } else if (event.code === 'KeyF' && !event.repeat) game?.toggleLight()
  else if (event.code === 'KeyR' && mode === 'play' && !event.repeat) game?.reload()
  else if (event.code === 'Enter' || (event.code === 'KeyR' && mode === 'dead')) {
    if (mode !== 'play' && !armory.value && !collection.value) begin()
  }
}

function onKeyUp(event) {
  if (MOVE.has(event.code)) game?.setKey(event.code, false)
  if (event.code === 'Tab') overview.value = false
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
  overview.value = false
  game?.setGuard(false)
  game?.pause()
}

onMounted(() => {
  game = createGame(canvasRef.value, {
    onLoading: (p) => (loading.value = p),
    onHud: (v) => (hud.value = v),
    onGameOver,
    onDiscover,
    // Spielanalyse: anonymes Protokoll je Run (telemetry.js), Auswertung mit npm run crawler:report
    onRunLog: storeRun,
    getClientId: clientId,
    getLoadout: () => equippedMelee(arcade),
    getUnlocked: () => unlockedItems(crawlerStats()),
    best: { score: readNumber(BEST_KEY), floor: readNumber(BEST_FLOOR_KEY) },
  })
  flushRuns()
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
      <!-- Parier-Marker (engine.js updateParryMark): Ring läuft bis zum Treffer zusammen, gold = jetzt parieren -->
      <div v-if="playing" class="crawler__pm"><i class="ring" /><i class="core" /><span class="arrow" /><b class="txt" /></div>
      <div v-if="playing && hud?.charge > 0" class="crawler__charge" :class="{ full: hud.charge >= 1 }"><i :style="{ width: `${hud.charge * 100}%` }" /></div>
      <div class="crawler__hurt" :style="hurtStyle" />
      <div v-if="hurtArrow && playing" class="crawler__hurt-dir" :style="hurtArrow"><span /></div>
      <div v-if="hud?.fade" class="crawler__fade" :style="{ opacity: hud.fade }" />
      <div v-if="playing && inv?.slowWorld" class="crawler__clot" />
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
        <!-- gesammelte Items -->
        <div v-if="inv?.items.length && hud.mode !== 'title'" class="crawler__items">
          <ItemBadge v-for="(it, i) in inv.items" :key="`${it.id}-${i}`" :icon="it.icon" :name="it.name" :size="20" />
        </div>
      </div>

      <!-- Oben Mitte: Boss -->
      <div v-if="hud.boss && playing" class="crawler__boss">
        <div class="crawler__boss-name">{{ hud.boss.name }}</div>
        <div class="crawler__boss-bar"><div :style="{ width: `${hud.boss.hp * 100}%` }" /></div>
        <div v-if="hud.boss.posture != null" class="crawler__posture" :class="{ broken: hud.boss.broken }"><i :style="{ width: `${(1 - hud.boss.posture) * 50}%` }" /><i class="r" :style="{ width: `${(1 - hud.boss.posture) * 50}%` }" /></div>
        <div v-if="hud.boss.guardMax" class="crawler__guard" :class="{ down: !hud.boss.guardUp }"><i v-for="n in hud.boss.guardMax" :key="n" :class="{ on: n <= hud.boss.guard }" /></div>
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

      <!-- Item aufgehoben: Name, Kurztext und was es genau macht -->
      <div v-if="inv?.banner && playing" :key="inv.banner.id" class="crawler__banner" :class="{ big: inv.banner.big }">
        <div class="crawler__banner-title">{{ inv.banner.title }}</div>
        <div v-if="inv.banner.text" class="crawler__banner-text">{{ inv.banner.text }}</div>
        <div v-if="inv.banner.desc" class="crawler__banner-desc">{{ inv.banner.desc }}</div>
      </div>
      <!-- Gegner unter dem Fadenkreuz: Leben und Haltung -->
      <div v-if="hud.target && playing" class="crawler__target">
        <div class="crawler__target-name">{{ hud.target.name }}</div>
        <div class="crawler__target-hp"><i :style="{ width: `${hud.target.hp * 100}%` }" /></div>
        <div class="crawler__posture small" :class="{ broken: hud.target.broken }"><i :style="{ width: `${(1 - hud.target.posture) * 50}%` }" /><i class="r" :style="{ width: `${(1 - hud.target.posture) * 50}%` }" /></div>
        <div v-if="hud.target.guardMax" class="crawler__guard" :class="{ down: !hud.target.guardUp }"><i v-for="n in hud.target.guardMax" :key="n" :class="{ on: n <= hud.target.guard }" /></div>
      </div>
      <div v-if="inv?.prompt && playing" class="crawler__prompt">
        <div>{{ inv.prompt.text }}</div>
        <div v-if="inv.prompt.desc" class="crawler__prompt-desc">{{ inv.prompt.desc }}</div>
      </div>

      <!-- Unten links: Leben -->
      <div v-if="hud.mode !== 'title'" class="crawler__health" :class="{ 'crawler__health--low': hpRatio < 0.3 }">
        <div v-if="inv" class="crawler__purse">
          <span class="crawler__teeth">ZÄHNE {{ inv.teeth }}</span>
          <span class="crawler__keys">SCHLÜSSEL {{ inv.keys }}</span>
        </div>
        <div class="crawler__hp-num">{{ hud.hp }}<small v-if="hud.armor"> +{{ hud.armor }}</small></div>
        <div class="crawler__hp-bar" :style="{ width: `calc(clamp(120px, 20vw, 200px) * ${Math.min(2.2, Math.max(0.3, hud.maxHp / 100))})` }">
          <div :style="{ width: `${hpRatio * 100}%` }" />
          <span v-if="hud.armor" class="crawler__armor" :style="{ width: `${Math.min(100, (hud.armor / hud.maxHp) * 100)}%` }" />
        </div>
        <div class="crawler__stamina" :class="{ low: !hud.dashReady }"><div :style="{ width: `${(hud.stamina ?? 1) * 100}%` }" /></div>
        <div class="crawler__flask" :class="{ drinking: hud.flask?.drinking }" title="Blutphiole (R)">
          <span class="crawler__key">R</span>
          <i v-for="n in hud.flask?.max ?? 0" :key="n" :class="{ on: n <= hud.flask.charges }" />
          <b v-if="hud.flask && hud.flask.charges < hud.flask.max" :style="{ width: `${hud.flask.fill * 100}%` }" />
        </div>
        <div class="crawler__dash" :class="{ on: hud.movement === 'BLOCK', bad: hud.stunned }">{{ hud.movement }}</div>
      </div>

      <!-- Unten Mitte: aktives Item (E), Talisman, Ampullen (Q) -->
      <div v-if="inv && hud.mode !== 'title'" class="crawler__gear">
        <div class="crawler__gear-slot" :class="{ ready: inv.active && inv.active.charge >= inv.active.max }">
          <span class="crawler__key">E</span>
          <ItemBadge v-if="inv.active" :icon="inv.active.icon" :name="inv.active.name" :size="30" />
          <span v-else class="crawler__gear-empty" />
          <div v-if="inv.active" class="crawler__charge-pips">
            <i v-for="n in inv.active.max" :key="n" :class="{ on: n <= inv.active.charge }" />
          </div>
        </div>
        <div class="crawler__gear-slot">
          <ItemBadge v-if="inv.talisman" :icon="inv.talisman.icon" :name="inv.talisman.name" :size="24" />
          <span v-else class="crawler__gear-empty crawler__gear-empty--small" />
        </div>
        <div class="crawler__gear-slot">
          <span class="crawler__key">Q</span>
          <span v-for="(a, i) in inv.ampullen" :key="i" class="crawler__ampulle" :style="{ '--ac': a.color }" :title="a.name ?? '?'" />
          <span v-if="!inv.ampullen.length" class="crawler__gear-empty crawler__gear-empty--small" />
        </div>
      </div>

      <!-- TAB: Übersicht -->
      <div v-if="overview && inv && playing" class="crawler__overview">
        <div class="crawler__ov-col">
          <div class="crawler__ov-title">GEGENSTÄNDE</div>
          <div v-if="!inv.items.length && !inv.active && !inv.talisman" class="crawler__ov-empty">Noch nichts gefunden.</div>
          <div v-if="inv.active" class="crawler__ov-item">
            <ItemBadge :icon="inv.active.icon" :name="inv.active.name" :size="26" />
            <div><b>{{ inv.active.name }}</b> <em>E</em><span>{{ inv.active.desc }}</span></div>
          </div>
          <div v-if="inv.talisman" class="crawler__ov-item">
            <ItemBadge :icon="inv.talisman.icon" :name="inv.talisman.name" :size="26" />
            <div><b>{{ inv.talisman.name }}</b><span>{{ inv.talisman.desc }}</span></div>
          </div>
          <div v-for="(it, i) in inv.items" :key="`${it.id}-${i}`" class="crawler__ov-item">
            <ItemBadge :icon="it.icon" :name="it.name" :size="26" />
            <div><b>{{ it.name }}</b><span>{{ it.desc }}</span></div>
          </div>
          <div v-for="s in inv.sets" :key="s.name" class="crawler__ov-set">WANDLUNG: {{ s.name }}<span>{{ s.desc }}</span></div>
        </div>
        <div class="crawler__ov-col crawler__ov-col--stats">
          <div class="crawler__ov-title">WERTE</div>
          <div v-for="[k, v] in statRows" :key="k" class="crawler__ov-stat"><span>{{ k }}</span><b>{{ v }}</b></div>
          <div class="crawler__ov-stat"><span>MAX-LEBEN</span><b>{{ hud.maxHp }}</b></div>
          <div v-for="(a, i) in inv.ampullen" :key="i" class="crawler__ov-stat">
            <span><i class="crawler__ampulle" :style="{ '--ac': a.color }" /> {{ a.name ?? 'AMPULLE' }}</span><b>{{ a.desc ?? '???' }}</b>
          </div>
        </div>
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
      <CrawlerCollection v-else-if="collection && (hud.mode === 'title' || hud.mode === 'dead')" :discovered="discovered" @close="collection = false" />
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
          <div><b>RECHTSKLICK</b> blocken · rechtzeitig: <b>parieren</b></div>
          <div><b>LEERTASTE</b> ausweichen · <b>R</b> Blutphiole / nachladen</div>
          <div><b>F</b> Taschenlampe</div>
          <div><b>1 2 3 / RAD</b> Nahkampf · Schrotflinte · Nagler</div>
          <div><b>E</b> aktives Item · <b>Q</b> Ampulle</div>
          <div><b>TAB</b> Items &amp; Werte · <b>ESC</b> Pause</div>
        </div>
        <p class="crawler__hint">Munition ist selten – das Verlies gehört dem Nahkampf. Was die Sockel dir geben, musst du selbst herausfinden.</p>
        <div class="crawler__armory-row" @pointerdown.stop>
          <button class="crawler__menu-btn" @click="armory = 'loadout'">LOADOUT · {{ meleeName.toUpperCase() }}</button>
          <button class="crawler__menu-btn crawler__menu-btn--gold" @click="armory = 'cases'">KISTEN · {{ credits }} CREDITS</button>
          <button class="crawler__menu-btn" @click="collection = true">SAMMLUNG · {{ discoveredCount }}</button>
        </div>
        <div class="crawler__start">KLICKEN ZUM STARTEN</div>
        <div v-if="hud.best" class="crawler__record">REKORD {{ pad(hud.best) }} · EBENE {{ hud.bestFloor }}</div>
        <button v-if="isDev" class="crawler__dev-link" @pointerdown.stop @click="downloadRuns">SPIELDATEN EXPORTIEREN (JSON)</button>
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
          <div><span>GEGENSTÄNDE</span><b>{{ (inv?.items.length ?? 0) + (inv?.active ? 1 : 0) + (inv?.talisman ? 1 : 0) }}</b></div>
          <div><span>ZEIT</span><b>{{ clock(hud.time) }}</b></div>
          <div class="crawler__stats-total"><span>PUNKTE</span><b>{{ hud.score }}</b></div>
        </div>
        <div v-if="hud.result?.newBest" class="crawler__newbest">NEUER REKORD!</div>
        <div v-if="hud.result?.credits" class="crawler__credits">+{{ hud.result.credits }} CREDITS</div>
        <div v-if="hud.result?.unlocked" class="crawler__unlocked">IM KELLER REGT SICH ETWAS · {{ hud.result.unlocked }} {{ hud.result.unlocked === 1 ? 'NEUES ITEM' : 'NEUE ITEMS' }}</div>
        <div class="crawler__buttons">
          <v-btn class="crawler__btn" variant="flat" color="#c4161c" @click="begin">Nochmal (R)</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="#ffd84a" @click="armory = 'cases'">Kisten · {{ credits }}</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="white" @click="armory = 'loadout'">Loadout</v-btn>
          <v-btn class="crawler__btn" variant="outlined" color="white" @click="collection = true">Sammlung</v-btn>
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
  /* folgt dem echten Ziel (die Brustkamera hängt beim Umsehen etwas nach) */
  transform: translate(var(--aim-x, 0px), var(--aim-y, 0px));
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

/* Parier-Marker: gesteuert über --pm-on, --pm-k (0 → 1 bis zum Treffer), --pm-win (im Fenster), --pm-ang,
   Art über data-pm am Stage-Element: parry (gold), block (weiß), danger (rot, ausweichen) */
.crawler__pm {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  transform: translate(var(--aim-x, 0px), var(--aim-y, 0px));
  opacity: var(--pm-on, 0);
  pointer-events: none;
  --pm-col: #f0f0f0;
}
.crawler__stage[data-pm='parry'] .crawler__pm {
  --pm-col: #ffd84a;
}
.crawler__stage[data-pm='danger'] .crawler__pm {
  --pm-col: #ff2a2a;
}
.crawler__pm .ring {
  position: absolute;
  left: 0;
  top: 0;
  width: calc(22px + (1 - var(--pm-k, 0)) * 110px);
  height: calc(22px + (1 - var(--pm-k, 0)) * 110px);
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: calc(2px + var(--pm-win, 0) * 3px) solid var(--pm-col);
  opacity: calc(0.35 + var(--pm-k, 0) * 0.65);
  box-shadow: 0 0 calc(var(--pm-win, 0) * 18px) var(--pm-col);
}
.crawler__pm .core {
  position: absolute;
  left: 0;
  top: 0;
  width: 14px;
  height: 14px;
  transform: translate(-50%, -50%) rotate(45deg) scale(calc(0.4 + var(--pm-win, 0) * 0.8));
  background: var(--pm-col);
  opacity: var(--pm-win, 0);
  box-shadow: 0 0 14px var(--pm-col);
}
.crawler__pm .arrow {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform: rotate(var(--pm-ang, 0rad));
}
.crawler__pm .arrow::before {
  content: '';
  position: absolute;
  left: -9px;
  top: -86px;
  width: 18px;
  height: 11px;
  background: var(--pm-col);
  clip-path: polygon(0 100%, 50% 0, 100% 100%);
  opacity: 0.9;
}
.crawler__pm .txt {
  position: absolute;
  left: 0;
  top: 40px;
  transform: translateX(-50%);
  font-size: 9px;
  font-weight: normal;
  white-space: nowrap;
  color: var(--pm-col);
  text-shadow: 2px 2px 0 #000;
}
.crawler__stage[data-pm='danger'] .crawler__pm .txt::after {
  content: 'AUSWEICHEN';
}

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
/* ---------- Kampf: Ausdauer, Blutphiole, Haltung, Ziel ---------- */
.crawler__stamina {
  margin-top: 4px;
  width: clamp(120px, 20vw, 200px);
  height: 5px;
  border: 1px solid rgba(255, 255, 255, 0.5);
  background: rgba(0, 0, 0, 0.6);
}
.crawler__stamina div {
  height: 100%;
  background: linear-gradient(#d8f07a, #6a9a1a);
}
.crawler__stamina.low div {
  background: linear-gradient(#f0c05a, #9a5a1a);
}
.crawler__flask {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  padding-left: 18px;
}
.crawler__flask .crawler__key {
  top: -1px;
  left: 0;
}
.crawler__flask i {
  width: 10px;
  height: 16px;
  border-radius: 3px 3px 5px 5px;
  border: 2px solid rgba(255, 120, 120, 0.6);
  background: rgba(0, 0, 0, 0.5);
}
.crawler__flask i.on {
  background: linear-gradient(#ff4a5a, #8a0a14);
  box-shadow: 0 0 6px #ff2a3a;
}
.crawler__flask b {
  height: 3px;
  max-width: 34px;
  background: #ff4a5a;
  align-self: flex-end;
}
.crawler__flask.drinking i.on {
  animation: blink 0.3s steps(2) infinite;
}
.crawler__posture {
  display: flex;
  justify-content: center;
  margin-top: 4px;
  height: 5px;
  background: rgba(0, 0, 0, 0.5);
}
.crawler__posture i {
  display: block;
  height: 100%;
  background: linear-gradient(#ffd84a, #c88a1a);
}
/* Deckungspunkte der Gegner (combat.js GUARD): hell = Punkt da, gedimmt = Deckung gerade unten (offen) */
.crawler__guard {
  display: flex;
  justify-content: center;
  gap: 4px;
  margin-top: 4px;
}
.crawler__guard i {
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
  border: 1px solid rgba(220, 220, 220, 0.7);
  background: transparent;
}
.crawler__guard i.on {
  background: #e8e4d8;
}
.crawler__guard.down i {
  opacity: 0.35;
}
.crawler__posture.small {
  height: 3px;
}
.crawler__posture.broken i {
  background: #fff;
  animation: blink 0.25s steps(2) infinite;
}
.crawler__target {
  position: absolute;
  left: 50%;
  top: calc(50% - 74px);
  transform: translateX(-50%);
  width: 130px;
  pointer-events: none;
  text-align: center;
  text-shadow: 2px 2px 0 #000;
}
.crawler__target-name {
  font-size: 7px;
  color: #d8c8c8;
  margin-bottom: 3px;
}
.crawler__target-hp {
  height: 4px;
  border: 1px solid rgba(255, 255, 255, 0.5);
  background: rgba(0, 0, 0, 0.5);
}
.crawler__target-hp i {
  display: block;
  height: 100%;
  background: #c4161c;
}
.crawler__dash.bad {
  color: var(--c-red);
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

/* ---------- Itemsystem ---------- */
.crawler__banner,
.crawler__prompt,
.crawler__gear,
.crawler__overview {
  position: absolute;
  pointer-events: none;
  text-shadow: 2px 2px 0 #000;
}
.crawler__banner {
  top: 30%;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  animation: banner 0.45s steps(5);
}
.crawler__banner-title {
  font-size: clamp(14px, 2.4vw, 26px);
  color: #fff;
  letter-spacing: 1px;
  text-shadow:
    2px 0 0 #ff1a3a,
    -2px 0 0 #2ad8ff,
    3px 3px 0 #000;
}
.crawler__banner.big .crawler__banner-title {
  font-size: clamp(18px, 3.4vw, 38px);
  color: #ff3a2a;
}
.crawler__banner-text {
  margin-top: 10px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: clamp(13px, 1.5vw, 18px);
  color: #e8d0d0;
}
.crawler__prompt {
  top: calc(50% + 46px);
  left: 50%;
  transform: translateX(-50%);
  max-width: min(70vw, 520px);
  font-size: 9px;
  color: #f0e0c0;
  text-align: center;
  padding: 7px 12px;
  background: rgba(0, 0, 0, 0.55);
}
.crawler__prompt-desc {
  margin-top: 6px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 13px;
  color: #fff;
  text-shadow: 1px 1px 0 #000;
}
.crawler__banner-desc {
  margin: 8px auto 0;
  max-width: min(70vw, 560px);
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: clamp(13px, 1.4vw, 17px);
  color: #ffd84a;
}
.crawler__items {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: min(40vw, 280px);
}
.crawler__purse {
  display: flex;
  gap: 12px;
  margin-bottom: 8px;
  font-size: 8px;
}
.crawler__teeth {
  color: #f0e8d8;
}
.crawler__keys {
  color: var(--c-gold);
}
.crawler__hp-num small {
  font-size: 12px;
  color: #8ac8ff;
}
.crawler__hp-bar {
  position: relative;
  max-width: 44vw;
}
.crawler__armor {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  background: linear-gradient(#bfe4ff, #3a7acc);
  opacity: 0.85;
}
.crawler__gear {
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  display: flex;
  align-items: flex-end;
  gap: 10px;
}
.crawler__gear-slot {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 8px;
  min-height: 44px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  background: rgba(0, 0, 0, 0.45);
}
.crawler__gear-slot.ready {
  border-color: #ff3a2a;
  box-shadow: 0 0 12px rgba(255, 40, 30, 0.6);
}
.crawler__key {
  position: absolute;
  top: -9px;
  left: -6px;
  font-size: 8px;
  padding: 2px 4px;
  background: #000;
  color: var(--c-gold);
  border: 1px solid var(--c-gold);
}
.crawler__gear-empty {
  width: 30px;
  height: 30px;
  border: 2px dashed rgba(255, 255, 255, 0.15);
}
.crawler__gear-empty--small {
  width: 22px;
  height: 22px;
}
.crawler__charge-pips {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
}
.crawler__charge-pips i {
  width: 6px;
  height: 4px;
  background: rgba(255, 255, 255, 0.15);
}
.crawler__charge-pips i.on {
  background: #ff2a2a;
  box-shadow: 0 0 4px #ff2a2a;
}
.crawler__ampulle {
  display: inline-block;
  width: 10px;
  height: 22px;
  border-radius: 5px;
  border: 2px solid rgba(255, 255, 255, 0.7);
  background: var(--ac);
  box-shadow: 0 0 6px var(--ac);
  vertical-align: middle;
}
.crawler__overview {
  z-index: 4;
  inset: 9% 8% 16%;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(200px, 1fr);
  gap: 22px;
  padding: 18px 22px;
  background: rgba(8, 2, 4, 0.86);
  border: 2px solid #5a2a2e;
  overflow: hidden;
}
.crawler__ov-col {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  align-content: start;
  gap: 8px 14px;
  min-height: 0;
  overflow: hidden;
}
.crawler__ov-col--stats {
  grid-template-columns: 1fr;
}
.crawler__ov-title,
.crawler__ov-empty,
.crawler__ov-set {
  grid-column: 1 / -1;
}
.crawler__ov-title {
  font-size: 10px;
  color: var(--c-gold);
  margin-bottom: 4px;
}
.crawler__ov-empty {
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 13px;
  color: #a08888;
}
.crawler__ov-item {
  display: flex;
  align-items: center;
  gap: 10px;
}
.crawler__ov-item b {
  font-weight: normal;
  font-size: 8px;
  color: #fff;
}
.crawler__ov-item em {
  font-style: normal;
  font-size: 7px;
  color: var(--c-gold);
}
.crawler__ov-item span {
  display: block;
  margin-top: 4px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 12px;
  color: #ff9a8a;
  text-shadow: none;
}
.crawler__ov-set {
  margin-top: 6px;
  font-size: 8px;
  color: #ff3a2a;
}
.crawler__ov-set span {
  display: block;
  margin-top: 4px;
  font-family: 'Arcade Sans', system-ui, sans-serif;
  font-size: 12px;
  color: #ff9a8a;
  text-shadow: none;
}
.crawler__ov-stat {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 8px;
  color: #c8b8b8;
}
.crawler__ov-stat b {
  font-weight: normal;
  color: #fff;
}
.crawler__clot {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at center, transparent 45%, rgba(90, 0, 40, 0.35) 100%);
  mix-blend-mode: multiply;
}
.crawler__dev-link {
  font-family: var(--c-font);
  font-size: 7px;
  color: #806868;
  background: none;
  border: none;
  cursor: pointer;
  text-decoration: underline;
}
.crawler__unlocked {
  font-size: 9px;
  color: #ff8a3a;
  animation: blink 0.9s steps(2) infinite;
}
@keyframes banner {
  from {
    opacity: 0;
    transform: translateX(-50%) scale(1.5);
    filter: blur(2px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) scale(1);
  }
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
