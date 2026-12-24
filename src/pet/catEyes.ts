import * as THREE from 'three'
import type { GlbPetSurfaceData } from './glbCatLoader'

// The surface seam, corneal pole and pupil all use the frame exported by
// the registered A2 file. A gaze change rotates the entire optic about the ball centre.
// The centre relaxes more than the temporal end of the upper lid.
// Use the same excursion for the moving skin and its cast shadow.
export const upperLidGLSL = `
float upperTravel(float amount,float lateral) {
  float t=clamp(lateral/.006,0.,1.);
  float wing=t*t*t*(10.+t*(6.*t-15.));
  return amount*(1.-.21*wing*(1.-smoothstep(.079,.224,amount)));
}
`

// Convert the shared V6 expression signal only at the optical material.
// Its original room, dance and petting responses stay available to the fur.
export function pupilAperture(signal:number, daylight:number) {
  const rest=.522
  const response=signal-.572
  const dark=1-THREE.MathUtils.smoothstep(daylight,.38,.80)
  return THREE.MathUtils.clamp(rest+response*(response>0?.81:.68)+.096*dark,.235,.64)
}

const vertex = `
uniform float uSide, uOrbitAngle;
#ifdef DOME
attribute float aTear;
uniform mat4 uRestSurface;
uniform float uGlobe,uBlink,uHappySquint;
varying float vTear;
#endif
uniform vec3 uPole;
varying vec3 vOptic, vView, vAxis, vWorld;
void main(){
  float c=cos(uOrbitAngle), s=sin(uOrbitAngle)*uSide;
  mat3 basis=mat3(vec3(-s,0.,c),vec3(0.,1.,0.),vec3(c,0.,s));
  vec4 p=modelMatrix*vec4(position,1.);
#ifdef DOME
  vTear=aTear;
  if(aTear>.5){
    // The medial corner stays fixed to the head. The meniscus rides
    // the rising tarsal margin on the same spherical arc as the skin.
    vec3 rest=position;
    vec3 q=(position-uPole)*basis;
    float t=clamp(q.x*uSide/.01091,-1.,1.);
    float close=smoothstep(0.,.93,max(uBlink,uHappySquint));
    float seam=.00072*t+(.00083+.00196*uHappySquint)*(1.-t*t)-.00025;
    float nextY=mix(q.y,seam,close);
    float k=uGlobe*uGlobe-q.x*q.x;
    float lift=sqrt(max(1.e-9,k-nextY*nextY))-sqrt(max(1.e-9,k-q.y*q.y));
    rest+=basis*vec3(0.,nextY-q.y,lift-.0012*smoothstep(.69,1.,close));
    p=modelMatrix*uRestSurface*vec4(rest,1.);
  }
#endif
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
uniform vec3 uEyeShape;
uniform vec3 uEyeColor,uSunColor,uSkyColor,uGroundColor,uSunDir;
#ifdef DOME
varying float vTear;
#endif
varying vec3 vOptic,vView,vAxis,vWorld;
// Seamless polar value noise. Each course has independent fibres,
// longitudinal variation, and a different repeat count around the limbus.
float seed(vec2 ij,float count){
  vec3 h=fract(vec3(mod(ij.x,count),ij.y,count)*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  return fract((h.x+h.y)*h.z);
}
float stroma(vec2 ar,float count,float depth){
  vec2 grid=ar*vec2(count,depth);
  vec2 i=floor(grid), f=fract(grid);
  f=f*f*(3.-2.*f);
  float a=mix(seed(i,count),seed(i+vec2(1,0),count),f.x);
  float b=mix(seed(i+vec2(0,1),count),seed(i+vec2(1,1),count),f.x);
  return mix(a,b,f.y)-.5;
}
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
  vec2 edge=abs(pane-vec2(.036,.004)+vec2(.093*pane.y,.24*pane.x*pane.x));
  float mullion=smoothstep(.002,.042,edge.x)*smoothstep(.002,.040,edge.y);
  float curtain=exp(-1.43*dot(edge*vec2(6.9,5.74),edge*vec2(6.9,5.74)))*(.47+.53*mullion);
  float glint=1.-smoothstep(.008,.077,length(pane*vec2(1.18,1.06)));
  float glint2=1.-smoothstep(.004,.033,length(pane-vec2(-.095,.041)));
  float sky=smoothstep(.11,.54,R.y)*(1.-smoothstep(.59,.96,R.y));
  spec=vec3(.78,.88,.99)*(.047*sky+.128*glass+.054*windowLight+.059*curtain)
        +vec3(1.,.972,.86)*(1.76*glint+.55*glint2);
  alpha=.925;
#endif
  vec2 p=q/uIris;
  float r=length(p);
  float iris=pow(abs(p.x/(uPupilWidth*.932)),1.78+.32*uPupilWidth)
            +pow(abs((p.y+.025)/(.587+.213*uPupilWidth)),2.12);
  float radius=sqrt(iris);
  vec2 ar=vec2(atan(p.y,p.x)/6.2831853+.18*uSide,r);
  float bundle=stroma(ar,41.,3.);
  ar.x+=.016*bundle+.0055*stroma(ar,76.,4.);
  float clefts=stroma(ar,106.,3.);
  float fine=stroma(ar,327.,5.);
  float threads=stroma(ar,663.,6.);
  float footprint=length(fwidth(p))/max(.35,r);
  float fibres=.50*clefts+.41*bundle
    +.63*fine*(1.-smoothstep(.018,.065,footprint))
    +.32*threads*(1.-smoothstep(.007,.035,footprint));
  float crest=radius-1.21-.13*clefts-.18*bundle;
  float crypt=smoothstep(.11,.43,stroma(ar,81.,9.)-.23*fine)*exp(-14.*crest*crest);
  float collarette=exp(-27.*crest*crest);
  // Muted moss stroma, a soft ochre collarette and a shaded limbus.
  vec3 sage=mix(uEyeColor,vec3(.134,.177,.124),.89);
  vec3 colour=mix(sage,vec3(.079,.115,.091),smoothstep(.58,.972,r));
  colour=mix(colour,vec3(.232,.196,.118),.324*collarette+.085*(1.-smoothstep(1.,1.53,radius)));
  float striae=stroma(ar+vec2(.0015*clefts,.18*bundle),217.,7.);
  colour*=max(.18,.943+.74*fibres+.28*striae-.39*crypt);
  colour=mix(colour,vec3(.013,.017,.014),smoothstep(.791,.976,r+.018*clefts));
  float x=clamp(uSide*vOptic.x/uEyeShape.x,-1.,1.);
  float arch=sqrt(max(0.,1.-x*x))*(1.-.027*x*x);
  float closed=upperTravel(smoothstep(0.,.93,max(uBlink,uHappySquint)),uSide*vOptic.x);
  float margin=.00157*x+.00793*arch*(1.-.237*x*x)-.00067*exp(-pow(abs((x-.59)/.43),2.))*smoothstep(0.,.4,arch)-uUpperLidDrop*pow(arch,6.);
  margin+=.0004*smoothstep(.08,.69,-x)*smoothstep(.02,.46,arch);
  float gap=mix(margin,.00068*x+(.00088+.00204*uHappySquint)*(1.-x*x)-.0003,closed)-vOptic.y;
  float shade=smoothstep(.0001,.0068,gap);
  float lunar=exp(-89.*pow(abs(length(p+vec2(.095,.025))-.712),2.))*smoothstep(.16,.66,-p.y-.31*p.x);
  colour+=vec3(.045,.062,.048)*lunar;
  colour=mix(vec3(.016,.019,.017),colour,smoothstep(.845,1.151,iris+.021*clefts));
  // Soft occlusion from the moving upper lid, evaluated in eye space.
  float occlusion=1.-smoothstep(.00018,.00425,gap+.00012*bundle);
  colour*=(.34+.66*shade)*(1.-.346*smoothstep(-.64,.51,p.y))*(1.-.33*occlusion);
  vec3 ambient=mix(uGroundColor,uSkyColor,.59+.32*vAxis.y);
  vec3 light=ambient*.5+uSunColor*(.18+.67*smoothstep(-.42,.98,dot(vAxis,uSunDir)));
  vec3 reflected=mix(uSkyColor,uSunColor,.65);
  vec3 rgb=colour*light+spec*reflected*smoothstep(0.,.0017,gap)*(1.-.35*occlusion);
#ifdef DOME
  if(vTear>.5){
    float wet=.11+.23*pow(1.-max(0.,dot(V,n)),2.);
    vec3 water=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
    float catchlight=pow(max(0.,dot(water,normalize(uSunDir+normalize(cameraPosition-vWorld)))),26.);
    vec3 duct=mix(vec3(.029,.013,.013),vec3(.123,.061,.048),.46+.43*water.y);
    rgb=vTear>1.5?duct*light+(.016+.25*catchlight)*reflected:
        vec3(.012,.015,.012)*light+(.069+.78*catchlight+wet*.26)*reflected;
    alpha=vTear>1.5?.72:.37+.11*catchlight;
  }
#endif
  gl_FragColor=vec4(rgb,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class CatEyes extends THREE.Group {
  private globes: {group:THREE.Group, origin:THREE.Vector3, rest:THREE.Matrix4}[]=[]
  constructor(surface:GlbPetSurfaceData, uniforms:Record<string,THREE.IUniform>){
    super()
    this.matrixAutoUpdate=false
    const f=surface.face
    const aperture={get value(){
      const sky:THREE.Color=uniforms.uSkyColor.value
      return pupilAperture(uniforms.uPupilWidth.value,(sky.r+sky.g+sky.b)/3)
    }}
    surface.eyes!.forEach((layers,i)=>{
      const side=i ? -1 : 1
      const pole=new THREE.Vector3(...(i ? f.eyeR : f.eyeL))
      const axis=new THREE.Vector3(Math.cos(f.orbitAngle!),0,side*Math.sin(f.orbitAngle!))
      const origin=pole.clone().addScaledVector(axis,-f.globeRadius!)
      const group=new THREE.Group()
      const rest=new THREE.Matrix4()
      this.globes.push({group,origin,rest})
      group.matrixAutoUpdate=false
      group.name=i ? 'EyeR' : 'EyeL'
      for(const [j,geometry] of layers.entries()){
        if (j && !geometry.hasAttribute('aTear')) {
          const zone=new Float32Array(geometry.getAttribute('position').count)
          if (f.optics1) {
            const [dome,film]=f.optics1
            zone.fill(1,dome[0],dome[0]+film[0])
            zone.fill(2,dome[0]+film[0])
          }
          geometry.setAttribute('aTear',new THREE.BufferAttribute(zone,1))
        }
        const material=new THREE.ShaderMaterial({
          uniforms:{...uniforms,uPupilWidth:aperture,uEyeShape:{value:new THREE.Vector3(...f.eyeShapeL)},
            uPole:{value:pole},uRestSurface:{value:rest},uSide:{value:side},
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
    for (const {group,origin,rest} of this.globes) {
      group.matrix.makeRotationFromEuler(group.rotation.set(0,-gaze.x,gaze.y,'ZYX'))
      group.matrix.setPosition(this.scratch.copy(origin).applyMatrix4(group.matrix).negate().add(origin))
      rest.copy(group.matrix).invert()
      group.matrixWorldNeedsUpdate=true
    }
  }
  release(){
    this.traverse(o=>{if(o instanceof THREE.Mesh)o.material.dispose()})
  }
}
