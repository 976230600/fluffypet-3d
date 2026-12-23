import * as THREE from 'three'
import type { GlbPetSurfaceData } from './glbCatLoader'

// The surface seam, corneal pole and pupil all use the frame exported by
// orbits.py. A gaze change rotates the entire optic about the ball centre.
// The centre relaxes more than the temporal end of the upper lid.
// Use the same excursion for the moving skin and its cast shadow.
export const upperLidGLSL = `
float upperTravel(float amount,float lateral) {
  float t=clamp(lateral/.006,0.,1.);
  float wing=t*t*t*(10.+t*(6.*t-15.));
  return amount*(1.-.68*wing*(1.-smoothstep(.079,.224,amount)));
}
`

const vertex = `
uniform float uSide, uOrbitAngle;
uniform vec3 uPole;
varying vec3 vOptic, vView, vAxis, vWorld;
void main(){
  float c=cos(uOrbitAngle), s=sin(uOrbitAngle)*uSide;
  mat3 basis=mat3(vec3(-s,0.,c),vec3(0.,1.,0.),vec3(c,0.,s));
  vec4 p=modelMatrix*vec4(position,1.);
  vWorld=p.xyz;
  vOptic=(position-uPole)*basis;
  mat3 frame=mat3(modelMatrix)*basis;
  vAxis=frame[2];
  vView=(cameraPosition-p.xyz)*frame;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`
const fragment = `
${upperLidGLSL}
uniform float uSide,uPupilWidth,uBlink,uHappySquint,uCorneaDepth,uGlobe,uIris,uUpperLidDrop;
uniform vec3 uEyeColor,uSunColor,uSkyColor,uGroundColor,uSunDir;
varying vec3 vOptic,vView,vAxis,vWorld;
void main(){
  vec3 V=normalize(vView);
  vec3 n=normalize(vOptic+vec3(0.,0.,uGlobe));
  vec2 q=vOptic.xy;
  vec3 spec=vec3(0.);
  float alpha=1.;
#ifdef DOME
  // Snell refraction at the clear shell, intersecting the recessed
  // pigment bowl. Correct the intersection once for the bowl curvature.
  vec3 ray=refract(-V,n,1./1.376);
  float travel=max(0.,uCorneaDepth+vOptic.z)/max(.16,-ray.z);
  q+=travel*ray.xy;
  q-=.00044*clamp(dot(q,q)/(uIris*uIris),0.,1.)*ray.xy/max(.16,-ray.z);
  vec3 R=reflect(-V,n);
  vec2 pane=R.xy-vec2(.274,.385);
  float glass=pow(1.-clamp(dot(n,V),0.,1.),4.);
  float windowLight=exp(-dot(pane,pane)*9.);
  vec2 edge=abs(pane-vec2(.026,.008));
  float mullion=smoothstep(.007,.032,edge.x)*smoothstep(.005,.021,edge.y);
  float curtain=(1.-smoothstep(.11,.22,edge.x))*(1.-smoothstep(.13,.29,edge.y))*mullion;
  float glint=1.-smoothstep(.0,.117,length(pane*vec2(1.25,.9)));
  float glint2=1.-smoothstep(.012,.055,length(pane-vec2(-.121,.044)));
  float sky=smoothstep(.11,.54,R.y)*(1.-smoothstep(.59,.96,R.y));
  spec=vec3(.78,.88,.99)*(.064*sky+.18*glass+.085*windowLight+.146*curtain)
        +vec3(1.,.972,.86)*(2.24*glint+.54*glint2);
  alpha=.925;
#endif
  vec2 p=q/uIris;
  float r=length(p);
  float angle=atan(p.y,p.x)+.012*sin(33.*r+13.*p.x)+.03*sin(13.*r+8.*p.y);
  float f=sin(angle*89.+r*6.+.52*sin(angle*31.+11.*r))+.62*sin(139.*angle-9.*r)+.42*sin(207.*angle+11.*r);
  float iris=pow(abs(p.x/uPupilWidth),1.49+.66*uPupilWidth)+pow(abs((p.y+.025)/(.517+.31*uPupilWidth)),2.04);
  float amber=exp(-pow(abs((sqrt(iris)-1.13-.038*f)/.17),2.));
  vec3 colour=mix(uEyeColor*vec3(1.05,1.,.96),uEyeColor*vec3(.46,.58,.55),smoothstep(.36,.94,r));
  colour=mix(colour,vec3(.345,.31,.159),.47*amber);
  colour*=.79+.099*f+.066*sin(angle*33.-r*7.);
  colour=mix(colour,vec3(.018,.024,.014),smoothstep(.816,.988,r));
  float x=clamp(uSide*vOptic.x/.0121,-1.,1.);
  float arch=pow(max(0.,1.-x*x),.5)*(1.-.037*x*x);
  float closed=upperTravel(smoothstep(0.,.93,max(uBlink,uHappySquint)),uSide*vOptic.x);
  float margin=.00266*x+.010275*arch-(.00069+uUpperLidDrop*arch)*arch*arch-.00135*smoothstep(.4,1.,-x);
  float gap=mix(margin,.00068*x+(.00088+.00204*uHappySquint)*(1.-x*x)-.0003,closed)-vOptic.y;
  float shade=smoothstep(.0001,.0081,gap);
  float lunar=exp(-89.*pow(abs(length(p+vec2(.095,.025))-.712),2.))*smoothstep(.16,.66,-p.y-.31*p.x);
  colour+=vec3(.057,.071,.038)*lunar;
  colour=mix(vec3(.016,.015,.012),colour,smoothstep(.90,1.1,iris));
  colour*=(.29+.71*shade)*(1.-.4*smoothstep(-.62,.48,p.y));
  vec3 ambient=mix(uGroundColor,uSkyColor,.59+.32*vAxis.y);
  vec3 light=ambient*.5+uSunColor*(.18+.67*smoothstep(-.42,.98,dot(vAxis,uSunDir)));
  vec3 reflected=mix(uSkyColor,uSunColor,.65);
  vec3 rgb=colour*light+spec*reflected*smoothstep(0.,.0015,gap);
  gl_FragColor=vec4(rgb,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class CatEyes extends THREE.Group {
  private globes: {group:THREE.Group, origin:THREE.Vector3}[]=[]
  constructor(surface:GlbPetSurfaceData, uniforms:Record<string,THREE.IUniform>){
    super()
    this.matrixAutoUpdate=false
    const f=surface.face
    surface.eyes!.forEach((layers,i)=>{
      const side=i ? -1 : 1
      const pole=new THREE.Vector3(...(i ? f.eyeR : f.eyeL))
      const axis=new THREE.Vector3(Math.cos(f.orbitAngle!),0,side*Math.sin(f.orbitAngle!))
      const origin=pole.clone().addScaledVector(axis,-f.globeRadius!)
      const group=new THREE.Group()
      this.globes.push({group,origin})
      group.matrixAutoUpdate=false
      group.name=i ? 'EyeR' : 'EyeL'
      for(const [j,geometry] of layers.entries()){
        const material=new THREE.ShaderMaterial({
          uniforms:{...uniforms,uPole:{value:pole},uSide:{value:side},
            uGlobe:{value:f.globeRadius},uIris:{value:f.irisRadius},
            uUpperLidDrop:{value:f.upperLidDrop??0}},
          vertexShader:vertex,fragmentShader:fragment,defines:j?{DOME:1}:{},
          transparent:j===1,depthWrite:!j,side:THREE.FrontSide
        })
        const mesh=new THREE.Mesh(geometry,material)
        mesh.name=j?'Cornea':'Iris'
        mesh.frustumCulled=false
        mesh.renderOrder=j?1:0
        group.add(mesh)
      }
      this.add(group)
    })
  }
  private scratch=new THREE.Vector3()
  pose(head:THREE.Matrix4,gaze:THREE.Vector2){
    this.matrix.copy(head)
    this.matrixWorldNeedsUpdate=true
    for (const {group,origin} of this.globes) {
      group.matrix.makeRotationFromEuler(group.rotation.set(0,-gaze.x,gaze.y,'ZYX'))
      group.matrix.setPosition(this.scratch.copy(origin).applyMatrix4(group.matrix).negate().add(origin))
      group.matrixWorldNeedsUpdate=true
    }
  }
  release(){
    this.traverse(o=>{if(o instanceof THREE.Mesh)o.material.dispose()})
  }
}
