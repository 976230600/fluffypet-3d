"""Bake skinning and grooming into an indexed glTF mesh for the web viewer."""
import struct
from kitten import *
from orbits import APEX, R, IRIS, CHAMBER, YAW, socket, lid_target, eye_layers

def anchors(p):
    mm = lambda *xyz: [v*.001 for v in xyz]
    f,h = p['legZ'],p['thighZ']
    fore = lambda s: [mm(107,182,s*f),mm(88,120,s*f),mm(109,28,s*f),mm(117,12,s*f)]
    rear = lambda s: [mm(-104,183,s*h),mm(-75,120,s*h),mm(-131,72,s*h),mm(-103,12,s*h)]
    rig = dict(pelvis=mm(-104,189,0),spine=mm(1.5,186.5,0),chest=mm(107,184,0),
        neck=mm(138,227,0),head=mm(169,278-HEAD_DROP,0),jaw=mm(211.3,244-HEAD_DROP,0),
        earL=mm(EAR_X,EAR_Y-HEAD_DROP,p['earGap']),earR=mm(EAR_X,EAR_Y-HEAD_DROP,-p['earGap']),
        tail=(tail_path*.001).tolist(),fl=fore(1),fr=fore(-1),hl=rear(1),hr=rear(-1),
        legScale=1.095,chonk=1.,bellyY=.119,modelKey='dango')
    from scipy.optimize import brentq
    apex=APEX
    eye = lambda side: mm(apex,p['eyeY']-HEAD_DROP,side*p['eyeSep'])
    # Project each row onto the curved muzzle. Pigment and whiskers use
    # the same 16 roots per side, including the mesh's 0.7 mm floor offset.
    roots=[]
    for row in range(4):
        for column in range(4):
            z=8.14+5.16*column+.97*row+.93*np.sin(3.6*column+2.2*row)
            y=p['noseY']-3.66-3.12*row+.178*(z-9)-.008*(z-13)**2+.38*np.cos(1.17*column+row)
            x=brentq(lambda u:head(u,y+.7,z,p),197.,p['noseX']+6.)
            roots.append(mm(x,y-HEAD_DROP,z))
    shape = [p['eyeRx']*.001,p['eyeRy']*.001,EYE_SLOPE*p['eyeRx']/p['eyeRy']]
    arc=np.linspace(0,np.pi,513)
    _,upper=lid_curve(np.cos(arc),np.sin(arc),p)
    face = dict(eyeL=eye(1),eyeR=eye(-1),eyeShapeL=shape,eyeShapeR=shape,eyeRadius=shape[0],
        nose=mm(p['noseX'],p['noseY']-HEAD_DROP,0),whiskerL=roots[5],whiskerR=[*roots[5][:2],-roots[5][2]],
        follicles=roots, noseSize=[.0126,.00755], earYaw=np.arctan(.66),
        corneaDepth=CHAMBER*.001, orbitAngle=YAW, globeRadius=R*.001, irisRadius=IRIS*.001, lidCoverage=(IRIS-upper.max())/(2*IRIS),
        upperLidDrop=.001*p['upperLidDrop'],tipSplay=p['tipSplay'],
        pinna=[p['earEnd']-EAR_Y,p['earGap'],p['earSpread'],p['earBase']],
        lidColor=[.111,.068,.047])
    return rig,face

def paint(m,p):
    P=m.vertices
    x,y,z=P.T
    az=np.abs(z)
    trunkD=trunk(x,y,az,p)
    legD=limbs(x,y,az,p)
    tailD=tail(x,y,az,p)
    w=np.zeros((len(P),28))
    hip=1-smooth(-128,-38,x)
    chest=smooth(-30,91,x)
    w[:,0]=hip
    w[:,1]=np.maximum(0.,1-hip-chest)
    w[:,2]=chest
    # Falloff along the neck is broad at the back and entirely rigid around
    # the lips, brow, chin and whisker follicles.
    # Blend along the oblique cervical axis instead of selecting the
    # larger of two field weights at the throat (a visible crease in loaf).
    hy = y+HEAD_DROP
    cervical = hy+np.clip((x-138)*.52,-43,32)
    neck = smooth(119,286,cervical)*smooth(45,128,x)
    # Give the nape a longer ramp along X. Otherwise the back of the
    # skull takes over the shoulder too quickly as the head lowers.
    nape = smooth(244,302,hy)
    vault = smooth(153,338,cervical)*smooth(68,139+25*nape,x)
    face = smooth(149,188,x)*smooth(175,238,hy)
    skull = vault+(1-vault)*face
    w[:,:3]*=((1-neck)*(1-skull))[:,None]
    w[:,3]=neck*(1-skull)
    ear=smooth(291,321,hy)*smooth(11,29,az)*(1-smooth(173,196,x))*skull
    w[:,4]=skull-ear
    w[:,5]=smooth(184,209,x)*(1-smooth(241,248,hy))*(1-smooth(17,31,az))*w[:,4]
    w[:,4]-=w[:,5]
    w[:,6]=ear*(z>0)
    w[:,7]=ear*(z<0)
    # A moving cap over the outside of the scapula and hindquarter.
    # Preserve medial belly support and fade before the sacrum.
    lateral=smooth(21,53,az)
    thigh=smooth(-177,-124,x)*(1-smooth(-76,-20,x))
    scapula=smooth(42,94,x)*(1-smooth(115,145,x))
    cap=lateral*(.85*thigh+.6*scapula)*(1-smooth(145,223,y))
    leg=smooth(-25,22,trunkD-legD)*(1-smooth(135,204,y))
    leg=leg+(1-leg)*cap
    # Leave the inguinal web mobile outside the midline while the
    # medial flank rides with the lumbar body through deep flexion.
    leg*=1.-smooth(88,139,y)*(1-smooth(11,31,az))*(1-smooth(-49,8,x))
    leg=np.maximum(leg,1-smooth(51,79,y))
    # Keep the axillary fold on the ribcage. Bone influence spreads
    # across the upper arm without dragging the medial belly into the elbow.
    shoulder=smooth(10,34,az)*smooth(38,89,x)
    leg*=1.-smooth(62,95,y)*smooth(0,48,x)*(1.-shoulder)
    leg*=smooth(20,63,np.abs(x))
    # Blend the scapular sheet through the rib surface. Do not carry the
    # thin medial axilla along with the rotating elbow during deep flexion.
    socket=smooth(87,157,y)*smooth(0,62,x)
    shoulderLayer=scapula*smooth(3,48,az)*(1-smooth(120,222,y))
    leg+=(.76*shoulderLayer-leg)*socket
    w*=1-leg[:,None]
    for front,s,k in [(True,1,14),(True,-1,17),(False,1,20),(False,-1,23)]:
        influence=leg*((x>0)==front)*(z*s>=0 if s==1 else z<0)
        upper=smooth(85,133,y) if front else smooth(88,136,y)
        shoe=1-smooth(18,36 if front else 34,y)
        heel=0 if front else 1-smooth(56,91,y)
        w[:,k]=upper*influence
        w[:,k+1]=(1-upper)*(1-shoe)*(1-heel)*influence
        w[:,k+2]=shoe*influence
        if not front: w[:,26 if s==1 else 27]=heel*(1-shoe)*influence

    _,segment=tail_coordinate(x,y)
    weight=smooth(-17.,23.,trunkD-tailD)*smooth(.02,.92,segment)
    w*=1-weight[:,None]
    # Cubic B-spline basis, folding missing endpoint taps into the end
    # link. This maintains partition of unity at the tip and sacrum.
    phase=segment-.5
    for i in range(-2,8):
        t=np.abs(phase-i)
        kernel=(np.maximum(2-t,0)**3-4*np.maximum(1-t,0)**3)/6
        w[:,8+min(5,max(i,0))]+=weight*kernel
    i,j=m.edges.T
    adj=coo_matrix((np.ones(len(i)),(i,j)),shape=(len(x),len(x))).tocsr()
    den=np.array(adj.sum(axis=1))
    # Preserve the analytic neck gradient across large and small faces.
    # Averaging neighbours without area weights kinks this field where
    # a high-resolution cheek meets the sparser shoulder.
    blur=.52*(1-smooth(103,154,y)*smooth(42,88,x))[:,None]
    for _ in range(4): w=(1-blur)*w+blur*(adj@w)/den
    spread=(.55*smooth(62,103,y)*(1-smooth(165,222,y))*smooth(23,74,x)*(1-smooth(111,144,x))+.48*weight)[:,None]
    for _ in range(7): w+=spread*((adj@w)/den-w)
    # At the moving shoulder, density changes sharply between strips
    # of triangles. Fit a local affine weight field on the flanks. Unlike
    # neighbour counts, equal areas have equal influence on the gradient.
    collar=smooth(60,83,x)*(1-smooth(138,158,x))*smooth(148,165,y)*(1-smooth(182,199,y))*smooth(37,54,az)
    ids=np.flatnonzero(collar)
    distance,j=cKDTree(P).query(P[ids],k=66)
    offset=P[j,:2]-P[ids,None,:2]
    design=np.concatenate([np.ones((*j.shape,1)),offset],axis=2)
    kernel=np.exp(-.5*(distance/6.2)**2)*np.bincount(m.faces.ravel(),
        weights=np.repeat(m.area_faces,3))[j]
    weighted=design.transpose(0,2,1)*kernel[:,None,:]
    coeff=np.linalg.solve(weighted@design,weighted@w[j])
    w[ids]+=collar[ids,None]*(np.maximum(0,coeff[:,0])-w[ids])
    ind=np.argsort(-w,axis=1)[:,:4]
    val=np.take_along_axis(w,ind,axis=1)
    val/=val.sum(axis=1,keepdims=True)
    assert np.isfinite(val).all() and np.min(val)>=0
    return ind,val,weight,segment,skull,ear

def groom(m,p,tailW,seg,skull,ear):
    x,y,z=m.vertices.T
    az=np.abs(z)
    height=y
    y=y+HEAD_DROP
    eyeU=(az-p['eyeSep'])/p['eyeRx']
    eyeV=(y-p['eyeY']-EYE_SLOPE*(az-p['eyeSep']))/p['eyeRy']
    eyeD=np.hypot(eyeU,eyeV)
    eye=(1-smooth(.82,1.15,eyeD))*smooth(190,205,x)
    nose=(1-smooth(.83,1.25,np.hypot(z/9,(y-p['noseY'])/5.7)))*smooth(p['noseX']-16,p['noseX']-8,x)
    lip=(1-smooth(1.58,3.5,np.abs(y-lip_height(az)-mouth_offset(z))-mouth_profile(z)[1]))*(1-smooth(11.,18.,az))*smooth(p['lipX']-10,p['lipX']+6,x)
    bare=np.maximum(nose,lip)
    foot=1-smooth(14,42,height)
    chest=np.exp(-((x-135)/45)**2-((y-173)/61)**2)
    length=1.04+.19*chest-.39*(1-smooth(55,128,height))-.18*foot
    # The short central face opens into long swept cheek and neck hairs.
    face=smooth(173,210,x)*(1-smooth(33,53,az))
    ruff=smooth(35,59,az)*(1-smooth(270,312,y))
    collar=(1-smooth(239,267,y))*(1-smooth(171,199,x))
    length+=(np.minimum(1.09,.39-.146*face+.64*ruff+.54*collar)-length)*skull
    # Lay the short flank of the cheek smoothly below the orbital rim.
    length-=.058*skull*smooth(34,49,az)*smooth(169,203,x)*np.exp(-((y-268)/16.)**2)
    length+=.088*smooth(190,209,x)*np.exp(-((eyeV-1.1)/.32)**2-eyeU**2)
    length=length*(1-ear)+(.245+.23*smooth(p['earEnd']-14,p['earEnd']-2,y))*ear
    # Gentle temple fringe through the transition from ruff to ear hair.
    length+=.095*skull*smooth(42,54,az)*np.exp(-((y-296)/12)**2)
    h,u,v,w=ear_frame(x,y,az,p)
    t=v/w
    # Keep the tips translucent, with ivory strands rooted only inside
    # the cup. Negative W encodes ear hairs and positive W the eyelid.
    opening=(1-smooth(.78,1.,np.abs(t)))*smooth(.08,.3,h)*(1-smooth(.53,.86,h))
    source=smooth(.02,.51,m.vertex_normals[:,0])*smooth(137,149,x)*(1-smooth(172,184,x))
    tuft=opening*source*smooth(-1.,4.3,u-p['earCup']*(1-h**1.35)*(np.minimum(1.,t*t)-.62))*(.39+.61*smooth(.21,.77,np.abs(t)))
    length+=tuft*1.05
    # Guard hairs fan below the malar shelf and along the soft dewlap,
    # leaving both the follicle rows and the active lip margin short.
    length+=.125*skull*smooth(222,235,y)*(1-smooth(235,245,y))*smooth(160,201,x)
    # Keep the deep ruff but shorten the outermost fibres around the
    # malar arc. Carry this same weight into the tangent field below.
    fringe = (smooth(68,73,az)*smooth(134,155,x)*(1-smooth(188,207,x))*
              smooth(240,257,y)*(1-smooth(288,306,y))*(1-ear))
    length*=1-.176*fringe
    y=height
    length=(length*(1-tailW)+1.055*tailW)*np.clip(1-bare*1.16,0,1)
    # W is regional. At the sole it carries the same pad coordinates
    # used in the sculpt, with the uncovered channels left furred.
    _,pad=pad_profile(x,z,p)
    pad=np.where(y<4.65,pad,0.)
    sole=1-smooth(4.5,9,y)
    ux=x-np.where(x>0,117,-103)
    uz=az-np.where(x>0,p['legZ'],p['thighZ'])
    heel=(1-smooth(-6.,5.,ux))*smooth(.51,.98,np.hypot((ux+3.)/p['foot'],uz/p['paw']))
    length=length*(1-sole)+sole*(.235+.132*heel)*(1-smooth(.015,.35,pad))
    eye=np.where(y<9,pad,eye)
    compress=(1-skull)*(1-foot)*(1-bare)
    flow=np.stack([-1+.8*chest,-.36-.75*chest,z*.004],axis=1)
    legs=1-smooth(66,142,y)
    flow=flow*(1-legs[:,None])+[.04,-1,0]*legs[:,None]
    # Short dorsal hairs fan towards the outer toes above the merged arch.
    dorsal=smooth(6,15,ux)*(1-smooth(23,31,y))*smooth(5,11,y)
    flow+=dorsal[:,None]*np.stack([.42+0*x,.16+0*x,.04*np.sign(z)*uz],axis=1)
    # The longer heel fringe wraps inward over the curved rear edge.
    sole_flow=np.stack([.86*(1-heel)-heel*(ux+7.)/14.,-.2-.49*heel,
                        np.sign(z)*(.12*(1-heel)-heel*uz/14.)],axis=1)
    flow=flow*(1-sole[:,None])+sole_flow*sole[:,None]
    brow=smooth(265,293,y+HEAD_DROP)*smooth(170,207,x)
    faceFlow=np.stack([-1+face*.54,-.49+1.39*brow-.42*ruff,z*(.018-.009*ruff)],axis=1)
    sweep=np.stack([x*0-1.12,y*0-.96,z*.0015],axis=1)
    lay = smooth(41,62,az)*smooth(124,155,x)*(1-smooth(189,210,x))*smooth(208,235,y-HEAD_SHIFT)*(1-smooth(268,289,y-HEAD_SHIFT))
    faceFlow+=lay[:,None]*(sweep-faceFlow)
    faceFlow=faceFlow*(1-ear[:,None])+np.stack([x*0-.24,y*0+1,np.sign(z)*.32],axis=1)*ear[:,None]
    comb=np.stack([.14+0*x,.84-.23*np.abs(t),np.sign(z)*(.16-1.24*t)],axis=1)
    feather=np.minimum(1,tuft*2)[:,None]
    faceFlow=faceFlow*(1-feather)+comb*feather
    flow=flow*(1-skull[:,None])+faceFlow*skull[:,None]
    tangent=np.gradient(tail_path,axis=0)
    tan=np.column_stack([np.interp(seg,np.arange(7),a) for a in tangent.T])
    flow=flow*(1-tailW[:,None])+tan/48*tailW[:,None]
    n=m.vertex_normals
    flow-=np.sum(flow*n,axis=1)[:,None]*n
    flow/=np.maximum(1e-8,np.linalg.norm(flow,axis=1))[:,None]
    return np.column_stack([length,nose,compress,eye-tuft]),flow


def write_glb(points,tri,normals,uv,ind,val,params,grain,lids,rig,face):
    # glTF indexes a position/normal/UV tuple. Store the welded index
    # explicitly so contact queries retain the closed geometric topology.
    data=bytearray()
    doc=dict(asset=dict(version='2.0',generator='Ruirui anatomical study'),scene=0,
             scenes=[dict(nodes=[0,1,2])],nodes=[],meshes=[],bufferViews=[],accessors=[],
             images=[],textures=[],materials=[],extensionsUsed=['KHR_materials_transmission','KHR_materials_ior'])
    def view(raw,target=None):
        desc=dict(buffer=0,byteOffset=len(data),byteLength=len(raw))
        if target: desc['target']=target
        doc['bufferViews'].append(desc)
        data.extend(raw)
        data.extend(bytes(-len(data)%4))
        return len(doc['bufferViews'])-1
    def acc(raw,index=False,pos=False,norm=False):
        raw=np.ascontiguousarray(raw)
        typ='SCALAR' if raw.ndim==1 else 'VEC'+str(raw.shape[1])
        item=dict(bufferView=view(raw.tobytes(),34963 if index else 34962),
                  componentType={'f':5126,'H':5123,'B':5121,'I':5125,'h':5122}[raw.dtype.char],count=len(raw),type=typ)
        if norm:item["normalized"]=True
        if pos:item.update(min=raw.min(axis=0).tolist(),max=raw.max(axis=0).tolist())
        doc['accessors'].append(item)
        return len(doc['accessors'])-1
    for i,name in enumerate(['silver','grain','rough']):
        doc['images'].append(dict(name=name,bufferView=view((WORK/(name+'.jpg')).read_bytes()),mimeType='image/jpeg'))
        doc['textures'].append(dict(source=i))
    doc['materials']=[
        dict(name='Silver tabby',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,
             metallicRoughnessTexture=dict(index=2)),normalTexture=dict(index=1,scale=.48)),
        dict(name='Iris',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.53)),
        dict(name='Cornea',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.045),
             extensions=dict(KHR_materials_transmission=dict(transmissionFactor=.98),
                              KHR_materials_ior=dict(ior=1.376)))]
    pairs=np.column_stack([tri.ravel(),uv.reshape(-1,2)])
    _,first,rev=np.unique(pairs,axis=0,return_index=True,return_inverse=True)
    welded=tri.ravel()[first]
    assert len(points)<65535 and len(welded)<65535,(len(points),len(welded))
    def sn(x):return np.rint(np.clip(x,-1,1)*32767).astype('h')
    # Align three-component vectors to a four-byte stride.
    def vector(x):
        packed=np.pad(sn(x),((0,0),(0,1)))
        j=acc(packed,norm=True)
        doc['accessors'][j]['type']='VEC3'
        doc['bufferViews'][doc['accessors'][j]['bufferView']]['byteStride']=8
        return j
    doc['extensionsUsed'].append('KHR_mesh_quantization')
    q=np.rint(val*65535).astype(int)
    q[:,0]+=65535-q.sum(axis=1)
    # Octahedral packing retains both hemispheres at 16 bits per axis.
    unit=grain[welded]
    octa=unit/np.maximum(1e-9,np.abs(unit).sum(axis=1,keepdims=True))
    uvdir=np.where(octa[:,2:3]<0,(1-np.abs(octa[:,1::-1]))*np.where(octa[:,:2]<0,-1,1),octa[:,:2])
    attr=dict(POSITION=acc(points[welded],pos=True), NORMAL=vector(normals[welded]),
              _BONES=acc(ind[welded].astype('B')), _WEIGHTS=acc(q[welded].astype('H'),norm=True),
              _GROOM=acc(sn(uvdir),norm=True),_MASKS=acc(sn(params[welded]/[2,1,1,1]),norm=True),
              _LID=acc(sn(lids[welded]/[.016,.016,1,2]),norm=True),
              TEXCOORD_0=acc(np.rint(uv.reshape(-1,2)[first]*65535).astype('H'),norm=True),
              _WELD=acc(welded.astype('H')))
    prim=dict(attributes=attr,indices=acc(rev.astype('H').ravel(),True),material=0)
    doc['meshes'].append(dict(name='Body',primitives=[prim],extras=dict(rig=rig,face=face,compact=1)))
    doc['nodes'].append(dict(mesh=0,name='Body'))
    for side,name in [(1,'EyeL'),(-1,'EyeR')]:
        layers=[]
        for i,(v,t,n) in enumerate(eye_layers(face,side,web=True)):
            attrs=dict(POSITION=acc(v,pos=True),NORMAL=vector(n))
            if not i:
                from orbits import basis
                local=(v-face['eyeL' if side==1 else 'eyeR'])@basis(side).T*1000
                r=np.linalg.norm(local[:,:2],axis=1)
                colors=np.tile([.28,.32,.14],(len(v),1))
                colors[(local[:,0]/6.95)**2+(local[:,1]/7.95)**2<1]=[.006,.009,.006]
                colors[r>10.8]=[.028,.033,.018]
                attrs['COLOR_0']=acc(np.rint(np.c_[colors,np.ones(len(colors))]*255).astype('B'),norm=True)
            layers.append(dict(attributes=attrs,indices=acc(t.ravel(),True),material=1+i))
        doc['nodes'].append(dict(name=name,mesh=len(doc['meshes'])))
        doc['meshes'].append(dict(name=name,primitives=layers))
    doc['buffers']=[dict(byteLength=len(data))]
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    (WEB/'dango.glb').write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)
                             +meta+struct.pack('<II',len(data),0x004e4942)+data)

def build():
    import argparse,atlas
    parser=argparse.ArgumentParser()
    parser.add_argument('--reuse-sculpt',action='store_true')
    parser.add_argument('--reuse-bake',action='store_true')
    parser.add_argument('--reuse-uv',action='store_true')
    parser.add_argument('--scan', type=Path, help='Optional local reconstruction')
    parser.add_argument('--photos', type=Path, help='Optional local view manifest')
    flags=parser.parse_args()
    p=json.loads(Path(__file__).with_name('shape.json').read_text())
    WORK.mkdir(parents=True,exist_ok=True)
    if flags.reuse_sculpt:
        data=np.load(WORK/'sculpt.npz')
        base=trimesh.Trimesh(data['v'],data['t'],process=False)
    else:
        base=mesh(p,1.22,29400)
        np.savez(WORK/'sculpt.npz',v=base.vertices,t=base.faces)
    rig,face=anchors(p)
    m,lids=socket(base,face,p)
    # Reproject local subdivisions onto the alar cartilage and toe
    # creases; a linear split alone cannot recover these small hollows.
    v=m.vertices
    select=(v[:,0]>p['lipX']+2)&(v[:,1]>208+HEAD_SHIFT)&(v[:,1]<249+HEAD_SHIFT)&(np.abs(v[:,2])<30)&(lids[:,3]==0)
    for _ in range(3):
        x,y,z=v[select].T
        fn=lambda xx:head(xx,y+.7+HEAD_DROP,np.abs(z),p)
        slope=(fn(x+.01)-fn(x-.01))/.02
        v[select,0]-=np.clip(fn(x)/np.maximum(.45,slope),-.34,.34)*smooth(.24,.74,slope)
    # Round the transition to the chin; preserve the philtrum, neck
    # and optical patch. Taper the lower outline in both projections.
    x,y,z=v.T
    y=y-HEAD_SHIFT
    jaw=smooth(174,201,y)*smooth(130,176,x)*(1-smooth(204,235,y))*smooth(7,54,abs(z))
    v[:,1]+=jaw*9.4
    v[:,2]*=1-.063*jaw
    # Recede the lower jaw below the whisker cushions. The chin
    # remains ahead of the eye but rounds back towards the throat.
    under=smooth(200,227,x)*(1-smooth(222,230.5,y+HEAD_SHIFT))
    v[:,0]-=under*(3.4+2.1*smooth(5,19,abs(z)))
    v[:,1]+=under*1.25
    # The lateral cushions turn up into the zygoma above the jaw.
    v[:,1]+=2.3*smooth(10,22,abs(z))*smooth(213,230,x)*(1-smooth(235.9,246.9,y+HEAD_SHIFT))
    # Tuck the submental fringe back towards the ruff, below the
    # lowered lip shelf. Leave the muzzle and follicle rows in place.
    chin=smooth(182,210,x)*(1-smooth(211,229,y+HEAD_SHIFT))*(1-smooth(12,34,abs(z)))
    v[:,1]+=chin*2.5
    v[:,0]-=chin*1.4
    # Crown arc and the naturally flared, low-set pinna root.
    # The multiview constraint lowers the crown relative to the template.
    arch=3.7 if flags.scan else 1.45
    v[:,1]+=arch*smooth(280,300,y)*np.exp(-(z/21)**2-((x-164)/39)**2)
    v[:,1]-=1.45*smooth(279,299,y)*np.exp(-((abs(z)-23)/11)**2-((x-164)/38)**2)
    # Taper the temple into the widened concha. Preserve tip splay.
    inset=1.9*np.exp(-((y-280)/17)**2)+4.5*np.exp(-((y-298)/16)**2)
    v[:,2]-=inset*np.sign(z)*smooth(46,67,abs(z))
    if flags.scan:
        from scan_fit import conform
        conform(m,lids,flags.scan,p)
        v=m.vertices
    assert m.is_volume and m.euler_number==2 and m.body_count==1
    symmetric=np.asarray(m.vertices*.001,dtype='f')
    sculpt_lips(v)
    # Intersect each asymmetric whisker root with the final triangulation.
    def roots(sign):
        out=[]
        a,b,c=v[m.faces].transpose(1,0,2)
        q,t=b-a,c-a
        det=q[:,1]*t[:,2]-q[:,2]*t[:,1]
        for _,y,z in face['follicles']:
            j,z0=1000*y,1000*z*sign
            j+=mouth_offset(z0)*(1-smooth(4,12,abs(j-lip_height(abs(z0))+HEAD_DROP)))
            dy,dz=j-a[:,1],z0-a[:,2]
            f=(dy*t[:,2]-dz*t[:,1])/np.where(det!=0,det,1)
            g=(dz*q[:,1]-dy*q[:,2])/np.where(det!=0,det,1)
            take=(f>=0)&(g>=0)&(f+g<=1)&(det!=0)
            out.append([max((a[:,0]+q[:,0]*f+t[:,0]*g)[take])*.001,j*.001,z0*.001])
        return out
    face['folliclesR']=roots(-1)
    face['follicles']=roots(1)
    xyz=np.asarray(m.vertices*.001,dtype='f')
    tri=np.asarray(m.faces,dtype='I')
    print(m, m.bounds, 'euler',m.euler_number,flush=True)
    ind,val,*regions=paint(m,p)
    params,grain=groom(m,p,*regions)
    active=lids[:,3]!=0
    ind[active]=[4,0,0,0]
    val[active]=[1,0,0,0]
    # Carry the cheek nap right up to the wet margin. Along the rim
    # the comb sweeps laterally, away from the centre of the cornea.
    from orbits import basis
    for side in (1,-1):
        sel=active&(v[:,2]*side>0)
        axes=basis(side)
        pole=1000*np.array(face['eyeL' if side==1 else 'eyeR'])
        local=(v[sel]-pole)@axes.T
        u,k,d=local.T
        edge=orbital_field(u,k,p)[0]
        envelope=smooth(.02,.42,np.abs(lids[sel,3]))
        length=(.143+.136*smooth(.73,4.4,edge))*smooth(.415,.714,edge)
        params[sel,0]+=envelope*(length-params[sel,0])
        tangent=np.c_[np.abs(k),-np.sign(k)*u,0*u]@axes
        tangent+=.28*np.c_[u,k,0*u]@axes
        normal=m.vertex_normals[sel]
        tangent-=np.sum(tangent*normal,axis=1)[:,None]*normal
        tangent/=np.maximum(.00001,np.linalg.norm(tangent,axis=1,keepdims=True))
        grain[sel]+=(tangent-grain[sel])*envelope[:,None]
        grain[sel]/=np.maximum(.00001,np.linalg.norm(grain[sel],axis=1,keepdims=True))
    params[np.abs(lids[:,3])>=1,0]=0
    params[active,1:]=0
    blink,smile=[lid_target(xyz,face,lids,k) for k in (0,1)]
    if flags.reuse_uv:
        old=np.load(WORK/'atlas.npz')
        assert np.array_equal(old['t'],tri)
        uv=old['uv']
    else:
        uv=atlas.unwrap(symmetric,tri)
        np.savez(WORK/'atlas.npz',v=xyz,t=tri,uv=uv)
    uv=atlas.portrait_chart(xyz,tri,lids,uv)
    if not flags.reuse_bake:
        atlas.bake(xyz,tri,uv,face,tail_path,regions[0],regions[1],lids,grain,flags.photos)
    pigment=atlas.root_colours(tri,uv,len(xyz))
    layers={}
    for side,name in [(1,'EyeL'),(-1,'EyeR')]:
        for i,(vertices,faces,_) in enumerate(eye_layers(face,side)):
            layers[name+str(i)+'Vertices']=vertices
            layers[name+str(i)+'Triangles']=faces
    np.savez(WORK/'Dango.npz',pigment=pigment,points=xyz,tri=tri,bones=ind,weights=val,
             rig=json.dumps(rig),face=json.dumps(face),grain=grain,params=params,uv=uv,
             lids=lids,blink=blink,smile=smile,**layers)
    # Avoid bias from skinny triangles where the surgical cut meets
    # the brow. Both sides of this transition lie on the implicit skin.
    normals=np.array(m.vertex_normals)
    x,y,z=v.T
    u=(abs(z)-p['eyeSep'])*np.cos(YAW)-(x-APEX)*np.sin(YAW)
    gap=orbital_field(u,y+HEAD_DROP-p['eyeY'],p)[0]
    band=(x>195)&(abs(lids[:,3])<.43)&(gap>3)&(gap<10)
    q=v[band]+[0,HEAD_DROP+FLOOR_OFFSET,0]
    def field_at(a):
        return head(a[:,0],a[:,1],abs(a[:,2]),p)
    grad=np.stack([field_at(q+h)-field_at(q-h) for h in .02*np.eye(3)],axis=1)
    grad/=np.maximum(1.e-8,np.linalg.norm(grad,axis=1,keepdims=True))
    t=smooth(3,5.6,gap[band])*(1-smooth(7.8,10,gap[band]))
    normals[band]+=t[:,None]*(grad-normals[band])
    normals/=np.linalg.norm(normals,axis=1,keepdims=True)
    write_glb(xyz,tri,normals,uv,ind,val,params,grain,lids,rig,face)
    print('Baked',len(tri),'triangles',flush=True)

if __name__=='__main__':
    build()
