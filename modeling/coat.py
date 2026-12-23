"""Ruirui's silver pattern in rest coordinates. Both renderers read this bake."""
import numpy as np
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


def paint(points, face, tail, tailweight, segment):
    x,y,z=points.T*1000
    foot_y=y.copy()
    # Keep the crown, eye rings and necklaces registered after lowering
    # the skull onto the chest. The socks stay fixed at ground level.
    lift=(260.6-1000*face['nose'][1])
    skull=ramp(69,169,x)*ramp(141,208,y)
    y=y+12*ramp(32,124,y)+(lift-12)*skull
    a=np.abs(z)
    # Work in display RGB for painted boundaries, then convert to linear.
    ink=np.array([39.,37.,38.])
    snow=np.array([235.,237.,239.])
    silver=np.array([202.,200.,194.])
    ripple=2.6*sin(.096*x+.07*z)*sin(.12*y-.04*z)+1.25*sin(.19*y+.18*z+.22*x)+.74*sin(.56*x-.43*y+.35*z)
    # Periodic modulation is especially visible in the dark saddles.
    # Break up both band edges and pigmentation in rest-space instead.
    pos=points*1000
    speckle=field(.231*pos,1669)+.52*field(.486*pos,277)
    wisps=field(.168*pos,5819)
    # Smoky guard hairs over the pale silver undercoat. Avoid flat
    # white gaps between bands, particularly on the back and rump.
    mist=.346+.117*sin(.047*y+.07*x+.068*z)+.098*speckle
    # Wisps break the contour at successively finer scales. The final
    # band on each guard hair is evaluated independently by both shaders.
    mist+=.052*cos(y*.207-z*.127)*sin(x*.171)
    flick=1.72*speckle+2.67*wisps
    silvercoat=mix(silver,np.array([99.,93.,88.]),mist)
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
    coat=mix(silvercoat,ink,.07+.86*dark**1.72)
    underside=1-ramp(102,147,y+.46*a+ripple)
    dots=ramp(1.11,1.96,sin(x*.22+z*.14+.3*ripple)+cos(.33*z-.14*x))
    coat=mix(coat,mix(snow,ink,.64*dots),underside)
    rings=ramp(-.48,.69,cos(.192*y+.05*x+sin(.14*z)+.26*ripple+.15*flick))
    leg=mx(ramp(45,80,x)*(1-ramp(124,163,y)),1-ramp(80,113,y))
    socks=ramp(31,49,y+.13*a+.57*ripple)
    arms=mix(snow,mix(silvercoat,ink,.168+rings*.591),socks)
    coat=mix(coat,arms,leg)
    toe_axis=np.abs(a-np.where(x>0,39.6,41.6))
    tip=np.where(x>0,x-117,x+103)
    toe_axis+=.056*(tip-19)+.21*speckle
    clefts=exp(-(toe_axis/1.29)**2)+exp(-((toe_axis-8.45)/1.31)**2)
    coat=mix(coat,ink,.097*clefts*ramp(18,24,tip)*(1-ramp(8,14,foot_y)))
    # Broken necklaces sweep up at the shoulders. Pale sternum at centre.
    level=y+.25*(x-141)-.008*a*a+1.21*ripple+.064*z+1.83*wisps+1.81*speckle
    collar=mx(1-ramp(3.7,13.6,np.abs(level-214)),1-ramp(3.3,14.5,np.abs(level-188)))
    collar=mx(collar,.43*(1-ramp(3,8,np.abs(level-166))))
    # Let the necklaces break into misted flecks behind the jaw. The
    # contracted skin on a sleeping neck otherwise compresses a stripe
    # into an apparently continuous diagonal seam.
    collar *= 1-.61*ramp(42,68,a+.9*ripple)*ramp(177,211,y)
    gap=1-ramp(6,27,np.abs(z+7*sin(.16*y)+2.5*ripple))
    breaks=np.clip(.92+.18*wisps-.54*gap-.45*(1-ramp(1,8,np.abs(a-37+flick))),.19,1)
    bib=mix(snow,np.array([38.,34.,33.]),.115+.727*collar*breaks)
    bib=mix(bib,silvercoat,.35*ramp(14,53,a))
    bib+=np.array([11.,3.,-5.])*(4*collar*(1-collar))[:,None]
    bib=mix(bib,ink,.29*dots*(1-ramp(163,195,y)))
    throat=ramp(99,144,x+.16*(y-174)-.15*a)*ramp(110,157,y)*(1-ramp(223,255,y))
    coat=mix(coat,bib,throat)
    # Five crown bands narrow at the brow and fan back down the nape.
    g=.43*ripple+.41*speckle
    spread=ramp(289,328,y)+.55*(1-ramp(119,175,x))
    # A forked M with a bright centre instead of a flat grey crossbar.
    # The two ascending strokes meet at the glabella and follow the fur.
    inkline=.34*g+.202*flick
    fork=1.5+.35*(y-288)-.0033*(y-288)**2+1.25*sin((y-289)*.25)
    stem=(1-ramp(.3,4.2,np.abs(a-fork+inkline)))*ramp(285,295,y)
    outer=(1-ramp(.44,4.56,np.abs(a-15.9+.11*(y-293)-4.3*spread+1.44*cos(.197*y)+.85*inkline)))*ramp(285,297,y)
    bevel=1-ramp(.43,3.66,np.abs(a-18.3+.52*(y-293)+inkline))
    peak=bevel*ramp(290,300,y)*(1-ramp(312,319,y))
    center=(1-ramp(.43,3.65,np.abs(z+inkline)))*ramp(296,312,y)
    freckles=exp(-((y-298-.34*(a-26)-inkline)/1.68)**2)*ramp(20,26,a)*(1-ramp(30,35,a))
    stripe=mx(mx(center,stem),mx(outer,peak*.82))
    stripe=mx(stripe,.69*freckles*(.52+.48*cos(a*1.38)))
    nape=mx(1-ramp(7,13,a+ripple),1-ramp(6,10,np.abs(a-25+ripple)))
    turn=ramp(120,175,x)
    stripe+=(nape-stripe)*(1-turn)
    head=mix(silvercoat,ink,np.clip(.123+.59*stripe+.065*wisps,0,.89))
    # Paired pale wedges immediately above the inner canthi. Their
    # shoulders widen towards the brow and taper back into the M.
    dy=(y-292)/12
    tip=np.abs(a-11.7-2.6*dy+.34*flick)
    drop=hypot(tip/(5.42-1.35*np.clip(dy,-1,1)),dy)
    head=mix(head,[241.,237.,224.],.949*(1-ramp(.4,1.33,drop))*ramp(184,208,x))
    # The dark eye corners turn down to meet the second cheek line.
    side=(a-35)+.29*(209-x)
    upper=y-282-.32*side+.016*side**2+1.18*g+.76*sin(.35*side)
    lower=y-264+.19*(a-32)-.006*side**2+1.16*g+1.6*sin(.32*side)
    sweep=mx((1-ramp(1.,5.4,np.abs(upper)))*ramp(31,37,a),
             (1-ramp(1.1,5.9,np.abs(lower)))*ramp(24,34,a))
    head=mix(head,ink,.592*sweep*ramp(163,196,x))
    cheek=ramp(44,68,a)*(1-ramp(273,308,y))*(.52+.48*sin(.37*y+.4*g+.11*a))
    head=mix(head,ink,.34*cheek)
    flick_line=y-256-.23*(a-35)+1.85*sin(a*.37)+1.42*g
    head=mix(head,ink,.44*(1-ramp(.44,3.89,np.abs(flick_line)))*ramp(26,36,a)*(1-ramp(47,59,a))*ramp(163,200,x))
    front=ramp(181,209,x)
    _,ey,ez=np.array(face['eyeL'])*1000
    ey+=lift
    rx,ry,slope=face['eyeShapeL']
    eyeu=(a-ez)/(rx*1000)
    eyev=(y-ey)/(ry*1000)-slope*eyeu
    ring=(1-ramp(.015,.49,np.abs(hypot(eyeu,eyev)-1.11+.042*flick)))*ramp(-.13,.66,-eyev)
    head=mix(head,np.array([245.,244.,232.]),front*ring*.35)
    head=mix(head,ink,.56*exp(-((a-14.8+.42*(y-273))/2.4)**2-((y-273)/9.8)**2)*front)
    mask=exp(-(a/12.8)**2-((y-268.8)/12.4)**2)*ramp(205,221,x)
    head=mix(head,np.array([193.,171.,143.]),mask)
    muzzle=(1-ramp(252,266,y+.14*a+.4*ripple))*front
    head=mix(head,snow,muzzle)
    for px,py,pz in face['follicles']:
        du=a-1000*pz
        dv=y-lift-1000*py-.2*du
        head=mix(head,ink,.438*np.exp(-.88*du*du-1.27*dv*dv)*front)
    head=mix(head,ink,.74*exp(-(z/8.5)**2-((y-243.7)/3.7)**2)*front)
    # Dark-backed, softly mottled pinnae and cool taupe concha.
    high,gap,extent,base=face['pinna']
    h=np.clip((y-300)/high,0,1)
    dz=a-gap-extent*h+face['tipSplay']*h*(1-h)+3.1*(1-ramp(271,310,y))
    across=dz/(6.5+(base-6.5)*(1-h**1.06))
    plane=x-153-7.5*h+.66*dz-5*(1-ramp(271,310,y))
    mid=10.5*(1-h**1.35)*(mn(1,across**2)-.57)
    ear=ramp(299,317,y)*ramp(20,38,a)*(1-ramp(172,187,x))
    patch=exp(-((h-.5)/.26)**2-(across/.66)**2)
    pinna=mix(ink,silver,.053+.36*patch+.16*ramp(-1,4,plane-mid))
    cup=(1-ramp(.68,.96,np.abs(across)))*ramp(.1,2.9,plane-mid)
    pinna=mix(pinna,np.array([140.,132.,126.]),cup)
    head=mix(head,pinna,ear)
    head+=np.array([6.8,1.6,-3.1])*mx(cheek,ear*(1-cup)*(1-ramp(.15,.58,h)))[:,None]
    edge=4*dark*(1-dark)*(1-leg)*(1-throat)
    coat+=np.array([6.6,1.5,-3.5])*edge[:,None]
    coat=mix(coat,head,ramp(210,255,y+.25*(x-140))*ramp(76,153,x))
    # Use distance along the curved centreline so the last 20% stays
    # solid charcoal regardless of orientation or tail movement.
    lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(tail,axis=0),axis=1))]
    t=np.interp(segment,np.arange(7),lengths)/lengths[-1]
    bands=ramp(-.86,.79,cos(t*10.7*np.pi+.089*ripple+.109*flick))
    tailcoat=mix(silvercoat*.85,ink,mx(.873*bands*(1-ramp(.699,.739,t)),ramp(.767,.823,t+.002*g)))
    coat=mix(coat,tailcoat,mx(tailweight,1-ramp(-192,-166,x)))
    return np.clip(((coat+12.1*speckle[:,None]+14.025)/269.025)**2.4,0,1).astype('f')
