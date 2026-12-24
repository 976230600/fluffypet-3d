"""Local topology around the nasal plate and contact measurements."""
from patches import *
from mathutils.bvhtree import BVHTree
from eyes import YAW
from portrait import PLATE

def nose_detail(c):
    # Bisect the shared boundary once for both sides of every transition.
    # Subdivision converts the temporary transition polygons to quads.
    for step in range(2):
        mids={}
        patches=[]
        def midpoint(a,b):
            key=tuple(sorted((a,b)))
            if key not in mids: mids[key]=c.point((c.v[a]+c.v[b])/2)
            return mids[key]
        rest=[]
        for f,n in zip(c.f,c.labels):
            if n==PLATE:
                center=c.point(sum((c.v[q] for q in f),V())/len(f))
                for i,k in enumerate(f):
                    patches.append(((k,midpoint(k,f[(i+1)%len(f)]),center,midpoint(f[i-1],k)),n))
            else: rest.append((f,n))
        c.f=[]
        c.labels=[]
        for f,n in rest:
            arr=[]
            for i,k in enumerate(f):
                arr.append(k)
                key=tuple(sorted((k,f[(i+1)%len(f)])))
                if key in mids: arr.append(mids[key])
            c.face(n,*arr)
        for f,n in patches: c.face(n,*f)
    rng=np.random.default_rng(71)
    for i in sorted({k for f,n in zip(c.f,c.labels) if n==PLATE for k in f}):
        v=c.v[i]
        # Sub-millimetric relief is in the vertices and follows the alar plane.
        v.x+=float(rng.uniform(-.062,.069))+.043*sin(v.y*8.76+v.z*4.6)
        v.x-=.19*bell(v.z,0,.28)*bell(v.y,245,2.4)

def landmarks(c,ob,metrics):
    ids={v:i for i,v in enumerate(sorted({k for f in c.f for k in f}))}
    verts=ob.data.vertices
    def pt(k):
        v=verts[ids[k]].co*1000
        assert (v-c.v[k]).length<6,(v,c.v[k])
        return v
    # Blender preserves input vertex order in the first block of a one-level Catmull-Clark mesh.
    occ=pt(c.samples['occipital'])
    metrics['occipital_mm']=list(occ)
    metrics['length_mm']=metrics['nose_x_mm']-occ.x
    metrics['orbital_yaw_deg']=YAW*180/pi
    pts=[v.co*1000 for v in verts]
    ob.data.calc_loop_triangles()
    tree=BVHTree.FromPolygons(pts,[t.vertices[:] for t in ob.data.loop_triangles],all_triangles=True)
    for s,side in [(1,'L'),(-1,'R')]:
        boundary=[pt(i) for i in c.samples['aperture'+side]]
        tangent=V((-sin(YAW),0,s*cos(YAW)))
        metrics['eye_'+side+'_mm']=[(boundary[12]-boundary[28]).dot(tangent),boundary[20].y-boundary[4].y]
        metrics['lid_'+side+'_mm']=[(pt(c.samples['margin'+side][i])-boundary[i]).length for i in (20,4)]
        thickness=[]
        for a,b in c.samples['ear'+side]:
            n=verts[ids[b]].normal.normalized()
            if n.dot(pt(a)-pt(b))<0:n=-n
            p,_,_,depth=tree.ray_cast(pt(b)+n*.01,n,9)
            if p is not None: thickness.append(depth+.01)
        metrics['ear_'+side+'_mm']=thickness
    pads={}
    for name,values in c.samples.items():
        if 'pad' in name: pads[name]=min(pt(k).y for k in values)
    metrics['pads_mm']=pads
    # Distal protrusion of the shorter digit beyond each shared dorsal commissure.
    clefts={}
    for key in ['FL','FR','HL','HR']:
        t=[c.samples[key+' • Digit '+digit] for digit in ['II','III','IV','V']]
        clefts[key]=[min(pt(t[k][1]).x,pt(t[k+1][1]).x)-pt(t[k+1][0]).x for k in range(3)]
    metrics['clefts_mm']=clefts
    metrics['valley_depth_mm']={p:[(pt(a).y+pt(b).y)*.5-pt(v).y
        for a,v,b in c.samples[p+' valleys']] for p in clefts}
    corners=list(map(pt,c.samples['mouth_corners']))
    metrics['lip_width_mm']=corners[1].z-corners[0].z
    metrics['lip_gap_mm']=[pt(b).y-pt(a).y for a,b in c.samples['labial_rims']]
    metrics['lower_lip_delta_mm']=pt(c.samples['labial_rims'][-1][0]).y-pt(c.samples['labial_rims'][0][0]).y
    return metrics
