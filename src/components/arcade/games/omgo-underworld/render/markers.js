// Zielmarkierungen in der Welt: Lichtsäule mit Bodenring (Auftragsziele, Händler, Garage). Feste Anzahl,
// additiv, pulsierend; nachts deutlicher. Ein Draw Call je Markierung (Säule + Ring in einer Geometrie).
import * as THREE from 'three'

const MAX = 6

export function createMarkers(scene) {
  const col = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true)
  col.translate(0, 0.5, 0)
  const ring = new THREE.RingGeometry(0.82, 1, 32)
  ring.rotateX(-Math.PI / 2)
  const uTime = { value: 0 }
  const make = () => {
    const uColor = { value: new THREE.Color() }
    const uNight = { value: 0 }
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime, uColor, uNight },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vY;
        void main() {
          vUv = uv;
          vY = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uNight;
        varying vec2 vUv;
        varying float vY;
        void main() {
          float pulse = 0.75 + 0.25 * sin(uTime * 3.0);
          float a = (1.0 - vUv.y);
          a = a * a * (0.35 + 0.65 * pulse);
          float bands = 0.75 + 0.25 * sin(vUv.y * 18.0 - uTime * 4.0);
          gl_FragColor = vec4(uColor * a * bands * (0.6 + uNight * 1.2), 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    const ringM = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const g = new THREE.Group()
    const c = new THREE.Mesh(col, m)
    const r = new THREE.Mesh(ring, ringM)
    r.position.y = 0.05
    g.add(c, r)
    g.visible = false
    scene.add(g)
    return { g, c, r, m, ringM, uColor, uNight }
  }
  const pool = Array.from({ length: MAX }, make)

  /** list: [{ x, y?, z, color, r? (Radius), h? (Höhe) }] */
  function update(list, time, night) {
    uTime.value = time
    pool.forEach((p, n) => {
      const o = list[n]
      p.g.visible = !!o
      if (!o) return
      const r = o.r ?? 1.6
      p.g.position.set(o.x, o.y ?? 0, o.z)
      p.c.scale.set(r * 0.55, o.h ?? 14, r * 0.55)
      p.r.scale.setScalar(r * (1 + 0.08 * Math.sin(time * 3)))
      p.uColor.value.set(o.color)
      p.uNight.value = night
      p.ringM.color.set(o.color).multiplyScalar(0.8 + night)
    })
  }

  function dispose() {
    for (const p of pool) {
      scene.remove(p.g)
      p.m.dispose()
      p.ringM.dispose()
    }
    col.dispose()
    ring.dispose()
  }

  return { update, dispose }
}
