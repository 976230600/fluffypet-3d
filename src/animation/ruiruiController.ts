import { Ground } from './ground'
import { Plant } from './plant'
import * as THREE from 'three'
import type { Clip, Pose } from '../types'
import type { Ruirui } from '../pet/ruiruiModel'

const ease=(x:number)=>THREE.MathUtils.smoothstep(x,0,1)
const clamp=THREE.MathUtils.clamp
export class RuiruiController {
  mixer:THREE.AnimationMixer
  pose:Pose='SitIdle'
  current:Clip='SitIdle'
  private primary:THREE.AnimationAction
  private transition?:{from:THREE.AnimationAction,to:THREE.AnimationAction,t:number,duration:number}
  private queue?:Clip
  private nextBlink=3.5
  private blinkTime=-1
  private earTime=0
  private earSide='Ear_L'
  private nextEar=2
  private petTime=0
  private petLevel=0
  private meowTime=0
  private walkingSpeed=0
  private headingRate=0
  private target?:THREE.Vector3
  private plant=new Plant()
  private ground:Ground
  private gaze=new THREE.Vector2()
  private restore: (()=>void)[]=[]
  readonly pointer=new THREE.Vector2()
  readonly motion=new THREE.Group()
  readonly fades={loaf:0,sleep:0,sit:1,roll:0,play:0,walk:0}
  petting=false
  onPose?:(p:Pose)=>void
  get affection(){return this.petLevel}
  constructor(public cat:Ruirui) {
    this.motion.add(cat.root)
    this.ground=new Ground(cat)
    this.mixer=new THREE.AnimationMixer(cat.root)
    this.primary=this.mixer.clipAction(cat.clips.SitIdle).play()
    this.mixer.update(0)
  }
  choose(pose:Pose){
    this.pose=pose;this.onPose?.(pose)
    this.meowTime=0;this.target=undefined;this.petTime=0
    this.change(pose)
  }
  private change(id:Clip) {
    if(this.transition){this.queue=id;return}
    if(id===this.current)return
    this.current=id
    const from=this.primary,to=this.mixer.clipAction(this.cat.clips[id])
    const dt=id==='PetRoll'?.58:.5
    to.reset().setLoop(id==='Meow'?THREE.LoopOnce:THREE.LoopRepeat,id==='Meow'?1:Infinity)
    to.clampWhenFinished=id==='Meow'
    to.enabled=true
    to.setEffectiveTimeScale(1).setEffectiveWeight(1).play()
    from.crossFadeTo(to,dt,false)
    this.transition={from,to,duration:dt,t:0}
    this.primary=to
  }
  walkTo(point:THREE.Vector3){
    this.target=point.clone().setY(0).clampLength(0,1.32)
    this.change('Walk')
  }
  meow(){
    this.meowTime=1.05
    this.change('Meow')
  }
  private clearOffsets(){
    for(let i=this.restore.length-1;i>=0;i--)this.restore[i]()
    this.restore.length=0
  }
  private life(dt:number){
    const {bones,faces}=this.cat
    const active=1-Math.max(this.fades.roll,this.fades.sleep)
    const angle=1-Math.exp(-dt*4.5)
    this.gaze.lerp(this.pointer,angle)
    this.nextEar-=dt;this.nextBlink-=dt
    if(this.nextEar<=0){
      this.earSide=Math.random()<.5?'Ear_L':'Ear_R'
      this.earTime=.31;this.nextEar=1.7+Math.random()*4.5
    }
    if(this.nextBlink<=0){
      this.blinkTime=0;this.nextBlink=2.8+Math.random()*3
    }
    this.earTime=Math.max(0,this.earTime-dt)
    let blink=0
    if(this.blinkTime>=0){
      const b=this.blinkTime+=dt
      blink=ease(b/.092)*ease((.316-b)/.168)
      if(b>.32)this.blinkTime=-1
    }
    for(const name of ['Head','Neck2',this.earSide]){
      const bone=bones[name],q=bone.quaternion.clone()
      this.restore.push(()=>bone.quaternion.copy(q))
      if(name===this.earSide)bone.rotateZ((name==='Ear_L'?-1:1)*Math.sin(Math.PI*this.earTime/.31)*.12*active)
      else{
        const a=(name==='Head'?.155:.06)*active
        bone.rotateY(a*this.gaze.x)
        bone.rotateX(-a*.62*this.gaze.y)
      }
    }
    for(const o of faces){
      const a=o.morphTargetInfluences!,saved=a.slice()
      this.restore.push(()=>{for(let j=0;j<4;j++)a[j]=saved[j]})
      a[0]=Math.max(a[0],blink)
      a[1]=Math.min(1-a[0],Math.max(a[1],.69*this.petLevel))
      a[3]=Math.max(a[3],this.petLevel*.41)
    }
  }
  private travel(dt:number){
    const root=this.motion
    const walk=this.mixer.clipAction(this.cat.clips.Walk)
    const speed=this.cat.stride/this.cat.clips.Walk.duration
    const strength=walk.isRunning()?walk.getEffectiveWeight():0
    this.walkingSpeed=strength*speed
    if(this.walkingSpeed<.0001)return
    const position=root.position
    let turn=.43
    if(this.target || position.length()>1.08){
      const x=(this.target?.x??0)-position.x,z=(this.target?.z??0)-position.z
      if(this.target && Math.hypot(x,z)<.064){
        this.target=undefined;this.change('StandIdle')
      }
      const a=Math.atan2(x,z)-root.rotation.y
      turn=clamp(Math.atan2(Math.sin(a),Math.cos(a))*4,-1.45,1.45)
    }
    this.headingRate=THREE.MathUtils.damp(this.headingRate,turn,9,dt)
    this.walkingSpeed*=1-.85*THREE.MathUtils.smoothstep(Math.abs(this.headingRate),.71,1.38)
    root.rotation.y+=this.headingRate*dt*strength
    root.translateZ(dt*this.walkingSpeed)
    this.cat.root.rotation.z=THREE.MathUtils.damp(this.cat.root.rotation.z,-.013*this.headingRate*strength,6,dt)
  }
  update(dt:number){
    this.clearOffsets()
    this.petLevel=THREE.MathUtils.damp(this.petLevel,this.petting?1:0,this.petting?7:3.7,dt)
    this.petTime=this.petting?this.petTime+dt:0
    if(this.meowTime>0){
      this.meowTime-=dt
      if(this.meowTime<=0)this.change(this.pose)
    }else if(this.petTime>1.08 && this.current!=='PetRoll')this.change('PetRoll')
    else if(this.current==='PetRoll' && !this.petting && this.primary.time>3.24)this.change(this.pose)
    const fade=this.transition
    if(fade){
      const f=ease((fade.t+=dt)/fade.duration)
      // Three's default fade is linear. Apply eased weights to the same pair of tracks.
      fade.to.setEffectiveWeight(f)
      fade.from.setEffectiveWeight(1-f)
      if(f>=1){
        fade.from.stop();this.transition=undefined
        const next=this.queue;this.queue=undefined;if(next)this.change(next)
      }
    }
    this.mixer.update(dt);this.travel(dt)
    if(this.walkingSpeed===0)this.cat.root.rotation.z*=Math.exp(-9*dt)
    const blend=this.fades
    for(const [key,id] of Object.entries({loaf:'Loaf',sleep:'SleepCurl',sit:'SitIdle',roll:'PetRoll',play:'Playful',walk:'Walk'})){
      const a=this.mixer.clipAction(this.cat.clips[id as Clip])
      blend[key as keyof typeof blend]=a.isRunning()?a.getEffectiveWeight():0
    }
    this.life(dt)
    this.plant.apply(this.cat,this.mixer.clipAction(this.cat.clips.Walk).time/this.cat.clips.Walk.duration,blend.walk,this.restore)
    this.motion.updateMatrixWorld(true)
    this.ground.solve(this.restore)
  }
  // Frame-accurate sampling is also used when seeking a pose in the studio.
  seek(clip:Clip,time:number){
    this.clearOffsets();this.plant.clear();this.transition=undefined;this.queue=undefined
    this.mixer.stopAllAction()
    this.motion.position.set(0,0,0);this.motion.rotation.set(0,0,0);this.cat.root.rotation.set(0,0,0)
    this.current=clip;this.primary=this.mixer.clipAction(this.cat.clips[clip])
    this.primary.reset().setEffectiveWeight(1).play()
    this.primary.time=time;this.mixer.update(0)
    this.motion.updateMatrixWorld(true)
  }
}
