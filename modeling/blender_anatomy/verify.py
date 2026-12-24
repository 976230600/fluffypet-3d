"""Read-only reload audit. Invoke after building, before presenting any renders."""
import sys,json
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from inspect_skin import check, BVHTree
import bpy
import numpy as np
from mathutils.kdtree import KDTree

out=Path(bpy.data.filepath).parent
stored=json.loads((out/'measurements.json').read_text(encoding='utf8'))
skin=bpy.data.collections['03_Unified_Skin_Clay'].objects[0]
shell=skin.data
assert not shell.validate(verbose=True)
audit=check(skin,out)
assert all(np.allclose(stored[k],v) for k,v in audit.items())
assert audit['vertices'] in range(42000,55001)
assert 126<=audit['head_mm']<=131 and .80<=audit['ratio']<=.83
assert 158<=audit['chest_mm']<=162 and 6.25<=audit['signed_volume_L']<=6.55
assert 106<=stored['length_mm']<=109
assert 10<=stored['lip_width_mm']<=13 and 1.2<=stored['lower_lip_delta_mm']<=1.5
assert all(1.2<=h<=1.5 for h in stored['lip_gap_mm'])
for key in ('FL','FR','HL','HR'):
    for feature in ('clefts_mm','valley_depth_mm'):
        assert len(stored[feature][key])==3 and all(4.5<=d<=6.5 for d in stored[feature][key])
assert 13<=stored['orbital_yaw_deg']<=15
for s in 'LR':
    w,h=stored['eye_'+s+'_mm']
    assert 20.8<=w<=22 and 15.2<=h<=16.4
    assert all(1.2<=x<=1.5 for x in stored['lid_'+s+'_mm'])
    assert len(stored['ear_'+s+'_mm'])==18 and all(1.5<=x<=2.1 for x in stored['ear_'+s+'_mm'])
tree=KDTree(len(shell.vertices))
for v in shell.vertices:tree.insert(v.co,v.index)
tree.balance()
parts=[o for o in bpy.data.collections['02_Anatomical_Tissues'].all_objects if o.get('layer')=='continuous surface']
deviation=max(tree.find(v.co)[2] for o in parts for v in o.data.vertices)*1000
assert deviation<.0001
assert sum(len(o.data.polygons) for o in parts)==len(shell.polygons)
assert len(parts)==len(skin.vertex_groups)==stored['surfaces']
feet=[o for o in parts if o.get('family')=='Pad']
assert len(feet)==20 and all(min(v.co.y for v in o.data.vertices)==0 for o in feet)
assert len([o for o in parts if 'Digit' in o.name and o.name.count(' • ')==1])==16
assert len(bpy.data.collections['01_Osteology_Guides'].all_objects)==stored['bones']
assert not [img for img in bpy.data.images if img.source=='FILE' and img.filepath]
assert len(bpy.data.collections['04_Registered_Optics'].all_objects)==12
deps=bpy.context.evaluated_depsgraph_get()
skin_bvh=BVHTree.FromObject(skin,deps)
overlap={}
for ob in bpy.data.collections['04_Registered_Optics'].all_objects:
    overlap[ob.name]=len(skin_bvh.overlap(BVHTree.FromObject(ob,deps)))
print('Eye contact pairs',overlap,flush=True)
assert not any(overlap.values())
for obj in bpy.data.collections['04_Registered_Optics'].all_objects:
    evaluated=obj.evaluated_get(deps).data
    evaluated.calc_loop_triangles()
    verts=[v.co*1000 for v in evaluated.vertices]
    tris=[tuple(t.vertices) for t in evaluated.loop_triangles]
    bvh=BVHTree.FromPolygons(verts,tris,all_triangles=True)
    count=sum(1 for a,b in bvh.overlap(bvh) if a<b and set(tris[a]).isdisjoint(tris[b]))
    assert not count,(obj.name,count)
audit.update(max_patch_error_mm=deviation,registered_patch_count=len(parts),optical_contacts=overlap)
(out/'work'/'reload.json').write_text(json.dumps(audit,indent=2,ensure_ascii=False),encoding='utf8')
print('Reload audit passed. Registration error (mm)',deviation)
