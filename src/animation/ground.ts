import * as THREE from 'three'
import type { Ruirui } from '../pet/ruiruiModel'

// Local quaternion interpolation can move a paw below the segment joining
// two grounded poses. Resolve inequalities on the actual linear-blend surface.
export class Ground {
  private readonly rise: Float32Array
  private readonly parent: number[]
  private readonly weights: Float32Array
  private readonly delta=new THREE.Vector3()
  private readonly rotation=new THREE.Quaternion()
  constructor(private readonly cat:Ruirui) {
    const {skeleton,geometry}=cat.coat
    this.rise=new Float32Array(skeleton.bones.length)
    this.parent=skeleton.bones.map(b=>skeleton.bones.indexOf(b.parent as THREE.Bone))
    const src=geometry.getAttribute('skinWeight').array
    this.weights=Float32Array.from(src,w=>w/65535)
  }
  solve(restore:(()=>void)[]){
    const {skeleton,geometry,morphTargetInfluences:amounts}=this.cat.coat
    skeleton.update()
    const pos=geometry.getAttribute('position').array
    const idx=geometry.getAttribute('skinIndex').array
    const w=this.weights,m=skeleton.boneMatrices!,lift=this.rise
    const keys=geometry.morphAttributes.position!
    let low=1
    lift.fill(0)
    for(let j=0,i=0;i<pos.length;i+=3,j+=4){
      let x=pos[i],y=pos[i+1],z=pos[i+2]
      if(y>.22)for(let k=0;k<4;k++){
        const a=amounts![k]
        if(!a)continue
        const d=keys[k].array
        x+=d[i]*a;y+=d[i+1]*a;z+=d[i+2]*a
      }
      let h=0
      for(let k=j;k<j+4;k++){
        const a=idx[k]*16
        h+=(x*m[a+1]+y*m[a+5]+z*m[a+9]+m[a+13])*w[k]
      }
      low=Math.min(low,h)
      if(h<0){
        for(let k=j;k<j+4;k++)if(w[k]>0){
          const b=idx[k]
          lift[b]=Math.max(lift[b],.000001-h)
        }
      }
    }
    if(low>=0 && low<.00025)return
    // Convert the vertical corrections back to each parent's local frame.
    // Only the affected joints move, so the opposite planted leg stays fixed.
    skeleton.bones.forEach((b,i)=>{
      const parent=this.parent[i]
      const dy=lift[i]-(parent<0?Math.max(0,low):lift[parent])
      if(Math.abs(dy)<1e-8)return
      const p=b.position.clone()
      restore.push(()=>b.position.copy(p))
      b.parent!.getWorldQuaternion(this.rotation).invert()
      b.position.add(this.delta.set(0,dy,0).applyQuaternion(this.rotation))
    })
    this.cat.root.updateMatrixWorld(true)
  }
}
