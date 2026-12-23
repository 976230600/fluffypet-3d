"""Ruirui, a classic silver tabby sculpt in millimetres. X points towards the nose.
The volume is sampled from scratch. Neither a base mesh nor a scan is imported.
"""
from pathlib import Path
import json
import numpy as np
from skimage.measure import marching_cubes
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
import trimesh
import fast_simplification

WORK = Path(__file__).resolve().parents[2] / 'output' / 'pet-3d-studio' / 'Mochi'
WEB = Path(__file__).resolve().parents[1] / 'public' / 'models'
# Coarse blocking pass. The fit script changes these parameters.
initial = dict(width=55., crown=47., depth=51., cheek=7., cheekY=266., jaw=20.,
               jawY=240., whisker=17., lipX=217., noseX=242., noseY=256.,
               eyeSep=24., eyeY=278., eyeRx=11., eyeRy=9.4, earGap=36., earSpread=14.,
               earEnd=353., earBase=22., earCup=8.,
               # Broader shoulders and metatarsals, defined in mm.
               neck=46.4, ruff=65., hip=64.4, rib=67.5, belly=69.2,
               thigh=26.5, arm=19.7, wrist=16.1, thighZ=41.6,
               paw=19.75, foot=20.2, ankle=14.85, tail=17.3, legZ=39.6)
# Keep all face landmarks in the same local frame as the eye/lip
# fields. Translate the entire vault as one unit onto the thick ruff.
HEAD_DROP = 22.
BODY_DROP = 12.
EYE_SLOPE = np.tan(np.deg2rad(6.3))
EAR_X, EAR_Y = 153., 300.
LID_MM = 1.46
LID_CREST = .796

def lid_margin(t):
    corner = smooth(.46,1.,-t)
    arch = np.maximum(0,1-t*t)**.539*(1-.12*corner)
    return LID_CREST*arch*(1-.094*t)-.082*corner
tail_path = np.array([[-159,208,0],[-204,222,0],[-244,249,0],[-271,290,0],
                      [-278,339,0],[-268,387,0],[-238,425,0]],float)-[0,BODY_DROP,0]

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
    v = z-p['earGap']-p['earSpread']*h+15*seat
    w = 3.8+(p['earBase']-3.8)*(1-h**.96)
    u = x-EAR_X-5.8*h+.81*v-5*seat
    return h,u,v,w

def pinna(x,y,z,p):
    h,u,v,w = ear_frame(x,y,z,p)
    t = v/w
    rim = np.minimum(t*t,1.)
    pocket = np.exp(-((t-.85)/.21)**2-((h-.23)/.16)**2)
    depth = p['earCup']*(1-h**1.35)
    # Swept, cupped plate with a soft rolled lip. Shape the two surfaces
    # together, so the thin distal wall never perforates at the apex.
    mid = depth*(rim-.57) + 1.6*pocket
    thickness = 2.56+2.1*(1-h)+1.45*rim*(1-h)
    # Add substance behind the lower concha only. Keeping the front
    # fixed preserves the rolled free rim and the opening for the tuft.
    backing = 5.2*(1-smooth(.08,.85,h))*(1-smooth(.24,1.,np.abs(t)))
    sheet = np.abs(u-mid+.5*backing)-thickness-.5*backing
    side = np.abs(v)-w-1.25*pocket
    cap = np.maximum(y-p['earEnd'],273-y)
    outside = -join(-side,-cap,11.7)
    leaf = -join(-sheet,-outside,5.2)
    # The auricular muscles close the back of the cup into the temple.
    # Keep a broad footprint at the root and a thin free leading edge.
    base = ball(x,y,z,146,290,34,21,25,15)
    return join(leaf,base,16.)

def lip_height(z):
    # The cleft rounds into a nearly level shelf under each whisker pad.
    return 247.10 - 1.22*(1-np.exp(-z*z/12.)) + .28*smooth(5.5,14.,z)

def head(x,y,z,p,lid_mm=LID_MM):
    e = lambda *args:ball(x,y,z,*args)
    # A single oval vault. The zygomatic flare falls away on both
    # sides of its apex above a rounded chin.
    # Preserve the orbital plane and flare out below the outer canthus.
    malar = np.exp(-((y-p['cheekY'])/36.)**2-((x-172)/42.)**2)
    pad = 6.5*np.exp(-((y-262)/31.)**2-((x-172)/40.)**2)
    temple = (p['width']-57.35)+(p['cheek']-6.5)*malar
    # Carry the curve through the temples and down beneath the eyes.
    # This rolls off a full jowl gradually into the broad mandible.
    temple += (3.4*np.exp(-((y-295)/19)**2)+2.1*np.exp(-((y-245)/14)**2))*np.exp(-((x-172)/36)**2)
    cheek_z = z/(1.+temple*smooth(32,62,z)/63.)
    # Recede the brow into a sloped frontal vault. The centreline
    # starts receding first, leaving the lateral eyelid roll intact.
    setback = 6.2*smooth(282+10*smooth(4,17,z),324,y)*smooth(165,204,x)
    # Lower only the crown, keeping the throat and adult neck in place.
    vault_y = y+(50.06-p['crown'])*smooth(279,323,y)
    d = ball(x+setback,vault_y,cheek_z,169,276,0,p['depth'],50.06,57.35)
    d -= smooth(18,54,z)*(pad-1.35*(1-smooth(229,253,y)))
    # Unify the orbital and malar contours in oblique projection.
    d += 0.76*smooth(36,50,z)*np.exp(-((x-203)/16.)**2-((y-270)/17.)**2)
    # Paired orbital cushions face forward above a small suborbital hollow.
    d -= smooth(181,205,x)*(3.8*np.exp(-((z-35)/16.5)**2-((y-281)/20.)**2)
            -0.7*np.exp(-((z-27)/10.)**2-((y-263)/6.5)**2))
    # Broad, soft mandibular shelf meeting the chin below the whiskers.
    d = join(d,e(181,247,24,28,20,26),14.)
    d = join(d,e(201,p['jawY'],0,20.4,13.2,p['jaw']),10.)
    # Shallow stop at the glabella. The short bridge springs from
    # below the stop, with two overlapping but distinct whisker pads.
    d += 1.84*np.exp(-((y-280)/8.4)**2-(z/11.8)**2)*smooth(203,216,x)
    d = join(d,tube(x,y,z*.74,(205,276,0),(p['noseX']-8,p['noseY'],0),8.55,6.85),8.)
    d = join(d,e(p['lipX'],252.3,11.3,14.35,11.4,p['whisker']),7.1)
    # A wide planum rolls down from a straight upper edge into a
    # central tip. Its alar wings and the philtrum are sculpted in relief.
    d = join(d,e(p['noseX']-4.6,p['noseY']+.75,0,4.7,4.22,8.15),3.7)
    d = join(d,e(209,241.4,0,13.6,9.25,15.2),5.)
    d += smooth(223,231,x)*.85*np.exp(-((z-5.1)/1.48)**2-((y-260-.4*(z-5))/1.06)**2)
    d += smooth(211,222,x)*(1.27*np.exp(-(z/2.26)**2-((y-251.9)/5.3)**2)
        + .73*np.exp(-((y-.7-lip_height(z))/1.62)**2)*(1-smooth(8,16,z)))
    # The relaxed lid hangs in front of a shallow corneal cap. Its
    # orbital cushion dissipates before the bridge and the cheekbone.
    u = z-p['eyeSep']
    v = y-p['eyeY']-EYE_SLOPE*u
    t = u/p['eyeRx']
    arch = np.exp(-((v-10.85)/7.8)**2-(u/20)**2)*smooth(3,15,z)
    cap = np.exp(-.91*t*t-(v/(1.09*p['eyeRy']))**2)
    margin = p['eyeRy']*lid_margin(t)
    fold = np.exp(-((v-margin-2.32)/3.12)**2)*(1-smooth(.61,1.21,np.abs(t)))
    # A small orbital yaw correction pivots about the corneal apex.
    # Carry it through the lid margin, so the brow still covers the eye.
    orbit = -.025*u*np.exp(-(u/16.)**2-((v-4.)/18.)**2)*smooth(3,12,z)
    lower = 1.55*np.exp(-((v+9.4)/4.6)**2-(u/14.8)**2)
    # Recess the whole orbit, not just the pupil. Fade into the
    # zygoma and the nasal bridge without forming a circular groove.
    socket = 1.33*np.exp(-(u/18.5)**2-((v-4.)/17.5)**2)*smooth(3,13,z)
    d -= smooth(185,203,x)*((3.31+.53*t+.25*smooth(.26,.68,t))*arch+.34*cap+lid_mm*fold+orbit+lower-socket)
    return join(d,pinna(x,y,z,p),8.5)

# The body fit and simplification stay fixed. Refine only the outer
# cheeks on that topology, so changes never re-triangulate a foot or
# move a whisker. Heights are in the final, planted mesh frame (mm).
CHEEK_Y = np.array([210.,219.,226.,233.,240.,247.,254.,261.,268.,276.,286.])

def cheek_band(x,z):
    return (smooth(127.,155.,x)*(1-smooth(187.,214.,x))
            *smooth(39.,65.,np.abs(z))*np.exp(-((x-176.)/37.)**2))

def cheek_inset(x,y,z,offsets):
    from scipy.interpolate import CubicSpline
    profile=CubicSpline(CHEEK_Y,offsets,bc_type='clamped')
    # A low, broad fillet behind the cheek meets the ear root in plan
    # view. The neck, breast and the blade itself receive no offset.
    fillet = (1.92*smooth(126,140,x)*(1-smooth(140,162,x))
              *smooth(207,239,y)*(1-smooth(266,281,y))*smooth(44,60,np.abs(z)))
    return cheek_band(x,z)*profile(np.clip(y,CHEEK_Y[0],CHEEK_Y[-1]))-fillet

def trunk(x,y,z,p):
    e = lambda *args:ball(x,y,z,*args)
    # Continuous thoracolumbar section. A shallow arch across the
    # saddle keeps the rib cage and pelvis from reading as two balls.
    hip = 1-smooth(-106,-24,x)
    shoulder = smooth(4,89,x)
    breadth = p['rib']+(p['hip']-p['rib'])*hip+(p['ruff']-p['rib'])*shoulder
    axis = 167+2.2*hip+3.4*shoulder
    cap = (x-np.clip(x,-94,76))/81.
    height = p['belly'] + 7.2*np.exp(-((x+12)/65)**2)-2.2*hip-2.4*shoulder
    # Let the pouch sag behind the ribs, keeping the sternum higher.
    bottom = p['belly']-5.4+8.3*np.exp(-((x+36)/48)**2)-4*shoulder
    radius = bottom+(height-bottom)*smooth(157,183,y)
    d = (np.sqrt(cap*cap+((y-axis)/radius)**2+(z/breadth)**2)-1)*77.
    # The mane rises out of the breast, following the short neck.
    d = join(d,tube(x,y,z,(91,177,0),(147,239,0),p['neck']+6,p['neck']),33.)
    return d

def neck_blend(x,y):
    return 15+13*(1-smooth(145,185,x))*(1-smooth(235,278,y))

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
    fore = tube(x,y,z,(107,158,f),(88,106,f),p['arm']+9,p['arm'])
    fore = join(fore,tube(x,y,z,(88,108,f),(109,24,f),p['arm']-1,p['wrist']),10)
    # Lateral compression preserves the length of the hamstrings
    # without the spherical outer haunch of a capsule.
    thigh = e(-98,142,a-3,50,65,p['thigh'])
    muscle = tube(x,y,(z-a)*1.18,(-104,154,0),(-75,105,0),34,28)
    thigh = join(thigh,muscle,12)
    shin = tube(x,y,(z-a)*1.09,(-79,109,0),(-131,63,0),24.5,p['ankle']+1.4)
    rear = join(thigh,shin,11)
    rear = join(rear,tube(x,y,z,(-131,63,a),(-110,20,a),p['ankle']+.6,p['ankle']),8)
    leg = np.minimum(fore,rear)
    px = np.where(x>0,x-117,x+103)
    pz = np.abs(z-np.where(x>0,f,a))
    foot = ball(px,y,pz,-3,14.4,0,p['foot'],16.1,p['paw'])
    for j,l in [(4.45,13.6),(12.,8.3)]:
        foot = join(foot,ball(px,y,pz,l,12.7,j,13.8,14.6,7.35),1.6)
    leg = join(leg,foot,9)
    # Locally sculpt the underside. Gaps lie above the contact points.
    floor,pad = pad_profile(x,z,p)
    radius = 1.35+4.7*(1-smooth(-3.,9.,px))*(1-smooth(.01,.25,pad))
    return -join(-leg,y-floor-.7,radius)

def tail(x,y,z,p):
    d = 1e5
    for j,(a,b) in enumerate(zip(tail_path,tail_path[1:])):
        rad = p['tail']
        d = join(d,tube(x,y,z,a,b,rad-j*.40+(2.8 if j==0 else 0),rad-(j+1)*.40),6.)
    return d

def field(x,y,z,p):
    z = np.abs(z)
    d = join(trunk(x,y,z,p),limbs(x,y,z,p),15+12*smooth(15,90,x))
    d = join(d,tail(x,y,z,p),16)
    return join(d,head(x,y+HEAD_DROP,z,p),neck_blend(x,y))

def volume(p,step):
    # Only evaluate each anatomical field in its padded support box.
    lo = np.array([-313,-12,-96])
    hi = np.array([262,457,96])
    lo = np.floor(lo/step)*step
    axes = [np.arange(a,b,step,dtype='f') for a,b in zip(lo,hi)]
    grid = np.full(tuple(map(len,axes)),80.,'f')
    for fn,start,end,k in [(trunk,(-215,42,-113),(210,326,105),15),
                           (limbs,(-184,-12,-103),(163,240,103),15),
                           (tail,(-312,142,-50),(-119,456,43),16),
                           (head,(75,152,-92),(260,394,90),13)]:
        sl = tuple(slice(max(0,int((a-l)/step)), int((b-l)/step)+1) for a,b,l in zip(start,end,lo))
        x,y,z = np.ix_(*[a[s] for a,s in zip(axes,sl)])
        d = fn(x,y+HEAD_DROP if fn is head else y,np.abs(z),p)
        if fn is limbs: k += 12*smooth(15,90,x)
        if fn is head: k = neck_blend(x,y)
        grid[sl] = join(grid[sl],d,k)
    points,tris,_,_ = marching_cubes(grid,0,spacing=(step,)*3,gradient_direction='ascent',allow_degenerate=False)
    return points+lo,tris.copy()

def refine_edges(mesh, soles=False):
    """Bisect shared plantar edges, including their transition triangles."""
    edges=mesh.edges_unique
    if soles:
        selected=np.all(mesh.vertices[edges,1]<6.6,axis=1)
    else:
        # Long forearm edges would bridge the elbow during a deep stretch.
        x,y,z=mesh.vertices[edges].mean(axis=1).T
        lengths=np.linalg.norm(mesh.vertices[edges[:,0]]-mesh.vertices[edges[:,1]],axis=1)
        selected=(x>13)&(x<171)&(y>18)&(y<178)&(lengths>10.)
        # Preserve the narrow silver channels between the brow stripes.
        selected |= (x>173)&(y>286-HEAD_DROP)&(np.abs(z)<32)&(lengths>1.98)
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
    for _ in range(3): m=refine_edges(m)
    assert m.is_volume and m.euler_number==2 and m.body_count==1
    m.vertices[:,1] -= .7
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
