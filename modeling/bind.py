"""Bake skinning and grooming into an indexed glTF mesh for the web viewer."""
import struct
from kitten import *
from orbits import APEX, R, IRIS, CHAMBER, YAW, socket, lid_target, eye_layers

def anchors(p):
    mm = lambda *xyz: [v*.001 for v in xyz]
    f,h = p['legZ'],p['thighZ']
    fore = lambda s: [mm(107,162,s*f),mm(88,106,s*f),mm(109,28,s*f),mm(117,12,s*f)]
    rear = lambda s: [mm(-104,165,s*h),mm(-75,105,s*h),mm(-131,63,s*h),mm(-103,12,s*h)]
    rig = dict(pelvis=mm(-104,171,0),spine=mm(1.5,168.5,0),chest=mm(107,166,0),
        neck=mm(138,211,0),head=mm(169,278-HEAD_DROP,0),jaw=mm(211.3,244-HEAD_DROP,0),
        earL=mm(EAR_X,EAR_Y-HEAD_DROP,p['earGap']),earR=mm(EAR_X,EAR_Y-HEAD_DROP,-p['earGap']),
        tail=(tail_path*.001).tolist(),fl=fore(1),fr=fore(-1),hl=rear(1),hr=rear(-1),
        legScale=1.095,chonk=1.,bellyY=.080,modelKey='dango')
    from scipy.optimize import brentq
    apex=APEX
    eye = lambda side: mm(apex,p['eyeY']-HEAD_DROP,side*p['eyeSep'])
    # Project each row onto the curved muzzle. Pigment and whiskers use
    # the same 16 roots per side, including the mesh's 0.7 mm floor offset.
    roots=[]
    for row in range(4):
        for column in range(4):
            z=8.3+4.54*column+.89*row+.32*np.sin(3.6*column+row)
            y=256.25-3.32*row+.153*(z-9)+.013*(z-13)**2+.23*np.cos(column+row)
            x=brentq(lambda u:head(u,y+.7,z,p),197.,248.)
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
    length=length*(1-ear)+(.245+.44*smooth(338,350,y))*ear
    # Gentle temple fringe through the transition from ruff to ear hair.
    length+=.095*skull*smooth(42,54,az)*np.exp(-((y-296)/12)**2)
    h,u,v,w=ear_frame(x,y,az,p)
    t=v/w
    # Keep the tips translucent, with ivory strands rooted only inside
    # the cup. Negative W encodes ear hairs and positive W the eyelid.
    opening=(1-smooth(.78,1.,np.abs(t)))*smooth(.08,.3,h)*(1-smooth(.53,.86,h))
    source=smooth(.02,.51,m.vertex_normals[:,0])*smooth(137,149,x)*(1-smooth(172,184,x))
    tuft=opening*source*(.39+.61*smooth(.21,.77,np.abs(t)))
    length+=tuft*1.36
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


def write_glb(points,tri,normals,uv,ind,val,params,grain,lids,blink,smile,rig,face):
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
    def acc(raw,index=False,pos=False):
        raw=np.ascontiguousarray(raw)
        typ='SCALAR' if raw.ndim==1 else 'VEC'+str(raw.shape[1])
        item=dict(bufferView=view(raw.tobytes(),34963 if index else 34962),
                  componentType={'f':5126,'H':5123,'B':5121,'I':5125}[raw.dtype.char],count=len(raw),type=typ)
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
    attrs=dict(POSITION=points,NORMAL=normals,_BONES=ind.astype('B'),_WEIGHTS=val,
               _GROOM=grain,_MASKS=params,_LID=lids)
    attr={k:acc(np.asarray(a[welded],'f'),pos=k=='POSITION') for k,a in attrs.items()}
    attr['TEXCOORD_0']=acc(uv.reshape(-1,2)[first].astype('f'))
    attr['_WELD']=acc(welded.astype('f'))
    targets=[dict(POSITION=acc(target[welded].astype('f'),pos=True)) for target in [blink,smile]]
    prim=dict(attributes=attr,indices=acc(rev.astype('I').ravel(),True),material=0,targets=targets)
    doc['meshes'].append(dict(name='Body',primitives=[prim],weights=[0.,0.],
                        extras=dict(rig=rig,face=face,targetNames=['Blink','Smile'])))
    doc['nodes'].append(dict(mesh=0,name='Body'))
    for side,name in [(1,'EyeL'),(-1,'EyeR')]:
        layers=[]
        for i,(v,t,n) in enumerate(eye_layers(face,side)):
            attrs=dict(POSITION=acc(v,pos=True),NORMAL=acc(n))
            if not i:
                from orbits import basis
                local=(v-face['eyeL' if side==1 else 'eyeR'])@basis(side).T*1000
                r=np.linalg.norm(local[:,:2],axis=1)
                colors=np.tile([.28,.32,.14],(len(v),1))
                colors[(local[:,0]/6.95)**2+(local[:,1]/7.95)**2<1]=[.006,.009,.006]
                colors[r>10.8]=[.028,.033,.018]
                attrs['COLOR_0']=acc(colors.astype('f'))
            layers.append(dict(attributes=attrs,indices=acc(t.ravel(),True),material=1+i))
        doc['nodes'].append(dict(name=name,mesh=len(doc['meshes'])))
        doc['meshes'].append(dict(name=name,primitives=layers))
    doc['buffers']=[dict(byteLength=len(data))]
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    (WEB/'dango.glb').write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)
                             +meta+struct.pack('<II',len(data),0x004e4942)+data)

def build():
    import argparse,coat,atlas
    parser=argparse.ArgumentParser()
    parser.add_argument('--reuse-sculpt',action='store_true')
    parser.add_argument('--reuse-bake',action='store_true')
    parser.add_argument('--reuse-uv',action='store_true')
    flags=parser.parse_args()
    p=json.loads(Path(__file__).with_name('shape.json').read_text())
    WORK.mkdir(parents=True,exist_ok=True)
    if flags.reuse_sculpt:
        data=np.load(WORK/'sculpt.npz')
        base=trimesh.Trimesh(data['v'],data['t'],process=False)
    else:
        base=mesh(p,1.22,107000)
        np.savez(WORK/'sculpt.npz',v=base.vertices,t=base.faces)
    rig,face=anchors(p)
    m,lids=socket(base,face,p)
    # Reproject local subdivisions onto the alar cartilage and toe
    # creases; a linear split alone cannot recover these small hollows.
    v=m.vertices
    select=(v[:,0]>222)&(v[:,1]>208)&(v[:,1]<249)&(np.abs(v[:,2])<30)&(lids[:,3]==0)
    for _ in range(3):
        x,y,z=v[select].T
        fn=lambda xx:head(xx,y+.7+HEAD_DROP,np.abs(z),p)
        slope=(fn(x+.01)-fn(x-.01))/.02
        v[select,0]-=np.clip(fn(x)/np.maximum(.45,slope),-.34,.34)*smooth(.24,.74,slope)
    v[:,1]+=1.72*smooth(279,301,v[:,1])*np.exp(-(v[:,2]/22)**2-((v[:,0]-162)/37)**2)
    assert m.is_volume and m.euler_number==2 and m.body_count==1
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
    pigment=coat.paint(xyz,face,tail_path,regions[0],regions[1])
    pigment=atlas.lid_velvet(pigment,xyz,lids,face).astype('f')
    if flags.reuse_uv:
        old=np.load(WORK/'atlas.npz')
        assert np.array_equal(old['t'],tri)
        uv=old['uv']
    else:
        uv=atlas.unwrap(xyz,tri)
        np.savez(WORK/'atlas.npz',v=xyz,t=tri,uv=uv)
    uv=atlas.portrait_chart(xyz,tri,lids,uv)
    layers={}
    for side,name in [(1,'EyeL'),(-1,'EyeR')]:
        for i,(vertices,faces,_) in enumerate(eye_layers(face,side)):
            layers[name+str(i)+'Vertices']=vertices
            layers[name+str(i)+'Triangles']=faces
    np.savez(WORK/'Dango.npz',pigment=pigment,points=xyz,tri=tri,bones=ind,weights=val,
             rig=json.dumps(rig),face=json.dumps(face),grain=grain,params=params,uv=uv,
             lids=lids,blink=blink,smile=smile,**layers)
    if not flags.reuse_bake: atlas.bake(xyz,tri,uv,face,tail_path,regions[0],regions[1],lids,grain)
    write_glb(xyz,tri,m.vertex_normals,uv,ind,val,params,grain,lids,blink,smile,rig,face)
    print('Baked',len(tri),'triangles',flush=True)

if __name__=='__main__':
    build()
