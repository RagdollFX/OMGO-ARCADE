<!--
  OMGO ARCADE: Handy in der Hand, das vor den Automaten gehalten wird. Apps: Freunde (Freundesliste, Chat, Anrufe,
  Einladungen) und Musik (Hintergrundmusik, MusicApp.vue).

  Bild: hand-phone.webp (1024 × 1536 px, Hintergrund und Display durchsichtig). Der Bildschirm liegt HINTER dem Bild,
  genau im durchsichtigen Display-Ausschnitt (x 287–769, y 133–1115 px) – wie der Bildschirm im Automaten-Rahmen.
  Neues Bild: Datei tauschen und die --screen-*-Werte unten anpassen (Anteile der Bildgröße).

  Der Inhalt des Displays wird für eine feste Breite (SCREEN_WIDTH px) gebaut und auf die echte Größe skaliert,
  damit er bei jeder Fenstergröße gleich aussieht.

  Animation (gsap): Hand kommt von unten rechts ins Bild und hält das Handy hoch, das Display schaltet sich ein;
  danach schwankt die Hand leicht. Beim Wegstecken umgekehrt. Esc oder Klick neben das Handy steckt es weg.
-->
<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import gsap from 'gsap'
import handPhone from './hand-phone.webp'
import FriendsApp from './FriendsApp.vue'
import MusicApp from './MusicApp.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  app: { type: String, default: 'friends' }, // friends | music
})
const emit = defineEmits(['close', 'launch'])

const SCREEN_WIDTH = 360

const visible = ref(false) // im DOM (auch während der Animation zum Wegstecken)
const rigRef = ref(null)
const swayRef = ref(null)
const screenRef = ref(null)
const glassRef = ref(null)
const backdropRef = ref(null)
const screenBox = ref({ width: 0, height: 0 })
let observer = null
let timeline = null
let sway = null

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const stageStyle = computed(() => {
  const { width, height } = screenBox.value
  if (!width) return { visibility: 'hidden' }
  const scale = width / SCREEN_WIDTH
  return { width: `${SCREEN_WIDTH}px`, height: `${height / scale}px`, transform: `scale(${scale})` }
})

function stopAnimations() {
  timeline?.kill()
  sway?.kill()
  timeline = sway = null
}

async function raise() {
  stopAnimations()
  visible.value = true
  await nextTick()
  observeScreen()
  const rig = rigRef.value
  if (!rig) return
  if (reducedMotion()) {
    gsap.set([rig, glassRef.value], { clearProps: 'all' })
    timeline = gsap.timeline().fromTo([backdropRef.value, rig], { opacity: 0 }, { opacity: 1, duration: 0.2 })
    return
  }
  timeline = gsap
    .timeline()
    .fromTo(backdropRef.value, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power1.out' }, 0)
    .fromTo(
      rig,
      { yPercent: 70, xPercent: 22, rotation: 16, opacity: 1 },
      { yPercent: 0, xPercent: 0, rotation: -3, duration: 0.7, ease: 'back.out(1.3)' },
      0,
    )
    // Display schaltet sich ein: kurzer heller Strich, der aufgeht
    .fromTo(
      glassRef.value,
      { opacity: 0, scaleY: 0.012, scaleX: 0.6, filter: 'brightness(3)' },
      { opacity: 1, scaleX: 1, duration: 0.14, ease: 'power2.out' },
      0.42,
    )
    .to(glassRef.value, { scaleY: 1, duration: 0.26, ease: 'expo.out' }, 0.56)
    .to(glassRef.value, { filter: 'brightness(1)', duration: 0.35, ease: 'power1.out' }, 0.62)
    .add(() => {
      sway = gsap
        .timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } })
        .to(swayRef.value, { y: 7, rotation: 0.8, duration: 2.6 })
    })
}

function lower() {
  stopAnimations()
  const rig = rigRef.value
  if (!rig) {
    visible.value = false
    return
  }
  const done = () => {
    visible.value = false
    observer?.disconnect()
  }
  if (reducedMotion()) {
    timeline = gsap.timeline({ onComplete: done }).to([backdropRef.value, rig], { opacity: 0, duration: 0.15 })
    return
  }
  timeline = gsap
    .timeline({ onComplete: done })
    // Display aus (zieht sich zu einem Strich zusammen)
    .to(glassRef.value, { scaleY: 0.012, filter: 'brightness(2.5)', duration: 0.14, ease: 'power2.in' }, 0)
    .to(glassRef.value, { scaleX: 0, opacity: 0, duration: 0.1, ease: 'power2.in' }, 0.14)
    .to(swayRef.value, { y: 0, rotation: 0, duration: 0.2 }, 0)
    .to(rig, { yPercent: 75, xPercent: 18, rotation: 12, duration: 0.45, ease: 'power3.in' }, 0.12)
    .to(backdropRef.value, { opacity: 0, duration: 0.3 }, 0.25)
}

function observeScreen() {
  observer?.disconnect()
  if (!screenRef.value) return
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    screenBox.value = { width, height }
  })
  observer.observe(screenRef.value)
}

watch(
  () => props.open,
  (open) => (open ? raise() : lower()),
)

// Esc steckt nur das Handy weg (nicht den ganzen Automaten): vor dem Dialog abfangen
function onWindowKey(event) {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onWindowKey, true)
  if (props.open) raise()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKey, true)
  stopAnimations()
  observer?.disconnect()
})
</script>

<template>
  <div v-if="visible" class="phone" :class="{ 'phone--closing': !open }" @keydown.stop>
    <div ref="backdropRef" class="phone__backdrop" @click="emit('close')" />

    <div ref="rigRef" class="phone__rig">
      <div ref="swayRef" class="phone__sway">
        <!-- Display hinter dem Bild, im durchsichtigen Ausschnitt -->
        <div ref="screenRef" class="phone__screen" role="dialog" :aria-label="app === 'music' ? 'Musik' : 'Freunde'">
          <div ref="glassRef" class="phone__glass">
            <div class="phone__stage" :style="stageStyle">
              <MusicApp v-if="app === 'music'" @close="emit('close')" />
              <FriendsApp v-else :active="open" @launch="(game, lobby) => emit('launch', game, lobby)" @close="emit('close')" />
            </div>
            <div class="phone__glare" aria-hidden="true" />
          </div>
        </div>
        <img class="phone__art" :src="handPhone" alt="" aria-hidden="true" draggable="false" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.phone {
  /* Display-Ausschnitt im Bild (Anteile von 1024 × 1536 px) */
  --screen-left: calc(287 / 1024 * 100%);
  --screen-top: calc(133 / 1536 * 100%);
  --screen-width: calc(483 / 1024 * 100%);
  --screen-height: calc(983 / 1536 * 100%);

  /* Größe der Hand: so hoch, dass der Ärmel unten aus dem Bild ragt. Das Display (nicht das Bild) wird
     im Fenster zentriert: Mitte des Ausschnitts bei 51,6 % der Breite und 40,7 % der Höhe des Bildes. */
  --rig-height: min(122dvh, calc(96vw * 1.5), 1500px);
  --screen-cx: 0.516;
  --screen-cy: 0.4066;

  position: fixed;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}

.phone--closing,
.phone--closing * {
  pointer-events: none !important;
}

.phone__backdrop {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  background: radial-gradient(ellipse at 50% 60%, rgba(10, 4, 20, 0.35), rgba(5, 2, 12, 0.78));
  backdrop-filter: blur(3px) saturate(0.8);
}

.phone__rig {
  position: absolute;
  left: 50%;
  top: calc(51% - var(--rig-height) * var(--screen-cy));
  width: calc(var(--rig-height) / 1.5);
  height: var(--rig-height);
  margin-left: calc(var(--rig-height) / -1.5 * var(--screen-cx));
  /* Um die Display-Mitte drehen, damit das Display beim Neigen mittig bleibt */
  transform-origin: calc(var(--screen-cx) * 100%) calc(var(--screen-cy) * 100%);
  will-change: transform;
}

.phone__sway {
  position: absolute;
  inset: 0;
  transform-origin: 55% 95%;
}

.phone__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
  filter: drop-shadow(0 30px 50px rgba(0, 0, 0, 0.7));
}

.phone__screen {
  position: absolute;
  left: var(--screen-left);
  top: var(--screen-top);
  width: var(--screen-width);
  height: var(--screen-height);
  overflow: hidden;
  pointer-events: auto;
  background: #05030a;
  border-radius: 3% / 1.5%;
}

.phone__glass {
  position: absolute;
  inset: 0;
  transform-origin: 50% 50%;
  background: #05030a;
}

.phone__stage {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
}

/* Leichte Spiegelung auf dem Glas */
.phone__glare {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(115deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.02) 28%, transparent 40%);
}

@media (max-width: 700px) {
  .phone {
    /* Display möglichst groß: höchstens 86 % der Höhe und 88 % der Breite des Fensters */
    --rig-height: min(calc(86dvh / 0.64), calc(88vw * 1.5 / 0.4717));
  }
}
</style>
