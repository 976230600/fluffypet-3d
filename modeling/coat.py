"""Ruirui's silver pattern in rest coordinates. Both renderers read this bake."""
import numpy as np
# Landmark offsets of the original, hand-annotated photo projection.
# They belong to the colour charts, independent of the surface generator.
HEAD_SHIFT, HEAD_DROP = 14.64, 7.36
from numpy import sin, cos, exp, hypot, maximum as mx, minimum as mn


def ramp(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)


def mix(a,b,t):
    return a+(b-a)*np.asarray(t)[...,None]


def field(p,seed):
    """Interpolated, non-tiling 3D value noise. Hash lattice nodes only."""
    cell=np.floor(p).astype(np.int64)
    f=p-cell
    f=f*f*(3-2*f)
    x,y,z=cell.T
    base=x*73856093+y*19349663+z*83492791+seed
    result=0.
    for i in range(8):
        a,b,c=i&1,(i>>1)&1,i>>2
        h=(base+a*73856093+b*19349663+c*83492791)&0xffffffff
        h=((h^(h>>16))*0x45d9f3b)&0xffffffff
        h=((h^(h>>16))*0x45d9f3b)&0xffffffff
        value=((h^(h>>16))&65535)/32767.5-1
        result+=value*(f[:,0] if a else 1-f[:,0])*(f[:,1] if b else 1-f[:,1])*(f[:,2] if c else 1-f[:,2])
    return result


def rest_frame(points):
    """Carry the fine fibre signal with the registered head and throat."""
    p=points*1000
    p[:,1]-=HEAD_SHIFT*ramp(72,154,p[:,0])*ramp(154,214,p[:,1])
    return p


def paint(points, face, tail, tailweight, segment):
    x,y,z=points.T*1000
    foot_y=y.copy()
    # Keep the crown, eye rings and necklaces registered after lowering
    # the skull onto the chest. The socks stay fixed at ground level.
    lift=279.1-1000*face['eyeL'][1]
    skull=ramp(69,169,x)*ramp(141,208,y)
    y=y+12*ramp(32,124,y)+(lift-12)*skull
    a=np.abs(z)
    # Work in display RGB for painted boundaries, then convert to linear.
    ink=np.array([33.,35.,39.])
    snow=np.array([213.,215.,216.])
    silver=np.array([179.,183.,188.])
    ripple=2.6*sin(.096*x+.07*z)*sin(.12*y-.04*z)+1.25*sin(.19*y+.18*z+.22*x)+.74*sin(.56*x-.43*y+.35*z)
    # Periodic modulation is especially visible in the dark saddles.
    # Break up both band edges and pigmentation in rest-space instead.
    pos=rest_frame(points)
    speckle=field(.231*pos,1669)+.52*field(.486*pos,277)
    wisps=field(.168*pos,5819)
    # Smoky guard hairs over the pale silver undercoat. Avoid flat
    # white gaps between bands, particularly on the back and rump.
    mist=.285+.084*sin(.047*y+.07*x+.068*z)+.056*speckle
    # Wisps break the contour at successively finer scales. The final
    # band on each guard hair is evaluated independently by both shaders.
    mist+=.052*cos(y*.207-z*.127)*sin(x*.171)
    flick=1.72*speckle+2.67*wisps
    silvercoat=mix(silver,np.array([124.,129.,135.]),mist)
    # Elongated, incomplete crescents, with slightly different centres on
    # the two flanks. Connect the upper arc to the three dorsal ribbons.
    u=x+33+6*np.sign(z)-.38*(y-173)+1.24*ripple+7*sin(.062*y+.008*z)+flick
    v=y-184+5*sin(.04*x+.7)+.045*z+.85*ripple+1.2*flick
    theta=np.arctan2(v,u)
    r=hypot(u/77,v/66)+.088*sin(3*theta+.22)+.135*cos(theta-.63)+.036*sin(5*theta+.052*z)
    core=1-ramp(.37,.716,r)
    pearl=exp(-((u+15+.45*v)/14)**2-((v-11)/11)**2)
    band=ramp(.57,.877,r)*(1-ramp(1.12,1.57,r))
    bull=mx(core*(1-.94*pearl),band)
    dorsal=mx(1-ramp(6,21,a+ripple+flick),1-ramp(6,21,np.abs(a-31+1.3*ripple+flick)))
    # On the fuller body the shoulder wings wrap high over the ribs.
    # Keep the lighter arcs continuous out to the dorsal saddle.
    back=ramp(217,258,y+.10*a)*(1-.79*ramp(43,69,a))
    dark=bull*(1-back)+dorsal*back
    dark=mx(dark,.61*ramp(176,232,y)*(1-ramp(-82,-40,x)))
    # Butterfly markings fan from the scapulae into the rib cage.
    fan=x-67+.31*(y-184)+.0044*(y-184)**2+1.46*ripple+.9*flick
    wing=mx(1-ramp(8,21,np.abs(fan)),1-ramp(7,18,np.abs(fan-30-9*sin(.067*y))))
    shoulder=ramp(29,56,x+.16*(y-175))*(1-back*.63)
    dark+=(wing-dark)*shoulder
    # Rear thigh arcs, continuing down the hocks.
    leg_phase=y+.17*(x+112)+.12*a+ripple
    rear=ramp(-.10,.58,cos(leg_phase*.193-.98))
    dark+=(rear-dark)*(1-ramp(108,155,y))* (1-ramp(-68,-29,x))
    # Continue the saddle over the scapulae with a silver fork.
    saddle=ramp(203,246,y+.15*a)
    dark=mx(dark,saddle*dorsal)
    dark=mx(dark,.64*saddle*ramp(39,59,a+flick+ripple))
    # Smoke drifts across the silver dorsal gaps. Keep the two open
    # crescents on the flank, with a darker, uneven margin at the hip.
    veil=ramp(168,244,y)*(.42+.28*ramp(7,66,a))
    dark=dark+(1-dark)*veil*.58
    dark=np.clip(dark+.061*speckle+.089*wisps,0,1)
    coat=mix(silvercoat,ink,.031+.914*ramp(.205,.94,dark))
    underside=1-ramp(102,147,y+.46*a+ripple)
    dots=ramp(1.11,1.96,sin(x*.22+z*.14+.3*ripple)+cos(.33*z-.14*x))
    coat=mix(coat,mix(snow,ink,.64*dots),underside)
    rings=ramp(-.78,.83,cos(.188*y+.049*x+sin(.14*z)+.32*ripple+.21*flick))
    leg=mx(ramp(45,80,x)*(1-ramp(124,163,y)),1-ramp(80,113,y))
    socks=ramp(18,46,foot_y+.055*a+.62*ripple)
    arms=mix([183.,186.,189.],mix(silvercoat,ink,.055+rings*.782),socks)
    coat=mix(coat,arms,leg)
    toe_axis=np.abs(a-np.where(x>0,39.6,41.6))
    tip=np.where(x>0,x-117,x+103)
    # Brighten just the fore and hind digits in display space. Leave
    # the plantar leather and the upper bracelets unchanged.
    digits=ramp(-4.,7.,tip)*ramp(3.,7.,foot_y)*(1-ramp(21.,32.,foot_y))
    coat*=1+.114*digits[:,None]
    toe_axis+=.056*(tip-19)+.21*speckle
    clefts=exp(-(toe_axis/1.29)**2)+exp(-((toe_axis-8.45)/1.31)**2)
    coat=mix(coat,ink,.129*clefts*ramp(15,22,tip)*(1-ramp(8,14,foot_y)))
    # The same ticking continues from the shoulders onto the chest.
    # Place the necklace bands after projection, once per texel.
    throat=ramp(91,142,x+.12*(y-174)-.14*a)*ramp(108,148,y)*(1-ramp(225,255,y))
    coat=mix(coat,silvercoat,throat)
    # Extend the dorsal bands over the occiput. The forward fork
    # follows the brow and the two inner canthi in portrait().
    g=.43*ripple+.41*speckle
    nape=mx(1-ramp(5,13,a+ripple),1-ramp(4,10,np.abs(a-24+ripple)))
    stripe=nape*(1-ramp(130,175,x))
    head=mix(silvercoat,ink,np.clip(.027+.71*stripe+.051*wisps,0,.92))
    # The dark eye corners turn down to meet the second cheek line.
    side=(a-35)+.29*(209-x)
    upper=y-282-.32*side+.016*side**2+1.18*g+.76*sin(.35*side)
    lower=y-264+.19*(a-32)-.006*side**2+1.16*g+1.6*sin(.32*side)
    sweep=mx((1-ramp(1.,5.4,np.abs(upper)))*ramp(31,37,a),
             (1-ramp(1.1,5.9,np.abs(lower)))*ramp(24,34,a))
    head=mix(head,ink,.54*sweep*ramp(168,197,x))
    cheek=ramp(44,68,a)*(1-ramp(273,308,y))*(.52+.48*sin(.37*y+.4*g+.11*a))
    head=mix(head,ink,.12*cheek)
    flick_line=y-256-.23*(a-35)+1.85*sin(a*.37)+1.42*g
    head=mix(head,ink,.23*(1-ramp(.44,3.89,np.abs(flick_line)))*ramp(26,36,a)*(1-ramp(47,59,a))*ramp(163,200,x))
    front=ramp(181,205,x)
    _,ey,ez=np.array(face['eyeL'])*1000
    ey+=lift
    rx,ry,slope=face['eyeShapeL']
    eyeu=(a-ez)/(rx*1000)
    eyev=(y-ey)/(ry*1000)-slope*eyeu
    ring=(1-ramp(.015,.49,np.abs(hypot(eyeu,eyev)-1.11+.042*flick)))*ramp(-.13,.66,-eyev)
    head=mix(head,np.array([243.,245.,247.]),front*ring*.42)
    head=mix(head,ink,.56*exp(-((a-14.8+.42*(y-273))/2.4)**2-((y-273)/9.8)**2)*front)
    mask=exp(-(a/8.4)**2-((y-268.8)/12.4)**2)*ramp(205,221,x)
    head=mix(head,np.array([185.,169.,145.]),mask)
    muzzle=(1-ramp(247,259,y+.14*a+.4*ripple))*front
    head=mix(head,snow,muzzle)
    # Dark-backed, softly mottled pinnae and cool taupe concha.
    high,gap,extent,base=face['pinna']
    h=np.clip((y-300)/high,0,1)
    dz=a-gap-extent*h+face['tipSplay']*h*(1-h)+5.1*(1-ramp(271,310,y))
    across=dz/(4.8+(base-4.8)*(1-h**1.03))
    plane=x-153-7.5*h+.66*dz-5*(1-ramp(271,310,y))
    mid=10.5*(1-h**1.35)*(mn(1,across**2)-.57)
    ear=ramp(299,317,y)*ramp(20,38,a)*(1-ramp(172,187,x))
    patch=exp(-((h-.5)/.26)**2-(across/.66)**2)
    pinna=mix(ink,silver,.081+.265*patch+.135*ramp(-1,4,plane-mid))
    cup=(1-ramp(.68,.96,np.abs(across)))*ramp(.1,2.9,plane-mid)
    pinna=mix(pinna,np.array([140.,139.,141.]),cup)
    head=mix(head,pinna,ear)
    coat=mix(coat,head,ramp(210,255,y+.25*(x-140))*ramp(76,153,x))
    # Use distance along the curved centreline so the last 20% stays
    # solid charcoal regardless of orientation or tail movement.
    lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(tail,axis=0),axis=1))]
    t=np.interp(segment,np.arange(7),lengths)/lengths[-1]
    bands=ramp(-.86,.81,cos(t*10.7*np.pi+.089*ripple+.109*flick))
    tailcoat=mix(silvercoat*.98,ink,mx(.889*bands*(1-ramp(.699,.739,t)),ramp(.767,.823,t+.002*g)))
    coat=mix(coat,tailcoat,mx(tailweight,1-ramp(-192,-166,x)))
    return np.clip(((coat+6.2*speckle[:,None]+14.025)/269.025)**2.4,0,1).astype('f')


def dorsal_mask(x,y,z,tail):
    """Rest-space saddle from the nape to the caudal insertion."""
    span=ramp(-174,-151,x)*(1-ramp(104,144,x))
    return span*ramp(199,231,y)*(1-ramp(33,55,abs(z)))*(1-ramp(.15,.75,tail))


def dorsal(points,rgb,tail):
    """Three longitudinal bands independent of the two UV hemispheres."""
    p=points*1000
    x,y,z=p.T
    w=dorsal_mask(x,y,z,tail)
    ids=np.flatnonzero(w>0)
    if not ids.size:
        return rgb
    q=p[ids]
    x,y,z=q.T
    # Elongate the pigment variation along the spine. Narrow the two
    # lateral bands into the rump, avoiding any abrupt end to the silver.
    grain=field(q*[.086,.26,.46],416)
    tuft=field(q*[.042,.08,.158],125)
    root=1-ramp(-154,-78,x)
    drift=field(q*[.022,.019,.062],224)
    cloud=field(q*[.036,.061,.122],846)
    offset=2.36*tuft+1.1*grain+1.56*field(q*.024,846)
    across=abs(z+offset)
    # Let the lateral strokes splay into the shoulder and hip swirls.
    scapula=exp(-((x-66)/29.)**2)
    hip=exp(-((x+76)/33.)**2)
    distance=abs(across-(25.6-4.1*root+5.9*scapula+3.9*hip+4.3*drift))
    primary=1-ramp(4.6,15.3+3.2*cloud-1.7*root,across)
    paired=1-ramp(3.4,14.5+3.8*tuft+3.6*scapula-1.9*root,distance)
    dark=mx(primary,paired)
    silver=np.clip(105.+16.*grain+17.*tuft+19.*cloud-9.*root,67.,145.)
    charcoal=np.clip(39.+8.*grain+10.*tuft+6.*drift+4.*field(q*.13,417),21.,62.)
    tone=silver+(charcoal-silver)*dark
    coat=((tone[:,None]+[12.,14.,18.])/269.025)**2.4
    strength=.945-.28*ramp(11.,43.,abs(z))
    rgb[ids]=mix(rgb[ids],coat,strength*w[ids])
    return rgb


def whorl(points, rgb, tail, photographic):
    """Continue the flank crescent over the back in rib-cage arc length.
    The lower flank photo alone does not cover a high sleeping view.
    """
    p=1000*points
    x,y,z=p.T
    side=np.abs(z)
    t=np.arctan2(y-182.,side)*65.
    edge=field(.119*p,319)*4+field(.29*p,504)*1.8
    u=x+55-.23*(t-24)+6*sin(.063*t)+.58*edge
    v=t-24+5*sin(.058*x+.32)+.82*edge
    r=hypot(u/63,v/65)
    phi=np.arctan2(v,u)
    r+=.065*sin(phi*3+.42)+.095*cos(phi-.6)
    dark=mx(1-ramp(.44,.61,r),ramp(.65,.83,r)*(1-ramp(1.09,1.28,r)))
    pearl=exp(-((u+13+.38*v)/12)**2-((v-12)/9)**2)
    dark*=1-.89*pearl
    arc=ramp(30,53,side)*ramp(129,153,y)*(1-ramp(72,95,t))*(1-ramp(1.02,1.54,r))
    weight=arc*(.43+.32*ramp(5,49,t))*(1-ramp(.12,.52,tail))
    # Retain short silver hairs across the dark core of the bullseye.
    tint=mix(np.array([.399,.423,.448]),[.025,.029,.034],dark)
    colour=mix(rgb,tint,weight)
    if not photographic:
        return colour
    # Retain the silver crescents, deepen the brown-grey middle values
    # of partially lit guard hairs on the dark butterfly and hip rosette.
    mask=ramp(23,46,side)*ramp(119,148,y)*(1-ramp(-12,50,x))*ramp(-166,-147,x)*(1-ramp(.08,.44,tail))
    return colour*(1-.325*mask*(1-ramp(.084,.27,colour[:,1])))[:,None]


def portrait(points, rgb, face, lids):
    """Reinstate the photographed markings after multi-angle exposure matching.

    Anchor the stripes to the malar arc, not to UV borders. Use the low
    frequencies of the coat to break up each edge, then keep the individual
    hairs and specular response independent in both renderers.
    """
    p=points*1000
    x,y,z=p.T
    a=np.abs(z)
    local=y+HEAD_DROP
    snow=np.array([.774,.761,.718])
    ink=np.array([.019,.022,.026])
    ripple=field(p*.224,108)+.5*field(p*.417,819)
    wave=field(p*.109,73)
    # Five interrupted necklaces follow the oblique chest wall. Each
    # has its own sweep and taper. The lowest two continue over the
    # shoulders; the uppermost turns into the pale submental ruff.
    bib=ramp(83,128,x+.105*(y-174)-.098*a)*ramp(101,128,y)*(1-ramp(216,236,y))
    level=y+.28*(x-157)-.0058*a*a+1.64*ripple+4.2*wave
    necklace=0.
    for i,(base,spread,strength) in enumerate([(125,9.9,.90),(148,10.6,.91),(171,11.8,.95),(193,10.4,.92),(214,11.,.78)]):
        path=level-base+3.45*sin(.104*z+1.67*i)+1.37*cos(.28*z+.043*x+2.4*i)+.043*z
        # Let the halves separate and trail off into the sternum.
        split=z+9.4*wave+2.8*ripple+(-7.,6.,-10.,4.,-2.)[i]
        path+=np.tanh(split/12.)*(2.6,-3.9,4.3,-2.7,1.6)[i]
        arc=exp(-(path/(spread*.75))**2)
        breaks=.23+.76*ramp(2.,21.,abs(split)+2.3*wave)
        feather=np.clip(.92+.19*wave+.14*ripple+.096*sin(.226*z+3.5*i),.45,1.06)
        necklace=mx(necklace,strength*arc*breaks*feather)
    ground=np.clip(.406+.056*wave+.039*ripple-.080*ramp(21,67,a),.20,.52)
    chest=mix(np.stack([ground-.011,ground,ground+.013],axis=1),ink,necklace)
    rgb=mix(rgb,chest,bib*.925)
    # Pale guard hairs immediately beneath the mandible, narrowing
    # towards the shoulders and into a broken silver breast blaze.
    halo=exp(-((y-207.+3.5*wave+.113*a)/13.7)**2-(a/35.)**2)
    breast=exp(-((y-181.+3*ripple)/24.)**2-(z/17.+.4*wave)**2)
    ruff=(.54*halo+.17*breast)*ramp(125,178,x)
    rgb=mix(rgb,[.735,.711,.642],ruff*(1-.68*necklace))
    # Two tapered cheek stripes enclose a pale patch. The lower one
    # curves around the jowl and hooks back up just outside the pad.
    front=ramp(148,193,x)*ramp(223,246,local)*(1-ramp(291,307,local))
    u=a-36+.205*(205-x)
    # Two separate strokes. The outer ends fade into the ear base
    # at different heights, leaving a channel of silver on the temple.
    upper=local-282-.19*u+.011*u*u+1.43*ripple+2.25*wave
    lower=local-256+.23*u-.010*u*u+1.31*ripple+2.23*wave
    top=(1-ramp(1.17,5.04,abs(upper)))*ramp(35,44,a)*(1-ramp(25,40,u))
    bottom=(1-ramp(1.03,4.84,abs(lower)))*ramp(26,38,a)*(1-ramp(21,36,u+1.6*wave))
    hook=(1-ramp(.25,2.2,abs(lower-.52*(21-u))))*ramp(4,10,u)*(1-ramp(13,24,u))
    dark=mx(top,mx(bottom,.71*hook))
    cheek=ramp(23,36,a)*(1-ramp(57,73,a))
    rgb=mix(rgb,[.407,.424,.445],front*cheek*(.215+.13*ramp(-3,7,lower)))
    pigment=np.clip(.854+.15*wave+.117*ripple,.52,.945)
    rgb=mix(rgb,ink,ramp(155,187,x)*dark*pigment)
    # A white crescent against the black wet margin is carried on the
    # sliding rings. Feather its outer edge before the temple markings.
    margin=ramp(.01,.38,lids[:,3])*(1-ramp(.72,1.,lids[:,2]))
    tilt=face['eyeShapeL'][2]*face['eyeShapeL'][1]/face['eyeShapeL'][0]
    above=y-1000*face['eyeL'][1]-tilt*(a-1000*face['eyeL'][2])
    rgb=mix(rgb,snow,margin*(.62-.435*ramp(-2.,6.,above)))
    # A short fork above the stop leads to an interrupted middle
    # stroke. The two pairs of arches taper independently towards
    # the ears. Grain follows the line of growth up the forehead.
    brow=ramp(140,182,x)*ramp(280,291,local)*(1-ramp(34,48,a))
    h=local-286.
    side=np.sign(z)
    grain=field(p*[.164,.115,.705],366)
    tufts=field(p*[.068,.083,.26],169)
    offset=.53*ripple+.71*wave+.69*grain+1.32*tufts
    fan=ramp(-1,38,h)
    spine=abs(z+.43*offset+1.1*ramp(14,29,h))
    inner=abs(a-(6.8+5.9*fan+.84*side)+offset)
    outer=abs(a-(20.6+6.1*fan-3.65*exp(-((h-15.)/9.)**2)+1.13*side)+1.08*offset)
    fork=abs(a-1.5-.59*h+.89*offset)
    mark=(1-ramp(.25,3.58,spine))*ramp(6,18,h)
    mark=mx(mark,(1-ramp(.38,4.16,inner))*ramp(-3,7,h))
    mark=mx(mark,(1-ramp(.61,4.24,outer))*ramp(1,13,h+side*1.7))
    mark=mx(mark,(1-ramp(.29,2.72,fork))*(1-ramp(7,15,h)))
    feather=np.clip(.884+.35*tufts+.21*grain+.108*wave,.14,1.)
    ticking=np.clip(.38+.057*wave+.036*ripple+.039*grain,.21,.54)
    base=np.stack([ticking-.008,ticking,ticking+.012],axis=1)
    rgb=mix(rgb,base,brow*.46)
    rgb=mix(rgb,ink,brow*mark*feather*pigment)
    arc=abs(a-12.8-.32*h+.019*h*h+.44*offset)
    highlight=exp(-(arc/3.18)**2-((local-292.)/8.45)**2)
    rgb=mix(rgb,snow,.68*highlight*ramp(181,208,x))
    lower=above+10.4-.048*(a-25.7)**2+.36*grain
    crescent=exp(-(lower/2.8)**2-((a-32.)/8.1)**2)*ramp(187,207,x)
    rgb=mix(rgb,snow,.43*crescent)
    # Pale muzzle and chin. The bridge carries a champagne gradient
    # widening towards the canthi, away from the cool cheeks.
    pads=ramp(193,218,x)*(1-ramp(245.9,260.9,local+.085*a))*(1-ramp(22,36,a))
    rgb=mix(rgb,snow,.40*pads)
    bridge=exp(-(a/10.8)**2-((local-264.9)/13.)**2)*ramp(202,222,x)
    blush=exp(-((a-10.)/5.8)**2-((local-271.)/6.)**2)*ramp(196,214,x)
    rgb=mix(rgb,[.54,.416,.278],.82*bridge+.23*blush)
    # Dark helix and back, with pale fibres restricted to the concha
    # by the signed groom channel.
    ear=ramp(297,317,local)*ramp(28,48,a)*(1-ramp(170,188,x))
    rgb=mix(rgb,[.046,.052,.065],.66*ear)
    # Deep canthi touch the lower lids, fading into the short velvet
    # of the bridge. A soft chin shadow separates the two white cushions.
    tear=exp(-((a-13.85+.29*(local-274)+.46*ripple)/2.45)**2-((local-273)/7.35)**2)
    rgb=mix(rgb,ink,.961*tear*ramp(198,210,x))
    shade=exp(-((local-239.2+.35*ripple)/3.23)**2-(a/13.4)**2)
    rgb*=1-.75*(shade*ramp(207,222,x))[:,None]
    # Short separated dashes follow the roots even on the raised lip.
    for side,key in [(1,'follicles'),(-1,'folliclesR')]:
        for px,py,pz in face[key]:
            du=z*side-1000*abs(pz)
            dv=y-1000*py-.139*du
            dash=exp(-.414*du*du-1.62*(dv+.43*ripple)**2)
            rgb=mix(rgb,ink,.61*dash*ramp(207,220,x))
    return rgb
