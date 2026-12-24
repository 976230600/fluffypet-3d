"""Dilate unoccupied chart pixels before building mipmaps. Leave surface pixels intact."""
from pathlib import Path
import io,sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

def compress(work):
    images={}
    for k in ('silver','grain','rough'):
        a=np.load(work/(k+'_bake.npy'))
        if k!='grain':
            empty=np.max(a,axis=2)==0
            ij=distance_transform_edt(empty,return_distances=False,return_indices=True)
            a=a[tuple(ij)]
        images[k]=Image.fromarray(a)
    for q in range(91,57,-2):
        files={}
        for k,pic in images.items():
            target=io.BytesIO()
            pic.save(target,format='JPEG',quality=q if k=='silver' else q-7,
                     optimize=True,progressive=True,subsampling=2 if k!='grain' else 1)
            files[k]=target.getvalue()
        print('JPEG quality',q,[len(v) for v in files.values()])
        if sum(map(len,files.values()))<865000:break
    else:raise ValueError('PBR image budget exceeded')
    for k,buf in files.items():(work/(k+'.jpg')).write_bytes(buf)
if __name__=='__main__':compress(Path(sys.argv[1]))
