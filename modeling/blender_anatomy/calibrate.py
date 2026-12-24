"""Resolve the local, masked photographic observations on the final UV triangles.

Only numerical colour samples are passed to the Blender baker. The sources,
visibility masks and sampled pixels never become browser assets.
"""
from pathlib import Path
import os,sys,json
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from coat import field,ramp as S,mix,paint,portrait,whorl,dorsal
from photo_bake import Projection

class IndoorLight:
    # Cat-only sample centres and radii on the 540 x 960 camera frames.
    # The motion-blurred tail in sample ten contributes dark colour only.
    survey=[(222,346,61),(326,325,69),(216,297,106),(216,362,28),(188,508,39),
            (183,329,106),(184,384,65),(223,374,51),(243,254,29),(252,246,35),
            (329,132,37),(301,540,81),(157,289,36),(159,267,31),(192,192,26),(241,289,45)]
    detail=[(134,300,32),(203,344,30),(127,300,30),(170,237,42),(167,258,32),(157,251,35),
            (175,254,29),(151,281,32),(167,276,34),(157,270,36),(165,263,35),(150,242,32),
            (159,219,33),(128,262,30),(144,161,27),(157,175,32),(235,272,30),(159,259,35)]
    def __init__(self):
        observations=[]
        self.cells=[]
        for folder,centres in [('RUIRUI_SURVEY',self.survey),('RUIRUI_CLOSEUPS',self.detail)]:
            files=sorted(Path(os.environ[folder]).glob('*.jpg'))
            assert len(files)==len(centres)
            for path,region in zip(files,centres):
                with Image.open(path) as im: image=np.asarray(im.convert('RGB'),dtype='f')
                assert image.shape==(960,540,3)
                if region is None:continue
                a,b,r=region
                patch=image[b-r:b+r,a-r:a+r]
                y,x=np.mgrid[-r:r,-r:r]
                pixels=patch[x*x+y*y<=r*r]
                neutral=pixels[np.ptp(pixels,axis=1)<38]
                if len(neutral)>20:observations.append(np.percentile(neutral,[12,50,91],axis=0))
                for key,pole,scale,angle in [('t50.0s',(208,304),1.84,-.56),('t53.0s',(210,326),1.79,-.46)]:
                    if path.stem==key:
                        grey=image@np.array([.27,.62,.11])
                        self.cells.append((grey,pole,scale,angle))
                if path.stem.startswith('frame_02_'):self.crown=image@np.array([.27,.62,.11])
        self.levels=np.median(observations,axis=0)
        self.count=len(observations)
    def apply(self,p,rgb,mask):
        x,y,z=p.T*1000
        a=np.abs(z)
        # The phone auto-exposure moves between dim sofa and sunlit muzzle.
        # Compress its estimated chromatic offset, preserving the silver grey.
        c=self.levels[1]
        rgb*=np.clip((c/c.mean())**.24,.962,1.04)
        for grey,(u,v),scale,angle in self.cells:
            h=270.7-y+.195*(x-218)
            j=v+scale*(-z*np.sin(angle)+h*np.cos(angle))
            i=u+scale*(-z*np.cos(angle)-h*np.sin(angle))
            value=map_coordinates(grey,[j,i],order=1,mode='nearest')
            eye=S(1.25,1.70,np.hypot((a-25.8)/11,(y-270.7)/8))
            valid=eye*S(179,205,x)*S(246,256,y)*(1-S(298,310,y))*(1-S(42,54,a))
            valid*=1-S(.07,.49,mask[:,3])
            rgb*=1+(.128*valid*np.clip((value-113)/56,-1,1))[:,None]
        # Top view calibrated from the ear roots and tip of the nose.
        valid=S(286,305,y)*S(143,165,x)*(1-S(40,50,a))
        value=map_coordinates(self.crown,[293+3.48*(x-172),232-3.47*z],order=1,mode='nearest')
        rgb*=1+(.245*valid*np.clip((value-61)/35,-1,1))[:,None]
        return rgb

def rasterize(uv,size):
    a,b,c=(uv*size-.5).transpose(1,0,2)
    lo=np.ceil(np.minimum(np.minimum(a,b),c)).astype(int)
    hi=np.floor(np.maximum(np.maximum(a,b),c)).astype(int)
    wh=np.maximum(hi-lo+1,0);counts=wh[:,0]*wh[:,1]
    b=b-a;c=c-a
    det=b[:,0]*c[:,1]-b[:,1]*c[:,0]
    for start in range(0,len(a),1850):
        ix=np.arange(start,min(start+1850,len(a)))
        cnt=counts[ix];sel=np.repeat(ix,cnt)
        if not len(sel):continue
        index=np.arange(len(sel))-np.repeat(np.cumsum(cnt)-cnt,cnt)
        x=lo[sel,0]+index%wh[sel,0];y=lo[sel,1]+index//wh[sel,0]
        dx,dy=x-a[sel,0],y-a[sel,1]
        den=np.where(det[sel]!=0,det[sel],1)
        f=(dx*c[sel,1]-dy*c[sel,0])/den
        g=(dy*b[sel,0]-dx*b[sel,1])/den
        ok=(f>=0)&(g>=0)&(f+g<=1)&(det[sel]!=0)
        yield y[ok]*size+x[ok],sel[ok],np.c_[1-f-g,f,g][ok]

def main(work,source):
    obs=IndoorLight()
    photos=Projection(source,use_scan=False)
    d=dict(np.load(work/'rig.npz'))
    face=json.loads(str(d['face']));path=np.array(json.loads(str(d['rig']))['tail'])
    size=2048
    c=np.zeros((size*size,3),'f')
    h=np.zeros(len(c),'f');idx=np.full(len(c),-1,'i')
    factors=np.zeros((len(c),3),'f')
    mask=d['lids'].copy()
    mask[:,3]=np.abs(mask[:,3])
    for j,(addr,i,w) in enumerate(rasterize(d['uv'],size)):
        if not len(i):continue
        tri=d['t'][i]
        interp=lambda z:np.einsum('ij,ij...->i...',w,z[tri])
        p=interp(d['p']);l=interp(mask);tail=interp(d['tail']);flow=interp(d['flow'])
        rgb=paint(p,face,path,tail,interp(d['seg']))
        rgb=photos.apply(p,rgb,l,tail)
        pick=(p[:,0]>.098)&(p[:,1]>.11)
        rgb[pick]=portrait(p[pick],rgb[pick],face,l[pick])
        rgb=whorl(p,rgb,tail,True)
        rgb=dorsal(p,rgb,tail)
        rgb=obs.apply(p,rgb,l)
        nap=p*1000
        fibre=sum(field(nap*1.44+b*flow,387) for b in (-1.22,-.61,0,.61,1))*.2
        down=sum(field(nap*.74+b*flow,783) for b in (-1,0,1))/3
        h[addr]=fibre+.62*down
        idx[addr]=i
        factors[addr]=w
        c[addr]=rgb
        if j%10==0:print('Observed islands',j,flush=True)
    photos.report(work)
    result=dict(video_checked=34,video_samples=obs.count,colour_only_blurred=[10],camera_rgb=obs.levels.tolist(),coverage=int((idx!=-1).sum()))
    (work/'calibration.json').write_text(json.dumps(result,indent=2))
    fill=distance_transform_edt((idx==-1).reshape(size,size),return_indices=True,return_distances=False)
    valid=(fill[0]*size+fill[1]).ravel()
    np.savez(work/'observations.npz',rgb=c,h=h,idx=idx,bary=factors,fill=valid)
    print(result,flush=True)
if __name__=='__main__':main(Path(sys.argv[1]),Path(sys.argv[2]))
