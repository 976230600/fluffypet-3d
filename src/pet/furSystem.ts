import * as THREE from 'three'
import type { BrushPoint, PetMorphology } from '../types'
import { BONE_COUNT } from './skeleton'
import type { PetSurfaceData } from './sdfMesh'

export const MAX_BRUSH_POINTS = 8
export const MAX_STRANDS = 140000
export const DEFAULT_STRANDS = 105000
export const MIN_STRANDS = 45000

const COMMON_SKIN_GLSL = `
uniform mat4 uBoneMatrices[${BONE_COUNT}];
uniform vec4 uBrushPos[${MAX_BRUSH_POINTS}];   // xyz = pet-local point, w = active strength (0..1)
uniform vec4 uBrushDir[${MAX_BRUSH_POINTS}];   // xyz = stroke direction, w = radius
uniform float uTime;
uniform float uSoftness;
uniform float uRetro;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uInnerEarColor;

mat4 computeSkinMatrix(vec4 idx, vec4 w) {
  return uBoneMatrices[int(idx.x)] * w.x
       + uBoneMatrices[int(idx.y)] * w.y
       + uBoneMatrices[int(idx.z)] * w.z
       + uBoneMatrices[int(idx.w)] * w.w;
}

void evalBrushField(
  vec3 localPos,
  out float press,
  out vec3 strokeVec,
  out vec3 splayVec,
  out float ripple
) {
  press = 0.0;
  strokeVec = vec3(0.0);
  splayVec = vec3(0.0);
  ripple = 0.0;
  for (int i = 0; i < ${MAX_BRUSH_POINTS}; i++) {
    float s = uBrushPos[i].w;
    if (s <= 0.001) continue;
    vec3 diff = localPos - uBrushPos[i].xyz;
    float r = max(0.025, uBrushDir[i].w);
    float d2 = dot(diff, diff);
    float g = s * exp(-d2 / (r * r));
    press += g;
    strokeVec += uBrushDir[i].xyz * g;
    float dist = sqrt(d2 + 1e-6);
    // Outward soft parting valley directly beneath fingertip
    float partWeight = g * smoothstep(0.0, r * 0.55, dist) * (1.0 - smoothstep(r * 0.4, r * 1.6, dist));
    splayVec += (diff / dist) * partWeight;
    ripple += g * sin(dist * 75.0 - uTime * 9.0) * 0.14;
  }
  press = min(1.35, press);
}

vec3 shadeFurLight(vec3 albedo, vec3 worldPos, vec3 n, vec3 v, vec3 tangent, float strandT, float press) {
  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.55, 1.0, ndl);
  float skyFactor = n.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundColor, uSkyColor, skyFactor);

  // Root-to-tip volumetric ambient occlusion & gentle floor contact shading
  float rootAO = mix(0.68, 1.08, strandT);
  float floorAO = mix(0.86, 1.0, smoothstep(0.0, 0.038, worldPos.y));

  // Kajiya-Kay anisotropic silk sheen along fur direction!
  vec3 H = normalize(uSunDir + v);
  float tDotH = dot(tangent, H);
  float sinTH = sqrt(max(0.0, 1.0 - tDotH * tDotH));
  float specPrimary = pow(sinTH, 18.0) * 0.24;
  float specWarm = pow(sinTH, 6.0) * 0.085;

  // Golden sunlit backlit rim halo (creates unmistakable soft fuzzy silhouette!)
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.75) * (0.35 + 0.65 * max(0.0, ndl + 0.35));
  vec3 rimGlow = uSunColor * rim * (0.28 + 0.28 * strandT);

  // Subtle plush indentation shadow & warmer undercoat reveal when fingers press in
  float pressShade = 1.0 - 0.14 * min(1.0, press) * (1.0 - 0.5 * strandT);
  vec3 softTint = mix(albedo, albedo * vec3(1.06, 1.03, 0.99), min(1.0, press) * 0.25);

  vec3 col = softTint * (ambient * 0.88 + uSunColor * wrapDiff * 0.62) * rootAO * floorAO * pressShade;
  col += uSunColor * (specPrimary + specWarm * softTint) * (0.35 + 0.65 * wrapDiff) * (0.4 + 0.6 * strandT);
  col += rimGlow;

  // Gentle filmlike highlight roll-off so white fur never clips harshly
  return col / (1.0 + col * 0.16);
}
`

const UNDERCOAT_VS = `
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aFurParam;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;

${COMMON_SKIN_GLSL}

void main() {
  mat4 skinM = computeSkinMatrix(aSkinIndex, aSkinWeight);
  vec3 posedPos = (skinM * vec4(position, 1.0)).xyz;
  vec3 posedNorm = normalize(mat3(skinM) * normal);

  float press, ripple;
  vec3 strokeVec, splayVec;
  evalBrushField(posedPos, press, strokeVec, splayVec, ripple);

  // Soft plush skin compression under petting hand (indents slightly deeper than fur roots so silky fur ALWAYS covers skin smoothly!)
  posedPos -= posedNorm * (0.0082 * uSoftness * min(1.1, press));
  posedPos.y = max(0.001, posedPos.y);

  vec4 worldPos = modelMatrix * vec4(posedPos, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * posedNorm);
  vUv = uv;
  vFurParam = aFurParam;
  vPress = press;

  vec4 clip = projectionMatrix * viewMatrix * worldPos;
  if (uRetro > 0.5) {
    // Classic PS1 affine-style vertex snap!
    vec2 grid = vec2(160.0, 120.0);
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`

const UNDERCOAT_FS = `
uniform sampler2D uCoatTex;
uniform float uRetro;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uInnerEarColor;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;

void main() {
  vec3 n = normalize(vWorldNorm);
  vec3 v = normalize(cameraPosition - vWorldPos);
  vec3 albedo = texture2D(uCoatTex, vUv).rgb;
  // Blend pink inner ear inside front ear hollow
  albedo = mix(albedo, uInnerEarColor, vFurParam.y * 0.78);
  // Darken undercoat slightly so fur strands pop with lush plush depth
  albedo *= mix(0.84, 0.96, vFurParam.y);

  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.5, 1.0, ndl);
  vec3 ambient = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
  float floorAO = mix(0.86, 1.0, smoothstep(0.0, 0.038, vWorldPos.y));
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 3.0) * 0.22;

  vec3 col = albedo * (ambient * 0.86 + uSunColor * wrapDiff * 0.58) * floorAO * (1.0 - 0.16 * min(1.0, vPress));
  col += uSunColor * rim;
  col = col / (1.0 + col * 0.15);

  if (uRetro > 0.5) {
    // 15-bit PS1 ordered Bayer dither feel
    vec2 p = mod(floor(gl_FragCoord.xy), 2.0);
    float dither = (p.x * 2.0 + p.y - 1.5) / 48.0;
    col = floor((col + dither) * 24.0 + 0.5) / 24.0;
  }
  gl_FragColor = vec4(col, 1.0);
}
`

const FUR_VS = `
// Per-vertex ribbon coordinates: position.x = side (-1..1), position.y = t (0..1)
attribute vec3 aRootPos;
attribute vec3 aRootNorm;
attribute vec3 aRootFlow;
attribute vec2 aRootUv;
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aFurParam; // x=lenScale, y=innerEar, z=pawMask, w=seedClump
attribute vec4 aSeed;     // x=lenRand, y=liftRand, z=widthRand, w=shadeRand

uniform sampler2D uCoatTex;
uniform float uDensityWidth;

varying vec3 vColor;
varying float vAlpha;
varying float vT;
varying float vSide;

${COMMON_SKIN_GLSL}

void main() {
  mat4 skinM = computeSkinMatrix(aSkinIndex, aSkinWeight);
  mat3 skinR = mat3(skinM);

  vec3 p = (skinM * vec4(aRootPos, 1.0)).xyz;
  vec3 n = normalize(skinR * aRootNorm);
  vec3 flow = normalize(skinR * aRootFlow);

  vec3 worldRoot = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldNorm = normalize(mat3(modelMatrix) * n);
  vec3 viewDir = normalize(cameraPosition - worldRoot);

  // Backface cull strands far behind silhouette for huge GPU speed boost
  float facing = dot(viewDir, worldNorm);
  if (facing < -0.32 || uRetro > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float press, ripple;
  vec3 strokeVec, splayVec;
  evalBrushField(p, press, strokeVec, splayVec, ripple);

  // Base strand length (meters): sleek silky cat coat (~7mm on face/paws, ~1.5-2.2cm plush on chest/flanks/tail!)
  float strandLen = (0.0085 + 0.0088 * aSeed.x + 0.0042 * pow(aSeed.w, 8.0)) * aFurParam.x;
  if (strandLen < 0.0014) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  // Soft silky tuft grouping & smooth natural coat lay (hugs the cat's sleek anatomy instead of sticking out!)
  vec3 tuftJitter = vec3(
    sin(aRootPos.y * 280.0 + aRootPos.z * 210.0),
    cos(aRootPos.z * 260.0 + aRootPos.x * 190.0),
    sin(aRootPos.x * 240.0 + aRootPos.y * 220.0)
  ) * 0.095;

  float liftAmt = 0.13 + 0.15 * aSeed.y;
  vec3 d = normalize(flow + n * liftAmt + (aSeed.yzx - 0.5) * 0.22 + tuftJitter);

  // Gentle organic breathing micro-breeze on fur tips
  float breeze = sin(uTime * 1.85 + aRootPos.x * 16.0 + aRootPos.z * 14.0) * 0.032;
  d = normalize(d + vec3(0.0, breeze, breeze * 0.7));

  // === SOFT VELVET PETTING PHYSICS ===
  // 1) Root indents softly inward (kept 1.6mm ABOVE compressed undercoat skin so lush fur NEVER exposes a bald patch!)
  float pClamped = min(1.15, press);
  p -= n * (0.0066 * uSoftness * pClamped);

  // 2) Fur shaft combs luxuriously along the stroking direction + gently parts radially around fingertip!
  float brushMix = clamp(pClamped * 0.88 * uSoftness, 0.0, 0.90);
  vec3 strokedDir = strokeVec * 1.25 + splayVec * 0.72 + n * (0.08 * (1.0 - pClamped * 0.5));
  if (dot(strokedDir, strokedDir) > 1e-5) {
    strokedDir = normalize(strokedDir);
    d = normalize(mix(d, strokedDir, brushMix));
  }

  float side = position.x; // -1 or +1
  float t = position.y;    // 0 (root) .. 1 (silky tip)

  // Arch curve: rises softly from root and curves back into surrounding silky coat; under hand, tips trail flexibly!
  vec3 naturalArch = n * (0.095 + 0.06 * aSeed.y) * (1.0 - 0.78 * brushMix);
  vec3 tipTrail = (strokeVec * 0.36 + splayVec * 0.28 + n * ripple) * brushMix * uSoftness;
  vec3 localTip = p + strandLen * (d * t + 3.0 * t * (1.0 - t) * naturalArch + (t * t) * tipTrail);
  localTip.y = max(0.001, localTip.y);

  vec3 worldPos = (modelMatrix * vec4(localTip, 1.0)).xyz;
  vec3 worldDir = normalize(mat3(modelMatrix) * d);
  vec3 v = normalize(cameraPosition - worldPos);
  vec3 across = normalize(cross(v, worldDir) + vec3(1e-5));

  // Fine silky tapered hair ribbon width (ultra-plush fine strands like Niannian!)
  float camDist = length(cameraPosition - worldPos);
  float baseW = (0.00085 + 0.00058 * aSeed.z + camDist * 0.00056) * uDensityWidth;
  float taper = (1.0 - 0.90 * t * t);
  worldPos += across * (side * baseW * taper);

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);

  // Sample coat texture + subtle natural multi-tone strand variation!
  vec3 coatCol = texture2D(uCoatTex, aRootUv).rgb;
  coatCol = mix(coatCol, uInnerEarColor, aFurParam.y * 0.72);
  // Subtle silky multi-tone variation (softer contrast so coat reads as velvety plush, not noisy!)
  coatCol *= (0.91 + 0.16 * aSeed.w + 0.06 * t);

  vec3 perturbedN = normalize(worldNorm + (aSeed.yzx - 0.5) * 0.12 + worldDir * 0.16);
  vColor = shadeFurLight(coatCol, worldPos, perturbedN, v, worldDir, t, pClamped);
  vT = t;
  vSide = side;
  vAlpha = (0.86 + 0.14 * aSeed.x) * smoothstep(-0.32, 0.06, facing);
}
`

const FUR_FS = `
varying vec3 vColor;
varying float vAlpha;
varying float vT;
varying float vSide;

void main() {
  if (vAlpha <= 0.01) discard;
  // Soft feathered edges & tapered silky tip
  float edgeFade = 1.0 - 0.52 * abs(vSide);
  float tipFade = 1.0 - 0.42 * vT * vT;
  float a = vAlpha * edgeFade * tipFade;
  if (a < 0.08) discard;
  gl_FragColor = vec4(vColor, a);
}
`

// Deterministic fast PRNG for consistent strand layout across rebuilds
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class PetFurSystem {
  group = new THREE.Group()
  undercoatMesh!: THREE.Mesh
  furMesh!: THREE.Mesh
  undercoatMat!: THREE.ShaderMaterial
  furMat!: THREE.ShaderMaterial

  private brushPosArr: THREE.Vector4[]
  private brushDirArr: THREE.Vector4[]
  private strandCount = DEFAULT_STRANDS
  private totalAllocatedStrands = MAX_STRANDS
  private coatTex: THREE.Texture

  constructor(surface: PetSurfaceData, coatTex: THREE.Texture, morph: PetMorphology) {
    this.coatTex = coatTex
    const isMobileLike = typeof window !== 'undefined' && (
      window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 540
    )
    if (isMobileLike) {
      this.totalAllocatedStrands = 78000
      this.strandCount = 62000
    }
    this.brushPosArr = Array.from({ length: MAX_BRUSH_POINTS }, () => new THREE.Vector4(0, 0, 0, 0))
    this.brushDirArr = Array.from({ length: MAX_BRUSH_POINTS }, () => new THREE.Vector4(0, -1, 0, 0.065))
    this.build(surface, coatTex, morph)
  }

  private createSharedUniforms(coatTex: THREE.Texture, morph: PetMorphology) {
    const boneMats = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4())
    return {
      uBoneMatrices: { value: boneMats },
      uBrushPos: { value: this.brushPosArr },
      uBrushDir: { value: this.brushDirArr },
      uCoatTex: { value: coatTex },
      uTime: { value: 0 },
      uSoftness: { value: morph.furSoftness },
      uRetro: { value: 0 },
      uDensityWidth: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uSunColor: { value: new THREE.Color('#fff1d4') },
      uSkyColor: { value: new THREE.Color('#dce6f2') },
      uGroundColor: { value: new THREE.Color('#c89c78') },
      uInnerEarColor: { value: new THREE.Color(morph.innerEarColor) }
    }
  }

  build(surface: PetSurfaceData, coatTex: THREE.Texture, morph: PetMorphology) {
    this.dispose()
    this.coatTex = coatTex
    const shared = this.createSharedUniforms(coatTex, morph)

    // 1. Seamless Undercoat Skin Mesh
    this.undercoatMat = new THREE.ShaderMaterial({
      vertexShader: UNDERCOAT_VS,
      fragmentShader: UNDERCOAT_FS,
      uniforms: shared
    })
    this.undercoatMesh = new THREE.Mesh(surface.geometry, this.undercoatMat)
    this.undercoatMesh.frustumCulled = false
    this.group.add(this.undercoatMesh)

    // 2. 140,000-Strand GPU Instanced Tapered Fur Ribbons!
    const ribbonGeo = new THREE.InstancedBufferGeometry()
    // 4-row (3-segment) tapered ribbon: 8 vertices, 6 triangles
    const segs = 3
    const rPos: number[] = []
    const rIdx: number[] = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      rPos.push(-1, t, 0, 1, t, 0)
      if (s < segs) {
        const b = s * 2
        rIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
      }
    }
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3))
    ribbonGeo.setIndex(rIdx)

    // Compute triangle area CDF for uniform surface sampling (boosted slightly on face/chest/tail)
    const { positions, normals, uvs, skinIndices, skinWeights, furParams, furFlows, indices } = surface
    const triCount = indices.length / 3
    const cdf = new Float32Array(triCount)
    let totalArea = 0
    for (let t = 0; t < triCount; t++) {
      const i0 = indices[t * 3]
      const i1 = indices[t * 3 + 1]
      const i2 = indices[t * 3 + 2]
      const ax = positions[i1 * 3] - positions[i0 * 3]
      const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1]
      const az = positions[i1 * 3 + 2] - positions[i0 * 3 + 2]
      const bx = positions[i2 * 3] - positions[i0 * 3]
      const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1]
      const bz = positions[i2 * 3 + 2] - positions[i0 * 3 + 2]
      const cx = ay * bz - az * by
      const cy = az * bx - ax * bz
      const cz = ax * by - ay * bx
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz)
      // Slightly boost density on head/cheeks & paws so face looks ultra velvety
      const mx = (positions[i0 * 3] + positions[i1 * 3] + positions[i2 * 3]) / 3
      const weight = mx > 0.12 ? 1.35 : 1.0
      totalArea += area * weight
      cdf[t] = totalArea
    }

    const N = this.totalAllocatedStrands
    const aRootPos = new Float32Array(N * 3)
    const aRootNorm = new Float32Array(N * 3)
    const aRootFlow = new Float32Array(N * 3)
    const aRootUv = new Float32Array(N * 2)
    const aSkinIdx = new Float32Array(N * 4)
    const aSkinW = new Float32Array(N * 4)
    const aFurP = new Float32Array(N * 4)
    const aSeed = new Float32Array(N * 4)

    const rng = mulberry32(20261221)

    for (let s = 0; s < N; s++) {
      // Binary search CDF for area-uniform triangle selection
      const target = rng() * totalArea
      let lo = 0, hi = triCount - 1
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (cdf[mid] < target) lo = mid + 1
        else hi = mid
      }
      const i0 = indices[lo * 3]
      const i1 = indices[lo * 3 + 1]
      const i2 = indices[lo * 3 + 2]

      let r1 = rng(), r2 = rng()
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2 }
      const w0 = 1 - r1 - r2, w1 = r1, w2 = r2

      const p3 = s * 3
      aRootPos[p3]     = positions[i0 * 3] * w0 + positions[i1 * 3] * w1 + positions[i2 * 3] * w2
      aRootPos[p3 + 1] = positions[i0 * 3 + 1] * w0 + positions[i1 * 3 + 1] * w1 + positions[i2 * 3 + 1] * w2
      aRootPos[p3 + 2] = positions[i0 * 3 + 2] * w0 + positions[i1 * 3 + 2] * w1 + positions[i2 * 3 + 2] * w2

      let nx = normals[i0 * 3] * w0 + normals[i1 * 3] * w1 + normals[i2 * 3] * w2
      let ny = normals[i0 * 3 + 1] * w0 + normals[i1 * 3 + 1] * w1 + normals[i2 * 3 + 1] * w2
      let nz = normals[i0 * 3 + 2] * w0 + normals[i1 * 3 + 2] * w1 + normals[i2 * 3 + 2] * w2
      const nl = Math.hypot(nx, ny, nz) || 1
      aRootNorm[p3] = nx / nl; aRootNorm[p3 + 1] = ny / nl; aRootNorm[p3 + 2] = nz / nl

      let fx = furFlows[i0 * 3] * w0 + furFlows[i1 * 3] * w1 + furFlows[i2 * 3] * w2
      let fy = furFlows[i0 * 3 + 1] * w0 + furFlows[i1 * 3 + 1] * w1 + furFlows[i2 * 3 + 1] * w2
      let fz = furFlows[i0 * 3 + 2] * w0 + furFlows[i1 * 3 + 2] * w1 + furFlows[i2 * 3 + 2] * w2
      const fl = Math.hypot(fx, fy, fz) || 1
      aRootFlow[p3] = fx / fl; aRootFlow[p3 + 1] = fy / fl; aRootFlow[p3 + 2] = fz / fl

      aRootUv[s * 2]     = uvs[i0 * 2] * w0 + uvs[i1 * 2] * w1 + uvs[i2 * 2] * w2
      // Handle seamless UV wrap across v = 0/1 cleanly!
      const v0 = uvs[i0 * 2 + 1], v1 = uvs[i1 * 2 + 1], v2 = uvs[i2 * 2 + 1]
      const v1Adj = Math.abs(v1 - v0) > 0.5 ? v1 + (v0 > 0.5 ? 1 : -1) : v1
      const v2Adj = Math.abs(v2 - v0) > 0.5 ? v2 + (v0 > 0.5 ? 1 : -1) : v2
      let vInterp = v0 * w0 + v1Adj * w1 + v2Adj * w2
      vInterp = ((vInterp % 1) + 1) % 1
      aRootUv[s * 2 + 1] = vInterp

      // Take dominant vertex's bone indices & weights cleanly (guaranteed rigid consistency)
      const dom = w0 >= w1 && w0 >= w2 ? i0 : (w1 >= w2 ? i1 : i2)
      const p4 = s * 4
      aSkinIdx[p4]     = skinIndices[dom * 4]
      aSkinIdx[p4 + 1] = skinIndices[dom * 4 + 1]
      aSkinIdx[p4 + 2] = skinIndices[dom * 4 + 2]
      aSkinIdx[p4 + 3] = skinIndices[dom * 4 + 3]
      aSkinW[p4]       = skinWeights[dom * 4]
      aSkinW[p4 + 1]   = skinWeights[dom * 4 + 1]
      aSkinW[p4 + 2]   = skinWeights[dom * 4 + 2]
      aSkinW[p4 + 3]   = skinWeights[dom * 4 + 3]

      aFurP[p4]     = furParams[i0 * 4] * w0 + furParams[i1 * 4] * w1 + furParams[i2 * 4] * w2
      aFurP[p4 + 1] = furParams[i0 * 4 + 1] * w0 + furParams[i1 * 4 + 1] * w1 + furParams[i2 * 4 + 1] * w2
      aFurP[p4 + 2] = furParams[i0 * 4 + 2] * w0 + furParams[i1 * 4 + 2] * w1 + furParams[i2 * 4 + 2] * w2
      aFurP[p4 + 3] = rng()

      aSeed[p4]     = rng()
      aSeed[p4 + 1] = rng()
      aSeed[p4 + 2] = rng()
      aSeed[p4 + 3] = rng()
    }

    ribbonGeo.setAttribute('aRootPos', new THREE.InstancedBufferAttribute(aRootPos, 3))
    ribbonGeo.setAttribute('aRootNorm', new THREE.InstancedBufferAttribute(aRootNorm, 3))
    ribbonGeo.setAttribute('aRootFlow', new THREE.InstancedBufferAttribute(aRootFlow, 3))
    ribbonGeo.setAttribute('aRootUv', new THREE.InstancedBufferAttribute(aRootUv, 2))
    ribbonGeo.setAttribute('aSkinIndex', new THREE.InstancedBufferAttribute(aSkinIdx, 4))
    ribbonGeo.setAttribute('aSkinWeight', new THREE.InstancedBufferAttribute(aSkinW, 4))
    ribbonGeo.setAttribute('aFurParam', new THREE.InstancedBufferAttribute(aFurP, 4))
    ribbonGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 4))
    ribbonGeo.instanceCount = this.strandCount

    this.furMat = new THREE.ShaderMaterial({
      vertexShader: FUR_VS,
      fragmentShader: FUR_FS,
      uniforms: shared,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide
    })

    this.furMesh = new THREE.Mesh(ribbonGeo, this.furMat)
    this.furMesh.frustumCulled = false
    this.group.add(this.furMesh)
  }

  setCoatTexture(tex: THREE.Texture) {
    this.coatTex = tex
    this.undercoatMat.uniforms.uCoatTex.value = tex
    this.furMat.uniforms.uCoatTex.value = tex
  }

  setStrandCount(count: number) {
    this.strandCount = Math.max(MIN_STRANDS, Math.min(this.totalAllocatedStrands, Math.round(count)))
    const geo = this.furMesh.geometry as THREE.InstancedBufferGeometry
    geo.instanceCount = this.strandCount
    // Slightly widen strands if adaptive LOD drops strand count so coat stays lush & full
    const widthBoost = Math.min(1.45, Math.sqrt(DEFAULT_STRANDS / this.strandCount))
    this.furMat.uniforms.uDensityWidth.value = widthBoost
  }

  getStrandCount(): number {
    return this.strandCount
  }

  setLighting(sunDir: THREE.Vector3, sunCol: THREE.Color, skyCol: THREE.Color, groundCol: THREE.Color) {
    const u = this.undercoatMat.uniforms
    u.uSunDir.value.copy(sunDir).normalize()
    u.uSunColor.value.copy(sunCol)
    u.uSkyColor.value.copy(skyCol)
    u.uGroundColor.value.copy(groundCol)
  }

  setRetro(retro: boolean) {
    this.undercoatMat.uniforms.uRetro.value = retro ? 1 : 0
    this.furMesh.visible = !retro
  }

  update(time: number, boneMatrices: THREE.Matrix4[], brushTrail: BrushPoint[]) {
    const u = this.undercoatMat.uniforms
    u.uTime.value = time
    const targetMats = u.uBoneMatrices.value as THREE.Matrix4[]
    for (let i = 0; i < BONE_COUNT; i++) {
      targetMats[i].copy(boneMatrices[i])
    }
    for (let i = 0; i < MAX_BRUSH_POINTS; i++) {
      const bp = brushTrail[i]
      if (bp && bp.strength > 0.002) {
        this.brushPosArr[i].set(bp.x, bp.y, bp.z, bp.strength)
        this.brushDirArr[i].set(bp.dx, bp.dy, bp.dz, 0.068)
      } else {
        this.brushPosArr[i].set(0, 0, 0, 0)
      }
    }
  }

  dispose() {
    if (this.undercoatMesh) {
      this.undercoatMesh.geometry.dispose()
      this.undercoatMat.dispose()
    }
    if (this.furMesh) {
      this.furMesh.geometry.dispose()
      this.furMat.dispose()
    }
    this.group.clear()
  }
}
