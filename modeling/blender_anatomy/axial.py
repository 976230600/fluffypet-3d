"""Thoracolumbar stations and shoulder/pelvic windows, with a continuous sacral tail."""
from patches import *
from limbs import limb

TORSO='Tissue_Neck_Torso_Musculature'
TAIL='Caudal chain • tail'
# X at the sternum, dorsal line and flank, Y underside/withers, half breadth
SPANS=[
 (152,99,125,165,259,61.5),
 (144,91,119,149,257,65),
 (136,83,111,137,256,68.4),
 (125,76,103,130,256,72.4),
 (111,70,93,124,256,76.5),
 (95,62,81,120,255,78.3),
 (79,54,68,118,254.3,78.4),
 (63,43,53,117.8,253,77),
 (48,32,40,118.1,253,73),
 (34,21,27,119.4,253,69),
 (19,9,14,121,254,66),
 (4,-4,0,124,256,63),
 (-12,-21,-16,128,259,60.2),
 (-27,-35,-31,133,262,57.2),
 (-43,-48,-45,138,264,56.5),
 (-61,-62,-61,139,265,59.7),
 (-78,-76,-77,136,265,65.2),
 (-93,-90,-92,134,263,69.8),
 (-108,-105,-107,134,259,71.7),
 (-124,-118,-121,137,253,70.4),
 (-138,-131,-135,143,247,65.8),
 (-149,-142,-146,151,241,58),
 (-156,-153,-155,160,236,47),
 (-161,-163,-163,172,232,36),
 (-165,-171,-169,185,233,25.4)]
def section(j,i):
    front,back,cx,by,ty,w=SPANS[j]
    t=TAU*i/52
    s=1 if sin(t)>0 else -1
    f=(1-cos(t))/2
    x=cx+max(cos(t),0)*(front-cx)+max(-cos(t),0)*(back-cx)
    y=by+(ty-by)*f
    # Broaden the thorax slightly, add depth ventrally and over the loin.
    # Increase the flank section without filling the waist hollow.
    mantle=smooth(-1,3,j)*(1-smooth(19,24,j))
    w*=1+mantle*(.030+.025*smooth(7,13,j))
    y+=mantle*(3.8*f-5.15*(1-f))
    z=w*sin(t)
    # Oblique scapular spine, paired spinal grooves, serratus and inguinal sling.
    z+=s*abs(sin(t))*(5.75*bell(j,4.35+4*(f-.6),1.02)*bell(f,.75,.195)
         -3.35*bell(j,7.8-3*(f-.48),.75)*bell(f,.53,.28)
         +2.8*bell(j,17.5,1.8)*bell(f,.54,.24)-4.1*bell(j,14,.75)*bell(f,.36,.20))
    y+=(-1.05*bell(abs(z),0,7)+1.25*bell(abs(z),19,11))*smooth(.68,.94,f)*bell(j,11,8)
    if j<10:
        z*=1-.06*bell(f,.15,.20)
    return x,y,z

def axial(c,a):
    rows=[c.reduce('Thoracic inlet',a,[section(0,i) for i in range(52)])]
    rows.extend(c.ring(section(j,i) for i in range(52)) for j in range(1,len(SPANS)))
    def region(i,j):
        t=min(i,51-i)
        side='L' if i<26 else 'R'
        if 1<=j<8 and 11<=t<21: return 'Trapezius + scapular plane.'+side
        if j<5 and t>=21: return 'Nuchal ligament'
        if 9<=j<15 and t<11: return 'Oblique + inguinal fold.'+side
        if 15<=j<=21 and t>=11: return 'Gluteal group.'+side
        return TORSO
    c.grid(region,rows,[(i,j,10,6) for i in [2,40] for j in [1,14]])
    c.samples['thorax']=sum(rows[3:8],[])
    for s in (1,-1):
        for fore,j in [(True,1),(False,14)]:
            # Inner → cranial → lateral → caudal. The loop is shared with the trunk.
            base=[rows[j+6-u][(s*(v+2))%52] for u,v in perimeter(0,0,6,10)]
            limb(c,roll(base,3),fore,s)
    # Tail starts within the rump, then follows the rest-rig centres.
    path=[(-171,208,21.8),(-179,211,19.92),(-186,214,18.3),(-195,216,17.4),
          (-207,217,16.6),(-221,221,16.4),(-235,227,16.2),(-249,235,16),
          (-263,246,15.8),(-274,258,15.7),(-282,270,15.5),(-287,285,15.3),
          (-290,301,15.1),(-290,316,15),(-288,332,14.8),(-284,348,14.6),
          (-278,364,14.2),(-269,376,13.6),(-259,387,12.9),(-250,395,11.5),
          (-244,398,9.5),(-240,400,6.4),(-238,401,3.4)]
    a=rows[-1]
    for j,(x,y,r) in enumerate(path):
        p,q=path[max(0,j-1)],path[min(j+1,len(path)-1)]
        t=atan2(q[1]-p[1],p[0]-q[0]) if j>2 else [-.1,.03,.09][j]
        points=[(x-r*sin(t)*cos(i*TAU/26),y-r*cos(t)*cos(i*TAU/26),r*sin(i*TAU/26)) for i in range(26)]
        a=c.reduce(TAIL,a,points) if j==0 else c.extend(TAIL,a,points)
    c.cap(TAIL,a,(-237,401.6,0))
