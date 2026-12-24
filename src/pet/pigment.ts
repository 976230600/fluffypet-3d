// Pattern coordinates stay fixed to the unposed skin. Both the down and
// individual guard hairs sample the pigment at the root of the same hair.
export const pigmentGLSL = `
uniform float uChestnut;
uniform float uDango;
varying float vLiner;
varying float vPalpebra;
uniform vec3 uFollicles[16],uFolliclesR[16];
uniform float uNoseY;

// Both the ribbons and undercoat receive warm bounce below the whisker pads.
// Multiplication by pigment preserves the original colours on custom pets.
float muzzleVelvet(vec3 p) {
  return uDango*smoothstep(.173,.207,p.x)*(1.-smoothstep(-.005,.012,p.y-uNoseY))
    *(1.-smoothstep(.022,.043,abs(p.z)));
}
vec3 muzzleBounce(vec3 p,vec3 normal) {
  return vec3(.104,.105,.107)*muzzleVelvet(p)*(.27+.73*smoothstep(-.25,.84,-normal.y));
}

// The base coat is baked once in modeling/coat.py for both renderers.
// Silver guard hairs carry a dark terminal band, staggered per strand.
// Ticking is strongest in the pewter middle tones and fades over the pads.
vec3 agouti(vec3 root, float seed, float t) {
  float shade = dot(root,vec3(.30,.59,.11));
  float silver = smoothstep(.038,.185,shade) * (1.-smoothstep(.38,.64,shade));
  float tip = smoothstep(.42,.84,t) * (1.-smoothstep(.35,.72,seed));
  return root*(1.-.586*tip*silver)+vec3(.006,.007,.009)*t*seed*(1.-smoothstep(.025,.105,shade));
}

float nasalJoin(float a,float b,float r) {
  float h=max(0.,r-abs(a-b));
  return max(a,b)+.25*h*h/r;
}
vec3 dangoMuzzle(vec3 col, vec3 bind, vec3 leather) {
  vec3 p=bind*1000.;
  float w=abs(p.z), y=p.y-uNoseY*1000.;
  if(p.x<204. || y>10. || y< -29. || w>33.) return col;
  float front=smoothstep(207.,224.,p.x);
  // Keep this rest curve registered to lip_height in the sculpt.
  float lip=y+13.45+1.22*(1.-exp(-w*w/27.))+.32*smoothstep(7.,18.,w)-.80*tanh(p.z/4.35)*(1.-smoothstep(13.,24.,w));
  float tail=1.-smoothstep(8.,18.,w);
  float seam=exp(-2.16*w*w)*smoothstep(-14.0,-12.86,y)*(1.-smoothstep(-5.,-3.,y));
  float mouth=exp(-1.85*lip*lip)*tail;
  float cleft=exp(-.24*w*w-.072*(y+8.4)*(y+8.4));
  float roll=exp(-.129*(lip+1.)*(lip+1.))*tail;
  float chin=exp(-.023*(y+19.)*(y+19.)-.0031*w*w);
  col*=1.-.062*chin;
  col*=1.-front*(.18*cleft+.48*roll);
  col=mix(col,vec3(.062,.039,.033),front*max(.66*seam,.69*mouth));
  float halfGap=.98*(1.-smoothstep(1.35,9.1,abs(p.z-1.4)));
  float fringe=mix(.51,.39,smoothstep(.05,1.,halfGap));
  float gap=(1.-smoothstep(halfGap-fringe,halfGap+fringe,abs(lip)))*smoothstep(.015,.61,halfGap);
  col*=1.-.26*exp(-.52*lip*lip)*tail;
  float rose=exp(-20.*(lip+.72*halfGap)*(lip+.72*halfGap));
  col=mix(col,mix(vec3(.027,.016,.017),vec3(.16,.061,.067),rose*.56),gap*front*.989);
  float pores=0.;
  for(int i=0;i<16;i++){
    vec3 root=p.z>0.?uFollicles[i]:uFolliclesR[i];
    vec2 d=vec2(w,p.y)-vec2(abs(root.z),root.y)*1000.;
    d.y-=.139*d.x;
    pores=max(pores,(.75+.25*cos(5.*float(i)))*exp(-dot(d*d,vec2(.49,2.33))));
  }
  col=mix(col,vec3(.048,.044,.04),smoothstep(211.,220.,p.x)*.376*pores);
  // Low, broad nasal shield with a dark alar rim and curved nares.
  w/=.955;
  y/=.912;
  float top=y-3.78+.018*w*w+.27*exp(-.34*w*w);
  float wing=w-7.2+.074*(y-.83)*(y-.83);
  float bottom=-y-4.92+.38*w+.049*w*w+.31*exp(-.8*(w-3.)*(w-3.));
  float border=nasalJoin(nasalJoin(top,wing,1.55),bottom,1.84);
  float bridge=smoothstep(.4,3.4,y);
  float skin=(1.-smoothstep(-.29-.11*bridge,.76+.41*bridge,border))*smoothstep(223.,229.,p.x);
  float u=w-4.46;
  float alar=y+.32-.48*u+.125*u*u;
  float nostril=length(vec2(u*.456,alar*(.945+.18*u)));
  vec3 nose=leather*vec3(1.01,1.073,1.08)*(.79+.29*smoothstep(-3.9,3.4,y));
  nose*=1.-.49*exp(-3.8*w*w)*(1.-smoothstep(-3.,.5,y));
  nose=mix(nose,vec3(.022,.015,.014),(1.-.18*bridge)*smoothstep(-1.72,-.34,border));
  nose=mix(nose,vec3(.013,.009,.008),1.-smoothstep(.45,1.38,nostril));
  col*=1.-(.23-.085*bridge)*exp(-.53*border*border)*smoothstep(222.,229.,p.x);
  return mix(col,nose,skin);
}

vec3 coatPigment(vec3 texel, vec3 p) {
  if (uDango > .5) return texel;
  if (uChestnut < 0.5) return texel;
  float y = p.y, x = p.x, z = p.z;
  float grain = dot(texel, vec3(0.30, 0.59, 0.11));
  float warp = sin(84.0*x + 23.0*z) * sin(85.0*y - z*47.0) * 0.004 +
               sin(136.0*z - y * 45.0) * 0.003;
  float brindle = smoothstep(0.0, 0.24, grain);
  vec3 ginger = mix(vec3(0.17,0.058,0.026),vec3(0.51,0.194,0.072),brindle);
  vec3 sable = vec3(0.077,0.044,0.027) * (0.24 + 1.35 * brindle);
  vec3 cream = vec3(0.795,0.77,0.738) * (0.89 + 0.11 * grain);
  // An asymmetrical saddle, a charcoal rosette on the haunch and a white bib.
  float boundary = x + z * 0.19 + 0.012*sin(38.0*y) + warp - 0.16*(y-0.135) + 0.008*sin(68.0*z+34.0*y);
  float white = max(smoothstep(0.038,0.066,boundary),1.0-smoothstep(0.098,0.119,y+warp));
  white = max(white, 1.0 - smoothstep(0.110,0.16, y + abs(z)*0.35 - warp));
  float saddle = 1.0 - smoothstep(0.79,1.07,length((vec2(x,y) - vec2(-0.087,0.149) + warp) / vec2(0.046,0.035)));
  saddle = max(saddle,1.0-smoothstep(0.003,0.016,abs(x-0.010+warp+0.35*(y-0.244)+0.15*z)));
  saddle *= 1.0 - 0.93 * smoothstep(0.04,0.072,abs(z)) * smoothstep(-0.051,-0.001,x);
  saddle = max(saddle, (1.0 - smoothstep(0.8,1.2,length((vec2(x,y)+vec2(0.041,-0.216)+warp)/vec2(0.035,0.068)))) * (1.0-smoothstep(-0.025,0.005,z)));
  vec3 coat = mix(mix(ginger,sable,saddle),cream,white);
  float tail = (1.0 - smoothstep(-0.157,-0.13,x)) * smoothstep(0.165,0.201,y);
  float band = sin(219.0 * (y-0.69*x) + 0.64*sin(103.0*x+z*70.0)+0.42*sin(155.0*y+z*46.0));
  vec3 brush = mix(sable*0.53,vec3(0.133,0.089,0.056),smoothstep(-0.57,0.64,band));
  brush = mix(brush, sable*0.42, smoothstep(0.294,0.319,y));
  coat = mix(coat,brush,tail);

  // Retain the muzzle, whisker follicles and inner ear leather.
  float head = smoothstep(0.213,0.263,y) * smoothstep(0.04,0.102,x);
  if (head > 0.0) {
    float bridge = 1.0 - smoothstep(0.006,0.018,abs(z+0.001) + (y-0.288)*0.25 + warp*0.47);
    float mask = smoothstep(0.253,0.279,y + 0.21 * abs(z) - warp*0.4);
    float crown = smoothstep(0.313,0.344,y+z*0.13+warp);
    float brow = smoothstep(0.03,0.19,grain);
    vec3 amber = mix(sable, ginger, brow);
    vec3 cap = mix(amber*0.85, mix(sable, texel*0.76,0.56), crown);
    vec3 face = mix(cream, cap, mask * (1.0 - bridge));
    // Break up the white blaze with fine, warm hair along its edge.
    face *= 0.95 + 0.05 * smoothstep(0.0,0.38,grain);
    float mouth = smoothstep(0.193,0.207,x) * (1.0-smoothstep(0.27,0.289,y));
    face = mix(face, texel*vec3(0.72,0.66,0.64), mouth);
    float leather = smoothstep(0.327,0.353,y) * smoothstep(0.016,0.037,abs(z));
    face = mix(face,texel * vec3(0.86,0.78,0.73),leather);
    coat = mix(coat, face, head);
  }
  return coat;
}
`
