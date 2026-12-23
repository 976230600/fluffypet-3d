"""Orbital surgery on the welded skull, articulated lids and optical surfaces.
All construction is in millimetres in a frame local to the corneal pole.
"""
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from kitten import smooth, EYE_SLOPE, LID_CREST

R = 17.6
IRIS = 11.55
CHAMBER = 5.35
APEX = 218.7
YAW = np.deg2rad(12.)

def basis(side):
    c,s=np.cos(YAW),np.sin(YAW)
    return np.array([[-s,0,side*c],[0,1,0],[c,0,side*s]])

def sag(u,v):
    return np.sqrt(np.maximum(.01,R*R-u*u-v*v))-R

def eye_layers(face,side):
    # The sclera continues behind the recessed iris. The clear cap has
    # a separate surface so its highlights can cross the aperture.
    pole=np.array(face['eyeL' if side==1 else 'eyeR'])*1000
    axes=basis(side)
    def lathe(r,d,close):
        theta=np.linspace(0,2*np.pi,128,endpoint=False)
        u=np.outer(r,np.cos(theta))
        v=np.outer(r,np.sin(theta))
        verts=np.stack([u,v,np.broadcast_to(d[:,None],u.shape)],axis=2).reshape(-1,3)
        rings=np.arange(len(verts)).reshape(u.shape)
        a,b=rings[:-1],rings[1:]
        c,e=np.roll(a,-1,axis=1),np.roll(b,-1,axis=1)
        quads=[np.stack(t,axis=-1).reshape(-1,3) for t in [(a,b,c),(b,e,c)]]
        for idx in ([0,-1] if close else [0]):
            circle=rings[idx]
            tri=np.stack([np.full_like(circle,len(verts)),circle,np.roll(circle,-1)],axis=1)
            quads.append(tri if idx==0 else tri[:,::-1])
            verts=np.vstack([verts,[0,0,d[idx]]])
        points=(pole+verts@axes)*.001
        faces=np.vstack(quads)
        if side>0: faces=faces[:,::-1]
        m=trimesh.Trimesh(points,faces,process=False)
        return np.asarray(m.vertices,'f'),np.asarray(m.faces,'H'),np.asarray(m.vertex_normals,'f')
    # Bowl depth increases toward its centre; a rounded limbus seals
    # it into the globe, whose posterior hemisphere is opaque.
    small=R-.43
    r=np.linspace(.18,IRIS,44)
    angle=np.linspace(np.arcsin((IRIS+.24)/small),np.pi-.022,64)
    inner=lathe(np.r_[r,small*np.sin(angle)], np.r_[-CHAMBER+.44*(r/IRIS)**2,small*np.cos(angle)-R],True)
    r=np.linspace(.2,14.2,58)
    shell=lathe(r,sag(r,0),False)
    return inner,shell

def socket(m,face):
    """Clip two oval discs out of the front and stitch in a succession
    of palpebral rings, a rolled wet margin, and a blind posterior bowl.
    The rings and the skull share actual edges, including across the seam.
    """
    points=np.asarray(m.vertices)
    tri=np.asarray(m.faces)
    poles=np.array([face['eyeL'],face['eyeR']])*1000
    depth=np.ones(len(points))*100
    for side,pole in zip((1,-1),poles):
        u,v,d=((points-pole)@basis(side).T).T
        dist=np.hypot(u/16.9,(v-.11*u)/14.3)-1.
        depth=np.minimum(depth,np.where(points[:,0]>191,dist,100.))
    inside=depth<0
    split=inside[tri].sum(axis=1)
    faces=tri[split==0].tolist()
    vertices=points.tolist()
    cuts={}
    for f in tri[(split==1)|(split==2)]:
        polygon=[]
        for a,b in zip(f,np.roll(f,-1)):
            if not inside[a]: polygon.append(a)
            if inside[a]!=inside[b]:
                key=tuple(sorted((a,b)))
                if key not in cuts:
                    t=np.clip(depth[a]/(depth[a]-depth[b]),.04,.96)
                    cuts[key]=len(vertices)
                    vertices.append(points[a]+t*(points[b]-points[a]))
                polygon.append(cuts[key])
        for k in range(2,len(polygon)): faces.append([polygon[0],polygon[k-1],polygon[k]])
    # The two clipped boundaries are cyclic. Preserve their true mesh
    # ordering; nearly tangent edges need not be sorted by polar angle.
    border={}
    for f in faces:
        for i in range(3):
            a,b=f[i],f[(i+1)%3]
            if a>=len(points) and b>=len(points): border[b]=a
    lid=np.zeros((len(vertices),4)).tolist()
    for side,pole in zip((1,-1),poles):
        start=next(i for i in border if side*vertices[i][2]>0)
        chain=[start]
        while border[chain[-1]]!=start:
            chain.append(border[chain[-1]])
            assert len(chain)<=len(border)
        prev=np.array(chain)
        axes=basis(side)
        rim=(np.asarray(vertices)[prev]-pole)@axes.T
        a=np.unwrap(np.arctan2((rim[:,1]-.11*rim[:,0])/14.3,rim[:,0]/16.9))
        # Redistribute samples within each arc without moving the shared rim.
        for _ in range(15):
            a+=.23*(np.angle(np.exp(1j*(np.roll(a,1)-a)))+np.angle(np.exp(1j*(np.roll(a,-1)-a))))
        c,s=np.cos(a),np.sin(a)
        half=np.sign(s)
        corner=smooth(.46,1,-c)
        u=face['eyeRadius']*1000*c
        arch=np.abs(s)**1.28*(1-.18*corner)
        v=EYE_SLOPE*u-.98*corner+np.where(s>0,IRIS*LID_CREST*(1-.13*c),-face['eyeShapeL'][1]*950*(1+.065*c))*arch
        closed=.68*c-.96*corner+.88*(1-c*c)-.30
        joy=closed+2.04*(1-c*c)-.35
        def strip(local,values):
            nonlocal prev
            cur=len(vertices)+np.arange(len(a))
            vertices.extend(pole+local@axes)
            lid.extend(values)
            n=np.roll(prev,-1)
            e=np.roll(cur,-1)
            faces.extend(np.column_stack([prev,n,cur]))
            faces.extend(np.column_stack([n,e,cur]))
            prev=cur
        # Match the tangent of the uncut facial field at the rim.
        # The eyelid crosses the bony inset on a broad Hermite span.
        _,near=cKDTree(points).query(np.asarray(vertices)[prev],k=6)
        nn=np.asarray(m.vertex_normals)[near].mean(axis=1)@axes.T
        deriv=np.clip(-(nn[:,0]*(u-rim[:,0])+nn[:,1]*(v-rim[:,1]))/np.maximum(.45,nn[:,2]),-4,4)
        # Skin tapers down onto the globe; maintain radial clearance
        # while the eyelids travel. Each rim is about 1.1 mm thick.
        for j in range(1,19):
            t=j/18
            w=1-t
            h=t*u+w*rim[:,0]
            k=t*v+w*rim[:,1]
            roll=.55*np.exp(-((t-.84)/.115)**2)
            d=rim[:,2]*(1.-t*t*(3.-2*t))+(sag(u,v)+.34)*t*t*(3.-2*t)+deriv*t*w*w+roll
            wgt=smooth(.075,1,t)
            line=smooth(.84,.969,t)
            strip(np.c_[h,k,d],np.c_[(closed-v)*wgt,(joy-v)*wgt,np.full_like(a,line),half*t])
        # Wet lid edge, then a widening socket behind the eyeball.
        for j in range(1,21):
            t=j/20
            h=u*(1+.245*t)
            k=v*(1+.46*t)
            d=sag(h,k)+.34-1.25*smooth(0,.2,t)-17*t*t
            strip(np.c_[h,k,d],np.c_[(closed-v)*(1-t),(joy-v)*(1-t),np.ones_like(a),half*(1.+t)])
        centre=len(vertices)
        faces.extend(np.column_stack([prev,np.roll(prev,-1),np.full(len(a),centre)]))
        vertices.append(pole-29*axes[2])
        lid.append([0,0,1,2])
    ids,idx=np.unique(np.asarray(faces).reshape(-1),return_inverse=True)
    mesh=trimesh.Trimesh(np.asarray(vertices)[ids],idx.reshape(-1,3),process=False)
    assert mesh.is_volume and mesh.euler_number==2 and mesh.body_count==1
    # Use mirrored diagonals across the two rims, not merely mirrored
    # coordinates. This also permits a one-to-one symmetric UV layout.
    v=np.array(mesh.vertices)
    v[np.abs(v[:,2])<1.e-7,2]=0
    tree=cKDTree(v)
    error,mirror=tree.query(v*[1,1,-1])
    assert error.max()<1.e-5 and len(np.unique(mirror))==len(v)
    pos=mesh.faces[v[mesh.faces,2].mean(axis=1)>0]
    mesh=trimesh.Trimesh(v,np.vstack([pos,mirror[pos[:,::-1]]]),process=False)
    assert mesh.is_volume and mesh.euler_number==2
    lid=np.asarray(lid,dtype='f')[ids]
    lid[:,:2]*=.001
    # Complete the supraorbital ridge after inserting the lid rings.
    # Taper to zero before the movable rim so its corneal clearance
    # stays constant throughout a blink.
    for side,pole in zip((1,-1),poles):
        axes=basis(side)
        u,v,d=((mesh.vertices-pole)@axes.T).T
        brow=1.06*np.exp(-(u/13.)**2-((v-11.5-.095*u)/9.)**2)
        brow*=smooth(-11.,-5.,d)*smooth(4.,9.,v)*(1-smooth(.10,.8,np.abs(lid[:,3])))
        brow*=smooth(4,15,mesh.vertices[:,2]*side)
        mesh.vertices+=brow[:,None]*axes[2]
    # The nasal root fills the saddle between the arches. Feather into
    # the medial canthus, away from the sliding lid and its wet margin.
    x,y,z=mesh.vertices.T
    root=np.exp(-((y-poles[0,1]-6.)/7.)**2-(z/10.6)**2)
    x+=1.23*root*smooth(195,211,x)*(1-smooth(.03,.73,np.abs(lid[:,3])))
    return mesh,lid

def lid_target(points,face,lid,column):
    delta=np.zeros_like(points)
    for side,key in [(1,'eyeL'),(-1,'eyeR')]:
        mask=(points[:,2]*side>0)&(lid[:,column]!=0)
        axes=basis(side)
        u,v,_=((points[mask]-face[key])@axes.T*1000).T
        rim=lid[mask,3]
        seal=smooth(.84,1.,np.abs(rim))
        travel=lid[mask,column]*1000-.041*np.sign(rim)*seal
        depth=sag(u,v+travel)-sag(u,v)+.083*seal*(rim>0)
        delta[mask]=np.c_[u*0,travel,depth]@axes*.001
    return delta
