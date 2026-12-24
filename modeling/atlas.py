"""A symmetric UV atlas with separate islands for the two sides.
Optional masked photography supplies albedo, never geometry or lighting."""
import sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt
from PIL import Image
from kitten import WORK, HEAD_SHIFT
import coat

SIZE=2048

def unwrap(v,tri):
    sys.path.append(str(WORK/'model-deps'))
    import xatlas
    select=v[tri,2].mean(axis=1)>0
    faces=tri[select]
    used,ids=np.unique(faces,return_inverse=True)
    geo=v[used].copy()
    # Allocate extra pixels to the temple, nose, pinna and eyes.
    focus=np.clip((geo[:,0]-.10)/.086,0,1)*np.clip((geo[:,1]-.15)/.07,0,1)
    geo+=(geo-[.11,.18,0])*focus[:,None]*.48
    atlas=xatlas.Atlas()
    atlas.add_mesh(geo.astype('f'),ids.reshape(-1,3).astype('I'))
    co=xatlas.ChartOptions()
    co.max_iterations=1
    po=xatlas.PackOptions()
    po.resolution=1448
    po.padding=4
    atlas.generate(chart_options=co,pack_options=po)
    mapping,indices,uv=atlas[0]
    assert np.array_equal(used[mapping[indices]],faces)
    uv[:,0]*=.5
    # Recover opposite winding by looking up the mirrored vertex triplet.
    reflected=cKDTree(v).query(v*[1,1,-1])[1]
    table={tuple(sorted(t)):i for i,t in enumerate(faces)}
    uvface=np.empty((len(tri),3,2),'f')
    uvface[select]=uv[indices]
    for j in np.flatnonzero(~select):
        opp=reflected[tri[j]]
        k=table[tuple(sorted(opp))]
        order=[int(np.argmax(faces[k]==i)) for i in opp]
        uvface[j]=uv[indices[k,order]]
        uvface[j,:,0]=1-uvface[j,:,0]
    return uvface

def portrait_chart(v,tri,lids,uv):
    """Keep tiny nasal and eyelid triangles together on one frontal
    chart. The socket backs retain their own, non-overlapping islands.
    Each texel covers 0.17 mm on the muzzle, without an axial seam.
    """
    result=uv.copy()
    result[:,:,1]*=.668
    x,y,z=v[tri].transpose(2,0,1)
    y=y-HEAD_SHIFT*.001
    face=np.all((x>.194)&(y>.201)&(y<.302)&(np.abs(z)<.055)&(np.abs(lids[tri,3])<=1),axis=1)
    # Open the sides of the new muzzle by carrying the depth term
    # around the axis. A plain front projection compresses the pad rims.
    u=z*(1+coat.ramp(.008,.036,np.abs(z))*(.238-x)/.103)
    result[face,:,0]=.5-u[face]/.349
    result[face,:,1]=.834-(y[face]-.2515)/.349
    assert result.min()>=0 and result.max()<=1
    return result

def fibres(points,flow):
    # Filter along the groomed hair direction in millimetres. Octaves
    # have independent seeds, with no periodic screen or UV-space grid.
    direction=flow/np.maximum(.01,np.linalg.norm(flow,axis=1,keepdims=True))
    p=coat.rest_frame(points)
    def octave(scale,seed):
        q=p*scale
        return sum(coat.field(q+i*direction,seed) for i in (-1.44,-.72,0,.72,1.44))*.2
    fine=octave(1.58,211)
    down=octave(.815,7153)
    tuft=octave(.394,11)
    return 1.52*fine+.86*down+.48*tuft,1.58*down-.81*fine


def lid_velvet(rgb,points,lids,face):
    # Blend the sooty guard hairs into the local silver base, keeping
    # the wet edge, the lower lid and the outer cheek stripe intact.
    delta=np.abs(points[:,2])-face['eyeL'][2]
    upper=coat.ramp(0.,.30,lids[:,3])*(1-coat.ramp(.84,1.,lids[:,3]))
    outer=coat.ramp(-.009,.008,delta)
    # The two signed lid charts meet at the corners. Feather the wash
    # across the upper arc before the chart sign changes.
    tilt=face['eyeShapeL'][2]*face['eyeShapeL'][1]/face['eyeShapeL'][0]
    height=points[:,1]-face['eyeL'][1]-tilt*delta
    wash=upper*(.25+.31*outer)*(1-lids[:,2])*coat.ramp(.0001,.0068,height)
    return coat.mix(rgb,[.38,.401,.423],wash)


def root_colours(tri,uv,size):
    """Transfer the final photographic albedo to Blender hair roots."""
    pixels=np.asarray(Image.open(WORK/'silver.jpg').convert('RGB'))
    xy=np.clip(uv.reshape(-1,2)*SIZE,0,SIZE-1).astype(int)
    c=((pixels[xy[:,1],xy[:,0]]+14.025)/269.025)**2.4
    # Average seam copies rather than selecting an arbitrary chart.
    values=np.zeros((size,3))
    np.add.at(values,tri.ravel(),c)
    return (values/np.bincount(tri.ravel(),minlength=size)[:,None]).astype('f')


def bake(v,tri,uv,face,tail,weight,phase,lids,flow,photos=None):
    from photo_bake import Projection
    project=Projection(photos) if photos else None
    # Rasterize triangle interiors at texel centres. The source signal
    # is the continuous fur field, never a blend of vertex colours.
    # The sign selects upper/lower lid only for animation. Interpolating
    # that sign into a colour mask carves a dark spoke through each canthus.
    lid_mask=lids.copy()
    lid_mask[:,3]=abs(lids[:,3])
    a,b,c=(uv*SIZE-.5).transpose(1,0,2)
    bottom=np.ceil(np.minimum(np.minimum(a,b),c)).astype(int)
    top=np.floor(np.maximum(np.maximum(a,b),c)).astype(int)
    wh=np.maximum(top-bottom+1,0)
    counts=wh[:,0]*wh[:,1]
    canvas=np.zeros((SIZE*SIZE,3),'uint8')
    normal=canvas.copy()
    rough=canvas.copy()
    valid=np.zeros(SIZE*SIZE,bool)
    b,c=b-a,c-a
    det=b[:,0]*c[:,1]-b[:,1]*c[:,0]
    for start in range(0,len(tri),2400):
        ix=np.arange(start,min(start+2400,len(tri)))
        cnt=counts[ix]
        sel=np.repeat(ix,cnt)
        if not len(sel): continue
        number=np.arange(len(sel))-np.repeat(np.cumsum(cnt)-cnt,cnt)
        x=bottom[sel,0]+number%wh[sel,0]
        y=bottom[sel,1]+number//wh[sel,0]
        dx=x-a[sel,0]
        dy=y-a[sel,1]
        den=det[sel]
        h=(dx*c[sel,1]-dy*c[sel,0])/np.where(den!=0,den,1)
        k=(dy*b[sel,0]-dx*b[sel,1])/np.where(den!=0,den,1)
        keep=(h>=0)&(k>=0)&(h+k<=1)&(den!=0)
        if not np.any(keep): continue
        tx=x[keep];ty=y[keep]
        addr=ty*SIZE+tx
        t=tri[sel[keep]]
        w=np.stack([1-h-k,h,k],axis=1)[keep]
        interp=lambda z:np.einsum('ij,ij...->i...',w,z[t])
        pts=interp(v)
        rgb=coat.paint(pts,face,tail,interp(weight),interp(phase))
        mask=interp(lid_mask)
        rgb=lid_velvet(rgb,pts,mask,face)
        # Fine wisps, stable in bind space across island borders.
        fibre,speck=fibres(pts,interp(flow))
        x,y,z=pts.T*1000
        brow=coat.ramp(263,278,y-HEAD_SHIFT)*coat.ramp(163,203,x)*(1-coat.ramp(18,28,np.abs(z)))
        # Scattered silver guard hairs break up the charcoal forehead fork.
        rgb=coat.mix(rgb,[.46,.47,.49],brow*.105*coat.ramp(.17,.85,fibre))
        if project:
            rgb=project.apply(pts,rgb,mask,interp(weight))
        portrait=(pts[:,0]>.099)&(pts[:,1]>.11)
        rgb[portrait]=coat.portrait(pts[portrait],rgb[portrait],face,mask[portrait])
        flank=(pts[:,0]<.065)&(pts[:,0]>-.177)&(pts[:,1]>.129)
        rgb[flank]=coat.whorl(pts[flank],rgb[flank],interp(weight)[flank],project is not None)
        rgb=coat.dorsal(pts,rgb,interp(weight))
        # Silver flecks in smoke, darker tips on silver. Avoid modulating
        # the optical margin or pushing shade values below zero.
        pepper=coat.ramp(.036,.31,rgb[:,1])*(1-coat.ramp(.49,.76,rgb[:,1]))
        rgb*=np.clip(1+(.128+.098*pepper)*fibre+.047*speck,.13,1.84)[:,None]
        edge=mask[:,2]
        rgb=coat.mix(rgb,np.array([.022,.019,.017]),edge)
        canvas[addr]=np.clip(269.025*np.maximum(0,rgb)**(1/2.4)-14.025,0,255)
        normal[addr]=np.c_[127.5+18*fibre,127.5+11*speck,253.-fibre*fibre]
        rough[addr,1]=np.clip(204+13*fibre+5*speck-98*edge,0,255)
        valid[addr]=True
    if project: project.report(WORK)
    nearest=distance_transform_edt(~valid.reshape(SIZE,SIZE),return_indices=True,return_distances=False)
    for name,arr in [('silver',canvas),('grain',normal),('rough',rough)]:
        image=arr.reshape(SIZE,SIZE,3)[tuple(nearest)]
        pic=Image.fromarray(image)
        if name!='silver':pic=pic.resize((1024,1024),Image.Resampling.LANCZOS)
        pic.save(WORK/(name+'.jpg'),quality=83 if name=='silver' else 78,optimize=True,progressive=True)
    print('Atlas pixels',sum(valid.astype(np.int64)),flush=True)
