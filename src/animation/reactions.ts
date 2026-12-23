import * as THREE from 'three'
import { pickingMesh } from '../pet/support'
import type { BrushPoint, SleepStyle } from '../types'
import { MAX_BRUSH_POINTS } from '../pet/furSystem'
import type { GlbPetSurfaceData } from '../pet/glbCatLoader'

export type PetRegion = 'head' | 'chin' | 'earL' | 'earR' | 'back' | 'belly' | 'tail' | 'paw0' | 'paw1' | 'paw2' | 'paw3'

export interface PetHitResult {
  bindPoint: THREE.Vector3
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
  private wakePhase = 0
  private sleepProgress = 0
  sleepTurn?: number

  // Finish lowering onto the sternum before rolling all the way onto
  // the back. On exit, first return to this base, then release the paws.
  stepBackSleep(dt: number, requested: boolean, sleep: number) {
    const velocity = requested ? (sleep>.91 ? .68 : 0) : -.87
    this.sleepProgress = clamp(this.sleepProgress + dt*velocity,0,1)
    this.sleepTurn = smoothstep(0,1,this.sleepProgress)
    return !requested && this.sleepProgress>0
  }

  // Unwind the shoulders sooner during a rise. At an interruption the
  // curves meet the current pose, even halfway through a flank change.
  motion(sleep: number, style: SleepStyle = 'loaf') {
    const p = clamp(this.phase/1.58,0,1)
    const rise = this.rising ? smoothstep(0,.28,this.wakePhase-p) : 0
    const hips = smoothstep(0,.84,p)
    const chest = smoothstep(.14,1,p)
    const push = rise*Math.sin(Math.PI*p)
    const back = style==='supine' ? (this.sleepTurn ?? smoothstep(.55,1,sleep)) : 0
    const supine = back*(1-hips)
    const pelvis = hips+(1-hips)*back
    const shoulders = chest+(1-chest)*back
    const turn = (pelvis+shoulders)*.5
    const reach = style==='sphinx' ? sleep*(1-smoothstep(.02,.74,p)) : 0
    return {pelvis, shoulders, turn, push, supine, reach, p}
  }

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
    if (!this.active || this.rising) return
    // A cat already in a loaf can start rolling quickly, but needs the
    // same time as a seated cat to get back on its feet. Preserve its
    // current fold or roll angle when another action interrupts it.
    if (this.lead < 0.68) {
      this.age = this.phase > 0 ? this.phase + 0.68 : this.age * 0.68 / this.lead
      this.lead = 0.68
    }
    this.wakePhase=clamp(this.phase/1.58,0,1)
    this.rising = true
  }

  step(dt: number, touching: boolean, isLoaf: boolean, cameraYawRelative: number): boolean {
    let justStarted = false
    if (!this.active) {
      this.gap = touching ? 0 : this.gap + dt
      if (touching) this.charge += dt
      else if (this.gap > 0.35) this.charge = Math.max(0, this.charge - 1.8 * dt)
      if (this.charge < 2.15) return false
      this.charge = 0
      if (!this.sleepTurn) this.side = Math.sin(cameraYawRelative) < 0 ? -1 : 1
      this.lead = isLoaf ? 0.14 : 0.68
      this.rest = 0
      this.rising = false
      justStarted = true
    }

    if (this.rising) {
      this.age = Math.max(0, this.age - dt * (1.02+.22*smoothstep(.06,.65,this.phase)))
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
  listen: {yaw:number,spread:number,pitch:number}[]
  glance:number
  attention:number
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
    listen:[{yaw:0,spread:0,pitch:0},{yaw:0,spread:0,pitch:0}],
    glance:0,attention:0,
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
  private earPulse = [0, 0]
  private listenTimer=2.15
  private listenAge=10
  private listenSide=0
  private listenKind=0
  private listenAmount=0
  private earVelocity=[0,0]
  private earPosition=[0,0]
  private listen(dt:number,sleep:boolean){
    const s=this.state
    this.listenTimer-=dt
    if(this.listenTimer<=0){
      this.listenTimer=2.15+Math.random()*3
      this.listenSide=1-this.listenSide
      this.listenKind=(this.listenKind+1)%5
      this.listenAmount=.29+.16*Math.random()
      this.listenAge=0
    }
    this.listenAge+=dt
    const t=this.listenAge, curious=this.listenKind===0, twitch=this.listenKind===3
    const focus=smoothstep(0,.17,t)*(1-smoothstep(.58,1.32,t))
    const direction=this.listenSide?1:-1
    const awake=sleep || s.roll.active ? 0:1
    s.glance+=(awake*direction*focus-s.glance)*(1-Math.exp(-dt*16))
    s.attention+=(s.glance-s.attention)*(1-Math.exp(-dt*3.5))
    for(let i=0;i<2;i++){
      const primary=i===this.listenSide, local=t-(primary?0:.13)
      const envelope=smoothstep(0,twitch ? .05 : .17,local)*
        (1-smoothstep(twitch ? .12 : .45,twitch ? .24 : 1.03,local))
      const target=envelope*(sleep ? .48 : 1)*(curious ? -.48 : primary ? 1 : .093)
      // Exact critically damped response, including slow frames.
      const rate=twitch?21:14,decay=Math.exp(-dt*rate)
      const delta=this.earPosition[i]-target, slope=this.earVelocity[i]+rate*delta
      this.earPosition[i]=target+(delta+slope*dt)*decay
      this.earVelocity[i]=(this.earVelocity[i]-rate*slope*dt)*decay
      const ear=s.listen[i], a=this.earPosition[i]
      ear.yaw=this.listenAmount*a
      ear.spread=.165*a
      ear.pitch=(twitch ? .21 : .107)*a
    }
  }
  private tailPulse = 0
  private lastStrokePos = new THREE.Vector3()
  private strokeDir = new THREE.Vector3()
  private strokeDistance = 0
  private strokeTime = 0
  inContact = false

  triggerPawReflex(legIdx: number) {
    if (legIdx >= 0 && legIdx < 4) {
      this.pawVelocity[legIdx] = 5.5
      this.state.pawReflex[legIdx] = Math.max(this.state.pawReflex[legIdx], 0.35)
    }
  }

  triggerEarFlick(earIdx: 0 | 1) {
    this.earPulse[earIdx] = 0.075
  }

  triggerTailSwish() {
    this.tailPulse = 0.14
  }

  triggerMeow() {
    this.state.meowJaw = 1.0
  }

  addBrushStroke(point: THREE.Vector3, time: number) {
    // Work in bind space. A stroke stays on the same patch of coat when the cat turns.
    const delta = point.clone().sub(this.lastStrokePos)
    const distance = delta.length()
    const trail = this.brushTrail
    if (!this.inContact || !trail.length || distance > 0.038) {
      // A tap has pressure but no invented combing direction. Never bridge a gap
      // in depth (e.g. the pointer crosses the ear and lands on the shoulder).
      this.strokeDir.set(0, 0, 0)
      this.strokeDistance = 0
      trail.unshift({ x: point.x, y: point.y, z: point.z, dx: 0, dy: 0, dz: 0, strength: 0.44, age: 0 })
    } else if (distance > 1e-6) {
      const dir = this.strokeDir
      if (time - this.strokeTime > 0.15) dir.set(0, 0, 0)
      dir.lerp(delta.divideScalar(distance), 1 - Math.exp(-distance / 0.0035))
      const head = trail[0]
      // Stamp by distance so high pointer rates and holding still cannot pile up pressure.
      const spacing = 0.006
      for (let d = spacing - this.strokeDistance; d <= distance; d += spacing) {
        trail.splice(1, 0, {
          x: head.x + delta.x * d, y: head.y + delta.y * d, z: head.z + delta.z * d,
          dx: dir.x, dy: dir.y, dz: dir.z, strength: head.strength * 0.78, age: 0
        })
      }
      this.strokeDistance = (this.strokeDistance + distance) % spacing
      head.x = point.x; head.y = point.y; head.z = point.z
      head.dx = dir.x; head.dy = dir.y; head.dz = dir.z
    }
    if (trail.length > MAX_BRUSH_POINTS) trail.length = MAX_BRUSH_POINTS
    this.lastStrokePos.copy(point)
    this.strokeTime = time
    this.inContact = true
  }

  endStroke() {
    this.inContact = false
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

    // Release with a critically damped response; older stamps don't expand.
    for (let i = this.brushTrail.length - 1; i >= 0; i--) {
      const bp = this.brushTrail[i]
      if (i === 0 && touching && this.inContact) {
        bp.strength += (1 - bp.strength) * (1 - Math.exp(-34 * dt))
      } else {
        const k = 14
        bp.strength *= (1 + k * (bp.age + dt)) / (1 + k * bp.age) * Math.exp(-k * dt)
        bp.age += dt
        if (bp.strength < 0.008) this.brushTrail.splice(i, 1)
      }
    }

    // Walking/dancing can interrupt a roll. Keep advancing its get-up phase.
    if (!allowRoll) s.roll.wake()
    const startedRoll = s.roll.step(dt, allowRoll && touching, isLoaf, cameraYawRelative)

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

    // Ease in even on a single tap. Repeated events sustain the gesture.
    for (let i = 0; i < 2; i++) {
      const flick = this.earPulse[i] > 0
      s.earFlick[i] += ((flick ? 0.82 : 0) - s.earFlick[i]) * (1 - Math.exp(-(flick ? 24 : 10) * dt))
      this.earPulse[i] = Math.max(0, this.earPulse[i] - dt)
    }
    const swish = this.tailPulse > 0
    s.tailSwish += ((swish ? 1 : 0) - s.tailSwish) * (1 - Math.exp(-(swish ? 12 : 5) * dt))
    this.tailPulse = Math.max(0, this.tailPulse - dt)
    s.meowJaw = Math.max(0, s.meowJaw - dt * 2.4)

    this.listen(dt,isLoaf)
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
    const nuzzle = !s.roll.active ? 0 : s.roll.rising
      ? .56*smoothstep(.06,1.18,s.roll.phase)
      : .56+.36*(1-smoothstep(.25,1.3,s.roll.phase))
    const targetSquint = Math.max(nuzzle,touching ? .92-.30*smoothstep(.6,1.4,s.roll.phase) : petIntensity*.7)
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

// Reuse the posed vertex buffer on pointer events. CPU skinning here mirrors the
// undercoat shader, with the tiny pressure dent omitted so a stationary touch is stable.
const posedBuffers = new WeakMap<object, Float32Array>()

function posedPositions(surface: ReturnType<typeof pickingMesh>, bones: THREE.Matrix4[]) {
  const { positions, skinIndices, skinWeights } = surface
  let posed = posedBuffers.get(surface)
  if (!posed) {
    posed = new Float32Array(positions.length)
    posedBuffers.set(surface, posed)
  }
  for (let p = 0, i = 0; p < positions.length; p += 3, i += 4) {
    const x = positions[p], y = positions[p + 1], z = positions[p + 2]
    let px = 0, py = 0, pz = 0
    for (let j = i; j < i + 4; j++) {
      const w = skinWeights[j]
      if (!w) continue
      const m = bones[skinIndices[j]].elements
      px += w * (x * m[0] + y * m[4] + z * m[8] + m[12])
      py += w * (x * m[1] + y * m[5] + z * m[9] + m[13])
      pz += w * (x * m[2] + y * m[6] + z * m[10] + m[14])
    }
    posed[p] = px
    posed[p + 1] = Math.max(0.0005, py)
    posed[p + 2] = pz
  }
  return posed
}

function regionForBone(bone: number, p: THREE.Vector3, surface: GlbPetSurfaceData): PetRegion {
  if (bone === 6) return 'earL'
  if (bone === 7) return 'earR'
  if (bone >= 8 && bone <= 13) return 'tail'
  if (bone === 16 || (bone === 15 && p.y < 0.055)) return 'paw0'
  if (bone === 19 || (bone === 18 && p.y < 0.055)) return 'paw1'
  if (bone === 22 || bone === 26) return 'paw2'
  if (bone === 25 || bone === 27) return 'paw3'
  if (bone >= 3 && bone <= 5) return p.y < surface.rig.jaw[1] ? 'chin' : 'head'
  if (bone <= 2 && p.y < surface.rig.spine[1]) return 'belly'
  return 'back'
}

export function pickPetBody(
  rayWorld: THREE.Ray,
  petWorldMatrix: THREE.Matrix4,
  boneMatrices: THREE.Matrix4[],
  surface: GlbPetSurfaceData
): PetHitResult | null {
  const ray = rayWorld.clone().applyMatrix4(petWorldMatrix.clone().invert())
  const proxy=pickingMesh(surface)
  const posed = posedPositions(proxy, boneMatrices)
  const { positions, indices, skinIndices, skinWeights } = proxy
  // Overlapping spheres around the skinned proxy vertices reject empty rays before triangle tests.
  const radius2=.041**2
  let near=false
  for(let i=0;i<posed.length;i+=3){
    const x=posed[i]-ray.origin.x,y=posed[i+1]-ray.origin.y,z=posed[i+2]-ray.origin.z
    const t=x*ray.direction.x+y*ray.direction.y+z*ray.direction.z
    if(t>0 && x*x+y*y+z*z-t*t<radius2){near=true;break}
  }
  if(!near)return null
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const hit = new THREE.Vector3(), localPoint = new THREE.Vector3(), bary = new THREE.Vector3()
  let nearest = Infinity
  let tri = -1

  for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(posed, indices[i] * 3)
    b.fromArray(posed, indices[i + 1] * 3)
    c.fromArray(posed, indices[i + 2] * 3)
    if (!ray.intersectTriangle(a, b, c, true, hit)) continue
    const d2 = ray.origin.distanceToSquared(hit)
    if (d2 >= nearest || !THREE.Triangle.getBarycoord(hit, a, b, c, bary)) continue
    nearest = d2
    localPoint.copy(hit)
    tri = i
  }
  if (tri < 0) return null

  // Use the same barycentric coordinates for the bind point and its bone influences.
  const bindPoint = new THREE.Vector3()
  const weights = new Float32Array(boneMatrices.length)
  let bone = 0
  for (let v = 0; v < 3; v++) {
    const id = indices[tri + v]
    const w = bary.getComponent(v)
    bindPoint.addScaledVector(a.fromArray(positions, id * 3), w)
    for (let i = id * 4; i < id * 4 + 4; i++) {
      const j = skinIndices[i]
      weights[j] += w * skinWeights[i]
      if (weights[j] > weights[bone]) bone = j
    }
  }
  const worldPoint = localPoint.clone().applyMatrix4(petWorldMatrix)
  return {
    bindPoint, localPoint, worldPoint,
    region: regionForBone(bone, bindPoint, surface),
    distance: rayWorld.origin.distanceTo(worldPoint)
  }
}
