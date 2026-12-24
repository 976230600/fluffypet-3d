import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { PetMorphology } from '../types'
import type { BindRig, Vec3 } from './skeleton'
import { BONE_COUNT } from './skeleton'

export type GlbModelKey =
  | 'dango'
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
  pinna?: [number,number,number,number]
  globeRadius?: number
  irisRadius?: number
  lidCoverage?: number
  upperLidDrop?: number
  corneaDepth?: number
  orbitAngle?: number
  eyeRadius: number
  eyeShapeL: Vec3
  eyeShapeR: Vec3
  follicles?: Vec3[]
  folliclesR?: Vec3[]
  browL?: Vec3[]
  browR?: Vec3[]
  optics1?: [number, number][]
  noseSize?: [number, number]
  earYaw?: number
  whiskerL: Vec3
  whiskerR: Vec3
  lidColor: [number, number, number]
}

export interface GlbPetSurfaceData {
  geometry: THREE.BufferGeometry
  // Two independent globes, each with an iris bowl and a transparent dome.
  eyes?: OpticalLayers
  lids?: Float32Array
  cornerUV?: Float32Array
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  anatUvs: Float32Array
  skinIndices: Float32Array
  skinWeights: Float32Array
  furParams: Float32Array // x=furLenScale, y=noseMask, z=skinCompressMask, w=sole, lid or negative ear mask
  furFlows: Float32Array
  indices: Uint32Array
  rig: BindRig
  face: FaceLandmarks
  baseColorTex: THREE.Texture
  normalTex: THREE.Texture | null
  roughnessTex: THREE.Texture | null
  isCurledBackTail: boolean
}

export type OpticalLayers = [THREE.BufferGeometry,THREE.BufferGeometry][]
export function opticalLayers(scene: THREE.Object3D): OpticalLayers {
  return ['EyeL','EyeR'].map(name=>{
    const eye=scene.getObjectByName(name)
    if(!eye || eye.children.length!==2) throw new Error('Missing optical layers for '+name)
    return [(eye.children[0] as THREE.Mesh).geometry,(eye.children[1] as THREE.Mesh).geometry]
  })
}

interface CachedRawGlb {
  eyes?: OpticalLayers
  sculpt?: THREE.BufferGeometry
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: Uint32Array
  baseColorTex: THREE.Texture
  normalTex: THREE.Texture | null
  roughnessTex: THREE.Texture | null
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

function fetchRawGlb(modelKey: GlbModelKey, progress?: (ratio:number)=>void): Promise<CachedRawGlb> {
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
        geo.userData = {...mesh.userData,...geo.userData}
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
        if (modelKey !== 'dango') geo.dispose()

        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial
        const baseColorTex = mat?.map ?? new THREE.Texture()
        baseColorTex.colorSpace = THREE.SRGBColorSpace
        baseColorTex.anisotropy = 8
        baseColorTex.needsUpdate = true

        const normalTex = mat?.normalMap ?? null
        if (normalTex) normalTex.anisotropy = 4
        const roughnessTex = mat?.roughnessMap ?? null

        resolve({
          eyes: modelKey==='dango' ? opticalLayers(gltf.scene) : undefined,
          sculpt: modelKey === 'dango' ? geo : undefined,
          positions,
          normals,
          uvs,
          indices,
          baseColorTex,
          normalTex,
          roughnessTex
        })
      },
      e => { if(e.total) progress?.(e.loaded/e.total) },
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
    case 'dango':
      return 'dango'
    case 'calico':
      return 'calico-cat'
    case 'chestnut':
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

export async function loadGlbPetSurface(
  modelKey: GlbModelKey,
  morph: PetMorphology,
  progress?: (ratio:number)=>void
): Promise<GlbPetSurfaceData> {
  return bindGlbPetSurface(modelKey, morph, await fetchRawGlb(modelKey,progress))
}

/** Bind the original mesh in metres, with +X pointing toward the nose. */
export function bindGlbPetSurface(
  modelKey: GlbModelKey,
  morph: PetMorphology,
  raw: CachedRawGlb
): GlbPetSurfaceData {
  if (modelKey === 'dango') {
    if (!raw.sculpt) throw new Error('Missing authored cat surface')
    return bindDango(raw.sculpt, morph,raw)
  }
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
    if (Math.abs(x) < 0.012) {
      if (y < bellyY) bellyY = y
      if (y > backY) backY = y
    }
  }
  if (!isFinite(bellyY)) bellyY = 0.09
  if (!isFinite(backY)) backY = 0.252
  const torsoMidY = bellyY * 0.46 + backY * 0.54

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
  // Measured on the front projection of each original textured mesh.
  // Units are millimetres. Each socket has its own centre, radii and lid slope.
  type Eye = [number, number, number, number, number, number]
  const faces: Record<Exclude<GlbModelKey, 'dango'>, [Eye, Eye, Vec3, Vec3]> = {
    'calico-cat': [[121.4,294.2,19,9,6.6,0.43],[118.1,294.8,-24.8,11.3,6.5,0.3],[139.6,275.4,-0.2],[0.57,0.30,0.13]],
    'realistic-kitten': [[189.1,297.4,25.8,12.4,12.2,0.44],[188,297.4,-28,12.6,12.2,0.40],[221.7,272.8,-0.8],[0.49,0.39,0.31]],
    'ragdoll-cat': [[182.5,266.8,20,8.3,8.1,0.45],[182,266.8,-19.4,9.5,8.1,0.37],[205.7,246,-0.4],[0.029,0.022,0.016]],
    'british-shorthair-cat': [[184.9,257,19.6,9,6.6,0.42],[185.2,257,-19,9.2,6.6,0.41],[203,239.6,0.4],[0.34,0.41,0.54]],
    'tuxedo-cat': [[181.5,282,20.8,7.6,5.2,0.22],[181.1,282,-21.6,9.1,5.4,0.18],[199.6,263,0.2],[0.004,0.005,0.005]],
    'shiba-inu-dog': [[178.4,280.2,22.8,7.4,5.2,0.23],[178.3,279.4,-19,6.3,5,0.21],[219,258,1.2],[0.62,0.35,0.17]]
  }
  const [left, right, tip, lidColor] = faces[modelKey]
  const faceUnit = targetBackHeight / 252
  const faceWidth = faceUnit * (Math.abs(chonkScaleZ - 1) > 0.015 ? chonkScaleZ : 1)
  const landmark = (p: Eye | Vec3): Vec3 => [p[0] * faceUnit, p[1] * faceUnit, p[2] * faceWidth]
  const socket = (p: Eye): Vec3 => [p[3] * faceWidth, p[4] * faceUnit, p[5]]
  const nose = landmark(tip)
  const eyeL = landmark(left), eyeR = landmark(right)
  // Keep the original socket centres but make the two apertures equal.
  const a = socket(left), b = socket(right)
  const eyeShapeL: Vec3 = [(a[0]+b[0])*0.5, (a[1]+b[1])*0.5, (a[2]+b[2])*0.22]
  if (modelKey === 'realistic-kitten') {
    eyeShapeL[0] *= 0.97
    eyeShapeL[1] *= 0.86
  }
  const eyeShapeR: Vec3 = [...eyeShapeL]
  // The unrigged kitten was sculpted with deep, outward facing sockets.
  // Reprofile the two patches of the continuous facial mesh around a
  // shared corneal arc, fading into the bridge and outer brow.
  if (modelKey === 'realistic-kitten') {
    eyeL[0] = eyeR[0] = 198 * faceUnit
    eyeL[2] = 25.8 * faceWidth
    eyeR[2] = -27.4 * faceWidth
    for (let i = 0; i < vCount; i++) {
      const j = i * 3
      if (positions[j] < 0.161) continue
      const sign = Math.sign(positions[j + 2])
      const eye = sign > 0 ? eyeL : eyeR
      const dy = positions[j + 1] - eye[1], dz = (positions[j + 2] - eye[2]) * sign
      const r2 = (dy / eyeShapeL[1]) ** 2 + (dz / eyeShapeL[0]) ** 2
      const blend = 1 - smoothstep(0.96, 2.12, Math.sqrt(r2))
      if (!blend) continue
      const arc = eye[0] - 0.19 * dz - 0.09 * dy + 0.0036 * (1 - Math.min(1.18, r2))
      positions[j] += (arc - positions[j]) * blend
      const ny = 0.09 + 0.0072 * dy / (eyeShapeL[1] ** 2)
      const nz = sign * (0.19 + 0.0072 * dz / (eyeShapeL[0] ** 2))
      const norm = Math.hypot(1,ny,nz)
      normals[j] += (1 / norm - normals[j]) * blend
      normals[j+1] += (ny / norm - normals[j+1]) * blend
      normals[j+2] += (nz / norm - normals[j+2]) * blend
    }
  }
  if (morph.frame === 'adult') {
    // Gently lengthen the bridge and muzzle below the eyes.
    for (let j = 0; j < positions.length; j += 3) {
      const central = 1 - smoothstep(0.009, 0.037, Math.abs(positions[j+2]))
      const muzzle = 1 - smoothstep(0.273,0.302,positions[j+1])
      const length = 0.009 * smoothstep(0.18,0.216,positions[j]) * central * muzzle
      positions[j] += length
      positions[j+1] -= 0.32 * length
    }
    nose[0] += 0.009
    nose[1] -= 0.0028
  }
  const eyeRadius = eyeShapeL[0]
  const isShiba = modelKey === 'shiba-inu-dog'
  let headTopY = 0.24
  for (let i = 0; i < vCount; i++) {
    if (positions[i * 3] > frontLegX - 0.035 && positions[i * 3 + 1] > headTopY) {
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

  const head: Vec3 = [nose[0] - (morph.frame === 'adult' ? 0.061 : 0.052), nose[1] + 0.015, 0]
  const neck: Vec3 = [chest[0] * 0.45 + head[0] * 0.55, chest[1] * 0.48 + head[1] * 0.52, 0]
  const jaw: Vec3 = [nose[0] - 0.020, nose[1] - 0.020, 0]
  const earBaseY = Math.max(nose[1] + 0.042, headTopY - 0.050)
  const earL: Vec3 = [earLTip[0] * 0.65 + head[0] * 0.35, earBaseY, earLTip[2] * 0.72]
  const earR: Vec3 = [earRTip[0] * 0.65 + head[0] * 0.35, earBaseY, earRTip[2] * 0.72]

  // Whisker pad anchors cleanly on the muzzle cheeks
  const whiskerL: Vec3 = [nose[0] - 0.016, nose[1] - 0.008, 0.016]
  const whiskerR: Vec3 = [nose[0] - 0.016, nose[1] - 0.008, -0.016]

  // --- STEP 4: Tail centre lines measured on each standing mesh ---
  // Millimetres in the normalised bind pose, before photo-specific scaling.
  // The calico's tail curves down and across the right flank. A height cutoff
  // loses the underside of its hook, and a side cutoff picks up the thigh.
  const tailGuides: Record<Exclude<GlbModelKey, 'dango'>, { radius: number; joints: Vec3[] }> = {
    'calico-cat': {
      radius: 21,
      joints: [[-153,164,-3], [-165,137,-13], [-176,107,-30], [-188,86,-57],
        [-198,84,-89], [-206,106,-115], [-210,121,-128]]
    },
    'tuxedo-cat': {
      radius: 15,
      joints: [[-128,207,0], [-141,185,0], [-152,160,0], [-163,138,0],
        [-179,123,0], [-199,118,0], [-220,119,0]]
    },
    'british-shorthair-cat': {
      radius: 17,
      joints: [[-120,165,0], [-135,148,0], [-150,138,0], [-167,133,0],
        [-184,134,0], [-202,140,0], [-217,145,0]]
    },
    'ragdoll-cat': {
      radius: 54,
      joints: [[-118,259,0], [-137,276,0], [-157,287,0], [-178,292,0],
        [-199,286,0], [-221,275,0], [-242,272,0]]
    },
    'realistic-kitten': {
      radius: 22,
      joints: [[-127,215,-1], [-151,219,-1], [-173,232,-1], [-192,252,-1],
        [-204,276,-1], [-209,299,-1], [-210,321,-1]]
    },
    'shiba-inu-dog': {
      radius: 44,
      joints: [[-121,219,0], [-126,238,0], [-118,254,0], [-103,264,0],
        [-86,264,0], [-72,259,0], [-67,249,0]]
    }
  }
  const guide = tailGuides[modelKey]
  const mm = targetBackHeight / 252
  const width = Math.abs(chonkScaleZ - 1) > 0.015 ? chonkScaleZ : 1
  const tail = guide.joints.map<Vec3>(([x, y, z]) => [x * mm, y * mm, z * mm * width])
  const isCurledBackTail = modelKey === 'shiba-inu-dog'
  const isTailNode = new Uint8Array(nodeCount)
  const tailCoord = new Float32Array(nodeCount)
  const tailBlend = new Float32Array(nodeCount)
  const radius = guide.radius * mm

  // Project each welded vertex into the tail's tube. Use a soft boundary
  // around the dock where the tail and rump share the same surface.
  for (let n = 0; n < nodeCount; n++) {
    const x = nodePos[3 * n], y = nodePos[3 * n + 1], z = nodePos[3 * n + 2]
    if (x > -40 * mm) continue
    let distanceSq = Infinity
    let coord = 0
    for (let i = 0; i < 6; i++) {
      const a = tail[i], b = tail[i + 1]
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = (b[2] - a[2]) / width
      const px = x - a[0], py = y - a[1], pz = (z - a[2]) / width
      const u = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1)
      const d2 = (px - dx * u) ** 2 + (py - dy * u) ** 2 + (pz - dz * u) ** 2
      if (d2 < distanceSq) {
        distanceSq = d2
        coord = i + u
      }
    }
    const radial = 1 - smoothstep(radius, radius * 1.25, Math.sqrt(distanceSq))
    if (!radial) continue
    let dock = smoothstep(0, 1, coord)
    if (modelKey === 'calico-cat') {
      // Feather the inner edge of the hook where it meets the right haunch.
      dock *= smoothstep(-136, -167, x / mm)
    } else if (modelKey === 'ragdoll-cat') {
      // The plume is wider than two bones. Parallel cross sections keep
      // its inner curve from jumping between non-adjacent segments.
      const along = tail[0][0] - x + 0.25 * (y - tail[0][1])
      coord = 6 * along / (tail[0][0] - tail[6][0])
      dock = smoothstep(0, 2, coord)
    } else if (isCurledBackTail) {
      // The Shiba's curl rests on its back and moves as one piece.
      dock = smoothstep(221, 269, y / mm) * smoothstep(-40, -81, x / mm)
    }
    if (dock <= 0) continue
    tailCoord[n] = coord
    tailBlend[n] = dock * radial
    isTailNode[n] = 1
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
    bellyY, modelKey,
    chonk: morph.chonkiness
  }

  // Assign weights on welded nodes before distributing them over UV seams.
  const rawW = new Float32Array(nodeCount * BONE_COUNT)

  const legSplitX = (frontLegX + hindLegX) * 0.5
  const earSplitX = head[0] - 0.048

  for (let n = 0; n < nodeCount; n++) {
    const x = nodePos[n * 3]
    const y = nodePos[n * 3 + 1]
    const z = nodePos[n * 3 + 2]
    const off = n * BONE_COUNT

    // Centre weights on the segments. Each joint blends its two neighbours
    // equally, and the last half-segment stays rigid through the rounded tip.
    if (isTailNode[n]) {
      const s = clamp(tailCoord[n] - 0.5, 0, 5)
      const i = Math.floor(s)
      const w = tailBlend[n]
      rawW[off] = 1 - w
      rawW[off + 8 + i] = w * (1 - (s - i))
      if (i < 5) rawW[off + 9 + i] = w * (s - i)
      continue
    }

    // Blend lateral shoulder and haunch surfaces into the trunk. A hard
    // quadrant boundary here makes the belly stretch when the feet move.
    const front = x > legSplitX
    const center = front ? frontLegX : hindLegX
    const base = (front ? 14 : 20) + (z > 0 ? 0 : 3)
    const axial = Math.abs(x - center)
    const low = (1 - smoothstep(bellyY - 0.03, bellyY + 0.01, y)) *
      (1 - smoothstep(0.032, 0.071, axial) * smoothstep(0.052, bellyY, y))
    const edge = smoothstep(0.008, 0.038, Math.abs(z))
    const height = front ? shoulderY : hipY
    const lateral = edge * (1 - smoothstep(0.022, 0.074, axial))
    const leg = low + (1 - low) * lateral * (1 - smoothstep(bellyY, height + 0.01, y))
    if (leg > 0) {
      const upper = smoothstep(bellyY - 0.031, bellyY + 0.027, y)
      const foot = 1 - smoothstep(0.018, front ? 0.052 : 0.038, y)
      const heel = front ? 0 : 1 - smoothstep(0.038, hockY + 0.015, y)
      rawW[off + base] = leg * upper
      rawW[off + base + 1] = leg * (1 - upper) * (1 - heel) * (1 - foot)
      rawW[off + base + 2] = leg * (1 - upper) * foot
      if (!front) rawW[off + (z > 0 ? 26 : 27)] = leg * (1 - upper) * heel * (1 - foot)
      if (leg >= 1) continue
    }

    // 3. Ears (bones 6 = left ear, 7 = right ear)
    if (x > earSplitX && y > earBaseY - 0.008 && Math.abs(z) > 0.015) {
      const earT = smoothstep(earBaseY - 0.006, earBaseY + 0.026, y)
      const earBone = z > 0 ? 6 : 7
      rawW[off + 4] = 1 - earT
      rawW[off + earBone] = earT
      continue
    }

    // Follow the neck axis of each model. The calico has a much more
    // vertical neck than the kitten. Rigid facial weights protect the eyes.
    const axisX = head[0] - chest[0], axisY = head[1] - chest[1]
    const projection = ((x - neck[0]) * axisX + (y - neck[1]) * axisY) / Math.hypot(axisX, axisY)
    const headPlane = Math.min(projection, x - head[0] + 0.061, y - head[1] + 0.059)
    const headPart = smoothstep(-0.013, 0.022, headPlane)
    const neckPart = smoothstep(-0.05, 0.002, headPlane)
    const trunk = (1 - leg) * (1 - neckPart)
    rawW[off + 4] = (1 - leg) * headPart
    rawW[off + 3] = (1 - leg) * (neckPart - headPart)
    const along = clamp((x - pelvis[0]) / (chest[0] - pelvis[0]), 0, 1)
    const hipPart = 1 - smoothstep(-0.06, 0.56, along)
    const chestPart = smoothstep(0.44, 1.06, along)
    rawW[off] = trunk * hipPart
    rawW[off + 1] = trunk * (1 - hipPart - chestPart)
    rawW[off + 2] = trunk * chestPart
  }

  // Diffuse skinning weights along the surface, including across UV seams.
  let curW = rawW
  let nextW = new Float32Array(nodeCount * BONE_COUNT)
  for (let pass = 0; pass < 6; pass++) {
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
    // Project a profile shot onto both flanks. Preserve the height of
    // markings on the legs and across the belly instead of wrapping them
    // around a cylinder. Existing saved coats still use their original UVs.
    anatUvs[i * 2 + 1] = morph.photoProjection === 'side'
      ? clamp(y / headTopY, 0.015, 0.985)
      : vAnat

    const eye = z >= 0 ? eyeL : eyeR
    const shape = z >= 0 ? eyeShapeL : eyeShapeR
    const dzEye = (Math.abs(z) - Math.abs(eye[2])) / shape[0]
    const dyEye = (y - eye[1]) / shape[1] - dzEye * shape[2]
    const dEye = Math.hypot(dzEye, dyEye)
    const facingEye = smoothstep(-0.02, -0.012, x - eye[0])
    const eyeMask = (1 - smoothstep(0.84, 1.18, dEye)) * facingEye
    const eyeFurClear = (1 - smoothstep(0.99, 1.46, dEye)) * facingEye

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

    // Short pile along the bridge of the nose and legs. Leave a soft ruff
    // under the cheeks and a longer fringe where the bib meets the shoulders.
    const legFur = 1 - smoothstep(bellyY - 0.002, bellyY + 0.055, y)
    const skull = Math.max(isHeadZone, smoothstep(head[0] - 0.112, head[0] - 0.046, x) *
      smoothstep(head[1] - 0.056, head[1] + 0.014, y))
    const earFur = smoothstep(earBaseY - 0.023, earBaseY + 0.012, y) *
      smoothstep(0.010, 0.036, Math.abs(z)) * skull
    const bib = Math.exp(-(((x - chest[0] - 0.028) / 0.065) ** 2 + ((y - chest[1]) / 0.068) ** 2))
      * smoothstep(-0.45, 0.75, nx)
    const cheek = skull * smoothstep(0.025, 0.052, Math.abs(z)) *
      (1 - smoothstep(nose[1], nose[1] + 0.035, y))
    let lenScale = (0.93 - 0.53 * legFur - 0.17 * isPawZone - 0.52 * skull
      + 0.19 * bib + 0.16 * cheek) * furScaleGlobal * (1 - 0.52 * earFur)
    if (isTailNode[nid]) {
      const tailLen = (0.98 + 0.32 * clamp(morph.tailFluff - 0.8, 0, 0.9)) * furScaleGlobal
      lenScale += (tailLen - lenScale) * tailBlend[nid]
    }
    // Zero fur strictly over eyes, eyelid rims, wet nose, and mouth slit!
    const featureClear = Math.max(eyeMask, eyeFurClear, noseMask, noseFurClear, mouthMask * 0.85)
    lenScale *= Math.max(0, 1 - featureClear * 1.15)
    // Keep inner ear smooth too
    lenScale *= 1 - 0.48 * earFur * smoothstep(0.26, 0.82, nx)
    lenScale *= 1 - 0.28 * facingEye * (1 - smoothstep(1.3, 1.9, dEye))
    // The dog's narrow sockets sit close to the muzzle. Limit the longest
    // fibres there to the available clearance even when brushed sideways.
    if (isShiba && facingEye > 0.5) {
      const gap = Math.max(0, dEye - 1.02) * Math.min(shape[0], shape[1])
      lenScale = Math.min(lenScale, gap / 0.0164)
    }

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

    // Blend the coat's grain across transitions instead of switching direction
    // on a fixed plane. The chest parts under the chin, the back sweeps aft.
    const down = Math.max(legFur, bib)
    let fx = -0.91 + down * 0.75
    let fy = -0.28 - down * 0.73
    let fz = z * (1.6 + 5.0 * bib)
    if (skull > 0) {
      const brow = smoothstep(nose[1], nose[1] + 0.036, y)
      fx += ((x - nose[0]) * 8 - 0.4 - fx) * skull
      fy += (brow * 1.61 - 0.56 - fy) * skull
      fz += (z * (17 - 9 * brow) - fz) * skull
      // The short hair on the pinna follows its long axis. The brow and
      // cheek sweep away from the aperture rather than crossing it.
      fx += (-0.08 - fx) * earFur
      fy += (1 - fy) * earFur
      fz += (Math.sign(z) * 0.28 - fz) * earFur
      const rim = facingEye * (1 - smoothstep(1.22, 1.90, dEye))
      fy += (dyEye - fy) * rim
      fz += (Math.sign(z) * dzEye - fz) * rim
    }
    // Follow the tail centreline all the way around its hook.
    if (isTailNode[nid]) {
      const along = clamp(tailCoord[nid] - 0.5, 0, 4.9999)
      const j = Math.floor(along), u = along - j
      const a = tail[j], b = tail[j + 1], c = tail[j + 2]
      const tx = (b[0] - a[0]) * (1 - u) + (c[0] - b[0]) * u
      const ty = (b[1] - a[1]) * (1 - u) + (c[1] - b[1]) * u
      const tz = (b[2] - a[2]) * (1 - u) + (c[2] - b[2]) * u
      const length = Math.max(1e-5, Math.hypot(tx, ty, tz))
      fx += (tx / length - fx) * tailBlend[nid]
      fy += (ty / length - fy) * tailBlend[nid]
      fz += (tz / length - fz) * tailBlend[nid]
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
      eyeShapeL,
      eyeShapeR,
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

// The sculpt is already in metres. Keep the original weights and landmarks,
// bypassing the automatic rig intended for unrelated standing GLBs.
function bindDango(source: THREE.BufferGeometry,morph:PetMorphology,raw:CachedRawGlb):GlbPetSurfaceData {
  const {rig,face}=source.userData as {rig: BindRig;face:FaceLandmarks}
  const weld=source.getAttribute('_weld').array
  let count=0
  for(const w of weld) count=Math.max(count,w+1)
  const geometry=new THREE.BufferGeometry()
  // UV seams need distinct texture coordinates. The CPU skeleton and
  // picking use the original welded index, shared even at the eyelids.
  // getComponent decodes normalized and interleaved attributes. Older
  // assets already use float vectors in physical units.
  function decode(name:string,size:number){
    const a=source.getAttribute(name)
    if(!a.normalized && a instanceof THREE.BufferAttribute && a.array instanceof Float32Array)return a.array.slice()
    const data=new Float32Array(a.count*size)
    if(name==='_groom' && a.itemSize===2){
      for(let i=0;i<a.count;i++){
        const x=a.getX(i),y=a.getY(i),z=1-Math.abs(x)-Math.abs(y)
        const u=z<0 ? (1-Math.abs(y))*(x<0?-1:1) : x
        const v=z<0 ? (1-Math.abs(x))*(y<0?-1:1) : y
        const scale=1/Math.hypot(u,v,z)
        data[3*i]=u*scale;data[3*i+1]=v*scale;data[3*i+2]=z*scale
      }
    }else for(let i=0;i<a.count;i++) for(let k=0;k<size;k++){
      let value=a.getComponent(i,k)
      if(source.userData.compact){
        if(name==='_masks' && !k)value*=2
        if(name==='_lid'){
          value*=k<2?.016:k===3?2:1
          if(k===3 && Math.abs(Math.abs(value)-1)<.0001)value=Math.sign(value)
        }
      }
      data[i*size+k]=value
    }
    if(name==='_groom'){
      const normals=geometry.getAttribute('normal')
      for(let j=0;j<data.length;j+=3){
        const x=normals.array[j],y=normals.array[j+1],z=normals.array[j+2]
        const dot=x*data[j]+y*data[j+1]+z*data[j+2]
        data[j]-=x*dot;data[j+1]-=y*dot;data[j+2]-=z*dot
      }
    }
    return data
  }
  function bind(name:string,attribute:string,size:number,src?:Float32Array) {
    const data=src ?? decode(name,size)
    const packed=new Float32Array(count*size)
    for(let i=0;i<weld.length;i++)for(let c=0;c<size;c++)packed[weld[i]*size+c]=data[i*size+c]
    geometry.setAttribute(attribute,new THREE.BufferAttribute(data,size))
    return packed
  }
  const p=source.getAttribute('position').array
  const masks=decode('_masks',4)
  const photo=new Float32Array(weld.length*2)
  // Match the raised head and the undercoat's uNoseY + 20 mm axis.
  const portraitRise=face.nose[1]+.020-.168
  for(let i=0;i<weld.length;i++){
    const x=p[3*i],y=p[3*i+1],z=p[3*i+2]
    const tail=1-smoothstep(-.195,-.164,x)
    masks[4*i]*=morph.furLength*(1+tail*(morph.tailFluff-1)*.2)
    photo[i*2]=clamp((x+.30)/.55,.01,.99)
    photo[i*2+1]=morph.photoProjection==='front'
      ? .5+Math.atan2(z,y-.168-portraitRise*smoothstep(.095,.17,x))/(2*Math.PI)
      : clamp(y/.44,.01,.99)
  }
  const positions=bind('position','position',3),normals=bind('normal','normal',3)
  const skinIndices=bind('_bones','aSkinIndex',4),skinWeights=bind('_weights','aSkinWeight',4)
  const furFlows=bind('_groom','aFurFlow',3),furParams=bind('_masks','aFurParam',4,masks)
  // The substrate uses W for the colour mix, while the root sampler
  // needs the unmodified anatomical leather mask to place interdigital
  // hairs. Feather slate pigment into the lit web below the toe roll.
  if (face.optics1) {
    const substrate=masks.slice()
    for (let i=0;i<weld.length;i++) {
      const y=p[3*i+1]*1000
      if (y>=8) continue
      const w=4*i+3, pad=masks[w]
      const up=geometry.getAttribute('normal').getY(i)
      const sole=1-smoothstep(3.6,8,y)
      const floor=1-smoothstep(1.9,4.2,y)
      const ventral=1-smoothstep(-.78,.25,up)
      const smoke=(.306+.010*ventral+.008*floor)*Math.pow(sole,.173)
      // The visible toe side rolls past the pad long before the apex.
      // Keep the strongest pigment on its downward-facing load surface.
      const load=smoothstep(.28,.94,pad)*(1-smoothstep(.54,2.66,y))
      const side=smoothstep(-.93,-.43,up)
      const leather=load*(1-.985*side)
      substrate[w]=smoke+(1-smoke)*leather
    }
    geometry.setAttribute('aFurParam',new THREE.BufferAttribute(substrate,4))
  }
  const lids=bind('_lid','aLid',4)
  const uvs=bind('uv','uv',2),anatUvs=bind('','aAnatUv',2,photo)
  const split=source.index!.array
  const indices=new Uint32Array(split.length),cornerUV=new Float32Array(2*split.length)
  const chart=geometry.getAttribute('uv').array
  for(let i=0;i<split.length;i++){
    const j=split[i]
    indices[i]=weld[j]
    cornerUV[2*i]=chart[j*2]
    cornerUV[2*i+1]=chart[j*2+1]
  }
  geometry.setIndex(new THREE.BufferAttribute(split,1))
  geometry.computeBoundingSphere()
  return {geometry,positions,normals,uvs,anatUvs,skinIndices,skinWeights,furParams,furFlows,
    indices,rig,face,lids,cornerUV,eyes:raw.eyes,baseColorTex:raw.baseColorTex,
    normalTex:raw.normalTex,roughnessTex:raw.roughnessTex,isCurledBackTail:false}
}
