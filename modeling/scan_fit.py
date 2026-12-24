"""Register the local multiview surface in the articulated rest frame."""
import json
import numpy as np
import trimesh
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from kitten import smooth, WORK, HEAD_SHIFT, HEAD_DROP, APEX, EAR_Y


def registered(path, p, textured=False):
    # GLTF metres, +Z forward. Preserve UV splits for the albedo pass,
    # weld before fitting geometry so that island seams cannot bias normals.
    raw=trimesh.load(path, force='mesh', process=False)
    raw.vertices*=1000
    if not textured:
        raw.merge_vertices(merge_tex=True,merge_norm=True)
    x,y,z=raw.vertices.T
    assert 380<max(y)<390 and 270<max(z)<280 and 170<np.ptp(x)<190
    region=(y>246)&(z>135)
    patch=raw.submesh([np.flatnonzero(region[raw.faces].all(1))],append=True)
    # Midline nose, stop, frontal bone, crown, mandible and chin.
    # Paired rows add the two orbital poles, brows, cushions, zygomata,
    # jowls and the ear insertion and tip. Destination Y is sculpt height.
    keys=[
        [0,287,275,p['noseX'],p['noseY'],0],
        [0,306,263.8,224,279,0], [0,335,254,209,306,0],
        [0,366,201,164,327,0], [0,272,267,p['lipX']+14,242.2,0],
        [0,259,255,p['lipX']-4,228,0]]
    for s in (-1,1):
        keys.extend([
            [-24*s,305,253,APEX,p['eyeY'],s*p['eyeSep']],
            [-25*s,320,259,218,294,s*24],
            [-14*s,282,269,p['lipX']+17.5,248.9,s*14],
            [-44*s,305,243,205,279,47*s],
            [-59*s,310,196,165,281,69*s],
            [-62*s,282,194,163,257,72*s],
            [-44*s,269,216,193,243,51*s],
            [-45*s,343,207,153,EAR_Y, s*p['earGap']],
            [-58*s,385,230,161,p['earEnd']-3,s*(p['earGap']+p['earSpread']-3)]])
    keys=np.array(keys)
    src,dst=keys[:,:3],keys[:,3:]-[0,HEAD_DROP,0]
    a,b=src.mean(0),dst.mean(0)
    U,s,V=np.linalg.svd((src-a).T@(dst-b))
    rot=U@V
    assert np.linalg.det(rot)>0
    def mm(t):
        return (t-a)@rot*(s.sum()/np.sum((src-a)**2))+b
    anchors=mm(src)
    solve=RBFInterpolator(anchors/60,dst-anchors,kernel='thin_plate_spline',smoothing=.034)
    v=mm(patch.vertices)
    patch.vertices=v+solve(v/60)
    if not textured:
        trimesh.smoothing.filter_taubin(patch,iterations=4)
    return patch,np.linalg.norm(anchors+solve(anchors/60)-dst,axis=1)


def conform(m, lids, path, p):
    ref,err=registered(path,p)
    # Fit the positive side to both reflected clouds. Average the
    # displacements, never the actual vertices of the underlying head.
    v=m.vertices.view(np.ndarray)
    x,y,z=v.T
    a=np.abs(z)
    y=y-HEAD_SHIFT
    orbit=np.hypot((a-p['eyeSep'])/22,(y-p['eyeY']+HEAD_SHIFT+HEAD_DROP)/20)
    weight=smooth(128,165,x)*smooth(196,220,y)
    # Keep the philtrum, follicles and planum intact. Allow the scan to
    # shape the lateral muzzle and the rise into the nasal stop.
    shield=(1-smooth(16,31,a))*(1-smooth(243,255,y))
    weight*=1-smooth(208,p['lipX']+3,x)*shield
    weight*=1-.65*smooth(207,231,x)*(1-smooth(28,42,a))
    weight*=1-smooth(177,193,x)*(1-smooth(.96,1.28,orbit))
    weight*=1-.88*smooth(276,300,y)*smooth(18,37,a)
    weight*=1-.68*smooth(44,65,a)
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
    metrics=dict(points=len(idx),landmarks=len(err),scanVertices=len(ref.vertices),
                 protectedLidMax=float(np.max(np.abs(delta[lids[:,3]!=0]))),landmarkRms=float(np.sqrt(np.mean(err**2))),
                 initialPlaneMAE=float(np.mean(abs(before))),finalPlaneMAE=float(np.mean(abs(after))),
                 maxUpdate=float(np.max(np.linalg.norm(delta,axis=1))))
    print('Scan registration',metrics,flush=True)
    (WORK/'registration.json').write_text(json.dumps(metrics,indent=2))
    assert metrics['finalPlaneMAE']<metrics['initialPlaneMAE']
