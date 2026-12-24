"""Topology and pose checks performed on the applied, saved skin, in millimetres."""
from patches import *
from mathutils.bvhtree import BVHTree
from collections import Counter
import json

def check(ob,out,verbose=True):
    mesh=ob.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.transform(__import__('mathutils').Matrix.Scale(1000,4))
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    metrics=dict(vertices=len(bm.verts),faces=len(bm.faces),edges=len(bm.edges),
        euler=len(bm.verts)-len(bm.edges)+len(bm.faces),
        non_manifold=sum(not e.is_manifold for e in bm.edges),
        non_manifold_vertices=sum(not v.is_manifold for v in bm.verts),
        winding_errors=sum(not e.is_contiguous for e in bm.edges),
        signed_volume_L=bm.calc_volume(signed=True)/1e6,
        quads=sum(len(f.verts)==4 for f in bm.faces))
    seen=set()
    parts=0
    for v in bm.verts:
        if v.index in seen: continue
        parts+=1
        stack=[v]
        while stack:
            q=stack.pop()
            if q.index in seen: continue
            seen.add(q.index)
            stack.extend(e.other_vert(q) for e in q.link_edges)
    metrics['components']=parts
    xyz=np.array([tuple(v.co) for v in bm.verts])
    metrics['paws_mm']=[float(xyz[(xyz[:,0]*f>35)&(xyz[:,2]*s>10),1].min()) for f in (1,-1) for s in (1,-1)]
    def span(mask):
        return float(np.ptp(xyz[mask,2]))
    x,y,z=xyz.T
    metrics['head_mm']=span((y>227)&(y<285)&(x>138))
    metrics['chest_mm']=span((x>50)&(x<124)&(y>130)&(y<245))
    metrics['ratio']=metrics['head_mm']/metrics['chest_mm']
    metrics['nose_x_mm']=float(x.max())
    mesh.calc_loop_triangles()
    tris=[tuple(t.vertices) for t in mesh.loop_triangles]
    tree=BVHTree.FromPolygons(xyz.tolist(),tris,all_triangles=True)
    hits=[(a,b) for a,b in tree.overlap(tree) if a<b and set(tris[a]).isdisjoint(tris[b])]
    metrics['intersecting_triangle_pairs']=len(hits)
    group=np.array([p.material_index for p in mesh.polygons])
    ix=mesh.attributes.get('tissue')
    counts=Counter()
    samples={}
    for a,b in hits:
        def label(t):
            k=mesh.loop_triangles[t].polygon_index
            return ob['tissues'][ix.data[k].value] if ix else '?'
        nick=tuple(sorted([label(a),label(b)]))
        counts[nick]+=1
        if nick not in samples:
            samples[nick]=xyz[list(tris[a]+tris[b])].round(3).tolist()
    areas=np.array([t.area*1e6 for t in mesh.loop_triangles])
    metrics['min_triangle_mm2']=float(areas.min())
    print('Audit',metrics,flush=True)
    for k,n in counts.most_common():
        print(n,k,samples[k][0],samples[k][3],flush=True)
    (out/'work'/'intersections.json').write_text(json.dumps({str(k):v for k,v in samples.items()},indent=2))
    bm.free()
    return metrics
