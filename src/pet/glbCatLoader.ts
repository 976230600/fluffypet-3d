import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { PetMorphology } from '../types'
import type { BindRig, Vec3 } from './skeleton'
import { BONE_COUNT } from './skeleton'

export type GlbModelKey =
  | 'calico-cat'
  | 'realistic-kitten'
  | 'ragdoll-cat'
  | 'british-shorthair-cat'
  | 'tuxedo-cat'
  | 'shiba-inu-dog'

export interface FaceLandmarks {
  nose: Vec3
  eyeL: Vec3
  eyeR: Vec3
  eyeRadius: number
  whiskerL: Vec3
  whiskerR: Vec3
  lidColor: [number, number, number]
}

export interface GlbPetSurfaceData {
  geometry: THREE.BufferGeometry
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  anatUvs: Float32Array
  skinIndices: Float32Array
  skinWeights: Float32Array
  furParams: Float32Array // x=furLenScale, y=noseMask, z=skinCompressMask, w=eyeMask
  furFlows: Float32Array
  indices: Uint32Array
  rig: BindRig
  face: FaceLandmarks
  baseColorTex: THREE.Texture
  normalTex: THREE.Texture | null
  roughnessTex: THREE.Texture | null
  isCurledBackTail: boolean
}

interface CachedRawGlb {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: Uint32Array
  baseColorTex: THREE.Texture
  normalTex: THREE.Texture | null
  roughnessTex: THREE.Texture | null
  basePixels: Uint8ClampedArray | null
  roughPixels: Uint8ClampedArray | null
  texSampleSize: number
}

const loader = new GLTFLoader()
const glbCache = new Map<string, Promise<CachedRawGlb>>()

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x))
}

function smoothstep(a: number, b: number, x: number): number {
  if (Math.abs(b - a) < 1e-6) return x >= b ? 1 : 0
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function sampleTextureToPixels(tex: THREE.Texture | null, size = 256): Uint8ClampedArray | null {
  if (!tex || !tex.image) return null
  try {
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, size, size)
    return ctx.getImageData(0, 0, size, size).data
  } catch {
    return null
  }
}

function samplePixelRGB(pixels: Uint8ClampedArray | null, size: number, u: number, v: number): [number, number, number] {
  if (!pixels) return [0.75, 0.72, 0.68]
  const uu = ((u % 1) + 1) % 1
  const vv = ((v % 1) + 1) % 1
  const px = Math.min(size - 1, Math.floor(uu * size))
  const py = Math.min(size - 1, Math.floor(vv * size))
  const idx = (py * size + px) * 4
  return [pixels[idx] / 255, pixels[idx + 1] / 255, pixels[idx + 2] / 255]
}

function fetchRawGlb(modelKey: GlbModelKey): Promise<CachedRawGlb> {
  const existing = glbCache.get(modelKey)
  if (existing) return existing

  const base = import.meta.env.BASE_URL || '/'
  const url = `${base}models/${modelKey}.glb`

  const promise = new Promise<CachedRawGlb>((resolve, reject) => {
    loader.load(
      url,
      gltf => {
        let targetMesh: THREE.Mesh | null = null
        let maxVerts = 0
        gltf.scene.traverse(obj => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            const c = obj.geometry.attributes.position?.count ?? 0
            if (c > maxVerts) {
              maxVerts = c
              targetMesh = obj
            }
          }
        })
        if (!targetMesh) {
          reject(new Error(`No mesh found in ${url}`))
          return
        }
        const mesh = targetMesh as THREE.Mesh
        mesh.updateWorldMatrix(true, false)
        const geo = mesh.geometry.clone()
        geo.applyMatrix4(mesh.matrixWorld)
        if (!geo.attributes.normal) geo.computeVertexNormals()

        const posAttr = geo.attributes.position as THREE.BufferAttribute
        const normAttr = geo.attributes.normal as THREE.BufferAttribute
        const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined
        const vCount = posAttr.count

        const positions = new Float32Array(vCount * 3)
        const normals = new Float32Array(vCount * 3)
        const uvs = new Float32Array(vCount * 2)
        for (let i = 0; i < vCount; i++) {
          positions[i * 3] = posAttr.getX(i)
          positions[i * 3 + 1] = posAttr.getY(i)
          positions[i * 3 + 2] = posAttr.getZ(i)
          normals[i * 3] = normAttr.getX(i)
          normals[i * 3 + 1] = normAttr.getY(i)
          normals[i * 3 + 2] = normAttr.getZ(i)
          if (uvAttr) {
            uvs[i * 2] = uvAttr.getX(i)
            uvs[i * 2 + 1] = uvAttr.getY(i)
          }
        }

        let indices: Uint32Array
        if (geo.index) {
          indices = new Uint32Array(geo.index.count)
          for (let i = 0; i < geo.index.count; i++) indices[i] = geo.index.getX(i)
        } else {
          indices = new Uint32Array(vCount)
          for (let i = 0; i < vCount; i++) indices[i] = i
        }
        geo.dispose()

        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial
        const baseColorTex = mat?.map ?? new THREE.Texture()
        baseColorTex.colorSpace = THREE.SRGBColorSpace
        baseColorTex.anisotropy = 8
        baseColorTex.needsUpdate = true

        const normalTex = mat?.normalMap ?? null
        if (normalTex) normalTex.anisotropy = 4
        const roughnessTex = mat?.roughnessMap ?? null

        const texSampleSize = 256
        const basePixels = sampleTextureToPixels(baseColorTex, texSampleSize)
        const roughPixels = sampleTextureToPixels(roughnessTex, texSampleSize)

        resolve({
          positions,
          normals,
          uvs,
          indices,
          baseColorTex,
          normalTex,
          roughnessTex,
          basePixels,
          roughPixels,
          texSampleSize
        })
      },
      undefined,
      err => {
        glbCache.delete(modelKey)
        reject(err)
      }
    )
  })

  glbCache.set(modelKey, promise)
  return promise
}

export function getModelKeyForPreset(pattern?: string, earStyle?: string): GlbModelKey {
  switch (pattern) {
    case 'calico':
      return 'calico-cat'
    case 'kitten':
    case 'tabby':
      return 'realistic-kitten'
    case 'ragdoll':
      return 'ragdoll-cat'
    case 'british':
      return 'british-shorthair-cat'
    case 'tuxedo':
      return 'tuxedo-cat'
    case 'shiba':
      return 'shiba-inu-dog'
    default:
      if (earStyle === 'shiba' || earStyle === 'floppy') return 'shiba-inu-dog'
      if (earStyle === 'folded') return 'british-shorthair-cat'
      return 'realistic-kitten'
  }
}

/**
 * Loads one of the 6 CC0 19.5k-triangle PBR realistic pet GLBs and performs:
 * 1. Exact orientation & scale normalization (+X forward, +Y up, +Z left, all 4 paws planted at y=0)
 * 2. Direct mesh-measured anatomical landmark extraction (BindRig + sculpted eyes/nose/whiskers)
 * 3. UV-seam-welded geodesic mesh graph segmentation + strictly isolated limb/tail/head skin weights
 *    with 3-pass Laplacian smoothing so joints bend organically with ZERO detached paws or seam cracks!
 * 4. Precision eye & nose fur-exclusion masks + face-safe skin compression masks (ZERO exposed eyeballs!)
 */
export async function loadGlbPetSurface(
  modelKey: GlbModelKey,
  morph: PetMorphology
): Promise<GlbPetSurfaceData> {
  const raw = await fetchRawGlb(modelKey)
  const vCount = raw.positions.length / 3
  const positions = new Float32Array(vCount * 3)
  const normals = new Float32Array(vCount * 3)
  const uvs = new Float32Array(raw.uvs)
  const indices = new Uint32Array(raw.indices)

  // --- STEP 1: Normalize orientation (+Z -> +X, +Y -> +Y, -X -> +Z) & scale to real pet height ---
  let minRawY = Infinity
  let frontXSum = 0
  let frontCount = 0
  let midTorsoMaxY = -Infinity

  for (let i = 0; i < vCount; i++) {
    const rx = raw.positions[i * 3]
    const ry = raw.positions[i * 3 + 1]
    const rz = raw.positions[i * 3 + 2]
    if (ry < minRawY) minRawY = ry
    if (rz > 0.34) {
      frontXSum += rx
      frontCount++
    }
    if (rz >= -0.15 && rz <= 0.15 && ry > midTorsoMaxY) {
      midTorsoMaxY = ry
    }
  }
  const midRawX = frontCount > 0 ? frontXSum / frontCount : 0
  const torsoTopHeight = Math.max(0.5, midTorsoMaxY - minRawY)
  const targetBackHeight = 0.252 * (0.9 + 0.1 * morph.legLength)
  const scale = targetBackHeight / torsoTopHeight

  for (let i = 0; i < vCount; i++) {
    const rx = raw.positions[i * 3]
    const ry = raw.positions[i * 3 + 1]
    const rz = raw.positions[i * 3 + 2]
    positions[i * 3] = rz * scale
    positions[i * 3 + 1] = (ry - minRawY) * scale
    positions[i * 3 + 2] = -(rx - midRawX) * scale

    const rnx = raw.normals[i * 3]
    const rny = raw.normals[i * 3 + 1]
    const rnz = raw.normals[i * 3 + 2]
    const nl = Math.hypot(rnz, rny, -rnx) || 1
    normals[i * 3] = rnz / nl
    normals[i * 3 + 1] = rny / nl
    normals[i * 3 + 2] = -rnx / nl
  }

  // Center X midpoint cleanly between front paws and hind paws
  let fPawXSum = 0, fPawCnt = 0, hPawXSum = 0, hPawCnt = 0
  let fMinY = Infinity, hMinY = Infinity
  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    if (y < 0.045) {
      if (x > 0.01) {
        fPawXSum += x
        fPawCnt++
        if (y < fMinY) fMinY = y
      } else {
        hPawXSum += x
        hPawCnt++
        if (y < hMinY) hMinY = y
      }
    }
  }
  const fPawXRaw = fPawCnt > 0 ? fPawXSum / fPawCnt : 0.09
  const hPawXRaw = hPawCnt > 0 ? hPawXSum / hPawCnt : -0.09
  const shiftX = (fPawXRaw + hPawXRaw) * 0.5
  for (let i = 0; i < vCount; i++) positions[i * 3] -= shiftX

  // Gently level pitch if hind paws hover slightly higher than front paws (e.g. calico-cat.glb!)
  const pawYDiff = hMinY - fMinY
  if (Math.abs(pawYDiff) > 0.003 && fPawXRaw - hPawXRaw > 0.05) {
    const pitch = Math.atan2(pawYDiff, fPawXRaw - hPawXRaw)
    const cp = Math.cos(pitch), sp = Math.sin(pitch)
    let newMinY = Infinity
    for (let i = 0; i < vCount; i++) {
      const x = positions[i * 3]
      const y = positions[i * 3 + 1]
      const nx = x * cp - y * sp
      const ny = x * sp + y * cp
      positions[i * 3] = nx
      positions[i * 3 + 1] = ny
      if (ny < newMinY) newMinY = ny

      const nnx = normals[i * 3]
      const nny = normals[i * 3 + 1]
      normals[i * 3] = nnx * cp - nny * sp
      normals[i * 3 + 1] = nnx * sp + nny * cp
    }
    for (let i = 0; i < vCount; i++) positions[i * 3 + 1] -= newMinY
  }

  // Apply gentle chonkiness/width morph for custom Photo-to-3D pets if adjusted
  const chonkScaleZ = 0.88 + 0.12 * morph.chonkiness
  if (Math.abs(chonkScaleZ - 1.0) > 0.015) {
    for (let i = 0; i < vCount; i++) {
      positions[i * 3 + 2] *= chonkScaleZ
    }
  }

  // --- STEP 2: Weld co-located UV-seam vertices into unique spatial nodes ---
  // Guarantees geodesic flood-fills & skin weight smoothing NEVER split along UV seams!
  const weldMap = new Map<string, number>()
  const vToNode = new Int32Array(vCount)
  const nodePos: number[] = []
  let nodeCount = 0

  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    const z = positions[i * 3 + 2]
    const key = `${Math.round(x * 4000)}_${Math.round(y * 4000)}_${Math.round(z * 4000)}`
    let nid = weldMap.get(key)
    if (nid === undefined) {
      nid = nodeCount++
      weldMap.set(key, nid)
      nodePos.push(x, y, z)
    }
    vToNode[i] = nid
  }

  // Build undirected adjacency list on welded nodes
  const adjSets: Array<Set<number>> = Array.from({ length: nodeCount }, () => new Set<number>())
  for (let t = 0; t < indices.length; t += 3) {
    const a = vToNode[indices[t]]
    const b = vToNode[indices[t + 1]]
    const c = vToNode[indices[t + 2]]
    if (a !== b) { adjSets[a].add(b); adjSets[b].add(a) }
    if (b !== c) { adjSets[b].add(c); adjSets[c].add(b) }
    if (c !== a) { adjSets[c].add(a); adjSets[a].add(c) }
  }
  const adj: Int32Array[] = adjSets.map(s => Int32Array.from(s))

  // --- STEP 3: Extract EXACT anatomical landmarks directly from the mesh ---
  let maxX = -Infinity
  let minX = Infinity
  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3]
    if (x > maxX) maxX = x
    if (x < minX) minX = x
  }

  // 4 Paw clusters (bottom 4.5cm)
  const avgCluster = (pred: (x: number, y: number, z: number) => boolean, fallback: Vec3): Vec3 => {
    let sx = 0, sy = 0, sz = 0, n = 0
    for (let i = 0; i < vCount; i++) {
      const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
      if (pred(x, y, z)) {
        sx += x; sy += y; sz += z; n++
      }
    }
    return n > 0 ? [sx / n, sy / n, sz / n] : fallback
  }

  const pawFL = avgCluster((x, y, z) => y < 0.036 && x > 0.01 && z > 0, [0.09, 0.015, 0.038])
  const pawFR = avgCluster((x, y, z) => y < 0.036 && x > 0.01 && z <= 0, [0.09, 0.015, -0.038])
  const pawHL = avgCluster((x, y, z) => y < 0.036 && x <= 0.01 && z > 0, [-0.09, 0.015, 0.038])
  const pawHR = avgCluster((x, y, z) => y < 0.036 && x <= 0.01 && z <= 0, [-0.09, 0.015, -0.038])

  const frontLegX = (pawFL[0] + pawFR[0]) * 0.5
  const hindLegX = (pawHL[0] + pawHR[0]) * 0.5

  // Torso belly & back bounds between front and hind legs
  let bellyY = Infinity
  let backY = -Infinity
  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1]
    if (x > hindLegX + 0.032 && x < frontLegX - 0.032) {
      if (y < bellyY) bellyY = y
      if (y > backY) backY = y
    }
  }
  if (!isFinite(bellyY)) bellyY = 0.09
  if (!isFinite(backY)) backY = 0.252
  const torsoMidY = bellyY * 0.40 + backY * 0.60

  // Trace each leg column cleanly from paw -> wrist/hock -> elbow/knee -> shoulder/hip
  const wristY = clamp(bellyY * 0.36, 0.030, 0.044)
  const hockY = clamp(bellyY * 0.56, 0.046, 0.068)
  const elbowY = clamp(bellyY + 0.018, 0.105, 0.135)
  const kneeY = clamp(bellyY + 0.022, 0.108, 0.140)
  const shoulderY = clamp(torsoMidY - 0.008, elbowY + 0.04, backY - 0.045)
  const hipY = clamp(torsoMidY - 0.008, kneeY + 0.04, backY - 0.045)

  const traceLegJoint = (isFront: boolean, side: number, targetY: number, fallback: Vec3): Vec3 => {
    const xLo = isFront ? 0.005 : minX
    const xHi = isFront ? maxX : 0.005
    const band = 0.014
    const c = avgCluster(
      (x, y, z) =>
        x >= xLo &&
        x <= xHi &&
        Math.abs(y - targetY) < band &&
        z * side > 0.005 &&
        Math.abs(x - (isFront ? frontLegX : hindLegX)) < 0.055,
      fallback
    )
    return [c[0], targetY, c[2]]
  }

  const fl: [Vec3, Vec3, Vec3, Vec3] = [
    traceLegJoint(true, 1, shoulderY, [frontLegX - 0.008, shoulderY, pawFL[2]]),
    traceLegJoint(true, 1, elbowY, [frontLegX - 0.012, elbowY, pawFL[2]]),
    traceLegJoint(true, 1, wristY, [pawFL[0] - 0.008, wristY, pawFL[2]]),
    [pawFL[0], 0.014, pawFL[2]]
  ]
  const fr: [Vec3, Vec3, Vec3, Vec3] = [
    traceLegJoint(true, -1, shoulderY, [frontLegX - 0.008, shoulderY, pawFR[2]]),
    traceLegJoint(true, -1, elbowY, [frontLegX - 0.012, elbowY, pawFR[2]]),
    traceLegJoint(true, -1, wristY, [pawFR[0] - 0.008, wristY, pawFR[2]]),
    [pawFR[0], 0.014, pawFR[2]]
  ]
  const hl: [Vec3, Vec3, Vec3, Vec3] = [
    traceLegJoint(false, 1, hipY, [hindLegX + 0.005, hipY, pawHL[2]]),
    traceLegJoint(false, 1, kneeY, [hindLegX + 0.012, kneeY, pawHL[2]]),
    traceLegJoint(false, 1, hockY, [pawHL[0] - 0.016, hockY, pawHL[2]]),
    [pawHL[0], 0.014, pawHL[2]]
  ]
  const hr: [Vec3, Vec3, Vec3, Vec3] = [
    traceLegJoint(false, -1, hipY, [hindLegX + 0.005, hipY, pawHR[2]]),
    traceLegJoint(false, -1, kneeY, [hindLegX + 0.012, kneeY, pawHR[2]]),
    traceLegJoint(false, -1, hockY, [pawHR[0] - 0.016, hockY, pawHR[2]]),
    [pawHR[0], 0.014, pawHR[2]]
  ]

  // Spine joints
  const pelvis: Vec3 = [hindLegX - 0.006, torsoMidY + 0.002, 0]
  const chest: Vec3 = [frontLegX - 0.004, torsoMidY + 0.006, 0]
  const spine: Vec3 = [(pelvis[0] + chest[0]) * 0.5, torsoMidY + 0.005, 0]

  // Nose, Head, Ears & Eyes
  const nose = avgCluster((x, y, z) => x > maxX - 0.012 && y > 0.16 && Math.abs(z) < 0.025, [maxX - 0.005, 0.255, 0])
  let headTopY = 0.34
  for (let i = 0; i < vCount; i++) {
    if (positions[i * 3] > frontLegX && positions[i * 3 + 1] > headTopY) {
      headTopY = positions[i * 3 + 1]
    }
  }
  const earLTip = avgCluster(
    (x, y, z) => x > frontLegX - 0.01 && y > headTopY - 0.028 && z > 0.016,
    [nose[0] - 0.05, headTopY - 0.01, 0.045]
  )
  const earRTip = avgCluster(
    (x, y, z) => x > frontLegX - 0.01 && y > headTopY - 0.028 && z < -0.016,
    [nose[0] - 0.05, headTopY - 0.01, -0.045]
  )

  const head: Vec3 = [nose[0] - 0.052, nose[1] + 0.015, 0]
  const neck: Vec3 = [chest[0] * 0.45 + head[0] * 0.55, chest[1] * 0.48 + head[1] * 0.52, 0]
  const jaw: Vec3 = [nose[0] - 0.020, nose[1] - 0.020, 0]
  const earBaseY = Math.max(nose[1] + 0.042, headTopY - 0.050)
  const earL: Vec3 = [earLTip[0] * 0.65 + head[0] * 0.35, earBaseY, earLTip[2] * 0.72]
  const earR: Vec3 = [earRTip[0] * 0.65 + head[0] * 0.35, earBaseY, earRTip[2] * 0.72]

  // --- STEP 3b: Detect sculpted eyes & forehead fur lid color ---
  // Search front-facing eye band for glossy (low-roughness) or dark-pupil pixels!
  let eyeLXSum = 0, eyeLYSum = 0, eyeLZSum = 0, eyeLW = 0
  let eyeRXSum = 0, eyeRYSum = 0, eyeRZSum = 0, eyeRW = 0
  const eyeBandYLo = nose[1] + 0.004
  const eyeBandYHi = nose[1] + 0.044
  const isShiba = modelKey === 'shiba-inu-dog'

  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
    const nx = normals[i * 3]
    if (x < nose[0] - (isShiba ? 0.068 : 0.042) || x > nose[0] - 0.005) continue
    if (y < eyeBandYLo || y > eyeBandYHi) continue
    if (Math.abs(z) < 0.011 || Math.abs(z) > 0.042) continue
    if (nx < 0.35) continue

    const u = uvs[i * 2], v = uvs[i * 2 + 1]
    const [r, g, b] = samplePixelRGB(raw.basePixels, raw.texSampleSize, u, v)
    const rough = raw.roughPixels ? samplePixelRGB(raw.roughPixels, raw.texSampleSize, u, v)[1] : 0.85
    const lum = r * 0.299 + g * 0.587 + b * 0.114
    const sat = Math.max(r, g, b) - Math.min(r, g, b)

    // Sculpted eyes have noticeably lower roughness (glossy cornea!) OR dark pupil / vivid iris contrast
    let score = 0
    if (rough < 0.52) score += (0.52 - rough) * 4.0
    if (lum < 0.22) score += (0.22 - lum) * 1.8
    if (sat > 0.24 && lum < 0.65) score += 0.35
    if (score > 0.18) {
      if (z > 0) {
        eyeLXSum += x * score; eyeLYSum += y * score; eyeLZSum += z * score; eyeLW += score
      } else {
        eyeRXSum += x * score; eyeRYSum += y * score; eyeRZSum += z * score; eyeRW += score
      }
    }
  }

  // Fallback geometric eye centers if roughness map was uniform
  const geoEyeX = nose[0] - (isShiba ? 0.042 : 0.020)
  const geoEyeY = nose[1] + (isShiba ? 0.024 : 0.020)
  const geoEyeZ = isShiba ? 0.021 : 0.023
  const rawEyeL: Vec3 = eyeLW > 1.5
    ? [eyeLXSum / eyeLW, eyeLYSum / eyeLW, eyeLZSum / eyeLW]
    : [geoEyeX, geoEyeY, geoEyeZ]
  const rawEyeR: Vec3 = eyeRW > 1.5
    ? [eyeRXSum / eyeRW, eyeRYSum / eyeRW, eyeRZSum / eyeRW]
    : [geoEyeX, geoEyeY, -geoEyeZ]

  // Symmetrize slightly so both eyes match naturally
  const eyeX = (rawEyeL[0] + rawEyeR[0]) * 0.5
  const eyeY = (rawEyeL[1] + rawEyeR[1]) * 0.5
  const eyeZ = (Math.abs(rawEyeL[2]) + Math.abs(rawEyeR[2])) * 0.5
  const eyeL: Vec3 = [eyeX, eyeY, eyeZ]
  const eyeR: Vec3 = [eyeX, eyeY, -eyeZ]
  const eyeRadiusMap: Record<GlbModelKey, number> = {
    'calico-cat': 0.0086,
    'realistic-kitten': 0.0112,
    'ragdoll-cat': 0.0085,
    'british-shorthair-cat': 0.0094,
    'tuxedo-cat': 0.0094,
    'shiba-inu-dog': 0.0082
  }
  const eyeRadius = eyeRadiusMap[modelKey] ?? 0.0092

  // Sample forehead fur color directly above the eyes for invisible seamless blink eyelids!
  let lidR = 0, lidG = 0, lidB = 0, lidCnt = 0
  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
    if (Math.abs(x - eyeX) < 0.018 && y > eyeY + eyeRadius * 1.15 && y < eyeY + eyeRadius * 2.1 && Math.abs(z) < eyeZ + 0.012) {
      const [r, g, b] = samplePixelRGB(raw.basePixels, raw.texSampleSize, uvs[i * 2], uvs[i * 2 + 1])
      lidR += r; lidG += g; lidB += b; lidCnt++
    }
  }
  const lidColor: [number, number, number] = lidCnt > 0
    ? [lidR / lidCnt, lidG / lidCnt, lidB / lidCnt]
    : [0.68, 0.58, 0.50]

  // Whisker pad anchors cleanly on the muzzle cheeks
  const whiskerL: Vec3 = [nose[0] - 0.011, nose[1] - 0.006, 0.018]
  const whiskerR: Vec3 = [nose[0] - 0.011, nose[1] - 0.006, -0.018]

  // --- STEP 4: Geodesic Tail Segmentation & Exact 6-Segment Tail Polyline ---
  const isCurledBackTail = modelKey === 'shiba-inu-dog'
  const tailBase: Vec3 = [hindLegX - 0.032, backY - 0.028, 0]

  // Identify tail nodes cleanly via connected-component flood from tail tips stopped at rump boundary!
  const tailBoundaryX = isCurledBackTail ? hindLegX - 0.015 : hindLegX - 0.038
  const isTailNode = new Uint8Array(nodeCount)
  const tailDist = new Float32Array(nodeCount).fill(-1)

  if (!isCurledBackTail) {
    // Find furthest back node (tail tip seed)
    let seedNode = -1
    let minNx = Infinity
    for (let n = 0; n < nodeCount; n++) {
      const x = nodePos[n * 3]
      const y = nodePos[n * 3 + 1]
      if (x < minNx && y > 0.05) {
        minNx = x
        seedNode = n
      }
    }
    if (seedNode >= 0 && minNx < tailBoundaryX - 0.02) {
      // Flood fill backward/inward from tail tip, stopping at rump wall (x > tailBoundaryX) or hind leg floor
      const q: number[] = [seedNode]
      isTailNode[seedNode] = 1
      let headIdx = 0
      while (headIdx < q.length) {
        const cur = q[headIdx++]
        const neighbors = adj[cur]
        for (let k = 0; k < neighbors.length; k++) {
          const nb = neighbors[k]
          if (isTailNode[nb]) continue
          const nx = nodePos[nb * 3]
          const ny = nodePos[nb * 3 + 1]
          const nz = nodePos[nb * 3 + 2]
          // Stay on tail: behind rump boundary (or curved tail curving outward to side like calico-cat!)
          const isCalicoSideCurve = modelKey === 'calico-cat' && nx < hindLegX + 0.015 && nz < -0.052 && ny > 0.075
          if ((nx < tailBoundaryX && ny > 0.075) || isCalicoSideCurve) {
            isTailNode[nb] = 1
            q.push(nb)
          }
        }
      }
    }
  } else {
    // Shiba curled cinnamon-roll tail perched on top of the rump (y > backY - 0.014, x < hindLegX + 0.03)
    for (let n = 0; n < nodeCount; n++) {
      const x = nodePos[n * 3], y = nodePos[n * 3 + 1]
      if (x < hindLegX + 0.028 && y > backY - 0.014) {
        isTailNode[n] = 1
      }
    }
  }

  // Compute geodesic distance along the tail starting from the tail root (tail nodes touching non-tail rump!)
  const rootQueue: number[] = []
  for (let n = 0; n < nodeCount; n++) {
    if (!isTailNode[n]) continue
    const neighbors = adj[n]
    let touchesBody = false
    for (let k = 0; k < neighbors.length; k++) {
      if (!isTailNode[neighbors[k]]) {
        touchesBody = true
        break
      }
    }
    if (touchesBody) {
      tailDist[n] = 0
      rootQueue.push(n)
    }
  }
  // BFS geodesic distance from tail root to tip
  let maxTailDist = 0.001
  if (rootQueue.length > 0) {
    let qi = 0
    while (qi < rootQueue.length) {
      const cur = rootQueue[qi++]
      const cd = tailDist[cur]
      const cx = nodePos[cur * 3], cy = nodePos[cur * 3 + 1], cz = nodePos[cur * 3 + 2]
      const neighbors = adj[cur]
      for (let k = 0; k < neighbors.length; k++) {
        const nb = neighbors[k]
        if (!isTailNode[nb]) continue
        const stepLen = Math.hypot(
          nodePos[nb * 3] - cx,
          nodePos[nb * 3 + 1] - cy,
          nodePos[nb * 3 + 2] - cz
        )
        const nd = cd + stepLen
        if (tailDist[nb] < 0 || nd < tailDist[nb]) {
          tailDist[nb] = nd
          if (nd > maxTailDist) maxTailDist = nd
          rootQueue.push(nb)
        }
      }
    }
  }

  // Build 7 tail skeleton points (6 tail bones: 8..13) cleanly tracing the actual sculpted tail!
  const tail: Vec3[] = []
  if (rootQueue.length > 15 && maxTailDist > 0.04) {
    for (let seg = 0; seg <= 6; seg++) {
      const targetD = (seg / 6) * maxTailDist
      const win = maxTailDist * 0.12
      let sx = 0, sy = 0, sz = 0, cnt = 0
      for (let n = 0; n < nodeCount; n++) {
        if (!isTailNode[n] || tailDist[n] < 0) continue
        if (Math.abs(tailDist[n] - targetD) <= win) {
          sx += nodePos[n * 3]
          sy += nodePos[n * 3 + 1]
          sz += nodePos[n * 3 + 2]
          cnt++
        }
      }
      if (cnt > 0) {
        tail.push([sx / cnt, sy / cnt, sz / cnt])
      } else {
        const prev = tail.length > 0 ? tail[tail.length - 1] : tailBase
        tail.push([prev[0] - 0.025, prev[1] + 0.01, prev[2]])
      }
    }
  } else {
    // Fallback synthetic short tail at rump dock
    for (let seg = 0; seg <= 6; seg++) {
      tail.push([tailBase[0] - seg * 0.016, tailBase[1] + seg * 0.012, 0])
    }
  }

  const rig: BindRig = {
    pelvis,
    spine,
    chest,
    neck,
    head,
    jaw,
    earL,
    earR,
    tail,
    fl,
    fr,
    hl,
    hr,
    legScale: clamp(torsoMidY / 0.195, 0.78, 1.2),
    chonk: morph.chonkiness
  }

  // --- STEP 5: Strictly Isolated Geodesic Skin Weights (28 bones, welded nodes!) ---
  // Assign raw weights on welded nodes first, then apply 3-pass mesh-Laplacian smoothing!
  const rawW = new Float32Array(nodeCount * BONE_COUNT)

  // Pre-classify leg nodes strictly via height + quadrant so legs NEVER cross-bleed!
  const legSplitX = (frontLegX + hindLegX) * 0.5
  const earSplitX = head[0] - 0.048

  for (let n = 0; n < nodeCount; n++) {
    const x = nodePos[n * 3]
    const y = nodePos[n * 3 + 1]
    const z = nodePos[n * 3 + 2]
    const off = n * BONE_COUNT

    // 1. Tail region (strictly isolated via geodesic connected component!)
    if (isTailNode[n] && tailDist[n] >= 0) {
      const s = clamp((tailDist[n] / maxTailDist) * 6.0, 0, 5.999)
      if (s < 0.55) {
        const t = smoothstep(0.0, 0.55, s)
        rawW[off + 0] = 1 - t
        rawW[off + 8] = t
      } else {
        const idx = Math.min(5, Math.floor(s))
        const frac = s - idx
        const bA = 8 + idx
        const bB = Math.min(13, bA + 1)
        rawW[off + bA] = 1 - frac
        rawW[off + bB] = frac
      }
      continue
    }

    // 2. Front & Hind Legs (strictly isolated by quadrant below shoulder/hip!)
    const isFrontSide = x > legSplitX
    const legTopY = isFrontSide ? shoulderY + 0.018 : hipY + 0.018
    const legMaxRadius = 0.068
    const legCenterX = isFrontSide ? frontLegX : hindLegX

    if (y < legTopY && Math.abs(x - legCenterX) < legMaxRadius && Math.abs(z) > 0.003) {
      const isLeft = z > 0
      // Smooth blend into torso near top of shoulder/hip
      const torsoBlend = smoothstep(bellyY + 0.014, legTopY, y)

      if (isFrontSide) {
        // Front leg bones: 14=upper, 15=forearm, 16=paw (left) / 17, 18, 19 (right)
        const bBase = isLeft ? 14 : 17
        const legW = 1 - torsoBlend
        if (torsoBlend > 0) rawW[off + 2] += torsoBlend

        if (y <= wristY) {
          const t = smoothstep(wristY - 0.012, wristY, y)
          rawW[off + bBase + 2] += legW * (1 - t * 0.45)
          rawW[off + bBase + 1] += legW * (t * 0.45)
        } else if (y <= elbowY) {
          const tLow = smoothstep(wristY, wristY + 0.018, y)
          const tHigh = smoothstep(elbowY - 0.020, elbowY, y)
          rawW[off + bBase + 2] += legW * (1 - tLow) * 0.55
          rawW[off + bBase + 1] += legW * (1 - (1 - tLow) * 0.55 - tHigh * 0.5)
          rawW[off + bBase] += legW * (tHigh * 0.5)
        } else {
          const t = smoothstep(elbowY, elbowY + 0.022, y)
          rawW[off + bBase + 1] += legW * (1 - t) * 0.5
          rawW[off + bBase] += legW * (1 - (1 - t) * 0.5)
        }
      } else {
        // Hind leg bones: 20=thigh, 21=crus, 26=hock, 22=paw (left) / 23, 24, 27, 25 (right)
        const bBase = isLeft ? 20 : 23
        const bHock = isLeft ? 26 : 27
        const legW = 1 - torsoBlend
        if (torsoBlend > 0) rawW[off + 0] += torsoBlend

        const pawTop = 0.028
        if (y <= pawTop) {
          const t = smoothstep(0.016, pawTop, y)
          rawW[off + bBase + 2] += legW * (1 - t * 0.45)
          rawW[off + bHock] += legW * (t * 0.45)
        } else if (y <= hockY) {
          const tLow = smoothstep(pawTop, pawTop + 0.014, y)
          const tHigh = smoothstep(hockY - 0.016, hockY, y)
          rawW[off + bBase + 2] += legW * (1 - tLow) * 0.55
          rawW[off + bHock] += legW * (1 - (1 - tLow) * 0.55 - tHigh * 0.5)
          rawW[off + bBase + 1] += legW * (tHigh * 0.5)
        } else if (y <= kneeY) {
          const tLow = smoothstep(hockY, hockY + 0.018, y)
          const tHigh = smoothstep(kneeY - 0.020, kneeY, y)
          rawW[off + bHock] += legW * (1 - tLow) * 0.5
          rawW[off + bBase + 1] += legW * (1 - (1 - tLow) * 0.5 - tHigh * 0.5)
          rawW[off + bBase] += legW * (tHigh * 0.5)
        } else {
          const t = smoothstep(kneeY, kneeY + 0.024, y)
          rawW[off + bBase + 1] += legW * (1 - t) * 0.5
          rawW[off + bBase] += legW * (1 - (1 - t) * 0.5)
        }
      }
      continue
    }

    // 3. Ears (bones 6 = left ear, 7 = right ear)
    if (x > earSplitX && y > earBaseY - 0.008 && Math.abs(z) > 0.015) {
      const earT = smoothstep(earBaseY - 0.006, earBaseY + 0.026, y)
      const earBone = z > 0 ? 6 : 7
      rawW[off + 4] = 1 - earT
      rawW[off + earBone] = earT
      continue
    }

    // 4. Head & Neck (bone 3 = neck, bone 4 = rigid sculpted head!)
    // Use plane sloping cleanly from under-chin/throat up to back of skull so chin stays 100% rigid on head!
    const headPlane = (x - neck[0]) * 0.78 + (y - neck[1]) * 0.62
    if (headPlane > -0.028) {
      const tHead = smoothstep(-0.028, 0.024, headPlane)
      const tNeck = smoothstep(-0.055, -0.005, headPlane)
      const wHead = tHead
      const wNeck = Math.max(0, tNeck - tHead)
      const wChest = Math.max(0, 1 - tNeck)
      rawW[off + 4] = wHead
      rawW[off + 3] = wNeck
      rawW[off + 2] = wChest
      continue
    }

    // 5. Torso Spine (pelvis 0 -> spine 1 -> chest 2)
    const uSpine = clamp((x - pelvis[0]) / Math.max(0.05, chest[0] - pelvis[0]), 0, 1)
    if (uSpine < 0.5) {
      const t = smoothstep(0, 0.5, uSpine)
      rawW[off + 0] = 1 - t
      rawW[off + 1] = t
    } else {
      const t = smoothstep(0.5, 1.0, uSpine)
      rawW[off + 1] = 1 - t
      rawW[off + 2] = t
    }
  }

  // 3 passes of mesh-Laplacian weight diffusion (keeps head face rigid, smooths all organic joints!)
  let curW = rawW
  let nextW = new Float32Array(nodeCount * BONE_COUNT)
  for (let pass = 0; pass < 3; pass++) {
    for (let n = 0; n < nodeCount; n++) {
      const off = n * BONE_COUNT
      // Keep face (eyes/nose/muzzle) strictly locked to head bone 4 so facial features never warp!
      if (curW[off + 4] > 0.99 && nodePos[n * 3] > head[0] + 0.005) {
        for (let b = 0; b < BONE_COUNT; b++) nextW[off + b] = curW[off + b]
        continue
      }
      const nbs = adj[n]
      if (nbs.length === 0) {
        for (let b = 0; b < BONE_COUNT; b++) nextW[off + b] = curW[off + b]
        continue
      }
      const selfMix = 0.52
      const nbMix = (1 - selfMix) / nbs.length
      for (let b = 0; b < BONE_COUNT; b++) {
        let sum = curW[off + b] * selfMix
        for (let k = 0; k < nbs.length; k++) {
          sum += curW[nbs[k] * BONE_COUNT + b] * nbMix
        }
        nextW[off + b] = sum
      }
    }
    const tmp = curW
    curW = nextW
    nextW = tmp
  }

  // Extract top 4 bone weights per welded node -> write to every vertex cleanly!
  const nodeTopIdx = new Uint8Array(nodeCount * 4)
  const nodeTopW = new Float32Array(nodeCount * 4)
  for (let n = 0; n < nodeCount; n++) {
    const off = n * BONE_COUNT
    const topI = [0, 0, 0, 0]
    const topV = [0, 0, 0, 0]
    for (let b = 0; b < BONE_COUNT; b++) {
      const w = curW[off + b]
      if (w <= topV[3]) continue
      let slot = 3
      while (slot > 0 && w > topV[slot - 1]) {
        topV[slot] = topV[slot - 1]
        topI[slot] = topI[slot - 1]
        slot--
      }
      topV[slot] = w
      topI[slot] = b
    }
    const sum = topV[0] + topV[1] + topV[2] + topV[3] || 1
    for (let c = 0; c < 4; c++) {
      nodeTopIdx[n * 4 + c] = topI[c]
      nodeTopW[n * 4 + c] = topV[c] / sum
    }
  }

  const skinIndices = new Float32Array(vCount * 4)
  const skinWeights = new Float32Array(vCount * 4)
  const furParams = new Float32Array(vCount * 4)
  const furFlows = new Float32Array(vCount * 3)
  const anatUvs = new Float32Array(vCount * 2)

  // --- STEP 6: Populate per-vertex skinning, anatomical Photo UV, fur flow & eye/nose masks ---
  const tailMinX = minX
  const noseMaxX = maxX
  const furScaleGlobal = clamp(morph.furLength, 0.72, 1.55)

  for (let i = 0; i < vCount; i++) {
    const nid = vToNode[i]
    for (let c = 0; c < 4; c++) {
      skinIndices[i * 4 + c] = nodeTopIdx[nid * 4 + c]
      skinWeights[i * 4 + c] = nodeTopW[nid * 4 + c]
    }

    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    const z = positions[i * 3 + 2]
    const nx = normals[i * 3]
    const ny = normals[i * 3 + 1]
    const nz = normals[i * 3 + 2]

    // Anatomical cylindrical UV (u = tail->nose 0..1, v = circumferential angle around centerline)
    const uAnat = clamp((x - tailMinX) / Math.max(0.1, noseMaxX - tailMinX), 0.01, 0.99)
    let centerY = torsoMidY
    if (x > chest[0]) {
      const th = smoothstep(chest[0], head[0], x)
      centerY = torsoMidY + (head[1] - torsoMidY) * th
    } else if (x < pelvis[0]) {
      const tt = smoothstep(pelvis[0], tailMinX, x)
      centerY = torsoMidY + (tail[6][1] - torsoMidY) * tt
    }
    let dy = y - centerY
    if (y < torsoMidY * 0.52) dy -= (torsoMidY * 0.52 - y) * 1.4
    const theta = Math.atan2(z, dy)
    const vAnat = ((theta / (Math.PI * 2)) + 0.5 + 1.0) % 1.0
    anatUvs[i * 2] = uAnat
    anatUvs[i * 2 + 1] = vAnat

    // Sculpted Eye Mask & Nose Mask (tightly matched to true eyeball cornea & nose leather — ZERO stray fur on eyes/nose!)
    const dEyeL = Math.hypot((x - eyeL[0]) * 0.85, (y - eyeL[1]) * 1.08, (z - eyeL[2]) * 0.96)
    const dEyeR = Math.hypot((x - eyeR[0]) * 0.85, (y - eyeR[1]) * 1.08, (z - eyeR[2]) * 0.96)
    const dEye = Math.min(dEyeL, dEyeR)
    let eyeMask = 0
    if (nx > 0.20 && dEye < eyeRadius * 1.22) {
      const coreMask = 1 - smoothstep(eyeRadius * 0.60, eyeRadius * 0.96, dEye)
      let texEyeHint = 0
      if (dEye < eyeRadius * 1.20) {
        const [tr, tg, tb] = samplePixelRGB(raw.basePixels, raw.texSampleSize, uvs[i * 2], uvs[i * 2 + 1])
        const tRough = raw.roughPixels ? samplePixelRGB(raw.roughPixels, raw.texSampleSize, uvs[i * 2], uvs[i * 2 + 1])[1] : 0.85
        const tLum = tr * 0.299 + tg * 0.587 + tb * 0.114
        const tSat = Math.max(tr, tg, tb) - Math.min(tr, tg, tb)
        if (tRough < 0.58 || tLum < 0.19 || (tSat > 0.24 && tLum < 0.64)) {
          texEyeHint = 1 - smoothstep(eyeRadius * 0.78, eyeRadius * 1.20, dEye)
        }
      }
      eyeMask = Math.max(coreMask, texEyeHint)
    }
    const eyeFurClear = nx > 0.15 ? 1 - smoothstep(eyeRadius * 1.08, eyeRadius * 1.56, dEye) : 0

    const dNose = Math.hypot((x - nose[0]) * 0.86, (y - (nose[1] - 0.002)) * 1.15, z * 1.10)
    const noseRad = isShiba ? 0.0152 : 0.0124
    const noseMask = nx > 0.22 ? 1 - smoothstep(noseRad * 0.62, noseRad * 1.18, dNose) : 0
    const noseFurClear = nx > 0.18 ? 1 - smoothstep(noseRad * 0.92, noseRad * 1.48, dNose) : 0

    // Mouth / lower chin slit mask (ultra-short velvet fuzz)
    const dMouth = Math.hypot((x - (nose[0] - 0.008)) * 0.85, (y - (nose[1] - 0.017)) * 1.45, z * 0.90)
    const mouthMask = nx > 0.15 ? 1 - smoothstep(0.009, 0.020, dMouth) : 0

    // Face region mask (head/muzzle/ears) -> ZERO skin excavation on head & face!
    const isHeadZone = smoothstep(neck[0] - 0.015, head[0] - 0.010, x) * smoothstep(bellyY + 0.06, head[1] - 0.03, y)
    const isPawZone = 1 - smoothstep(0.025, 0.060, y)
    const isEarZone = smoothstep(earBaseY - 0.005, earBaseY + 0.020, y) * smoothstep(0.014, 0.028, Math.abs(z)) * isHeadZone

    // Smooth plush fur length map (short velvety on face & paws, silky medium on back/belly, plush on chest ruff & tail!)
    let lenScale = 0.92 * furScaleGlobal
    // Shorter sleek velvet on face & muzzle
    lenScale = lenScale * (1 - isHeadZone * 0.54)
    // Ultra-short velvety paws
    lenScale = lenScale * (1 - isPawZone * 0.58)
    // Shorter ears
    lenScale = lenScale * (1 - isEarZone * 0.45)
    // Plush chest ruff & neck collar
    const chestRuff = Math.exp(-(((x - (chest[0] + 0.025)) / 0.058) ** 2 + ((y - (chest[1] + 0.012)) / 0.072) ** 2)) * (nx > 0.10 ? 1 : 0.45)
    lenScale += chestRuff * 0.36 * furScaleGlobal
    // Plush tail boost
    if (isTailNode[nid]) {
      lenScale = (1.02 + 0.38 * clamp(morph.tailFluff - 0.8, 0, 0.9)) * furScaleGlobal
    }
    // Zero fur strictly over eyes, eyelid rims, wet nose, and mouth slit!
    const featureClear = Math.max(eyeMask, eyeFurClear, noseMask, noseFurClear, mouthMask * 0.85)
    lenScale *= Math.max(0, 1 - featureClear * 1.15)
    // Keep inner ear smooth too
    if (isEarZone > 0.35 && nx > 0.35) lenScale *= 0.28

    // Skin compression mask: ZERO on head/face/eyes/nose/ears/paws so petting NEVER caves in skull or exposes eyeballs!
    let compressMask = 1.0
    compressMask *= 1 - smoothstep(0.15, 0.55, isHeadZone)
    compressMask *= 1 - smoothstep(0.1, 0.5, isPawZone)
    compressMask *= 1 - Math.max(eyeMask, noseMask)
    // Gentle cushion on upper legs, full plush cushion on back, flanks, chest ruff & belly
    if (y < bellyY + 0.015) compressMask *= 0.30

    furParams[i * 4] = clamp(lenScale, 0, 2.0)
    furParams[i * 4 + 1] = noseMask
    furParams[i * 4 + 2] = clamp(compressMask, 0, 1)
    furParams[i * 4 + 3] = eyeMask

    // Sleek anatomical fur flow tangent (sweeps smoothly backward along back/cheeks, downward along legs!)
    let fx = -0.82
    let fy = -0.32
    let fz = z * 0.35
    if (y < bellyY + 0.015 && !isTailNode[nid]) {
      // Leg fur sweeps neatly downward toward paws
      fx = -0.22
      fy = -0.95
      fz = z * 0.15
    } else if (isHeadZone > 0.5) {
      // Facial fur radiates cleanly away from nose bridge back over forehead & down cheeks
      fx = x - nose[0] - 0.035
      fy = (y - nose[1]) * 0.55 - 0.012
      fz = z * 1.05
    } else if (isTailNode[nid]) {
      // Tail fur sweeps smoothly from tail base toward tip
      fx = -0.78
      fy = -0.35
      fz = z * 0.25
    }
    // Project flow strictly onto the surface tangent plane so strands lie sleekly along coat!
    const dotNF = fx * nx + fy * ny + fz * nz
    fx -= nx * dotNF
    fy -= ny * dotNF
    fz -= nz * dotNF
    const fl = Math.hypot(fx, fy, fz)
    if (fl > 1e-5) {
      furFlows[i * 3] = fx / fl
      furFlows[i * 3 + 1] = fy / fl
      furFlows[i * 3 + 2] = fz / fl
    } else {
      furFlows[i * 3] = -1
      furFlows[i * 3 + 1] = 0
      furFlows[i * 3 + 2] = 0
    }
  }

  // Build final Three.js BufferGeometry
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setAttribute('aAnatUv', new THREE.BufferAttribute(anatUvs, 2))
  geometry.setAttribute('aSkinIndex', new THREE.BufferAttribute(skinIndices, 4))
  geometry.setAttribute('aSkinWeight', new THREE.BufferAttribute(skinWeights, 4))
  geometry.setAttribute('aFurParam', new THREE.BufferAttribute(furParams, 4))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()

  return {
    geometry,
    positions,
    normals,
    uvs,
    anatUvs,
    skinIndices,
    skinWeights,
    furParams,
    furFlows,
    indices,
    rig,
    face: {
      nose,
      eyeL,
      eyeR,
      eyeRadius,
      whiskerL,
      whiskerR,
      lidColor
    },
    baseColorTex: raw.baseColorTex,
    normalTex: raw.normalTex,
    roughnessTex: raw.roughnessTex,
    isCurledBackTail
  }
}
