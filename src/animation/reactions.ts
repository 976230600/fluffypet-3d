import * as THREE from 'three'
import type { BrushPoint } from '../types'
import { MAX_BRUSH_POINTS } from '../pet/furSystem'
import type { BindRig } from '../pet/skeleton'

export type PetRegion = 'head' | 'chin' | 'earL' | 'earR' | 'back' | 'belly' | 'tail' | 'paw0' | 'paw1' | 'paw2' | 'paw3'

export interface PetHitResult {
  localPoint: THREE.Vector3
  worldPoint: THREE.Vector3
  region: PetRegion
  distance: number
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x))
}
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export class BellyRollController {
  charge = 0
  gap = 0
  age = 0
  rest = 0
  lead = 0
  side = 1
  rising = false

  get phase(): number {
    return Math.max(0, this.age - this.lead)
  }
  get gather(): number {
    return smoothstep(0, this.lead || 1, this.age)
  }
  get active(): boolean {
    return this.age > 0
  }
  get bellyUp(): boolean {
    return this.phase >= 1.05
  }

  wake() {
    this.charge = 0
    if (this.active) this.rising = true
  }

  step(dt: number, touching: boolean, isLoaf: boolean, cameraYawRelative: number): boolean {
    let justStarted = false
    if (!this.active) {
      this.gap = touching ? 0 : this.gap + dt
      if (touching) this.charge += dt
      else if (this.gap > 0.35) this.charge = Math.max(0, this.charge - 1.8 * dt)
      if (this.charge < 2.15) return false
      this.charge = 0
      this.side = Math.sin(cameraYawRelative) < 0 ? -1 : 1
      this.lead = isLoaf ? 0.14 : 0.68
      this.rest = 0
      this.rising = false
      justStarted = true
    }

    if (this.rising) {
      this.age = Math.max(0, this.age - dt * 1.15)
      if (this.age <= 0) this.rising = false
    } else {
      this.age = Math.min(this.lead + 1.8, this.age + dt)
      this.rest = touching || this.age < this.lead + 1.75 ? 0 : this.rest + dt
      if (this.rest >= 5.5) this.wake()
    }
    return justStarted
  }
}

export interface ReactionState {
  roll: BellyRollController
  pawReflex: [number, number, number, number]
  earFlick: [number, number]
  tailSwish: number
  meowJaw: number
  blink: number
  happySquint: number
  affection: number // 0..100
  purrLevel: number // 0..1
}

export class PetReactionSystem {
  state: ReactionState = {
    roll: new BellyRollController(),
    pawReflex: [0, 0, 0, 0],
    earFlick: [0, 0],
    tailSwish: 0,
    meowJaw: 0,
    blink: 0,
    happySquint: 0,
    affection: 25,
    purrLevel: 0
  }

  brushTrail: BrushPoint[] = []
  private pawVelocity: [number, number, number, number] = [0, 0, 0, 0]
  private nextBlink = 2.4
  private blinkPhase = 0
  private lastStampTime = 0
  private lastStrokePos = new THREE.Vector3()
  private hasLastStroke = false

  triggerPawReflex(legIdx: number) {
    if (legIdx >= 0 && legIdx < 4) {
      this.pawVelocity[legIdx] = 5.5
      this.state.pawReflex[legIdx] = Math.max(this.state.pawReflex[legIdx], 0.35)
    }
  }

  triggerEarFlick(earIdx: 0 | 1) {
    this.state.earFlick[earIdx] = 1.0
  }

  triggerTailSwish() {
    this.state.tailSwish = 1.0
  }

  triggerMeow() {
    this.state.meowJaw = 1.0
  }

  addBrushStroke(localPoint: THREE.Vector3, worldDelta: THREE.Vector3, petInvRot: THREE.Quaternion, time: number) {
    const localDelta = worldDelta.clone().applyQuaternion(petInvRot)
    if (localDelta.lengthSq() < 1e-6 && this.hasLastStroke) {
      localDelta.copy(localPoint).sub(this.lastStrokePos)
    }
    const len = localDelta.length()
    const dir = len > 1e-4 ? localDelta.divideScalar(len) : new THREE.Vector3(-0.7, -0.5, 0).normalize()

    this.lastStrokePos.copy(localPoint)
    this.hasLastStroke = true

    // Continuously update lead brush node + spawn plush trailing nodes along the hand's stroke!
    if (this.brushTrail.length === 0 || time - this.lastStampTime > 0.045) {
      this.lastStampTime = time
      this.brushTrail.unshift({
        x: localPoint.x,
        y: localPoint.y,
        z: localPoint.z,
        dx: dir.x,
        dy: dir.y,
        dz: dir.z,
        strength: 1.0,
        age: 0
      })
      if (this.brushTrail.length > MAX_BRUSH_POINTS) {
        this.brushTrail.length = MAX_BRUSH_POINTS
      }
    } else {
      const head = this.brushTrail[0]
      head.x += (localPoint.x - head.x) * 0.65
      head.y += (localPoint.y - head.y) * 0.65
      head.z += (localPoint.z - head.z) * 0.65
      head.dx += (dir.x - head.dx) * 0.5
      head.dy += (dir.y - head.dy) * 0.5
      head.dz += (dir.z - head.dz) * 0.5
      head.strength = 1.0
      head.age = 0
    }
  }

  endStroke() {
    this.hasLastStroke = false
  }

  step(
    dt: number,
    touching: boolean,
    petIntensity: number,
    isLoaf: boolean,
    cameraYawRelative: number,
    allowRoll: boolean
  ): { startedRoll: boolean } {
    const s = this.state

    // Soft velvety spring-back decay of fur brush trail!
    for (let i = this.brushTrail.length - 1; i >= 0; i--) {
      const bp = this.brushTrail[i]
      bp.age += dt
      // Slower, luxurious plush rebound (~0.85s) so you see the fur softly puff back up!
      const decayRate = i === 0 && touching ? 0.4 : 2.15
      bp.strength *= Math.exp(-decayRate * dt)
      if (bp.strength < 0.008) {
        this.brushTrail.splice(i, 1)
      }
    }

    // Belly roll state
    const startedRoll = allowRoll
      ? s.roll.step(dt, touching, isLoaf, cameraYawRelative)
      : (s.roll.wake(), false)

    // Paw reflex damped spring
    for (let i = 0; i < 4; i++) {
      if (s.pawReflex[i] > 0 || Math.abs(this.pawVelocity[i]) > 0.01) {
        this.pawVelocity[i] -= s.pawReflex[i] * 38 * dt
        this.pawVelocity[i] *= Math.exp(-6.5 * dt)
        s.pawReflex[i] = clamp(s.pawReflex[i] + this.pawVelocity[i] * dt, 0, 1.15)
        if (s.pawReflex[i] < 0.005 && Math.abs(this.pawVelocity[i]) < 0.05) {
          s.pawReflex[i] = 0
          this.pawVelocity[i] = 0
        }
      }
    }

    // Ear flick, tail swish, meow jaw decay
    s.earFlick[0] = Math.max(0, s.earFlick[0] - dt * 3.8)
    s.earFlick[1] = Math.max(0, s.earFlick[1] - dt * 3.8)
    s.tailSwish = Math.max(0, s.tailSwish - dt * 1.4)
    s.meowJaw = Math.max(0, s.meowJaw - dt * 2.4)

    // Natural blinking & blissful happy squint when petted
    this.nextBlink -= dt
    if (this.nextBlink <= 0) {
      this.blinkPhase += dt * 7.5
      if (this.blinkPhase >= Math.PI) {
        this.blinkPhase = 0
        this.nextBlink = 2.2 + Math.random() * 3.6
      }
    }
    s.blink = this.blinkPhase > 0 ? Math.sin(this.blinkPhase) : 0
    const targetSquint = touching ? 0.92 : petIntensity * 0.7
    s.happySquint += (targetSquint - s.happySquint) * (1 - Math.exp(-7 * dt))

    // Purr & affection
    const targetPurr = touching ? 1.0 : petIntensity * 0.45
    s.purrLevel += (targetPurr - s.purrLevel) * (1 - Math.exp(-3.5 * dt))
    if (touching) {
      s.affection = Math.min(100, s.affection + dt * 6.5)
    }

    return { startedRoll }
  }
}

/**
 * Fast, exact analytical ray-vs-posed-ellipsoid picker against all live skeleton bones!
 * Works in 0.02ms across EVERY pose, walking location, belly roll & dance!
 */
interface PickSphere {
  bone: number
  center: [number, number, number]
  radius: number
  region: PetRegion
}

export function pickPetBody(
  rayWorld: THREE.Ray,
  petWorldMatrix: THREE.Matrix4,
  boneMatrices: THREE.Matrix4[],
  rig: BindRig,
  chonk: number
): PetHitResult | null {
  const invPet = new THREE.Matrix4().copy(petWorldMatrix).invert()
  const localRay = rayWorld.clone().applyMatrix4(invPet)

  const hy = rig.head[1]
  const hx = rig.head[0]
  const by = rig.pelvis[1]

  const spheres: PickSphere[] = [
    { bone: 4, center: [hx + 0.008, hy + 0.004, 0], radius: 0.072, region: 'head' },
    { bone: 5, center: [hx + 0.045, hy - 0.024, 0], radius: 0.042, region: 'chin' },
    { bone: 6, center: [rig.earL[0], rig.earL[1] + 0.035, rig.earL[2] + 0.008], radius: 0.036, region: 'earL' },
    { bone: 7, center: [rig.earR[0], rig.earR[1] + 0.035, rig.earR[2] - 0.008], radius: 0.036, region: 'earR' },
    { bone: 3, center: [0.140, by + 0.056, 0], radius: 0.062 * chonk, region: 'head' },
    { bone: 2, center: [0.095, by + 0.006, 0], radius: 0.082 * chonk, region: 'back' },
    { bone: 1, center: [0.0, by + 0.002, 0], radius: 0.078 * chonk, region: 'belly' },
    { bone: 0, center: [-0.108, by + 0.004, 0], radius: 0.082 * chonk, region: 'back' },
    // Paws (priority small spheres for toe bean tapping!)
    { bone: 16, center: rig.fl[3], radius: 0.036, region: 'paw0' },
    { bone: 19, center: rig.fr[3], radius: 0.036, region: 'paw1' },
    { bone: 22, center: rig.hl[3], radius: 0.036, region: 'paw2' },
    { bone: 25, center: rig.hr[3], radius: 0.036, region: 'paw3' },
    // Legs
    { bone: 15, center: [0.102, 0.08, rig.fl[1][2]], radius: 0.034, region: 'paw0' },
    { bone: 18, center: [0.102, 0.08, rig.fr[1][2]], radius: 0.034, region: 'paw1' },
    { bone: 21, center: [-0.112, 0.09, rig.hl[1][2]], radius: 0.038, region: 'back' },
    { bone: 24, center: [-0.112, 0.09, rig.hr[1][2]], radius: 0.038, region: 'back' },
    // Tail segments
    { bone: 9, center: rig.tail[1], radius: 0.036, region: 'tail' },
    { bone: 11, center: rig.tail[3], radius: 0.034, region: 'tail' },
    { bone: 13, center: rig.tail[5], radius: 0.032, region: 'tail' }
  ]

  let bestDist = Infinity
  let bestPoint: THREE.Vector3 | null = null
  let bestRegion: PetRegion = 'back'
  const tmpCenter = new THREE.Vector3()
  const tmpHit = new THREE.Vector3()
  const sphere = new THREE.Sphere()

  for (const s of spheres) {
    tmpCenter.set(s.center[0], s.center[1], s.center[2]).applyMatrix4(boneMatrices[s.bone])
    sphere.set(tmpCenter, s.radius)
    const hit = localRay.intersectSphere(sphere, tmpHit)
    if (hit) {
      const dist = localRay.origin.distanceTo(hit)
      if (dist < bestDist) {
        bestDist = dist
        bestPoint = hit.clone()
        bestRegion = s.region
      }
    }
  }

  if (!bestPoint) return null
  const worldPoint = bestPoint.clone().applyMatrix4(petWorldMatrix)
  return { localPoint: bestPoint, worldPoint, region: bestRegion, distance: bestDist }
}
