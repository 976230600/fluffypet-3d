import * as THREE from 'three'
import { contactEnvelope, pickingMesh } from './support'
import { sampleStride, stridePhase, swingAmount, STANCE, TOE_OFF } from '../animation/gait'
export { STANCE, TOE_OFF, PERIOD, sampleStride, strideDistance, stridePhase } from '../animation/gait'
import type { GlbModelKey, GlbPetSurfaceData } from './glbCatLoader'
import type { PetMorphology } from '../types'
import type { DanceSample } from '../animation/dances'
import type { ReactionState } from '../animation/reactions'

export const BONE_COUNT = 28

export type Vec3 = [number, number, number]
type Mat3 = [Vec3, Vec3, Vec3]

const { sin, cos, min, max, PI } = Math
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
  bellyY?: number
  modelKey?: GlbModelKey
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
  ground?: {pos: THREE.Vector3; heading: number}
  transition?: number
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

  // Tail solver scratch storage, shared between frames.
  private readonly tailFrame = new THREE.Quaternion()
  private readonly tailBend = new THREE.Quaternion()
  private readonly tailBasis = new THREE.Matrix4()
  private readonly tailVectors = Array.from({length:6},()=>new THREE.Vector3())
  // Sample the skinned surface before the render-time contact clamp.
  // Only while rolling do we need to find the lowest point of the skinned mesh.
  private contact?: Pick<GlbPetSurfaceData, 'positions' | 'skinIndices' | 'skinWeights'>
  private plants = Array.from({length:4},()=>({x:0,z:0,yaw:0,dx:0,dz:0,twist:0,locked:false}))
  private globalPose = new THREE.Matrix4()

  private envelope?: ReturnType<typeof contactEnvelope>
  private seeds=new Int32Array(9)
  private levels?: Float64Array
  setContactSurface(surface: GlbPetSurfaceData) {
    this.envelope=contactEnvelope(surface)
    this.levels=new Float64Array(this.envelope.seeds.length)
    pickingMesh(surface)
    for (const plant of this.plants) plant.locked=false
    this.contact = surface
  }

  private lowestY(minima?: number[], ribFloor?: number) {
    if (!this.contact || !this.envelope) return 0
    const {positions:p,skinIndices:bones,skinWeights:w}=this.contact
    const {seeds,offset,edges}=this.envelope
    const matrices=this.matrices
    const height=(id:number)=>{
      let y=0
      for(let k=id*4;k<id*4+4 && w[k]>0;k++){
        const e=matrices[bones[k]].elements
        y+=(e[1]*p[3*id]+e[5]*p[3*id+1]+e[9]*p[3*id+2]+e[13])*w[k]
      }
      return y
    }
    const rib=(id:number,y:number)=>{
      const k=id*4
      let load=w[k]
      for(let j=k+1;j<k+4;j++)if(bones[j]===3)load+=.44*w[j]
      return (y-ribFloor!)/load
    }
    const group=(b:number)=>b<3?0:b===3?3:b<=7?1:b<=13?2:3
    const limb=(b:number)=>b<14?-1:b>=26?b-24:Math.floor((b-14)/3)
    let floor=Infinity, best=0
    const levels=this.levels!
    const record=(id:number,key:number,value:number)=>{
      if(value<minima![key]){minima![key]=value;this.seeds[key]=id}
    }
    for(let i=0;i<seeds.length;i++){
      const id=seeds[i],y=levels[i]=height(id)
      if(y<floor){floor=y;best=id}
      if(minima){
        const b=bones[id*4]
        record(id,group(b),y)
        if(b>=14 && minima.length>=8)record(id,4+limb(b),y)
        if(b===2 && ribFloor!==undefined)record(id,8,rib(id,y))
      }
    }
    const refine=(id:number,level:number,key:number)=>{
      for(let step=0;step<32;step++){
        const start=id
        for(let j=offset[start];j<offset[start+1];j++){
          const v=edges[j],b=bones[4*v]
          if(key>=0 && (key<4?group(b)!==key:key===8?b!==2:limb(b)!==key-4))continue
          let y=height(v)
          if(key===8)y=rib(v,y)
          if(y<level){level=y;id=v}
        }
        if(id===start)break
      }
      return level
    }
    if(minima)for(let i=0;i<minima.length;i++)
      if(isFinite(minima[i]))minima[i]=refine(this.seeds[i],minima[i],i)
    if(minima){
      for(let i=0;i<seeds.length;i++){
        const id=seeds[i],b=bones[4*id],g=group(b),y=levels[i]
        if(y<minima[g]+.007)minima[g]=min(minima[g],refine(id,y,g))
        if(b>=14&&minima.length>=8&&y<minima[4+limb(b)]+.007){
          const k=4+limb(b)
          minima[k]=min(minima[k],refine(id,y,k))
        }
        if(b===2&&ribFloor!==undefined&&rib(id,y)<minima[8]+.01)
          minima[8]=min(minima[8],refine(id,rib(id,y),8))
      }
    }else{
      floor=refine(best,floor,-1)
      // Nearby local minima may sit on different toes or either lip of
      // a skin fold. Search the low band, not just the winning seed.
      for(let i=0;i<seeds.length;i++)if(levels[i]<floor+.006)
        floor=min(floor,refine(seeds[i],levels[i],-1))
    }
    return floor
  }

  update(inp: PoseInput) {
    const { time: t, reaction, dance, walkPhase } = inp
    const r = this.rig
    const { roll } = reaction
    const sleep = inp.weights[1]*(1-(dance?.seat??0))
    const motion = roll.motion(sleep,inp.morph.sleepStyle)
    const {turn,push,supine} = motion
    const snooze = sleep*(1-turn)
    const leanIn = roll.gather*(1-turn)*(1-sleep)
    const side = roll.side
    const gather = roll.gather
    const d = dance ? dance.blend * (1 - gather) : 0
    const seat = dance?.seat ?? 0
    const sit = (inp.weights[0] * (1 - seat) + (dance?.baseSit ?? 0) * seat) * (1 - gather)
    const loaf = inp.weights[1] * (1 - seat) * (1 - gather) + gather
    const rest = sit + loaf
    const walk = inp.weights[2] * inp.walkSpeed * (1 - gather) * (1 - seat)
    const pet = inp.petIntensity * (1 - d)
    const calico = r.modelKey === 'calico-cat'
    const kitten = r.modelKey === 'realistic-kitten'
    const dango = r.modelKey === 'dango'
    const scaledAdult = inp.morph.frame === 'adult' && !dango
    const stance = scaledAdult ? 1 - turn : 0
    const legRise = (inp.morph.legLength - 1) * 0.107 * (1 - rest)
    const girth = inp.morph.frame ? (inp.morph.chonkiness - 1.08) * 0.71 : 0
    const belly = r.bellyY ?? 0.09
    const breath = .0015*sin(t*2.3)*(1-sleep) + .00125*sleep*sin(t*1.68) + .00025*sin(t*4.6-.8)
    const stride = TAU * walkPhase
    const sway = (dango ? .0074 : .0038) * walk * sin(stride-.45)
    // The two loading pulses travel from the haunch through the lumbar
    // region to the chest. Keep the head stabilised against the chest.
    const pulse = 2 * stride + .4
    const bob = .00165 * walk * cos(pulse)
    const hipBob = dango ? .00193 * walk * cos(pulse + .24) : bob
    const lumbarWave = dango ? .00282 * walk * cos(pulse - 1.37) : 0
    const bend = inp.turnRate * walk
    const look = 1 - turn
    const bounce = (dance?.bodyBounce ?? 0) * d

    // Load the rear haunches first. On a loaf both shoulder blades descend,
    // with a little extra width as the ribcage settles on the forelegs.
    const settle = dango ? smoothstep(0,0.30,turn) * (1-smoothstep(0.55,0.83,turn)) : 0
    const hipDrop = dango ? .1168 * sit + .124 * loaf - .026 * turn : (belly + (calico ? 0.003 : 0.009)) * rest - 0.045 * turn
    const chestDrop = dango ? -.001 * sit + .113 * loaf - .010 * turn - .005*motion.reach : 0.011 * sit + (belly + 0.001) * loaf - 0.037 * turn
    const hip = add(r.pelvis, [
      (dango ? .043 : .035) * sit + .007 * loaf - (0.024 + 0.011 * sit) * stance + (dance?.hipShiftX ?? 0) * d * 0.55,
      -hipDrop + legRise + stance * (0.014 * (1 - rest) - 0.009 * sit) + hipBob + breath * 0.25 + bounce * (dango && bounce<0 ? .45-.245*sit : .45),
      sway - side*(.022*leanIn+.008*turn) + (dance?.hipSway ?? 0) * d * 0.54
    ])
    const chest = add(r.chest, [
      (dango ? -.041 : -.016) * sit + .004 * loaf + 0.021 * stance + (dance?.chestShiftX ?? 0) * d * 0.65,
      -chestDrop + legRise + stance * (0.004 + 0.034 * sit - 0.009 * loaf) - (dango ? .009 : .003) * walk - bob + breath + bounce * 0.75 + (dance?.chestLift ?? 0) * d * 0.55,
      -(dango ? .68 : 1)*sway + (dance?.chestSway ?? 0) * d * 0.6
    ])
    chest[1] += .011*push
    chest[2] += side*(.011*turn-.006*leanIn)
    const hipPitch = sit * (dango ? .47 : .32) + (dango ? .109*(loaf-turn) - .014*walk*sin(pulse+.24) : 0)
    const lean = d * (dance?.torsoLean ?? 0)
    const hipM = scaleM(compose(rotY(-bend*.10+.066*walk*sin(stride-.12)), compose(rotX(.064*walk*cos(stride-.31)),rotZ(hipPitch))), 1 + 0.12 * stance, 1 + 0.04 * stance, 1 + girth + (dango ? .069 : .04) * rest + 0.16 * stance + 0.18 * sit * stance)
    // Bring the sternum over the elbows as the scapulae slide back.
    const sitLift = dango ? sit : 0
    const chestM = scaleM(compose(rotY(bend*.13-.06*walk*sin(stride+.17) + (dance?.shoulderTwist ?? 0) * d * 0.65),
      compose(rotX(.034*walk*cos(stride-.42)+(dance?.shoulderRoll ?? 0) * d * 0.68), rotZ(sit * (dango ? .25 : .24) + lean * 0.55 + (dango ? .013*walk*sin(pulse) : 0)))),
      1 + .08 * stance - .08 * sitLift, 1 + .06 * stance, 1 + girth + .045 * loaf + .18 * stance - .016 * sitLift)
    const spine = mix(hip, chest, 0.5)
    spine[1] += lumbarWave + (dango ? .015 : .009) * sit + (dango ? -.006*(loaf-turn)-.004*motion.reach : .005*loaf)
    spine[2]+=.0033*walk*cos(stride+.28)
    spine[2]-=side*(.012*turn+.009*leanIn)
    const spinePitch = Math.atan2(chest[1] - hip[1], chest[0] - hip[0]) -
      Math.atan2(r.chest[1] - r.pelvis[1], r.chest[0] - r.pelvis[0])
    this.writeBone(0, r.pelvis, hip, hipM)
    this.writeBone(1, r.spine, spine, scaleM(rotZ(spinePitch), 1 + 0.13 * stance, 1, 1 + girth + 0.12 * stance + (dango ? .107*sit+.052*loaf : 0)))
    this.writeBone(2, r.chest, chest, chestM)

    // A relaxed gaze with a small nuzzle. The skull stays rigid, and the
    // neck takes up the change in angle when the chin comes down to rest.
    const lag=clamp(inp.transition??0,-2,2)*(1-turn)*(1-d)
    const head = add(chest, sub(r.head, r.chest))
    head[1]+=.0048*lag
    head[0]-=.0021*lag
    head[0] += (calico ? 0.023 : 0.003) - 0.009 * sit + 0.011 * loaf + 0.014 * walk + 0.018 * turn
    head[1] += (calico ? -0.012 : -0.004) - 0.013 * walk - 0.014 * loaf + 0.0025 * pet +
      0.0013 * sin(t * 1.7) + bob * 0.65
    if (dango) {
      head[0] -= .016 * sit - .005 * walk + .021*motion.reach
      head[0] += .016*(loaf-turn)
      head[1] += .033*motion.reach + .022*sit - .012*loaf - .004*walk - .024*snooze - .003*leanIn
    }
    head[0] += (0.009 - 0.021 * sit) * stance
    head[1] += stance * (0.004 * sit - 0.024 * (1 - rest) - 0.004 * loaf)
    head[1] += ((dango ? .092 : scaledAdult ? .120 : .138) - head[1]) * turn
    head[2] += side * (0.007 * turn + (dango ? 0.013 * turn * turn : 0))
    head[2] -= side*(.024*settle + .012*leanIn)
    head[0] += (dance?.headShiftX ?? 0) * d * 0.65
    head[1] += (dance?.headBobY ?? 0) * d * 0.70
    head[2] += (dance?.headSwayZ ?? 0) * d * 0.62
    if(dango){
      head[1]+=walk*(.0105-breath-.00085*sin(t*1.7))+.35*bob
      head[2]+=.53*sway
    }
    const yaw = (inp.lookX * 0.20 + .128*reaction.attention*(1-walk) + 0.046 * sin(0.84 * t) + 0.026 * sin(1.39 * t)
      - (dango ? .04 + .32 * rest - .29*snooze : scaledAdult ? 0.39 : 0.25) * (1 - walk) + bend * 0.32) * look * (1 - d) +
      (dance?.headYaw ?? 0) * d - (dango ? .34+.12*supine : .12)*side*turn
    const pitch = (calico ? -0.125 : scaledAdult ? -0.16 : dango ? -.023 : -0.05) + 0.02 * sit + (dango ? -.067 : .017) * walk - 0.015 * loaf +
      ((inp.lookY * 0.14 + 0.02 * sin(t * 1.5))*(1-(dango ? .87 : 0)*walk) + pet * 0.068) * look * (1 - d) +
      ((dance?.headPitch ?? 0) * 0.68 + (scaledAdult ? 0.28 : 0.14)) * d - (dango ? .53-.23*supine : .43)*turn - .17*snooze + .088*motion.reach + .12*push
    const tilt = .048*reaction.attention*(1-walk) + (dango ? 0.036 : 0.028) * sin(t * 0.78) + pet * 0.046 * sin(t * 2.35) +
      (dance?.headRoll ?? 0) * d * 0.74 + side * ((dango ? .56+.86*supine : scaledAdult ? .43 : .72)*turn+.115*leanIn)
    const headScale = this.isCurledBackTail || dango ? 1 : scaledAdult ? 0.722 + 0.155 * turn : kitten ? 0.97 : 1.05
    const headM = scaleM(compose(rotX(tilt), compose(rotY(yaw), rotZ(pitch))), headScale, headScale, headScale)
    const atHead = (p: Vec3) => add(head, applyM(headM, sub(p, r.head)))

    const cervical = mix(chest, head, .51)
    // Rotate the neck towards the shoulder as the occiput slides forward.
    // Roll support and face landmarks are still solved on the skull itself.
    const tuckNeck = dango ? (loaf - turn) : 0
    const neckM = compose(rotX(tilt * .46), compose(rotY(yaw * .5), rotZ(pitch * .45 + .11 * sit - .34*tuckNeck)))
    cervical[0] += .003*tuckNeck
    cervical[1] += .0015*lag + .003*snooze - .003*tuckNeck
    this.writeBone(3, r.neck, cervical,
      scaleM(neckM, 1 - .18*stance, 1 - .09*stance+.018*snooze, 1 - .21*stance + .075*tuckNeck + .026*sitLift))
    this.writeBone(4, r.head, head, headM)
    const jaw = max(reaction.meowJaw, (dance?.jawOpen ?? 0) * d)
    this.writeBone(5, r.jaw, atHead(r.jaw), compose(headM, rotZ(-0.055 * jaw)))
    for (let i = 0; i < 2; i++) {
      const ear = i ? r.earR : r.earL
      const flick = reaction.earFlick[i]
      const spread = (i ? -1 : 1) * ((dango ? 0.032 : 0) + stance * 0.115 + 0.018 * sin(t * 2 + i * 2.5) + pet * 0.09 +
        flick * 0.27 + snooze*(.039+.054*Math.pow(Math.max(0, sin(.94*t+i*2)),48)) + (dance?.earBounce ?? 0) * d * 0.65)
      const style = inp.morph.earStyle
      const fold = style === 'folded' ? -1.08 : style === 'floppy' ? -1.27 : 0
      const axis = style === 'bunny' ? 1.72 : 1
      const earMotion=reaction.listen[i]
      const pinna=compose(rotY((i?1:-1)*earMotion.yaw),
        compose(rotX(spread+(i?-1:1)*earMotion.spread),rotZ(fold-.07*pet-.24*flick-earMotion.pitch)))
      this.writeBone(6 + i, ear, atHead(ear), compose(headM, scaleM(pinna, 1, axis, 1)))
    }

    this.poseLegs(inp, sit, loaf, walk, turn, d, hip, chest)
    if (!dango) this.poseTail(inp,rest,walk,pet,turn,d,hip,hipM)
    else if (turn===0) this.sacralTail(inp,rest,walk,pet,turn,d,0)
    else {
      // Initialise the contact pass in the sacral frame. Solve the
      // complete chain once the pelvis has reached its rolled pose.
      for (let b=8;b<=13;b++) this.matrices[b].copy(this.matrices[0])
    }
    if (turn > 0) {
      // Rotate about each section of the spine. Hips lead the descent,
      // forepaws brace as the head and sternum come up on recovery.
      const pelvisAngle = 1.90*motion.pelvis + 1.13*supine
      const chestAngle = 1.83*motion.shoulders + 1.12*supine - .22*push
      const bendAngle = (pelvisAngle+chestAngle)*.5
      for (let b=0; b<this.matrices.length; b++) {
        const rear = b===0 || (b>=8 && b<=13) || b>=20
        const local = rear ? pelvisAngle : b===1 ? bendAngle : chestAngle
        const a = -side * (local + .018*turn*sin(t*1.65))
        this.globalPose.makeRotationX(a)
        this.globalPose.setPosition(0, (1-cos(a))*spine[1], -sin(a)*spine[1]-side*.024*turn)
        this.matrices[b].premultiply(this.globalPose)
      }
      if (dango && this.contact) {
        const low=Array(9).fill(Infinity)
        this.lowestY(low)
        const settle=smoothstep(.02,.45,turn)
        const floor=low[0]
        const plant=smoothstep(.28,.91,turn)
        for(let i=0;i<4;i++){
          const down=(i%2 ? -1 : 1)!==side
          const target=down ? (i<2 ? .003 : .004)+supine*.081 : .046
          // Release the supporting foot early, then settle it as the
          // ribs turn. On waking, let it stay planted for the push.
          const penetration=max(0,floor-low[4+i])*smoothstep(.001,.061,turn)
          const delta=penetration*(1-plant)+(floor+target-low[4+i])*plant
          const lift=down ? delta*(1-smoothstep(0,.45,supine)) + max(0,delta)*smoothstep(0,.45,supine) : max(0,delta)
          const a=-side*((i<2 ? chestAngle : pelvisAngle)+.018*turn*sin(t*1.65))
          this.solveLeg(i,[0,cos(a)*lift,-sin(a)*lift])
          this.globalPose.makeRotationX(a)
          this.globalPose.setPosition(0,(1-cos(a))*spine[1],-sin(a)*spine[1]-side*.024*turn)
          for(let j=0;j<3;j++)this.matrices[14+3*i+j].premultiply(this.globalPose)
          if(i>=2)this.matrices[24+i].premultiply(this.globalPose)
        }
        const settleHead=1-smoothstep(.42,.86,turn)
        for(let b=3;b<=7;b++) {
          this.matrices[b].elements[13]+=(floor+.016*push+.005*settleHead-low[1])*settle*(b===3 ? .58 : 1)
        }
        // Settling the skull can also lower a blended neck vertex.
        // Re-query support before solving the connected tail to the floor.
        low.fill(Infinity)
        this.lowestY(low, floor+.001)
        // Measure the ribs after wrist/shoulder skinning. A single
        // minimum for the torso lets the haunch prop the sternum up.
        const sink = -max(0,low[8])*smoothstep(0,.15,turn)
        this.matrices[2].elements[13]+=sink
        this.matrices[3].elements[13]+=sink*.44
        this.sacralTail(inp,rest,walk,pet,turn,d,min(low[0],low[1],low[3]))
      } else if(dango) this.sacralTail(inp,rest,walk,pet,turn,d,0)
      else if(this.contact) {
        // Each imported rig has a different ear height. Settle the cheek
        // on the same support plane as its back before grounding the body.
        const low=Array(4).fill(Infinity)
        this.lowestY(low)
        const correction=(low[0]-low[1])*smoothstep(.13,.75,turn)
        for(let b=3;b<=7;b++) this.matrices[b].elements[13]+=correction*(b===3?.53:1)
        if (supine>0 && !this.isCurledBackTail) {
          // Pivot the whole imported chain about the socket. A curled
          // tip can prop up the back, while a straight one can point up.
          const [root,tip,axis]=this.tailVectors
          root.fromArray(r.tail[0]).applyMatrix4(this.matrices[8])
          tip.fromArray(r.tail[6]).applyMatrix4(this.matrices[13]).sub(root)
          axis.set(-tip.z,0,tip.x).normalize()
          const radius=Math.max(.04,tip.length())
          const angle=Math.atan2(tip.y,Math.hypot(tip.x,tip.z))
          const target=Math.asin(clamp((tip.y+low[0]-low[2]+.002)/radius,-.98,.98))
          this.globalPose.makeRotationAxis(axis,(target-angle)*smoothstep(.25,1,supine))
          axis.copy(root).applyMatrix4(this.globalPose)
          this.globalPose.setPosition(tip.copy(root).sub(axis))
          for(let b=8;b<=13;b++) this.matrices[b].premultiply(this.globalPose)
        }
      }
      const offset = .00065*smoothstep(0,.024,turn) - this.lowestY()
      for (const bone of this.matrices) bone.elements[13] += offset
    }
    if (turn===0 && (sleep>.001 || gather>0) && this.contact) {
      // Anchor the lowest skinned vertex as the forearms fold.
      const floor=this.lowestY()
      for (const bone of this.matrices) bone.elements[13]-=floor*max(sleep,gather)
    }
    // A toe can dip just below the soles when a dance rolls a wrist.
    // Raise the whole rig by that residual, preserving all joint frames.
    if (dango && d>0 && turn===0 && this.contact) {
      const penetration = -min(0,this.lowestY())
      if (penetration>0) for (const bone of this.matrices) bone.elements[13]+=penetration
    }
    // A spin is a rigid world transform; never spin the hind legs twice.
    if (dance && d > 0) {
      this.globalPose.makeRotationY(dance.spin * d)
      for (const bone of this.matrices) bone.premultiply(this.globalPose)
    }
  }

  // A ball joint changes direction, never the scale of the limb.
  private link(index:number,a:Vec3,b:Vec3,start:Vec3,end:Vec3) {
    const u=sub(b,a),v=sub(end,start)
    const alpha=Math.atan2(u[1],u[0]),beta=Math.atan2(v[1],v[0])
    const bank=Math.atan2(v[2],Math.hypot(v[0],v[1]))
    this.writeBone(index,a,start,compose(compose(rotZ(beta),rotY(-bank)),rotZ(-alpha)))
  }

  private limbPose: {base:Vec3,foot:Vec3,pawFrame:Mat3,fold:number,cycle:number,push:number,curl:number,walking:boolean}[]=[]

  // Solve the two intersecting joint spheres after fixing the wrist
  // (or the metatarsus). A moving scapula supplies the final few mm
  // of reach while the toe remains planted in room coordinates.
  private solveLeg(i:number,correction:Vec3=[0,0,0]){
    const front=i<2, side=i%2?-1:1
    const [root,knee,ankle,pad]=[this.rig.fl,this.rig.fr,this.rig.hl,this.rig.hr][i]
    const b=14+i*3
    const target=this.limbPose[i]
    const {pawFrame,fold,cycle,push,curl}=target
    const foot=add(target.foot,correction)
    let base=add(target.base,mul(correction,front ? .25 : .96))
    const upper=Math.hypot(...sub(knee,root)), lower=Math.hypot(...sub(ankle,knee))
    let cuff=add(foot,applyM(pawFrame,sub(ankle,pad)))
    if(!front){
      const length=Math.hypot(...sub(ankle,pad))
      const unit=(v:Vec3)=>mul(v,1/Math.max(1e-7,Math.hypot(...v)))
      const freeAngle=Math.atan2(ankle[1]-pad[1],pad[0]-ankle[0])-.49*fold-.25*curl+.305*push-.272*cycle
      // Keep a definite hip-to-hock axis as the hind paw folds under
      // the body. Passing through the hip flips the knee pole.
      const limit=Math.asin(clamp((base[1]-foot[1]-.013)/length,-.85,1))
      const angle=Math.min(freeAngle,limit)-.25*Math.max(0,.13-Math.abs(freeAngle-limit))**2/.13
      let direction:Vec3=[-cos(angle),sin(angle),0]
      // Swing the hock onto its reach cone as the toes push off.
      const hip=sub(base,foot), d=Math.hypot(...hip)
      const shortest=unit(hip)
      const cosLimit=(length*length+d*d-(upper+lower-.004)**2)/(2*length*d)
      const dot=direction[0]*shortest[0]+direction[1]*shortest[1]
      if(dot<cosLimit){
        const tangent=unit(sub(direction,mul(shortest,dot)))
        const k=clamp(cosLimit,-1,1)
        direction=add(mul(shortest,k),mul(tangent,Math.sqrt(1-k*k)))
      }
      cuff=add(foot,mul(direction,length))
      this.link(24+i,ankle,pad,cuff,foot)
    }
    let axis=sub(cuff,base)
    // Retain a soft elbow at contact. If a turn puts the wrist out
    // of reach, settle the loaded scapula vertically over the locked
    // wrist instead of sliding it forward or stretching the upper arm.
    if(front && target.walking){
      const reach2=upper*upper+lower*lower-2*upper*lower*cos(155.5*PI/180)
      const ceiling=Math.sqrt(max(0,reach2-axis[0]**2-axis[2]**2))
      if(axis[1] < -ceiling) axis[1]=-ceiling
    }
    const distance=Math.hypot(...axis)
    const span=clamp(distance,Math.abs(upper-lower)+.003,upper+lower-.0018)
    axis=mul(axis,1/Math.max(1e-8,distance))
    base=sub(cuff,mul(axis,span))
    const along=(upper*upper-lower*lower+span*span)/(2*span)
    const height=Math.sqrt(Math.max(0,upper*upper-along*along))
    // Opposite flexion poles: elbow caudal, stifle cranial. A small
    // outward component allows the relaxed hind legs to clear the belly.
    const sign=front ? 1 : -1
    const pole:Vec3=[axis[1]*sign,-axis[0]*sign,side*(front?.045:.085)*(fold+curl)]
    const proj=axis[2]*pole[2]
    const normal=sub(pole,mul(axis,proj))
    const hinge=add(add(base,mul(axis,along)),mul(normal,height/Math.max(1e-8,Math.hypot(...normal))))
    this.link(b,root,knee,base,hinge)
    this.link(b+1,knee,ankle,hinge,cuff)
    this.writeBone(b+2,pad,foot,pawFrame)
  }

  // Keep the support pad in room coordinates during acceleration and
  // turning. Fade any accumulated steering offset only during toe-off.
  private plantFoot(inp: PoseInput, leg: number, foot: Vec3, walk: number) {
    const lock = this.plants[leg]
    // Keep all supporting toes locked through the last millimetres of
    // deceleration. A speed threshold would snap the paw back to rest.
    if (!inp.ground || inp.weights[2] <= .88) {
      lock.locked=false
      lock.dx=lock.dz=lock.twist=0
      return 0
    }
    const {pos,heading}=inp.ground
    const c=cos(heading), s=sin(heading)
    const phase=stridePhase(inp.walkPhase,leg)
    // Aim for the midpoint of the coming support arc. This keeps the
    // outside foot from sweeping across the inside one in a tight turn.
    const lead = .227*inp.turnRate*smoothstep(.02,.52,walk)
    const x=foot[0], z=foot[2]+Math.sign(foot[2])*.006*Math.abs(inp.turnRate)*smoothstep(.02,.52,walk)
    foot[0]=cos(lead)*x+sin(lead)*z
    foot[2]=cos(lead)*z-sin(lead)*x
    const other=this.plants[leg^1]
    if(!lock.locked && other.locked){
      const otherZ=s*(other.x-pos.x)+c*(other.z-pos.z)
      const side=leg%2 ? -1 : 1
      const otherX=c*(other.x-pos.x)-s*(other.z-pos.z)
      const distance=.058
      // At touchdown the other paw is halfway through stance. Its
      // longitudinal offset counts toward clearance in a corner.
      const clearance=Math.sqrt(max(0,distance**2-(foot[0]-otherX)**2))-side*(foot[2]-otherZ)
      const landing=phase<=STANCE ? 1 : smoothstep(.75,.849,phase)
      foot[2]+=side*max(0,clearance)*landing
    }
    // The ipsilateral rear paw follows the front print. At a tight
    // turn that front toe may still be rolling off as the heel passes.
    const fore=this.limbPose[leg-2]?.foot
    if(leg>=2 && !lock.locked && fore){
      const clearance=Math.sqrt(max(0,.0575**2-(foot[2]-fore[2])**2))
      foot[0]-=max(0,foot[0]+clearance-fore[0])*(phase<=STANCE?1:smoothstep(.78,.96,phase))
    }
    let blend=1
    if (phase<=TOE_OFF) {
      if (!lock.locked) {
        lock.x=pos.x+c*foot[0]+s*foot[2]
        lock.z=pos.z-s*foot[0]+c*foot[2]
        lock.yaw=heading+lead
        lock.locked=true
      }
      const dx=lock.x-pos.x, dz=lock.z-pos.z
      lock.dx=c*dx-s*dz-foot[0]
      lock.dz=s*dx+c*dz-foot[2]
      lock.twist=Math.atan2(sin(lock.yaw-heading),cos(lock.yaw-heading))
    } else {
      lock.locked=false
      blend=1-smoothstep(TOE_OFF,.96,phase)
    }
    foot[0]+=lock.dx*blend
    foot[2]+=lock.dz*blend
    return lock.twist*blend+lead*(1-blend)
  }

  private poseLegs(inp: PoseInput, sit: number, loaf: number, walk: number, turn: number,
    d: number, hip: Vec3, chest: Vec3) {
    const r = this.rig
    const { dance, reaction } = inp
    const scaledFrame = inp.morph.frame === 'adult' && r.modelKey !== 'dango'
    const dango = r.modelKey === 'dango'
    const legs = [r.fl, r.fr, r.hl, r.hr]
    const rest = sit + loaf
    const motion = reaction.roll.motion(inp.weights[1]*(1-(dance?.seat??0)),inp.morph.sleepStyle)
    const reachFloor=motion.reach+.31*motion.push*(1-motion.reach)
    const calico = r.modelKey === 'calico-cat'
    for (let i = 0; i < 4; i++) {
      const front = i < 2
      const side = i % 2 ? -1 : 1
      const [root, joint, ankle, paw] = legs[i]
      const b = 14 + 3 * i
      const reflex = reaction.pawReflex[i]
      const [step, lift, flex] = sampleStride(inp.walkPhase, i, r.legScale)
      const tuck = (front ? loaf : rest) - 0.34 * turn
      const shift = front ? sub(chest, r.chest) : sub(hip, r.pelvis)
      const foot: Vec3 = [...paw]
      const correction = calico ? (front ? -0.015 : -0.005) :
        scaledFrame ? (front ? 0.025 : -0.027) * (1 - turn) : 0
      foot[0] += correction + walk * step
      foot[1] += walk * lift
      foot[2] -= side * walk * lift * 0.17
      let pitch = walk * flex
      const knead = turn * sin(inp.time * (front ? 2.3 : 1.5) + i * PI)
      const near = side === reaction.roll.side
      const reach = turn * (near ? 1 : 0)
      if (front) {
        foot[0] += -0.016 * sit - 0.012 * loaf + 0.012 * turn + 0.027 * reach + 0.009 * knead
        foot[1] += 0.008 * loaf - 0.021 * turn + 0.026 * reach + 0.009 * knead
        foot[2] += side * ((0.029 - Math.abs(paw[2])) * sit +
          (0.024 - Math.abs(paw[2])) * loaf + turn * 0.012)
        if (dango) {
          foot[0] -= .004 * sit + .018 * (loaf-turn)
          foot[1] -= .008 * (loaf-turn) + (.026 + .011*Number(near))*turn*turn
          foot[2] -= side * (.002 * sit - .005*loaf)
          pitch += .42 * (loaf-turn) - .19*turn + .09*knead
        }
        pitch += -0.42 * loaf + 0.64 * turn - 0.76 * reach - 0.12 * knead
        if (dance) {
          const reach = i === 0 ? dance.leftPaw : dance.rightPaw
          foot[0] += (reach[0] - 0.115) * d * 0.9
          foot[1] += (reach[1] - 0.016) * d * 0.77
          foot[2] += side * (Math.abs(reach[2]) - 0.036) * d * 0.64
          pitch += reach[3] * d * 0.72
        }
      } else {
        foot[0] += 0.087 * sit + 0.061 * loaf - 0.057 * turn + 0.034 * reach + 0.008 * knead
        foot[1] += 0.002 * rest - 0.018 * turn + 0.019 * reach + 0.006 * knead
        pitch += 0.32 * turn - 0.36 * reach
        foot[2] += side * 0.009 * rest - 0.009 * turn * reaction.roll.side
        const stepOffset = (dance?.hindStep ?? 0) * side * d
        foot[0] += stepOffset * 0.012
        foot[1] += max(0, stepOffset) * 0.014
      }
      if (dango && !front) {
        foot[0] -= .007*sit - .004*loaf + .018*turn*(near ? 1 : -1)
        foot[1] -= .001*rest + .012*turn*turn
        foot[2] -= side*(.005*sit+.002*loaf)
      }
      if (dango && turn > 0) {
        // Let the supporting ankle tuck under the hip as the cat rolls.
        // Otherwise the outstretched hind paw acts as a prop, lifting the
        // shoulders and rib cage for the middle third of the roll.
        const curl = smoothstep(0, 0.34, turn) * (1 - smoothstep(0.56, 0.86, turn))
        if (!near) {
          foot[2] -= side * curl * (front ? 0.009 : 0.031)
          foot[1] += curl * (front ? .026 : .039)
        }
      }
      if (scaledFrame || dango) {
        // Rest on the shoulder, with one loose hind leg and two flexed wrists.
        const relax = turn * turn * (r.modelKey === 'dango' ? 0.53 : 1)
        foot[0] += (front ? -0.011 : near ? -0.061 : -0.014) * relax
        foot[1] -= (front ? 0.024 : 0.017) * relax
        foot[2] += side * (front ? -0.008 : near ? 0.022 : 0.009) * relax
        pitch += (front ? 0.16 : near ? -0.30 : 0.10) * relax
      }
      if (front) {
        foot[0] += (dango ? .106 : .113)*reachFloor
        foot[2] += side*(-.002)*reachFloor
        if (!dango) { foot[1]-=.008*reachFloor; pitch+=.42*reachFloor }
      }
      // In the rolling body frame the elbow trails the shoulder and
      // the flexed carpus leads the toes. A sleeping cat draws both
      // paws closer together, a playful cat alternates the upper wrist.
      const curl = dango ? smoothstep(.21,.91,turn) : 0
      const back = motion.supine
      if(curl>0) {
        const pawBeat = near ? knead*(1-back) : 0
        const target: Vec3 = front
          ? [(near ? .126 : .154)-.016*back+.006*pawBeat,
             (near ? -.029 : -.017)+.002*back-.004*pawBeat,
             side*(near ? .034 : .088-.050*back)]
          : [(near ? -.082 : -.052)+.006*back,
             (near ? -.044 : -.024)+.012*back+.003*pawBeat,
             side*(near ? .052 : .097-.054*back)]
        const flexion = front
          ? (near ? -.88 : -.70) + .065*back + .115*pawBeat
          : (near ? -.62 : -.38) - .14*back
        for(let j=0;j<3;j++) foot[j]+=(target[j]-foot[j])*curl
        pitch+=(flexion-pitch)*curl
      }
      foot[0] += (front ? -0.014 : 0.014) * reflex
      foot[1] += 0.038 * reflex
      foot[2] += side * 0.006 * reflex
      pitch -= 0.35 * reflex

      if (dango) {
        const phase=stridePhase(inp.walkPhase,i)
        const cycle=swingAmount(phase)*walk
        foot[2]+=side*((front ? .027 : .028)-Math.abs(paw[2]))*walk
        if(!front)foot[0]+=.004*walk
        foot[2]+=side*cycle*(front ? .005 : .012)
        const twist=this.plantFoot(inp,i,foot,walk)
        // During a turn a flexed carpus sweeps close to the planted
        // wrist. Give it room in swing only, leaving both locks intact.
        if(front)foot[2]+=side*.013*cycle*Math.abs(inp.turnRate)
        const pawFrame=compose(rotY(twist+side*curl*(front ? .23 : .08)),rotZ(pitch))
        if(walk>0 && pitch<0){
          const toe=.0143
          const pivot=toe*(1-cos(pitch))-paw[1]*sin(pitch)
          foot[0]+=pivot*cos(twist)
          foot[2]-=pivot*sin(twist)
          foot[1]+=toe*(-sin(pitch)+walk*sin(flex))+paw[1]*(cos(pitch)-1-walk*(cos(flex)-1))
        }
        const base=add(root,shift)
        base[1]+=(front ? .001 : .002)*(inp.transition??0)*(1-turn)
        // Fold the scapula back above tucked wrists. The longer adult
        // humerus needs headroom to clear the floor in the sphinx pose.
        if(front){
          base[0]-=.047*(loaf-turn)-.042*reachFloor
          base[1]+=.023*(loaf-turn)-.006*reachFloor
        }
        const blade=sin(TAU*(phase-.091))
        const piston=front ? .00735 : .0028
        // Unfold the hock while the toe still has purchase, then let
        // the tibia fold back as the paw clears the floor.
        // Ease through the support boundary rather than reversing at
        // toe-off. The hock lags slightly as the digits start rising.
        const push=walk*smoothstep(.525,.769,phase)*(1-smoothstep(.743,.916,phase))
        base[0]+=(front ? .013*sit : 0)+walk*(front ? .245 : .215)*step
        base[1]+=(front?0:(.0066+.006*d)*sit+.008*(loaf-turn))+piston*blade*walk-(front ? .0015*cycle : 0)
        base[2]+=side*(front?.002*loaf:.003*rest)
        this.limbPose[i]={base,foot,pawFrame,fold:(front?loaf:rest)-turn,cycle,push,curl,walking:walk>0 && inp.weights[2]>.9}
        this.solveLeg(i)
        continue
      }
      // The binding already includes the model's natural stance. Interpolate
      // an authored fold of the elbow and hock, rather than forcing a second
      // IK solution onto an almost straight limb at full extension.
      const delta = sub(foot, paw)
      const swing = delta[0] - correction - (front ? -0.016 * sit - 0.012 * loaf : 0.087 * sit + 0.061 * loaf)
      const upperAngle = (front ? -0.30 * loaf : 0.32 * rest) + 3.1 * swing
      const upper = add(root, shift)
      upper[0] += swing * 0.20
      if (scaledFrame && !front) {
        upper[0] += 0.025 * sit
        upper[2] += 0.024 * side * sit
      }
      upper[2] += side * tuck * 0.007
      upper[1] += 0.16 * delta[1] + 0.006 * tuck
      const haunch = scaledFrame && !front ? sit : 0
      this.writeBone(b, root, upper, scaleM(rotZ(upperAngle), 1 + 0.28 * haunch, 1, 1 + 0.14 * haunch))

      // Use the middle of the visible forearm/shin as pivot so the upper
      // surface meets the shoulder and the wrist stays close to its paw.
      const mid = mix(ankle, joint, 0.44)
      const lower = add(mid, mix(delta, shift, 0.32))
      lower[0] += (front ? -0.013 : -0.016) * tuck
      lower[1] += 0.26 * delta[1] - 0.010 * tuck
      lower[2] += side * (front ? 0.01 : 0.005) * tuck
      const fold = front ? 0.97 * tuck : -0.52 * tuck
      const lowerAngle = fold + 6.0 * swing + (front ? 3.2 : -2.5) * delta[1] - 0.07 * sit
      const slender = scaledFrame ? 1 - turn : 0
      if (front) lower[0] += 0.004 * slender * sit
      this.writeBone(b + 1, mid, lower, scaleM(rotZ(lowerAngle), 1 - 0.10 * slender, 1, 1 - 0.13 * slender))
      this.writeBone(b + 2, paw, foot, scaleM(rotZ(pitch), 1 - 0.07 * slender, 1, 1 - 0.12 * slender))
      if (!front) {
        const heel = add(ankle, delta)
        heel[0] -= (0.033 * sit + 0.027 * loaf - 0.022 * turn) + swing * 0.18
        heel[1] += (0.023 - ankle[1]) * tuck
        this.writeBone(26 + i - 2, ankle, heel, rotZ(0.85 * tuck + 3.2 * swing))
      }
    }
  }


  /** Rotation-minimising transport. Bone 8 starts on the transformed
   * pelvis. Each subsequent bone starts exactly at its predecessor's
   * end, bending towards the support plane without an axial counter-roll. */
  private lastTailTime = -Infinity
  private tailCarry = 0
  private sacralTail(inp: PoseInput, rest: number, walk: number, pet: number, turn: number,
    d: number, floor: number) {
    const {time,reaction,dance}=inp
    const elapsed=time-this.lastTailTime
    this.lastTailTime=time
    // Hold the low carry through a cruising turn, even as the walker
    // slightly shortens its stride. Ease back up only on approach.
    walk=smoothstep(.035,.815,walk)
    if(elapsed<0 || elapsed>.15)this.tailCarry=walk
    else this.tailCarry+=clamp(walk-this.tailCarry,-elapsed*.98,elapsed*.98)
    walk=this.tailCarry
    const tail=this.rig.tail
    const [origin,seg,tangent,goal,offset,root]=this.tailVectors
    const matrix=this.tailBasis, bend=this.tailBend
    origin.fromArray(tail[0]).applyMatrix4(this.matrices[0])
    const frame=this.tailFrame.setFromRotationMatrix(matrix.extractRotation(this.matrices[0]))
    for(let i=0;i<6;i++){
      const u=i/5
      root.fromArray(tail[i])
      seg.fromArray(tail[i+1]).sub(root)
      const len=seg.length()
      const wave=sin(1.27*time-1.55*u+.4*sin(.64*time))+.36*sin(.78*time-2.13*u)
      // Balance follows a much slower clock than the footfalls.
      const curl=sin(1.40*time-1.32*u)+.23*sin(TAU*inp.walkPhase-1.7*u)
      const wag=wave*(.13-.118*walk)
        + .19*(1-.55*walk)*reaction.tailSwish*sin(time*3.2-u)
      const beat=d*sin((dance?.beatPhase??0)*PI-1.4*u)
      if(i===0){
        // A small sagittal flexion follows the rump, including during roll.
        frame.multiply(bend.setFromAxisAngle(goal.set(0,0,1),-.043*rest+(1-rest)*(-.082+.139*walk+.034*sin(1.19*time))))
      } else {
        const az=(rest-turn)*(3.50*u-.093*sin(2*PI*u))+turn*reaction.roll.side*1.67*u+walk*.011*sin(.83*time-2.1*u)
          +u*((1-.72*rest+.27*turn)*wag+.16*(dance?.tailSwing??.8)*beat)
        // The taper needs less clearance when the cat is
        // fully asleep. Clear the ribcage only during the actual turn.
        const clearance=.0213-.0052*smoothstep(.02,.92,u)
          -.0007*smoothstep(.78,1,inp.weights[1])+.004*smoothstep(0,.35,turn)*(1-smoothstep(.61,1,turn))
        const reach=clamp((floor+clearance-origin.y)/len,-1,1)
        const falling=max(-.89*sin(PI*(.94*u)),Math.asin(reach))
        // Tangents, not positions: a low proximal sweep, steepening
        // shaft and a yielding distal hook. Transport preserves length.
        const pitchWave=sin(1.19*time-3.42*u+.16*sin(.63*time))
        const moving=.042+1.59*smoothstep(.04,1.08,u)+(.04+.121*u)*pitchWave
        const alert=.145+2.29*smoothstep(-.02,1.13,u)+.146*wave*u
        const standing=alert*(1-walk)+walk*moving+u*(.035*pet+.06*beat)
        const elevation=standing*(1-rest)+falling*rest
        const balance=.109*rest*u*u*wave+(1-rest)*(.21*(1-walk)*smoothstep(0,.52,u)*sin(1.15*time-u*1.7+.46*sin(.78*time))+walk*.271*u*curl)
        goal.set(-cos(az)*cos(elevation),sin(elevation),sin(az)*cos(elevation)+balance).normalize()
        tangent.copy(seg).normalize().applyQuaternion(frame)
        frame.premultiply(bend.setFromUnitVectors(tangent,goal)).normalize()
      }
      matrix.makeRotationFromQuaternion(frame)
      offset.copy(root).applyQuaternion(frame)
      matrix.setPosition(origin.x-offset.x,origin.y-offset.y,origin.z-offset.z)
      this.matrices[8+i].copy(matrix)
      origin.add(seg.applyQuaternion(frame))
    }
  }

  /** Curve the ringed tail from the base, keeping widths independent of length.
   * Elevation and azimuth are relative to the rear-facing horizontal. */
  private longTail(inp: PoseInput, origin: Vec3, rest: number, walk: number, pet: number, turn: number, d: number) {
    const { time, reaction, dance } = inp
    const tail = this.rig.tail
    const folded = rest - turn
    const balance = 1 - rest
    const raised = [0.52,1.01,1.42,1.66,2.02,2.76]
    const lowered = [-.66,-.94,-.5,-.06,0,.018]
    const wrap = [.83,1.48,2.10,2.68,3.12,3.56]
    const lying = [-.33,-.29,-.11,-.02,.09,.19]
    const lengths = [0.037, 0.048, 0.052, 0.056, 0.057, 0.050]
    for (let i = 0; i < 6; i++) {
      const seg = sub(tail[i + 1], tail[i])
      const size = Math.hypot(...seg)
      const a = Math.atan2(seg[1], -seg[0])
      const u = i / 5
      const wave = sin(1.53 * time - u * 1.55) + 0.33 * sin(0.89 * time - u * 2.13)
      const wag = wave * (0.13 + 0.062 * walk) + 0.19 * reaction.tailSwish * sin(time * 3.2 - u)
      const beat = d * sin((dance?.beatPhase ?? 0) * PI - u * 1.4)
      const azimuth = folded * wrap[i] + (balance + 0.28 * folded + turn) * wag * u +
        (dance?.tailSwing ?? .8) * .16 * beat * u + turn * reaction.roll.side * (.16 + .74 * u)
      let elevation = balance * (raised[i] + 0.055 * wave * u - .10 * walk) +
        folded * lowered[i] + lying[i] * turn + u * (0.035 * pet + 0.06 * beat)
      const length = lengths[i] * (1 - 0.16 * turn - 0.22 * balance)
      if (elevation < 0) {
        // Bring each resting ring up to the floor before the next is attached.
        const clearance = 0.024 + 0.002 * sin(PI * u)
        elevation = max(elevation, Math.asin(clamp((clearance - origin[1]) / length, -1, 0)))
      }
      const radius = 1.14 + 0.26 * sin(PI * u) + 0.40 * u
      const frame = compose(rotX(turn * reaction.roll.side * 2.13),
        compose(rotY(azimuth), rotZ(-elevation)))
      const m = compose(scaleM(frame, length / size, radius, radius), rotZ(a))
      this.writeBone(8 + i, tail[i], origin, m)
      origin = add(origin, applyM(m, seg))
    }
  }

  private poseTail(inp: PoseInput, rest: number, walk: number, pet: number, turn: number,
    d: number, hip: Vec3, hipM: Mat3) {
    const { time: t, dance, reaction } = inp
    const r = this.rig
    const calico = r.modelKey === 'calico-cat'
    const kitten = r.modelKey === 'realistic-kitten'
    const shiba = this.isCurledBackTail
    let origin = add(hip, applyM(hipM, sub(r.tail[0], r.pelvis)))
    if (inp.morph.frame === 'adult') {
      this.longTail(inp, origin, rest, walk, pet, turn, d)
      return
    }
    // The oscillators run at fixed frequencies. Acceleration, stopping and
    // petting modulate amplitude only, never the phase accumulated since load.
    const sweep = rest - turn
    const amplitude = (shiba ? 0.20 : 0.095) + 0.045 * walk + 0.05 * pet
    for (let i = 0; i < 6; i++) {
      const u = i / 5
      const wave = sin(t * (shiba ? 3.5 : 1.58) - u * 1.1)
      const sway = amplitude * wave + 0.036 * sin(t * 0.87 - u * 1.7) +
        reaction.tailSwish * 0.24 * sin(4.2 * t - u) +
        d * (dance?.tailSwing ?? 0) * 0.25 * sin((dance?.beatPhase ?? 0) * PI - u)
      const curl = kitten ? 2.32 * u * u * sweep : rest * (calico ? -0.18 : 0.27) * u
      const yaw = (0.35 + 0.65 * u) * sway + curl
      let pitch = -0.09 * walk - 0.04 * pet - 0.14 * d * (dance?.tailLift ?? 0)
      if (calico) pitch -= rest * (1.23 - 0.22 * u)
      else if (kitten) {
        // Sweep the tail around the resting haunch and let the end curl
        // along the floor. Release the curl before rolling onto this side.
        const folded = [0.83, 1.51, 1.90, 1.93, 1.85, 1.72]
        pitch += sweep * folded[i] + turn * (1.27 + 0.2 * u)
      }
      else if (r.modelKey === 'tuxedo-cat') pitch -= 0.48 * rest
      else if (r.modelKey === 'british-shorthair-cat') pitch -= 0.31 * rest
      else pitch += 0.14 * rest
      pitch += 0.048 * u * sin(t * 1.24 - u * 1.85)
      // Roll the loose end back towards the floor, without changing sides
      // at a threshold or choosing an arbitrary axis near a 180° bend.
      const unroll = turn * reaction.roll.side * (calico ? 1.96 : 0.92)
      const m = shiba ? compose(hipM, rotY(sway * 0.55)) :
        compose(rotX(unroll), compose(rotY(yaw), rotZ(pitch)))
      this.writeBone(8 + i, r.tail[i], origin, m)
      origin = add(origin, applyM(m, sub(r.tail[i + 1], r.tail[i])))
    }
  }
}
