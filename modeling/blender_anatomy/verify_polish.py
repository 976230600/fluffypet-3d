"""Byte-level geometry guard and same-camera V9a/V9b material measurements."""
from pathlib import Path
from PIL import Image
import numpy as np
import sys,struct,json
root=Path(sys.argv[1])
w=root/'work'/'stageB'
c=root/'work'/'stageC'
prev=c/'v9a'
media=root.parent/'Mochi'

class Asset:
    def __init__(self,path):
        buf=Path(path).read_bytes()
        n=struct.unpack_from('<I',buf,12)[0]
        self.doc=json.loads(buf[20:20+n])
        self.buf=memoryview(buf)[28+n:]
        self.body=self.doc['meshes'][0]['primitives'][0]
    def view(self,i):
        v=self.doc['bufferViews'][i]
        return self.buf[v['byteOffset']:v['byteOffset']+v['byteLength']]
    def column(self,key):
        ix=self.body['indices'] if key=='indices' else self.body['attributes'][key]
        a=self.doc['accessors'][ix]
        if 'sparse' in a:
            return tuple(self.view(a['sparse'][k]['bufferView']) for k in ('indices','values'))
        return self.view(a['bufferView'])

a=Asset(prev/'dango.glb')
b=Asset('public/models/dango.glb')
keys=['POSITION','_WELD','indices','TEXCOORD_0','_BONES','_WEIGHTS','_LID']
unchanged={k:a.column(k)==b.column(k) for k in keys}
assert all(unchanged.values()) and a.doc['meshes'][0]['extras']==b.doc['meshes'][0]['extras']
for m in (1,2):
    for primitive in a.doc['meshes'][m]['primitives']:
        for j in [primitive['indices'],primitive['attributes']['POSITION']]:
            assert a.view(a.doc['accessors'][j]['bufferView'])==b.view(b.doc['accessors'][j]['bufferView'])
old=np.load(prev/'rig.npz')
new=np.load(w/'rig.npz')
for k in ['p','t','rail','ind','val','lids','uv','zone','names','rig','face']:
    assert np.array_equal(old[k],new[k]),k
x,y,z=new['p'].T*1000
az=abs(z)
zones={'jowl':(x>155)&(x<190)&(az>52)&(y>229)&(y<271),
       'chin':(x>206)&(y>216)&(y<224)&(az<14),
       'collar':(x>135)&(x<172)&(y>220)&(y<259)&(az>34)}
growth={}
for name,mask in zones.items():
    before,after=(float(d['length'][mask].mean()) for d in (old,new))
    pct=(after/before-1)*100
    assert 18<=pct<=25
    growth[name]=dict(count=int(mask.sum()),meanScale=[before,after],growthPercent=pct)
def meridian(d):
    ids=np.argsort(abs(x-228.43)+abs(y-258.21)+az)[:3]
    n=d['n'][ids]
    return float(np.degrees(np.arccos(np.clip(n[1:]@n[0],-1,1))).mean())
# Read the same fixed 20 x 20 regions on both live, rolled paw frames.
locations=[(705,510),(695,380),(705,669),(535,347),(460,803),(315,580),(713,553),(983,581),(751,654)]
def sample(folder):
    im=np.array(Image.open(folder/'paw_pads.png').convert('RGB'))
    values=np.array([np.median(im[b-10:b+10,a-10:a+10],axis=(0,1)) for a,b in locations])
    return dict(perPatch=values.tolist(),median=np.median(values,axis=0).tolist())
web=[sample(path) for path in (prev/'views',media)]
assert all(75<=j<=135 for j in web[1]['median'])
report=dict(identicalStreams=unchanged,eyesIdentical=True,scales=growth,normalTurnDegrees=[meridian(old),meridian(new)],
            tuftVertices=[int((d['params'][:,3]<-.1).sum()) for d in (old,new)],coordinates=locations,interpadRGB=web)
(c/'polish.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
