"""Pack the welded A2 surface, its UV corners and twelve evaluated optical meshes."""
from pathlib import Path
import json,struct,sys
import numpy as np

def pack(w,target):
    r=np.load(w/'rig.npz')
    d=np.load(w/'approved.npz')
    rig=json.loads(str(r['rig']));face=json.loads(str(r['face']))
    data=bytearray()
    doc=dict(asset=dict(version='2.0',generator='Ruirui anatomical study V9b'),scene=0,
        scenes=[dict(nodes=[0,1,2])],nodes=[],meshes=[],bufferViews=[],accessors=[],
        images=[],textures=[],materials=[],extensionsUsed=['KHR_mesh_quantization','KHR_materials_transmission','KHR_materials_ior'],
        extensionsRequired=['KHR_mesh_quantization'])
    def view(raw,kind=None,stride=None):
        info=dict(buffer=0,byteOffset=len(data),byteLength=len(raw))
        if kind:info['target']=kind
        if stride:info['byteStride']=stride
        doc['bufferViews'].append(info)
        data.extend(raw)
        data.extend(bytes(-len(data)%4))
        return len(doc['bufferViews'])-1
    def acc(a,index=False,pos=False,norm=False,sparse=False,xyz=False):
        a=np.ascontiguousarray(a)
        typ='SCALAR' if a.ndim==1 else 'VEC'+str(a.shape[1])
        item=dict(componentType={'f':5126,'H':5123,'B':5121,'b':5120,'h':5122}[a.dtype.char],
                  count=len(a),type='VEC3' if xyz else typ)
        if sparse:
            ids=np.where(np.any(a!=0,axis=1))[0].astype('<u2')
            item['sparse']=dict(count=len(ids),indices=dict(bufferView=view(ids.tobytes()),componentType=5123),
                                values=dict(bufferView=view(a[ids].tobytes())))
        else:item['bufferView']=view(a.tobytes(),34963 if index else 34962,8 if xyz else None)
        if pos:item.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        if norm:item['normalized']=True
        doc['accessors'].append(item)
        return len(doc['accessors'])-1
    sn=lambda a:np.rint(np.clip(a,-1,1)*32767).astype('<i2')
    t=r['t'];uv=np.rint(np.clip(r['uv'],0,1)*65535).astype('<u2')
    flat=np.c_[t.ravel(),uv.reshape(-1,2)]
    pair,rev=np.unique(flat,axis=0,return_inverse=True)
    ids=pair[:,0]
    print('Web vertices',len(ids),flush=True)
    assert len(ids)<65535
    weights=r['val'][ids]
    q=np.floor(weights*255).astype(int)
    order=np.argsort(q-weights*255,axis=1,kind='stable')
    rows=np.arange(len(q))
    for k in range(3):
        q[rows,order[:,k]]+=(q.sum(1)<255)
    assert np.all(q.sum(1)==255) and np.all(np.diff(q,axis=1)<=0)
    flow=r['flow'][ids]
    octa=flow/np.maximum(1e-9,np.abs(flow).sum(axis=1,keepdims=True))
    uvdir=np.where(octa[:,2:3]<0,(1-np.abs(octa[:,1::-1]))*np.where(octa[:,:2]<0,-1,1),octa[:,:2])
    attr=dict(POSITION=acc(r['p'][ids],pos=True),NORMAL=acc(np.pad(sn(r['n'][ids]),((0,0),(0,1))),norm=True,xyz=True),
        _BONES=acc(r['ind'][ids].astype('B')),_WEIGHTS=acc(q.astype('B'),norm=True),
        _GROOM=acc(sn(uvdir),norm=True),_MASKS=acc(np.rint(127*r['params'][ids]/[2,1,1,1]).astype('b'),norm=True),
        _LID=acc(sn(r['lids'][ids]/[.016,.016,1,2]),norm=True,sparse=True),
        TEXCOORD_0=acc(pair[:,1:].astype('<u2'),norm=True),_WELD=acc(ids.astype('<u2')))
    body=dict(attributes=attr,indices=acc(rev.ravel().astype('<u2'),True),material=0)
    doc['meshes'].append(dict(name='Body',primitives=[body],extras=dict(rig=rig,face=face,compact=1)))
    doc['nodes'].append(dict(mesh=0,name='Body'))
    print('Skin bytes',len(data),flush=True)
    # The runtime draws two depth passes. Keep the exact component ranges so
    # the fixed canthus and tear film need not rotate with the eyeball.
    for i,s in enumerate('LR'):
        layers=[]
        for k in (0,3):
            points=[];faces=[];counts=[]
            for j in range(k,k+3):
                p=d[s+str(j)+'p'];tri=d[s+str(j)+'t']
                faces.append(tri+sum(map(len,points)))
                points.append(p); counts.append([len(p),tri.size])
            layers.append(dict(attributes=dict(POSITION=acc(np.vstack(points),pos=True)),
                indices=acc(np.vstack(faces).ravel().astype('<u2'),True),material=1+k//3))
            face['optics'+str(k//3)]=counts
        doc['meshes'].append(dict(name='Eye'+s,primitives=layers))
        doc['nodes'].append(dict(mesh=i+1,name='Eye'+s))
    print('Including optics',len(data),flush=True)
    for i,name in enumerate(['silver','grain','rough']):
        buf=(w/(name+'.jpg')).read_bytes()
        doc['images'].append(dict(name=name,bufferView=view(buf),mimeType='image/jpeg'))
        doc['textures'].append(dict(source=i))
    doc['materials']=[
        dict(name='Silver tabby',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,
             metallicRoughnessTexture=dict(index=2)),normalTexture=dict(index=1,scale=.48)),
        dict(name='Iris bowl',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.53)),
        dict(name='Cornea',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.045),
             extensions=dict(KHR_materials_transmission=dict(transmissionFactor=.98),KHR_materials_ior=dict(ior=1.376)))]
    doc['buffers']=[dict(byteLength=len(data))]
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    buf=struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)+meta+struct.pack('<II',len(data),0x004e4942)+data
    print('GLB',len(buf),flush=True)
    assert len(buf)<=5_200_000
    target.write_bytes(buf)

if __name__=='__main__':pack(Path(sys.argv[1]),Path(sys.argv[2]))
