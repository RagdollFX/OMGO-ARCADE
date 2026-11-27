import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { createRng } from '../shared/math.js'

const fullscreen = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`

// Integrate scattering from the camera to the first opaque surface. Each sample
// tests the same directional shadow map as the road, trees and tunnel roofs.
export class SunHazePass extends Pass {
  constructor(camera, sun, direction, theme, steps) {
    super()
    this.sun = sun
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
    this.scatter = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: fullscreen,
      defines: { STEPS: steps },
      uniforms: {
        depthMap: { value: null }, shadowMapTex: { value: null },
        invProjection: { value: camera.projectionMatrixInverse }, eyeMatrix: { value: camera.matrixWorld },
        lightMatrix: { value: sun.shadow.matrix }, lightDir: { value: direction },
        tint: { value: new THREE.Color(theme.sky.sunColor).multiplyScalar(theme.night ? 0.30 : theme.dusk ? 1.1 : 0.88) },
      },
      fragmentShader: `
        #include <packing>
        varying vec2 vUv;
        uniform sampler2D depthMap, shadowMapTex;
        uniform mat4 invProjection, eyeMatrix, lightMatrix;
        uniform vec3 lightDir, tint;
        void main() {
          float depth = texture2D(depthMap, vUv).r;
          vec4 view = invProjection * vec4(vUv * 2. - 1., depth * 2. - 1., 1.);
          vec3 ray = view.xyz / view.w;
          float travel = min(length(ray), 112.);
          vec3 dir = mat3(eyeMatrix) * normalize(ray);
          float stride = travel / float(STEPS);
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
          vec3 start = eyeMatrix[3].xyz;
          vec3 lightPos = (lightMatrix * vec4(start + dir * stride * jitter, 1.)).xyz;
          vec3 delta = mat3(lightMatrix) * dir * stride;
          float light = 0.;
          for (int i = 0; i < STEPS; i++) {
            float inside = step(0., min(min(lightPos.x, lightPos.y), lightPos.z)) *
                           step(max(max(lightPos.x, lightPos.y), lightPos.z), 1.);
            float blocker = unpackRGBAToDepth(texture2D(shadowMapTex, clamp(lightPos.xy, 0., 1.)));
            float lit = mix(1., step(lightPos.z - .00045, blocker), inside);
            float dist = (float(i) + jitter) * stride;
            vec3 world = start + dir * dist;
            float banks = .5 + .5*sin(world.x*.055 + sin(world.z*.041))*cos(world.z*.052);
            float groundMist = exp(-max(world.y-2.,0.)*.071);
            float density = .62 + groundMist*(.38 + banks*.95);
            light += lit * density * exp(-dist * .022);
            lightPos += delta;
          }
          float forward = max(dot(dir, lightDir), 0.);
          gl_FragColor = vec4(tint * light * stride * (.0015 + .0068 * pow(forward, 7.)), travel);
        }`,
    })
    this.combine = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: fullscreen,
      uniforms: {
        image: { value: null }, haze: { value: this.target.texture }, depthMap: { value: null },
        invProjection: { value: camera.projectionMatrixInverse }, texel: { value: new THREE.Vector2() },
      },
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D image, haze, depthMap;
        uniform vec2 texel;
        uniform mat4 invProjection;
        void main() {
          vec4 base = texture2D(image, vUv);
          float d = texture2D(depthMap, vUv).r;
          vec4 view = invProjection * vec4(vUv * 2. - 1., d * 2. - 1., 1.);
          float dist = min(length(view.xyz / view.w), 112.);
          vec3 light = vec3(0.);
          float weight = 0.;
          for (int i = 0; i < 4; i++) {
            vec2 offset = vec2(float(i - 2 * (i / 2)), float(i / 2)) - .5;
            vec4 sampleHaze = texture2D(haze, vUv + offset * texel);
            float w = 1. / (1. + abs(sampleHaze.a - dist) * 1.5);
            light += w * sampleHaze.rgb * min(1., dist / max(sampleHaze.a,.01));
            weight += w;
          }
          gl_FragColor = vec4(base.rgb + light / max(weight,.001), base.a);
        }`,
    })
    this.quad = new FullScreenQuad(this.scatter)
  }
  setSize(width, height) {
    this.target.setSize(Math.max(1, Math.ceil(width / 3)), Math.max(1, Math.ceil(height / 3)))
    this.combine.uniforms.texel.value.set(1 / this.target.width, 1 / this.target.height)
  }
  render(renderer, write, read) {
    this.scatter.uniforms.depthMap.value = read.depthTexture
    this.scatter.uniforms.shadowMapTex.value = this.sun.shadow.map?.texture
    this.quad.material = this.scatter
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
    this.combine.uniforms.image.value = read.texture
    this.combine.uniforms.depthMap.value = read.depthTexture
    this.quad.material = this.combine
    renderer.setRenderTarget(write)
    this.quad.render(renderer)
  }
  dispose() {
    this.target.dispose()
    this.scatter.dispose()
    this.combine.dispose()
    this.quad.dispose()
  }
}

// World-aligned repeating field. Moving the camera reveals new motes without
// dragging existing particles along with the kart or allocating on every frame.
export function createAirParticles(theme) {
  const count = 660, rng = createRng(764)
  const positions = Float32Array.from({ length: count * 3 }, () => rng())
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 }, ratio: { value: 1 }, night: { value: Number(Boolean(theme.night)) },
      tint: { value: new THREE.Color(theme.night ? '#8abaff' : theme.dusk ? '#ffac6d' : '#ffe4a4') },
    },
    vertexShader: `
      uniform float time, ratio, night;
      varying float alpha;
      void main() {
        vec3 span = vec3(46., 15., 46.);
        vec3 drift = mix(vec3(.48,.12,.18),vec3(.58,-4.2,.1),night) * time;
        drift.y += sin(time * .65 + position.x * 28.) * .34 * (1. - night);
        vec3 local = mod(position * span + drift - cameraPosition + span*.5, span) - span*.5;
        vec4 mv = viewMatrix * vec4(cameraPosition + local, 1.);
        float edge = max(max(abs(local.x)/23., abs(local.z)/23.),abs(local.y)/7.5);
        alpha = (1.-smoothstep(.68,1.,edge)) * smoothstep(.7,4.,-mv.z) * (.14 + position.z*.30);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((12. + position.y * 22.) * ratio / max(1., -mv.z), 1., 4.*ratio);
      }`,
    fragmentShader: `
      varying float alpha;
      uniform vec3 tint; uniform float night;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        p.x *= mix(1., 3., night);
        float mask = 1.-smoothstep(.2,1.,dot(p,p));
        gl_FragColor = vec4(tint, alpha * mask);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return {
    points,
    setQuality(amount, ratio) {
      geometry.setDrawRange(0, Math.floor(count * THREE.MathUtils.clamp(amount, 0, 1)))
      material.uniforms.ratio.value = ratio
    },
    update(time) { material.uniforms.time.value = time },
    dispose() { geometry.dispose(); material.dispose() },
  }
}
