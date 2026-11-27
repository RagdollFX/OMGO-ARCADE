// OMGO MEMORY: Spielablauf und Darstellung.
//
// three.js rendert die Taverne (tavern.js), das Sonnenlicht (volumetrics.js) und die Karten (cards.js).
// Ein CSS3DRenderer liegt darüber und zeigt auf offenen Karten die echten, animierten Creatives.
// Animationen laufen über GSAP auf einfachen Zustandswerten der Karten, die pro Frame übernommen werden.
// Regeln, Leben und Punkte: rules.js.
import * as THREE from 'three'
import { progressStorage } from '../../core/account.js'
import gsap from 'gsap'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js'
import { createMaterials } from './materials'
import { buildTavern, DECK_POS } from './tavern'
import { createVolumetrics } from './volumetrics'
import { CARD, createCardKit, createLiveFace, createDeck, shuffle } from './cards'
import {
  BEST_KEY, BEST_ROUND_KEY, LIVES, SCORE, roundConfig, comboFactor, isMemoryError,
} from './rules'

const PITCH = THREE.MathUtils.degToRad(56) // Blick von oben auf den Tisch
const FLIP_TIME = 0.5
const PEEK_TIME = 0.9 // so lange bleiben zwei falsche Karten offen
const GOLD = new THREE.Color(1, 0.72, 0.28)
const RED = new THREE.Color(1, 0.18, 0.12)
const WARM = new THREE.Color(1, 0.6, 0.3)
const GHOST = new THREE.Color(0.55, 0.85, 1)
const ZERO = new THREE.Vector2(0, 0)
// Aufgedeckte Karten fliegen vor die Kamera: erste links, zweite rechts
const FOCUS_HEIGHT = 0.6 // Kartenhöhe als Anteil der Bildhöhe
const FOCUS_MAX_WIDTH = 0.24 // höchstens so viel der Bildbreite pro Karte (Mitte bleibt frei zum Klicken)
const FOCUS_BASE = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI))
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const tablePos = new THREE.Vector3()
const tableQuat = new THREE.Quaternion()
const tableEuler = new THREE.Euler()
const viewPos = new THREE.Vector3()
const viewQuat = new THREE.Quaternion()
const tiltQuat = new THREE.Quaternion()
const faceNormal = new THREE.Vector3()
const toCamera = new THREE.Vector3()

function load(key) {
  try {
    return Number(progressStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

function save(key, value) {
  try {
    progressStorage.setItem(key, String(value))
  } catch {
    // ohne Speicher gilt die Bestleistung nur für diese Sitzung
  }
}

// Vignette, Filmkorn und roter Blitz bei Lebensverlust
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.9, 0.28, length(d * vec2(1.0, 1.2)));
      c.rgb *= mix(0.42, 1.0, v);
      float n = fract(sin(dot(vUv * 1000.0 + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.03;
      c.rgb = mix(c.rgb, c.rgb * vec3(1.25, 0.35, 0.3) + vec3(0.12, 0.0, 0.0), uHurt * (1.0 - v * 0.6));
      gl_FragColor = c;
    }`,
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} cssHost  Ebene über dem Canvas für die iframes
 * @param {{ creatives: Promise<object[]>, getCreatives?: () => object[], isLive?: () => boolean,
 *   onHud: Function, onCursor: Function }} options
 *   isLive: true, solange die Creative-API verbunden ist – nur dann laufen die animierten iframes.
 */
export function createGame(canvas, cssHost, { creatives, getCreatives, isLive = () => true, onHud, onCursor }) {
  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const pixelRatio = Math.min(window.devicePixelRatio, 1.75)
  renderer.setPixelRatio(pixelRatio)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b0604)
  scene.fog = new THREE.FogExp2(0x120a05, 0.018)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
  camera.position.set(0, 12, 9)

  const lib = createMaterials(renderer)
  const tavern = buildTavern(scene, lib, renderer)
  const volume = createVolumetrics(scene)
  volume.setPixelRatio(pixelRatio)

  const cssRenderer = new CSS3DRenderer()
  Object.assign(cssRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' })
  cssHost.appendChild(cssRenderer.domElement)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.88)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const grade = new ShaderPass(GradeShader)
  composer.addPass(grade)

  // ---------- Zustand ----------
  let kit = null
  let deck = null
  let cards = []
  let cfg = roundConfig(1)
  let round = 1
  let lives = LIVES.start
  let score = 0
  let best = load(BEST_KEY)
  let bestRound = load(BEST_ROUND_KEY)
  let combo = 0
  let pairsFound = 0
  let flawless = true
  let phase = 'loading' // loading | dealing | play | peek | swapping | cleared | over | error
  let first = null
  let peek = null // { a, b, call } während zwei falsche Karten offen liegen
  let pending = null // { ready, skip } während ein gefundenes Paar vor der Kamera gezeigt wird
  let nextDraw = null
  let banner = null
  let message = null
  let hurt = 0 // Zähler für den roten Blitz im HUD
  let errorText = null
  let destroyed = false
  let runId = 0 // verhindert, dass alte asynchrone Abläufe nach einem Neustart weiterlaufen
  // Laufende Abläufe (Timelines, verzögerte Aufrufe), die beim Neustart abgebrochen werden
  const tracked = new Set()
  const track = (animation) => (tracked.add(animation), animation)
  function killTracked() {
    tracked.forEach((a) => a.kill())
    tracked.clear()
  }

  // ---------- HUD ----------
  function pushHud() {
    onHud?.({
      phase,
      loading: phase === 'loading',
      error: errorText,
      round,
      size: cfg.size,
      pairs: cfg.pairs,
      pairsLeft: cfg.pairs - pairsFound,
      haunted: cfg.swaps > 0,
      thumbsOnly: !!deck?.thumbsOnly,
      lives,
      maxLives: LIVES.max,
      score,
      best,
      bestRound,
      combo,
      factor: comboFactor(combo),
      banner,
      message,
      hurt,
      over: phase === 'over',
      flawless,
    })
  }

  let bannerCall = null
  function showBanner(title, sub = '', seconds = 2.2, kind = '') {
    banner = { title, sub, kind, id: Math.random() }
    bannerCall?.kill()
    bannerCall = gsap.delayedCall(seconds, () => {
      banner = null
      pushHud()
    })
    pushHud()
  }

  let messageCall = null
  function showMessage(text, kind = '') {
    message = { text, kind, id: Math.random() }
    messageCall?.kill()
    messageCall = gsap.delayedCall(2.4, () => {
      message = null
      pushHud()
    })
    pushHud()
  }

  function addScore(points) {
    score += Math.round(points)
    if (score > best) {
      best = score
      save(BEST_KEY, best)
    }
  }

  // ---------- Kamera ----------
  const cam = { x: 0, y: 12, z: 9, tx: 0, ty: 0, tz: 0, shake: 0 }
  const pointer = new THREE.Vector2(0, 0)
  const pointerSmooth = new THREE.Vector2(0, 0)
  let pointerInside = false
  let gridSize = 2

  function cameraGoal(size) {
    const step = { x: CARD.w + CARD.gap, z: CARD.d + CARD.gap }
    const halfW = (size * step.x) / 2 + 0.6
    const halfD = (size * step.z) / 2 + 0.5
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2)
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect)
    const distW = halfW / Math.tan(hHalf) + halfD * Math.cos(PITCH)
    const distD = (halfD * Math.sin(PITCH) + 0.9) / Math.tan(vHalf) + halfD * Math.cos(PITCH) * 0.6
    const dist = Math.max(distW, distD, 10.5)
    // Ziel leicht nach vorn, damit oben Platz für das HUD bleibt
    const tz = -0.25
    return { x: 0, y: Math.sin(PITCH) * dist, z: tz + Math.cos(PITCH) * dist, tx: 0, ty: 0, tz }
  }

  function fitCamera(size, duration = 1.6) {
    gridSize = size
    const goal = cameraGoal(size)
    gsap.killTweensOf(cam, 'x,y,z,tx,ty,tz')
    if (!duration) Object.assign(cam, goal)
    else gsap.to(cam, { ...goal, duration, ease: 'power3.inOut' })
  }

  // ---------- Größe ----------
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    bloom.resolution.set(w / 2, h / 2)
    cssRenderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    fitCamera(gridSize, phase === 'loading' ? 0 : 0.4)
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resize()

  // ---------- Karten ----------
  const step = { x: CARD.w + CARD.gap, z: CARD.d + CARD.gap }
  const slotPos = (slot, size) => ({
    x: ((slot % size) - (size - 1) / 2) * step.x,
    z: (Math.floor(slot / size) - (size - 1) / 2) * step.z,
  })

  function createCard(entry, faceMat, slot) {
    const { group, body, glow } = kit.makeCard(faceMat)
    const card = {
      ...entry,
      group,
      body,
      glow,
      slot,
      x: DECK_POS.x,
      z: DECK_POS.z,
      lift: 0,
      stack: 0,
      flipT: 0,
      focus: 0, // 0 = auf dem Tisch, 1 = vor der Kamera
      side: 0, // -1 links, 1 rechts, 0 Mitte
      hover: 0,
      hoverGoal: 0,
      yaw: (Math.random() - 0.5) * 0.5,
      faceUp: false,
      matched: false,
      seen: false,
      live: null,
    }
    scene.add(group, glow)
    return card
  }

  function removeCard(card) {
    gsap.killTweensOf(card)
    if (card.live) {
      card.group.remove(card.live) // entfernt auch das iframe aus dem DOM
      card.live = null
    }
    scene.remove(card.group, card.glow)
    card.glow.material.dispose()
  }

  function clearCards() {
    const faces = new Set(cards.map((c) => c.faceMat))
    cards.forEach(removeCard)
    faces.forEach((m) => {
      m.map?.dispose()
      m.dispose()
    })
    cards = []
    first = null
    peek = null
    pending = null
  }

  function setGlow(card, color, opacity, duration = 0.35) {
    card.glow.material.uniforms.uColor.value.copy(color)
    gsap.to(card.glow.material.uniforms.uOpacity, { value: opacity, duration, overwrite: true })
  }

  function flip(card, up, { live = true, duration = FLIP_TIME } = {}) {
    card.faceUp = up
    if (up && live && card.canLive && isLive() && !card.live) {
      card.live = createLiveFace(card.creative)
      card.group.add(card.live)
    }
    return gsap.to(card, { flipT: up ? 1 : 0, duration, ease: 'power2.inOut', overwrite: 'auto' })
  }

  function focusCard(card, side) {
    card.side = side
    return gsap.to(card, { focus: 1, duration: 0.6, ease: 'power3.out' })
  }

  function unfocus(card, delay = 0) {
    return gsap.to(card, { focus: 0, duration: 0.55, delay, ease: 'power3.inOut' })
  }

  // ---------- Rundenablauf ----------
  async function startRun() {
    const id = ++runId
    killTracked()
    clearCards()
    round = 1
    lives = LIVES.start
    score = 0
    combo = 0
    nextDraw = null
    banner = null
    message = null
    errorText = null
    tavern.setSpook(0)
    await beginRound(id)
  }

  async function beginRound(id) {
    cfg = roundConfig(round)
    pairsFound = 0
    flawless = true
    first = null
    phase = 'dealing'
    pushHud()

    let picks
    try {
      picks = await (nextDraw ?? deck.draw(cfg.pairs))
    } catch (e) {
      if (id !== runId || destroyed) return
      phase = 'error'
      errorText = e.message
      pushHud()
      return
    }
    nextDraw = null
    if (id !== runId || destroyed) return

    // Karten mischen und auslegen
    const entries = []
    for (const pick of picks) {
      const faceMat = kit.pairFace(pick)
      const entry = { creative: pick.creative, pairId: pick.creative.id, canLive: pick.live, faceMat }
      entries.push({ ...entry }, { ...entry })
    }
    if (cfg.joker) entries.push({ creative: null, pairId: 'joker', joker: true, faceMat: kit.jokerFace() })
    shuffle(entries)
    cards = entries.map((e, slot) => createCard(e, e.faceMat, slot))
    // Stapel: unterste Karte zuerst
    cards.forEach((c, i) => {
      c.stack = (cards.length - i) * CARD.t
      c.yaw = (Math.random() - 0.5) * 0.3
    })

    fitCamera(cfg.size)
    showBanner(
      `RUNDE ${round}`,
      `${cfg.size}×${cfg.size} · ${cfg.pairs} PAARE` + (cfg.swaps ? ' · SPUK!' : ''),
      2.4,
      cfg.swaps ? 'spook' : '',
    )

    const deal = track(gsap.timeline({ delay: 0.5 }))
    cards.forEach((card, i) => {
      const { x, z } = slotPos(card.slot, cfg.size)
      const at = i * Math.max(0.035, 0.12 - cfg.size * 0.015)
      deal.to(card, { x, z, stack: 0, yaw: (Math.random() - 0.5) * 0.06, duration: 0.6, ease: 'power3.out' }, at)
      deal.to(card, { lift: 0.9, duration: 0.3, ease: 'sine.out', yoyo: true, repeat: 1 }, at)
    })
    await deal.then()
    if (id !== runId || destroyed) return
    phase = 'play'
    pushHud()

    // Creatives der nächsten Runde schon vorladen
    nextDraw = deck.draw(roundConfig(round + 1).pairs)
    nextDraw.catch(() => {})
  }

  function onPick(card) {
    // Schneller weiter: Klick während ein Paar bzw. zwei falsche Karten noch vor der Kamera stehen
    if (pending?.ready && phase === 'match') pending.skip()
    if (peek?.ready && phase === 'peek') {
      peek.call.kill()
      resolveMismatch()
    }
    if (phase !== 'play' || !card || card.faceUp || card.matched) return

    if (card.joker) {
      card.seen = true
      card.matched = true
      flip(card, true)
      focusCard(card, 0)
      unfocus(card, 1.3)
      setGlow(card, GOLD, 0.9)
      const before = lives
      lives = Math.min(LIVES.max, lives + 1)
      addScore(SCORE.joker * round)
      showMessage(lives > before ? 'PROST! +1 LEBEN' : `PROST! +${SCORE.joker * round}`, 'good')
      gsap.to(card.glow.material.uniforms.uOpacity, { value: 0.35, duration: 1.2, delay: 0.8 })
      checkCleared()
      return
    }

    const seenBefore = card.seen
    card.seen = true
    flip(card, true)
    focusCard(card, first ? 1 : -1)

    if (!first) {
      first = card
      first.seenBefore = seenBefore
      setGlow(card, WARM, 0.5)
      pushHud()
      return
    }

    const a = first
    const b = card
    b.seenBefore = seenBefore
    first = null
    setGlow(b, WARM, 0.5)

    if (a.pairId === b.pairId) {
      // Paar gefunden: sofort werten, kurz vor der Kamera zeigen, dann zurück auf den Tisch.
      // Ein Klick auf die nächste Karte kürzt das Zeigen ab.
      a.matched = b.matched = true
      combo++
      pairsFound++
      addScore(SCORE.match * round * comboFactor(combo))
      ;[a, b].forEach((c) => setGlow(c, GOLD, 0.9, 0.3))
      if (combo >= 3) showMessage(`KOMBO x${comboFactor(combo)}!`, 'good')
      phase = 'match'
      pushHud()
      const finish = () => {
        pending = null
        ;[a, b].forEach((c) => {
          unfocus(c)
          gsap.to(c.glow.material.uniforms.uOpacity, { value: 0.12, duration: 1.4, delay: 0.5 })
          gsap.to(c, { lift: 0.35, duration: 0.18, delay: 0.45, yoyo: true, repeat: 1, ease: 'sine.out' })
        })
        phase = 'play'
        checkCleared()
        pushHud()
      }
      const call = track(gsap.delayedCall(FLIP_TIME + 0.8, finish))
      pending = { ready: false, skip: () => (call.kill(), finish()) }
      track(gsap.delayedCall(FLIP_TIME * 0.6, () => pending && (pending.ready = true)))
      return
    }

    // Kein Paar: zählt als Fehler, wenn man es hätte wissen können
    const partner = cards.find((c) => c !== a && c.pairId === a.pairId)
    const penalty = isMemoryError({ partnerOfFirstSeen: !!partner?.seen, secondSeenBefore: b.seenBefore })
    combo = 0
    phase = 'peek'
    if (penalty) {
      lives--
      flawless = false
    }
    track(gsap.delayedCall(FLIP_TIME + 0.1, () => {
      if (peek) peek.ready = true
      if (penalty) {
        hurt++
        cam.shake = 0.35
        gsap.fromTo(grade.uniforms.uHurt, { value: 0.85 }, { value: 0, duration: 0.9, ease: 'power2.out' })
        ;[a, b].forEach((c) => setGlow(c, RED, 1.0, 0.15))
        showMessage(
          partner?.seen ? 'VERGESSEN! −1 LEBEN – DAS PAAR LAG SCHON OFFEN' : 'VERGESSEN! −1 LEBEN – DIE KARTE KANNTEST DU',
          'bad',
        )
      } else {
        ;[a, b].forEach((c) => setGlow(c, WARM, 0.25))
        showMessage('PECH – UNBEKANNTE KARTEN KOSTEN NICHTS', 'neutral')
      }
      pushHud()
    }))
    peek = {
      a,
      b,
      ready: false,
      call: track(gsap.delayedCall(FLIP_TIME + PEEK_TIME + (penalty ? 0.35 : 0), () => resolveMismatch())),
    }
  }

  async function resolveMismatch() {
    if (!peek) return
    const { a, b } = peek
    peek = null
    ;[a, b].forEach((c) => {
      flip(c, false)
      unfocus(c)
      setGlow(c, WARM, 0, 0.4)
    })
    if (lives <= 0) return gameOver()
    if (cfg.swaps) {
      phase = 'swapping'
      pushHud()
      const id = runId
      await track(gsap.delayedCall(FLIP_TIME, () => {})).then()
      if (id !== runId || destroyed) return
      await haunt(cfg.swaps)
      if (id !== runId || destroyed) return
    }
    phase = 'play'
    pushHud()
  }

  // Spuk: verdeckte Karten tauschen sichtbar die Plätze
  async function haunt(count) {
    tavern.setSpook(1)
    showMessage(count > 1 ? `SPUK! ${count} TAUSCHE – PASS AUF` : 'SPUK! ZWEI KARTEN TAUSCHEN', 'spook')
    for (let i = 0; i < count; i++) {
      const hidden = shuffle(cards.filter((c) => !c.faceUp && !c.matched))
      if (hidden.length < 2) break
      const [a, b] = hidden
      const pa = slotPos(a.slot, cfg.size)
      const pb = slotPos(b.slot, cfg.size)
      ;[a.slot, b.slot] = [b.slot, a.slot]
      const tl = track(gsap.timeline())
      for (const [c, p] of [
        [a, pb],
        [b, pa],
      ]) {
        setGlow(c, GHOST, 0.9, 0.2)
        tl.to(c, { x: p.x, z: p.z, duration: 0.9, ease: 'power2.inOut' }, 0)
        tl.to(c, { lift: c === a ? 1.6 : 0.8, duration: 0.45, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0)
        tl.to(c.glow.material.uniforms.uOpacity, { value: 0, duration: 0.4 }, 0.9)
      }
      await tl.then()
    }
    gsap.to({ v: 1 }, { v: 0, duration: 0.8, onUpdate() { tavern.setSpook(this.targets()[0].v) } })
  }

  function checkCleared() {
    if (pairsFound < cfg.pairs || cards.some((c) => !c.matched)) return
    phase = 'cleared'
    const id = runId
    const bonus = SCORE.clear * round + (flawless ? SCORE.flawless * round : 0)
    addScore(bonus)
    const before = lives
    lives = Math.min(LIVES.max, lives + 1)
    if (round > bestRound) {
      bestRound = round
      save(BEST_ROUND_KEY, bestRound)
    }
    const parts = [`+${bonus} PUNKTE`]
    if (lives > before) parts.push('+1 LEBEN')
    showBanner(flawless ? 'FEHLERFREI!' : `RUNDE ${round} GESCHAFFT`, parts.join(' · '), 2.8, 'win')
    pushHud()

    // Kurz die offenen Creatives zeigen, dann einsammeln und neu austeilen
    const tl = track(gsap.timeline({ delay: 3.0 }))
    cards.forEach((c, i) => {
      tl.to(c.glow.material.uniforms.uOpacity, { value: 0, duration: 0.3 }, i * 0.02)
      tl.to(c, { flipT: 0, duration: 0.4, ease: 'power2.in' }, i * 0.02)
      tl.to(c, { x: DECK_POS.x + 3, z: DECK_POS.z, stack: i * CARD.t, duration: 0.6, ease: 'power3.in' }, 0.25 + i * 0.025)
      tl.to(c, { lift: 0.8, duration: 0.3, yoyo: true, repeat: 1 }, 0.25 + i * 0.025)
    })
    tl.then(() => {
      if (id !== runId || destroyed) return
      clearCards()
      round++
      beginRound(id)
    })
  }

  function gameOver() {
    phase = 'over'
    first = null
    // Restliche Karten aufdecken (ohne iframes), damit man sieht, wo die Paare lagen
    cards
      .filter((c) => !c.faceUp)
      .forEach((c, i) => {
        track(gsap.delayedCall(0.4 + i * 0.04, () => flip(c, true, { live: false })))
      })
    if (round - 1 > bestRound) {
      bestRound = round - 1
      save(BEST_ROUND_KEY, bestRound)
    }
    pushHud()
  }

  // ---------- Eingabe ----------
  const raycaster = new THREE.Raycaster()
  let hovered = null

  // Klick gegen die Tischplätze statt gegen die Meshes: Karten, die gerade fliegen, wackeln oder vor der
  // Kamera stehen, fangen so keinen Klick ab, und eine zurückfliegende Karte ist schon an ihrem Platz wählbar.
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CARD.t)
  const tableHit = new THREE.Vector3()
  function pickAt(ndc) {
    raycaster.setFromCamera(ndc, camera)
    if (!raycaster.ray.intersectPlane(tablePlane, tableHit)) return null
    const rx = CARD.w / 2 + CARD.gap * 0.4
    const rz = CARD.d / 2 + CARD.gap * 0.4
    return (
      cards.find(
        (c) => !c.faceUp && !c.matched && Math.abs(tableHit.x - c.x) <= rx && Math.abs(tableHit.z - c.z) <= rz,
      ) ?? null
    )
  }

  function canPick(card) {
    return card && !card.faceUp && !card.matched && (phase === 'play' || phase === 'peek' || phase === 'match')
  }

  function updateHover() {
    const card = pointerInside ? pickAt(pointer) : null
    const next = canPick(card) ? card : null
    if (next !== hovered) {
      if (hovered) hovered.hoverGoal = 0
      hovered = next
      if (hovered) hovered.hoverGoal = 1
      onCursor?.(hovered ? 'pointer' : 'default')
    }
  }

  // ---------- Schleife ----------
  const clock = new THREE.Clock()
  let frame = 0
  function loop() {
    frame = requestAnimationFrame(loop)
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = clock.elapsedTime

    // Kamera: sanftes Atmen, Maus-Parallaxe, Wackeln bei Lebensverlust
    pointerSmooth.lerp(pointerInside ? pointer : ZERO, Math.min(1, dt * 2))
    cam.shake = Math.max(0, cam.shake - dt)
    const s = cam.shake * cam.shake * 0.6
    camera.position.set(
      cam.x + pointerSmooth.x * 0.45 + Math.sin(t * 0.31) * 0.08 + (Math.random() - 0.5) * s,
      cam.y + Math.sin(t * 0.43) * 0.06 + (Math.random() - 0.5) * s,
      cam.z - pointerSmooth.y * 0.3,
    )
    camera.lookAt(cam.tx + pointerSmooth.x * 0.12, cam.ty, cam.tz - pointerSmooth.y * 0.08)
    camera.updateMatrixWorld()

    // Lage vor der Kamera: Karte so groß, dass sie gut lesbar ist, aber am Bildrand bleibt
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const focusDist = Math.max(
      CARD.d / (FOCUS_HEIGHT * 2 * tanV),
      CARD.w / (FOCUS_MAX_WIDTH * 2 * tanV * camera.aspect),
    )
    const halfW = focusDist * tanV * camera.aspect
    const halfH = focusDist * tanV
    let maxFocus = 0
    const faceBoost = new Map()

    for (const c of cards) {
      c.hover += (c.hoverGoal - c.hover) * Math.min(1, dt * 14)
      const arc = Math.sin(c.flipT * Math.PI) * 0.55 * (1 - c.focus)
      tablePos.set(c.x, CARD.t / 2 + 0.002 + c.stack + c.lift + arc + c.hover * 0.12, c.z)
      tableQuat.setFromEuler(tableEuler.set(c.hover * -0.06, c.yaw, c.flipT * Math.PI))
      if (c.focus > 0.001) {
        const k = c.focus
        viewPos
          .set(c.side * (halfW - CARD.w / 2 - halfW * 0.04), -halfH * 0.08, -focusDist)
          .applyMatrix4(camera.matrixWorld)
        tiltQuat.setFromAxisAngle(Y_AXIS, -c.side * 0.14)
        viewQuat.copy(camera.quaternion).multiply(tiltQuat).multiply(FOCUS_BASE)
        c.group.position.lerpVectors(tablePos, viewPos, k)
        c.group.position.y += Math.sin(k * Math.PI) * 0.9 // Flugbogen
        c.group.quaternion.slerpQuaternions(tableQuat, viewQuat, k)
        maxFocus = Math.max(maxFocus, k)
        faceBoost.set(c.faceMat, Math.max(faceBoost.get(c.faceMat) ?? 0, k))
      } else {
        c.group.position.copy(tablePos)
        c.group.quaternion.copy(tableQuat)
      }
      c.body.castShadow = c.focus < 0.2 // kein riesiger Schatten der fliegenden Karte
      c.glow.position.set(c.x, 0.006, c.z)
      c.glow.rotation.y = c.yaw
    }
    // Vorderseite vor der Kamera etwas aufhellen (dort ist es dunkler als auf dem Tisch)
    for (const c of cards) c.faceMat.emissiveIntensity = (faceBoost.get(c.faceMat) ?? 0) * 0.35
    // Lichtschächte nicht über die nahen Karten zeichnen
    volume.nearClip = maxFocus > 0 ? (focusDist + 0.8) * maxFocus : 0

    // iframes nur zeigen, wenn die Vorderseite zur Kamera zeigt. backface-visibility allein reicht nicht:
    // Cross-Origin-iframes laufen in eigenem Compositor-Layer und bleiben sonst von hinten sichtbar.
    for (const c of cards) {
      if (!c.live) continue
      faceNormal.set(0, -1, 0).applyQuaternion(c.group.quaternion)
      toCamera.copy(camera.position).sub(c.group.position)
      c.live.visible = faceNormal.dot(toCamera) > 0.05
    }

    tavern.update(t)
    volume.update(t)
    grade.uniforms.uTime.value = t
    composer.render()
    cssRenderer.render(scene, camera)
  }

  // ---------- Start ----------
  ;(async () => {
    try {
      pushHud()
      const [list] = await Promise.all([creatives, lib.ready, document.fonts?.load('20px "Press Start 2P"')])
      if (destroyed) return
      kit = createCardKit(lib)
      deck = await createDeck(list, { getCreatives, isLive })
      if (destroyed) return
      if (deck.size < 2) throw new Error('Keine Creatives und keine Vorschaubilder gefunden')
      startRun()
    } catch (e) {
      if (destroyed) return
      phase = 'error'
      errorText = e?.message || String(e)
      pushHud()
    }
  })()
  loop()

  return {
    setPointer(x, y, inside = true) {
      pointer.set(x, y)
      pointerInside = inside
      updateHover()
    },
    click(x, y) {
      pointer.set(x, y)
      pointerInside = true
      onPick(pickAt(pointer))
      updateHover()
    },
    restart() {
      if (kit) startRun()
    },
    destroy() {
      destroyed = true
      runId++
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      killTracked()
      bannerCall?.kill()
      messageCall?.kill()
      gsap.killTweensOf(cam)
      gsap.killTweensOf(grade.uniforms.uHurt)
      clearCards()
      kit?.dispose()
      volume.dispose()
      tavern.dispose()
      lib.dispose()
      composer.dispose()
      renderer.dispose()
      cssRenderer.domElement.remove()
    },
  }
}
