"""Orbital surgery on the welded skull, articulated lids and optical surfaces.
All construction is in millimetres in a frame local to the corneal pole.
"""
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from kitten import smooth, ease5, EYE_SLOPE, YAW, R, APEX, IRIS, FLOOR_OFFSET, HEAD_DROP, orbital_field, lid_curve, head

CHAMBER = 5.35

def basis(side):
    c,s=np.cos(YAW),np.sin(YAW)
    return np.array([[-s,0,side*c],[0,1,0],[c,0,side*s]])

def sag(u,v):
    return np.sqrt(np.maximum(.01,R*R-u*u-v*v))-R

def eye_layers(face,side,web=False):
    # The sclera continues behind the recessed iris. The clear cap has
    # a separate surface so its highlights can cross the aperture.
    pole=np.array(face['eyeL' if side==1 else 'eyeR'])*1000
    axes=basis(side)
    def lathe(r,d,close):
        theta=np.linspace(0,2*np.pi,80 if web else 128,endpoint=False)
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
    r=np.linspace(.18,IRIS,16 if web else 44)
    angle=np.linspace(np.arcsin((IRIS+.24)/small),np.pi-.022,22 if web else 64)
    inner=lathe(np.r_[r,small*np.sin(angle)], np.r_[-CHAMBER+.44*(r/IRIS)**2,small*np.cos(angle)-R],True)
    r=np.linspace(.2,14.2,22 if web else 58)
    shell=lathe(r,sag(r,0),False)
    return inner,shell

def project(local,pole,axes,p):
    """Solve the same implicit surface on each side of a new shared edge.
    The optical plane parameters stay fixed while depth converges.
    """
    pts=local.copy()
    for _ in range(5):
        x,y,z=(pole+pts@axes).T
        y=y+FLOOR_OFFSET+HEAD_DROP
        f=head(x,y,np.abs(z),p)
        if np.max(np.abs(f))<1e-6: break
        x1,y1,z1=(pole+pts@axes+.008*axes[2]).T
        fp=head(x1,y1+FLOOR_OFFSET+HEAD_DROP,np.abs(z1),p)
        pts[:,2]-=np.clip(f/np.maximum(.36,(fp-f)/.008),-2.,2.)
    return pts

def socket(m,face,p):
    """Clip two oval discs out of the front and stitch in a succession
    of palpebral rings, a rolled wet margin, and a blind posterior bowl.
    The rings and the skull share actual edges, including across the seam.
    """
    points=np.array(m.vertices)
    tri=np.asarray(m.faces)
    poles=np.array([face['eyeL'],face['eyeR']])*1000
    depth=np.ones(len(points))*100
    for side,pole in zip((1,-1),poles):
        u,v,d=((points-pole)@basis(side).T).T
        dist=orbital_field(u,v,p)[0]-6.8
        valid=(points[:,0]>191)&(np.abs(v)<24)&(points[:,2]*side>0)
        # Include every surviving vertex, even when the cut runs within
        # microns of the old triangulation. A skipped point at a very
        # short edge otherwise tilts the adjacent triangle normals.
        patch=valid&(dist<3.)&(dist>=0.)
        axes=basis(side)
        points[patch]=pole+project(np.c_[u[patch],v[patch],d[patch]],pole,axes,p)@axes
        depth=np.minimum(depth,np.where(valid,dist,100.))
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
                    # Leave a small endpoint guard. A larger inset can
                    # reverse the winding of grazing cuts at the canthus.
                    t=np.clip(depth[a]/(depth[a]-depth[b]),.012,.988)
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
        rim=project(rim,pole,axes,p)
        for idx,pt in zip(prev,pole+rim@axes): vertices[idx]=pt
        a=np.unwrap(np.arctan2((rim[:,1]-EYE_SLOPE*rim[:,0])/p['eyeRy'],rim[:,0]/p['eyeRx']))
        # Redistribute samples within each arc without moving the shared rim.
        for _ in range(15):
            a+=.23*(np.angle(np.exp(1j*(np.roll(a,1)-a)))+np.angle(np.exp(1j*(np.roll(a,-1)-a))))
        c,s=np.cos(a),np.sin(a)
        half=np.sign(s)
        u,v=lid_curve(c,s,p)
        corner=ease5(.46,1,-c)
        # Fit the closed arc to the canthi of the reduced almond opening.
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
        # These are only sampling rings. Project all of them onto the
        # continuous pre-cut sculpt instead of building a second surface.
        t=np.r_[np.linspace(.051,.85,13),20/22,21/22,1.][:,None]
        target=np.c_[u,v,sag(u,v)+.405]
        grid=rim+(target-rim)*t[:,:,None]
        skin=project(grid.reshape(-1,3),pole,axes,p).reshape(grid.shape)
        skin[-1]=target
        for j,row in enumerate(skin):
            # Use real millimetres rather than a fraction of a variable
            # distance. Keep the working margin narrow at both canthi.
            edge=np.linalg.norm(row-target,axis=1)
            line=1-ease5(.27,1.29,edge)
            wgt=ease5(.0,.975,t[j,0])
            strip(row,np.c_[(closed-v)*wgt,(joy-v)*wgt,line,half*t[j,0]])
        # Wet lid edge, then a widening socket behind the eyeball.
        for j in range(1,10):
            t=j/9
            h=u*(1+.245*t)
            k=v*(1+(4.49/p['eyeRy'])*t)
            d=sag(h,k)+.405-1.25*smooth(0,.2,t)-17*t*t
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
