import { Color, Matrix4, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { PRESET_PETS } from '../src/pet/presets'
import { loadGlbPetSurface } from '../src/pet/glbCatLoader'
import { PetFurSystem } from '../src/pet/furSystem'
import { BONE_COUNT } from '../src/pet/skeleton'

async function measure() {
  const preset = PRESET_PETS[0]
  const s = await loadGlbPetSurface('dango',preset.morph)
  const fur = new PetFurSystem(s,null,preset.morph)
  const renderer = new WebGLRenderer({preserveDrawingBuffer:true})
  const scene = new Scene()
  scene.add(fur.group)
  fur.furMesh.visible = false
  const gl = renderer.getContext()
  const cam = new OrthographicCamera(-.06,.06,.025,-.025,.01,1)
  const y=s.face.eyeL[1]
  cam.position.set(.5,y,0)
  cam.lookAt(.2,y,0)
  renderer.setSize(480,200)
  const bind=Array.from({length:BONE_COUNT},()=>new Matrix4())
  fur.update(0,bind,[],0,0)
  const sample = intensity=>{
    const lamp=new Color(intensity,intensity,intensity)
    fur.setLighting(new Vector3(.9,.3,.1).normalize(),lamp,lamp,lamp)
    renderer.render(scene,cam)
    const px=new Uint8Array(12*14*4)
    return [s.face.eyeL,s.face.eyeR].map(eye=>{
      // Both strips are inside the iris but outside the dilated pupil.
      gl.readPixels(Math.round(240-eye[2]*4000)+24,93,12,14,gl.RGBA,gl.UNSIGNED_BYTE,px)
      return Math.max(...px.filter((_,i)=>i%4!==3))
    })
  }
  const u=fur.undercoatMat.uniforms
  const lit=sample(1)
  // At mid-height avoid the upper reflection and the limbal ring.
  // The drop in green measures the dark pupil after corneal refraction.
  const width=Math.round(s.face.eyeShapeL[0]*8000)
  const pupil=[s.face.eyeL,s.face.eyeR].map(eye=>{
    const strip=new Uint8Array(width*4)
    gl.readPixels(Math.round(240-eye[2]*4000-width/2),98,width,1,gl.RGBA,gl.UNSIGNED_BYTE,strip)
    const mid=Math.floor(width/2)
    let a=mid,b=mid
    while(a>0 && strip[(a-1)*4+1]<95)a--
    while(b<width && strip[b*4+1]<95)b++
    return (b-a)/width
  })
  const values=[lit,sample(0),pupil,u.uPupilWidth.value]
  fur.update(0,bind,[],0,1)
  values.push(u.uPupilWidth.value)
  const bright=new Color(1.5,1.5,1.5)
  fur.setLighting(new Vector3(1,0,0),bright,bright,bright)
  fur.update(0,bind,[],0,0)
  values.push(u.uPupilWidth.value)
  values.push([s.baseColorTex,s.normalTex,s.roughnessTex].map(tex=>[tex.image.width,tex.image.height]))
  // A closed lid must occlude the eyes even with extreme pupil colours.
  // Compare pixels with and without the entire optical assembly.
  const assembly=fur.group.children.find(o=>o.children.some(c=>c.name==='EyeL'))
  for(const joy of [0,1]){
    fur.update(0,bind,[],1,joy)
    const read=visible=>{
      assembly.visible=visible
      renderer.render(scene,cam)
      const data=new Uint8Array(392*90*4)
      gl.readPixels(44,55,392,90,gl.RGBA,gl.UNSIGNED_BYTE,data)
      return data
    }
    let leaks=0
    for(const angle of [0,.78,-.78,1.23]){
      cam.position.set(.2+.3*Math.cos(angle),y,.3*Math.sin(angle))
      cam.lookAt(.2,y,0)
      const yes=read(true),no=read(false)
      leaks+=yes.filter((v,i)=>Math.abs(v-no[i])>5).length
    }
    values.push(leaks)
  }
  fur.dispose()
  renderer.dispose()
  return values
}
try { document.querySelector('output').textContent=JSON.stringify(await measure()) }
catch (err) { document.querySelector('output').textContent=String(err) }
if(location.search==='?report')await fetch('/__measured',{method:'POST',body:document.querySelector('output').textContent})
