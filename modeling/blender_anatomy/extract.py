"""Read the approved, applied A2 surface. All measurements use the actual triangles."""
import bpy,sys,json,struct
import numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path(bpy.data.filepath).parent
work=root/'work'/'stageB'
obj=bpy.data.collections['03_Unified_Skin_Clay'].objects[0]
mesh=obj.data
def geometry(m):
    m.calc_loop_triangles()
    return dict(p=np.array([v.co[:] for v in m.vertices],'f'),n=np.array([v.normal[:] for v in m.vertices],'f'),
                t=np.array([t.vertices[:] for t in m.loop_triangles],'i'))
data=geometry(mesh)
labels=list(obj['tissues'])
tags=np.array([d.value for d in mesh.attributes['tissue'].data],'i')
q=np.array([p.vertices[:] for p in mesh.polygons],'i')
assert q.shape==(54916,4)
data.update(q=q,tags=tags,zone=tags[[t.polygon_index for t in mesh.loop_triangles]],names=np.array(labels))
tree=BVHTree.FromPolygons(data['p']*1000,data['t'],all_triangles=True)
def attach(y,z):
    p,_,_,_=tree.ray_cast((270,y,z),(-1,0,0),90)
    assert p is not None
    return list(p*.001)
legacy=(work/'_before'/'dango.glb').read_bytes()
size=struct.unpack_from('<I',legacy,12)[0]
rig=json.loads(legacy[20:20+size])['meshes'][0]['extras']['rig']
face={}
for sign,side in [(1,'L'),(-1,'R')]:
    f=[]
    for row in range(4):
        for col in range(4):
            y=245.1-2.76*row+.48*col+.25*np.cos(1.14*col+1.8*row)
            z=8.96+4.68*col+.66*row+.57*np.sin(3.7*col+2.3*row)
            f.append(attach(y,z*sign))
    face['follicles'+('R' if sign<0 else '')]=f
    face['whisker'+side]=f[5]
    face['brow'+side]=[attach(287.45+i*1.66,sign*(24.7+3.63*i)) for i in range(3)]
data['rig']=json.dumps(rig)
data['face']=json.dumps(face)
deps=bpy.context.evaluated_depsgraph_get()
for s in ('L','R'):
    for k,part in enumerate(['Sclera','Iris bowl','Pupil • recessed','Corneal dome','Tear meniscus','Caruncle + nictitating fold']):
        ob=bpy.data.objects['Eye'+s+' • '+part]
        placed=ob.evaluated_get(deps).data
        geo=geometry(placed)
        print(s,part,len(geo['p']),len(geo['t']),flush=True)
        data.update({s+str(k)+key:value for key,value in geo.items()})
np.savez(work/'approved.npz',**data)
print('Extracted',len(data['p']),len(data['t']),flush=True)
