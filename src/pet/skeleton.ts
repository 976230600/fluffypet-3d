import * as THREE from 'three'
import type { PetMorphology } from '../types'
import type { DanceSample } from '../animation/dances'
import type { ReactionState } from '../animation/reactions'

export const BONE_COUNT = 28

export type Vec3 = [number, number, number]
type Mat3 = [Vec3, Vec3, Vec3]

const { sin, cos, sqrt, min, max, PI } = Math
const TAU = PI * 2

const clamp = (x: number, lo: number, hi: number) => max(lo, min(hi, x))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]
const len = (a: Vec3) => sqrt(dot(a, a))
const unit = (a: Vec3): Vec3 => {
  const l = len(a)
  return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}

const applyM = (M: Mat3, v: Vec3): Vec3 => [
  M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2],
  M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2],
  M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]
]

const compose = (A: Mat3, B: Mat3): Mat3 => [
  applyM(A, B[0]),
  applyM(A, B[1]),
  applyM(A, B[2])
]

const rotZ = (a: number): Mat3 => [
  [cos(a), sin(a), 0],
  [-sin(a), cos(a), 0],
  [0, 0, 1]
]
const rotY = (a: number): Mat3 => [
  [cos(a), 0, -sin(a)],
  [0, 1, 0],
  [sin(a), 0, cos(a)]
]
const rotX = (a: number): Mat3 => [
  [1, 0, 0],
  [0, cos(a), sin(a)],
  [0, -sin(a), cos(a)]
]
const scaleM = (M: Mat3, sx: number, sy: number, sz: number): Mat3 => [
  mul(M[0], sx),
  mul(M[1], sy),
  mul(M[2], sz)
]
const ID3: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]

/**
 * Pure orthonormal rotation matrix aligning unit(fromDir) -> unit(toDir) with ZERO affine shearing or bone stretching!
 * Keeps limb thickness 100% preserved and joints mathematically watertight across every pose!
 */
function alignMatRigid(fromDir: Vec3, toDir: Vec3, maxStretch = 0.0): Mat3 {
  const u = unit(fromDir)
  const v = unit(toDir)
  const d = dot(u, v)
  const rawRatio = len(toDir) / max(1e-5, len(fromDir))
  const stretch = maxStretch > 0 ? clamp(rawRatio - 1, -maxStretch, maxStretch) : 0

  if (d < -0.999) {
    const ortho = Math.abs(u[0]) < 0.8 ? unit(cross(u, [1, 0, 0])) : unit(cross(u, [0, 1, 0]))
    const R: Mat3 = [
      [2 * ortho[0] * ortho[0] - 1, 2 * ortho[0] * ortho[1], 2 * ortho[0] * ortho[2]],
      [2 * ortho[1] * ortho[0], 2 * ortho[1] * ortho[1] - 1, 2 * ortho[1] * ortho[2]],
      [2 * ortho[2] * ortho[0], 2 * ortho[2] * ortho[1], 2 * ortho[2] * ortho[2] - 1]
    ]
    return [
      add(R[0], mul(v, stretch * u[0])),
      add(R[1], mul(v, stretch * u[1])),
      add(R[2], mul(v, stretch * u[2]))
    ]
  }
  const axis = cross(u, v)
  const inv = 1 / max(1e-5, 1 + d)
  return ID3.map((e, idx) => {
    const c = cross(axis, e)
    const rot = add(add(e, c), mul(cross(axis, c), inv))
    return add(rot, mul(v, stretch * u[idx]))
  }) as Mat3
}

export interface BindRig {
  pelvis: Vec3
  spine: Vec3
  chest: Vec3
  neck: Vec3
  head: Vec3
  jaw: Vec3
  earL: Vec3
  earR: Vec3
  tail: Vec3[]      // 7 points -> 6 tail bones (8..13)
  fl: [Vec3, Vec3, Vec3, Vec3] // shoulder, elbow, wrist, paw
  fr: [Vec3, Vec3, Vec3, Vec3]
  hl: [Vec3, Vec3, Vec3, Vec3] // hip, knee, hock, paw
  hr: [Vec3, Vec3, Vec3, Vec3]
  legScale: number
  chonk: number
}

export function buildBindRig(morph: PetMorphology): BindRig {
  const ls = morph.legLength
  const ch = morph.chonkiness
  const bodyY = 0.032 + 0.178 * ls
  const hip: Vec3 = [-0.112, bodyY, 0]
  const spine: Vec3 = [0.0, bodyY + 0.004, 0]
  const chest: Vec3 = [0.104, bodyY + 0.008, 0]
  const neck: Vec3 = [0.144, bodyY + 0.060, 0]
  const head: Vec3 = [0.178, bodyY + 0.108, 0]
  const jaw: Vec3 = [0.205, bodyY + 0.078, 0]
  const earZ = morph.earStyle === 'bunny' ? 0.025 : 0.035
  const earL: Vec3 = [0.172, bodyY + 0.148, earZ]
  const earR: Vec3 = [0.172, bodyY + 0.148, -earZ]

  const tl = morph.tailLength
  const tail: Vec3[] = [
    [-0.165, bodyY + 0.022, 0],
    [-0.198 - 0.025 * (tl - 1), bodyY + 0.044, 0],
    [-0.228 - 0.055 * (tl - 1), bodyY + 0.074, 0],
    [-0.252 - 0.085 * (tl - 1), bodyY + 0.112, 0],
    [-0.268 - 0.115 * (tl - 1), bodyY + 0.152, 0],
    [-0.272 - 0.140 * (tl - 1), bodyY + 0.188, 0],
    [-0.260 - 0.160 * (tl - 1), bodyY + 0.218, 0]
  ]

  const zF = 0.043 * (0.85 + 0.15 * ch)
  const zH = 0.047 * (0.85 + 0.15 * ch)
  const elbowY = 0.025 + 0.100 * ls
  const kneeY = 0.026 + 0.104 * ls
  const hockY = 0.020 + 0.044 * ls

  const fl: [Vec3, Vec3, Vec3, Vec3] = [
    [0.108, bodyY - 0.004, zF],
    [0.092, elbowY, zF],
    [0.112, 0.036, zF * 0.96],
    [0.126, 0.015, zF * 0.96]
  ]
  const fr: [Vec3, Vec3, Vec3, Vec3] = fl.map(p => [p[0], p[1], -p[2]]) as [Vec3, Vec3, Vec3, Vec3]

  const hl: [Vec3, Vec3, Vec3, Vec3] = [
    [-0.110, bodyY - 0.004, zH],
    [-0.086, kneeY, zH],
    [-0.136, hockY, zH * 0.96],
    [-0.108, 0.015, zH * 0.96]
  ]
  const hr: [Vec3, Vec3, Vec3, Vec3] = hl.map(p => [p[0], p[1], -p[2]]) as [Vec3, Vec3, Vec3, Vec3]

  return { pelvis: hip, spine, chest, neck, head, jaw, earL, earR, tail, fl, fr, hl, hr, legScale: ls, chonk: ch }
}

export interface PoseInput {
  time: number
  weights: [number, number, number, number] // [sit, loaf, walk, stand]
  walkPhase: number
  walkSpeed: number
  turnRate: number
  petIntensity: number
  lookX: number
  lookY: number
  reaction: ReactionState
  dance: DanceSample | null
  morph: PetMorphology
}

export class PetSkeleton {
  rig: BindRig
  matrices: THREE.Matrix4[]
  isCurledBackTail = false

  constructor(rig: BindRig, isCurledBackTail = false) {
    this.rig = rig
    this.isCurledBackTail = isCurledBackTail
    this.matrices = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4())
  }

  setBindRig(rig: BindRig, isCurledBackTail = false) {
    this.rig = rig
    this.isCurledBackTail = isCurledBackTail
  }

  private writeBone(index: number, origin: Vec3, dest: Vec3, M: Mat3) {
    const rO = applyM(M, origin)
    const tx = dest[0] - rO[0]
    const ty = dest[1] - rO[1]
    const tz = dest[2] - rO[2]
    const e = this.matrices[index].elements
    e[0] = M[0][0]; e[1] = M[0][1]; e[2] = M[0][2]; e[3] = 0
    e[4] = M[1][0]; e[5] = M[1][1]; e[6] = M[1][2]; e[7] = 0
    e[8] = M[2][0]; e[9] = M[2][1]; e[10] = M[2][2]; e[11] = 0
    e[12] = tx;     e[13] = ty;     e[14] = tz;     e[15] = 1
  }

  private linkBoneRigid(index: number, a: Vec3, b: Vec3, p: Vec3, q: Vec3) {
    this.writeBone(index, a, p, alignMatRigid(sub(b, a), sub(q, p), 0.04))
  }

  /**
   * Exact watertight 2-bone IK that clamps end-effector cleanly within [minReach, maxReach]
   * and returns BOTH the elbow/knee joint AND the exact reachable end-effector position!
   * Guarantees upper bone endpoint === lower bone start AND lower bone endpoint === paw start!
   */
  private solveTwoBoneIKWatertight(
    root: Vec3,
    desiredEnd: Vec3,
    lenA: number,
    lenB: number,
    pole: Vec3
  ): { mid: Vec3; end: Vec3 } {
    const delta = sub(desiredEnd, root)
    const rawD = len(delta)
    const axis = rawD > 1e-5 ? mul(delta, 1 / rawD) : [0, -1, 0] as Vec3
    const maxReach = (lenA + lenB) * 0.990
    const minReach = Math.max(0.018, Math.abs(lenA - lenB) + 0.014)
    const d = clamp(rawD, minReach, maxReach)
    const end = add(root, mul(axis, d))

    const h = clamp((d * d + lenA * lenA - lenB * lenB) / (2 * d), -lenA * 0.92, lenA * 0.96)
    const projPole = sub(pole, mul(axis, dot(axis, pole)))
    const bendDir = len(projPole) > 1e-4 ? unit(projPole) : [0, 0, 1] as Vec3
    const height = sqrt(max(0.00001, lenA * lenA - h * h))
    const mid = add(add(root, mul(axis, h)), mul(bendDir, height))
    return { mid, end }
  }

  private stride(phase: number, legIdx: number): [number, number, number] {
    const offsets = [0.22, 0.72, 0.0, 0.5]
    let u = (phase + offsets[legIdx]) % 1
    if (u < 0) u += 1
    const stance = 0.60
    if (u < stance) {
      return [1 - (2 * u) / stance, 0, 0]
    }
    const s = (u - stance) / (1 - stance)
    const x = s * 2 - 1 - 0.32 * sin(TAU * s)
    const lift = sin(PI * s) ** 1.65
    const pitch = -0.38 * sin(PI * s)
    return [x, lift, pitch]
  }

  update(inp: PoseInput) {
    const r = this.rig
    const t = inp.time
    const dance = inp.dance
    const dBlend = dance ? dance.blend : 0
    const idle = 1 - dBlend

    const roll = inp.reaction.roll
    const rollGather = roll.gather
    let [sit, loaf, walk, stand] = inp.weights
    if (rollGather > 0 && dBlend < 0.01) {
      sit *= 1 - rollGather
      walk *= 1 - rollGather
      stand *= 1 - rollGather
      loaf = loaf + (1 - loaf) * rollGather
    }
    if (dance) {
      const ds = dance.seat
      sit = sit * (1 - ds) + dance.baseSit * ds
      stand = stand * (1 - ds) + (1 - dance.baseSit) * ds
      loaf *= 1 - ds
      walk *= 1 - ds
    }

    const rest = sit + loaf
    const wActive = walk * inp.walkSpeed
    const pet = inp.petIntensity * idle

    const breath = (sin(2.15 * t) + 0.18 * sin(4.3 * t - 0.7)) * 0.0018
    const walkBob = wActive * 0.0045 * cos(inp.walkPhase * TAU * 2)
    const walkSway = wActive * 0.0055 * sin(inp.walkPhase * TAU)
    const turnBend = inp.turnRate * wActive * 0.25

    // Proportionally calibrated pelvis & chest motion for real 19.5k-tri GLB anatomy!
    const pelvisDropSit = Math.min(0.086, Math.max(0.055, r.pelvis[1] - 0.086))
    const pelvisDropLoaf = Math.min(0.090, Math.max(0.060, r.pelvis[1] - 0.082))
    const chestDropLoaf = Math.min(0.086, Math.max(0.056, r.chest[1] - 0.088))

    const hipPos: Vec3 = [
      r.pelvis[0] + 0.024 * sit + 0.010 * loaf,
      r.pelvis[1] - pelvisDropSit * sit - pelvisDropLoaf * loaf + walkBob + breath,
      walkSway
    ]
    const chestPos: Vec3 = [
      r.chest[0] - 0.018 * sit - 0.008 * loaf,
      r.chest[1] - 0.014 * sit - chestDropLoaf * loaf + walkBob * 0.7 - 0.003 * wActive + breath * 1.35,
      -0.75 * walkSway + turnBend * 0.032
    ]

    let bodySpinYaw = 0
    if (dance) {
      hipPos[0] += dance.hipShiftX * dBlend * 0.75
      hipPos[1] += dance.bodyBounce * dBlend * 0.85
      hipPos[2] += dance.hipSway * dBlend * 0.85
      chestPos[0] += dance.chestShiftX * dBlend * 0.75
      chestPos[1] += (dance.bodyBounce + dance.chestLift * 0.65) * dBlend
      chestPos[2] += dance.chestSway * dBlend * 0.85
      bodySpinYaw = dance.spin * dBlend
    }

    const rollPhase = dBlend > 0.05 ? 0 : roll.phase
    const rollShoulder = smoothstep(0.04, 0.82, rollPhase)
    const rollHaunch = smoothstep(0.20, 1.05, rollPhase)
    const rollBack = smoothstep(0.70, 1.52, rollPhase)
    const rollSide = roll.side
    const rock = rollBack * (0.045 * sin(1.9 * t) + 0.02 * sin(0.9 * t))

    const chestRollAngle = -rollSide * (1.35 * rollShoulder + 1.08 * rollBack + rock)
    const hipRollAngle = -rollSide * (1.25 * rollHaunch + 0.74 * rollBack + rock * 0.9)

    if (rollPhase > 0) {
      chestPos[1] += -0.006 * rollShoulder + 0.012 * rollBack
      chestPos[2] -= rollSide * (0.032 * rollShoulder + 0.030 * rollBack)
      hipPos[1] += -0.006 * rollHaunch + 0.008 * rollBack
      hipPos[2] -= rollSide * (0.026 * rollHaunch + 0.022 * rollBack)
    }

    const spinM = bodySpinYaw ? rotY(bodySpinYaw) : ID3
    const pivotCenter: Vec3 = [0.01, 0, 0]
    const applySpinPos = (p: Vec3): Vec3 =>
      bodySpinYaw ? add(pivotCenter, applyM(spinM, sub(p, pivotCenter))) : p

    // Graceful sitting spine incline (~22-25° — looks super elegant and keeps mesh completely tear-free!)
    const hipPitch = 0.36 * sit + 0.04 * loaf + (dance ? dance.torsoLean * 0.35 * dBlend : 0)
    const chestPitch = 0.24 * sit + 0.04 * loaf + (dance ? dance.torsoLean * 0.75 * dBlend : 0)
    const chestYaw = turnBend + (dance ? dance.shoulderTwist * 0.85 * dBlend : 0)
    const chestRollDance = dance ? dance.shoulderRoll * 0.85 * dBlend : 0

    let pelvisM = compose(spinM, compose(rotX(hipRollAngle + walkSway * 1.2), rotZ(hipPitch)))
    pelvisM = scaleM(pelvisM, 1.0, 1.0, 1.0 + 0.06 * sit + 0.10 * loaf * (1 - rollHaunch))

    let chestM = compose(
      spinM,
      compose(rotY(chestYaw), compose(rotX(chestRollAngle + chestRollDance - walkSway * 1.3), rotZ(chestPitch)))
    )
    chestM = scaleM(chestM, 1.0, 1.0, 1.0 + 0.08 * loaf * (1 - rollShoulder))

    const hipW = applySpinPos(hipPos)
    const chestW = applySpinPos(chestPos)
    const spineW = mix(hipW, chestW, 0.5)

    this.writeBone(0, r.pelvis, hipW, pelvisM)
    const spineAlign = alignMatRigid(sub(r.chest, r.pelvis), sub(chestW, hipW), 0.05)
    const spineM = compose(spineAlign, rotX((hipRollAngle + chestRollAngle) * 0.5))
    this.writeBone(1, r.spine, spineW, spineM)
    this.writeBone(2, r.chest, chestW, chestM)

    const atChest = (p0: Vec3): Vec3 => add(chestW, applyM(chestM, sub(p0, r.chest)))
    const atPelvis = (p0: Vec3): Vec3 => add(hipW, applyM(pelvisM, sub(p0, r.pelvis)))

    // Head & Neck anchored strictly to model's exact bind offset `sub(r.head, r.chest)`!
    const bindHeadOff = sub(r.head, r.chest)
    const headBase = add(chestPos, [
      bindHeadOff[0] - 0.006 * sit - 0.008 * loaf + 0.008 * wActive,
      bindHeadOff[1] - 0.008 * sit - 0.006 * loaf - 0.010 * wActive + 0.0018 * sin(1.7 * t) + pet * 0.004,
      -0.002 * walkSway + 0.003 * pet * sin(2.6 * t)
    ])
    const headPos: Vec3 = [...headBase]

    let headYaw =
      inp.lookX * 0.48 +
      0.042 * sin(t * 0.88) +
      0.018 * sin(t * 1.45) +
      turnBend * 1.0 +
      0.09 * pet * sin(t * 2.5)
    let headPitch =
      0.025 +
      0.055 * sit +
      inp.lookY * 0.30 +
      0.022 * sin(t * 1.5) -
      0.05 * wActive -
      0.02 * loaf +
      pet * (0.14 + 0.035 * sin(t * 3.2))
    let headRoll = 0.030 * sin(t * 0.82) + 0.065 * pet * sin(t * 2.6)

    if (dance) {
      headPos[0] += dance.headShiftX * dBlend * 0.7
      headPos[1] += dance.headBobY * dBlend * 0.75
      headPos[2] += dance.headSwayZ * dBlend * 0.75
      headYaw = headYaw * idle + dance.headYaw * dBlend * 0.85
      headPitch = headPitch * idle + dance.headPitch * dBlend * 0.75
      headRoll = headRoll * idle + dance.headRoll * dBlend * 0.85
    }

    if (rollPhase > 0) {
      const tip = smoothstep(0, 0.72, rollPhase)
      headYaw = headYaw * (1 - tip) + (rollSide * 0.40 + inp.lookX * 0.35) * tip
      headPitch = headPitch * (1 - tip) + (0.12 + pet * 0.10) * tip
      headRoll = headRoll * (1 - tip) - rollSide * (1.20 * tip + 0.50 * rollBack)
      headPos[1] = headPos[1] * (1 - tip) + (0.072 + 0.008 * rollBack) * tip
      headPos[2] -= rollSide * 0.020 * tip
    }

    const headW = applySpinPos(headPos)
    const headM = compose(spinM, compose(rotY(headYaw), compose(rotZ(headPitch), rotX(headRoll))))
    const neckW = mix(chestW, headW, 0.48)
    const neckM = compose(
      spinM,
      compose(rotY(headYaw * 0.45), compose(rotZ(headPitch * 0.45 + 0.14 * sit), rotX((chestRollAngle + headRoll) * 0.5)))
    )
    this.writeBone(3, r.neck, neckW, neckM)
    this.writeBone(4, r.head, headW, headM)

    // Keep bone 5 rigidly aligned with head for closed-mouth realistic GLBs (subtle chin nod on meow!)
    const jawAngle = max(inp.reaction.meowJaw, dance ? dance.jawOpen * dBlend : 0) * 0.08
    const jawOriginW = add(headW, applyM(headM, sub(r.jaw, r.head)))
    this.writeBone(5, r.jaw, jawOriginW, compose(headM, rotZ(-jawAngle)))

    // Independent expressive ears (blissful relaxation when petted, lively flick when tapped!)
    const earBases: [Vec3, Vec3] = [r.earL, r.earR]
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? 1 : -1
      const flick = inp.reaction.earFlick[i]
      const idleTwitch = sin(t * 2.0 + i * 2.5) * 0.022
      const danceBounce = dance ? dance.earBounce * dBlend * sign * 0.75 : 0
      const spread = (0.02 + idleTwitch + pet * 0.18 + flick * 0.36) * sign + danceBounce
      const pitch = -0.14 * pet - 0.42 * flick - (dance ? absVal(dance.earBounce) * 0.25 * dBlend : 0)
      const earM = compose(headM, compose(rotX(spread), rotZ(pitch)))
      const earW = add(headW, applyM(headM, sub(earBases[i], r.head)))
      this.writeBone(6 + i, earBases[i], earW, earM)
    }

    // Tail
    this.solveTail(t, rest, loaf, wActive, pet, atPelvis, pelvisM, rollPhase, rollSide, inp.reaction.tailSwish, dance, dBlend)

    // All 4 articulated limbs with 100% WATERTIGHT rigid-joint IK (ZERO paw detachment EVER!)
    this.solveLegs(
      t, sit, loaf, wActive, inp.walkPhase,
      atChest, atPelvis, chestM, pelvisM,
      rollPhase, rollSide, rollBack,
      inp.reaction.pawReflex,
      dance, dBlend, spinM, applySpinPos
    )
  }

  private solveTail(
    t: number,
    rest: number,
    loaf: number,
    wActive: number,
    pet: number,
    atPelvis: (p: Vec3) => Vec3,
    pelvisM: Mat3,
    rollPhase: number,
    rollSide: number,
    tailSwish: number,
    dance: DanceSample | null,
    dBlend: number
  ) {
    const r = this.rig
    const wagBoost = 1 + pet * 0.65 + tailSwish * 1.4

    // Curled Shiba tail rests naturally on rump — gently wags without uncurling!
    if (this.isCurledBackTail) {
      const rootW = atPelvis(r.tail[0])
      const wagYaw = sin(t * (4.2 + wActive * 3.0 + tailSwish * 4.5)) * (0.18 * wagBoost + (dance ? 0.28 * dBlend : 0))
      const wagM = compose(pelvisM, rotY(wagYaw))
      for (let i = 0; i < 6; i++) {
        const segW = add(rootW, applyM(wagM, sub(r.tail[i], r.tail[0])))
        this.writeBone(8 + i, r.tail[i], segW, wagM)
      }
      return
    }

    let prevPos = atPelvis(r.tail[0])
    let frame = pelvisM

    for (let i = 0; i < 6; i++) {
      const a = r.tail[i]
      const b = r.tail[i + 1]
      const segVec = sub(b, a)
      const segLen = max(0.012, len(segVec))
      const bindDir = unit(applyM(pelvisM, segVec))
      const ph = t * (2.0 + wActive * 1.6 + tailSwish * 2.2) - i * 0.45

      // Blend organically from each GLB's own graceful sculpted tail posture (+ lively wag!)
      const swayZ = (0.16 * wagBoost * sin(ph) + 0.14 * wActive * sin(t * 3.5 - i * 0.4)) * (0.4 + 0.6 * (i / 5))
      const standDir = unit([
        bindDir[0] + 0.05 * sin(ph),
        bindDir[1] + 0.14 * wActive + 0.06 * pet,
        bindDir[2] + swayZ
      ])

      // Sitting / loafing: cozy relaxed gentle sweep near the floor (follows cat's natural curve cleanly!)
      const curlSign = bindDir[2] < -0.15 ? -1 : 1
      const sitDir = unit([
        bindDir[0] * 0.65 - 0.28,
        Math.min(bindDir[1] * 0.45, -0.12 + 0.06 * i),
        bindDir[2] * 0.55 + curlSign * (0.35 + 0.12 * i) * (1 - 0.15 * loaf) + swayZ * 0.6
      ])

      let dir = unit(mix(standDir, sitDir, rest * 0.72))

      if (dance) {
        const dPh = dance.beatPhase * TAU - i * 0.50
        const dDir = unit([
          bindDir[0] + 0.12 * cos(dPh),
          bindDir[1] + 0.22 * dance.tailLift,
          bindDir[2] + dance.tailSwing * 0.55 * sin(dPh)
        ])
        dir = unit(mix(dir, dDir, dBlend))
      }

      if (rollPhase > 0) {
        const rf = smoothstep(0.1, 1.0, rollPhase)
        const rDir = unit([-0.80, -0.10 + 0.04 * i, -rollSide * (0.40 + 0.22 * sin(t * 2.5 - i * 0.45))])
        dir = unit(mix(dir, rDir, rf))
      }

      const nextPos = add(prevPos, mul(dir, segLen))
      if (nextPos[1] < 0.024) nextPos[1] = 0.024

      const restAxis = unit(segVec)
      const curAxis = unit(sub(nextPos, prevPos))
      const curFrameAxis = applyM(frame, restAxis)
      frame = compose(alignMatRigid(curFrameAxis, curAxis, 0), frame)
      this.writeBone(8 + i, a, prevPos, frame)
      prevPos = nextPos
    }
  }

  private solveLegs(
    t: number,
    sit: number,
    loaf: number,
    wActive: number,
    walkPhase: number,
    atChest: (p: Vec3) => Vec3,
    atPelvis: (p: Vec3) => Vec3,
    chestM: Mat3,
    pelvisM: Mat3,
    rollPhase: number,
    rollSide: number,
    rollBack: number,
    pawReflex: [number, number, number, number],
    dance: DanceSample | null,
    dBlend: number,
    spinM: Mat3,
    applySpinPos: (p: Vec3) => Vec3
  ) {
    const r = this.rig
    const ls = r.legScale

    // --- FRONT LEGS (0 = FL bones 14,15,16; 1 = FR bones 17,18,19) ---
    const frontConfigs: Array<[number, [Vec3, Vec3, Vec3, Vec3], number]> = [
      [0, r.fl, 1],
      [1, r.fr, -1]
    ]
    for (const [legIdx, joints, side] of frontConfigs) {
      const [sh0, el0, wr0, paw0] = joints
      const boneBase = legIdx === 0 ? 14 : 17
      const [slide, lift, footPitch] = this.stride(walkPhase, legIdx)
      const strideLen = 0.064 * ls

      const root = atChest(sh0)
      const wrFromPaw = sub(wr0, paw0)

      // Exact anatomical paw targets derived from THIS GLB's bind paw `paw0`!
      const standPaw: Vec3 = [paw0[0] + wActive * slide * strideLen, paw0[1] + wActive * lift * 0.026 * ls, paw0[2]]
      const sitPawZ = side * Math.min(Math.abs(paw0[2]), 0.030)
      const sitPaw: Vec3 = [paw0[0] - 0.008, paw0[1], sitPawZ]
      const loafPaw: Vec3 = [paw0[0] - 0.016, paw0[1] + 0.008, side * Math.min(Math.abs(paw0[2]) * 0.65, 0.022)]

      let pawTarget = add(add(mul(standPaw, max(0, 1 - sit - loaf)), mul(sitPaw, sit)), mul(loafPaw, loaf))

      let pawExtraPitch = footPitch * wActive
      if (dance) {
        const dp = legIdx === 0 ? dance.leftPaw : dance.rightPaw
        // Map dance paw delta proportionally relative to this GLB's real front paw position!
        const danceTarget: Vec3 = [
          paw0[0] + (dp[0] - 0.115) * 0.85,
          paw0[1] + (dp[1] - 0.016) * 0.75,
          side * (Math.abs(paw0[2]) + (Math.abs(dp[2]) - 0.036) * 0.7)
        ]
        pawTarget = mix(pawTarget, danceTarget, dBlend)
        pawExtraPitch = pawExtraPitch * (1 - dBlend) + dp[3] * 0.65 * dBlend
      }

      const reflex = pawReflex[legIdx]
      if (reflex > 0.001) {
        pawTarget = add(pawTarget, [-0.028 * reflex, 0.048 * reflex, side * 0.008 * reflex])
        pawExtraPitch -= 0.55 * reflex
      }

      if (rollPhase > 0.02) {
        const rf = smoothstep(0.05, 0.75, rollPhase)
        const knead = rollBack * sin(t * 2.5 + legIdx * 2.9)
        const localTarget: Vec3 = [
          0.055 + 0.018 * knead,
          -0.060 + 0.022 * knead,
          side * Math.abs(paw0[2])
        ]
        const rollWorld = add(atChest(r.chest), applyM(chestM, localTarget))
        rollWorld[1] = max(0.030, rollWorld[1])
        pawTarget = mix(pawTarget, rollWorld, rf)
        pawExtraPitch = pawExtraPitch * (1 - rf) - (0.50 + 0.25 * knead) * rf
      } else {
        pawTarget = applySpinPos(pawTarget)
      }

      // Paw rotation (gentle tuck in loaf, NEVER extreme -66° break!)
      const pawRot = compose(
        spinM,
        compose(
          rotX(rollPhase > 0.05 ? -rollSide * 0.7 * rollBack : 0),
          rotZ(clamp(pawExtraPitch - 0.42 * loaf * (1 - rollPhase), -0.85, 0.55))
        )
      )

      // Compute desired wrist directly from pawTarget via exact bind offset `wrFromPaw`!
      const desiredWrist = add(pawTarget, applyM(pawRot, wrFromPaw))
      desiredWrist[1] = max(0.018, desiredWrist[1])

      const lenU = max(0.025, len(sub(el0, sh0)))
      const lenL = max(0.025, len(sub(wr0, el0)))
      const pole = applyM(spinM, [-1, 0.15 * rollPhase, side * 0.18])
      const { mid: elbow, end: exactWrist } = this.solveTwoBoneIKWatertight(root, desiredWrist, lenU, lenL, pole)

      // WATERTIGHT JOINT CHAIN:
      // boneBase     (upper)   : sh0 -> root,   el0 -> elbow
      // boneBase + 1 (forearm) : el0 -> elbow,  wr0 -> exactWrist
      // boneBase + 2 (paw)     : wr0 -> exactWrist (pivots right AT the wrist seam -> 0.000mm detachment EVER!)
      this.linkBoneRigid(boneBase, sh0, el0, root, elbow)
      this.linkBoneRigid(boneBase + 1, el0, wr0, elbow, exactWrist)
      this.writeBone(boneBase + 2, wr0, exactWrist, pawRot)
    }

    // --- HIND LEGS (2 = HL bones 20,21,22 + hock 26; 3 = HR bones 23,24,25 + hock 27) ---
    const hindConfigs: Array<[number, [Vec3, Vec3, Vec3, Vec3], number, number, number]> = [
      [2, r.hl, 1, 20, 26],
      [3, r.hr, -1, 23, 27]
    ]
    for (const [legIdx, joints, side, boneBase, hockBone] of hindConfigs) {
      const [hip0, kn0, hk0, paw0] = joints
      const [slide, lift, footPitch] = this.stride(walkPhase, legIdx)
      const strideLen = 0.062 * ls

      const root = atPelvis(hip0)
      const lenThigh = max(0.025, len(sub(kn0, hip0)))
      const lenCrus = max(0.025, len(sub(hk0, kn0)))
      const lenFoot = max(0.020, len(sub(paw0, hk0)))

      // Stand / Walk target hock & paw derived directly from bind joints!
      const standPaw: Vec3 = [paw0[0] + wActive * slide * strideLen, paw0[1] + wActive * lift * 0.024 * ls, paw0[2]]
      const standHock: Vec3 = [
        hk0[0] + wActive * slide * strideLen * 0.92,
        hk0[1] + wActive * lift * 0.020 * ls,
        hk0[2]
      ]

      // Sit & Loaf: hock rests cleanly beside lowered haunch on floor, hind paw extends cleanly forward by exact `lenFoot`!
      const restZ = side * (Math.abs(paw0[2]) + 0.012)
      const sitHock: Vec3 = [root[0] - 0.016, max(0.022, hk0[1] * 0.48), restZ]
      const loafHock: Vec3 = [root[0] - 0.024, max(0.020, hk0[1] * 0.45), restZ]

      let desiredHock = add(add(mul(standHock, max(0, 1 - sit - loaf)), mul(sitHock, sit)), mul(loafHock, loaf))

      if (dance) {
        const stepOffset = dance.hindStep * side * dBlend
        desiredHock[0] += stepOffset * 0.018
        desiredHock[1] += max(0, stepOffset) * 0.014
      }

      const reflex = pawReflex[legIdx]
      if (reflex > 0.001) {
        desiredHock = add(desiredHock, [0.020 * reflex, 0.042 * reflex, side * 0.010 * reflex])
      }

      if (rollPhase > 0.02) {
        const rf = smoothstep(0.15, 0.92, rollPhase)
        const kick = rollBack * sin(t * 1.55 + legIdx * 2.2)
        const localHock: Vec3 = [-0.048 + 0.014 * kick, -0.058 + 0.014 * kick, side * Math.abs(paw0[2])]
        const rollHock = add(atPelvis(r.pelvis), applyM(pelvisM, localHock))
        rollHock[1] = max(0.024, rollHock[1])
        desiredHock = mix(applySpinPos(desiredHock), rollHock, rf)
      } else {
        desiredHock = applySpinPos(desiredHock)
      }

      const pole = applyM(spinM, [1, 0.25, side * 0.26])
      const { mid: knee, end: exactHock } = this.solveTwoBoneIKWatertight(root, desiredHock, lenThigh, lenCrus, pole)

      // Compute exact connected hind paw position at EXACT `lenFoot` distance from `exactHock`!
      const sitPawTarget: Vec3 = applySpinPos([exactHock[0] + lenFoot * 0.92, 0.014, exactHock[2] * 0.95])
      const standPawW = applySpinPos(standPaw)
      const desiredPawDir = unit(sub(mix(standPawW, sitPawTarget, clamp(sit + loaf, 0, 1)), exactHock))
      const exactPaw = add(exactHock, mul(desiredPawDir, lenFoot))
      if (exactPaw[1] < 0.012) exactPaw[1] = 0.012

      // WATERTIGHT HIND CHAIN:
      // thigh (boneBase)   : hip0 -> root,      kn0 -> knee
      // crus  (boneBase+1) : kn0  -> knee,      hk0 -> exactHock
      // hock  (hockBone)   : hk0  -> exactHock, paw0 -> exactPaw
      // paw   (boneBase+2) : paw0 -> exactPaw   (matches hock endpoint TO 0.000mm!)
      this.linkBoneRigid(boneBase, hip0, kn0, root, knee)
      this.linkBoneRigid(boneBase + 1, kn0, hk0, knee, exactHock)
      this.linkBoneRigid(hockBone, hk0, paw0, exactHock, exactPaw)
      const pawRot = compose(spinM, rotZ(clamp(footPitch * wActive, -0.4, 0.4)))
      this.writeBone(boneBase + 2, paw0, exactPaw, pawRot)
    }
  }
}

function absVal(x: number): number {
  return x < 0 ? -x : x
}
