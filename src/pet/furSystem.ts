import * as THREE from 'three'
import type { BrushPoint, PetMorphology } from '../types'
import { BONE_COUNT } from './skeleton'
import type { GlbPetSurfaceData } from './glbCatLoader'

export const MAX_BRUSH_POINTS = 8
export const MAX_STRANDS = 148000
export const DEFAULT_STRANDS = 122000
export const MIN_STRANDS = 48000

const COMMON_SKIN_GLSL = `
uniform mat4 uBoneMatrices[${BONE_COUNT}];
uniform vec4 uBrushPos[${MAX_BRUSH_POINTS}];   // xyz = pet-local point, w = active strength (0..1)
uniform vec4 uBrushDir[${MAX_BRUSH_POINTS}];   // xyz = stroke direction, w = radius
uniform float uTime;
uniform float uSoftness;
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

void evalBrushField(
  vec3 localPos,
  out float press,
  out vec3 strokeVec,
  out vec3 splayVec,
  out float ripple
) {
  press = 0.0;
  strokeVec = vec3(0.0);
  splayVec = vec3(0.0);
  ripple = 0.0;
  for (int i = 0; i < ${MAX_BRUSH_POINTS}; i++) {
    float s = uBrushPos[i].w;
    if (s <= 0.001) continue;
    vec3 diff = localPos - uBrushPos[i].xyz;
    float r = max(0.030, uBrushDir[i].w);
    float d2 = dot(diff, diff);
    float g = s * exp(-d2 / (r * r));
    press += g;
    strokeVec += uBrushDir[i].xyz * g;
    float dist = sqrt(d2 + 1e-6);
    // Gentle silky outward parting halo strictly around fingertip contact
    float partWeight = g * smoothstep(0.0, r * 0.45, dist) * (1.0 - smoothstep(r * 0.45, r * 1.45, dist));
    splayVec += (diff / dist) * partWeight;
    ripple += g * sin(dist * 58.0 - uTime * 7.5) * 0.055;
  }
  press = min(1.05, press);
}
`

const UNDERCOAT_VS = `
attribute vec2 aAnatUv;
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aFurParam; // x=furLen, y=noseMask, z=compressMask, w=eyeMask

varying vec2 vUv;
varying vec2 vAnatUv;
varying vec3 vBindPos;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;
varying vec3 vWorldStroke;

${COMMON_SKIN_GLSL}

void main() {
  mat4 skinM = computeSkinMatrix(aSkinIndex, aSkinWeight);
  vec3 posedPos = (skinM * vec4(position, 1.0)).xyz;
  vec3 posedNorm = normalize(mat3(skinM) * normal);

  float press, ripple;
  vec3 strokeVec, splayVec;
  evalBrushField(posedPos, press, strokeVec, splayVec, ripple);

  // Strictly masked soft cushion compression:
  // ZERO on face, eyes, nose, ears & paws (aFurParam.z == 0 -> NEVER caves in head or exposes eyeballs!)
  // Gentle 3.2mm plush dent on soft back, flanks, chest ruff & belly!
  float indent = 0.0032 * uSoftness * aFurParam.z * min(1.0, press);
  posedPos -= posedNorm * indent;
  posedPos.y = max(0.0005, posedPos.y);

  vec4 worldPos = modelMatrix * vec4(posedPos, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * posedNorm);
  vBindPos = position;
  vUv = uv;
  vAnatUv = aAnatUv;
  vFurParam = aFurParam;
  vPress = press;

  vec3 tanStroke = strokeVec - posedNorm * dot(strokeVec, posedNorm);
  vWorldStroke = mat3(modelMatrix) * tanStroke;

  vec4 clip = projectionMatrix * viewMatrix * worldPos;
  if (uRetro > 0.5) {
    vec2 grid = vec2(160.0, 120.0);
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`

const UNDERCOAT_FS = `
uniform sampler2D uBaseColorTex;
uniform sampler2D uNormalTex;
uniform sampler2D uRoughnessTex;
uniform sampler2D uCustomCoatTex;
uniform float uHasNormalMap;
uniform float uHasRoughnessMap;
uniform float uUseCustomCoat;
uniform vec3 uEyeColor;
uniform vec3 uNoseColor;
uniform vec3 uEyeL;
uniform vec3 uEyeR;
uniform float uEyeRadius;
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
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vFurParam;
varying float vPress;
varying vec3 vWorldStroke;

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
  float eyeMask = vFurParam.w;
  float noseMask = vFurParam.y;
  float furRegionRaw = smoothstep(0.04, 0.25, vFurParam.x);
  // Soft velvety normal bump on furred skin; crisp micro-detail on sculpted eyes & nose!
  float normStrength = mix(0.62, 0.20, furRegionRaw);
  vec3 n = perturbNormal(baseN, vWorldPos, vUv, normStrength);
  vec3 v = normalize(cameraPosition - vWorldPos);

  float roughSample = uHasRoughnessMap > 0.5 ? texture2D(uRoughnessTex, vUv).g : 0.84;

  // Base PBR texture from realistic 19.5k-tri GLB (already linear via SRGB8_ALPHA8!)
  vec3 nativeCol = texture2D(uBaseColorTex, vUv).rgb;
  vec3 albedo = nativeCol;

  // Gently warm overly neon-green eye iris pixels toward soulful sunlit jade-hazel!
  if (uUseCustomCoat < 0.5 && eyeMask > 0.25) {
    float neonGreen = smoothstep(0.06, 0.26, albedo.g - max(albedo.r, albedo.b));
    vec3 warmJade = vec3(albedo.g * 0.42 + albedo.r * 0.65, albedo.g * 0.72, albedo.b * 0.85 + albedo.g * 0.14);
    albedo = mix(albedo, warmJade, neonGreen * 0.58 * smoothstep(0.25, 0.65, eyeMask));
  }

  // For Photo-to-3D custom pets: project user's real pet photo colors onto the 19.5k-tri furred body
  // while preserving crisp sculpted eyes (custom iris tinted!) and glossy wet nose leather!
  if (uUseCustomCoat > 0.5) {
    vec3 photoCol = texture2D(uCustomCoatTex, vAnatUv).rgb;
    float nativeLum = dot(nativeCol, vec3(0.299, 0.587, 0.114));
    float detailMod = clamp(0.88 + nativeLum * 0.24, 0.86, 1.12);
    vec3 coatPhoto = photoCol * detailMod;

    float pupilKeep = smoothstep(0.04, 0.22, nativeLum);
    vec3 tintedEye = mix(nativeCol * 0.65, uEyeColor * (0.60 + 0.55 * nativeLum), pupilKeep);
    vec3 tintedNose = uNoseColor * (0.72 + 0.42 * nativeLum);

    albedo = coatPhoto;
    albedo = mix(albedo, tintedNose, smoothstep(0.25, 0.72, noseMask));
    albedo = mix(albedo, tintedEye, smoothstep(0.25, 0.65, eyeMask));
  }

  // --- CONFORMAL ANIMATED EYELID BLINK & BLISSFUL PETTING SQUINT (^_^) ---
  // Zero floating spheres! Eyelids glide directly over the sculpted GLB eye sockets!
  float lidCover = 0.0;
  float lashCrease = 0.0;
  if (eyeMask > 0.05 && (uBlink > 0.01 || uHappySquint > 0.01)) {
    vec3 eyeC = vBindPos.z >= 0.0 ? uEyeL : uEyeR;
    float dy = (vBindPos.y - eyeC.y) / max(0.007, uEyeRadius);
    float dz = (vBindPos.z - eyeC.z) / max(0.007, uEyeRadius);
    float r2 = dy * dy + dz * dz;
    if (r2 < 1.35) {
      float shut = clamp(max(uBlink, uHappySquint * 0.90), 0.0, 1.0);
      float happyArc = 0.28 * uHappySquint * clamp(1.0 - dz * dz * 0.95, 0.0, 1.0);
      float meetY = -0.18 + happyArc;
      float upperEdge = mix(1.12, meetY, shut);
      float lowerEdge = mix(-1.12, meetY - 0.04, uHappySquint * 0.58 + uBlink * 0.18);

      float topLid = smoothstep(upperEdge - 0.10, upperEdge + 0.08, dy);
      float botLid = 1.0 - smoothstep(lowerEdge - 0.08, lowerEdge + 0.10, dy);
      float socketFade = 1.0 - smoothstep(0.80, 1.28, sqrt(r2));
      lidCover = clamp((topLid + botLid) * socketFade * smoothstep(0.08, 0.40, eyeMask), 0.0, 1.0);

      float edgeDist = min(abs(dy - upperEdge), abs(dy - lowerEdge));
      lashCrease = exp(-edgeDist * edgeDist * 130.0) * shut * socketFade * smoothstep(0.18, 0.48, eyeMask);
    }
  }

  vec3 lidCol = uUseCustomCoat > 0.5 ? texture2D(uCustomCoatTex, vAnatUv).rgb * 0.94 : uLidColor;
  albedo = mix(albedo, lidCol, lidCover);
  albedo = mix(albedo, vec3(0.04, 0.025, 0.02), lashCrease * 0.78);

  // Seamless luminance match between undercoat and silky fur strands!
  float furRegion = furRegionRaw * (1.0 - lidCover * 0.4);
  albedo *= mix(1.0, 0.90, furRegion);

  // Identical balanced linear lighting model to FUR_VS so skin & strands fuse into ONE plush velvet coat!
  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.62, 1.0, ndl);
  vec3 ambient = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
  float floorAO = mix(0.84, 1.0, smoothstep(0.0, 0.038, vWorldPos.y));
  float ndv = clamp(dot(n, v), 0.0, 1.0);

  // Coat-tinted soft velvet rim halo
  float rim = pow(1.0 - ndv, 3.2) * (0.28 + 0.72 * max(0.0, ndl + 0.35));
  vec3 rimTint = albedo * 1.15 + vec3(0.02);
  vec3 rimGlow = uSunColor * rimTint * rim * mix(0.04, 0.13, furRegion);

  // Tactile velvet brushing sheen directly on the skin coat so combed strokes look silky & continuous!
  float brushSpec = 0.0;
  float pressShade = 1.0;
  if (vPress > 0.01 && furRegion > 0.1) {
    vec3 H = normalize(uSunDir + v);
    vec3 sDir = length(vWorldStroke) > 1e-4 ? normalize(vWorldStroke) : normalize(cross(n, vec3(0.0, 1.0, 0.1)));
    float tDotH = dot(sDir, H);
    float sinTH = sqrt(max(0.0, 1.0 - tDotH * tDotH));
    brushSpec = pow(sinTH, 16.0) * 0.09 * min(1.0, vPress) * (0.4 + 0.6 * wrapDiff);
    pressShade = 1.0 - 0.18 * min(1.0, vPress);
  }

  vec3 col = albedo * (ambient * 0.56 + uSunColor * wrapDiff * 0.60) * floorAO * pressShade;
  col += uSunColor * mix(albedo, vec3(0.85), 0.08) * brushSpec + rimGlow;

  // Crisp wet cornea & sunlit window catchlight STRICTLY inside the open eyeball!
  vec3 H = normalize(uSunDir + v);
  float ndh = max(0.0, dot(n, H));
  float openEye = smoothstep(0.35, 0.78, eyeMask) * (1.0 - lidCover);
  if (openEye > 0.02) {
    float eyeSpec = pow(ndh, 160.0) * 0.90 + pow(ndh, 36.0) * 0.12;
    vec3 winDir = normalize(vec3(0.32, 0.68, 0.66));
    float winDot = max(0.0, dot(baseN, normalize(winDir + v)));
    float catchlight = smoothstep(0.988, 0.997, winDot) * 0.95;
    col += vec3(1.0, 0.99, 0.96) * (eyeSpec + catchlight) * openEye;
  }
  if (noseMask > 0.20) {
    float noseSpec = pow(ndh, 42.0) * (0.18 + 0.12 * (1.0 - roughSample));
    col += uSunColor * noseSpec * smoothstep(0.20, 0.65, noseMask);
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
// Per-vertex tapered ribbon: position.x = side (-1..1), position.y = t (0..1)
attribute vec3 aRootPos;
attribute vec3 aRootNorm;
attribute vec3 aRootFlow;
attribute vec2 aRootUv;
attribute vec2 aRootAnatUv;
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aFurParam; // x=lenScale, y=noseMask, z=compressMask, w=eyeMask
attribute vec4 aSeed;     // x=lenRand, y=liftRand, z=widthRand, w=shadeRand

uniform float uDensityWidth;

varying vec2 vRootUv;
varying vec2 vRootAnatUv;
varying vec3 vWorldPos;
varying vec3 vPerturbedN;
varying vec3 vWorldDir;
varying float vAlpha;
varying float vT;
varying float vSide;
varying float vPress;
varying float vShadeRand;

${COMMON_SKIN_GLSL}

void main() {
  mat4 skinM = computeSkinMatrix(aSkinIndex, aSkinWeight);
  mat3 skinR = mat3(skinM);

  vec3 p = (skinM * vec4(aRootPos, 1.0)).xyz;
  vec3 n = normalize(skinR * aRootNorm);
  vec3 flow = normalize(skinR * aRootFlow);

  vec3 worldRoot = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldNorm = normalize(mat3(modelMatrix) * n);
  vec3 viewDir = normalize(cameraPosition - worldRoot);

  // Relaxed grazing backface cull so curved belly & flanks stay 100% lushly covered!
  float facing = dot(viewDir, worldNorm);
  if (facing < -0.45 || uRetro > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  // Strictly skip eyes/nose/mouth feature exclusion zones!
  if (aFurParam.w > 0.18 || aFurParam.y > 0.22) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  // Sleek, velvety realistic cat micro-fur (long overlapping silky streams on chest/torso/tail, fine velvet on face/paws!)
  float strandLen = (0.0058 + 0.0050 * aSeed.x + 0.0022 * pow(aSeed.w, 5.0)) * aFurParam.x;
  if (strandLen < 0.0011) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float press, ripple;
  vec3 strokeVec, splayVec;
  evalBrushField(p, press, strokeVec, splayVec, ripple);
  float pClamped = min(1.0, press);

  // Subtle coherent micro-flow clumping (parallel silky cat hair — ZERO chaotic steel wool/coral noise!)
  vec3 tuftJitter = vec3(
    sin(aRootPos.y * 210.0 + aRootPos.z * 160.0),
    cos(aRootPos.z * 190.0 + aRootPos.x * 150.0),
    sin(aRootPos.x * 180.0 + aRootPos.y * 170.0)
  ) * 0.025;

  // Natural sleek coat lay hugging sculpted feline anatomy with guaranteed outward skin clearance!
  float baseLift = 0.24 + 0.10 * aSeed.y;
  float brushMix = clamp(pClamped * 0.94 * uSoftness, 0.0, 0.95);

  // Under petting hand: press smoothly sleek along body contour!
  float liftAmt = mix(baseLift, 0.12, brushMix);
  vec3 naturalDir = normalize(flow + n * liftAmt + (aSeed.yzx - 0.5) * 0.048 + tuftJitter);

  // Subtle living breathing micro-breeze on tips
  float breeze = sin(uTime * 1.6 + aRootPos.x * 14.0 + aRootPos.z * 12.0) * 0.015;
  naturalDir = normalize(naturalDir + vec3(0.0, breeze, breeze * 0.6));

  // === ZERO-FLYING-STRAND + ZERO-SKIN-PENETRATION TANGENTIAL VELVET COMBING ===
  // 1) Root starts 0.8mm cleanly above skin and moves in exact lockstep with plush skin cushion!
  p += n * (0.0008 - 0.0030 * uSoftness * aFurParam.z * pClamped);

  // 2) Project stroke + parting vectors STRICTLY onto local surface tangent plane!
  vec3 tanStroke = strokeVec - n * dot(strokeVec, n);
  vec3 tanSplay  = splayVec  - n * dot(splayVec,  n);
  vec3 combTangent = tanStroke * 1.50 + tanSplay * 0.85;

  vec3 d = naturalDir;
  if (dot(combTangent, combTangent) > 1e-6) {
    vec3 combedDir = normalize(normalize(combTangent) + n * (0.14 * (1.0 - brushMix * 0.35)));
    d = normalize(mix(naturalDir, combedDir, brushMix));
  }
  // Guarantee EVERY strand stays outside curved convex belly/flank/leg skin (ZERO bald patches EVER!)
  float dDotN = dot(d, n);
  if (dDotN < 0.22) {
    d = normalize(d + n * (0.22 - dDotN));
  }

  float side = position.x; // -1 or +1
  float t = position.y;    // 0 (root) .. 1 (razor-fine silky tip)

  // Gentle convex velvet arch so strands clear rounded flanks/belly cleanly
  vec3 naturalArch = n * (0.085 + 0.035 * aSeed.y) * (1.0 - 0.72 * brushMix);
  vec3 tanTip = (tanStroke * 0.22 + tanSplay * 0.16) * brushMix * uSoftness;
  vec3 localTip = p + strandLen * (d * t + 2.5 * t * (1.0 - t) * naturalArch + (t * t) * tanTip + n * (ripple * 0.10 * t));
  localTip.y = max(0.0005, localTip.y);

  vec3 worldPos = (modelMatrix * vec4(localTip, 1.0)).xyz;
  vec3 worldDir = normalize(mat3(modelMatrix) * d);
  vec3 v = normalize(cameraPosition - worldPos);
  vec3 across = normalize(cross(v, worldDir) + vec3(1e-5));

  // Razor-fine silky tapered hair filaments (like Niannian's ultra-soft real cat hair!)
  float camDist = length(cameraPosition - worldPos);
  float baseW = (0.00058 + 0.00036 * aSeed.z + camDist * 0.00036) * uDensityWidth;
  float taper = 1.0 - 0.94 * t * t;
  worldPos += across * (side * baseW * taper);

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);

  vRootUv = aRootUv;
  vRootAnatUv = aRootAnatUv;
  vWorldPos = worldPos;
  vPerturbedN = normalize(worldNorm + (aSeed.yzx - 0.5) * 0.05 + worldDir * 0.10);
  vWorldDir = worldDir;
  vT = t;
  vSide = side;
  vPress = pClamped;
  vShadeRand = aSeed.w;
  vAlpha = (0.88 + 0.12 * aSeed.x) * smoothstep(-0.45, 0.04, facing);
}
`

const FUR_FS = `
uniform sampler2D uBaseColorTex;
uniform sampler2D uCustomCoatTex;
uniform float uUseCustomCoat;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;

varying vec2 vRootUv;
varying vec2 vRootAnatUv;
varying vec3 vWorldPos;
varying vec3 vPerturbedN;
varying vec3 vWorldDir;
varying float vAlpha;
varying float vT;
varying float vSide;
varying float vPress;
varying float vShadeRand;

void main() {
  if (vAlpha <= 0.01) discard;
  float edgeFade = 1.0 - 0.58 * abs(vSide);
  float tipFade = 1.0 - 0.50 * vT * vT;
  float a = vAlpha * edgeFade * tipFade;
  if (a < 0.12) discard;

  // Sample coat pigment IN FRAGMENT SHADER so hardware SRGB8_ALPHA8 -> linear decode matches UNDERCOAT_FS 100%!
  vec3 albedo = uUseCustomCoat > 0.5
    ? texture2D(uCustomCoatTex, vRootAnatUv).rgb
    : texture2D(uBaseColorTex, vRootUv).rgb;
  albedo *= (0.95 + 0.08 * vShadeRand + 0.04 * vT);

  vec3 n = normalize(vPerturbedN);
  vec3 v = normalize(cameraPosition - vWorldPos);
  vec3 tangent = normalize(vWorldDir);

  float ndl = dot(n, uSunDir);
  float wrapDiff = smoothstep(-0.62, 1.0, ndl);
  float skyFactor = n.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundColor, uSkyColor, skyFactor);

  float rootAO = mix(0.84, 1.06, vT);
  float floorAO = mix(0.84, 1.0, smoothstep(0.0, 0.038, vWorldPos.y));

  // Coat-tinted Kajiya-Kay anisotropic velvet hair sheen (ZERO white frosting on black/grey/tabby cats!)
  vec3 H = normalize(uSunDir + v);
  float tDotH = dot(tangent, H);
  float sinTH = sqrt(max(0.0, 1.0 - tDotH * tDotH));
  vec3 sheenTint = mix(albedo * 1.18, vec3(0.85), 0.08);
  float specPrimary = pow(sinTH, 26.0) * (0.060 + 0.145 * min(1.0, vPress));
  float specWarm = pow(sinTH, 6.5) * 0.036;

  // Dreamy Niannian backlit warm velvet halo along silhouette edges (scaled to coat pigment!)
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 3.0) * (0.30 + 0.70 * max(0.0, ndl + 0.35));
  vec3 rimTint = albedo * 1.22 + vec3(0.015);
  vec3 rimGlow = uSunColor * rimTint * rim * (0.14 + 0.18 * vT);

  // Tactile soft plush shadow directly in the velvet furrow beneath petting fingertips
  float pressShade = 1.0 - 0.22 * min(1.0, vPress) * (1.0 - 0.42 * vT);

  vec3 col = albedo * (ambient * 0.56 + uSunColor * wrapDiff * 0.60) * rootAO * floorAO * pressShade;
  col += uSunColor * sheenTint * (specPrimary + specWarm) * (0.38 + 0.62 * wrapDiff) * (0.45 + 0.55 * vT);
  col += rimGlow;

  // Always output alpha=1.0 on opaque alpha-cutout fur so Chromium/ANGLE never composites non-opaque alpha over page bg!
  gl_FragColor = vec4(col, 1.0);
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

export class PetFurSystem {
  group = new THREE.Group()
  undercoatMesh!: THREE.Mesh
  furMesh!: THREE.Mesh
  undercoatMat!: THREE.ShaderMaterial
  furMat!: THREE.ShaderMaterial

  private brushPosArr: THREE.Vector4[]
  private brushDirArr: THREE.Vector4[]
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
    this.brushDirArr = Array.from({ length: MAX_BRUSH_POINTS }, () => new THREE.Vector4(0, -1, 0, 0.068))
    this.build(surface, customCoatTex, morph)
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
      uBaseColorTex: { value: surface.baseColorTex },
      uNormalTex: { value: surface.normalTex ?? this.dummyTex },
      uRoughnessTex: { value: surface.roughnessTex ?? this.dummyTex },
      uCustomCoatTex: { value: customCoatTex ?? this.dummyTex },
      uHasNormalMap: { value: surface.normalTex ? 1.0 : 0.0 },
      uHasRoughnessMap: { value: surface.roughnessTex ? 1.0 : 0.0 },
      uUseCustomCoat: { value: customCoatTex ? 1.0 : 0.0 },
      uEyeColor: { value: new THREE.Color(morph.eyeColor) },
      uNoseColor: { value: new THREE.Color(morph.noseColor) },
      uEyeL: { value: new THREE.Vector3(...surface.face.eyeL) },
      uEyeR: { value: new THREE.Vector3(...surface.face.eyeR) },
      uEyeRadius: { value: surface.face.eyeRadius },
      uLidColor: {
        value: new THREE.Color().setRGB(
          surface.face.lidColor[0],
          surface.face.lidColor[1],
          surface.face.lidColor[2],
          THREE.SRGBColorSpace
        )
      },
      uBlink: { value: 0.0 },
      uHappySquint: { value: 0.0 },
      uTime: { value: 0 },
      uSoftness: { value: morph.furSoftness },
      uRetro: { value: 0 },
      uDensityWidth: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uSunColor: { value: new THREE.Color('#fff1d4') },
      uSkyColor: { value: new THREE.Color('#dce6f2') },
      uGroundColor: { value: new THREE.Color('#c89c78') }
    }
  }

  build(surface: GlbPetSurfaceData, customCoatTex: THREE.Texture | null, morph: PetMorphology) {
    this.dispose()
    const shared = this.createSharedUniforms(surface, customCoatTex, morph)

    // 1. High-Detail Sculpted PBR Undercoat Mesh (normal-mapped, live blink/squint, face-safe!)
    this.undercoatMat = new THREE.ShaderMaterial({
      vertexShader: UNDERCOAT_VS,
      fragmentShader: UNDERCOAT_FS,
      uniforms: shared
    })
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

      // Skip bare eye / wet nose triangles completely so 100% of strands cover silky furred body!
      const avgFurLen = (furParams[i0 * 4] + furParams[i1 * 4] + furParams[i2 * 4]) / 3
      const maxEye = Math.max(furParams[i0 * 4 + 3], furParams[i1 * 4 + 3], furParams[i2 * 4 + 3])
      const maxNose = Math.max(furParams[i0 * 4 + 1], furParams[i1 * 4 + 1], furParams[i2 * 4 + 1])
      if (avgFurLen < 0.08 || maxEye > 0.25 || maxNose > 0.30) {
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
      const weight = (avgFurLen > 0.7 ? 1.15 : 1.0) * bellyBoost
      totalArea += area * weight
      cdf[t] = totalArea
    }

    const N = this.totalAllocatedStrands
    const aRootPos = new Float32Array(N * 3)
    const aRootNorm = new Float32Array(N * 3)
    const aRootFlow = new Float32Array(N * 3)
    const aRootUv = new Float32Array(N * 2)
    const aRootAnatUv = new Float32Array(N * 2)
    const aSkinIdx = new Float32Array(N * 4)
    const aSkinW = new Float32Array(N * 4)
    const aFurP = new Float32Array(N * 4)
    const aSeed = new Float32Array(N * 4)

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
      aRootPos[p3]     = positions[i0 * 3] * w0 + positions[i1 * 3] * w1 + positions[i2 * 3] * w2
      aRootPos[p3 + 1] = positions[i0 * 3 + 1] * w0 + positions[i1 * 3 + 1] * w1 + positions[i2 * 3 + 1] * w2
      aRootPos[p3 + 2] = positions[i0 * 3 + 2] * w0 + positions[i1 * 3 + 2] * w1 + positions[i2 * 3 + 2] * w2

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

      // True barycentric skin-weight blending across all 3 triangle vertices -> ZERO belly/joint detachment in Sit/Loaf/Dance!
      const p4 = s * 4
      const bMap = new Map<number, number>()
      const verts = [i0, i1, i2]
      const vw = [w0, w1, w2]
      for (let vi = 0; vi < 3; vi++) {
        const vIdx = verts[vi] * 4
        const weightFactor = vw[vi]
        for (let c = 0; c < 4; c++) {
          const bw = skinWeights[vIdx + c] * weightFactor
          if (bw > 1e-5) {
            const bi = skinIndices[vIdx + c]
            bMap.set(bi, (bMap.get(bi) ?? 0) + bw)
          }
        }
      }
      const topI = [0, 0, 0, 0]
      const topV = [0, 0, 0, 0]
      for (const [bi, bw] of bMap) {
        if (bw <= topV[3]) continue
        let slot = 3
        while (slot > 0 && bw > topV[slot - 1]) {
          topV[slot] = topV[slot - 1]
          topI[slot] = topI[slot - 1]
          slot--
        }
        topV[slot] = bw
        topI[slot] = bi
      }
      const wSum = topV[0] + topV[1] + topV[2] + topV[3] || 1
      aSkinIdx[p4]     = topI[0]
      aSkinIdx[p4 + 1] = topI[1]
      aSkinIdx[p4 + 2] = topI[2]
      aSkinIdx[p4 + 3] = topI[3]
      aSkinW[p4]       = topV[0] / wSum
      aSkinW[p4 + 1]   = topV[1] / wSum
      aSkinW[p4 + 2]   = topV[2] / wSum
      aSkinW[p4 + 3]   = topV[3] / wSum

      aFurP[p4]     = furParams[i0 * 4] * w0 + furParams[i1 * 4] * w1 + furParams[i2 * 4] * w2
      aFurP[p4 + 1] = furParams[i0 * 4 + 1] * w0 + furParams[i1 * 4 + 1] * w1 + furParams[i2 * 4 + 1] * w2
      aFurP[p4 + 2] = furParams[i0 * 4 + 2] * w0 + furParams[i1 * 4 + 2] * w1 + furParams[i2 * 4 + 2] * w2
      aFurP[p4 + 3] = furParams[i0 * 4 + 3] * w0 + furParams[i1 * 4 + 3] * w1 + furParams[i2 * 4 + 3] * w2

      aSeed[p4]     = rng()
      aSeed[p4 + 1] = rng()
      aSeed[p4 + 2] = rng()
      aSeed[p4 + 3] = rng()
    }

    ribbonGeo.setAttribute('aRootPos', new THREE.InstancedBufferAttribute(aRootPos, 3))
    ribbonGeo.setAttribute('aRootNorm', new THREE.InstancedBufferAttribute(aRootNorm, 3))
    ribbonGeo.setAttribute('aRootFlow', new THREE.InstancedBufferAttribute(aRootFlow, 3))
    ribbonGeo.setAttribute('aRootUv', new THREE.InstancedBufferAttribute(aRootUv, 2))
    ribbonGeo.setAttribute('aRootAnatUv', new THREE.InstancedBufferAttribute(aRootAnatUv, 2))
    ribbonGeo.setAttribute('aSkinIndex', new THREE.InstancedBufferAttribute(aSkinIdx, 4))
    ribbonGeo.setAttribute('aSkinWeight', new THREE.InstancedBufferAttribute(aSkinW, 4))
    ribbonGeo.setAttribute('aFurParam', new THREE.InstancedBufferAttribute(aFurP, 4))
    ribbonGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 4))
    ribbonGeo.instanceCount = this.strandCount

    this.furMat = new THREE.ShaderMaterial({
      vertexShader: FUR_VS,
      fragmentShader: FUR_FS,
      uniforms: shared,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide
    })
    this.furMesh = new THREE.Mesh(ribbonGeo, this.furMat)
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
    time: number,
    boneMatrices: THREE.Matrix4[],
    brushTrail: BrushPoint[],
    blink: number,
    happySquint: number
  ) {
    if (!this.undercoatMat || !this.furMat) return
    for (let i = 0; i < MAX_BRUSH_POINTS; i++) {
      const bp = brushTrail[i]
      if (bp && bp.strength > 0.005) {
        this.brushPosArr[i].set(bp.x, bp.y, bp.z, bp.strength)
        this.brushDirArr[i].set(bp.dx, bp.dy, bp.dz, 0.068 + bp.age * 0.018)
      } else {
        this.brushPosArr[i].set(0, 0, 0, 0)
      }
    }

    for (const mat of [this.undercoatMat, this.furMat]) {
      const u = mat.uniforms
      u.uTime.value = time
      u.uBlink.value = blink
      u.uHappySquint.value = happySquint
      const mats = u.uBoneMatrices.value as THREE.Matrix4[]
      for (let i = 0; i < BONE_COUNT; i++) {
        mats[i].copy(boneMatrices[i])
      }
      const bPos = u.uBrushPos.value as THREE.Vector4[]
      const bDir = u.uBrushDir.value as THREE.Vector4[]
      for (let i = 0; i < MAX_BRUSH_POINTS; i++) {
        bPos[i].copy(this.brushPosArr[i])
        bDir[i].copy(this.brushDirArr[i])
      }
    }
  }

  dispose() {
    if (this.undercoatMesh) {
      this.group.remove(this.undercoatMesh)
      this.undercoatMesh.geometry.dispose()
      this.undercoatMat.dispose()
    }
    if (this.furMesh) {
      this.group.remove(this.furMesh)
      this.furMesh.geometry.dispose()
      this.furMat.dispose()
    }
  }
}
