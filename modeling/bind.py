"""Bake skinning and grooming into an indexed glTF mesh for the web viewer."""
import struct
from kitten import *

def anchors(p):
    mm = lambda *xyz: [v*.001 for v in xyz]
    f,h = p['legZ'],p['thighZ']
    fore = lambda s: [mm(107,162,s*f),mm(88,106,s*f),mm(109,28,s*f),mm(117,12,s*f)]
    rear = lambda s: [mm(-104,165,s*h),mm(-75,105,s*h),mm(-131,63,s*h),mm(-103,12,s*h)]
    rig = dict(pelvis=mm(-104,171,0),spine=mm(1.5,168.5,0),chest=mm(107,166,0),
        neck=mm(138,211,0),head=mm(169,278-HEAD_DROP,0),jaw=mm(206,244-HEAD_DROP,0),
        earL=mm(EAR_X,EAR_Y-HEAD_DROP,p['earGap']),earR=mm(EAR_X,EAR_Y-HEAD_DROP,-p['earGap']),
        tail=(tail_path*.001).tolist(),fl=fore(1),fr=fore(-1),hl=rear(1),hr=rear(-1),
        legScale=1.095,chonk=1.,bellyY=.080,modelKey='dango')
    # Find the apex on the actual facial field.
    from scipy.optimize import brentq
    apex=brentq(lambda x:head(x,p['eyeY'],p['eyeSep'],p),200.,235.)
    eye = lambda side: mm(apex,p['eyeY']-HEAD_DROP,side*p['eyeSep'])
    # Project each row onto the curved muzzle. Pigment and whiskers use
    # the same 12 roots per side, including the mesh's 0.7 mm floor offset.
    roots=[]
    for row in range(3):
        for column in range(4):
            z=7.8+4.22*column+.87*row+.32*np.sin(3.6*column+row)
            y=254.1-3.29*row+.17*(z-9)+.016*(z-13)**2+.23*np.cos(column+row)
            x=brentq(lambda u:head(u,y+.7,z,p),197.,241.)
            roots.append(mm(x,y-HEAD_DROP,z))
    shape = [p['eyeRx']*.001,p['eyeRy']*.001,EYE_SLOPE*p['eyeRx']/p['eyeRy']]
    face = dict(eyeL=eye(1),eyeR=eye(-1),eyeShapeL=shape,eyeShapeR=shape,eyeRadius=shape[0],
        nose=mm(p['noseX'],p['noseY']-HEAD_DROP,0),whiskerL=roots[5],whiskerR=[*roots[5][:2],-roots[5][2]],
        follicles=roots, noseSize=[.0144,.0087], earYaw=np.arctan(.81),
        corneaDepth=.0032, orbitAngle=np.deg2rad(11.5),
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
    w[:,5]=smooth(184,209,x)*(1-smooth(237,249,hy))*(1-smooth(17,31,az))*w[:,4]
    w[:,4]-=w[:,5]
    w[:,6]=ear*(z>0)
    w[:,7]=ear*(z<0)
    leg=smooth(-24,28,trunkD-legD)*(1-smooth(115,173,y))
    leg=np.maximum(leg,1-smooth(51,79,y))
    # Keep the axillary fold on the ribcage. Bone influence spreads
    # across the upper arm without dragging the medial belly into the elbow.
    shoulder=smooth(10,34,az)*smooth(38,89,x)
    leg*=1.-smooth(62,95,y)*smooth(0,48,x)*(1.-shoulder)
    leg*=smooth(22,60,np.abs(x))
    w*=1-leg[:,None]
    for front,s,k in [(True,1,14),(True,-1,17),(False,1,20),(False,-1,23)]:
        influence=leg*((x>0)==front)*(z*s>=0 if s==1 else z<0)
        upper=smooth(69,123,y) if front else smooth(78,125,y)
        shoe=1-smooth(18,36 if front else 34,y)
        heel=0 if front else 1-smooth(47,82,y)
        w[:,k]=upper*influence
        w[:,k+1]=(1-upper)*(1-shoe)*(1-heel)*influence
        w[:,k+2]=shoe*influence
        if not front: w[:,26 if s==1 else 27]=heel*(1-shoe)*influence

    ds=np.full(len(x),1e6)
    segment=np.zeros(len(x))
    for i,(a,b) in enumerate(zip(tail_path,tail_path[1:])):
        v=b-a
        u=np.clip(np.sum((P-a)*v,axis=1)/np.dot(v,v),0,1)
        r=np.linalg.norm(P-a-u[:,None]*v,axis=1)
        segment=np.where(r<ds,i+u,segment)
        ds=np.minimum(ds,r)
    weight=smooth(-17.,23.,trunkD-tailD)*smooth(.02,.92,segment)
    w*=1-weight[:,None]
    # Overlap adjacent links across each joint. Keep the sacral end
    # on the pelvis until the base cylinder emerges from the haunch.
    phase=np.clip(segment-.56,0,5)
    for i in range(6):
        w[:,8+i]=weight*np.maximum(0,1-np.abs(phase-i))
    i,j=m.edges.T
    adj=coo_matrix((np.ones(len(i)),(i,j)),shape=(len(x),len(x))).tocsr()
    den=np.array(adj.sum(axis=1))
    # Preserve the analytic neck gradient across large and small faces.
    # Averaging neighbours without area weights kinks this field where
    # a high-resolution cheek meets the sparser shoulder.
    blur=.52*(1-smooth(120,177,y)*smooth(42,90,x))[:,None]
    for _ in range(4): w=(1-blur)*w+blur*(adj@w)/den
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
    nose=(1-smooth(.83,1.25,np.hypot(z/9,(y-p['noseY'])/5.7)))*smooth(222,229,x)
    lip=(1-smooth(.26,2.4,np.abs(y-lip_height(az))))*(1-smooth(7.,15.5,az))*smooth(208,220,x)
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
    length=length*(1-ear)+(.235+.22*smooth(338,347,y))*ear
    # Gentle temple fringe through the transition from ruff to ear hair.
    length+=.095*skull*smooth(42,54,az)*np.exp(-((y-296)/12)**2)
    h,u,v,w=ear_frame(x,y,az,p)
    t=v/w
    # Keep the tips translucent, with ivory strands rooted only inside
    # the cup. Negative W encodes ear hairs and positive W the eyelid.
    opening=(1-smooth(.78,1.,np.abs(t)))*smooth(.08,.3,h)*(1-smooth(.53,.86,h))
    source=smooth(.02,.51,m.vertex_normals[:,0])*smooth(137,149,x)*(1-smooth(172,184,x))
    tuft=opening*source*(.39+.61*smooth(.21,.77,np.abs(t)))
    length+=tuft*.98
    # Guard hairs fan below the malar shelf and along the soft dewlap,
    # leaving both the follicle rows and the active lip margin short.
    length+=.27*skull*smooth(226,240,y)*(1-smooth(240,248,y))*smooth(160,201,x)
    # Keep the deep ruff but shorten the outermost fibres around the
    # malar arc. Carry this same weight into the tangent field below.
    fringe = (smooth(63,68,az)*smooth(134,155,x)*(1-smooth(188,207,x))*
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
    # The longer heel fringe wraps inward over the curved rear edge.
    sole_flow=np.stack([.86*(1-heel)-heel*(ux+7.)/14.,-.2-.49*heel,
                        np.sign(z)*(.12*(1-heel)-heel*uz/14.)],axis=1)
    flow=flow*(1-sole[:,None])+sole_flow*sole[:,None]
    brow=smooth(265,293,y+HEAD_DROP)*smooth(170,207,x)
    faceFlow=np.stack([-1+face*.54,-.49+1.39*brow-.42*ruff,z*(.018-.009*ruff)],axis=1)
    sweep=np.stack([x*0-1.12,y*0-.96,z*.0015],axis=1)
    lay = smooth(41,62,az)*smooth(124,155,x)*(1-smooth(189,210,x))*smooth(208,235,y)*(1-smooth(268,289,y))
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

def pack(arrays,extras):
    data=bytearray()
    views=[]
    access=[]
    for key,raw in arrays.items():
        raw=np.ascontiguousarray(raw)
        views.append(dict(buffer=0,byteOffset=len(data),byteLength=raw.nbytes,target=34963 if key=='index' else 34962))
        data.extend(raw.tobytes())
        data.extend(bytes(-len(data)%4))
        typ='SCALAR' if raw.ndim==1 else 'VEC'+str(raw.shape[1])
        item=dict(bufferView=len(views)-1,componentType={'f':5126,'H':5123,'B':5121}[raw.dtype.char],count=len(raw),type=typ)
        if key=='POSITION': item.update(min=raw.min(axis=0).tolist(),max=raw.max(axis=0).tolist())
        access.append(item)
    attr={k:i for i,k in enumerate(arrays) if k!='index'}
    doc=dict(asset=dict(version='2.0',generator='Ruirui implicit sculpt'),scene=0,
             scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name='Ruirui')],
             meshes=[dict(primitives=[dict(attributes=attr,indices=len(access)-1,extras=extras)])],
             buffers=[dict(byteLength=len(data))],bufferViews=views,accessors=access)
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    return struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)+meta+struct.pack('<II',len(data),0x004e4942)+data

if __name__=='__main__':
    p=json.loads(Path(__file__).with_name('shape.json').read_text())
    m=mesh(p,1.22,96000)
    print(m, m.bounds, 'euler',m.euler_number,flush=True)
    ind,val,*regions=paint(m,p)
    # Freeze bone weights on the original topology. The cheek correction
    # changes neither the joints nor the skin binding of any vertex.
    x,y,z=m.vertices.T
    m.vertices[:,2] -= np.sign(z)*cheek_inset(x,y,z,p['cheekInset'])
    assert m.is_volume and m.euler_number==2 and m.body_count==1
    params,grain=groom(m,p,*regions)
    rig,face=anchors(p)
    xyz=np.asarray(m.vertices*.001,dtype='f')
    assert len(xyz)<65536
    tri=np.array(m.faces,dtype='H')
    uv=np.clip(np.stack([(xyz[:,0]+.30)/.55,xyz[:,1]/.44],axis=1),.01,.99).astype('f')
    WORK.mkdir(parents=True,exist_ok=True)
    import coat
    pigment=coat.paint(xyz,face,tail_path,regions[0],regions[1])
    np.savez(WORK/'Dango.npz',pigment=pigment,points=xyz,tri=tri,bones=ind,weights=val,rig=json.dumps(rig),face=json.dumps(face),grain=grain,params=params)
    attrs=dict(POSITION=xyz,NORMAL=np.array(m.vertex_normals,dtype='f'),TEXCOORD_0=uv,
               _BONES=ind.astype('B'),_WEIGHTS=val.astype('f'),_GROOM=grain.astype('f'),
               _TABBY=pigment,_MASKS=params.astype('f'),index=tri.flatten())
    (WEB/'dango.glb').write_bytes(pack(attrs,dict(rig=rig,face=face)))
    print('Baked',len(tri),'triangles',flush=True)
