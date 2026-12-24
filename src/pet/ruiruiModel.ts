import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Clip } from '../types'

export const clipNames: Clip[] = ['SitIdle','StandIdle','Walk','Loaf','SleepCurl','PetRoll','Playful','Meow']

// Only the moving highlight is rendered. The underlying iris and lids are on the scan.
function cornealFilm() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      varying vec3 N, V;
      void main(){
        #include <begin_vertex>
        #include <morphtarget_vertex>
        vec4 p=modelViewMatrix*vec4(transformed,1.);
        N=normalMatrix*normal;
        V=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 N,V;
      void main(){
        vec3 r=reflect(-normalize(V),normalize(N));
        vec3 sun=normalize(mat3(viewMatrix)*vec3(-.32,.62,1.04));
        vec3 fill=normalize(mat3(viewMatrix)*vec3(.75,.62,.8));
        float spot=pow(max(dot(r,sun),0.),295.);
        float bounce=pow(max(dot(r,fill),0.),440.);
        gl_FragColor=vec4(1.,.98,.9,1.0*spot+.46*bounce);
      }`
  })
}

export async function loadRuirui(progress:(value:number)=>void) {
  const url = import.meta.env.BASE_URL + 'models/ruirui.glb'
  const gltf = await new GLTFLoader().loadAsync(url,e=>progress(e.total ? e.loaded/e.total : 0.4))
  const root=gltf.scene
  const coat=root.getObjectByName('Coat') as THREE.SkinnedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
  if(!coat?.isSkinnedMesh || !coat.morphTargetDictionary) throw new Error('Missing Ruirui surface')
  const bones=Object.fromEntries(coat.skeleton.bones.map(b=>[b.name,b])) as Record<string,THREE.Bone>
  const clips=Object.fromEntries(gltf.animations.map(c=>[c.name,c])) as Record<Clip,THREE.AnimationClip>
  if(clipNames.some(k=>!clips[k])) throw new Error('Incomplete animation library')
  const walk=gltf.parser.json.animations.find((a:{name:string})=>a.name==='Walk')
  const stride:number=walk.extras.strideMeters
  coat.material.roughness=1
  coat.material.map!.anisotropy=8
  coat.material.normalScale.setScalar(.66)
  const faces:THREE.Mesh[]=[]
  root.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh))return
    obj.frustumCulled=false
    if(obj.morphTargetInfluences)faces.push(obj)
    if(obj.name.startsWith('Cornea'))obj.material=cornealFilm()
    if(obj.name==='Whiskers'){
      obj.material=new THREE.MeshBasicMaterial({color:0xfff9ea,transparent:true,opacity:.60,depthWrite:false})
    }
  })
  return {root,coat,bones,faces,clips,stride,stance:Number(walk.extras.stance),morphTargetDictionary:coat.morphTargetDictionary}
}
export type Ruirui = Awaited<ReturnType<typeof loadRuirui>>
