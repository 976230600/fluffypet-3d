// Pattern coordinates stay fixed to the unposed skin. Both the down and
// individual guard hairs sample the pigment at the root of the same hair.
export const pigmentGLSL = `
uniform float uChestnut;
uniform float uDango;
uniform vec4 uPinna;
uniform vec3 uFollicles[12];

// Both the ribbons and undercoat receive warm bounce below the whisker pads.
// Multiplication by pigment preserves the original colours on custom pets.
float muzzleVelvet(vec3 p) {
  return uDango*smoothstep(.173,.207,p.x)*(1.-smoothstep(.255,.272,p.y))
    *(1.-smoothstep(.022,.043,abs(p.z)));
}
vec3 muzzleBounce(vec3 p,vec3 normal) {
  return vec3(.216,.201,.185)*muzzleVelvet(p)*(.27+.73*smoothstep(-.25,.84,-normal.y));
}

// Keep the same rest-space fields as paint_coat in the Blender exporter.
vec3 dangoCoat(vec3 p) {
  p *= 1000.0;
  float x=p.x, y=p.y, z=p.z, a=abs(z);
  float ripple=2.7*sin(x*.078 + z*.08)*sin(y*.13 + z*.025)
    + 1.6*sin(.12*z+.025*y+.09*x) + .89*sin(.31*z+.13*x+.25*y);
  vec3 snow=vec3(.916,.88,.816);
  vec3 smoke=vec3(.181,.155,.137);
  vec3 biscuit=vec3(.76,.385,.168);
  float warp=1.6*ripple+5.3*sin(.082*x-.04*y+.08*z)*sin(.052*y+.046*z);
  float stripe=sin(.175*x+.029*z+1.65*sin(y*.054+.016*x)+ripple*.16);
  float bars=smoothstep(.26,.91,stripe);
  // Broken diagonal swath running from the saddle over the thigh. Fork
  // the lower edge and vary the width independently on the two flanks.
  float trail=x-.58*(y-182.)+.26*z+warp;
  float edge=trail+12.*sin(.061*y+.022*z);
  float buff=smoothstep(-109.,-89.,edge)*(1.-smoothstep(-61.,-36.,trail-10.*sin(.088*y)));
  buff*=smoothstep(122.,160.,y+.20*z+warp)*smoothstep(-38.,33.,z+.24*(y-194.));
  float flank=sin(.042*x+.036*y+.039*z)+.55*sin(.071*x-.054*y+.012*z)+.064*warp;
  buff=max(buff,smoothstep(.31,1.13,flank)*smoothstep(-99.,-11.,x+warp)*smoothstep(74.,130.,y));
  vec3 jacket=mix(smoke*(1.14-.42*bars+.16*sin(.052*x+.024*y)),biscuit*(1.03-.25*bars),buff);
  float bib=smoothstep(73.,108.,x+.18*z-.29*(y-125.)+warp);
  float sock=1.-smoothstep(91.,125.,y+warp+.22*x+.15*z);
  float belly=1.-smoothstep(115.,157.,y+a*.31+warp);
  vec3 coat=mix(jacket,snow,max(max(bib,sock),belly));
  float tail=1.-smoothstep(-196.,-160.,x);
  float rings=sin(.166*(y-.55*x)+.19*ripple);
  coat=mix(coat,smoke*mix(.45,1.53,smoothstep(-.64,.81,rings))*(1.-.55*smoothstep(397.,420.,y)),tail);
  if (x>65. && y>194.) {
    // Follow the oblique neck instead of a horizontal band around the throat.
    float fringe=1.2*ripple+1.7*sin(.43*x-.18*y+.24*z)+.73*sin(.79*z+.54*x);
    float head=smoothstep(206.,268.,y+.40*(x-141.)+fringe)*smoothstep(78.,139.,x);
    float crown=sin(.37*(a+.18*(y-272.)+.51*ripple));
    float brow=smoothstep(281.,299.,y)*(1.-smoothstep(34.,51.,a));
    float cheek=sin(.45*(y-.22*a+ripple*.58));
    float stripes=.18*brow*smoothstep(.05,1.,crown)+.105*smoothstep(30.,44.,a)*cheek;
    // Curved, offset apricot cap crossing one brow. Both temples retain
    // silver, with a second small streak at the opposite cheek.
    float crest=z+14.-.49*(y-295.)+6.*sin(.084*(y-273.))+.85*ripple;
    float warm=(1.-smoothstep(9.,21.,abs(crest)+.08*(y-295.)))*smoothstep(257.,283.,y-.23*z+ripple);
    float cheekStroke=y+.17*z+.25*(x-174.)+.67*fringe;
    warm=max(warm,.71*smoothstep(26.,47.,z+ripple)*(1.-smoothstep(265.,288.,cheekStroke))*
      smoothstep(233.,271.,cheekStroke)*smoothstep(128.,162.,x+fringe));
    warm=max(warm,smoothstep(296.,327.,y+ripple)*smoothstep(-54.,-24.,-z+ripple)*.48);
    vec3 mask=mix(smoke*1.29,biscuit,warm)*(1.-stripes+.12*sin(.13*z+.08*x+.02*y));
    float bridge=abs(z-1.6*sin(.123*y)+.33*ripple-.115*(y-274.));
    float blaze=(1.-smoothstep(3.9,12.6,bridge+.183*(y-280.)))*(1.-smoothstep(276.,296.,y));
    float cheekFalloff=1.-smoothstep(173.,205.,x);
    float muzzle=1.-smoothstep(257.-11.*cheekFalloff,272.+3.*cheekFalloff,
      y+.26*a+.049*z+ripple*.62+cheekFalloff*(.18*(175.-x)+.75*fringe));
    float throat=(1.-smoothstep(230.,269.,y+.24*(x-172.)+.56*fringe))*
      smoothstep(111.,144.,x)*(1.-smoothstep(182.,206.,x));
    mask=mix(mask,snow,max(max(muzzle,.74*throat),blaze*smoothstep(175.,208.,x)*.78));
    float browLight=exp(-pow(abs(y-291.-.174*(a-24.8))/4.5,2.));
    mask*=1.+.31*browLight*smoothstep(192.,213.,x);
    // Pale orbital hairs, fine cheek pencil strokes and a broken M
    // across the brow. The markings stay on the skin during a blink.
    float front=smoothstep(186.,211.,x);
    vec2 eye=vec2((a-24.8)/10.72,(y-281.55-.174*(a-24.8))/7.48);
    float grain=.47*ripple+.26*sin(.88*a+.25*y+.4*x);
    float ring=exp(-pow(abs((length(eye)-1.23+.028*grain)/.32),2.));
    mask=mix(mask,vec3(.93,.835,.68),(.26-.13*clamp(eye.y,-1.,1.))*front*ring);
    // Two tapered cheek stripes leave the outer canthus and sweep back
    // under the cheekbone. The offset grows towards the ear.
    float side=(a-34.)+.36*(209.-x);
    float whisk=side*.14-.017*side*side;
    float upper=y-284.-whisk+grain;
    float lower=y-270.+.30*(a-34.)-.008*side*side+.95*grain;
    float ink1=exp(-.18*upper*upper)*smoothstep(30.,37.,a);
    float ink2=exp(-.18*lower*lower)*smoothstep(23.,39.,a);
    float stripeInk=max(.86*ink1,.71*ink2)*smoothstep(152.,186.,x)*(.94+.06*sin(.53*x+grain));
    // The centre of the M runs up into two broken forehead bars.
    float spread=smoothstep(294.,324.,y);
    float stem=a-7.6-4.6*spread+.91*grain;
    float branch=a-18.1-6.5*spread+.88*grain;
    float root=abs(a-9.4);
    float arch=y-306.+.91*root+.84*grain;
    float m=max(exp(-.15*stem*stem)*smoothstep(297.,311.,y+grain),
      exp(-.135*branch*branch)*smoothstep(292.,304.,y+grain));
    m=max(m,.62*exp(-.059*arch*arch)*(1.-smoothstep(12.,17.,a)));
    m=max(m,.36*exp(-.43*pow(abs(a-.31*grain),2.))*smoothstep(292.,308.,y));
    m*=smoothstep(291.,302.,y+grain)*smoothstep(154.,193.,x)*(.91+.09*sin(.31*y+grain));
    mask=mix(mask,vec3(.034,.025,.021),max(stripeInk,.83*m));
    float h=clamp((y-300.)/uPinna.x,0.,1.);
    float dz=a-uPinna.y-uPinna.z*h+15.*(1.-smoothstep(271.,310.,y));
    float radius=2.35+(uPinna.w-2.35)*(1.-pow(h,.96));
    float across=dz/radius;
    float plane=x-153.-5.8*h+.81*dz-5.*(1.-smoothstep(271.,310.,y));
    float mid=9.15*(1.-pow(h,1.35))*(min(1.,across*across)-.57);
    float iEar=(1.-smoothstep(.64,.96,abs(across+.02)))*smoothstep(303.,315.,y)*
      (1.-smoothstep(289.+uPinna.x,296.+uPinna.x,y))*smoothstep(.15,2.85,plane-mid)*(1.-smoothstep(169.,182.,x));
    vec3 inner=mix(vec3(.264,.175,.154),vec3(.69,.454,.386),h);
    float lipShade=exp(-pow(abs((abs(across)-.78)/.17),2.));
    inner*=.78+.22*h-.17*lipShade-.12*sin(.49*y+.35*dz)*(1.-h);
    mask=mix(mask,inner,iEar);
    coat=mix(coat,mask,head);
  }
  return coat;
}

float nasalJoin(float a,float b,float r) {
  float h=max(0.,r-abs(a-b));
  return max(a,b)+.25*h*h/r;
}
vec3 dangoMuzzle(vec3 col, vec3 bind, vec3 leather) {
  vec3 p=bind*1000.;
  float w=abs(p.z), y=p.y-260.;
  if(p.x<208. || y>10. || y< -29. || w>28.) return col;
  float front=smoothstep(209.,221.,p.x);
  // Keep this rest curve registered to lip_height in the sculpt.
  float lip=y+12.90+1.22*(1.-exp(-w*w/12.))-.28*smoothstep(5.5,14.,w);
  float tail=1.-smoothstep(6.,15.,w);
  float seam=exp(-1.81*w*w)*smoothstep(-13.55,-12.55,y)*(1.-smoothstep(-5.,-3.,y));
  float mouth=exp(-2.36*lip*lip)*tail;
  float cleft=exp(-.24*w*w-.072*(y+8.4)*(y+8.4));
  float roll=exp(-.129*(lip+1.)*(lip+1.))*tail;
  float chin=exp(-.023*(y+19.)*(y+19.)-.0031*w*w);
  col*=1.-.24*chin;
  col*=1.-front*(.22*cleft+.25*roll);
  col=mix(col,vec3(.103,.067,.05),front*max(.74*seam,.55*mouth));
  float pores=0.;
  for(int i=0;i<12;i++){
    vec2 d=vec2(w,p.y)-uFollicles[i].zy*1000.;
    d.y-=.23*d.x;
    pores=max(pores,(.88+.12*cos(5.*float(i)))*exp(-dot(d*d,vec2(.83,1.44))));
  }
  col=mix(col,vec3(.089,.056,.04),front*.648*pores);
  // Low, broad nasal shield with a dark alar rim and curved nares.
  float top=y-3.78+.018*w*w+.27*exp(-.34*w*w);
  float wing=w-7.2+.074*(y-.83)*(y-.83);
  float bottom=-y-4.92+.38*w+.049*w*w+.31*exp(-.8*(w-3.)*(w-3.));
  float border=nasalJoin(nasalJoin(top,wing,1.55),bottom,1.84);
  float bridge=smoothstep(.4,3.4,y);
  float skin=(1.-smoothstep(-.22-.17*bridge,.52+.42*bridge,border))*smoothstep(225.,232.,p.x);
  float u=w-4.46;
  float alar=y+.32-.48*u+.125*u*u;
  float nostril=length(vec2(u*.456,alar*(.945+.18*u)));
  vec3 nose=leather*(.67+.265*smoothstep(-3.9,3.4,y));
  nose*=1.-.49*exp(-3.8*w*w)*(1.-smoothstep(-3.,.5,y));
  nose=mix(nose,vec3(.094,.052,.038),(.85-.27*bridge)*smoothstep(-.82,-.045,border));
  nose=mix(nose,vec3(.019,.011,.009),1.-smoothstep(.53,1.13,nostril));
  col*=1.-(.23-.085*bridge)*exp(-.53*border*border)*smoothstep(222.,231.,p.x);
  return mix(col,nose,skin);
}

vec3 coatPigment(vec3 texel, vec3 p) {
  if (uDango > 0.5) return dangoCoat(p);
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
