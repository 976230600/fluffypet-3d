"""Non-overlapping UVs on the approved welded triangle soup. Never alter the A2 positions."""
import sys
from pathlib import Path
import numpy as np
import xatlas
w=Path(sys.argv[1])
data=np.load(w/'approved.npz')
v=data['p'].astype(float)*1000
tri=data['t']
def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

# Enlarge the facial islands before packing, including eyelid and leather returns.
x,y,z=v.T
weight=smooth((x-110)/75)*smooth((y-170)/65)
metric=v+(v-[118,196,0])*weight[:,None]*.52
atlas=xatlas.Atlas()
atlas.add_mesh(metric.astype('f'),tri.astype('I'))
options=xatlas.ChartOptions()
options.max_iterations=1
pack=xatlas.PackOptions()
pack.resolution=2048
pack.padding=5
atlas.generate(chart_options=options,pack_options=pack)
idx,t,uv=atlas[0]
assert np.array_equal(idx[t],tri)
print('charts',atlas.chart_count,'render vertices',len(idx),'pixels',atlas.width,atlas.height,flush=True)
np.savez(w/'charts.npz',uv=uv[t])
