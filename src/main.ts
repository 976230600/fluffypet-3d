import * as THREE from 'three'
import './style.css'
import { ui, el } from './i18n'
import { CozySunRoom } from './scene/room'
import { OrbitCameraController } from './scene/cameraController'
import { SoundEngine } from './audio/soundEngine'
import { captureStagePhoto, downloadCanvasPng } from './studio/screenshot'
import { loadRuirui } from './pet/ruiruiModel'
import { VelvetFur } from './pet/velvetFur'
import { RuiruiController } from './animation/ruiruiController'

const canvas=el('stage') as HTMLCanvasElement
let controller:RuiruiController
const controls=ui(p=>controller?.choose(p))
const sound=new SoundEngine()
const scene=new THREE.Scene()
const camera=new THREE.PerspectiveCamera(33,1,.009,12)
const orbit=new OrbitCameraController()
let lastHeart=0
function heart(x:number,y:number){
  if(performance.now()-lastHeart<180)return
  lastHeart=performance.now()
  const h=document.createElement('span');h.className='heart';h.textContent='♥'
  h.style.left=x+'px';h.style.top=y+'px';el('effects').append(h)
  h.onanimationend=()=>h.remove()
}
async function launch(){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
  const lowPower=matchMedia('(pointer:coarse)').matches||navigator.hardwareConcurrency<5
  const room=new CozySunRoom(scene)
  const cat=await loadRuirui(p=>document.querySelector('progress')!.value=p*.93)
  controller=new RuiruiController(cat)
  const c=controller
  c.onPose=controls.set
  const fur=new VelvetFur(cat,lowPower)
  scene.add(c.motion)
  function resize(){
    renderer.setPixelRatio(Math.min(devicePixelRatio,lowPower?1.4:1.65,Math.sqrt(2304000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight
    camera.fov=innerHeight<500?38:33
    camera.updateProjectionMatrix()
  }
  resize();addEventListener('resize',resize)
  const pointer=new THREE.Vector2(),cast=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0)
  function aim(e:PointerEvent){
    pointer.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2)
    c.pointer.copy(pointer)
    cast.setFromCamera(pointer,camera)
  }
  const touches=new Map<number,THREE.Vector2>()
  let pet=false,dist=0,pinch=0,petAt=0
  const span=()=>{const [a,b]=Array.from(touches.values());return a.distanceTo(b)}
  canvas.onpointerdown=e=>{
    aim(e);canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,new THREE.Vector2(e.clientX,e.clientY))
    if(touches.size>=2){pet=false;c.petting=false;pinch=span();dist=100;return}
    dist=0;pet=!!cast.intersectObject(cat.coat,false).length
    if(pet)sound.setPurrLevel(.025)
  }
  canvas.onpointermove=e=>{
    aim(e)
    const last=touches.get(e.pointerId)
    if(!last)return
    const dx=e.clientX-last.x,dy=e.clientY-last.y
    last.set(e.clientX,e.clientY);dist+=Math.hypot(dx,dy)
    if(touches.size>1){
      const d=span();if(pinch>5 && d>5)orbit.zoomBy(d/pinch);pinch=d;return
    }
    if(pet && dist>5){
      c.petting=true;petAt=performance.now();heart(e.clientX,e.clientY-12)
    }else if(!pet)orbit.orbit(dx*.007,dy*.006)
  }
  function release(e:PointerEvent){
    if(!touches.delete(e.pointerId))return
    c.petting=false
    if(dist<6 && e.type==='pointerup'){
      if(pet){sound.playMeow(.91+Math.random()*.08);c.meow();heart(e.clientX,e.clientY)}
      else if(c.pose==='Walk'){
        aim(e);const pt=cast.ray.intersectPlane(plane,new THREE.Vector3())
        if(pt){c.walkTo(pt);room.triggerFloorRipple(pt.x,pt.z)}
      }
    }
    pet=false
  }
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release
  canvas.onpointerleave=()=>c.pointer.set(0,0)
  canvas.onwheel=e=>{e.preventDefault();orbit.zoomBy(Math.exp(-e.deltaY*.0012))}
  el('reset').onclick=()=>orbit.reset()
  el('audio').setAttribute('aria-pressed','true')
  el('audio').onclick=()=>{sound.setSfxEnabled(!sound.sfxEnabled);el('audio').setAttribute('aria-pressed',String(sound.sfxEnabled))}
  el('photo').onclick=async()=>{
    renderer.render(scene,camera)
    const photo=captureStagePhoto(canvas,'睿睿')
    await downloadCanvasPng(photo.cleanCanvas,'Ruirui-'+Date.now()+'.png')
  }
  const shadows=['Pelvis','Spine2','Chest','Head','Tail1','Tail2','Tail3','Tail4','Tail5','Tail6','Tail7']
  const paws=['FrontPaw_L','FrontPaw_R','HindPaw_L','HindPaw_R']
  const pawWorld=paws.map(()=>new THREE.Vector4())
  const v=new THREE.Vector3()
  let time=0
  function draw(dt:number){
    time+=dt
    c.motion.updateMatrixWorld(true)
    cat.coat.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(0,.18,0),.61)
    shadows.forEach((k,i)=>{
      cat.bones[k].getWorldPosition(v)
      room.setBodyShadow(i,v,i<3?.092:i===3?.065:.024)
    })
    paws.forEach((k,i)=>{
      v.set(0,-.003,.011);cat.bones[k].localToWorld(v)
      pawWorld[i].set(v.x,v.y,v.z,Math.exp(-Math.max(v.y-.024,0)*30))
    })
    room.update(dt,time,c.motion.position,c.motion.rotation.y,c.fades.sit,pawWorld)
    fur.stroke.value=c.affection
    renderer.render(scene,camera)
  }
  let last=performance.now()
  const debug={paused:false,c,cat,orbit,draw,renderer,camera,room,fur,step}
  function step(dt:number){
    c.update(dt);orbit.update(camera,dt,c);draw(dt)
  }
  if(import.meta.env.DEV)Object.assign(window,{studio:debug})
  function tick(ms:number){
    const dt=Math.min(.08,Math.max(.0001,(ms-last)/1000));last=ms
    if(!debug.paused){
      if(c.petting && performance.now()-petAt>620)c.petting=false
      sound.setPurrLevel(c.petting?1:0)
      step(dt);fur.adapt(dt)
    }
    requestAnimationFrame(tick)
  }
  c.update(0);orbit.update(camera,1,c)
  draw(0)
  document.querySelector('progress')!.value=1
  el('boot').classList.add('ready')
  requestAnimationFrame(tick)
}
launch().catch(error=>{console.error(error);controls.error()})
