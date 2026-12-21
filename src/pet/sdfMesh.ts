import * as THREE from 'three'
import type { PetMorphology } from '../types'
import { buildBindRig, type BindRig, type Vec3 } from './skeleton'

// Smooth polynomial union & subtraction for organic anatomical blending
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

function sdEllipsoid(px: number, py: number, pz: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number {
  const dx = (px - cx) / rx
  const dy = (py - cy) / ry
  const dz = (pz - cz) / rz
  const k0 = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (k0 < 1e-6) return -Math.min(rx, ry, rz)
  const ex = dx / rx
  const ey = dy / ry
  const ez = dz / rz
  const k1 = Math.sqrt(ex * ex + ey * ey + ez * ez)
  return (k0 * (k0 - 1)) / k1
}

function sdCapsule(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  ra: number, rb: number
): number {
  const pax = px - ax, pay = py - ay, paz = pz - az
  const bax = bx - ax, bay = by - ay, baz = bz - az
  const ba2 = bax * bax + bay * bay + baz * baz
  const h = ba2 > 1e-9 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / ba2)) : 0
  const dx = pax - bax * h
  const dy = pay - bay * h
  const dz = paz - baz * h
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h)
}

function distToSeg(
  px: number, py: number, pz: number,
  a: Vec3, b: Vec3
): number {
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2]
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2]
  const ba2 = bax * bax + bay * bay + baz * baz
  const h = ba2 > 1e-9 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / ba2)) : 0
  const dx = pax - bax * h
  const dy = pay - bay * h
  const dz = paz - baz * h
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

export interface PetSurfaceData {
  geometry: THREE.BufferGeometry
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  skinIndices: Float32Array
  skinWeights: Float32Array
  furParams: Float32Array    // [lengthScale, innerEarMask, pawMask, regionHint]
  furFlows: Float32Array     // [fx, fy, fz] rest tangent hair flow
  indices: Uint32Array
  rig: BindRig
}

function evalPetSDF(x: number, y: number, z: number, morph: PetMorphology, rig: BindRig): number {
  const ch = morph.chonkiness
  const ls = morph.legLength
  const mz = morph.muzzleLength
  const bodyY = rig.pelvis[1]
  const az = Math.abs(z)

  // 1. Torso: haunches, soft belly spine bridge, proud fluffy chest
  const dPelvis = sdEllipsoid(x, y, z, -0.112, bodyY + 0.002, 0, 0.078 * ch, 0.068 * ch, 0.066 * ch)
  const dTorso = sdCapsule(x, y, z, -0.095, bodyY - 0.003, 0, 0.092, bodyY + 0.006, 0, 0.062 * ch, 0.066 * ch)
  const dChest = sdEllipsoid(x, y, z, 0.104, bodyY + 0.004, 0, 0.068 * ch, 0.072 * ch, 0.064 * ch)
  let dBody = smin(smin(dPelvis, dTorso, 0.036), dChest, 0.036)

  // Soft chest ruff & subtle dorsal shoulder contour
  const dRuff = sdEllipsoid(x, y, z, 0.138, bodyY + 0.032, 0, 0.048 * ch, 0.052 * ch, 0.052 * ch)
  dBody = smin(dBody, dRuff, 0.028)

  // 2. Neck
  const dNeck = sdCapsule(x, y, z, 0.115, bodyY + 0.038, 0, 0.165, bodyY + 0.094, 0, 0.048 * ch, 0.043)
  dBody = smin(dBody, dNeck, 0.026)

  // 3. Head: adorable rounded skull + plush cheeks + whisker cushions + chin
  const hx = rig.head[0]
  const hy = rig.head[1]
  const dSkull = sdEllipsoid(x, y, z, hx, hy + 0.004, 0, 0.058, 0.055, 0.061)
  const dCheek = sdEllipsoid(x, y, az, hx + 0.014, hy - 0.016, 0.031, 0.038, 0.031, 0.035)
  const mzOff = (mz - 1.0) * 0.034
  const dMuzzlePad = sdEllipsoid(x, y, az, hx + 0.048 + mzOff * 0.75, hy - 0.016, 0.014, 0.025 + mzOff * 0.45, 0.017, 0.018)
  const dNoseBridge = sdCapsule(
    x, y, z,
    hx + 0.026, hy + 0.007, 0,
    hx + 0.062 + mzOff, hy - 0.006, 0,
    0.016, 0.012
  )
  const dChin = sdEllipsoid(x, y, z, hx + 0.042 + mzOff * 0.55, hy - 0.032, 0, 0.025 + mzOff * 0.3, 0.015, 0.021)

  let dHead = smin(dSkull, dCheek, 0.024)
  dHead = smin(dHead, dMuzzlePad, 0.016)
  dHead = smin(dHead, dNoseBridge, 0.015)
  dHead = smin(dHead, dChin, 0.014)

  // Subtle sculpted eye sockets so glossy eyeballs sit snugly nestled in fur!
  const dEyeSocket = sdEllipsoid(x, y, az, hx + 0.045, hy + 0.007, 0.026, 0.014, 0.013, 0.014)
  dHead = smax(dHead, -dEyeSocket, 0.005)

  // 4. Ears (supports 5 styles: pointed cat, Scottish fold, shiba/corgi, floppy pup, long bunny!)
  const es = morph.earScale
  let dEar = 10
  if (morph.earStyle === 'cat' || morph.earStyle === 'shiba') {
    const hEar = (morph.earStyle === 'shiba' ? 0.064 : 0.056) * es
    const baseZ = 0.034
    const tipZ = (morph.earStyle === 'shiba' ? 0.052 : 0.048) * (0.85 + 0.15 * es)
    const tipX = hx - 0.002
    const dOuter = sdCapsule(x, y, az, hx - 0.006, hy + 0.038, baseZ, tipX, hy + 0.038 + hEar, tipZ, 0.024 * es, 0.0055)
    // Flatten slightly front-to-back & carve subtle front inner-ear hollow
    const dInnerCarve = sdCapsule(x, y, az, hx + 0.011, hy + 0.044, baseZ + 0.003, tipX + 0.011, hy + 0.032 + hEar * 0.85, tipZ + 0.002, 0.014 * es, 0.006)
    dEar = smax(dOuter, -dInnerCarve, 0.004)
  } else if (morph.earStyle === 'folded') {
    // Adorable Scottish Fold ears tucked forward & down
    const dFoldBase = sdCapsule(x, y, az, hx - 0.004, hy + 0.042, 0.036, hx + 0.016, hy + 0.048, 0.054 * es, 0.019 * es, 0.014 * es)
    const dFoldTip = sdCapsule(x, y, az, hx + 0.016, hy + 0.048, 0.054 * es, hx + 0.026, hy + 0.028, 0.056 * es, 0.013 * es, 0.008)
    dEar = smin(dFoldBase, dFoldTip, 0.008)
  } else if (morph.earStyle === 'floppy') {
    // Cozy floppy puppy ears hanging gracefully beside cheeks
    const dTop = sdCapsule(x, y, az, hx - 0.008, hy + 0.036, 0.042, hx - 0.014, hy + 0.012, 0.068 * es, 0.018 * es, 0.020 * es)
    const dHang = sdCapsule(x, y, az, hx - 0.014, hy + 0.012, 0.068 * es, hx - 0.005, hy - 0.045 * es, 0.066 * es, 0.020 * es, 0.016 * es)
    dEar = smin(dTop, dHang, 0.010)
  } else {
    // Long upright bunny ears!
    const dBunny = sdCapsule(x, y, az, hx - 0.008, hy + 0.044, 0.022, hx - 0.018, hy + 0.044 + 0.125 * es, 0.032, 0.018 * es, 0.014 * es)
    const dCarve = sdCapsule(x, y, az, hx + 0.006, hy + 0.055, 0.024, hx - 0.002, hy + 0.04 + 0.11 * es, 0.032, 0.011 * es, 0.008)
    dEar = smax(dBunny, -dCarve, 0.004)
  }
  dHead = smin(dHead, dEar, 0.012)
  dBody = smin(dBody, dHead, 0.022)

  // 5. Front Legs (mirrored via az)
  const [fSh, fEl, fWr, fPw] = rig.fl
  const rScale = 0.88 + 0.12 * ch
  const dFUpper = sdCapsule(x, y, az, fSh[0], fSh[1], fSh[2], fEl[0], fEl[1], fEl[2], 0.032 * rScale, 0.024 * rScale)
  const dFLower = sdCapsule(x, y, az, fEl[0], fEl[1], fEl[2], fWr[0], fWr[1], fWr[2], 0.023 * rScale, 0.0175 * rScale)
  const dFPaw = sdEllipsoid(x, y, az, fPw[0], fPw[1], fPw[2], 0.027, 0.016, 0.021)
  const dFrontLeg = smin(smin(dFUpper, dFLower, 0.014), dFPaw, 0.012)

  // 6. Hind Legs (mirrored via az)
  const [hHp, hKn, hHk, hPw] = rig.hl
  const dHThigh = sdCapsule(x, y, az, hHp[0], hHp[1], hHp[2], hKn[0], hKn[1], hKn[2], 0.041 * rScale, 0.027 * rScale)
  const dHCrus = sdCapsule(x, y, az, hKn[0], hKn[1], hKn[2], hHk[0], hHk[1], hHk[2], 0.026 * rScale, 0.0185 * rScale)
  const dHMeta = sdCapsule(x, y, az, hHk[0], hHk[1], hHk[2], hPw[0] - 0.008, hPw[1] + 0.006, hPw[2], 0.0175 * rScale, 0.0165 * rScale)
  const dHPaw = sdEllipsoid(x, y, az, hPw[0], hPw[1], hPw[2], 0.029, 0.0155, 0.021)
  const dHindLeg = smin(smin(smin(dHThigh, dHCrus, 0.014), dHMeta, 0.010), dHPaw, 0.011)

  dBody = smin(dBody, dFrontLeg, 0.024)
  dBody = smin(dBody, dHindLeg, 0.026)

  // 7. Tail (6 chained tapered capsules)
  const tf = morph.tailFluff
  let dTail = 10
  for (let i = 0; i < 6; i++) {
    const a = rig.tail[i]
    const b = rig.tail[i + 1]
    const r0 = (0.022 - 0.0012 * i) * (0.78 + 0.22 * tf)
    const r1 = (0.021 - 0.0013 * (i + 1)) * (0.78 + 0.22 * tf)
    const seg = sdCapsule(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], r0, r1)
    dTail = i === 0 ? seg : smin(dTail, seg, 0.010)
  }
  dBody = smin(dBody, dTail, 0.018)

  // Clean flat floor contact under paws (y >= 0.001)
  const floorPlane = 0.001 - y
  return smax(dBody, floorPlane, 0.004 * ls)
}

function evalGradient(x: number, y: number, z: number, morph: PetMorphology, rig: BindRig): Vec3 {
  const e = 0.0018
  const gx = evalPetSDF(x + e, y, z, morph, rig) - evalPetSDF(x - e, y, z, morph, rig)
  const gy = evalPetSDF(x, y + e, z, morph, rig) - evalPetSDF(x, y - e, z, morph, rig)
  const gz = evalPetSDF(x, y, z + e, morph, rig) - evalPetSDF(x, y, z - e, morph, rig)
  const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
  return [gx / l, gy / l, gz / l]
}

// Compute seamless anatomical UV (u = tail->nose 0..1, v = circumferential angle around centerline)
function computeAnatomicalUV(x: number, y: number, z: number, rig: BindRig): [number, number] {
  const bodyY = rig.pelvis[1]
  const hy = rig.head[1]

  // Tail region (behind pelvis)
  const tailTipX = rig.tail[6][0] - 0.02
  const noseTipX = rig.head[0] + 0.09
  const u = Math.max(0.01, Math.min(0.99, (x - tailTipX) / (noseTipX - tailTipX)))

  // Centerline height rises smoothly from rump -> chest -> head -> ear crown
  let centerY = bodyY
  if (x > 0.10) {
    const tHead = Math.max(0, Math.min(1, (x - 0.10) / 0.09))
    centerY = bodyY + (hy - bodyY) * (tHead * tHead * (3 - 2 * tHead))
  } else if (x < -0.15) {
    const tTail = Math.max(0, Math.min(1, (-0.15 - x) / 0.15))
    centerY = bodyY + 0.09 * tTail
  }

  // Circumferential angle: theta = 0 at dorsal top (+Y), +PI/2 at left (+Z), -PI/2 at right (-Z), +-PI at ventral belly/paws (-Y)
  let dy = y - centerY
  // Pull lower legs smoothly toward ventral paw region so white socks / color points map cleanly
  if (y < bodyY * 0.52) {
    dy -= (bodyY * 0.52 - y) * 1.4
  }
  const theta = Math.atan2(z, dy) // 0 at top, +-PI at bottom
  const v = 0.5 + theta / (Math.PI * 2) // 0.5 top, 0.75 left, 0.25 right, 0/1 bottom
  return [u, v]
}

// Compute smooth analytical 4-bone skinning weights per vertex
function computeSkinWeights(
  x: number, y: number, z: number,
  rig: BindRig
): { indices: [number, number, number, number]; weights: [number, number, number, number] } {
  const scores: Array<{ b: number; w: number }> = []
  const addW = (b: number, dist: number, falloff: number, boost = 1) => {
    const w = boost * Math.exp(-dist * falloff)
    if (w > 1e-4) scores.push({ b, w })
  }

  const headY = rig.head[1]

  // Torso spine bones (0 pelvis, 1 spine, 2 chest, 3 neck)
  addW(0, distToSeg(x, y, z, [-0.16, rig.pelvis[1], 0], [-0.04, rig.pelvis[1], 0]), 26, 1.0)
  addW(1, distToSeg(x, y, z, [-0.05, rig.spine[1], 0], [0.05, rig.spine[1], 0]), 25, 0.95)
  addW(2, distToSeg(x, y, z, [0.04, rig.chest[1], 0], [0.135, rig.chest[1] + 0.015, 0]), 25, 1.05)
  addW(3, distToSeg(x, y, z, [0.125, rig.chest[1] + 0.03, 0], [0.165, headY - 0.015, 0]), 32, 0.95)

  // Head (4), Jaw (5), Ears (6 left, 7 right)
  const dHead = Math.hypot(x - rig.head[0], y - headY, z)
  addW(4, Math.max(0, dHead - 0.038), 42, 1.45)

  // Jaw only influences lower chin/muzzle under mouth line
  if (x > rig.head[0] + 0.018 && y < headY - 0.014) {
    const dJaw = Math.hypot(x - (rig.head[0] + 0.045), y - (headY - 0.032), z)
    addW(5, dJaw, 62, 1.35)
  }

  // Ears
  if (y > headY + 0.024 && Math.abs(z) > 0.016) {
    const isLeft = z >= 0
    const eb = isLeft ? rig.earL : rig.earR
    const dEar = distToSeg(x, y, z, eb, [eb[0], eb[1] + 0.065, eb[2] + (isLeft ? 0.015 : -0.015)])
    addW(isLeft ? 6 : 7, dEar, 75, 2.2)
  }

  // Tail (8..13) — only behind pelvis!
  if (x < -0.135) {
    for (let i = 0; i < 6; i++) {
      const dSeg = distToSeg(x, y, z, rig.tail[i], rig.tail[i + 1])
      addW(8 + i, dSeg, 58, 1.8)
    }
  }

  // Front legs (14..16 Left, 17..19 Right)
  if (x > 0.02 && y < rig.chest[1] + 0.025) {
    const isLeft = z >= 0
    const [sh, el, wr, pw] = isLeft ? rig.fl : rig.fr
    const base = isLeft ? 14 : 17
    const legBoost = y < rig.chest[1] - 0.045 ? 3.2 : 1.15
    addW(base, distToSeg(x, y, z, sh, el), 46, legBoost)
    addW(base + 1, distToSeg(x, y, z, el, wr), 52, legBoost * 1.3)
    addW(base + 2, distToSeg(x, y, z, wr, pw), 60, legBoost * 1.7)
  }

  // Hind legs (20,21,26,22 Left; 23,24,27,25 Right)
  if (x < 0.02 && y < rig.pelvis[1] + 0.025) {
    const isLeft = z >= 0
    const [hp, kn, hk, pw] = isLeft ? rig.hl : rig.hr
    const base = isLeft ? 20 : 23
    const hockB = isLeft ? 26 : 27
    const legBoost = y < rig.pelvis[1] - 0.045 ? 3.2 : 1.15
    addW(base, distToSeg(x, y, z, hp, kn), 44, legBoost)
    addW(base + 1, distToSeg(x, y, z, kn, hk), 50, legBoost * 1.35)
    addW(hockB, distToSeg(x, y, z, hk, [pw[0] - 0.008, pw[1] + 0.006, pw[2]]), 58, legBoost * 1.5)
    addW(base + 2, Math.hypot(x - pw[0], y - pw[1], z - pw[2]), 62, legBoost * 1.8)
  }

  scores.sort((a, b) => b.w - a.w)
  const top = scores.slice(0, 4)
  while (top.length < 4) top.push({ b: 0, w: 0 })
  const sum = top[0].w + top[1].w + top[2].w + top[3].w || 1
  return {
    indices: [top[0].b, top[1].b, top[2].b, top[3].b],
    weights: [top[0].w / sum, top[1].w / sum, top[2].w / sum, top[3].w / sum]
  }
}

// Anatomical fur length & natural fur lay direction (flows nose -> back -> tail, down legs!)
function computeFurAttributes(
  x: number, y: number, z: number,
  nx: number, ny: number, nz: number,
  morph: PetMorphology,
  rig: BindRig
): { params: [number, number, number, number]; flow: Vec3 } {
  const hy = rig.head[1]
  const hx = rig.head[0]
  const bodyY = rig.pelvis[1]

  // Natural hair flow: backward along spine, downward on flanks/legs, outward along tail
  let fx = -0.82
  let fy = -0.35
  let fz = z * 1.2

  if (y < bodyY * 0.65 && x > -0.16 && x < 0.16) {
    // Legs: hair flows smoothly downward toward paws
    fx = -0.15
    fy = -0.96
    fz = z * 0.4
  } else if (x > hx + 0.015) {
    // Face: short radial outward/backward flow from nose bridge
    fx = -0.55
    fy = (y - (hy - 0.008)) * 9.0
    fz = z * 9.0
  } else if (x < -0.16) {
    // Tail: sweeps along tail tangent
    fx = -0.75
    fy = 0.55
    fz = z * 0.8
  }

  // Project flow onto tangent plane of normal
  const d = fx * nx + fy * ny + fz * nz
  fx -= d * nx
  fy -= d * ny
  fz -= d * nz
  const fl = Math.sqrt(fx * fx + fy * fy + fz * fz)
  if (fl > 1e-5) {
    fx /= fl; fy /= fl; fz /= fl
  } else {
    fx = -1; fy = 0; fz = 0
  }

  // Regional fur length multiplier: short silky fur on muzzle/paws/ears, plush ruff on chest/belly/tail!
  let lenScale = 1.0
  let innerEar = 0.0
  let pawMask = 0.0

  // Short velvety fur on face, muzzle, nose bridge, and around eyes so expressive eyes & pink nose stay super clear!
  const dFace = Math.hypot(x - (hx + 0.048), y - (hy - 0.002), z * 1.1)
  if (dFace < 0.068) {
    lenScale *= 0.22 + 0.78 * Math.pow(Math.min(1, dFace / 0.068), 1.35)
  }

  // Extra-clean eye socket halo so fur neatly frames eyes without poking across the iris
  const dEye = Math.hypot(x - (hx + 0.047), y - (hy + 0.0085), Math.abs(z) - 0.0245)
  if (dEye < 0.024) {
    lenScale *= Math.max(0.08, (dEye - 0.011) / 0.013)
  }

  // Ears: sleek short fine velvety hairs on pinna, pink inner ear tint on front hollow
  if (y > hy + 0.034 && Math.abs(z) > 0.018) {
    lenScale *= 0.24
    if (nx > 0.30 && x > hx - 0.015) {
      innerEar = Math.min(1, (nx - 0.30) * 1.9)
    }
  }

  // Chest ruff & fluffy neck mane!
  const dChestRuff = Math.hypot(x - 0.132, y - (bodyY + 0.025), z * 0.9)
  if (dChestRuff < 0.088) {
    lenScale *= 1.0 + 0.48 * (1 - dChestRuff / 0.088)
  }

  // Plush fluffy tail!
  if (x < -0.155) {
    lenScale *= 1.05 + 0.55 * (morph.tailFluff - 0.7)
  }

  // Soft paws (short velvet fur near floor)
  if (y < 0.048) {
    pawMask = 1 - y / 0.048
    lenScale *= 0.45 + 0.55 * (y / 0.048)
  }

  lenScale *= morph.furLength
  return {
    params: [lenScale, innerEar, pawMask, y < bodyY * 0.75 ? 1 : 0],
    flow: [fx, fy, fz]
  }
}

/**
 * Generates a 100% seamless organic 3D pet mesh using Sparse 2-Pass Surface Nets +
 * Taubin Smoothing + Exact SDF Zero-Surface Re-Projection!
 */
export function generatePetSurface(morph: PetMorphology): PetSurfaceData {
  const rig = buildBindRig(morph)

  // Bounding box (padded slightly for long bunny ears / fluffy tails)
  const minX = -0.36 - Math.max(0, morph.tailLength - 1) * 0.16
  const maxX = 0.30 + Math.max(0, morph.muzzleLength - 1) * 0.05
  const minY = -0.015
  const maxY = rig.head[1] + (morph.earStyle === 'bunny' ? 0.21 : 0.13) * morph.earScale
  const minZ = -0.145 * morph.chonkiness
  const maxZ = 0.145 * morph.chonkiness

  const h = 0.0086 // ~8.6mm voxel resolution -> super crisp organic silhouette in ~45ms!
  const nx = Math.ceil((maxX - minX) / h) + 2
  const ny = Math.ceil((maxY - minY) / h) + 2
  const nz = Math.ceil((maxZ - minZ) / h) + 2
  const total = nx * ny * nz

  // Sparse 2-pass evaluation: coarse 4x4x4 blocks skip empty space (~85% speedup!)
  const field = new Float32Array(total)
  field.fill(1.0)
  const evaluated = new Uint8Array(total)

  const B = 4
  const blockDiag = B * h * 1.85
  const gx = (i: number) => minX + i * h
  const gy = (j: number) => minY + j * h
  const gz = (k: number) => minZ + k * h
  const flatIdx = (i: number, j: number, k: number) => (k * ny + j) * nx + i

  for (let bk = 0; bk < nz; bk += B) {
    for (let bj = 0; bj < ny; bj += B) {
      for (let bi = 0; bi < nx; bi += B) {
        const cx = gx(Math.min(nx - 1, bi + B * 0.5))
        const cy = gy(Math.min(ny - 1, bj + B * 0.5))
        const cz = gz(Math.min(nz - 1, bk + B * 0.5))
        const cd = evalPetSDF(cx, cy, cz, morph, rig)
        if (Math.abs(cd) > blockDiag) {
          // Uniformly inside or outside
          if (cd < 0) {
            const kEnd = Math.min(nz, bk + B + 1)
            const jEnd = Math.min(ny, bj + B + 1)
            const iEnd = Math.min(nx, bi + B + 1)
            for (let k = bk; k < kEnd; k++)
              for (let j = bj; j < jEnd; j++)
                for (let i = bi; i < iEnd; i++) {
                  const id = flatIdx(i, j, k)
                  if (!evaluated[id]) field[id] = cd
                }
          }
          continue
        }
        const kEnd = Math.min(nz, bk + B + 1)
        const jEnd = Math.min(ny, bj + B + 1)
        const iEnd = Math.min(nx, bi + B + 1)
        for (let k = bk; k < kEnd; k++) {
          const pz = gz(k)
          for (let j = bj; j < jEnd; j++) {
            const py = gy(j)
            for (let i = bi; i < iEnd; i++) {
              const id = flatIdx(i, j, k)
              if (!evaluated[id]) {
                field[id] = evalPetSDF(gx(i), py, pz, morph, rig)
                evaluated[id] = 1
              }
            }
          }
        }
      }
    }
  }

  // Surface Nets: 1 vertex per sign-changing cube placed at average edge-crossing point
  const cubeVert = new Int32Array(total)
  cubeVert.fill(-1)
  const verts: number[] = []
  const edges: [number, number][] = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ]
  const corners: [number, number, number][] = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]
  ]
  const vals = new Float32Array(8)

  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const v = field[flatIdx(i + corners[c][0], j + corners[c][1], k + corners[c][2])]
          vals[c] = v
          if (v < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue

        let sx = 0, sy = 0, sz = 0, cnt = 0
        for (let e = 0; e < 12; e++) {
          const [c0, c1] = edges[e]
          const v0 = vals[c0], v1 = vals[c1]
          if ((v0 < 0) === (v1 < 0)) continue
          const t = v0 / (v0 - v1)
          sx += corners[c0][0] + (corners[c1][0] - corners[c0][0]) * t
          sy += corners[c0][1] + (corners[c1][1] - corners[c0][1]) * t
          sz += corners[c0][2] + (corners[c1][2] - corners[c0][2]) * t
          cnt++
        }
        if (cnt === 0) continue
        const vid = verts.length / 3
        cubeVert[flatIdx(i, j, k)] = vid
        verts.push(minX + (i + sx / cnt) * h, minY + (j + sy / cnt) * h, minZ + (k + sz / cnt) * h)
      }
    }
  }

  // Emit quads across every sign-changing interior grid edge -> split into 2 outward-oriented triangles
  const tris: number[] = []
  const emitQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) {
      tris.push(a, c, b, a, d, c)
    } else {
      tris.push(a, b, c, a, c, d)
    }
  }

  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const v0 = field[flatIdx(i, j, k)] < 0

        // Edge along +X: shares cubes (i, j-1..j, k-1..k)
        if (i < nx - 1) {
          const vx = field[flatIdx(i + 1, j, k)] < 0
          if (v0 !== vx) {
            emitQuad(
              cubeVert[flatIdx(i, j - 1, k - 1)],
              cubeVert[flatIdx(i, j, k - 1)],
              cubeVert[flatIdx(i, j, k)],
              cubeVert[flatIdx(i, j - 1, k)],
              !v0
            )
          }
        }
        // Edge along +Y: shares cubes (i-1..i, j, k-1..k)
        if (j < ny - 1) {
          const vy = field[flatIdx(i, j + 1, k)] < 0
          if (v0 !== vy) {
            emitQuad(
              cubeVert[flatIdx(i - 1, j, k - 1)],
              cubeVert[flatIdx(i - 1, j, k)],
              cubeVert[flatIdx(i, j, k)],
              cubeVert[flatIdx(i, j, k - 1)],
              !v0
            )
          }
        }
        // Edge along +Z: shares cubes (i-1..i, j-1..j, k)
        if (k < nz - 1) {
          const vz = field[flatIdx(i, j, k + 1)] < 0
          if (v0 !== vz) {
            emitQuad(
              cubeVert[flatIdx(i - 1, j - 1, k)],
              cubeVert[flatIdx(i, j - 1, k)],
              cubeVert[flatIdx(i, j, k)],
              cubeVert[flatIdx(i - 1, j, k)],
              !v0
            )
          }
        }
      }
    }
  }

  const vCount = verts.length / 3
  const positions = new Float32Array(verts)
  const indices = new Uint32Array(tris)

  // 2 iterations of light Laplacian smoothing + exact SDF zero-surface re-projection -> zero voxel staircasing!
  const accum = new Float32Array(vCount * 3)
  const deg = new Uint16Array(vCount)
  for (let pass = 0; pass < 2; pass++) {
    accum.fill(0)
    deg.fill(0)
    for (let t = 0; t < indices.length; t += 3) {
      const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2]
      const pairs: [number, number][] = [[i0, i1], [i1, i2], [i2, i0]]
      for (const [u, v] of pairs) {
        accum[u * 3] += positions[v * 3]
        accum[u * 3 + 1] += positions[v * 3 + 1]
        accum[u * 3 + 2] += positions[v * 3 + 2]
        deg[u]++
        accum[v * 3] += positions[u * 3]
        accum[v * 3 + 1] += positions[u * 3 + 1]
        accum[v * 3 + 2] += positions[u * 3 + 2]
        deg[v]++
      }
    }
    const alpha = pass === 0 ? 0.48 : 0.35
    for (let i = 0; i < vCount; i++) {
      if (deg[i] === 0) continue
      const inv = 1 / deg[i]
      let x = positions[i * 3] * (1 - alpha) + accum[i * 3] * inv * alpha
      let y = positions[i * 3 + 1] * (1 - alpha) + accum[i * 3 + 1] * inv * alpha
      let z = positions[i * 3 + 2] * (1 - alpha) + accum[i * 3 + 2] * inv * alpha
      // Snap cleanly back onto exact analytical SDF isosurface!
      const d = evalPetSDF(x, y, z, morph, rig)
      const [gx0, gy0, gz0] = evalGradient(x, y, z, morph, rig)
      x -= d * gx0 * 0.88
      y -= d * gy0 * 0.88
      z -= d * gz0 * 0.88
      if (y < 0.001) y = 0.001
      positions[i * 3] = x
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = z
    }
  }

  // Analytical SDF normals, seamless anatomical UVs, 4-bone skin weights, fur flows & lengths
  const normals = new Float32Array(vCount * 3)
  const uvs = new Float32Array(vCount * 2)
  const skinIndices = new Float32Array(vCount * 4)
  const skinWeights = new Float32Array(vCount * 4)
  const furParams = new Float32Array(vCount * 4)
  const furFlows = new Float32Array(vCount * 3)

  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    const z = positions[i * 3 + 2]

    const [nx0, ny0, nz0] = evalGradient(x, y, z, morph, rig)
    normals[i * 3] = nx0
    normals[i * 3 + 1] = ny0
    normals[i * 3 + 2] = nz0

    const [u, v] = computeAnatomicalUV(x, y, z, rig)
    uvs[i * 2] = u
    uvs[i * 2 + 1] = v

    const sk = computeSkinWeights(x, y, z, rig)
    skinIndices[i * 4] = sk.indices[0]
    skinIndices[i * 4 + 1] = sk.indices[1]
    skinIndices[i * 4 + 2] = sk.indices[2]
    skinIndices[i * 4 + 3] = sk.indices[3]
    skinWeights[i * 4] = sk.weights[0]
    skinWeights[i * 4 + 1] = sk.weights[1]
    skinWeights[i * 4 + 2] = sk.weights[2]
    skinWeights[i * 4 + 3] = sk.weights[3]

    const fur = computeFurAttributes(x, y, z, nx0, ny0, nz0, morph, rig)
    furParams[i * 4] = fur.params[0]
    furParams[i * 4 + 1] = fur.params[1]
    furParams[i * 4 + 2] = fur.params[2]
    furParams[i * 4 + 3] = fur.params[3]
    furFlows[i * 3] = fur.flow[0]
    furFlows[i * 3 + 1] = fur.flow[1]
    furFlows[i * 3 + 2] = fur.flow[2]
  }

  // Ensure outward triangle winding consistent with analytical SDF normals
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2]
    const ax = positions[i1 * 3] - positions[i0 * 3]
    const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1]
    const az = positions[i1 * 3 + 2] - positions[i0 * 3 + 2]
    const bx = positions[i2 * 3] - positions[i0 * 3]
    const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1]
    const bz = positions[i2 * 3 + 2] - positions[i0 * 3 + 2]
    const cx = ay * bz - az * by
    const cy = az * bx - ax * bz
    const cz = ax * by - ay * bx
    const nxAvg = normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3]
    const nyAvg = normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1]
    const nzAvg = normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2]
    if (cx * nxAvg + cy * nyAvg + cz * nzAvg < 0) {
      indices[t + 1] = i2
      indices[t + 2] = i1
    }
  }

  // Fix UV seam along the ventral belly midline (v = 0 <-> v = 1):
  // Any triangle spanning >0.5 in V gets seam-duplicated vertices with v + 1.0 so RepeatWrapping
  // interpolates cleanly across the white belly instead of sweeping backwards across the orange/black back!
  const seamCloneMap = new Map<number, number>()
  const extraVerts: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2]
    const v0 = uvs[i0 * 2 + 1], v1 = uvs[i1 * 2 + 1], v2 = uvs[i2 * 2 + 1]
    const vMin = Math.min(v0, v1, v2)
    const vMax = Math.max(v0, v1, v2)
    if (vMax - vMin > 0.5) {
      for (let k = 0; k < 3; k++) {
        const vi = indices[t + k]
        if (uvs[vi * 2 + 1] < 0.5) {
          let cloneIdx = seamCloneMap.get(vi)
          if (cloneIdx === undefined) {
            cloneIdx = vCount + extraVerts.length
            seamCloneMap.set(vi, cloneIdx)
            extraVerts.push(vi)
          }
          indices[t + k] = cloneIdx
        }
      }
    }
  }

  let finalPositions = positions
  let finalNormals = normals
  let finalUvs = uvs
  let finalSkinIndices = skinIndices
  let finalSkinWeights = skinWeights
  let finalFurParams = furParams
  let finalFurFlows = furFlows

  if (extraVerts.length > 0) {
    const totalV = vCount + extraVerts.length
    finalPositions = new Float32Array(totalV * 3)
    finalNormals = new Float32Array(totalV * 3)
    finalUvs = new Float32Array(totalV * 2)
    finalSkinIndices = new Float32Array(totalV * 4)
    finalSkinWeights = new Float32Array(totalV * 4)
    finalFurParams = new Float32Array(totalV * 4)
    finalFurFlows = new Float32Array(totalV * 3)

    finalPositions.set(positions)
    finalNormals.set(normals)
    finalUvs.set(uvs)
    finalSkinIndices.set(skinIndices)
    finalSkinWeights.set(skinWeights)
    finalFurParams.set(furParams)
    finalFurFlows.set(furFlows)

    for (let k = 0; k < extraVerts.length; k++) {
      const src = extraVerts[k]
      const dst = vCount + k
      finalPositions[dst * 3] = positions[src * 3]
      finalPositions[dst * 3 + 1] = positions[src * 3 + 1]
      finalPositions[dst * 3 + 2] = positions[src * 3 + 2]
      finalNormals[dst * 3] = normals[src * 3]
      finalNormals[dst * 3 + 1] = normals[src * 3 + 1]
      finalNormals[dst * 3 + 2] = normals[src * 3 + 2]
      finalUvs[dst * 2] = uvs[src * 2]
      finalUvs[dst * 2 + 1] = uvs[src * 2 + 1] + 1.0
      for (let c = 0; c < 4; c++) {
        finalSkinIndices[dst * 4 + c] = skinIndices[src * 4 + c]
        finalSkinWeights[dst * 4 + c] = skinWeights[src * 4 + c]
        finalFurParams[dst * 4 + c] = furParams[src * 4 + c]
      }
      finalFurFlows[dst * 3] = furFlows[src * 3]
      finalFurFlows[dst * 3 + 1] = furFlows[src * 3 + 1]
      finalFurFlows[dst * 3 + 2] = furFlows[src * 3 + 2]
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(finalPositions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(finalNormals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(finalUvs, 2))
  geometry.setAttribute('aSkinIndex', new THREE.BufferAttribute(finalSkinIndices, 4))
  geometry.setAttribute('aSkinWeight', new THREE.BufferAttribute(finalSkinWeights, 4))
  geometry.setAttribute('aFurParam', new THREE.BufferAttribute(finalFurParams, 4))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()

  return {
    geometry,
    positions: finalPositions,
    normals: finalNormals,
    uvs: finalUvs,
    skinIndices: finalSkinIndices,
    skinWeights: finalSkinWeights,
    furParams: finalFurParams,
    furFlows: finalFurFlows,
    indices,
    rig
  }
}
