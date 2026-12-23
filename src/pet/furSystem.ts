import { pigmentGLSL } from './pigment'
import * as THREE from 'three'
import type { BrushPoint, PetMorphology } from '../types'
import { BONE_COUNT } from './skeleton'
import type { GlbPetSurfaceData } from './glbCatLoader'

export const MAX_BRUSH_POINTS = 5
export const MAX_STRANDS = 148000
export const DEFAULT_STRANDS = 122000
export const MIN_STRANDS = 48000

const COMMON_SKIN_GLSL = `
attribute vec3 aTabby;
varying vec3 vTabby;
uniform mat4 uBoneMatrices[${BONE_COUNT}];
uniform vec4 uBrushPos[${MAX_BRUSH_POINTS}];   // xyz = bind point, w = strength
uniform vec3 uBrushDir[${MAX_BRUSH_POINTS}];   // bind-space stroke direction
uniform float uSoftness;
uniform float uDango, uHappySquint, uNoseY;

// Move the actual lip fold and its fur roots together in skull space.
// The philtrum stays still, and the lift fades before the lowest follicles.
vec3 relaxedMuzzle(vec3 p) {
  if (uDango < .5 || uHappySquint < .001 || p.x < .208 || p.y > uNoseY-.0123) return p;
  float side = abs(p.z);
  float curl = smoothstep(.003, .012, side) * (1.-smoothstep(.013, .019, side));
  float fold = smoothstep(-.021,-.0145,p.y-uNoseY)*(1.-smoothstep(-.0143,-.0123,p.y-uNoseY));
  p.y += .00113 * smoothstep(.03, .92, uHappySquint) * smoothstep(.208,.221,p.x) * curl * fold;
  return p;
}
uniform float uRetro;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;

mat4 computeSkinMatrix(vec4 idx, vec4 w) {
  return uBoneMatrices[int(idx.x)] * w.x
       + uBoneMatrices[int(idx.y)] * w.y
       + uBoneMatrices[int(idx.z)] * w.z
       + uBoneMatrices[int(idx.w)] * w.w;
}

// Compact support, half pressure at ~11 mm, zero at 21 mm. Overlapping stamps
// average the combing direction but never add pressure, even on a reversal.
void evalBrushField(vec3 bindPos, out float press, out vec3 strokeVec) {
  const float radius = 0.021;
  press = 0.0;
  strokeVec = vec3(0.0);
  float sum = 0.0;
  for (int i = 0; i < ${MAX_BRUSH_POINTS}; i++) {
    float s = uBrushPos[i].w;
    if (s <= 0.001) continue;
    vec3 diff = (bindPos - uBrushPos[i].xyz) / radius;
    float q = 1.0 - dot(diff, diff);
    if (q <= 0.0) continue;
    float w = s * q * q;
    press = max(press, w);
    strokeVec += (uBrushDir[i] + 0.88 * diff) * w;
    sum += w;
  }
  strokeVec /= max(sum, 0.001);
}

float indent(float press, float compressMask) {
  return mix(.00145,.00236,uDango)*min(1.4,uSoftness) * compressMask * press;
}
`

const UNDERCOAT_VS = `
attribute vec2 aAnatUv;
attribute vec3 aFurFlow;
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aFurParam; // x=furLen, y=noseMask, z=compressMask, w=sole relief, lid or negative ear tuft

varying vec2 vUv;
varying vec2 vAnatUv;
varying vec3 vBindPos;
varying vec3 vBindFlow;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;
varying vec3 vWorldStroke;

${COMMON_SKIN_GLSL}

void main() {
  mat4 skinM = computeSkinMatrix(aSkinIndex, aSkinWeight);
  vec3 posedPos = (skinM * vec4(relaxedMuzzle(position), 1.0)).xyz;
  vec3 posedNorm = normalize(mat3(skinM) * normal);

  float press;
  vec3 strokeVec;
  evalBrushField(position, press, strokeVec);
  posedPos -= posedNorm * indent(press, aFurParam.z);
  posedPos.y = max(0.,posedPos.y);

  vec4 worldPos = modelMatrix * vec4(posedPos, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * posedNorm);
  vBindPos = position;
  vBindFlow = aFurFlow;
  vTabby = aTabby;
  vUv = uv;
  vAnatUv = aAnatUv;
  vFurParam = aFurParam;
  vPress = press;

  vec3 dir = mat3(skinM) * strokeVec;
  vec3 tanStroke = dir - posedNorm * dot(dir, posedNorm);
  vWorldStroke = mat3(modelMatrix) * tanStroke * press;

  vec4 clip = projectionMatrix * viewMatrix * worldPos;
  if (uRetro > 0.5) {
    vec2 grid = vec2(160.0, 120.0);
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`

const COAT_LIGHT_GLSL = `
uniform vec4 uHeadShadow;

// A soft, pose-dependent penumbra where the head shades the chest. Using the
// same light at every depth of the coat keeps the tips and down in register.
vec3 coatLight(vec3 p, vec3 n, float diffuse, vec3 ambient, vec3 sunDir, vec3 sunColor) {
  vec3 toHead = uHeadShadow.xyz - p;
  float along = dot(toHead, sunDir);
  float dist = length(toHead - sunDir * along);
  float radius = uHeadShadow.w;
  float shade = smoothstep(0.5 * radius, 1.5 * radius, along) *
    (1.0 - smoothstep(0.58 * radius, 1.4 * radius + 0.25 * max(along, 0.0), dist)) *
    smoothstep(-0.056, 0.0, dot(n, toHead));
  float contact = mix(0.62, 1.0, smoothstep(0.0, 0.055, p.y));
  // Directional light on the shoulder facing the window. The edge fades
  // into cooler bounced skylight across the breast.
  float sunPatch = smoothstep(0.19, 0.84, dot(n,normalize(sunDir + vec3(-0.18,-0.22,0.34)))) *
    smoothstep(0.025,0.11,p.y);
  vec3 fill = ambient * (0.415 - 0.08 * shade) * vec3(0.97,0.987,1.035);
  return (fill + sunColor * (0.68 * diffuse + 0.82 * sunPatch) * (1.0 - 0.75 * shade)) * contact;
}
`

// Shared by the surface and hair passes, including the very last sliver
// of iris. Coordinates point outwards from the inner corner on both eyes.
const APERTURE = `
vec3 aperture(vec2 e, float closed, float joy, float slope) {
  float arch = max(0.,1.-e.x*e.x);
  float corner = smoothstep(.46,1.,-e.x);
  float height = pow(arch,.539)*(1.-.12*corner);
  float seam = mix(slope*e.x-.082*corner,.075*e.x+(.22+.26*joy)*arch-.14,closed);
  float top = seam+(1.-closed)*height*.796*(1.-.094*e.x);
  float bottom = seam-(1.-closed)*height*(.975+.082*e.x);
  return vec3(top,bottom,max(abs(e.x)-1.,max(e.y-top,bottom-e.y)));
}
`

const UNDERCOAT_FS = `
${COAT_LIGHT_GLSL}
${APERTURE}
${pigmentGLSL}
uniform highp sampler3D uNap;
uniform sampler2D uBaseColorTex;
uniform sampler2D uNormalTex;
uniform sampler2D uRoughnessTex;
uniform sampler2D uCustomCoatTex;
uniform float uHasNormalMap;
uniform float uHasRoughnessMap;
uniform float uUseCustomCoat;
uniform float uFrontPortrait;
uniform vec3 uEyeColor;
uniform vec3 uNoseColor;
uniform vec3 uEyeL;
uniform vec3 uEyeR;
uniform vec3 uEyeShape;
uniform float uCatEye;
uniform float uPupilWidth;
uniform vec2 uGaze;
uniform float uCorneaDepth;
uniform float uOrbitAngle;
uniform mat3 uHeadBasis;
uniform vec4 uSoles[4];
uniform vec3 uPadColor;
uniform vec3 uLidColor;
uniform float uBlink;
uniform float uHappySquint;
uniform float uRetro;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;

varying vec2 vUv;
varying vec2 vAnatUv;
varying vec3 vBindPos;
varying vec3 vBindFlow;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;
varying vec3 vWorldStroke;

// Average a small noise volume along the grain to suggest finer fibres between
// the individual strands. Bind-space sampling keeps the nap stable across UV
// islands. Mip filtering suppresses sparkle as it recedes or turns edge-on.
float nap(vec3 p, vec3 dir, float frequency) {
  vec3 origin = p * (frequency / 64.0);
  vec3 stepDir = dir * (0.82 / 64.0);
  float sum = 0.0;
  for (int i = -4; i <= 4; i++) {
    sum += texture(uNap, origin + stepDir * float(i), -0.25).r;
  }
  return sum / 9.0 - 0.5;
}

vec3 perturbNormal(vec3 N, vec3 pos, vec2 uv, float strength) {
  if (uHasNormalMap < 0.5 || strength <= 0.01) return N;
  vec3 mapN = texture2D(uNormalTex, uv).xyz * 2.0 - 1.0;
  mapN.xy *= strength;
  vec3 dp1 = dFdx(pos);
  vec3 dp2 = dFdy(pos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  return normalize(TBN * mapN);
}

void main() {
  vec3 baseN = normalize(vWorldNorm);
  float eyeMask = uDango > .5 ? 0. : vFurParam.w;
  float noseMask = vFurParam.y;
  float furRegionRaw = smoothstep(0.04, 0.25, vFurParam.x);
  // Soft velvety normal bump on furred skin; crisp micro-detail on sculpted eyes & nose!
  float normStrength = mix(0.62, 0.20, furRegionRaw);
  vec3 n = perturbNormal(baseN, vWorldPos, vUv, normStrength);
  vec3 v = normalize(cameraPosition - vWorldPos);

  float roughSample = uHasRoughnessMap > 0.5 ? texture2D(uRoughnessTex, vUv).g : 0.84;

  // Base PBR texture from realistic 19.5k-tri GLB (already linear via SRGB8_ALPHA8!)
  vec3 nativeCol = texture2D(uBaseColorTex, vUv).rgb;
  vec3 albedo = coatPigment(nativeCol, vBindPos);

  // For Photo-to-3D custom pets: project user's real pet photo colors onto the 19.5k-tri furred body
  // while preserving crisp sculpted eyes (custom iris tinted!) and glossy wet nose leather!
  if (uUseCustomCoat > 0.5) {
    vec2 chart = vAnatUv;
    // At the centre of a front-projected muzzle, a triangle can straddle
    // the cylindrical seam. Interpolate the point before taking its angle.
    if (uFrontPortrait > .5 && vBindPos.x > .18) {
      chart.y = .5 + atan(vBindPos.z, vBindPos.y-uNoseY-.020) / 6.28318530718;
    }
    // Measure the short way round the atlas when choosing a mip level.
    vec2 du = dFdx(chart), dv = dFdy(chart);
    if (uFrontPortrait > .5) {
      du.y -= round(du.y);
      dv.y -= round(dv.y);
    }
    vec3 photoCol = textureGrad(uCustomCoatTex, chart, du, dv).rgb;
    float nativeLum = dot(nativeCol, vec3(0.299, 0.587, 0.114));
    float detailMod = clamp(0.88 + nativeLum * 0.24, 0.86, 1.12);
    vec3 coatPhoto = photoCol * detailMod;

    float pupilKeep = smoothstep(0.04, 0.22, nativeLum);
    vec3 tintedEye = mix(nativeCol * 0.65, uEyeColor * (0.60 + 0.55 * nativeLum), pupilKeep);
    vec3 tintedNose = uNoseColor * (0.72 + 0.42 * nativeLum);

    albedo = coatPhoto;
    // Dango already paints the shield below. Its wider bare-skin mask
    // only clips the fibres and must not leave a second pink rim.
    if (uDango < .5) albedo = mix(albedo, tintedNose, smoothstep(0.25, 0.72, noseMask));
    albedo = mix(albedo, tintedEye, smoothstep(0.25, 0.65, eyeMask));
  }

  if (uDango > 0.5) {
    albedo = dangoMuzzle(albedo, vBindPos, uNoseColor);
    if (noseMask > .01) {
      vec3 pores = vec3(texture(uNap,vBindPos*86.).r,texture(uNap,vBindPos.zxy*79.).r,
                        texture(uNap,vBindPos.yzx*87.).r)-.5;
      n=normalize(n+.17*noseMask*pores);
      albedo*=1.+.16*noseMask*pores.r;
    }
  }

  // The two sockets share one aperture. Use local face coordinates so
  // the tear duct, pupil and lid line stay registered while the head turns.
  float lidCover = 0.0;
  float irisVisible = 0.0;
  vec3 irisDiffuse = vec3(0.);
  vec3 corneaSpecular = vec3(0.);
  vec3 irisAxis = n;
  vec3 eyeC = vBindPos.z >= 0.0 ? uEyeL : uEyeR;
  vec2 e = vec2(abs(vBindPos.z) - abs(eyeC.z), vBindPos.y - eyeC.y) / uEyeShape.xy;
  if (vBindPos.x > eyeC.x - 0.021 && dot(e, e) < 4.85) {
    float signZ = sign(vBindPos.z);
    float close = smoothstep(0.0, 0.91, max(uBlink, uHappySquint));
    float y = e.y - uEyeShape.z * e.x;
    float ellipse = length(vec2(e.x, y));
    float socket = 1.0 - smoothstep(1.07, 1.80, ellipse);
    vec3 lid = uUseCustomCoat > 0.5 ? texture2D(uCustomCoatTex, vAnatUv).rgb : uLidColor;
    if (uChestnut > 0.5) {
      lid = mix(vec3(0.46,0.30,0.19), vec3(0.16,0.059,0.025),
        smoothstep(-1.25,0.9,e.y + 0.5*e.x));
    }
    // A soft edge above the eye transitions into streaks of short facial hair.
    float tuft = 0.06 * sin(66.0 * y + 3.5 * sin(26.0 * e.x) + 2.4*e.x);
    float rim = 1.0 - smoothstep(0.90,1.32,ellipse);
    vec3 eyelid = lid * (1.02 - 0.16*e.y + tuft) * (1.0-0.63*rim*(1.0-close));
    float lidMix = uCatEye > 0.5 ? socket : socket*close;
    if (uDango < .5) albedo = mix(albedo,eyelid,lidMix);
    float arc = 0.26 * uHappySquint * (0.55 - e.x * e.x);
    float upper = pow(max(0.0,1.0 - e.x*e.x),0.63) * 0.86;
    upper *= 1.0 - 0.23*smoothstep(0.39, 1.0, -e.x);
    float lower = upper * (1.04 + 0.04*e.x);
    float top = mix(upper,arc,close);
    float bottom = mix(-lower,arc,close);
    float border = max(abs(e.x)-1.0, max(y-top,bottom-y));
    float line = (1.0-smoothstep(0.02,0.126,abs(border))) *
      (1.0-smoothstep(0.90,1.12,abs(e.x)));
    if (uDango > .5) {
      vec3 edges = aperture(e,close,uHappySquint,uEyeShape.z);
      top=edges.x;
      bottom=edges.y;
      border=edges.z;
      y=e.y;
      // A soft pigment gradient under the actual moving hairs. At full
      // closure this is the same tapered smile as the previous sculpt.
      float upperLid=smoothstep(-.20,.42,y);
      float aa=clamp(.54*fwidth(border),.025,.095);
      float seamWidth=.072*sqrt(max(0.,1.-e.x*e.x));
      float closedLine=1.-smoothstep(seamWidth-aa,seamWidth+aa,abs(border));
      float fuzz=.006*sin(e.x*181.+5.*sin(e.x*61.))+.005*sin(e.x*82.+y*5.);
      float gradient=exp(-pow(abs((border-.009+fuzz)/(.095+.025*upperLid+aa*.26)),2.));
      line=mix(gradient,closedLine,close)*(1.-smoothstep(.87,1.01,abs(e.x)));
      float fold=exp(-pow(abs((y-top-.166)/.132),2.))*(1.-smoothstep(.63,1.,abs(e.x)));
      float crease=exp(-pow(abs((y-top-.37)/.18),2.))*(1.-smoothstep(.53,.96,abs(e.x)));
      albedo*=1.+(.14*fold-.105*crease)*(1.-close);
      float cornerFade=smoothstep(.14,.94,-e.x);
      float lidOpacity=mix((.95+.04*upperLid)*(1.-.06*cornerFade),.90,close);
      albedo=mix(albedo,mix(vec3(.006,.005,.005),uLidColor*.22,close),line*lidOpacity);
      float medial=e.x+1.015;
      float duct=length(vec2(medial*.72,y+uEyeShape.z+.115-.93*medial-2.2*medial*medial));
      albedo=mix(albedo,vec3(.093,.051,.043),.85*(1.-smoothstep(.064,.185,duct))*(1.-close));
    } else {
      albedo=mix(albedo,vec3(.019,.009,.004),line*.97);
    }
    float openness = (1.0 - smoothstep(-0.075,0.026,border)) * (1.0 - smoothstep(0.91,1.0,close));
    if (uDango>.5) openness=(1.-smoothstep(-.114,.046,border))*(1.-smoothstep(.91,1.,close));
    lidCover = uDango > .5 ? 0. : socket * (1.0-openness);
    eyeMask = openness;
    if (uCatEye > 0.5) {
      // Radial iris fibres, dark limbal ring, a softly pointed vertical
      // pupil and reflections on a virtual curved cornea.
      vec2 uv = vec2(e.x * signZ, y * 0.86);
      float rad = length(uv);
      float theta = atan(uv.y,uv.x) + 0.017 * sin(rad*11.0 + uv.y*10.0);
      float fibres = sin(theta*81.0+rad*5.0)*0.06 + sin(theta*147.0+rad*12.0)*0.074 +
        sin(theta*52.0+2.2*sin(theta*23.0))*0.095 + sin(theta*301.0+rad*6.0)*0.037;
      vec3 viewHead = normalize(v * uHeadBasis);
      if (uDango < .5) {
        float vertical = smoothstep(-0.72,0.89,-uv.y);
        irisDiffuse = mix(uEyeColor*vec3(0.42,0.46,0.55),uEyeColor*vec3(1.27,1.13,0.95),vertical);
        irisDiffuse *= (0.40 + 0.41 * fibres) * (1.0-0.88*smoothstep(0.72,1.02,rad));
        irisDiffuse *= 0.32 + 0.68 * smoothstep(0.0,0.62,top-y);
        float pupilD = pow(abs(uv.x + signZ*0.025) / uPupilWidth,1.39) + pow(abs(uv.y-0.044)/0.58,2.07);
        irisDiffuse = mix(vec3(0.004,0.006,0.006),irisDiffuse,smoothstep(0.91,1.07,pupilD));
        // The catchlights face the room window, not the left and right edges
        // of the model. Their positions follow the viewing angle.
        vec2 spec = uv - vec2(0.17 + viewHead.z*0.27, 0.28 + viewHead.y*0.23);
        float light = exp(-dot(spec,spec)*9.0);
        float glint = 1.0 - smoothstep(0.062,0.098,length(spec*vec2(1.04,0.78)));
        corneaSpecular += vec3(0.072,0.083,0.088) * light + vec3(1.05,1.1,1.14)*glint;
        corneaSpecular += vec3(0.047,0.062,0.065)*exp(-34.0*pow(abs(uv.y-0.34+0.23*uv.x*uv.x),2.0)) * (1.0-rad*0.7);
      } else {
        // Local eye frame: horizontal, vertical and outward. Refract the
        // camera ray at the spherical cap into the aqueous humour, then
        // intersect the iris plane 3.2 mm behind the corneal apex.
        float ca=cos(uOrbitAngle), sa=sin(uOrbitAngle)*signZ;
        irisAxis=normalize(uHeadBasis*vec3(ca,0.,sa));
        vec3 eyeView=vec3(viewHead.z*ca-viewHead.x*sa,viewHead.y,viewHead.x*ca+viewHead.z*sa);
        vec2 surface=vec2(e.x*signZ*uEyeShape.x/ca,e.y*uEyeShape.y);
        float radius=.0255;
        float cap=sqrt(max(.000001,radius*radius-dot(surface,surface)));
        vec3 normal=normalize(vec3(surface,cap));
        vec3 ray=refract(-eyeView,normal,1./1.336);
        float path=max(0.,uCorneaDepth-(radius-cap))/max(.16,-ray.z);
        vec2 q=(surface+path*ray.xy)/uEyeShape.x+vec2(.036*signZ,0.)-uGaze;
        float rr=length(q);
        float angle=atan(q.y,q.x)+.032*sin(rr*13.+q.x*6.)+.012*sin(rr*36.+q.y*5.);
        float strands=sin(angle*83.+rr*4.)+.7*sin(angle*127.-rr*10.)+.53*sin(angle*186.+4.*rr);
        // Use distance from the elliptical pupil for the amber collarette.
        // The outer iris and limbus remain circular as the pupil dilates.
        float pupilHeight=.566+.33*(uPupilWidth-.501);
        float pupilD=pow(abs(q.x/uPupilWidth),1.78)+pow(abs((q.y+.031)/pupilHeight),2.12);
        float collarette=exp(-pow(abs((sqrt(pupilD)-1.115-.032*strands)/.165),2.));
        vec3 honey=mix(uEyeColor*vec3(1.06,.88,.68),vec3(.40,.37,.18),.44);
        vec3 gold=mix(uEyeColor*vec3(1.04,.99,.96),uEyeColor*vec3(.66,.82,.70),smoothstep(.48,.84,rr));
        vec3 colour=mix(gold,honey,.75*collarette);
        colour*=.74+.086*strands+.31*fibres+.061*sin(angle*24.+rr*7.);
        vec3 limbus=mix(vec3(.014,.017,.009),uEyeColor*.145,.46);
        colour=mix(colour,limbus,smoothstep(.748,.984,rr));
        float shade=smoothstep(.032,.624,top-y);
        colour*=1.-.422*smoothstep(-.48,.57,q.y);
        vec2 arcPoint=q+vec2(.102,.018);
        float arcLight=exp(-79.*pow(abs(length(arcPoint)-.677),2.))*smoothstep(.17,.7,-q.y-.24*q.x);
        colour+=vec3(.037,.046,.025)*arcLight;
        irisDiffuse=mix(vec3(.011,.015,.009),colour,smoothstep(.88,1.11,pupilD));
        irisDiffuse*=.38+.62*shade;
        // The window reflects at the outer surface. It has its own motion
        // as the viewer moves, independent of the submerged iris.
        vec3 incidentHead = normalize(uSunDir * uHeadBasis);
        vec3 source = normalize(mix(vec3(.98,.33,.27),incidentHead,.21));
        vec3 lamp=vec3(source.z*ca-source.x*sa,source.y,source.x*ca+source.z*sa);
        vec2 halfDir=normalize(lamp+eyeView).xy;
        // The tall window spans both optical axes. Blend in the
        // broad second pane to retain a highlight in the foreshortened eye.
        vec2 windowCenter=vec2(.279,.273)+.36*viewHead.zy;
        vec2 g=surface/uEyeShape.x-mix(windowCenter,1.65*halfDir,.28);
        g.x+=.16*g.y;
        float film=exp(-dot(g,g)*6.);
        float sky=smoothstep(.04,.52,q.y+.21*q.x*q.x);
        float fresnel=pow(1.-clamp(dot(eyeView,normal),0.,1.),4.);
        corneaSpecular+=vec3(.076,.093,.101)*(film+.50*sky+.52*fresnel)*shade;
        // A soft reflection of the curtain over the top of the wet
        // cornea, divided by the window bars and clipped at the eyelid.
        vec3 reflected=reflect(-eyeView,normal);
        float transom=exp(-pow(abs((reflected.y-.32)/.24),2.));
        float curtain=.66+.34*smoothstep(.014,.099,abs(sin(6.7*reflected.x+.3)));
        corneaSpecular+=vec3(.035,.043,.046)*transom*curtain*shade;
        float pane=length(g*vec2(1.16,.85));
        float window=1.-smoothstep(.032,.093,pane);
        float paired=1.-smoothstep(.013,.043,length(g-vec2(-.118,.041)));
        corneaSpecular+=vec3(.95,1.01,1.02)*(.68+.32*smoothstep(.002,.017,abs(g.y-.017)))*
          (window+.37*paired)*smoothstep(0.,.21,top-y);
        float wet=exp(-pow(abs((y-bottom-.062)/.038),2.))*exp(-4.*pow(abs(q.x+.17),2.));
        corneaSpecular+=vec3(.118,.114,.109)*wet*(1.-close);
        irisDiffuse=mix(irisDiffuse,vec3(.009,.008,.006),mix(.76,.83,smoothstep(-.15,.52,y))*smoothstep(-.184,.025,border));
      }
      irisVisible = openness;
    }
  }

  // W stores the coordinate used to sculpt the pad domes.
  float padSkin=0.;
  if(uDango>.5 && vBindPos.y<.009) {
    float center=clamp(vFurParam.w,0.,1.);
    padSkin=smoothstep(.12,.36,center);
    float sole=1.-smoothstep(.0038,.008,vBindPos.y);
    vec3 rose=mix(uPadColor*vec3(.42,.45,.49),uPadColor*vec3(1.14,1.08,1.1),smoothstep(.1,.93,center));
    vec3 fine=vec3(texture(uNap,vBindPos*72.).r,texture(uNap,vBindPos.zxy*91.).r,texture(uNap,vBindPos.yzx*88.).r)-.5;
    n=normalize(n+fine*.19*padSkin);
    rose*=1.+.066*fine.x;
    albedo=mix(albedo*(1.-.26*sole*(1.-center)),rose,padSkin);
  } else if (vBindPos.y<.008) {
    // Imported pets use their original flat sole maps.
    int idx = (vBindPos.x > 0.0 ? 0 : 2) + (vBindPos.z > 0.0 ? 0 : 1);
    vec4 sole = uSoles[idx];
    vec2 q = (vBindPos.xz - sole.xy) / sole.zw;
    float pad = length(vec2((q.x + 0.26) * 2.75, q.y * 2.1));
    pad = min(pad, length((vec2(q.x, abs(q.y)) - vec2(0.42, 0.195)) * vec2(4.3, 6.2)));
    pad = min(pad, length((vec2(q.x, abs(q.y)) - vec2(0.19, 0.57)) * vec2(5.0, 6.5)));
    float skin = (1.0 - smoothstep(0.87, 1.15, pad)) * (1.0 - smoothstep(0.005, 0.008, vBindPos.y));
    albedo = mix(albedo, uPadColor * (1.02 - 0.54 * pad), skin);
  }

  // The shorter down sits in the shade of the longer guard hairs.
  float furRegion = max(furRegionRaw, 0.68 * lidCover) * (1.0 - max(eyeMask, noseMask)) *
    (1.0 - 0.4 * lidCover) * smoothstep(0.005, 0.012, vBindPos.y);
  if (uDango>.5 && vBindPos.y<.009) furRegion=.52*furRegionRaw*(1.-padSkin);
  if (uRetro < 0.5) {
    vec3 grain = vBindFlow / max(0.001, length(vBindFlow));
    float down = nap(vBindPos, grain, 1820.0);
    float tuft = nap(vBindPos, grain, 795.0);
    float textureShade = clamp(1.78 * down + 0.86 * tuft, -0.44, 0.46);
    float velvet=muzzleVelvet(vBindPos);
    albedo *= 1. + furRegion*(textureShade*(1.-.4*vPress)*(1.-.53*velvet) - mix(.18,.078,velvet));
  }

  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.42, 1.0, ndl);
  vec3 ambient = mix(uGroundColor, uSkyColor, n.y * 0.38 + 0.62);
  float ndv = clamp(dot(n, v), 0.0, 1.0);

  // Coat-tinted soft velvet rim halo
  float rim = pow(1.0 - ndv, 3.2) * (0.28 + 0.72 * max(0.0, ndl + 0.35));
  vec3 rimTint = albedo * 1.15 + vec3(0.02);
  vec3 rimGlow = uSunColor * rimTint * rim * mix(.04, .13+.057*uDango, furRegion);

  // Tactile velvet brushing sheen directly on the skin coat so combed strokes look silky & continuous!
  float brushSpec = 0.0;
  float pressShade = 1.0;
  if (vPress > 0.01 && furRegion > 0.1) {
    vec3 H = normalize(uSunDir + v);
    vec3 sDir = length(vWorldStroke) > 1e-4 ? normalize(vWorldStroke) : normalize(cross(n, vec3(0.0, 1.0, 0.1)));
    float tDotH = dot(sDir, H);
    float sinTH = sqrt(max(0.0, 1.0 - tDotH * tDotH));
    brushSpec = pow(sinTH, 16.0) * 0.16 * min(1.0, vPress) * (0.4 + 0.6 * wrapDiff);
    pressShade = 1.0 - .35 * vPress + .065 * sin(6.28*vPress);
  }

  vec3 col = albedo * coatLight(vWorldPos, n, wrapDiff, ambient, uSunDir, uSunColor) * pressShade;
  col += albedo * muzzleBounce(vBindPos,n) * (1.-noseMask);
  col += uSunColor * mix(albedo, vec3(0.85), 0.08) * brushSpec + rimGlow;

  // Crisp wet cornea & sunlit window catchlight STRICTLY inside the open eyeball!
  vec3 H = normalize(uSunDir + v);
  float ndh = max(0.0, dot(n, H));
  if(padSkin>0.){
    float satin=.084*pow(ndh,35.)+.019*pow(ndh,9.);
    float softbox=.012*pow(ndv,6.);
    col+=padSkin*(vec3(1.,.86,.76)*satin+vec3(1.,.73,.68)*softbox);
  }
  if (irisVisible > 0.) {
    // The iris sits behind the cap. Smooth out the surface normals of
    // the eyelid fold, then light the fibres in the room's world frame.
    vec3 irisN = normalize(mix(n, irisAxis, .62));
    vec3 sky = mix(uGroundColor, uSkyColor, .62 + .38 * irisN.y);
    float wrap = smoothstep(-.48, 1., dot(irisN, uSunDir));
    vec3 incident = coatLight(vWorldPos, irisN, wrap, sky, uSunDir, uSunColor);
    // The first surface reflects the window and sky independently of
    // absorption by the iris and the dark pupil beneath the aqueous layer.
    vec3 reflectedLight = mix(uSunColor, uSkyColor, .35);
    vec3 eye = irisDiffuse * incident + corneaSpecular * reflectedLight;
    col = mix(col, eye, irisVisible);
  }
  if (noseMask > 0.20) {
    float noseSpec = pow(ndh, 42.0) * (0.18 + 0.12 * (1.0 - roughSample));
    col += uSunColor * noseSpec * mix(1.,.38,uDango) * smoothstep(0.20, 0.65, noseMask);
  }

  if (uRetro > 0.5) {
    vec2 p = mod(floor(gl_FragCoord.xy), 2.0);
    float dither = (p.x * 2.0 + p.y - 1.5) / 48.0;
    col = floor((col + dither) * 24.0 + 0.5) / 24.0;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const FUR_VS = `
${APERTURE}
uniform float uBlink;
uniform vec3 uEyeL, uEyeShape;
// Per-vertex tapered ribbon: position.x = side (-1..1), position.y = t (0..1)
// xyz = rest vertex, w = barycentric coordinate of this hair root
attribute vec4 aTriA, aTriB, aTriC;
attribute vec4 aBonesA, aBonesB, aBonesC;
attribute vec3 aRootNorm;
attribute vec3 aRootFlow;
attribute vec2 aRootUv;
attribute vec2 aRootAnatUv;
attribute vec4 aFurParam; // x=lenScale, y=noseMask, z=compressMask, w=sole relief, lid or negative ear tuft
attribute vec4 aSeed;     // x=lenRand, y=liftRand, z=widthRand, w=shadeRand

uniform float uDensityWidth;
uniform float uViewportHeight;

varying vec2 vRootUv;
varying vec2 vRootAnatUv;
varying vec3 vBindPos;
varying vec3 vWorldPos;
varying vec3 vPerturbedN;
varying vec3 vWorldDir;
varying float vAlpha;
varying float vFeather;
varying float vT;
varying float vSide;
varying float vHalfWidth;
varying float vPress;
varying float vShadeRand;

${COMMON_SKIN_GLSL}

// Integer part stores the bone ID; the fractional part stores half its
// weight (so even a full weight cannot round up to the next ID).
mat4 skinCorner(vec4 codes, float bary) {
  vec4 w = fract(codes) * 2.0 * bary;
  mat4 m = uBoneMatrices[int(codes.x)] * w.x;
  if (w.y > 0.0) m += uBoneMatrices[int(codes.y)] * w.y;
  if (w.z > 0.0) m += uBoneMatrices[int(codes.z)] * w.z;
  if (w.w > 0.0) m += uBoneMatrices[int(codes.w)] * w.w;
  return m;
}

void main() {
  // Skin each corner first, exactly like the surface, then interpolate.
  // A root on a bending joint may depend on more than four bones.
  mat4 a = skinCorner(aBonesA, aTriA.w);
  mat4 b = skinCorner(aBonesB, aTriB.w);
  mat4 c = skinCorner(aBonesC, aTriC.w);
  mat3 skinR = mat3(a + b + c);
  vec3 p = (a * vec4(relaxedMuzzle(aTriA.xyz), 1.0) + b * vec4(relaxedMuzzle(aTriB.xyz), 1.0) + c * vec4(relaxedMuzzle(aTriC.xyz), 1.0)).xyz;
  vec3 bindPos = aTriA.xyz * aTriA.w + aTriB.xyz * aTriB.w + aTriC.xyz * aTriC.w;
  vec3 n = normalize(skinR * aRootNorm);
  vec3 flow = normalize(skinR * aRootFlow);

  vec3 worldRoot = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldNorm = normalize(mat3(modelMatrix) * n);
  vec3 viewDir = normalize(cameraPosition - worldRoot);

  // Keep a fringe of hairs growing from just behind the silhouette.
  float facing = dot(viewDir, worldNorm);
  if (facing < -0.45 || uRetro > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float eyelash = 1.;
  if(uDango>.5 && bindPos.y<.009 && aFurParam.w>.17) eyelash=0.;
  if (uDango>.5 && bindPos.x>uEyeL.x-.021) {
    vec2 e=(vec2(abs(bindPos.z),bindPos.y)-uEyeL.zy)/uEyeShape.xy;
    if(dot(e,e)<4.85){
      float close=smoothstep(0.,.91,max(uBlink,uHappySquint));
      float gap=aperture(e,close,uHappySquint,uEyeShape.z).z;
      eyelash=smoothstep(mix(-.012,.022,close),mix(.16,.27,close),gap);
    }
  }
  if(uDango>.5 && bindPos.x>.217 && abs(bindPos.z)<.0013 && abs(bindPos.y-uNoseY+.008)<.005) eyelash=0.;
  if ((uDango<.5 && aFurParam.w > .18) || aFurParam.y > .22) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  // Short dense down, medium awn hairs and a sparser layer of guard hairs.
  float feather=uDango*smoothstep(.09,.70,-aFurParam.w);
  vFeather=feather;
  float guard = smoothstep(0.72, 0.97, aSeed.x) * smoothstep(0.22, 0.88, aFurParam.x);
  float strandLen = (0.0056 + 0.0060 * aSeed.x + 0.0048 * guard) * aFurParam.x * eyelash;
  if (strandLen < (uDango>.5 && bindPos.y<.009 ? .00055 : .0011)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float press;
  vec3 strokeVec;
  evalBrushField(bindPos, press, strokeVec);
  float brushMix = min(1.0, press * uSoftness);

  // Neighbouring tips bend together in small irregular tufts. Both the
  // grain and the local variation turn with the skin.
  vec3 waves = sin(bindPos * 722.0 + sin(bindPos.zxy * 269.0) * 1.8);
  vec3 scatter = (aSeed.yzw - 0.5) * (0.25 + 0.14 * guard);
  flow += skinR * (0.134 * waves + scatter);
  flow -= n * dot(flow, n);
  flow /= max(length(flow), 0.001);

  // Flatten along the surface. A reverse stroke bends the tips sideways
  // without flipping the shafts through the normal or stretching their length.
  p -= n * indent(press, aFurParam.z);
  vec3 stroke = skinR * strokeVec;
  vec3 lateral = stroke - n * dot(stroke, n) - flow * dot(stroke, flow);
  vec3 combed = normalize(flow + lateral * (1.54 * brushMix));
  float lift = mix(0.26 + 0.24 * aSeed.y + 0.11 * guard, 0.10, brushMix);
  float velvet=uDango*smoothstep(.172,.234,bindPos.y)*smoothstep(.082,.139,bindPos.x);
  float cheek=velvet*smoothstep(.032,.056,abs(bindPos.z))*(1.-smoothstep(.250,.297,bindPos.y));
  // Dense short down lifts the outline. Long hairs follow the grain,
  // with shorter upright fibres on the cheeks and at the breast.
  float plush=uDango*smoothstep(.008,.034,bindPos.y)*(1.-velvet+.74*cheek);
  lift*=1.-.69*velvet+.29*cheek;
  lift+=plush*(.22-.19*guard-.09*aSeed.x);
  strandLen*=1.-.16*guard*plush;
  if(uDango>.5) lift+=.32*(1.-smoothstep(.003,.009,bindPos.y));
  // The broad cheek follows the jaw towards the throat. Lay the outer
  // coat down on this arc without flattening the bib or the ear tufts.
  float fringe = cheek*smoothstep(.054,.068,abs(bindPos.z))*
    smoothstep(.212,.234,bindPos.y)*(1.-smoothstep(.189,.211,bindPos.x))*
    smoothstep(.127,.155,bindPos.x);
  lift*=1.-.42*fringe;
  lift=mix(lift,.32+.16*aSeed.y,feather);
  strandLen*=1.+.26*feather;
  strandLen*=1.-.24*brushMix;
  vec3 d = normalize(combed + n * lift);

  float side = position.x; // -1 or +1
  float t = position.y;    // 0 (root) .. 1 (razor-fine silky tip)

  // The base rises from the skin and the tip curves back towards it.
  vec3 bow = n * (0.31 + 0.16 * aSeed.y) + cross(n, combed) * (0.15 * (aSeed.z - 0.5));
  bow *= (1.0 - 0.80 * brushMix)*(1.-.52*velvet);
  vec3 localTip = p + strandLen * (d * t + t * (1.0 - t) * bow);
  localTip.y = max(0.0005, localTip.y);

  vec3 worldPos = (modelMatrix * vec4(localTip, 1.0)).xyz;
  vec3 worldDir = normalize(mat3(modelMatrix) * (d + (1.0 - 2.0 * t) * bow));
  // A consistent across-axis prevents a ribbon flipping on itself when
  // the viewing direction passes through a curved strand's tangent.
  vec3 span = cross(viewDir, normalize(mat3(modelMatrix) * d));
  vec3 across = span / max(length(span), 0.001);

  // Sub-millimetre filaments with a soft taper, even at portrait zoom.
  float camDist = length(cameraPosition - worldPos);
  float baseW = (0.000095 + 0.000079 * aSeed.z + camDist * 0.000093) *
    uDensityWidth * (0.94 + 0.12 * guard);
  baseW*=(1.-.39*feather)*(1.+.24*plush);
  float taper = 1.0 - 0.27 * t - 0.70 * t * t;
  // Include the subpixel footprint so fine tips still rasterize between
  // sample centres. The fragment stage integrates their true coverage.
  float depth = -(viewMatrix * vec4(worldPos, 1.0)).z;
  float pixel = max(0.000001, 2.0 * depth / (uViewportHeight * projectionMatrix[1][1]));
  vHalfWidth = min(0.65, baseW / pixel) * taper;
  vSide = side * (vHalfWidth + 0.72);
  worldPos += across * (vSide * pixel);

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);

  vTabby = aTabby;
  vRootUv = aRootUv;
  vRootAnatUv = aRootAnatUv;
  vBindPos = bindPos;
  vWorldPos = worldPos;
  vPerturbedN = normalize(worldNorm + worldDir * 0.13);
  vWorldDir = worldDir;
  vT = t;
  vPress = press;
  vShadeRand = 0.78 * aSeed.w + 0.14 * guard + 0.08 * (0.5 + 0.5 * waves.y);
  vAlpha = (0.72 + 0.16 * aSeed.x) * smoothstep(-0.45, 0.025, facing) * smoothstep(0.05, 0.25, length(span));
}
`

const FUR_FS = `
${COAT_LIGHT_GLSL}
${pigmentGLSL}
uniform sampler2D uBaseColorTex;
uniform sampler2D uCustomCoatTex;
uniform float uUseCustomCoat;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;

varying vec2 vRootUv;
varying vec2 vRootAnatUv;
varying vec3 vBindPos;
varying vec3 vWorldPos;
varying vec3 vPerturbedN;
varying vec3 vWorldDir;
varying float vAlpha;
varying float vFeather;
varying float vT;
varying float vSide;
varying float vHalfWidth;
varying float vPress;
varying float vShadeRand;

void main() {
  if (vAlpha <= 0.01) discard;
  float edgeFade = smoothstep(-0.72, 0.72, vSide + vHalfWidth)
                 - smoothstep(-0.72, 0.72, vSide - vHalfWidth);
  float tipFade = 1.0 - 0.44 * vT * vT * vT;
  float a = vAlpha * edgeFade * tipFade * (0.34 + 0.66*smoothstep(0.0,0.25,vT));
  if (a < 0.012) discard;

  // Sample coat pigment IN FRAGMENT SHADER so hardware SRGB8_ALPHA8 -> linear decode matches UNDERCOAT_FS 100%!
  vec3 albedo = uUseCustomCoat > 0.5
    ? texture2D(uCustomCoatTex, vRootAnatUv).rgb
    : coatPigment(texture2D(uBaseColorTex, vRootUv).rgb, vBindPos);
  if (uDango>.5) albedo=mix(albedo,vec3(.97,.936,.87),1.-smoothstep(.004,.009,vBindPos.y));
  if(uDango>.5 && uUseCustomCoat<.5) albedo=agouti(albedo,vShadeRand,vT);
  albedo=mix(albedo,vec3(.89,.932,.992),vFeather*(.61+.34*smoothstep(0.,.45,vT)));
  // Pigment varies along the grain rather than as pixel-sized noise.
  float velvet=muzzleVelvet(vBindPos);
  albedo *= mix(mix(.53,1.53,vShadeRand),mix(.81,1.2,vShadeRand),velvet);

  vec3 n = normalize(vPerturbedN);
  vec3 v = normalize(cameraPosition - vWorldPos);
  vec3 tangent = normalize(vWorldDir);

  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.42, 1.0, ndl);
  float skyFactor = n.y * 0.38 + 0.62;
  vec3 ambient = mix(uGroundColor, uSkyColor, skyFactor);

  float rootAO = mix(0.65, 1.12, smoothstep(0.0, 0.75, vT));

  // Broad anisotropic highlights with more light reaching the exposed ends.
  vec3 H = normalize(uSunDir + v);
  float tDotH = dot(tangent, H);
  float sinTH = sqrt(max(0.0, 1.0 - tDotH * tDotH));
  vec3 sheenTint = albedo * 0.94 + vec3(0.034);
  float specPrimary = pow(sinTH, 20.0) * (0.11 + 0.14 * vPress);
  float specWarm = pow(sinTH, 5.0) * 0.075;

  // Forward-scattered warm light along the silhouette.
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.8) * (0.36 + 0.64 * max(0.0, ndl + 0.35));
  vec3 rimTint = albedo * 1.1 + vec3(0.04);
  vec3 rimGlow = uSunColor * rimTint * rim * (0.16 + .08*uDango + 0.48 * vT);

  // Tactile soft plush shadow directly in the velvet furrow beneath petting fingertips
  float pressShade = 1.0 - 0.34 * min(1.0, vPress) * (1.0 - 0.42 * vT);

  vec3 col = albedo * (coatLight(vWorldPos,n,wrapDiff,ambient,uSunDir,uSunColor)+muzzleBounce(vBindPos,n))
    * mix(rootAO,1.,.63*velvet) * pressShade;
  col += uSunColor * sheenTint * (specPrimary + specWarm) * (0.38 + 0.62 * wrapDiff) * (0.45 + 0.55 * vT);
  col += rimGlow;

  // Edge coverage affects RGB only. The canvas keeps its original opaque alpha.
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 256 KiB before mipmaps, reused for both scales of fine undercoat.
function makeNapTexture() {
  const size = 64
  const noise = new Uint8Array(size ** 3)
  const rng = mulberry32(714)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(rng() * 256)
  const volume = new THREE.Data3DTexture(noise, size, size, size)
  volume.format = THREE.RedFormat
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping
  volume.generateMipmaps = true
  volume.magFilter = THREE.LinearFilter
  volume.minFilter = THREE.LinearMipmapLinearFilter
  volume.needsUpdate = true
  return volume
}

export class PetFurSystem {
  group = new THREE.Group()
  undercoatMesh!: THREE.Mesh
  furMesh!: THREE.Mesh
  undercoatMat!: THREE.ShaderMaterial
  furMat!: THREE.ShaderMaterial

  private brushPosArr: THREE.Vector4[]
  private brushDirArr: THREE.Vector3[]
  private headCenter = new THREE.Vector3()
  private worldBasis = new THREE.Matrix3()
  private posedHead = new THREE.Vector3()
  private strandCount = DEFAULT_STRANDS
  private totalAllocatedStrands = MAX_STRANDS
  private dummyTex: THREE.DataTexture

  constructor(
    surface: GlbPetSurfaceData,
    customCoatTex: THREE.Texture | null,
    morph: PetMorphology
  ) {
    const isMobileLike = typeof window !== 'undefined' && (
      window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 540
    )
    if (isMobileLike) {
      this.totalAllocatedStrands = 76000
      this.strandCount = 58000
    }
    this.dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    this.dummyTex.needsUpdate = true
    this.brushPosArr = Array.from({ length: MAX_BRUSH_POINTS }, () => new THREE.Vector4(0, 0, 0, 0))
    this.brushDirArr = Array.from({ length: MAX_BRUSH_POINTS }, () => new THREE.Vector3())
    this.build(surface, customCoatTex, morph)
  }

  private measureSoles(positions: Float32Array) {
    const boxes = Array.from({ length: 4 }, () => new THREE.Box2())
    const point = new THREE.Vector2()
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] > 0.006) continue
      const x = positions[i], z = positions[i + 2]
      boxes[(x > 0 ? 0 : 2) + (z > 0 ? 0 : 1)].expandByPoint(point.set(x, z))
    }
    return boxes.map(box => {
      const c = box.getCenter(new THREE.Vector2())
      const half = box.getSize(new THREE.Vector2()).multiplyScalar(0.5)
      return new THREE.Vector4(c.x, c.y, Math.max(0.01, half.x), Math.max(0.01, half.y))
    })
  }

  private createSharedUniforms(
    surface: GlbPetSurfaceData,
    customCoatTex: THREE.Texture | null,
    morph: PetMorphology
  ) {
    const boneMats = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4())
    return {
      uBoneMatrices: { value: boneMats },
      uBrushPos: { value: this.brushPosArr },
      uBrushDir: { value: this.brushDirArr },
      uNap: { value: makeNapTexture() },
      uHeadShadow: { value: new THREE.Vector4() },
      uBaseColorTex: { value: surface.baseColorTex },
      uNormalTex: { value: surface.normalTex ?? this.dummyTex },
      uRoughnessTex: { value: surface.roughnessTex ?? this.dummyTex },
      uCustomCoatTex: { value: customCoatTex ?? this.dummyTex },
      uHasNormalMap: { value: surface.normalTex ? 1.0 : 0.0 },
      uHasRoughnessMap: { value: surface.roughnessTex ? 1.0 : 0.0 },
      uUseCustomCoat: { value: customCoatTex ? 1.0 : 0.0 },
      uFrontPortrait: { value: surface.rig.modelKey === 'dango' && morph.photoProjection === 'front' ? 1 : 0 },
      uSoles: { value: this.measureSoles(surface.positions) },
      uPadColor: { value: new THREE.Color(morph.pawPadColor) },
      uDango: { value: surface.rig.modelKey === 'dango' ? 1 : 0 },
      uChestnut: { value: morph.coatStyle === 'chestnut' ? 1 : 0 },
      uEyeColor: { value: new THREE.Color(morph.eyeColor) },
      uNoseY: { value: surface.face.nose[1] },
      uNoseColor: { value: new THREE.Color(morph.noseColor) },
      uEyeL: { value: new THREE.Vector3(...surface.face.eyeL) },
      uEyeR: { value: new THREE.Vector3(...surface.face.eyeR) },
      uEyeShape: { value: new THREE.Vector3(...surface.face.eyeShapeL) },
      uCatEye: { value: surface.isCurledBackTail ? 0 : 1 },
      uFollicles: { value: new Float32Array(surface.face.follicles?.flat() ?? Array(36).fill(0)) },
      uCorneaDepth: { value: surface.face.corneaDepth ?? 0 },
      uOrbitAngle: { value: surface.face.orbitAngle ?? 0 },
      uGaze: { value: new THREE.Vector2() },
      uPupilWidth: { value: morph.coatStyle === 'chestnut' ? 0.263 : 0.41 },
      uHeadBasis: { value: new THREE.Matrix3() },
      uLidColor: { value: new THREE.Color().setRGB(...surface.face.lidColor) },
      uBlink: { value: 0.0 },
      uHappySquint: { value: 0.0 },
      uSoftness: { value: morph.furSoftness },
      uRetro: { value: 0 },
      uDensityWidth: { value: 1.0 },
      uViewportHeight: { value: 1080 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uSunColor: { value: new THREE.Color('#fff1d4') },
      uSkyColor: { value: new THREE.Color('#dce6f2') },
      uGroundColor: { value: new THREE.Color('#c89c78') }
    }
  }

  build(surface: GlbPetSurfaceData, customCoatTex: THREE.Texture | null, morph: PetMorphology) {
    this.dispose()
    const shared = this.createSharedUniforms(surface, customCoatTex, morph)
    this.headCenter.set(...surface.rig.head)
    if (surface.rig.modelKey !== 'dango') this.headCenter.x -= 0.012

    // 1. High-Detail Sculpted PBR Undercoat Mesh (normal-mapped, live blink/squint, face-safe!)
    this.undercoatMat = new THREE.ShaderMaterial({
      vertexShader: UNDERCOAT_VS,
      fragmentShader: UNDERCOAT_FS,
      uniforms: shared
    })
    surface.geometry.setAttribute('aFurFlow', new THREE.BufferAttribute(surface.furFlows, 3))
    this.undercoatMesh = new THREE.Mesh(surface.geometry, this.undercoatMat)
    this.undercoatMesh.frustumCulled = false
    this.group.add(this.undercoatMesh)

    // 2. GPU Instanced Velvety Micro-Fur Ribbons (sampled ONLY on furred triangles — eyes & nose stay 100% crisp!)
    const ribbonGeo = new THREE.InstancedBufferGeometry()
    const segs = 3
    const rPos: number[] = []
    const rIdx: number[] = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      rPos.push(-1, t, 0, 1, t, 0)
      if (s < segs) {
        const b = s * 2
        rIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
      }
    }
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3))
    ribbonGeo.setIndex(rIdx)

    const { positions, normals, uvs, anatUvs, skinIndices, skinWeights, furParams, furFlows, indices } = surface
    const triCount = indices.length / 3
    const cdf = new Float32Array(triCount)
    let totalArea = 0

    for (let t = 0; t < triCount; t++) {
      const i0 = indices[t * 3]
      const i1 = indices[t * 3 + 1]
      const i2 = indices[t * 3 + 2]

      // Keep Dango’s lid roots available for closed eyes.
      const avgFurLen = (furParams[i0 * 4] + furParams[i1 * 4] + furParams[i2 * 4]) / 3
      const maxEye = Math.max(furParams[i0 * 4 + 3], furParams[i1 * 4 + 3], furParams[i2 * 4 + 3])
      const maxNose = Math.max(furParams[i0 * 4 + 1], furParams[i1 * 4 + 1], furParams[i2 * 4 + 1])
      if (avgFurLen < 0.08 || (surface.rig.modelKey !== 'dango' && maxEye > 0.63) || maxNose > 0.30) {
        cdf[t] = totalArea
        continue
      }

      const ax = positions[i1 * 3] - positions[i0 * 3]
      const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1]
      const az = positions[i1 * 3 + 2] - positions[i0 * 3 + 2]
      const bx = positions[i2 * 3] - positions[i0 * 3]
      const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1]
      const bz = positions[i2 * 3 + 2] - positions[i0 * 3 + 2]
      const cx = ay * bz - az * by
      const cy = az * bx - ax * bz
      const cz = ax * by - ay * bx
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz)
      // Boost strand density on underside/belly/chest so Sit & Belly Roll stay 100% plush & gap-free!
      const avgNy = (normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1]) / 3
      const bellyBoost = avgNy < 0.1 ? 1.55 : 1.0
      // Feather density past the sole and up the heel. A step in the
      // sampling rate here leaves a bare ring in oblique paw closeups.
      const height = (positions[3*i0+1] + positions[3*i1+1] + positions[3*i2+1]) / 3
      const toeDensity = surface.rig.modelKey === 'dango'
        ? 1 + 9.4 * (1 - THREE.MathUtils.smoothstep(height, .006, .015)) : 1
      const weight = toeDensity * (avgFurLen > 0.7 ? 1.15 : 1.0) * bellyBoost * (furParams[i0*4+3] < -.075 ? 2.8 : 1)
      totalArea += area * weight
      cdf[t] = totalArea
    }

    const N = this.totalAllocatedStrands
    const corners = Array.from({ length: 3 }, () => new Float32Array(N * 4))
    const influences = Array.from({ length: 3 }, () => new Float32Array(N * 4))
    const pigment = surface.geometry.getAttribute("aTabby")?.array
    const roots = new Float32Array(N * 3)
    const aRootNorm = new Float32Array(N * 3)
    const aRootFlow = new Float32Array(N * 3)
    const aRootUv = new Float32Array(N * 2)
    const aRootAnatUv = new Float32Array(N * 2)
    const aFurP = new Float32Array(N * 4)
    const aSeed = new Float32Array(N * 4)

    // Pack one rest vertex and all four influences per corner. Float32 stores
    // the residual weight to within a few ppm at our current bone count.
    const writeCorner = (corner: number, p4: number, v: number, bary: number) => {
      const dst = corners[corner]
      dst[p4] = positions[v * 3]
      dst[p4 + 1] = positions[v * 3 + 1]
      dst[p4 + 2] = positions[v * 3 + 2]
      dst[p4 + 3] = bary
      for (let i = 0; i < 4; i++) {
        influences[corner][p4 + i] = skinIndices[v * 4 + i] + 0.5 * skinWeights[v * 4 + i]
      }
    }
    const rng = mulberry32(20261221)

    for (let s = 0; s < N; s++) {
      const target = rng() * totalArea
      let lo = 0, hi = triCount - 1
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (cdf[mid] < target) lo = mid + 1
        else hi = mid
      }
      const i0 = indices[lo * 3]
      const i1 = indices[lo * 3 + 1]
      const i2 = indices[lo * 3 + 2]

      let r1 = rng(), r2 = rng()
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2 }
      const w0 = 1 - r1 - r2, w1 = r1, w2 = r2

      const p3 = s * 3
      const p4 = s * 4
      if (pigment) for (let k=0;k<3;k++) {
        roots[p3+k] = pigment[3*i0+k]*w0 + pigment[3*i1+k]*w1 + pigment[3*i2+k]*w2
      }
      writeCorner(0, p4, i0, w0)
      writeCorner(1, p4, i1, w1)
      writeCorner(2, p4, i2, w2)

      const nx = normals[i0 * 3] * w0 + normals[i1 * 3] * w1 + normals[i2 * 3] * w2
      const ny = normals[i0 * 3 + 1] * w0 + normals[i1 * 3 + 1] * w1 + normals[i2 * 3 + 1] * w2
      const nz = normals[i0 * 3 + 2] * w0 + normals[i1 * 3 + 2] * w1 + normals[i2 * 3 + 2] * w2
      const nl = Math.hypot(nx, ny, nz) || 1
      aRootNorm[p3] = nx / nl; aRootNorm[p3 + 1] = ny / nl; aRootNorm[p3 + 2] = nz / nl

      const fx = furFlows[i0 * 3] * w0 + furFlows[i1 * 3] * w1 + furFlows[i2 * 3] * w2
      const fy = furFlows[i0 * 3 + 1] * w0 + furFlows[i1 * 3 + 1] * w1 + furFlows[i2 * 3 + 1] * w2
      const fz = furFlows[i0 * 3 + 2] * w0 + furFlows[i1 * 3 + 2] * w1 + furFlows[i2 * 3 + 2] * w2
      const fl = Math.hypot(fx, fy, fz) || 1
      aRootFlow[p3] = fx / fl; aRootFlow[p3 + 1] = fy / fl; aRootFlow[p3 + 2] = fz / fl

      // Native glTF UV (atlas islands stay inside triangle -> direct linear interpolation!)
      aRootUv[s * 2]     = uvs[i0 * 2] * w0 + uvs[i1 * 2] * w1 + uvs[i2 * 2] * w2
      aRootUv[s * 2 + 1] = uvs[i0 * 2 + 1] * w0 + uvs[i1 * 2 + 1] * w1 + uvs[i2 * 2 + 1] * w2

      // Anatomical cylindrical Photo-to-3D UV with seamless V wrap!
      aRootAnatUv[s * 2] = anatUvs[i0 * 2] * w0 + anatUvs[i1 * 2] * w1 + anatUvs[i2 * 2] * w2
      const v0 = anatUvs[i0 * 2 + 1], v1 = anatUvs[i1 * 2 + 1], v2 = anatUvs[i2 * 2 + 1]
      const v1Adj = Math.abs(v1 - v0) > 0.5 ? v1 + (v0 > 0.5 ? 1 : -1) : v1
      const v2Adj = Math.abs(v2 - v0) > 0.5 ? v2 + (v0 > 0.5 ? 1 : -1) : v2
      let vInterp = v0 * w0 + v1Adj * w1 + v2Adj * w2
      vInterp = ((vInterp % 1) + 1) % 1
      aRootAnatUv[s * 2 + 1] = vInterp

      aFurP[p4]     = furParams[i0 * 4] * w0 + furParams[i1 * 4] * w1 + furParams[i2 * 4] * w2
      aFurP[p4 + 1] = furParams[i0 * 4 + 1] * w0 + furParams[i1 * 4 + 1] * w1 + furParams[i2 * 4 + 1] * w2
      aFurP[p4 + 2] = furParams[i0 * 4 + 2] * w0 + furParams[i1 * 4 + 2] * w1 + furParams[i2 * 4 + 2] * w2
      aFurP[p4 + 3] = furParams[i0 * 4 + 3] * w0 + furParams[i1 * 4 + 3] * w1 + furParams[i2 * 4 + 3] * w2

      aSeed[p4]     = rng()
      aSeed[p4 + 1] = rng()
      aSeed[p4 + 2] = rng()
      aSeed[p4 + 3] = rng()
    }

    for (let i = 0; i < 3; i++) {
      const suffix = 'ABC'[i]
      ribbonGeo.setAttribute('aTri' + suffix, new THREE.InstancedBufferAttribute(corners[i], 4))
      ribbonGeo.setAttribute('aBones' + suffix, new THREE.InstancedBufferAttribute(influences[i], 4))
    }
    if (pigment) ribbonGeo.setAttribute('aTabby',new THREE.InstancedBufferAttribute(roots,3))
    ribbonGeo.setAttribute('aRootNorm', new THREE.InstancedBufferAttribute(aRootNorm, 3))
    ribbonGeo.setAttribute('aRootFlow', new THREE.InstancedBufferAttribute(aRootFlow, 3))
    ribbonGeo.setAttribute('aRootUv', new THREE.InstancedBufferAttribute(aRootUv, 2))
    ribbonGeo.setAttribute('aRootAnatUv', new THREE.InstancedBufferAttribute(aRootAnatUv, 2))
    ribbonGeo.setAttribute('aFurParam', new THREE.InstancedBufferAttribute(aFurP, 4))
    ribbonGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 4))
    ribbonGeo.instanceCount = this.strandCount

    this.furMat = new THREE.ShaderMaterial({
      vertexShader: FUR_VS,
      fragmentShader: FUR_FS,
      uniforms: shared,
      // Draw after the translucent curtain so it cannot cover hairs
      // protruding beyond the opaque body when the camera turns.
      transparent: true,
      forceSinglePass: true,
      // Blend fine edges over the undercoat but preserve destination alpha. Writing
      // a fractional alpha with coverage on ANGLE can expose the bright page below.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      // The solid undercoat already rejects hidden strands. A barely visible
      // edge must not occlude the full centre of a neighbouring hair.
      depthWrite: false,
      side: THREE.DoubleSide
    })
    this.furMesh = new THREE.Mesh(ribbonGeo, this.furMat)
    const viewport = new THREE.Vector4()
    this.furMesh.onBeforeRender = renderer => {
      shared.uViewportHeight.value = Math.max(1, renderer.getCurrentViewport(viewport).w)
    }
    this.furMesh.renderOrder = 1
    this.furMesh.frustumCulled = false
    this.group.add(this.furMesh)
  }

  setStrandCount(count: number) {
    this.strandCount = Math.max(MIN_STRANDS, Math.min(this.totalAllocatedStrands, Math.round(count)))
    if (this.furMesh) {
      ;(this.furMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.strandCount
      const ratio = DEFAULT_STRANDS / this.strandCount
      this.furMat.uniforms.uDensityWidth.value = Math.min(1.55, Math.sqrt(ratio))
    }
  }

  getStrandCount(): number {
    return this.strandCount
  }

  setRetro(enabled: boolean) {
    const val = enabled ? 1.0 : 0.0
    if (this.undercoatMat) this.undercoatMat.uniforms.uRetro.value = val
    if (this.furMesh) this.furMesh.visible = !enabled
  }

  setLighting(sunDir: THREE.Vector3, sunColor: THREE.Color, skyColor: THREE.Color, groundColor: THREE.Color) {
    for (const mat of [this.undercoatMat, this.furMat]) {
      if (!mat) continue
      mat.uniforms.uSunDir.value.copy(sunDir)
      mat.uniforms.uSunColor.value.copy(sunColor)
      mat.uniforms.uSkyColor.value.copy(skyColor)
      mat.uniforms.uGroundColor.value.copy(groundColor)
    }
  }

  update(
    _time: number,
    boneMatrices: THREE.Matrix4[],
    brushTrail: BrushPoint[],
    blink: number,
    happySquint: number,
    dance = 0
  ) {
    if (!this.undercoatMat || !this.furMat) return
    for (let i = 0; i < MAX_BRUSH_POINTS; i++) {
      const bp = brushTrail[i]
      if (bp && bp.strength > 0.005) {
        this.brushPosArr[i].set(bp.x, bp.y, bp.z, bp.strength)
        this.brushDirArr[i].set(bp.dx, bp.dy, bp.dz)
      } else {
        this.brushPosArr[i].set(0, 0, 0, 0)
      }
    }

    // Both materials share these uniforms, including the live brush arrays.
    const u = this.undercoatMat.uniforms
    this.group.updateWorldMatrix(true, false)
    this.posedHead.copy(this.headCenter).applyMatrix4(boneMatrices[4]).applyMatrix4(this.group.matrixWorld)
    u.uHeadShadow.value.set(this.posedHead.x, this.posedHead.y, this.posedHead.z, (u.uDango.value ? .073 : .061) * boneMatrices[4].getMaxScaleOnAxis())
    u.uHeadBasis.value.setFromMatrix4(boneMatrices[4]).premultiply(this.worldBasis.setFromMatrix4(this.group.matrixWorld))
    // Coupled fixation shifts. Use the same offset on both irises and
    // keep the reflected window fixed in the room.
    const fixation=Math.tanh(3.4*Math.sin(_time*1.29+.56*Math.sin(_time*.84)))
    u.uGaze.value.set(.046*fixation,.023*Math.sin(_time*.96)).multiplyScalar(1-happySquint)
    const restingPupil = u.uChestnut.value ? 0.263 : 0.41
    u.uPupilWidth.value = u.uDango.value ? Math.min(.65,.501 + .149 * happySquint + .028 * dance) : restingPupil + (0.69 - restingPupil) * dance
    u.uBlink.value = blink
    u.uHappySquint.value = happySquint
    const mats = u.uBoneMatrices.value as THREE.Matrix4[]
    for (let i = 0; i < BONE_COUNT; i++) mats[i].copy(boneMatrices[i])
  }

  dispose() {
    if (this.undercoatMesh) {
      this.group.remove(this.undercoatMesh)
      this.undercoatMesh.geometry.dispose()
      this.undercoatMat.uniforms.uNap.value.dispose()
      this.undercoatMat.dispose()
    }
    if (this.furMesh) {
      this.group.remove(this.furMesh)
      this.furMesh.geometry.dispose()
      this.furMat.dispose()
    }
  }
}
