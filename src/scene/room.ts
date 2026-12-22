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
    wallColor: '#d9c0ab',
    sunDir: [0.10, 0.74, 0.67],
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

// The room is aligned with the opening camera. Its walls are outside the
// walkable rectangle, including the corners and a full tail's length.
const ROOM_YAW = Math.PI / 2 - 0.75
const WALL_DISTANCE = 1.97
const WINDOW_LEFT = -1.68
const WINDOW_RIGHT = -0.51

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function tile(canvas: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

// Build a tile of quarter-sawn boards once. Vary the grain at three scales,
// steering the long fibres around each knot. All X periods close at the seam.
function createOakFloorTexture() {
  const rand = seeded(7108)
  const canvas = document.createElement('canvas')
  const w = canvas.width = 1536
  const h = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  const noise = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  function grain(x: number, y: number, period: number) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const u = x - ix, v = y - iy
    const a = ix & (period - 1), b = (ix + 1) & (period - 1)
    const c = (iy & 255) << 8, d = ((iy + 1) & 255) << 8
    return (noise[a+c] * (1-u) + noise[b+c] * u) * (1-v) +
      (noise[a+d] * (1-u) + noise[b+d] * u) * v
  }
  for (let row = 0; row < 8; row++) {
    const tone = (rand() - 0.5) * 21
    const joint = Math.floor((0.12 + row * 0.396) % 1 * w)
    const knotX = 240 + rand() * (w - 480), knotY = 32 + rand() * 64
    const bend = rand() * 7 + 3
    for (let y = 0; y < 128; y++) {
      const line = row * 128 + y
      for (let x = 0; x < w; x++) {
        const u = x / w
        const dx = (x - knotX) / 92, dy = (y - knotY) / 18
        const r2 = dx * dx + dy * dy
        const ring = r2 < 16 ? Math.exp(-r2) : 0
        const flow = line + bend * grain(u * 4, line * 0.012, 4) +
          1.9 * grain(u * 8, line * 0.064, 8) - 16 * dy * ring
        const wood = 20 * grain(u * 8, flow * 0.07, 8) + 21 * grain(u * 32, flow * 0.5, 32) +
          17 * grain(u * 128, flow * 1.7, 128) + (rand() - 0.5) * 12 - ring * 21
        const edge = Math.abs(x - joint)
        const seam = (y < 2 ? -33 : y === 2 ? -13 : y < 5 ? 12 : 0) +
          (edge === 0 ? -32 : edge === 1 ? -17 : edge === 2 ? -5 : 0)
        const value = tone + wood + seam
        const i = (line * w + x) * 4
        img.data[i] = 213 + value
        img.data[i + 1] = 165 + value * 0.96
        img.data[i + 2] = 119 + value * 0.8
        img.data[i + 3] = 255
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = tile(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// One soft, seamless shadow mask for both receivers. Twigs have alternating
// pairs of tapered leaves and a shared breeze, so patches move as a canopy.
function createCanopy() {
  const rand = seeded(6519)
  const canvas = document.createElement('canvas')
  const size = canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineCap = 'round'
  for (let i = 0; i < 95; i++) {
    const twig = new Path2D()
    const leaves = new Path2D()
    const length = 90 + rand() * 114
    const curve = rand() * 64 - 32
    twig.moveTo(0, 0)
    twig.quadraticCurveTo(length * 0.55, curve, length, 0)
    for (let j = 0; j < 9; j++) {
      const t = (j + 0.6) / 10
      const angle = (j % 2 ? 1 : -1) * (0.29 + rand() * 0.58)
      const leaf = new Path2D()
      const l = 30 + rand() * 45, r = l * (0.17 + rand() * 0.16)
      leaf.moveTo(0, 0)
      leaf.bezierCurveTo(l * 0.2, -r, l * 0.64, -r, l, 0)
      leaf.bezierCurveTo(l * 0.52, r, l * 0.28, r, 0, 0)
      leaves.addPath(leaf, new DOMMatrix().translate(length * t, 2 * t * (1 - t) * curve)
        .rotate(angle * 180 / Math.PI))
    }
    const x = rand() * size, y = rand() * size, a = -0.8 + (rand() - 0.5) * 2.8
    ctx.lineWidth = 2 + rand() * 6
    ctx.globalAlpha = 0.62 + 0.38 * rand()
    for (let dx = -size; dx <= size; dx += size) {
      for (let dy = -size; dy <= size; dy += size) {
        if (x+dx < -300 || x+dx > size+300 || y+dy < -300 || y+dy > size+300) continue
        ctx.setTransform(1, 0, 0, 1, x + dx, y + dy)
        ctx.rotate(a)
        ctx.stroke(twig)
        ctx.fill(leaves)
      }
    }
  }
  return tile(canvas)
}

const ROOM_VS = `
varying vec3 vWorldPos;
varying vec2 vPlank;
varying vec2 vWall;
varying float vRear;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vPlank = position.xz;
  vWall = vec2(dot(position.xz, vec2(-normal.z, normal.x)), world.y);
  vRear = max(0.0, -normal.z);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const LIGHTING = `
uniform sampler2D uCanopy;
uniform float uTime;
uniform vec3 uWallColor;
uniform vec3 uSunColor;
uniform float uDappleStrength;
uniform float uRetro;

vec3 baseboard() { return uWallColor * vec3(0.415, 0.286, 0.183); }
float sunlight(vec2 uv, float blur) {
  uv.x += 0.007 * sin(uTime * 0.82 + uv.y * 4.0);
  uv.y += 0.004 * sin(uTime * 0.71 + uv.x * 8.0);
  vec2 d = vec2(0.00057, 0.00028) * exp2(blur);
  float leaves = 0.25 * (
    textureLod(uCanopy, uv + d, blur).r +
    textureLod(uCanopy, uv - d, blur).r +
    textureLod(uCanopy, uv + vec2(-d.y, d.x), blur).r +
    textureLod(uCanopy, uv - vec2(-d.y, d.x), blur).r);
  float soft = textureLod(uCanopy, uv * 1.23 + 0.37, blur + 1.1).r;
  return (1.0 - smoothstep(0.03, 0.95, leaves)) * (1.0 - 0.68 * soft);
}
vec3 finishColor(vec3 col) {
  return uRetro > 0.5 ? floor(col * 26.0 + 0.5) / 26.0 : col;
}
`

const FLOOR_FS = `
${LIGHTING}
uniform sampler2D uOakTex;
uniform vec3 uPetPos;
uniform float uPetYaw;
uniform float uPetSit;
uniform vec4 uBodyShadow[11];
uniform vec4 uPawShadow[4];
uniform vec2 uShadowSlope;
uniform vec3 uRipplePos;
uniform float uRippleAge;
uniform float uDanceGlow;
uniform vec3 uDanceColor;
varying vec3 vWorldPos;
varying vec2 vPlank;

void main() {
  vec2 p = vWorldPos.xz;
  vec2 plank = vPlank;
  // Keep the wood grain sharp at the subject and soften it near the wall.
  float focus = distance(cameraPosition, vWorldPos) - distance(cameraPosition, uPetPos);
  float blur = smoothstep(0.045, 0.43, abs(focus) * (focus < 0.0 ? 1.58 : 0.69));
  vec2 uv = plank * vec2(0.81, 0.87) + vec2(0.52, 0.443);
  vec3 oak = texture2D(uOakTex, uv, blur * 3.3).rgb;
  vec2 lightUV = plank * vec2(0.81, 0.52) + vec2(0.4, 0.65);
  float sun = sunlight(lightUV, 3.35 + 0.92 * blur);
  // Light streams from the left, broken by the canopy and a window rail.
  float x = plank.x + 0.045 * plank.y;
  float pool = 1.0 - smoothstep(-0.36, 0.05, x);
  float rail = smoothstep(0.015, 0.074, abs(plank.y + 0.15 * plank.x + 0.62));
  float lit = pool * (0.17 + 0.83 * sun) * (0.32 + 0.68 * rail);
  vec3 col = oak * (uWallColor * vec3(1.24, 1.63, 2.03) + 0.06);
  col += (oak + 0.25) * uSunColor * lit * uDappleStrength * 0.62;
  // A satin finish catches more of the window at grazing angles.
  col += uSunColor * vec3(0.14, 0.10, 0.055) * pool * uDappleStrength *
    (0.45 + 0.55 * smoothstep(-0.2, 0.48, focus));

  // Match the skirting at the perimeter, including a soft shadow along the joint.
  float edge = max(abs(plank.x), abs(plank.y));
  float joint = smoothstep(${WALL_DISTANCE - 0.36}, ${WALL_DISTANCE} + 0.03, edge);
  col = mix(col, baseboard() * 0.82, joint * joint);
  vec2 rel = p - uPetPos.xz;
  if (uDanceGlow > 0.01) col += uDanceColor * exp(-dot(rel, rel) * 3.4) * uDanceGlow * 0.28;

  // A narrow pad print sits inside a much softer penumbra. The print vanishes
  // during toe-off while the wider shadow follows the raised paw.
  float c = cos(uPetYaw), s = sin(uPetYaw);
  mat2 toPet = mat2(c, s, -s, c);
  float paws = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 paw = uPawShadow[i];
    vec2 q = toPet * (p - paw.xz);
    float h = max(paw.y - 0.016, 0.0);
    vec2 pad = q / vec2(0.031, 0.024);
    float contact = 0.68 * exp(-dot(pad,pad) - 112.0 * h);
    float penumbra = 0.32 * exp(-dot(q,q) / 0.0024);
    paws = max(paws, (contact + penumbra) * paw.w);
  }

  float closeShadow = 0.0, castShadow = 0.0;
  for (int i = 0; i < 10; i++) {
    vec4 part = uBodyShadow[i];
    if(i>=4){
      vec4 next=uBodyShadow[i+1];
      vec2 axis=next.xz-part.xz;
      float t=clamp(dot(p-part.xz,axis)/max(dot(axis,axis),1.e-8),0.,1.);
      part=mix(part,next,t);
    }
    vec2 q = p - part.xz;
    float h = max(0.0, part.y - part.w);
    vec2 nearPart = q / (part.w * 1.08);
    closeShadow = max(closeShadow, exp(-dot(nearPart,nearPart) - 29.0 * h));
    vec2 projected = (q + part.y * uShadowSlope) / (part.w + 0.47 * part.y);
    castShadow = max(castShadow, exp(-dot(projected,projected)) * (1.0 - 0.92 * h));
  }
  vec2 under = toPet * rel / vec2(0.19, 0.13);
  float ambient = exp(-dot(under, under)) * mix(0.29, 0.55, uPetSit);
  float shade = (1.0 - ambient) * (1.0 - 0.74 * closeShadow) *
    (1.0 - 0.94 * paws) * (1.0 - 0.61 * castShadow);
  col *= mix(vec3(0.033, 0.025, 0.022), vec3(1.0), shade);

  if (uRippleAge >= 0.0 && uRippleAge < 1.6) {
    float rd = length(p - uRipplePos.xz);
    float ring = (rd - 0.03 - uRippleAge * 0.22) * 28.0;
    float fade = 1.0 - uRippleAge / 1.6;
    float stamp = (exp(-ring * ring) + exp(-rd * rd * 420.0)) * fade;
    col = mix(col, vec3(1.0, 0.78, 0.36), clamp(stamp * 0.85, 0.0, 0.9));
  }
  gl_FragColor = vec4(finishColor(col), 1.0);
  #include <colorspace_fragment>
}
`

const WALL_FS = `
${LIGHTING}
varying vec2 vWall;
varying float vRear;
void main() {
  float x = vWall.x, y = vWall.y;
  float pool = 1.0 - smoothstep(0.14, 0.93, abs(x - 0.54 * y + 0.47));
  vec2 leafUV = vec2(0.51 * (x - 0.68 * y), y * 0.67) + vec2(0.73, 0.065);
  float sun = sunlight(leafUV, 3.57);
  float height = smoothstep(0.025, 0.49, y);
  vec3 col = uWallColor * mix(0.64, 1.015, height);
  col += uSunColor * uDappleStrength * (0.10 + 0.9 * pool) * (0.3 + height * 0.7) *
    (sun * 0.37 + 0.015);
  vec3 trim = baseboard() * mix(0.74, 1.1, smoothstep(0.0, 0.105, y));
  trim += uSunColor * uDappleStrength * (0.14 + 0.4 * sun) * pool * vec3(0.12, 0.088, 0.041);
  col = mix(trim, col, smoothstep(0.077, 0.121, y));

  // Soft return on the wooden window surround, behind the linen.
  if (vRear > 0.5) {
    float inset = min(x - (${WINDOW_LEFT}), ${WINDOW_RIGHT} - x);
    float frame = smoothstep(-0.041, -0.009, inset);
    col = mix(col, baseboard() * 1.22, frame);
    vec3 glass = uWallColor * 1.1 + uSunColor * uDappleStrength * 0.47;
    col = mix(col, glass, smoothstep(0.004, 0.047, inset) * smoothstep(0.0, 0.06, y));
  }
  gl_FragColor = vec4(finishColor(col), 1.0);
  #include <colorspace_fragment>
}
`

const CURTAIN_VS = `
uniform float uTime;
varying vec2 vUv;
varying float vFold;
void main() {
  vec3 p = position;
  float hem = 1.0 - uv.y;
  float wave = sin(uTime * 0.68 + position.x * 3.4 + position.y * 1.3) * hem * hem;
  float phase = 62.0 * p.x + 0.94 * sin(p.x * 13.4 + p.y) + wave * 0.39;
  p.x += 0.007 * wave;
  p.z += 0.026 * sin(phase) + 0.017 * wave;
  p.y += hem * hem * (0.007 * cos(phase) + 0.010 * sin(21.0 * p.x));
  vUv = uv;
  vFold = phase;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

const CURTAIN_FS = `
${LIGHTING}
varying vec2 vUv;
varying float vFold;
void main() {
  float soft = sin(vFold) * 0.16 - cos(2.0 * vFold - 0.58) * 0.032;
  float glow = sunlight(vUv * vec2(0.46, 1.08), 4.0);
  float edge = smoothstep(0.0, 0.024, min(vUv.x, 1.0 - vUv.x));
  float hem = smoothstep(0.0, 0.014, vUv.y);
  float light = (0.69 + soft + glow * 0.27 + sin(vUv.y * 16.0) * 0.086);
  light *= mix(0.5, 1.0, smoothstep(0.0, 0.068, vUv.y));
  vec3 linen = uWallColor * vec3(1.04, 1.28, 1.42) + uSunColor * 0.22 * uDappleStrength;
  gl_FragColor = vec4(finishColor(linen * light), edge * hem);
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

  private sparkles!: THREE.Points
  private sparkleVel: Float32Array
  private ripplePos = new THREE.Vector3()
  private rippleAge = 99
  private currentTheme: RoomThemeId = 'sunroom'

  constructor(scene: THREE.Scene) {
    this.sparkleVel = new Float32Array(60 * 3)
    this.buildLights(scene)
    this.buildRoom()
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
    const theme = ROOM_THEMES.sunroom
    const lighting = {
      uTime: { value: 0 },
      uCanopy: { value: createCanopy() },
      uWallColor: { value: new THREE.Color(theme.wallColor) },
      uSunColor: { value: new THREE.Color(theme.sunColor) },
      uDappleStrength: { value: theme.dappleStrength },
      uRetro: { value: 0 }
    }

    this.floorMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VS,
      fragmentShader: FLOOR_FS,
      uniforms: {
        ...lighting,
        uOakTex: { value: createOakFloorTexture() },
        uPetPos: { value: new THREE.Vector3() },
        uPetYaw: { value: 0 },
        uPetSit: { value: 1 },
        uShadowSlope: { value: new THREE.Vector2() },
        uBodyShadow: { value: Array.from({ length: 11 }, () => new THREE.Vector4(0, 1, 0, 0.05)) },
        uPawShadow: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uRipplePos: { value: this.ripplePos },
        uRippleAge: { value: 99 },
        uDanceGlow: { value: 0 },
        uDanceColor: { value: new THREE.Color('#ffaa66') }
      }
    })
    const floor = new THREE.PlaneGeometry(6.5, 6.5).rotateX(-Math.PI * 0.5)
    this.floorMesh = new THREE.Mesh(floor, this.floorMat)
    this.floorMesh.rotation.y = ROOM_YAW
    this.group.add(this.floorMesh)

    // Single-sided walls let an orbit camera pass outside without occluding
    // the pet. Nothing protrudes onto the floor inside the walking area.
    const room = new THREE.Group()
    room.rotation.y = ROOM_YAW
    this.group.add(room)
    this.wallMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VS,
      fragmentShader: WALL_FS,
      side: THREE.BackSide,
      uniforms: lighting
    })
    const span = WALL_DISTANCE * 2
    const walls = new THREE.Mesh(new THREE.BoxGeometry(span, 4, span), this.wallMat)
    walls.position.y = 1.95
    room.add(walls)

    const linen = new THREE.Mesh(
      new THREE.PlaneGeometry(WINDOW_RIGHT - WINDOW_LEFT, 2.36, 168, 24),
      new THREE.ShaderMaterial({
        vertexShader: CURTAIN_VS,
        fragmentShader: CURTAIN_FS,
        transparent: true,
        depthWrite: false,
        uniforms: lighting
      })
    )
    linen.position.set((WINDOW_LEFT + WINDOW_RIGHT) / 2, 1.177, -WALL_DISTANCE + 0.078)
    room.add(linen)
  }

  private buildDanceSparkles() {
    const count = 26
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

    // The walls, linen and floor share the same light and time uniforms.
    const u = this.floorMat.uniforms
    u.uWallColor.value.set(cfg.wallColor)
    u.uSunColor.value.set(cfg.sunColor)
    u.uDappleStrength.value = cfg.dappleStrength
    u.uShadowSlope.value.set(cfg.sunDir[0] / cfg.sunDir[1], cfg.sunDir[2] / cfg.sunDir[1])

    return cfg
  }

  getTheme(): RoomThemeId {
    return this.currentTheme
  }

  setRetro(retro: boolean) {
    this.floorMat.uniforms.uRetro.value = retro ? 1 : 0
  }

  setBodyShadow(index: number, position: THREE.Vector3, radius: number) {
    this.floorMat.uniforms.uBodyShadow.value[index].set(position.x, position.y, position.z, radius)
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

    // Beat-synced glowing star sparkles rising around the dancing pet!
    this.sparkles.visible = danceGlow > 0.05
    if (this.sparkles.visible) {
      const sAttr = this.sparkles.geometry.attributes.position as THREE.BufferAttribute
      const mat = this.sparkles.material as THREE.PointsMaterial
      mat.color.set(danceColor).lerp(new THREE.Color('#fff6d6'), 0.45)
      mat.size = 0.033 + beatPulse * 0.014
      mat.opacity = 0.66 * danceGlow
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
