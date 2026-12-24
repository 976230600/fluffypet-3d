"""Bind the A2 triangles in millimetres. No surface reconstruction or simplification."""
from pathlib import Path
import numpy as np
import sys,json
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

def S(a,b,x):
    v=np.clip((x-a)/(b-a),0,1)
    return v*v*(3-2*v)

def unit(x):
    return x/np.maximum(1e-14,np.linalg.norm(x,axis=1)[:,None])

def refine(d,uv):
    # Count quad rails from the fornix seam. Split only tangential edges of
    # selected rails. New positions interpolate their original triangle exactly.
    q,t=d['q'],d['t']
    tags=d['tags']
    f=q[(tags>=9)&(tags<=14)]
    inner=np.unique(q[np.isin(tags,[11,14])])
    mobile=np.unique(q[np.isin(tags,[9,10,12,13])])
    rim=np.intersect1d(inner,mobile)
    a,b=f.ravel(),np.roll(f,1,axis=1).ravel()
    adj=coo_matrix((np.ones(len(a)),(a,b)),shape=(len(d['p']),)*2).tocsr()
    dist=dijkstra(adj,indices=rim,unweighted=True,directed=False,min_only=True)
    dist[np.setdiff1d(inner,rim)]*=-1
    dist[~np.isfinite(dist)]=99
    rails=dist.astype(int).tolist()
    p,n=d['p'].tolist(),d['n'].tolist()
    cache={}
    tris,coords,zone=[],[],[]
    subdivisions={0:3,2:3,13:2}
    selected=np.isin(dist[t],list(subdivisions)).sum(axis=1)>=2
    for fi in np.flatnonzero(selected):
        for shift in range(3):
            i,j,k=np.roll(t[fi],-shift)
            if dist[i]==dist[j] and int(dist[i]) in subdivisions:break
        else:raise ValueError('Expected a rail edge')
        u,v,w=np.roll(uv[fi],-shift,axis=0)
        div=subdivisions[dist[i]]
        if dist[i] in (0,2) and max(abs(abs(d['p'][l,2])-.0253) for l in (i,j))<.004: div=5
        a,b=sorted((i,j))
        if (a,b) not in cache:
            ids=[a]
            for l in range(1,div):
                g=l/div
                ids.append(len(p))
                p.append(d['p'][a]*(1-g)+d['p'][b]*g)
                n.append(d['n'][a]*(1-g)+d['n'][b]*g)
                rails.append(int(dist[a]))
            cache[a,b]=ids+[b]
        ids=cache[a,b] if i==a else cache[a,b][::-1]
        for l in range(div):
            tris.append((ids[l],ids[l+1],k))
            coords.append((u+(v-u)*l/div,u+(v-u)*(l+1)/div,w))
            zone.append(d['zone'][fi])
    return (np.array(p)*1000,unit(np.array(n)),np.vstack([t[~selected],tris]).astype('i'),
        np.vstack([uv[~selected],coords]).astype('f'),np.r_[d['zone'][~selected],zone],np.array(rails))

def tail_coordinates(p,path):
    dist=np.full(len(p),np.inf)
    seg=np.zeros(len(p))
    for i,(a,b) in enumerate(zip(path,path[1:])):
        v=b-a
        t=np.clip(((p-a)*v).sum(axis=1)/np.dot(v,v),0,1)
        d=np.linalg.norm(p-a-t[:,None]*v,axis=1)
        seg=np.where(d<dist,t+i,seg)
        dist=np.minimum(dist,d)
    return seg

def skin(p,t,region,seg,rail):
    x,y,z=p.T
    az=abs(z)
    weights=np.zeros((len(p),28))
    hip=1-S(-130,-32,x)
    thorax=S(-45,82,x)
    thorax=np.minimum(thorax,1-hip)
    weights[:,0]=hip
    weights[:,1]=np.maximum(0,1-hip-thorax)
    weights[:,2]=thorax
    cervical=y+np.clip((x-138)*.51,-42,33)
    neck=S(108,277,cervical)*S(45,126,x)
    vault=S(148,318,cervical)*S(64,139+24*S(242,293,y),x)
    skull=1-(1-vault)*(1-S(141,186,x)*S(170,231,y))
    skull=np.maximum(skull,region('Eye','Rhinarium','Alar','Vibrissal','Oral','Lower lip','Pinna'))
    ear=region('Pinna')*S(284,317,y)
    weights[:,:3]*=((1-neck)*(1-skull))[:,None]
    weights[:,3]=neck*(1-skull)
    weights[:,4]=skull-ear
    weights[:,5]=weights[:,4]*S(175,213,x)*(1-S(225,230,y))*(1-S(17,32,az))
    weights[:,4]-=weights[:,5]
    weights[:,6]=ear*(z>0)
    weights[:,7]=ear*(z<0)
    for f,stem,base in [(True,'F',14),(False,'H',20)]:
        for side in (1,-1):
            index=base+(0 if side==1 else 3)
            key=stem+('L' if side==1 else 'R')+' •'
            zone=region(key)
            sidew=S(12,46,az)*(side*z>0)
            # Blend through the axilla without pulling the ventral midline.
            cap=(S(33,84,x)*(1-S(124,151,x)) if f else S(-162,-120,x)*(1-S(-73,-26,x)))
            cap*=sidew*(1-S(133,219 if f else 221,y))*(.82 if f else .94)
            cap*=S(82,113,y)
            w=np.maximum(cap,zone*(1-S(110,193,y)))
            w*=1-S(80,123,y)*(1-S(9,33,az))
            upper=S(84,136,y) if f else S(83,137,y)
            shoe=1-S(17,36,y)
            heel=(1-S(55,91,y)) if not f else 0.
            weights[:,:6]*=(1-w)[:,None]
            weights[:,index]=w*upper
            weights[:,index+1]=w*(1-upper)*(1-shoe)*(1-heel)
            weights[:,index+2]=w*shoe
            if not f: weights[:,26 if side==1 else 27]=w*(1-shoe)*heel
    tail=region('Caudal')*S(.08,1.02,seg)
    weights*=1-tail[:,None]
    for i in range(-2,8):
        delta=abs(seg-.5-i)
        basis=(np.maximum(0,2-delta)**3-4*np.maximum(0,1-delta)**3)/6
        weights[:,8+min(5,max(i,0))]+=tail*basis
    # Relax across the welded surface, before generating UV seam copies.
    i=t.ravel(); j=np.roll(t,1,axis=1).ravel()
    adj=coo_matrix((np.ones(len(i)),(i,j)),shape=(len(p),)*2).tocsr()
    blur=.53*S(19,51,y)*(1-S(150,190,x)*S(193,223,y))
    blur*=1-.71*region('Pinna')
    avg=adj.multiply(1./np.asarray(adj.sum(axis=1))).tocsr()
    for _ in range(7):weights+=blur[:,None]*(avg@weights-weights)
    # Use a continuous cervical envelope. Local edge density must not affect
    # the weight gradient across the tucked shoulder in a loaf.
    ramp=S(64,98,x)*S(136,172,y)*(1-S(171,193,x))*(1-S(258,286,y))
    d=y+.48*(x-126)
    vault=S(172,318,d)
    cervical=S(86,248,d)
    relaxed=np.zeros_like(weights)
    relaxed[:,2]=(1-vault)*(1-cervical)
    relaxed[:,3]=(1-vault)*cervical
    relaxed[:,4]=vault
    # A sleeve travels with the humerus while the inner collar stays
    # attached to the cervical chain. Preserve that sleeve through the blend.
    arm=weights[:,14:20].sum(axis=1)
    relaxed*=1-arm[:,None]
    relaxed[:,14:20]=weights[:,14:20]
    weights+=(relaxed-weights)*ramp[:,None]
    # The inguinal skin is suspended between the pelvis and medial femora.
    # Opposing legs share the centre line, with no coupling across the knee.
    sling=S(109,118,y)*S(163,129,y)*S(23,5,az)*S(-160,-130,x)*S(-39,-90,x)
    attach=np.zeros_like(weights)
    attach[:,0]=.890
    attach[:,20]=.11*S(-14,14,z)
    attach[:,23]=.11-attach[:,20]
    weights+=(attach-weights)*sling[:,None]
    # Seat the sternum in the thoracic frame and grade the abdominal
    # sheath into the lumbar spine. Keep the lateral roll support unchanged.
    sternum=S(-44,14,x)*S(89,54,x)*S(154,119,y)*S(37,16,az)
    transfer=weights[:,1]*sternum*.74
    weights[:,1]-=transfer
    weights[:,2]+=transfer
    support=weights[:,2]*.078*S(3,49,x)*S(123,81,x)*S(161,126,y)*S(33,10,az)
    weights[:,2]-=support
    weights[:,3]+=support
    rigid=(rail!=99)|((x>203)&(y>230)&(y<296))
    weights[rigid]=0
    weights[rigid,4]=1
    ind=np.argsort(-weights,axis=1)[:,:4]
    val=np.take_along_axis(weights,ind,axis=1)
    val/=val.sum(axis=1,keepdims=True)
    return ind,val,skull,ear,tail

def controls(p,rail,face):
    yaw=np.deg2rad(14.)
    s,c=np.sin(yaw),np.cos(yaw)
    pole=np.array([205.4+13.12*c,270.7,22.7+13.12*s])
    x,y,z=p.T
    a=abs(z)
    u=(a-pole[2])*c-(x-pole[0])*s
    v=y-pole[1]
    axial=(x-pole[0])*c+(a-pole[2])*s
    # Interior, free edge, outer tarsal plate and the diminishing crease.
    travel=np.interp(rail,[-7,-4,-1,0,1,2,4,6,9,11,12,13,14],
        [0,.08,.74,1,1,1,.93,.74,.31,.17,.094,.041,0])
    travel*=S(0,3.9,axial+13.4)
    direction=np.where(v<.156*u-.27,-1.,1.)
    t=np.clip(u/10.91,-1,1)
    mid=.72*t+.83*(1-t*t)-.25
    happy=mid+1.96*(1-t*t)
    # The liner and the wet edge have independent falloffs.
    label=np.interp(rail,[-7,-1,0,1,2,3,5,8,11,13,14],[0,.3,1,.97,.91,.88,.81,.61,.19,.045,0])
    ink=np.interp(rail,[-6,-3,0,1,2,3,5],[0,.97,1,.85,.46,.20,0])
    lids=np.c_[(mid-v)*travel*.001,(happy-v)*travel*.001,ink,label*direction]
    lids[label==0]=0
    ids=(rail==0)&(z>0)
    shape=[.01091,.00794,.00157/.00794]
    face.update(eyeL=(pole*.001).tolist(),eyeR=(pole*[.001,.001,-.001]).tolist(),
        eyeShapeL=shape,eyeShapeR=shape,eyeRadius=shape[0],nose=[.23716,.24805,0],
        noseSize=[.00975,.00536],orbitAngle=float(yaw),earYaw=np.arctan(.66),irisRadius=.01075,globeRadius=.0134,
        corneaDepth=.00612,lidCoverage=float((10.75-max(v[ids]))/21.5),
        upperLidDrop=float((7.94-max(v[ids&(abs(u)<.35)]))*.001),
        pinna=[45.21,47.5,22.4,23.8],tipSplay=3.1,lidColor=[.064,.05,.039])
    return lids

def groom(p,n,region,seg,path,rail,skull,ear,tail):
    x,y,z=p.T
    a=abs(z)
    chest=S(78,126,x)*(1-S(165,206,x))*S(128,174,y)*(1-S(225,257,y))
    belly=(1-S(116,162,y))*S(-117,-57,x)*(1-S(39,100,x))
    leg=region('FL •','FR •','HL •','HR •')
    foot=region('palm','Digit','pad')
    ear=region('Pinna')
    inner=region('Scapha','Tragus','Antihelix')
    pad=region('plantar pad','metapodial pad')
    leather=region('Rhinarium •','Alar wing')
    oral=region('Lower lip','Oral vestibule')
    # The short anterior helix feeds into the longer conchal furnishing.
    anterior=S(-.36,.44,n[:,0]+.34*np.sign(z)*n[:,2])
    medial=S(64,35,a)
    texture=.79+.115*np.sin(x*.48+z*.39)+.092*np.cos(x*.78-y*.62)
    opening=S(288,301,y)*(1-S(310+medial*4,326+medial*3,y))
    rim=region('Pinna.Helix','Henry pocket')
    tuft=np.maximum(inner,.55*rim)*opening*anterior*texture
    tuft*=S(339,319,y)
    face=S(175,208,x)*(1-S(33,55,a))
    ruff=S(35,55,a)*(1-S(282,306,y))*S(127,144,x)
    length=1.265+.057*belly+.05*chest
    length+=(.64-.51*face+.60*ruff-length)*skull
    length=np.maximum(length,1.33*S(39,55,a)*S(121,144,x)*S(296,284,y))
    length=np.maximum(length,1.30*S(48,60,a)*(1-S(60,85,abs(x))))
    length+=(.55+.42*S(31,107,y)-length)*leg
    length+=(.15-length)*foot*(1-S(15,30,y))
    length+=(1.30-length)*tail
    length+=(.213+.064*anterior+.048*rim+.69*tuft-length)*ear*S(285,306,y)
    length=np.where((rail<99)&(rail>=2),.123+.22*S(7,18,rail),length)
    length=np.where(rail<2,0,length)
    length=np.where(region('NasalBridge','Vibrissal')>0,.172,length)
    length+=(.42-length)*S(201,220,x)*(1-S(223,233,y))
    bare=np.maximum.reduce([leather,oral,pad])
    length=np.where((abs(x)<61)&(a>58),1.30,length)
    # Blend through temporal / nuchal muscle insertions before adding
    # guard hair to the outer jowls, chin and breast, retaining the lip cleft.
    collar=S(98,135,x)*S(190,219,y)*S(298,271,y)*S(213,178,x)
    cheek=S(134,171,x)*S(219,207,x)*S(26,47,a)*S(220,240,y)*S(293,277,y)
    chin=S(180,205,x)*S(233,225,y)*S(205,218,y)
    length*=1+.218*np.maximum.reduce([collar,cheek,chin])*(1-ear)
    crown=S(96,121,x)*S(174,146,x)*S(251,273,y)*S(322,292,y)
    length+=crown*(1-ear)*(np.maximum(length,1.07+.15*S(16,51,a))-length)
    bridge=S(209,220,x)*S(250,255,y)*S(287,276,y)
    length+=(.169+.074*S(2,10,a)-length)*bridge*S(13.5,5.4,a)
    lower=foot*S(14,5,y)
    length+=lower*(.40+.090*S(-.8,.2,n[:,1])-length)
    # Lay a finer fringe over the outside of the toes, separate from the bare pads.
    length+=foot*S(20,7,y)*S(4,13,x-np.where(x>0,117,-103))*.08
    length*=1-bare
    length=np.where((x>190)&(np.hypot(y-270.7,a-25.9)<10.4),np.minimum(length,.17),length)
    compress=(1-skull)*(1-foot)*(1-S(148,190,x))*(1-ear)
    compress[rail!=99]=0
    flow=np.c_[-1+.84*chest,-.32-.77*chest-.47*S(140,175,y)*(1-S(200,235,y)),z*.004]
    def blend(v,w):
        flow[:]+=w[:,None]*(v-flow)
    blend(np.c_[.14+0*x,-1+0*y,z*.001],leg)
    blend(np.c_[.98+0*x,-.26+0*y,.016*(z-np.sign(z)*40)],foot)
    blend(np.c_[-1+.68*face,-.56+1.5*S(261,291,y)-.36*ruff,z*.018],skull)
    # Use the forehead direction at the bridge instead of the sign of
    # the near-vertical crease. Curved rails sweep down the temporal hollow.
    blend(np.c_[-.79+0*x,.78+0*y,z*.048],bridge*S(13.6,5,a))
    blend(np.c_[-1.03+0*x,-.47+0*y,z*.004],crown*(1-ear))
    blend(np.c_[-.27-.13*medial,.97+0*y,np.sign(z)*(.31+.42*medial)],ear)
    blend(np.c_[.50+0*x,-1+0*y,.013*(z-np.sign(z)*40)],lower)
    gradient=np.gradient(path,axis=0)
    blend(unit(np.column_stack([np.interp(seg,np.arange(7),axis) for axis in gradient.T])),tail)
    flow=unit(flow-(flow*n).sum(axis=1)[:,None]*n)
    # The frozen loader multiplies the stored scale by the preset controls.
    stored=length/(1.31*(1+.082*(1-S(-195,-164,x))))
    # The pad-to-web seam turns onto the flank of the toe. Keep the
    # leather on the underside as the keratinised tissue meets the web.
    plantar=pad*S(3.65,1.45,y)*(.38+.62*S(.40,-.45,n[:,1]))
    return np.c_[stored,leather,compress,plantar-tuft],flow,length

def build(work):
    d=np.load(work/'approved.npz')
    rig=json.loads(str(d['rig']));face=json.loads(str(d['face']))
    p,n,t,uv,zone,rail=refine(d,np.load(work/'charts.npz')['uv'])
    names=d['names']
    def region(*keys):
        take=np.array([any(s in label for s in keys) for label in names])
        value=np.zeros(len(p))
        value[np.unique(t[take[zone]])]=1
        return value
    path=np.array(rig['tail'])*1000
    seg=tail_coordinates(p,path)
    # A tiny plantar roll-off keeps each flat contact patch from becoming
    # hundreds of simultaneous constraints in the mature support solver.
    # Pins at the centre of all 20 pads retain the A2 floor exactly.
    for name in names:
        if ' pad' not in name:continue
        ids=np.unique(t[zone==list(names).index(name)])
        ids=ids[p[ids,1]==0]
        assert len(ids)
        xz=p[ids][:,(0,2)]
        radius=np.linalg.norm(xz-xz.mean(axis=0),axis=1)
        p[ids,1]=.008*S(.68,2.65,radius)
    # Smooth the lateral transition normal where mobile and static skin meet.
    i,j=t.ravel(),np.roll(t,1,axis=1).ravel()
    band=(rail>=12)&(rail<=16)
    for _ in range(2):
        neighbor=np.zeros_like(n)
        np.add.at(neighbor,i,n[j])
        n[band]=unit(.48*n[band]+.52*unit(neighbor[band]))
    # Smooth shading only. The central bridge has a steep normal change
    # between adjacent 0.65 mm meridians. Blend it into the measured slope
    # on both sides, preserving the canthi, nasal plate and nostril normals.
    x,y,z=p.T
    bridge=S(208,220,x)*S(251.3,255,y)*S(286,275,y)*S(12,5.1,abs(z))
    bridge*=np.where(rail==99,1.,S(13,19,rail))
    slope=.644*np.exp(-((y-255.7)/10.7)**2)+.063
    target=unit(np.c_[np.ones(len(p)),slope,z*.074*np.exp(-(z/11)**2)])
    n=unit(n+(.956*bridge)[:,None]*(target-n))
    ind,val,skull,ear,tail=skin(p,t,region,seg,rail)
    lids=controls(p,rail,face)
    params,flow,length=groom(p,n,region,seg,path,rail,skull,ear,tail)
    np.savez(work/'rig.npz',p=(p*.001).astype('f'),n=n.astype('f'),t=t,uv=uv,zone=zone,rail=rail,
        names=names,rig=json.dumps(rig),face=json.dumps(face),ind=ind,val=val,lids=lids,
        params=params,flow=flow,seg=seg,tail=tail,length=length)
    print('Geometry',len(p),len(t),'rig',np.unique(ind[val>0]),'face',face['eyeL'],face['upperLidDrop'])
    print('Native A2 error in metres',np.max(abs((p[:len(d['p'])]*.001).astype('f')-d['p'])))

if __name__=='__main__':build(Path(sys.argv[1]))
