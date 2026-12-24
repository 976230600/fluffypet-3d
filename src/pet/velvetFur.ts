import * as THREE from 'three'
import type { Ruirui } from './ruiruiModel'

function lengthMask(g:THREE.BufferGeometry){
  const pos=g.getAttribute('position')
  const a=new Float32Array(pos.count)
  const S=THREE.MathUtils.smoothstep
  for(let i=0;i<pos.count;i++){
    const x=Math.abs(pos.getX(i))*1000, y=pos.getY(i)*1000,z=pos.getZ(i)*1000
    const face=S(y,220,272)*S(z,180,239)
    const eye=Math.hypot((x-23)/13,(y-311.85-.30*(x-23))/10)
    const nose=Math.hypot(x/11,(y-291)/9)
    const muzzle=(1-S(x,18,54))*S(z,218,255)
    let mm=5.6+.65*Math.sin(x*.052+y*.022)
    mm=THREE.MathUtils.lerp(mm,.94,muzzle*face)
    mm*=1-face*(1-S(Math.min(eye,nose),1.12,1.62))
    mm*=1-S(y,336,356)*S(z,151,208)
    mm*=S(y,10,37)
    a[i]=mm*.001
  }
  return new THREE.BufferAttribute(a,1)
}

export class VelvetFur {
  layers:THREE.SkinnedMesh[]=[]
  count=0
  stroke={value:0}
  private budget=0
  private elapsed=0
  private frames=0
  constructor(cat:Ruirui,lowPower:boolean) {
    const {geometry,material,skeleton,bindMatrix}=cat.coat
    geometry.setAttribute('furLength',lengthMask(geometry))
    const limit=lowPower?6:12
    for(let i=0;i<limit;i++){
      const depth=(i+.65)/limit
      const shell=new THREE.MeshLambertMaterial({map:material.map,transparent:true,depthWrite:false})
      shell.onBeforeCompile=shader=>{
        shader.uniforms.uLayer={value:depth}
        shader.uniforms.uStroke=this.stroke
        shader.vertexShader='attribute float furLength; uniform float uLayer; varying float vVelvet;\n'+shader.vertexShader
        shader.vertexShader=shader.vertexShader.replace('#include <skinning_vertex>',`
          transformed += normal * furLength * uLayer;
          transformed.y -= furLength * .19*uLayer*uLayer;
          vVelvet=furLength;
          #include <skinning_vertex>
        `)
        shader.fragmentShader='uniform float uLayer, uStroke; varying float vVelvet;\n'+shader.fragmentShader
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          if (vVelvet < .0001) discard;
          vec2 fibre = vMapUv * vec2(2080.,1850.) + vec2(.15,-.26)*uLayer;
          vec3 h = fract(vec3(floor(fibre).xyx)*vec3(.1031,.103,.0973));
          h += dot(h,h.yzx+33.33);
          float seed=fract((h.x+h.y)*h.z);
          float radius=(.49-.145*uLayer)*(.51+.69*seed);
          float density=1.-smoothstep(radius-.12,radius+.04,length(fract(fibre)-.5));
          if(density<.03)discard;
          diffuseColor.a*=density*(.39-.27*uLayer);
          #include <map_fragment>
        `).replace('#include <opaque_fragment>',`
          float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
          outgoingLight+=vec3(1.,.94,.79)*rim*(.11+uStroke*.17);
          #include <opaque_fragment>
        `)
      }
      const layer=new THREE.SkinnedMesh(geometry,shell)
      layer.name='Velvet '+(i+1)
      layer.bind(skeleton,bindMatrix)
      layer.morphTargetInfluences=cat.coat.morphTargetInfluences
      layer.morphTargetDictionary=cat.coat.morphTargetDictionary
      layer.frustumCulled=false
      layer.renderOrder=1+i
      cat.coat.parent!.add(layer)
      this.layers.push(layer)
    }
    this.setCount(limit)
  }
  setCount(n:number){
    this.count=Math.min(n,this.layers.length)
    this.layers.forEach((obj,i)=>obj.visible=Math.floor((i+1)*this.count/this.layers.length)>Math.floor(i*this.count/this.layers.length))
  }
  adapt(dt:number){
    if(dt>.16)return
    this.elapsed+=dt;this.frames++
    if(this.elapsed<2)return
    const fps=this.frames/this.elapsed
    this.budget=fps<40?Math.min(-1,this.budget-1):fps>57?Math.max(1,this.budget+1):0
    if(this.budget<=-2 && this.count>4)this.setCount(this.count-2)
    if(this.budget>=3 && this.count<this.layers.length)this.setCount(this.count+2)
    this.frames=this.elapsed=0
  }
}
