"""Optional 631 reconstruction -> rest-space constraint surface.

The reconstruction is single-view. Trust the observed silhouette and
zygoma more than the unseen occiput or generated eyes. Never export it.
"""
import json
import numpy as np
import trimesh
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from kitten import smooth, WORK, HEAD_SHIFT


def registered(path, p):
    raw = trimesh.load(path, force='mesh', process=False)
    x,y,z = raw.vertices.T
    region = (y>.055)&(x<.23+.13*(y>.63))&(x>-.645-.1*(y>.63))&(z>-.08)
    patch = raw.submesh([np.flatnonzero(region[raw.faces].all(1))], append=True)
    patch = max(patch.split(only_watertight=False,repair=False),key=lambda m:len(m.faces))
    trimesh.smoothing.filter_taubin(patch, iterations=8)
    # Frontal orthographic annotation frame (800 pixels per scan unit).
    # u,v and depth are measured on the cleaned 631 surface. A full
    # similarity fit removes head roll and turn before the TPS residual.
    keys = np.array([
        [325,490,.677,218.35,257.1,25.4], [539,487,.649,218.35,257.1,-25.4],
        [440,582,.770,238,238.6,0], [436,701,.674,218,206,0],
        [363,113,.335,162,306,0], [425,405,.710,218,p['eyeY']-10,0],
        [34,11,.386,160,328,68], [747,13,.307,160,328,-68],
        [124,229,.506,153,278,58], [658,240,.512,153,278,-58],
        [115,505,.491,176,243,66], [673,505,.540,176,243,-66],
        [157,590,.531,185,227,58], [634,590,.543,185,227,-58],
        [425,665,.718,226,222,0]])
    src=np.c_[(keys[:,0]-540)/800,1-keys[:,1]/800,keys[:,2]]
    dst=keys[:,3:]+[0,HEAD_SHIFT,0]
    a,b=src.mean(0),dst.mean(0)
    U,s,V=np.linalg.svd((src-a).T@(dst-b))
    rot=U@V
    assert np.linalg.det(rot)>0
    def mm(t):
        return (t-a)@rot*(s.sum()/np.sum((src-a)**2))+b
    anchors=mm(src)
    solve=RBFInterpolator(anchors/60,dst-anchors,kernel='thin_plate_spline',smoothing=.025)
    v=mm(patch.vertices)
    patch.vertices=v+solve(v/60)
    return patch,np.linalg.norm(anchors+solve(anchors/60)-dst,axis=1)


def conform(m, lids, path, p):
    ref,err=registered(path,p)
    # Fit the positive side to both reflected clouds. Average the
    # displacements, never the actual vertices of the underlying head.
    v=m.vertices.view(np.ndarray)
    x,y,z=v.T
    a=np.abs(z)
    y=y-HEAD_SHIFT
    orbit=np.hypot((a-25.4)/23,(y-257.1)/21)
    weight=smooth(128,165,x)*smooth(196,220,y)
    weight*=1-smooth(199,222,x)*(1-smooth(26,47,a))
    weight*=1-smooth(177,193,x)*(1-smooth(.96,1.28,orbit))
    weight*=1-.84*smooth(279,303,y)*smooth(18,37,a)
    weight[lids[:,3]!=0]=0
    idx=np.where(weight>0)[0]
    points=v[idx]
    normals=m.vertex_normals[idx]
    cloud=cKDTree(ref.vertices)
    def surface_error(q):
        distances=[]
        for reflect in ([1,1,-1],[1,1,1]):
            d,j=cloud.query(q*reflect,k=12)
            n=ref.vertex_normals[j]*reflect
            aligned=np.clip(np.sum(n*normals[:,None],axis=2),0,1)**3
            dn=np.sum((ref.vertices[j]*reflect-q[:,None])*normals[:,None],axis=2)
            conf=aligned/(1.+(d/7.)**4)
            distances.append(np.sum(dn*conf,axis=1)/(conf.sum(1)+.32))
        return np.mean(distances,axis=0)
    def smooth_field(field):
        for _ in range(9):
            field=.38*field+.62*(adj@field)/degree
        return field
    i,j=m.edges.T
    adj=coo_matrix((np.ones(len(i)),(i,j)),shape=(len(x),len(x))).tocsr()
    degree=np.asarray(adj.sum(axis=1))
    before=surface_error(points)
    delta=np.zeros_like(v)
    delta[idx]=normals*(5.5*np.tanh(before/5.5))[:,None]
    delta=smooth_field(delta)*weight[:,None]*.67
    mirror=cKDTree(v).query(v*[1,1,-1])[1]
    delta=(delta+delta[mirror]*[1,1,-1])*.5
    m.vertices=v+delta
    after=surface_error(m.vertices[idx])
    metrics=dict(points=len(idx),landmarkRms=float(np.sqrt(np.mean(err**2))),
                 initialPlaneMAE=float(np.mean(abs(before))),finalPlaneMAE=float(np.mean(abs(after))),
                 maxUpdate=float(np.max(np.linalg.norm(delta,axis=1))))
    print('Scan registration',metrics,flush=True)
    (WORK/'registration.json').write_text(json.dumps(metrics,indent=2))
    assert metrics['finalPlaneMAE']<metrics['initialPlaneMAE']
