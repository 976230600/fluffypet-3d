import * as THREE from 'three'
import type { PetMorphology } from '../types'
import type { DanceSample } from '../animation/dances'
import type { ReactionState } from '../animation/reactions'

export const BONE_COUNT = 28

export type Vec3 = [number, number, number]
type Mat3 = [Vec3, Vec3, Vec3] // columns [col0, col1, col2]

const { sin, cos, sqrt, max, min, PI } = Math
const TAU = PI * 2

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]
const len = (a: Vec3): number => sqrt(dot(a, a))
const unit = (a: Vec3): Vec3 => {
  const l = len(a)
  return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [1, 0, 0]
}
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
]
const clamp = (x: number, lo: number, hi: number): number => max(lo, min(hi, x))
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Column-major Mat3 operations: M * v = col0*v0 + col1*v1 + col2*v2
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
const rotY = (a: number): Mat3 => [
  [cos(a), 0, -sin(a)],
  [0, 1, 0],
  [sin(a), 0, cos(a)]
]
const rotZ = (a: number): Mat3 => [
  [cos(a), sin(a), 0],
  [-sin(a), cos(a), 0],
  [0, 0, 1]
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

function alignMat(fromDir: Vec3, toDir: Vec3, thickness = 1): Mat3 {
  const u = unit(fromDir)
  const v = unit(toDir)
  const d = dot(u, v)
  const stretch = len(toDir) / max(1e-5, len(fromDir)) - thickness
  if (d < -0.999) {
    // 180 degree flip around safe perpendicular
    const ortho = Math.abs(u[0]) < 0.8 ? unit(cross(u, [1, 0, 0])) : unit(cross(u, [0, 1, 0]))
    const R: Mat3 = [
      [2 * ortho[0] * ortho[0] - 1, 2 * ortho[0] * ortho[1], 2 * ortho[0] * ortho[2]],
      [2 * ortho[1] * ortho[0], 2 * ortho[1] * ortho[1] - 1, 2 * ortho[1] * ortho[2]],
      [2 * ortho[2] * ortho[0], 2 * ortho[2] * ortho[1], 2 * ortho[2] * ortho[2] - 1]
    ]
    return [
      add(mul(R[0], thickness), mul(v, stretch * u[0])),
      add(mul(R[1], thickness), mul(v, stretch * u[1])),
      add(mul(R[2], thickness), mul(v, stretch * u[2]))
    ]
  }
  const axis = cross(u, v)
  const inv = 1 / max(1e-5, 1 + d)
  return ID3.map((e, idx) => {
    const c = cross(axis, e)
    const rot = add(add(e, c), mul(cross(axis, c), inv))
    return add(mul(rot, thickness), mul(v, stretch * u[idx]))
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
  const bodyY = 0.032 + 0.178 * ls // 0.210 at ls=1.0
  const hip: Vec3 = [-0.112, bodyY, 0]
  const spine: Vec3 = [0.0, bodyY + 0.004, 0]
  const chest: Vec3 = [0.104, bodyY + 0.008, 0]
  const neck: Vec3 = [0.144, bodyY + 0.060, 0]
  const head: Vec3 = [0.178, bodyY + 0.108, 0]
  const jaw: Vec3 = [0.205, bodyY + 0.078, 0]

  const earZ = morph.earStyle === 'bunny' ? 0.025 : 0.035
  const earL: Vec3 = [0.172, bodyY + 0.148, earZ]
  const earR: Vec3 = [0.172, bodyY + 0.148, -earZ]

  // 7 points defining 6 tail segments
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
  walkPhase: number      // driven directly by true traveled distance -> zero foot sliding!
  walkSpeed: number      // 0..1 normalized walking speed
  turnRate: number       // steering curvature (-1..1) for natural spine bending while walking
  petIntensity: number   // 0..1
  lookX: number          // -1..1
  lookY: number          // -1..1
  reaction: ReactionState
  dance: DanceSample | null
  morph: PetMorphology
}

export class PetSkeleton {
  rig: BindRig
  matrices: THREE.Matrix4[]

  constructor(morph: PetMorphology) {
    this.rig = buildBindRig(morph)
    this.matrices = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4())
  }

  rebuild(morph: PetMorphology) {
    this.rig = buildBindRig(morph)
  }

  private writeBone(index: number, origin: Vec3, dest: Vec3, M: Mat3) {
    const rO = applyM(M, origin)
    const tx = dest[0] - rO[0]
    const ty = dest[1] - rO[1]
    const tz = dest[2] - rO[2]
    const e = this.matrices[index].elements
    // Column-major Three.js Matrix4
    e[0] = M[0][0]; e[1] = M[0][1]; e[2] = M[0][2]; e[3] = 0
    e[4] = M[1][0]; e[5] = M[1][1]; e[6] = M[1][2]; e[7] = 0
    e[8] = M[2][0]; e[9] = M[2][1]; e[10] = M[2][2]; e[11] = 0
    e[12] = tx;     e[13] = ty;     e[14] = tz;     e[15] = 1
  }

  private linkBone(index: number, a: Vec3, b: Vec3, p: Vec3, q: Vec3, thickness = 1) {
    this.writeBone(index, a, p, alignMat(sub(b, a), sub(q, p), thickness))
  }

  private solveTwoBoneIK(root: Vec3, target: Vec3, lenA: number, lenB: number, pole: Vec3): Vec3 {
    const delta = sub(target, root)
    const d = max(0.004, len(delta))
    const axis = mul(delta, 1 / d)
    const maxReach = (lenA + lenB) * 0.985
    const clampedD = min(d, maxReach)
    const h = clamp((clampedD * clampedD + lenA * lenA - lenB * lenB) / (2 * clampedD), -lenA * 0.9, lenA * 0.95)
    const bendDir = unit(sub(pole, mul(axis, dot(axis, pole))))
    const rem = max(0, lenA * lenA - h * h)
    const height = sqrt(rem + 0.00004)
    return add(add(root, mul(axis, h)), mul(bendDir, height))
  }

  /**
   * 4-beat lateral feline stride curve.
   * u in [0..1]: stance phase [0..0.60] moves paw backward at constant velocity matching root motion!
   */
  private stride(phase: number, legIdx: number): [number, number, number] {
    // Lateral sequence: HL(2)=0.0, FL(0)=0.22, HR(3)=0.50, FR(1)=0.72
    const offsets = [0.22, 0.72, 0.0, 0.5]
    let u = (phase + offsets[legIdx]) % 1
    if (u < 0) u += 1
    const stance = 0.60
    if (u < stance) {
      // Linear slide from +1 to -1 while planted on floor -> zero sliding!
      return [1 - (2 * u) / stance, 0, 0]
    }
    const s = (u - stance) / (1 - stance)
    const x = s * 2 - 1 - 0.35 * sin(TAU * s)
    const lift = sin(PI * s) ** 1.65
    const pitch = -0.55 * sin(PI * s)
    return [x, lift, pitch]
  }

  update(inp: PoseInput) {
    const r = this.rig
    const t = inp.time
    const dance = inp.dance
    const dBlend = dance ? dance.blend : 0
    const idle = 1 - dBlend

    // Effective weights: belly roll gently gathers into loaf before rolling; dance uses dance's base posture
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

    // Breathing & subtle organic sway
    const breath = (sin(2.25 * t) + 0.2 * sin(4.5 * t - 0.7)) * 0.0022
    const walkBob = wActive * 0.005 * cos(inp.walkPhase * TAU * 2)
    const walkSway = wActive * 0.006 * sin(inp.walkPhase * TAU)
    const turnBend = inp.turnRate * wActive * 0.28

    // Pelvis & Chest target positions
    const ls = r.legScale
    const hipPos: Vec3 = [
      r.pelvis[0] + 0.036 * sit + 0.018 * loaf,
      r.pelvis[1] - (0.125 * ls) * sit - (0.122 * ls) * loaf + walkBob + breath,
      walkSway
    ]
    const chestPos: Vec3 = [
      r.chest[0] - 0.034 * sit - 0.012 * loaf,
      r.chest[1] - (0.008 * ls) * sit - (0.118 * ls) * loaf + walkBob * 0.7 - 0.004 * wActive + breath * 1.4,
      -0.75 * walkSway + turnBend * 0.035
    ]

    // Dance body grooves
    let bodySpinYaw = 0
    if (dance) {
      hipPos[0] += dance.hipShiftX * dBlend
      hipPos[1] += dance.bodyBounce * dBlend
      hipPos[2] += dance.hipSway * dBlend
      chestPos[0] += dance.chestShiftX * dBlend
      chestPos[1] += (dance.bodyBounce + dance.chestLift) * dBlend
      chestPos[2] += dance.chestSway * dBlend
      bodySpinYaw = dance.spin * dBlend
    }

    // Belly Roll rotation (rolls smoothly onto side/back exposing soft tummy!)
    const rollPhase = dBlend > 0.05 ? 0 : roll.phase
    const rollShoulder = smoothstep(0.04, 0.82, rollPhase)
    const rollHaunch = smoothstep(0.20, 1.05, rollPhase)
    const rollBack = smoothstep(0.70, 1.52, rollPhase)
    const rollSide = roll.side
    const rock = rollBack * (0.05 * sin(1.9 * t) + 0.025 * sin(0.9 * t))

    const chestRollAngle = -rollSide * (1.38 * rollShoulder + 1.12 * rollBack + rock)
    const hipRollAngle = -rollSide * (1.28 * rollHaunch + 0.76 * rollBack + rock * 0.9)

    if (rollPhase > 0) {
      chestPos[1] += -0.010 * rollShoulder + 0.014 * rollBack
      chestPos[2] -= rollSide * (0.040 * rollShoulder + 0.038 * rollBack)
      hipPos[1] += -0.008 * rollHaunch + 0.010 * rollBack
      hipPos[2] -= rollSide * (0.032 * rollHaunch + 0.028 * rollBack)
    }

    // Spine / Pelvis / Chest orientations
    const spinM = bodySpinYaw ? rotY(bodySpinYaw) : ID3
    const pivotCenter: Vec3 = [0.02, 0, 0]
    const applySpinPos = (p: Vec3): Vec3 =>
      bodySpinYaw ? add(pivotCenter, applyM(spinM, sub(p, pivotCenter))) : p

    const hipPitch = 0.44 * sit + 0.04 * loaf + (dance ? dance.torsoLean * 0.4 * dBlend : 0)
    const chestPitch = 0.36 * sit + 0.05 * loaf + (dance ? dance.torsoLean * dBlend : 0)
    const chestYaw = turnBend + (dance ? dance.shoulderTwist * dBlend : 0)
    const chestRollDance = dance ? dance.shoulderRoll * dBlend : 0

    let pelvisM = compose(spinM, compose(rotX(hipRollAngle + walkSway * 1.4), rotZ(hipPitch)))
    pelvisM = scaleM(pelvisM, 1.0, 1.0 + 0.03 * loaf, 1.0 + 0.10 * sit + 0.16 * loaf * (1 - rollHaunch))

    let chestM = compose(
      spinM,
      compose(rotY(chestYaw), compose(rotX(chestRollAngle + chestRollDance - walkSway * 1.5), rotZ(chestPitch)))
    )
    chestM = scaleM(chestM, 1.0, 1.0, 1.0 + 0.12 * loaf * (1 - rollShoulder))

    const hipW = applySpinPos(hipPos)
    const chestW = applySpinPos(chestPos)
    const spineW = mix(hipW, chestW, 0.5)

    this.writeBone(0, r.pelvis, hipW, pelvisM)
    const spineAlign = alignMat(sub(r.chest, r.pelvis), sub(chestW, hipW), 1.02 + 0.06 * loaf)
    const spineM = compose(spineAlign, rotX((hipRollAngle + chestRollAngle) * 0.5))
    this.writeBone(1, r.spine, spineW, spineM)
    this.writeBone(2, r.chest, chestW, chestM)

    // Helper to map local torso points to world
    const atChest = (p0: Vec3): Vec3 => add(chestW, applyM(chestM, sub(p0, r.chest)))
    const atPelvis = (p0: Vec3): Vec3 => add(hipW, applyM(pelvisM, sub(p0, r.pelvis)))

    // Head & Neck
    const headBase = add(chestPos, [
      0.072 - 0.024 * sit - 0.018 * loaf + 0.012 * wActive,
      0.098 + 0.016 * sit - 0.014 * loaf - 0.016 * wActive + 0.002 * sin(1.8 * t) + pet * 0.005,
      -0.002 * walkSway + 0.004 * pet * sin(3.0 * t)
    ])
    let headPos = [...headBase] as Vec3

    let headYaw =
      inp.lookX * 0.55 +
      0.048 * sin(t * 0.92) +
      0.022 * sin(t * 1.55) +
      turnBend * 1.15 +
      0.10 * pet * sin(t * 2.8)
    let headPitch =
      0.02 +
      0.04 * sit +
      inp.lookY * 0.35 +
      0.028 * sin(t * 1.6) -
      0.06 * wActive -
      0.03 * loaf +
      pet * (0.16 + 0.04 * sin(t * 3.8))
    let headRoll = 0.035 * sin(t * 0.85) + 0.07 * pet * sin(t * 2.9)

    if (dance) {
      headPos[0] += dance.headShiftX * dBlend
      headPos[1] += dance.headBobY * dBlend
      headPos[2] += dance.headSwayZ * dBlend
      headYaw = headYaw * idle + dance.headYaw * dBlend
      headPitch = headPitch * idle + dance.headPitch * dBlend
      headRoll = headRoll * idle + dance.headRoll * dBlend
    }

    if (rollPhase > 0) {
      const tip = smoothstep(0, 0.72, rollPhase)
      headYaw = headYaw * (1 - tip) + (rollSide * 0.45 + inp.lookX * 0.4) * tip
      headPitch = headPitch * (1 - tip) + (0.14 + pet * 0.12) * tip
      headRoll = headRoll * (1 - tip) - rollSide * (1.25 * tip + 0.55 * rollBack)
      headPos[1] = headPos[1] * (1 - tip) + (0.068 + 0.008 * rollBack) * tip
      headPos[2] -= rollSide * 0.022 * tip
    }

    const headW = applySpinPos(headPos)
    const headM = compose(spinM, compose(rotY(headYaw), compose(rotZ(headPitch), rotX(headRoll))))
    const neckW = mix(chestW, headW, 0.48)
    const neckM = compose(
      spinM,
      compose(rotY(headYaw * 0.45), compose(rotZ(headPitch * 0.45 + 0.22 * sit), rotX((chestRollAngle + headRoll) * 0.5)))
    )
    this.writeBone(3, r.neck, neckW, neckM)
    this.writeBone(4, r.head, headW, headM)

    // Jaw opening (for meows & dancing sing-along!)
    const jawAngle = max(inp.reaction.meowJaw, dance ? dance.jawOpen * dBlend : 0) * 0.36
    const jawOriginW = add(headW, applyM(headM, sub(r.jaw, r.head)))
    const jawM = compose(headM, rotZ(-jawAngle))
    this.writeBone(5, r.jaw, jawOriginW, jawM)

    // Ears (independent twitch, pet relaxation, dance bounce, ear flick reaction!)
    const earBases: [Vec3, Vec3] = [r.earL, r.earR]
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? 1 : -1
      const flick = inp.reaction.earFlick[i]
      const idleTwitch = sin(t * 2.1 + i * 2.5) * 0.025
      const danceBounce = dance ? dance.earBounce * dBlend * sign : 0
      const spread = (0.04 + idleTwitch + pet * 0.22 + flick * 0.42) * sign + danceBounce
      const pitch = -0.18 * pet - 0.52 * flick - (dance ? absVal(dance.earBounce) * 0.35 * dBlend : 0)
      const earLocal = compose(rotX(spread), rotZ(pitch))
      const earM = compose(headM, earLocal)
      const earW = add(headW, applyM(headM, sub(earBases[i], r.head)))
      this.writeBone(6 + i, earBases[i], earW, earM)
    }

    // 6-segment plush expressive tail
    this.solveTail(t, rest, loaf, wActive, pet, atPelvis, pelvisM, rollPhase, rollSide, inp.reaction.tailSwish, dance, dBlend)

    // 4 articulated limbs with 2-bone IK + paw pad reflex retraction!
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
    let prevPos = atPelvis(r.tail[0])
    let frame = pelvisM
    const tailWagBoost = 1 + pet * 0.7 + tailSwish * 1.6

    for (let i = 0; i < 6; i++) {
      const a = r.tail[i]
      const b = r.tail[i + 1]
      const segLen = len(sub(b, a))
      const ph = t * (2.2 + wActive * 1.8 + tailSwish * 2.5) - i * 0.52

      // Standing / Walking high friendly question-mark tail vs Sitting curled side tail
      const standDir: Vec3 = [
        -0.55 + 0.12 * i + 0.08 * sin(ph),
        0.72 - 0.04 * i + 0.08 * wActive,
        (0.18 * tailWagBoost * sin(ph) + 0.14 * wActive * sin(t * 3.8 - i * 0.45))
      ]
      // Sitting / loafing wraps gently around the right/left haunch near the floor
      const curlAngle = -2.35 + i * 0.46 + 0.14 * sin(t * 1.6 - i * 0.4) * tailWagBoost
      const sitDir: Vec3 = [
        cos(curlAngle),
        -0.42 * (1 - i / 6) + 0.06 * i,
        sin(curlAngle) * (1 - 0.18 * loaf)
      ]

      let dir = unit(mix(standDir, sitDir, rest))

      if (dance) {
        const dPh = dance.beatPhase * TAU - i * 0.55
        const dDir = unit([
          -0.65 + 0.18 * cos(dPh),
          0.35 + 0.35 * dance.tailLift + 0.15 * sin(dPh),
          dance.tailSwing * sin(dPh)
        ])
        dir = unit(mix(dir, dDir, dBlend))
      }

      if (rollPhase > 0) {
        const rf = smoothstep(0.1, 1.0, rollPhase)
        const rDir = unit([-0.82, -0.18 + 0.05 * i, -rollSide * (0.45 + 0.25 * sin(t * 2.6 - i * 0.5))])
        dir = unit(mix(dir, rDir, rf))
      }

      const nextPos = add(prevPos, mul(dir, segLen))
      if (nextPos[1] < 0.024) nextPos[1] = 0.024

      const restAxis = unit(sub(b, a))
      const curAxis = unit(sub(nextPos, prevPos))
      const curFrameAxis = applyM(frame, restAxis)
      frame = compose(alignMat(curFrameAxis, curAxis), frame)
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
      const strideLen = 0.078 * ls

      const root = atChest(sh0)
      const standPaw: Vec3 = [paw0[0] + wActive * slide * strideLen, paw0[1] + wActive * lift * 0.032 * ls, paw0[2]]
      const sitPaw: Vec3 = [0.108, 0.015, side * 0.030]
      const loafPaw: Vec3 = [0.095, 0.020, side * 0.028]

      let pawTarget = add(add(mul(standPaw, max(0, 1 - sit - loaf)), mul(sitPaw, sit)), mul(loafPaw, loaf))

      // Dance front paw choreography!
      let pawExtraPitch = footPitch * wActive
      if (dance) {
        const dp = legIdx === 0 ? dance.leftPaw : dance.rightPaw
        const danceTarget: Vec3 = [dp[0], dp[1], dp[2]]
        pawTarget = mix(pawTarget, danceTarget, dBlend)
        pawExtraPitch = pawExtraPitch * (1 - dBlend) + dp[3] * dBlend
      }

      // Paw pad tickle reflex! Quickly curls paw up toward chest when tapped!
      const reflex = pawReflex[legIdx]
      if (reflex > 0.001) {
        pawTarget = add(pawTarget, [-0.038 * reflex, 0.062 * reflex, side * 0.012 * reflex])
        pawExtraPitch -= 0.75 * reflex
      }

      // Belly roll adorable air-kneading ("making biscuits in the air")!
      if (rollPhase > 0.02) {
        const rf = smoothstep(0.05, 0.75, rollPhase)
        const knead = rollBack * sin(t * 2.6 + legIdx * 2.9)
        const localTarget: Vec3 = [
          0.075 + 0.022 * knead,
          -0.065 + 0.028 * knead,
          side * 0.044
        ]
        const rollWorld = add(atChest(r.chest), applyM(chestM, localTarget))
        rollWorld[1] = max(0.032, rollWorld[1])
        pawTarget = mix(pawTarget, rollWorld, rf)
        pawExtraPitch = pawExtraPitch * (1 - rf) - (0.72 + 0.35 * knead) * rf
      } else {
        pawTarget = applySpinPos(pawTarget)
      }

      // Wrist sits slightly behind and above paw
      const wristOffset = applyM(spinM, [-0.014, 0.022 * (1 - loaf * 0.65), 0])
      const wristTarget = add(pawTarget, wristOffset)
      wristTarget[1] = max(0.018, wristTarget[1])

      const lenU = len(sub(el0, sh0))
      const lenL = len(sub(wr0, el0))
      const pole = applyM(spinM, [-1, 0.15 * rollPhase, side * 0.2])
      let elbow = this.solveTwoBoneIK(root, wristTarget, lenU, lenL, pole)
      if (loaf > 0.01 && rollPhase < 0.05) {
        const loafElbow = applySpinPos([0.072, 0.038, side * 0.052])
        elbow = mix(elbow, loafElbow, loaf * (1 - rollPhase))
      }

      this.linkBone(boneBase, sh0, el0, root, elbow)
      this.linkBone(boneBase + 1, el0, wr0, elbow, wristTarget)
      const pawRot = compose(
        spinM,
        compose(rotX(rollPhase > 0.05 ? -rollSide * 0.8 * rollBack : 0), rotZ(pawExtraPitch - 1.15 * loaf * (1 - rollPhase)))
      )
      this.writeBone(boneBase + 2, paw0, pawTarget, pawRot)
    }

    // --- HIND LEGS (2 = HL bones 20,21,22 + hock 26; 3 = HR bones 23,24,25 + hock 27) ---
    const hindConfigs: Array<[number, [Vec3, Vec3, Vec3, Vec3], number, number, number]> = [
      [2, r.hl, 1, 20, 26],
      [3, r.hr, -1, 23, 27]
    ]
    for (const [legIdx, joints, side, boneBase, hockBone] of hindConfigs) {
      const [hip0, kn0, hk0, paw0] = joints
      const [slide, lift, footPitch] = this.stride(walkPhase, legIdx)
      const strideLen = 0.076 * ls

      const root = atPelvis(hip0)
      const standPaw: Vec3 = [paw0[0] + wActive * slide * strideLen, paw0[1] + wActive * lift * 0.028 * ls, paw0[2]]
      const sitPaw: Vec3 = [-0.018, 0.015, side * 0.058]
      const loafPaw: Vec3 = [-0.048, 0.016, side * 0.054]

      let pawTarget = add(add(mul(standPaw, max(0, 1 - sit - loaf)), mul(sitPaw, sit)), mul(loafPaw, loaf))

      if (dance) {
        const stepOffset = dance.hindStep * side * dBlend
        pawTarget[0] += stepOffset * 0.024
        pawTarget[1] += max(0, stepOffset) * 0.018
      }

      const reflex = pawReflex[legIdx]
      if (reflex > 0.001) {
        pawTarget = add(pawTarget, [0.025 * reflex, 0.055 * reflex, side * 0.015 * reflex])
      }

      let hockTarget: Vec3
      if (rollPhase > 0.02) {
        const rf = smoothstep(0.15, 0.92, rollPhase)
        const kick = rollBack * sin(t * 1.55 + legIdx * 2.2)
        const localPaw: Vec3 = [-0.025 + 0.022 * kick, -0.105 + 0.018 * kick, side * 0.062]
        const rollPaw = add(atPelvis(r.pelvis), applyM(pelvisM, localPaw))
        rollPaw[1] = max(0.026, rollPaw[1])
        pawTarget = mix(pawTarget, rollPaw, rf)
        const localHock: Vec3 = [-0.072, -0.072, side * 0.058]
        const rollHock = add(atPelvis(r.pelvis), applyM(pelvisM, localHock))
        rollHock[1] = max(0.026, rollHock[1])
        hockTarget = mix(
          applySpinPos([pawTarget[0] - 0.038, 0.038, pawTarget[2]]),
          rollHock,
          rf
        )
      } else {
        pawTarget = applySpinPos(pawTarget)
        const standHock: Vec3 = [pawTarget[0] - 0.028 * cos(0), 0.020 + 0.044 * ls + wActive * lift * 0.022, paw0[2]]
        const sitHock: Vec3 = [-0.088, 0.028, side * 0.058]
        const loafHock: Vec3 = [-0.118, 0.026, side * 0.056]
        const baseHock = add(
          add(mul(standHock, max(0, 1 - sit - loaf)), mul(sitHock, sit)),
          mul(loafHock, loaf)
        )
        hockTarget = applySpinPos(baseHock)
        if (wActive > 0.01) {
          hockTarget = add(pawTarget, applyM(spinM, [-0.028, 0.044 * ls, 0]))
        }
      }

      const lenThigh = len(sub(kn0, hip0))
      const lenCrus = len(sub(hk0, kn0))
      const pole = applyM(spinM, [1, 0.25, side * 0.22])
      const knee = this.solveTwoBoneIK(root, hockTarget, lenThigh, lenCrus, pole)

      this.linkBone(boneBase, hip0, kn0, root, knee)
      this.linkBone(boneBase + 1, kn0, hk0, knee, hockTarget)
      this.linkBone(hockBone, hk0, paw0, hockTarget, pawTarget)
      const pawRot = compose(spinM, rotZ(footPitch * wActive))
      this.writeBone(boneBase + 2, paw0, pawTarget, pawRot)
    }
  }
}

function absVal(x: number): number {
  return x < 0 ? -x : x
}
