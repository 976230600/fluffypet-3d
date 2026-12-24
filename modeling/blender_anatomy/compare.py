"""Compare the current scene with the private A1 snapshot. Never saves the scene."""
from pathlib import Path
import bpy
import json
import numpy as np
from mathutils.bvhtree import BVHTree

out=Path(bpy.data.filepath).parent
a1=out/'work'/'stageA1'
current=bpy.data.collections['03_Unified_Skin_Clay'].objects[0]
with bpy.data.libraries.load(str(a1/'Ruirui_Anatomy.blend'),link=False) as (src,dst):
    dst.objects=[current.name]
previous=dst.objects[0]

def inspect(ob):
    mesh=ob.data
    pts=np.array([tuple(v.co*1000) for v in mesh.vertices])
    mesh.calc_loop_triangles()
    tree=BVHTree.FromPolygons(pts,[t.vertices[:] for t in mesh.loop_triangles],all_triangles=True)
    x,y,z=pts.T
    result={}
    # Locate matching anatomical sections on each saved surface.
    def sample(p,axis):
        q,_,_,_=tree.ray_cast(p,axis,400)
        if q is None:raise ValueError('Anatomical section did not cross surface')
        return list(q)
    def breadth(x0,y0):
        return sample((x0,y0,100),(0,0,-1))[2]-sample((x0,y0,-100),(0,0,1))[2]
    result['lower_jowl_mm']=breadth(168,242)
    result['frontal_x_mm']=sample((260,297,0),(-1,0,0))[0]
    result['ear_apex_y_mm']=[float(y[(z*s>30)&(x>130)].max()) for s in (1,-1)]
    result['ear_base_mm']=breadth(159,304)
    result['orbital_rim_x_mm']=sample((260,290,0),(-1,0,0))[0]
    result['posterior_y_mm']=sample((-110,50,0),(0,1,0))[1]
    result['rib_depth_mm']=sample((68,330,0),(0,-1,0))[1]-sample((68,60,0),(0,1,0))[1]
    result['thigh_span_mm']=breadth(-97,164)
    result['wrist_span_mm']=breadth(107,40)
    result['tarsal_span_mm']=breadth(-127,54)
    def group(name):
        ix=ob.vertex_groups[name].index
        return pts[[v.index for v in mesh.vertices if any(g.group==ix for g in v.groups)]]
    result['oral_return_span_mm']=float(np.ptp(group('Oral vestibule • labial return')[:,2]))
    # Vertical rays over three bands, each straddling an interdigital seam.
    # Both versions use the same fixed paw pivots, spacing and X limits.
    slots={}
    for key,x0,z0 in [('FL',117,39.6),('FR',117,-39.6),('HL',-103,41.6),('HR',-103,-41.6)]:
        counts=[]
        for seam in (-9.7,0,9.7):
            misses=0
            for i in range(91):
                for j in range(41):
                    p,_,_,_=tree.ray_cast((x0+9+i*.1,30,z0+seam-2+j*.1),(0,-1,0),31)
                    misses+=p is None
            counts.append(misses)
        slots[key]=counts
    result['daylight_misses']=slots
    result['sampled_rays']=4*3*91*41
    result['daylight_total']=sum(map(sum,slots.values()))
    return result

comp={'A1':inspect(previous),'A2':inspect(current)}
print(json.dumps(comp,indent=2))
assert comp['A1']['daylight_total']>0 and comp['A2']['daylight_total']==0
assert all(3<=old-new<=4 for old,new in zip(comp['A1']['ear_apex_y_mm'],comp['A2']['ear_apex_y_mm']))
assert 10<=comp['A2']['oral_return_span_mm']<=13
(out/'work'/'a1_vs_a2.json').write_text(json.dumps(comp,indent=2),encoding='utf8')
