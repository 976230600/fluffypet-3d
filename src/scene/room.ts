import * as THREE from 'three'
import type { RoomThemeId } from '../types'

export interface RoomThemeConfig {
  id: RoomThemeId
  bgTop: string
  bgBottom: string
  wallColor: string
  sunDir: [number, number, number]
  sunColor: string
  skyColor: string
  groundColor: string
  ambientIntensity: number
  sunIntensity: number
  fogColor: string
  dappleStrength: number
}

export const ROOM_THEMES: Record<RoomThemeId, RoomThemeConfig> = {
  sunroom: {
    id: 'sunroom',
    bgTop: '#fff7e8',
    bgBottom: '#e5be8f',
    wallColor: '#f4e6d3',
    sunDir: [0.56, 0.72, 0.40],
    sunColor: '#fff2d8',
    skyColor: '#e4ecf7',
    groundColor: '#d2a67f',
    ambientIntensity: 0.96,
    sunIntensity: 1.52,
    fogColor: '#f1dfc8',
    dappleStrength: 0.92
  },
  sunset: {
    id: 'sunset',
    bgTop: '#ffd9b3',
    bgBottom: '#b86c52',
    wallColor: '#e9c0a3',
    sunDir: [0.76, 0.42, 0.49],
    sunColor: '#ffba7a',
    skyColor: '#d9b5c9',
    groundColor: '#b97856',
    ambientIntensity: 0.78,
    sunIntensity: 1.75,
    fogColor: '#dca587',
    dappleStrength: 1.15
  },
  cozyNight: {
    id: 'cozyNight',
    bgTop: '#2b3048',
    bgBottom: '#171926',
    wallColor: '#3a3c54',
    sunDir: [0.42, 0.82, 0.38],
    sunColor: '#ffd28e',
    skyColor: '#6375a6',
    groundColor: '#56433a',
    ambientIntensity: 0.56,
    sunIntensity: 1.45,
    fogColor: '#25283d',
    dappleStrength: 0.35
  },
  mintStudio: {
    id: 'mintStudio',
    bgTop: '#eaf8f3',
    bgBottom: '#c2e0d7',
    wallColor: '#dff1eb',
    sunDir: [0.45, 0.85, 0.28],
    sunColor: '#ffffff',
    skyColor: '#e2f4f0',
    groundColor: '#b5cbc4',
    ambientIntensity: 1.05,
    sunIntensity: 1.35,
    fogColor: '#d8ece6',
    dappleStrength: 0.45
  }
}

function createOakFloorTexture(): THREE.CanvasTexture {
  const W = 1024, H = 1024
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#dec096'
  ctx.fillRect(0, 0, W, H)

  const plankRows = 8
  const plankH = H / plankRows

  for (let row = 0; row < plankRows; row++) {
    const y0 = row * plankH
    const offset = ((row * 347) % W)
    const joints = [offset, (offset + 512) % W]

    // Airy Niannian honey-blonde oak plank tonal variation
    const toneShift = ((row * 53) % 15) - 7
    const r = 224 + toneShift
    const g = 188 + Math.round(toneShift * 0.82)
    const b = 142 + Math.round(toneShift * 0.65)
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(0, y0, W, plankH)

    // Delicate soft oak wood grain fibers
    for (let s = 0; s < 50; s++) {
      const sy = y0 + (s / 50) * plankH
      const alpha = 0.025 + ((s * 29 + row * 17) % 9) * 0.007
      ctx.strokeStyle = s % 3 === 0 ? `rgba(148,108,68,${alpha})` : `rgba(255,240,214,${alpha * 0.75})`
      ctx.lineWidth = 1.2 + (s % 3) * 0.6
      ctx.beginPath()
      ctx.moveTo(0, sy)
      for (let x = 0; x <= W; x += 64) {
        const wave = Math.sin(x * 0.012 + row * 2.1 + s * 0.4) * 2.4
        ctx.lineTo(x, sy + wave)
      }
      ctx.stroke()
    }

    // Subtle soft wood knot
    if (row % 2 === 0) {
      const kx = (offset + 240 + row * 71) % W
      const ky = y0 + plankH * (0.35 + (row % 3) * 0.16)
      const grad = ctx.createRadialGradient(kx, ky, 1, kx, ky, 16)
      grad.addColorStop(0, 'rgba(155,112,72,0.22)')
      grad.addColorStop(0.5, 'rgba(176,134,90,0.10)')
      grad.addColorStop(1, 'rgba(176,134,90,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.ellipse(kx, ky, 22, 8, 0.05, 0, Math.PI * 2)
      ctx.fill()
    }

    // Soft muted honey-oak plank seams (NO harsh black lines!)
    ctx.fillStyle = 'rgba(142,102,64,0.20)'
    ctx.fillRect(0, y0, W, 1.8)
    ctx.fillStyle = 'rgba(255,244,224,0.26)'
    ctx.fillRect(0, y0 + 1.8, W, 1.2)

    for (const jx of joints) {
      ctx.fillStyle = 'rgba(142,102,64,0.16)'
      ctx.fillRect(jx, y0, 1.8, plankH)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3.2, 3.2)
  tex.anisotropy = 8
  return tex
}

function createWovenRugTexture(): THREE.CanvasTexture {
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')!
  const cx = S / 2, cy = S / 2

  ctx.clearRect(0, 0, S, S)
  const rings = [
    { r: 244, c: '#e8d7be' },
    { r: 224, c: '#d89b6e' },
    { r: 205, c: '#f4ead8' },
    { r: 175, c: '#efe1cb' },
    { r: 145, c: '#e2b992' },
    { r: 128, c: '#f5ecdd' },
    { r: 78, c: '#ead9c0' }
  ]
  for (const ring of rings) {
    ctx.fillStyle = ring.c
    ctx.beginPath()
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2)
    ctx.fill()
  }
  // Woven braided concentric texture
  for (let r = 14; r < 244; r += 8) {
    ctx.strokeStyle = r % 16 === 0 ? 'rgba(130,90,56,0.16)' : 'rgba(255,250,240,0.28)'
    ctx.lineWidth = 2.2
    ctx.setLineDash([7, 5])
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Custom shader for the warm sunlit oak floor with live animated dappled leaf shadows & soft pet shadow!
const FLOOR_VS = `
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const FLOOR_FS = `
uniform sampler2D uOakTex;
uniform float uTime;
uniform vec3 uPetPos;
uniform float uPetYaw;
uniform float uPetSit;
uniform vec4 uPawShadow[4]; // xz = world paw position, y = unused, w = contact strength (0..1)
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uDappleStrength;
uniform vec3 uRipplePos;
uniform float uRippleAge;
uniform float uDanceGlow;
uniform vec3 uDanceColor;
uniform float uRetro;

varying vec3 vWorldPos;
varying vec2 vUv;

float leafPattern(vec2 p, float t) {
  vec2 q = p * 1.45 + vec2(sin(t * 0.45) * 0.08, cos(t * 0.35) * 0.06);
  float a = sin(q.x * 3.1 + sin(q.y * 2.4 + t * 0.3)) * cos(q.y * 2.8 - sin(q.x * 2.2));
  float b = sin((q.x + q.y) * 4.5 - t * 0.25) * cos((q.x - q.y) * 3.7);
  return smoothstep(-0.18, 0.55, a * 0.65 + b * 0.35);
}

void main() {
  vec3 oak = texture2D(uOakTex, vWorldPos.xz * 0.42).rgb;

  // Warm sunlit window patches + gentle swaying garden leaf shadows (true linear space!)
  float dapple = leafPattern(vWorldPos.xz + vec2(0.4, -0.3), uTime);
  float sunPool = smoothstep(2.8, 0.35, length(vWorldPos.xz - vec2(0.15, 0.1)));
  vec3 lightCol = mix(vec3(0.52, 0.44, 0.38), uSunColor * 1.15, mix(0.45, dapple, uDappleStrength) * (0.48 + 0.52 * sunPool));
  vec3 col = oak * lightCol;

  // Subtle dance spotlight warm glow on floor beneath pet
  if (uDanceGlow > 0.01) {
    float rDist = length(vWorldPos.xz - uPetPos.xz);
    float spot = exp(-rDist * rDist * 3.4) * uDanceGlow;
    col += uDanceColor * spot * 0.28;
  }

  // Soft realistic contact + directional pet shadow right under the moving/walking pet!
  vec2 rel = vWorldPos.xz - uPetPos.xz;
  float c = cos(uPetYaw), s = sin(uPetYaw);
  vec2 local = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
  vec2 contactRadii = mix(vec2(0.18, 0.11), vec2(0.15, 0.12), uPetSit);
  float dContact = length((local - vec2(-0.02 * uPetSit, 0.0)) / contactRadii);
  float contactShadow = exp(-dContact * dContact * 2.1) * mix(0.26, 0.46, uPetSit);

  // Crisp grounded 4-paw contact shadows directly beneath each paw touching the wooden floor!
  float pawShadow = 0.0;
  for (int i = 0; i < 4; i++) {
    float pw = uPawShadow[i].w;
    if (pw > 0.01) {
      vec2 pd = vWorldPos.xz - uPawShadow[i].xz;
      float ps = exp(-dot(pd, pd) / (0.044 * 0.044)) * 0.48 * pw;
      pawShadow = max(pawShadow, ps);
    }
  }

  // Longer softer sunlight cast shadow offset away from window
  vec2 castRel = vWorldPos.xz - (uPetPos.xz + vec2(-0.15, -0.10));
  vec2 castLocal = vec2(castRel.x * c - castRel.y * s, castRel.x * s + castRel.y * c);
  float dCast = length(castLocal / vec2(0.30, 0.19));
  float castShadow = exp(-dCast * dCast * 1.65) * 0.20;

  col *= (1.0 - contactShadow) * (1.0 - pawShadow) * (1.0 - castShadow);

  // Cute golden pawprint target ripple when user clicks floor in Walk mode!
  if (uRippleAge >= 0.0 && uRippleAge < 1.6) {
    float rd = length(vWorldPos.xz - uRipplePos.xz);
    float ringR = 0.03 + uRippleAge * 0.22;
    float ring = exp(-pow((rd - ringR) * 28.0, 2.0)) * (1.0 - uRippleAge / 1.6);
    float dotC = exp(-rd * rd * 420.0) * (1.0 - uRippleAge / 1.6);
    col = mix(col, vec3(1.0, 0.78, 0.36), clamp((ring + dotC) * 0.85, 0.0, 0.9));
  }

  // Soft distance vignette into warm room horizon
  float dist = length(vWorldPos.xz);
  float fog = smoothstep(2.4, 5.2, dist);
  col = mix(col, uFogColor, fog);

  if (uRetro > 0.5) {
    col = floor(col * 22.0 + 0.5) / 22.0;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

// Sunlit back plaster wall with moving dappled garden shadows (Niannian signature look!)
const WALL_VS = `
varying vec3 vWorldPos;
varying vec3 vNorm;
void main() {
  vNorm = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const WALL_FS = `
uniform float uTime;
uniform vec3 uWallColor;
uniform vec3 uSunColor;
uniform float uDappleStrength;
uniform vec3 uFogColor;
uniform float uRetro;

varying vec3 vWorldPos;
varying vec3 vNorm;

void main() {
  // Dreamy Niannian soft-focus botanical garden foliage shadows cast diagonally across the sunlit cream wall!
  float theta = atan(vWorldPos.z, vWorldPos.x);
  vec2 wp = vec2(theta * 3.1, vWorldPos.y * 1.45);
  // Diagonal sunlit branch & leaf bokeh clusters swaying gently in afternoon breeze
  float sway = sin(uTime * 0.55 + wp.y * 1.4) * 0.06;
  vec2 d1 = vec2((wp.x + sway) * 0.85 + wp.y * 0.55, wp.y * 0.85 - (wp.x + sway) * 0.55);
  float leavesA = sin(d1.x * 2.8 + cos(d1.y * 2.4)) * cos(d1.y * 3.1 + sin(d1.x * 2.2));
  float leavesB = sin((d1.x - d1.y) * 4.6 + uTime * 0.18) * cos((d1.x + d1.y * 1.3) * 3.8);
  float branch = smoothstep(0.55, 0.92, sin(d1.y * 2.2 + sin(d1.x * 1.3) * 0.6));
  float dapple = smoothstep(-0.35, 0.35, leavesA * 0.58 + leavesB * 0.32 - branch * 0.25);

  float heightGrad = smoothstep(0.0, 2.2, vWorldPos.y);
  vec3 base = uWallColor * mix(0.68, 0.88, heightGrad);
  vec3 sunlit = base * mix(vec3(0.66, 0.56, 0.48), uSunColor * 1.06, mix(0.45, dapple, uDappleStrength));

  float baseAO = mix(0.80, 1.0, smoothstep(0.0, 0.32, vWorldPos.y));
  vec3 col = sunlit * baseAO;

  float dist = length(vWorldPos.xz);
  col = mix(col, uFogColor * 0.82, smoothstep(3.8, 6.4, dist) * 0.30);

  if (uRetro > 0.5) {
    col = floor(col * 20.0 + 0.5) / 20.0;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class CozySunRoom {
  group = new THREE.Group()
  floorMesh!: THREE.Mesh
  sunLight!: THREE.DirectionalLight
  hemiLight!: THREE.HemisphereLight
  floorMat!: THREE.ShaderMaterial
  wallMat!: THREE.ShaderMaterial

  private curtainMesh!: THREE.Mesh
  private curtainGeoBase!: Float32Array
  private toyBall!: THREE.Mesh
  private sparkles!: THREE.Points
  private sparkleVel: Float32Array
  private ripplePos = new THREE.Vector3()
  private rippleAge = 99
  private currentTheme: RoomThemeId = 'sunroom'

  constructor(scene: THREE.Scene) {
    this.sparkleVel = new Float32Array(60 * 3)
    this.buildLights(scene)
    this.buildRoom()
    this.buildProps()
    this.buildDanceSparkles()
    scene.add(this.group)
    this.applyTheme('sunroom', scene)
  }

  private buildLights(scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight('#eef4fc', '#d4a67e', 0.95)
    scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight('#fff0cf', 1.55)
    this.sunLight.position.set(2.4, 3.0, 1.6)
    scene.add(this.sunLight)
  }

  private buildRoom() {
    const oakTex = createOakFloorTexture()
    const theme = ROOM_THEMES.sunroom

    // 1. Wide walkable Oak Floor (click raycast target too!)
    this.floorMat = new THREE.ShaderMaterial({
      vertexShader: FLOOR_VS,
      fragmentShader: FLOOR_FS,
      uniforms: {
        uOakTex: { value: oakTex },
        uTime: { value: 0 },
        uPetPos: { value: new THREE.Vector3() },
        uPetYaw: { value: 0 },
        uPetSit: { value: 1 },
        uPawShadow: {
          value: [
            new THREE.Vector4(0.09, 0, 0.035, 1),
            new THREE.Vector4(0.09, 0, -0.035, 1),
            new THREE.Vector4(-0.09, 0, 0.035, 1),
            new THREE.Vector4(-0.09, 0, -0.035, 1)
          ]
        },
        uSunColor: { value: new THREE.Color(theme.sunColor) },
        uFogColor: { value: new THREE.Color(theme.fogColor) },
        uDappleStrength: { value: 1.0 },
        uRipplePos: { value: this.ripplePos },
        uRippleAge: { value: 99 },
        uDanceGlow: { value: 0 },
        uDanceColor: { value: new THREE.Color('#ffaa66') },
        uRetro: { value: 0 }
      }
    })
    const floorGeo = new THREE.CircleGeometry(6.5, 64)
    floorGeo.rotateX(-Math.PI * 0.5)
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMat)
    this.floorMesh.receiveShadow = true
    this.group.add(this.floorMesh)

    // 2. Curved Sunlit Cream Plaster Room Enclosure (wraps seamlessly 360° with dappled leaf shadows!)
    this.wallMat = new THREE.ShaderMaterial({
      vertexShader: WALL_VS,
      fragmentShader: WALL_FS,
      side: THREE.BackSide,
      uniforms: {
        uTime: { value: 0 },
        uWallColor: { value: new THREE.Color(theme.wallColor) },
        uSunColor: { value: new THREE.Color(theme.sunColor) },
        uDappleStrength: { value: 1.0 },
        uFogColor: { value: new THREE.Color(theme.fogColor) },
        uRetro: { value: 0 }
      }
    })
    const wallCylinder = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 3.4, 48, 1, true), this.wallMat)
    wallCylinder.position.y = 1.65
    this.group.add(wallCylinder)

    // Soft cream baseboard molding blending seamlessly with warm sunlit plaster
    const baseboard = new THREE.Mesh(
      new THREE.CylinderGeometry(3.50, 3.50, 0.11, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#e5d4be', roughness: 0.78, side: THREE.BackSide })
    )
    baseboard.position.y = 0.055
    this.group.add(baseboard)

    // 3. Soft Airy Sunlit Sheer Curtain & Window Glow tucked on the far-left edge (Niannian signature framing!)
    const windowGroup = new THREE.Group()
    windowGroup.position.set(-3.32, 1.22, 0.35)
    windowGroup.rotation.y = Math.PI * 0.44

    const woodMat = new THREE.MeshStandardMaterial({ color: '#e5d4be', roughness: 0.78 })
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.45, 0.05), woodMat)
    frameL.position.x = -0.92
    const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.45, 0.05), woodMat)
    frameR.position.x = 0.92
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.06, 0.06), woodMat)
    frameTop.position.y = 1.20
    const brightGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.80, 2.38),
      new THREE.MeshBasicMaterial({ color: '#fffbf0' })
    )
    brightGlass.position.z = -0.04
    windowGroup.add(brightGlass, frameL, frameR, frameTop)

    // Soft sheer pleated white linen curtain that sways gently in warm afternoon breeze
    const curtainGeo = new THREE.PlaneGeometry(1.88, 2.42, 26, 16)
    const posAttr = curtainGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i)
      posAttr.setZ(i, Math.sin(x * 15.0) * 0.055 + 0.06)
    }
    curtainGeo.computeVertexNormals()
    this.curtainGeoBase = new Float32Array(posAttr.array)
    const curtainMat = new THREE.MeshStandardMaterial({
      color: '#fffdf7',
      emissive: '#fff4dd',
      emissiveIntensity: 0.35,
      roughness: 0.92,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide
    })
    this.curtainMesh = new THREE.Mesh(curtainGeo, curtainMat)
    windowGroup.add(this.curtainMesh)
    this.group.add(windowGroup)
  }

  private buildProps() {
    // 1. Cozy braided round rug tucked gently off to the back-left (adds visual ground reference when cat walks!)
    const rugGeo = new THREE.CircleGeometry(0.68, 48)
    rugGeo.rotateX(-Math.PI * 0.5)
    const rugMat = new THREE.MeshStandardMaterial({
      map: createWovenRugTexture(),
      transparent: true,
      roughness: 0.95
    })
    const rug = new THREE.Mesh(rugGeo, rugMat)
    rug.position.set(-1.32, 0.0025, 0.95)
    this.group.add(rug)

    // 2. Plush cozy cat bed cushion in back-right corner
    const bedGroup = new THREE.Group()
    bedGroup.position.set(1.38, 0, -1.25)
    const bedRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.085, 16, 36),
      new THREE.MeshStandardMaterial({ color: '#e6c5a3', roughness: 0.92 })
    )
    bedRim.rotation.x = Math.PI * 0.5
    bedRim.position.y = 0.08
    const bedPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.27, 0.07, 32),
      new THREE.MeshStandardMaterial({ color: '#fbf3e6', roughness: 0.95 })
    )
    bedPad.position.y = 0.04
    bedGroup.add(bedRim, bedPad)
    this.group.add(bedGroup)

    // 3. Cute wooden cat scratching post / mini perch tucked cleanly to the side of the room
    const perchGroup = new THREE.Group()
    perchGroup.position.set(1.85, 0, -1.65)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.25, 0.045, 28),
      new THREE.MeshStandardMaterial({ color: '#c89b6e', roughness: 0.78 })
    )
    base.position.y = 0.022
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.58, 20),
      new THREE.MeshStandardMaterial({ color: '#dfd0b4', roughness: 0.98 })
    )
    post.position.y = 0.31
    const topPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.06, 28),
      new THREE.MeshStandardMaterial({ color: '#f7eee0', roughness: 0.92 })
    )
    topPad.position.y = 0.61
    perchGroup.add(base, post, topPad)
    this.group.add(perchGroup)

    // 4. Potted warm houseplant near the sunlit window
    const potGroup = new THREE.Group()
    potGroup.position.set(-1.65, 0, 1.15)
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.12, 0.28, 24),
      new THREE.MeshStandardMaterial({ color: '#d08561', roughness: 0.75 })
    )
    pot.position.y = 0.14
    potGroup.add(pot)
    const leafMat = new THREE.MeshStandardMaterial({ color: '#6b9464', roughness: 0.62, side: THREE.DoubleSide })
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      const stemH = 0.28 + (i % 3) * 0.12
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), leafMat)
      leaf.scale.set(1.35, 0.16, 0.85)
      leaf.position.set(Math.cos(a) * 0.18, 0.26 + stemH * 0.55, Math.sin(a) * 0.18)
      leaf.rotation.set(0.35 * Math.sin(a), -a, -0.45 * Math.cos(a))
      potGroup.add(leaf)
    }
    this.group.add(potGroup)

    // 5. Little colorful yarn toy ball resting on the oak floor!
    this.toyBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 20, 16),
      new THREE.MeshStandardMaterial({ color: '#e68369', roughness: 0.88 })
    )
    this.toyBall.position.set(1.05, 0.048, 0.85)
    this.group.add(this.toyBall)
  }

  private buildDanceSparkles() {
    const count = 60
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = 0
      pos[i * 3 + 1] = -10
      pos[i * 3 + 2] = 0
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))

    // Cute 4-point glowing star sprite canvas
    const c = document.createElement('canvas')
    c.width = 64; c.height = 64
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.28, 'rgba(255,235,175,0.85)')
    g.addColorStop(1, 'rgba(255,220,140,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(32, 4); ctx.quadraticCurveTo(34, 30, 60, 32)
    ctx.quadraticCurveTo(34, 34, 32, 60); ctx.quadraticCurveTo(30, 34, 4, 32)
    ctx.quadraticCurveTo(30, 30, 32, 4); ctx.fill()

    const mat = new THREE.PointsMaterial({
      size: 0.095,
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: '#ffe29a'
    })
    this.sparkles = new THREE.Points(geo, mat)
    this.sparkles.visible = false
    this.group.add(this.sparkles)
  }

  triggerFloorRipple(x: number, z: number) {
    this.ripplePos.set(x, 0, z)
    this.rippleAge = 0
  }

  applyTheme(themeId: RoomThemeId, scene: THREE.Scene): RoomThemeConfig {
    this.currentTheme = themeId
    const cfg = ROOM_THEMES[themeId]
    scene.background = new THREE.Color(cfg.fogColor)

    this.sunLight.position.set(cfg.sunDir[0] * 4, cfg.sunDir[1] * 4, cfg.sunDir[2] * 4)
    this.sunLight.color.set(cfg.sunColor)
    this.sunLight.intensity = cfg.sunIntensity

    this.hemiLight.color.set(cfg.skyColor)
    this.hemiLight.groundColor.set(cfg.groundColor)
    this.hemiLight.intensity = cfg.ambientIntensity

    this.floorMat.uniforms.uSunColor.value.set(cfg.sunColor)
    this.floorMat.uniforms.uFogColor.value.set(cfg.fogColor)
    this.floorMat.uniforms.uDappleStrength.value = cfg.dappleStrength

    this.wallMat.uniforms.uWallColor.value.set(cfg.wallColor)
    this.wallMat.uniforms.uSunColor.value.set(cfg.sunColor)
    this.wallMat.uniforms.uFogColor.value.set(cfg.fogColor)
    this.wallMat.uniforms.uDappleStrength.value = cfg.dappleStrength

    return cfg
  }

  getTheme(): RoomThemeId {
    return this.currentTheme
  }

  setRetro(retro: boolean) {
    this.floorMat.uniforms.uRetro.value = retro ? 1 : 0
    this.wallMat.uniforms.uRetro.value = retro ? 1 : 0
  }

  update(
    dt: number,
    time: number,
    petPos: THREE.Vector3,
    petYaw: number,
    sitBlend: number,
    danceGlow: number,
    danceColor: string,
    beatPulse: number,
    pawWorld?: THREE.Vector4[]
  ) {
    this.floorMat.uniforms.uTime.value = time
    this.floorMat.uniforms.uPetPos.value.copy(petPos)
    this.floorMat.uniforms.uPetYaw.value = petYaw
    this.floorMat.uniforms.uPetSit.value = sitBlend
    if (pawWorld) {
      const arr = this.floorMat.uniforms.uPawShadow.value as THREE.Vector4[]
      for (let i = 0; i < 4; i++) arr[i].copy(pawWorld[i])
    }
    this.floorMat.uniforms.uDanceGlow.value = danceGlow
    this.floorMat.uniforms.uDanceColor.value.set(danceColor)

    if (this.rippleAge < 2.0) {
      this.rippleAge += dt
      this.floorMat.uniforms.uRippleAge.value = this.rippleAge
    }

    this.wallMat.uniforms.uTime.value = time

    // Gentle breeze swaying sheer curtain
    const cAttr = this.curtainMesh.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < cAttr.count; i++) {
      const bx = this.curtainGeoBase[i * 3]
      const by = this.curtainGeoBase[i * 3 + 1]
      const bz = this.curtainGeoBase[i * 3 + 2]
      const heightFactor = Math.max(0, (1.12 - by) / 2.25)
      const breeze = Math.sin(time * 1.15 + bx * 2.5 + by * 1.4) * 0.045 * heightFactor
      cAttr.setZ(i, bz + breeze)
    }
    cAttr.needsUpdate = true

    // Subtle playful spin if cat walks near toy ball!
    const dBall = Math.hypot(petPos.x - this.toyBall.position.x, petPos.z - this.toyBall.position.z)
    if (dBall < 0.25) {
      this.toyBall.rotation.z += dt * 4.5
    }

    // Beat-synced glowing star sparkles rising around the dancing pet!
    this.sparkles.visible = danceGlow > 0.05
    if (this.sparkles.visible) {
      const sAttr = this.sparkles.geometry.attributes.position as THREE.BufferAttribute
      const mat = this.sparkles.material as THREE.PointsMaterial
      mat.color.set(danceColor).lerp(new THREE.Color('#fff6d6'), 0.45)
      mat.size = 0.075 + beatPulse * 0.048
      for (let i = 0; i < sAttr.count; i++) {
        let x = sAttr.getX(i)
        let y = sAttr.getY(i)
        let z = sAttr.getZ(i)
        if (y < -1 || y > 0.85) {
          const ang = Math.random() * Math.PI * 2
          const rad = 0.16 + Math.random() * 0.42
          x = petPos.x + Math.cos(ang) * rad
          y = 0.04 + Math.random() * 0.35
          z = petPos.z + Math.sin(ang) * rad
          this.sparkleVel[i * 3] = (Math.random() - 0.5) * 0.09
          this.sparkleVel[i * 3 + 1] = 0.16 + Math.random() * 0.22
          this.sparkleVel[i * 3 + 2] = (Math.random() - 0.5) * 0.09
        } else {
          x += this.sparkleVel[i * 3] * dt
          y += this.sparkleVel[i * 3 + 1] * dt
          z += this.sparkleVel[i * 3 + 2] * dt
        }
        sAttr.setXYZ(i, x, y, z)
      }
      sAttr.needsUpdate = true
    }
  }
}
