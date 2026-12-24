"""Read the GLB, independent of Three.js, and compare its welded rest mesh with A2."""
import sys,json,struct
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
w=Path(sys.argv[sys.argv.index('--')+1])
blob=Path(sys.argv[sys.argv.index('--')+2]).read_bytes()
a=np.load(w/'approved.npz')
header=struct.unpack_from('<I',blob,12)[0]
meta=json.loads(blob[20:20+header])
mesh=meta['meshes'][0]
face=mesh['extras']['face']
assert mesh['extras']['rig']==json.loads(str(a['rig']))
def read(k):
    ac=meta['accessors'][k]
    buf=meta['bufferViews'][ac['bufferView']]
    dtype={5126:'<f4',5123:'<u2',5122:'<i2',5121:'u1',5120:'i1'}[ac['componentType']]
    width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[ac['type']]
    x=np.frombuffer(blob,dtype,count=buf['byteLength']//np.dtype(dtype).itemsize,
                    offset=28+header+buf['byteOffset']).reshape(ac['count'],-1)[:,:width]
    if ac.get('normalized'):x=x.astype(float)/np.iinfo(x.dtype).max
    return x
body=mesh['primitives'][0]
attr=body['attributes']
ids=read(attr['_WELD']).ravel()
t=ids[read(body['indices']).ravel()].reshape(-1,3).astype('i')
n,pick=np.unique(ids,return_index=True)
assert np.array_equal(n,np.arange(len(n)))
p=read(attr['POSITION'])[pick]
assert np.array_equal(p[ids],read(attr['POSITION']))
delta=p[:len(a['p'])]-a['p']
assert np.all(delta[:,[0,2]]==0)
assert (np.abs(delta[:,1])<=.00000801).all()
assert np.all(a['p'][delta[:,1]!=0,1]==0)
weights=read(attr['_WEIGHTS'])[pick];bones=read(attr['_BONES'])[pick]
assert np.allclose(weights.sum(1),1) and len(np.unique(bones[weights>0]))==28
masks=read(attr['_MASKS'])[pick]
flow=read(attr['_GROOM'])[pick]
assert np.isfinite(flow).all()
edge=np.stack([t.ravel(),np.roll(t,-1,axis=1).ravel()],axis=1)
values,counts=np.unique(np.sort(edge,axis=1),return_counts=True,axis=0)
assert np.all(counts==2) and len(n)-len(values)+len(t)==2
assert np.array_equal(np.unique(edge,axis=0),np.unique(edge[:,::-1],axis=0))
tree=BVHTree.FromPolygons(p*1000,t,all_triangles=True)
hits=[(i,j) for i,j in tree.overlap(tree) if i<j and set(t[i]).isdisjoint(t[j])]
anchor_error=[]
for key in ('follicles','folliclesR','browL','browR'):
    for q in face[key]:
        q=Vector(q)*1000
        near=tree.find_nearest(q)
        anchor_error.append(near[3])
assert len(anchor_error)==38 and max(anchor_error)<.0005
for i,side in enumerate('LR'):
    for k,prim in enumerate(meta['meshes'][1+i]['primitives']):
        parts=[side+str(j) for j in range(3*k,3*k+3)]
        vertices=read(prim['attributes']['POSITION'])
        assert np.array_equal(vertices,np.vstack([a[key+'p'] for key in parts]))
        offset=0;indices=[]
        for name in parts:
            indices.append(a[name+'t']+offset)
            offset+=len(a[name+'p'])
        assert np.array_equal(read(prim['indices']).ravel(),np.vstack(indices).ravel())
report=dict(bytes=len(blob),renderVertices=len(ids),weldedVertices=len(n),triangles=len(t),
    approvedVertices=len(a['p']),maxSoleAdjustmentMm=float(abs(delta).max()*1000),
    adjustedSoleVertices=int(np.count_nonzero(delta[:,1])),additionalLidSamples=len(n)-len(a['p']),
    exactOpticalMeshes=12,rigIdentical=True,activeBones=28,anchors=len(anchor_error),
    rootErrorMm=max(anchor_error),nonNeighborIntersections=len(hits))
tag=a['names']
pads=[]
for i,name in enumerate(tag):
    if ' pad' in name or name.startswith(('Alar','Rhinarium •','Lower lip','Oral vestibule')):
        group=np.unique(a['t'][a['zone']==i])
        assert np.all(masks[group,0]==0)
        if name.startswith(('Alar','Rhinarium •')):assert np.all(masks[group,1]==1)
        if ' pad' in name:pads.append(float(p[group,1].min()))
report['padY']=pads
assert len(pads)==20 and not any(pads)
print(report,flush=True)
assert not hits
(w/'web_audit.json').write_text(json.dumps(report,indent=2))
