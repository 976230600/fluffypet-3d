"""Ruirui, a classic silver tabby sculpt in millimetres. X points towards the nose.
The parametric volume may be conformed to an external head reconstruction.
"""
from pathlib import Path
import json
import numpy as np
from skimage.measure import marching_cubes
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
import trimesh
from scipy.interpolate import CubicSpline
import fast_simplification

WORK = Path(__file__).resolve().parents[2] / 'output' / 'pet-3d-studio' / 'Mochi'
WEB = Path(__file__).resolve().parents[1] / 'public' / 'models'
# Keep all face landmarks in the same local frame as the eye/lip
# fields. Translate the entire vault as one unit onto the thick ruff.
HEAD_DROP = 7.36
HEAD_SHIFT = 22. - HEAD_DROP
BODY_DROP = 12.
EYE_SLOPE = np.tan(np.deg2rad(7.4))
YAW = np.deg2rad(7.25)
R, APEX, IRIS = 18.25, 213.35, 11.32
FLOOR_OFFSET = .7
EAR_X, EAR_Y = 153., 300.
def ease5(a,b,x):
    s=np.clip((x-a)/(b-a),0.,1.)
    return s**3*(10+s*(6*s-15))

def medial_lift(c,s,p):
    """Lift the upper nasal quadrant only. Both canthi stay fixed."""
    return p['medialLift']*ease5(.08,.69,-c)*ease5(.02,.46,s)

def lid_curve(c,s,p):
    """Polar outline in the tangent plane of the corneal pole."""
    scale=1-(.054*c*s-.012)*c*s
    u=p['eyeRx']*scale*c
    # Keep the upper margin almost straight across the middle while
    # retaining a smooth transition to both canthi and a round lower arc.
    drop=p['upperLidDrop']*np.maximum(s,0.)**6
    return u,p['eyeRy']*scale*s+EYE_SLOPE*u-.94*ease5(.4,1,-c)-.69*s*s-drop+medial_lift(c,s,p)

def orbital_field(u,v,p):
    """Signed radial distance and skin height relative to the globe.
    Shared by the implicit sculpt, the tessellator and the lid rig.
    The edge meets the glass, then gains thickness under the fur.
    """
    a,b=u/p['eyeRx'],(v-EYE_SLOPE*u)/p['eyeRy']
    radial=np.maximum(1.e-6,np.hypot(a,b))
    c=a/radial
    # Recover the angle of the tear duct using a fixed point iteration.
    for _ in range(7):
        s2=np.maximum(0.,1-c*c)
        drop=p['upperLidDrop']*np.where(b>0,s2**3,0.)
        b=(v-EYE_SLOPE*u+.94*ease5(.4,1,-c)+.69*s2+drop-medial_lift(c,b/radial,p))/p['eyeRy']
        radial=np.maximum(1.e-6,np.hypot(a,b))
        c=a/radial
    h,k=lid_curve(c,b/radial,p)
    distance=((u-h)*c+(v-k)*b/radial)
    radius2=h*h+k*k
    sag=np.sqrt(R*R-radius2)-R
    t=np.maximum(distance,0.)
    # The temporal margin turns away from the cornea. Its tangent
    # falls back towards the temple while the nasal rim meets the stop.
    slope=.52+.17*ease5(0,8,v)-1.02*ease5(4.,11.,u)
    return distance,sag+.405+.73*(1-np.exp(-t/1.24))+slope*t

def orbital_skin(x,y,z,p,d):
    """Blend *before* meshing. No lid-specific relief is added afterwards.
    Both derivatives of the blend vanish on the outer transition.
    """
    dx,dz=x-APEX,z-p['eyeSep']
    u=dz*np.cos(YAW)-dx*np.sin(YAW)
    v=y-p['eyeY']-FLOOR_OFFSET
    depth=dx*np.cos(YAW)+dz*np.sin(YAW)
    gap,skin=orbital_field(u,v,p)
    w=(1-ease5(.32,9.8,gap))*ease5(-24.,-13.,depth)
    return d+(depth-skin-d)*w


# The relaxed caudal column starts low at the sacrum, grows steeper
# through the middle, then rolls forward at the distal joints.
tail_path = np.array([[-157,214,0],[-204,217,0],[-249,235,0],[-282,270,0],
                      [-290,316,0],[-278,364,0],[-244,398,0]],float)
tail_spline=CubicSpline(np.arange(7),tail_path,bc_type='natural')
tail_samples=tail_spline(np.linspace(0.,6.,49))

def mouth_offset(z):
    return .8*np.tanh(z/4.35)*(1-smooth(13.,24.,np.abs(z)))

def mouth_profile(z):
    return lip_height(np.abs(z))-HEAD_DROP+mouth_offset(z),.98*(1-smooth(1.35,9.1,np.abs(z-1.4)))

def lip_depth(h,r):
    return 1.29*r*np.exp(-(h/(.69+.55*r))**4)+.55*np.exp(-(h/1.56)**2)

def sculpt_lips(v):
    """Depress the mouth opening inside a single closed volume."""
    x,y,z=v.T
    center,r=mouth_profile(z)
    h=y-lip_height(np.abs(z))+HEAD_DROP
    weight=smooth(209,225,x)*(1-smooth(4.,12.,np.abs(h)))*(1-smooth(18.,24.,np.abs(z)))
    # After lowering the lip, stop its asymmetric curl above the
    # rounded chin. The centre, philtrum and both margins keep full travel.
    weight*=smooth(223.,229.,y)
    y+=weight*mouth_offset(z)
    # Turn the sloping underside of each pad into a rolled lip shelf.
    # Fade out at the central parting, whose depth is independent.
    shelf=smooth(2.,7.,np.abs(z))*(1-smooth(11.,19.,np.abs(z)))
    crease=.61*h*np.exp(-(h/2.65)**2)+.76*np.exp(-(h/.91)**2)
    x-=weight*(lip_depth(h,r)+shelf*crease)


def smooth(a,b,x):
    u = np.clip((x-a)/(b-a),0,1)
    return u*u*(3-2*u)

def join(a,b,k):
    h = np.maximum(0,k-np.abs(a-b))/k
    return np.minimum(a,b)-k*.25*h*h

def ball(x,y,z,a,b,c,u,v,w):
    return (np.sqrt(((x-a)/u)**2 + ((y-b)/v)**2 + ((z-c)/w)**2)-1)*min(u,v,w)

def tube(x,y,z,start,end,r,s):
    a,b,c = start
    dx,dy,dz = np.subtract(end,start)
    t = np.clip(((x-a)*dx+(y-b)*dy+(z-c)*dz)/(dx*dx+dy*dy+dz*dz),0,1)
    return np.sqrt((x-a-dx*t)**2+(y-b-dy*t)**2+(z-c-dz*t)**2)-r-t*(s-r)

def ear_frame(x,y,z,p):
    # The anterior rim rises slightly towards the nose. Rotate the opening
    # outwards, leaving a small recurved pocket near the lower outer edge.
    h = np.clip((y-EAR_Y)/(p['earEnd']-EAR_Y),0,1)
    seat = 1-smooth(271,310,y)
    v = z-p['earGap']-p['earSpread']*h+p['tipSplay']*h*(1-h)+5.1*seat
    w = 4.8+(p['earBase']-4.8)*(1-h**1.03)
    u = x-EAR_X-7.5*h+.66*v-5*seat
    return h,u,v,w

def pinna(x,y,z,p):
    h,u,v,w = ear_frame(x,y,z,p)
    t = v/w
    rim = np.minimum(t*t,1.)
    pocket = np.exp(-((t-.85)/.21)**2-((h-.23)/.16)**2)
    depth = p['earCup']*(1-h**1.35)
    # Swept, cupped plate with a soft rolled lip. Shape the two surfaces
    # together, so the thin distal wall never perforates at the apex.
    roll = np.exp(-((np.abs(t)-.87)/.14)**2)
    helix = np.exp(-((t+.29+.43*h)/.145)**2-((h-.26)/.31)**2)
    fold = np.exp(-((t-.73)/.12)**2-((h-.30+.1*t)/.09)**2)
    mid = depth*(rim-.62)+1.25*roll+2.4*pocket-2.3*fold+1.75*helix
    thickness = 2.69+3.09*(1-h)+1.45*rim*(1-h)
    # Add substance behind the lower concha only. Keeping the front
    # fixed preserves the rolled free rim and the opening for the tuft.
    backing = 6.5*(1-smooth(.08,.85,h))*(1-smooth(.24,1.,np.abs(t)))
    sheet = np.abs(u-mid+.5*backing)-thickness-.5*backing
    side = np.abs(v)-w-1.25*pocket
    cap = np.maximum(y-p['earEnd'],270-y)
    outside = -join(-side,-cap,10.2)
    leaf = -join(-sheet,-outside,5.2)
    # The auricular muscles close the back of the cup into the temple.
    # Keep a broad footprint at the root and a thin free leading edge.
    base = ball(x,y,z,146,290,34,21,25,15)
    return join(leaf,base,16.)

def lip_height(z):
    # The cleft rounds into a nearly level shelf under each whisker pad.
    return 242.2-1.22*(1-np.exp(-z*z/27.))-.32*smooth(7.,18.,z)

def head(x,y,z,p):
    e = lambda *args:ball(x,y,z,*args)
    # Distinct occiput, paired parietal wings and short frontal plate.
    # The forehead rolls back over a low crown. Orbital relief is
    # separate from the vault so it cannot inflate the whole forehead.
    skull=e(163,277,0,49,48.8,58.5)
    parietal=e(163,281,24,42,37,34.8)
    d=join(skull,parietal,14.)
    d=join(d,e(186,282,0,29,35.5,44.5),12.)
    d=join(d,e(170,266,31.5,43,38,37.5),17.)
    d=join(d,e(176,254,30.1,37,23,35.4),12.)
    d=join(d,e(194,266,32,20.35,19,24.3),10.)
    d=join(d,e(194.55,288.,22,22.65,20.,27),11.)
    d=join(d,e(198,284,0,17,19,17),9.)
    front=smooth(189,207,x)
    u=z-p['eyeSep']
    v=y-p['eyeY']-EYE_SLOPE*u
    # Glabella, infraorbital hollow, teardrop groove and arch of cheek.
    d+=front*(.44*np.exp(-(z/6.)**2-((y-294)/14.)**2)
        -1.66*np.exp(-(z/11.6)**2-((y-286)/11.5)**2)
        +1.21*np.exp(-((u+10+.26*(v+6))/4.)**2-((v+8.)/8.)**2)
        +1.6*np.exp(-(u/13.7)**2-((v+3)/9.2)**2)
        -1.25*np.exp(-((u-10)/13.)**2-((v+12)/8.6)**2)
        -.44*np.exp(-(u/21.)**2-((v-12.)/11.)**2))
    # Hollow the temporal wall locally, keeping the full lower jowl.
    # The low, broad medial brow runs into the descending nose plane.
    d+=ease5(177,207,x)*ease5(27,43,z)*(
        7.15*np.exp(-((y-279.8)/12.)**2)
        +1.2*np.exp(-((y-272.)/9.)**2))
    d-=front*(1.64*np.exp(-(z/10.)**2-((y-280.5)/10.8)**2)
              +.23*np.exp(-((z-22)/13.)**2-((y-294)/10.)**2))
    # Broad, soft mandibular shelf meeting the chin below the whiskers.
    d = join(d,e(181,250,20,28,19,25),14.)
    d = join(d,e(202.2,p['jawY'],0,22.7,14.9,p['jaw']),12.)
    # The nasal bones form a low wedge to the wide planum. The
    # whisker cushions sit on the maxilla, split by the philtrum.
    # Taper the stop into a sloping dorsum. The broad maxilla supports
    # the nasal wedge and both whisker pads down to the lip shelf.
    nx,ny,lip=p['noseX'],p['noseY'],p['lipX']
    d=join(d,e(206.2,260.5,0,16.7,19.85,23.7),11.)
    d=join(d,tube(x,y,z*.63,(209.75,282,0),(nx-10.05,ny,0),8.25,8.15),9.)
    d=join(d,e(lip,248.9,13.75,17.7,13.05,p['whisker']),8.2)
    d=join(d,e(lip-4.05,236.95,0,17.4,10.35,20.35),7.)
    d=join(d,e(nx-5.3,ny+.6,0,5.3,4.46,8.35),2.8)
    a=z-4.42
    comma=y-p['noseY']+.28-.49*a+.135*a*a
    d+=smooth(nx-12,nx-4,x)*(2.25*np.exp(-(a/1.79)**2-(comma/.98)**2)
        +.72*np.exp(-((a-1.28)/1.34)**2-((comma+.12)/.62)**2))
    d+=smooth(lip+1,lip+9,x)*1.53*np.exp(-(z/2.36)**2-((y-247.2)/5.6)**2)
    d=join(d,pinna(x,y,z,p),8.5)
    if np.ndim(d)==3:
        # Limit expensive orbit evaluation to the frontal volume.
        ix=np.ix_(x.ravel()>188,(y.ravel()>249)&(y.ravel()<310),z.ravel()<57)
        a,b,c=np.broadcast_arrays(x,y,z)
        d[ix]=orbital_skin(a[ix],b[ix],c[ix],p,d[ix])
        return d
    return orbital_skin(x,y,z,p,d)

# Sagittal landmarks of the pelvis, lumbar arch, floating ribs, deep
# thorax and withers. Interpolate heights, not radii of adjacent balls.
_sections = [-115,-88,-55,-31,-4,29,55,81,106,142]
_profile = CubicSpline(_sections, np.array([
    [243,256,265,267,264,257,255,256,246,237],
    [134,139,142,138,129,121,119,123,135,164],
    [62,63,62.5,63.5,64,65,67,66,59,46]]).T,bc_type='natural')

def trunk(x,y,z,p):
    # Softly clamp over the caps to keep the croup tangent continuous.
    station=_sections[0]+np.logaddexp(0.,(x-_sections[0])/9.)*9.
    station=_sections[-1]-np.logaddexp(0.,(_sections[-1]-station)/7.)*7.
    roof,keel,width=np.moveaxis(_profile(station),-1,0)
    width=width+(p['hip']-64)*(1-smooth(-88,-36,x))+(p['rib']-67)*smooth(-28,44,x)
    width+=(p['ruff']-59)*smooth(76,116,x)
    keel+=p['belly']-119
    axis=.5*(roof+keel)
    end=(x-station)/np.where(x<0,63.,29.)
    # The rib cage is deep with a fine sternum and ample shoulder.
    width=width*(1-.108*(1-smooth(123,185,y))*smooth(-39,43,x))
    body=(np.sqrt(end**2+((y-axis)/(.5*(roof-keel)))**2+(z/width)**2)-1)*66.
    # Distinct dorsal cervical notch and a sweeping prosternum. The
    # forward part of the throat has a longer radius than the nape.
    neck=tube(x,y,z,(105,185,0),(160,246,0),p['neck']+.5,p['neck']-3.)
    breast=tube(x,y,z*1.12,(113,161,0),(153,219,0),34,38)
    d=join(join(body,neck,18),breast,22)
    # Preserve space beneath the occiput where the neck leaves the blades.
    d+=4.1*np.exp(-((x-98)/20)**2)*smooth(217,251,y)
    # Hand off to the original cranial insertion under the jaw and
    # malar arch. Its registration is independent of the new thorax.
    collar=tube(x,y-HEAD_SHIFT,z,(91,194,0),(147,240,0),p['neck']+6,p['neck'])
    # Keep a continuous sternum on the centreline. The original
    # insertion takes over sooner beneath the lateral jowls.
    side=smooth(11,48,z)
    return d+(collar-d)*smooth(118,153,x)*smooth(178-5*side,252-29*side,y)

def neck_blend(x,y):
    return 15+15*(1-smooth(145,199,x))*(1-smooth(235,278,y-HEAD_SHIFT))

def axilla(x,y,z):
    # Widen the fold above the knee and ease it off near the distal limb.
    return (20+smooth(86,137,y)*(8+6*smooth(-22,79,x)))*(1-.53*smooth(180,247,y))*(.74+.26*smooth(9,33,np.abs(z)))

def pad_profile(x,z,p):
    """Sole relief in mm, plus a continuous leather coordinate.
    One rounded front lobe and two heel lobes share a broad palm.
    The four smaller domes follow the arc of the toes.
    """
    u = np.where(x>0,x-117,x+103)
    v = np.abs(np.abs(z)-np.where(x>0,p['legZ'],p['thighZ']))
    palm = join(((u+2.45)/5.72)**2+(v/5.9)**2, ((u+9.3)/5.55)**2+((v-4.85)/5.5)**2,.57)
    # Round the tiny notch where the two proximal lobes meet.
    palm = join(palm,((u+7.35)/5.12)**2+(v/8.75)**2,.34)
    toe = np.minimum(((u-13.6)/4.9)**2+((v-4.45)/3.52)**2,
                     ((u-8.3)/4.52)**2+((v-12.)/3.42)**2)
    q = np.maximum(0,np.minimum(palm,toe))
    bed = 3.12-.54*smooth(2.,6.5,u)
    # Curved perimeter rising into the heel and sides. Place the onset
    # beyond the lobes, retaining a continuous channel around the pad.
    radial = np.hypot((u+3.)/p['foot'],v/p['paw'])
    bed = bed + 3.25*smooth(.65,1.16,radial)*(1-smooth(-4.,6.,u))*smooth(1.,2.2,q)
    furrow = np.exp(-v*v/1.8)+np.exp(-((v-8.5)/1.5)**2)
    bed = bed + .42*furrow*smooth(8,17,u)*smooth(.87,1.39,q)
    # Compliant contact patch at the tip, followed by a curved shoulder.
    dome = smooth(.028,1.16,q**.82)
    return bed*dome, np.clip(1.20-q,0,1)

def limbs(x,y,z,p):
    e = lambda *args:ball(x,y,z,*args)
    f,a = p['legZ'],p['thighZ']
    # Scapula and triceps share the same oblique muscle sheet. Width
    # opens into the ribs at the top, thinning toward the olecranon.
    fore = tube(x,y,(z-f)*1.13,(108,186,0),(87,125,0),30,p['arm']+1.)
    blade=e(94+.27*(y-170),181,f-3,35,59,28)
    fore=join(fore,blade,13)
    fore=join(fore,tube(x,y,z,(87,125,f),(109,24,f),p['arm']-.3,p['wrist']),14)
    # A single swept broad thigh from the sloping pelvis into the
    # forward stifle. The posterior edge converges into the Achilles
    # tendon rather than ending in a shelf above the hock.
    thigh=e(-104-.41*(y-164),168,a-8,48,68,p['thigh'])
    knee=tube(x,y,(z-a)*1.25,(-104,182,0),(-70,121,0),33,22)
    thigh=join(thigh,knee,16.)
    web=e(-63+.48*(y-141),145,a-12,30,33,19)
    thigh=join(thigh,web,24.)
    ham=e(-131-.21*(y-141),146,a-5,26,63,22)
    thigh=join(thigh,ham,16.)
    shin=tube(x,y,(z-a)*1.04,(-74,121,0),(-131,72,0),21.4,p['ankle']+1.8)
    rear=join(thigh,shin,13)
    rear=join(rear,tube(x,y,z,(-131,72,a),(-110,20,a),p['ankle']+1.35,p['ankle']),8)
    leg = np.minimum(fore,rear)
    px = np.where(x>0,x-117,x+103)
    pz = np.abs(z-np.where(x>0,f,a))
    foot = ball(px,y,pz,-3,14.4,0,p['foot'],16.1,p['paw'])
    # A common fatty arch covers the distal phalanges. Joining four
    # exposed cylinders leaves dark vertical clefts even on unpainted skin.
    arch=ball(px,y,pz,6.3,13.1,0,17.25,14.4,17.5)
    foot=join(foot,arch,5.6)
    # Let the paired outer digits spread over the lateral pad while
    # tapering both the heel and the leading edge of the instep.
    outer=ball(px,y,pz,6.6,12.6,13.,10.7,10.,8.45)
    foot=join(foot,outer,3.8)
    # The toes separate only at their leading edge, below the furry instep.
    gap=np.exp(-(pz/1.12)**2)+np.exp(-((pz-8.45)/1.16)**2)
    foot+=1.17*gap*smooth(15,22,px+.017*pz*pz)*smooth(3,6,y)*(1-smooth(8,16,y))
    leg = join(leg,foot,9)
    # Locally sculpt the underside. Gaps lie above the contact points.
    floor,pad = pad_profile(x,z,p)
    radius = 1.35+4.7*(1-smooth(-3.,9.,px))*(1-smooth(.01,.25,pad))
    return -join(-leg,y-floor-.7,radius)

def tail_coordinate(x,y):
    # Distance in the sagittal plane is sufficient for the neutral tail.
    d2=1e9
    phase=0.
    for j,(a,b) in enumerate(zip(tail_samples,tail_samples[1:])):
        dx,dy=(b-a)[:2]
        u=np.clip(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1)
        r=(x-a[0]-dx*u)**2+(y-a[1]-dy*u)**2
        phase=np.where(r<d2,(j+u)/8.,phase)
        d2=np.minimum(d2,r)
    return d2,phase

def tail(x,y,z,p):
    d2,q=tail_coordinate(x,y)
    return np.sqrt(d2+z*z)-p['tail']+2.25*ease5(0,3,q)+4.0*ease5(.5,6.5,q)

def field(x,y,z,p):
    z = np.abs(z)
    d = join(trunk(x,y,z,p),limbs(x,y,z,p),axilla(x,y,z))
    d = join(d,tail(x,y,z,p),12)
    return join(d,head(x,y+HEAD_DROP,z,p),neck_blend(x,y))

def volume(p,step):
    # Only evaluate each anatomical field in its padded support box.
    lo = np.array([-329,-12,-96])
    hi = np.array([262,466,96])
    lo = np.floor(lo/step)*step
    axes = [np.arange(a,b,step,dtype='f') for a,b in zip(lo,hi)]
    grid = np.full(tuple(map(len,axes)),80.,'f')
    for fn,start,end,k in [(trunk,(-215,42,-113),(210,326,105),15),
                           (limbs,(-184,-12,-103),(163,263,103),15),
                           (tail,(-322,142,-50),(-119,464,43),12),
                           (head,(75,152,-92),(260,394,90),13)]:
        sl = tuple(slice(max(0,int((a-l)/step)), int((b-l)/step)+1) for a,b,l in zip(start,end,lo))
        x,y,z = np.ix_(*[a[s] for a,s in zip(axes,sl)])
        d = fn(x,y+HEAD_DROP if fn is head else y,np.abs(z),p)
        if fn is limbs: k = axilla(x,y,z)
        if fn is head: k = neck_blend(x,y)
        grid[sl] = join(grid[sl],d,k)
    points,tris,_,_ = marching_cubes(grid,0,spacing=(step,)*3,gradient_direction='ascent',allow_degenerate=False)
    return points+lo,tris.copy()

def refine_edges(mesh, soles=False):
    """Bisect shared plantar edges, including their transition triangles."""
    edges=mesh.edges_unique
    if soles:
        selected=np.all(mesh.vertices[edges,1]<6.6,axis=1)&(np.linalg.norm(mesh.vertices[edges[:,0]]-mesh.vertices[edges[:,1]],axis=1)>1.24)
    else:
        # Long forearm edges would bridge the elbow during a deep stretch.
        x,y,z=mesh.vertices[edges].mean(axis=1).T
        lengths=np.linalg.norm(mesh.vertices[edges[:,0]]-mesh.vertices[edges[:,1]],axis=1)
        selected=(x>13)&(x<171)&(y>18)&(y<178)&(lengths>8.)
        selected |= (x>69)&(x<162)&(y>160)&(y<234)&(lengths>6.6)
        selected |= (x>96)&(x<149)&(y>106)&(y<181)&(lengths>4.75)
        # Sub-millimetre nasal and lip tessellation and extra rings
        # around the pinnae, toe grooves and orbital boundary.
        y=y-HEAD_SHIFT
        selected |= (x>177)&(y>208)&(y<287)&(lengths>3.18)
        ring=np.hypot((np.abs(z)-25.675)/18.4,(y-257.1)/17.)
        selected |= (x>193)&(ring>.81)&(ring<1.26)&(lengths>1.78)
        selected |= (x>219)&(y<242)&(y>213)&(np.abs(z)<25)&(lengths>1.01)
        selected |= (x>110)&(y>275)&(lengths>4.25)
        selected |= (np.abs(x)>85)&(y+HEAD_SHIFT<29)&(lengths>3.1)
        selected |= (x<-82)&(y+HEAD_SHIFT>26)&(y+HEAD_SHIFT<65)&(lengths>5.2)
    mid=np.full(len(edges),-1,dtype=np.int64)
    mid[selected]=len(mesh.vertices)+np.arange(selected.sum())
    v=np.vstack([mesh.vertices,mesh.vertices[edges[selected]].mean(axis=1)])
    faces=mesh.faces
    marks=mid[mesh.edges_unique_inverse].reshape(-1,3)
    split=np.any(marks>=0,axis=1)
    result=[]
    for tri,ids in zip(faces[split],marks[split]):
        count=np.count_nonzero(ids>=0)
        # Rotate the face cyclically so AB and, when present, BC are split.
        i=np.argmax(ids>=0) if count==1 else (np.argmin(ids)+1)%3
        a,b,c=tri[i],tri[(i+1)%3],tri[(i+2)%3]
        ab,bc,ca=ids[i],ids[(i+1)%3],ids[(i+2)%3]
        if count==1:
            result.extend([(a,ab,c),(ab,b,c)])
        elif count==2:
            # The mirror reverses winding. Choose the same physical
            # diagonal on both sides before the next refinement pass.
            if v[a,2]+v[b,2]+v[c,2] >= 0:
                result.extend([(a,ab,c),(ab,bc,c),(ab,b,bc)])
            else:
                result.extend([(a,ab,bc),(a,bc,c),(ab,b,bc)])
        else:
            result.extend([(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)])
    return trimesh.Trimesh(v,np.vstack([faces[~split],result]),process=False)

def mesh(p,step=1.7,faces=54500):
    v,t = volume(p,step)
    # Keep the open half of the field, project its simplified boundary
    # onto the sagittal plane and weld the mirrored edge loops.
    t = t[np.min(v[t,2],axis=1) >= -1e-4]
    m = trimesh.Trimesh(v,t,process=True)
    # Preserve all five domes during edge collapse by measuring errors
    # on an expanded vertical scale in the bottom 12 mm only.
    detail = np.array(m.vertices)
    detail[:,1] += 4*np.minimum(0,detail[:,1]-12)
    v,t = fast_simplification.simplify(detail,np.array(m.faces),
                                        target_count=faces//2,agg=5)
    v[:,1] -= .8*np.minimum(0,v[:,1]-12)
    half = trimesh.Trimesh(v,t,process=True)
    seam = half.edges_unique[np.bincount(half.edges_unique_inverse)==1]
    v = np.array(half.vertices)
    v[:,2] = np.maximum(v[:,2],.001)
    v[seam.ravel(),2] = 0
    t = np.array(half.faces)
    m = trimesh.Trimesh(np.vstack((v,v*[1,1,-1])),np.vstack((t,t[:,::-1]+len(v))),process=True)
    if m.volume < 0: m.invert()
    if not m.is_watertight:
        trimesh.repair.fill_holes(m)
    assert m.is_watertight and m.is_winding_consistent
    assert m.body_count==1 and m.euler_number==2, (m.body_count,m.euler_number)
    # One pass of Taubin smoothing after edge collapse.
    trimesh.smoothing.filter_taubin(m,lamb=0.45,nu=0.47,iterations=4)
    m=refine_edges(m,soles=True)
    for _ in range(2): m=refine_edges(m)
    assert m.is_volume and m.euler_number==2 and m.body_count==1
    m.vertices[:,1] -= FLOOR_OFFSET
    x,y,z = m.vertices.T
    floor,pad = pad_profile(x,z,p)
    base = (y<5)&(m.vertex_normals[:,1]<-.24)
    # Reproject the sculpted domes while keeping the smooth heel fillet.
    restore = np.maximum(smooth(0.,.12,pad),1-smooth(.02,.47,np.abs(y-floor)))
    y[base]+= (floor[base]-y[base])*restore[base]
    # Diffuse residual faceting where the two heel lobes meet the
    # fillet. Keep the leather centres and the four toe domes fixed.
    local_x = x-np.where(x>0,117,-103)
    heel = (1-smooth(-7.,2.,local_x))*(1-smooth(5.,8.,y))
    heel *= smooth(.85,2.75,y)*(1-smooth(.02,.55,pad))
    i,j=m.edges.T
    neighbors=coo_matrix((np.ones(len(i)),(i,j)),shape=(len(x),len(x))).tocsr()
    degree=np.array(neighbors.sum(axis=1)).ravel()
    for _ in range(5):
        y += .63*heel*((neighbors@y)/degree-y)
    # Exactly seat each dome at its own apex, leaving its sides curved.
    for sx in (-1,1):
        for sz in (-1,1):
            px = x-(117 if sx>0 else -103)
            pz = z-sz*(p['legZ'] if sx>0 else p['thighZ'])
            for a,b in [(-6,0),(13.6,-4.45),(13.6,4.45),(8.3,-12),(8.3,12)]:
                i = np.argmin(np.where(base,(px-a)**2+(pz-b)**2,1e6))
                y[i] = 0.
    assert min(y)>=-1.e-6
    assert min(m.area_faces)>1.e-8
    return m
