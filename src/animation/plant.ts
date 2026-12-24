import * as THREE from 'three'
import type { Ruirui } from '../pet/ruiruiModel'

const steps = [
  ['HindPaw_L', 'Hock_L', 0], ['FrontPaw_L', 'Wrist_L', .25],
  ['HindPaw_R', 'Hock_R', .5], ['FrontPaw_R', 'Wrist_R', .75]
] as const

// The baked clip cancels linear travel. While turning, keep the contact frame fixed
// in world space and distribute the remaining lateral displacement up the ankle.
export class Plant {
  private state = steps.map(()=>({
    point:new THREE.Vector3(),rotation:new THREE.Quaternion(), planted:false, last:1,
    correction:new THREE.Vector3(), turn:new THREE.Quaternion()
  }))
  clear(){for(const s of this.state){s.planted=false;s.correction.setScalar(0);s.turn.identity()}}
  apply(cat:Ruirui,phase:number,strength:number,restore:(()=>void)[]){
    if(strength<.985){this.clear();return}
    steps.forEach(([foot,ankle,start],i)=>{
      const bone=cat.bones[foot], parent=cat.bones[ankle]
      const t=(phase-start+1)%1, s=this.state[i],support=cat.stance
      const p=bone.getWorldPosition(new THREE.Vector3()),q=bone.getWorldQuaternion(new THREE.Quaternion())
      if(t<=support){
        if(!s.planted || t<s.last){
          s.point.copy(p);s.point.y=i%2?.022:.024
          s.rotation.copy(q);s.rotation.x=s.rotation.z=0;s.rotation.normalize()
        }
        s.correction.copy(s.point).sub(p).clampLength(0,.064)
        s.turn.copy(s.rotation).multiply(q.clone().invert())
        s.planted=true
      }else s.planted=false
      s.last=t
      const f=1-THREE.MathUtils.smoothstep(t,support,1)
      const delta=s.correction.clone().multiplyScalar(f)
      const before=bone.position.clone(),rot=bone.quaternion.clone(),joint=parent.position.clone()
      restore.push(()=>{bone.position.copy(before);bone.quaternion.copy(rot);parent.position.copy(joint)})
      const inv=parent.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()
      parent.position.addScaledVector(delta.clone().applyQuaternion(inv),.52)
      const parentInv=parent.getWorldQuaternion(new THREE.Quaternion()).invert()
      bone.position.addScaledVector(delta.applyQuaternion(parentInv),.48)
      bone.quaternion.copy(parentInv).multiply(new THREE.Quaternion().slerp(s.turn,f)).multiply(q)
    })
  }
}
