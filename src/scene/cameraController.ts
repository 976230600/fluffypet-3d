import * as THREE from 'three'
import type { RuiruiController } from '../animation/ruiruiController'

export class OrbitCameraController {
  yaw=.32; targetYaw=.32
  tilt=.205; targetTilt=.205
  zoom=1;targetZoom=1
  focus=new THREE.Vector3(0,.18,.035)
  orbit(x:number,y:number){
    this.targetYaw-=x
    this.targetTilt=THREE.MathUtils.clamp(this.targetTilt+y,.06,1.39)
  }
  zoomBy(f:number){this.targetZoom=THREE.MathUtils.clamp(this.targetZoom*f,.69,3.8)}
  reset(){this.targetYaw=.32;this.targetTilt=.205;this.targetZoom=1}
  update(camera:THREE.PerspectiveCamera,dt:number,c:RuiruiController){
    const {motion,fades:b}=c
    const f=1-Math.exp(-dt*11)
    this.yaw+=Math.atan2(Math.sin(this.targetYaw-this.yaw),Math.cos(this.targetYaw-this.yaw))*f
    this.tilt+=(Math.min(1.45,this.targetTilt+.29*b.loaf+.49*b.sleep+.22*b.roll)-this.tilt)*f
    this.zoom+=(this.targetZoom-this.zoom)*f
    const h=.15-.069*b.loaf-.072*b.sleep-.044*b.roll-.012*b.play
    const pos=new THREE.Vector3(0,h,.026*b.sit+.022*b.sleep)
    motion.localToWorld(pos)
    const head=c.cat.bones.Head.getWorldPosition(new THREE.Vector3())
    pos.lerp(head,THREE.MathUtils.smoothstep(this.zoom,1,2.7))
    this.focus.lerp(pos,1-Math.exp(-10*dt))
    const width=.46+.17*Math.abs(Math.sin(this.yaw-motion.rotation.y))+.095*(b.walk+b.roll)-.06*b.sit
    const fullHeight=Math.max(.676+.065*b.play+.04*b.walk,width/camera.aspect)
    const radius=fullHeight/(2*this.zoom*Math.tan(camera.fov*Math.PI/360))
    this.place(camera,this.focus,this.yaw,this.tilt,radius)
  }
  place(camera:THREE.PerspectiveCamera,p:THREE.Vector3,yaw:number,tilt:number,radius:number){
    camera.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt)).multiplyScalar(radius).add(p)
    camera.lookAt(p);camera.updateMatrixWorld()
  }
}
