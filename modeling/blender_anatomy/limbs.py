"""Digitigrade leg sections, a four-way metapodial split and plantar skin returns."""
from patches import *

# X, medial and lateral heights, sagittal and transverse half-breadth, anterior lift
FORE=[
 (100,115,171,39,30, 1),
 (98,111,156,34,28, 0),
 (95,106,138,29,25, 1),
 (93,101,121,25,22, 1),
 (93,94,106,21,19, 2),
 (95,86,91,19,17, 2),
 (99,74,77,16,15,1),
 (103,61,64,13.5,13.4,1),
 (106,50,51,12.2,12.3,0),
 (107,42,42,11.6,11.7,0),
 (107,36,36,12.6,12,1),
 (107,31,31,12.7,12,2)]
HIND=[
 (-94,126,180,48,33, 2),
 (-92,121,164,46,34, 2),
 (-89,116,150,44,33, 2),
 (-88,110,134,41,30, 2),
 (-89,105,119,37,27, 4),
 (-96,99,105,32,23,6),
 (-106,92,95,29,20,5),
 (-116,84,86,24,17,4),
 (-125,77,78,19.5,14.6,1),
 (-130,71,71,16,13,-1.5),
 (-130,65,65,13.6,11.75,-2),
 (-127,56,56,11.6,10.8,-2),
 (-123,47,47,10.85,10.9,-1),
 (-119,38,38,11.25,11.5,0),
 (-116,30,30,12,12,2)]

def heart(c,base,x,z,s,key):
    name=key+' • metapodial pad'
    a=base
    # The perimeter starts at the outside, proximal end and runs medially.
    for radius,y in [(1,3.19),(.97,1.4),(.77,0),(.54,0),(.32,0)]:
        arr=[]
        for i in range(len(base)):
            t=TAU*(i-6)/len(base)
            u,v=sin(t),cos(t)
            dz=-u*(11.52+1.72*v)
            dx=-v*9.12
            dx-=2.8*bell(u,0,.17)*max(0,-v)
            dx+=3.54*(bell(abs(u),.38,.185)-.46*bell(abs(u),.69,.235))*max(0,v)
            arr.append((x-7.25+dx*radius,y,s*(z+dz*radius)))
        a=c.extend(name,a,arr)
        if radius==.54: c.samples[name]=a
    c.cap(name,a)


DIGITS=('II','III','IV','V')

# Sagittal section around a load-bearing digit. Each station specifies
# X, height, axial recession, groove depth, and the width of the fan.
# Along a seam the two digits share a meridian from dorsal to plantar skin.
FAN=[
    (9.05,19.9, .3,  .65, 19.8), (10.7,20.6,.48,2.40,19.85),
    (13.4,21.3,.85,5.1,19.8), (16.0,20.60,1.9,6.65,19.6),
    (18.9,18.7,3.05,5.6,19.25), (21.05,16.45,3.29,4.32,18.92),
    (22.27,14.0,2.96,2.98,18.46), (22.96,12,2.53,1.69,18.12),
    (23.48,9.75,2.48,.50,17.67), (22.91,7.05,2.27,-.76,17.48),
    (21.32,4.9,1.88,-1.24,17.55), (19.65,4.19,1.7,-1.62,17.8),
    (17.1,3.44,1.05,-1.72,18.45), (13.8,3.26,.6,-1.44,19.15),
    (10.65,2.70,.4,-1.01,19.36),(9.25,2.79,.2,-.56,19.45)]

def knit(c,distal,x,z,s,key):
    """Wrap four knuckle arcs around the metapodial head without free slits."""
    def expand(edge):
        ids=[]
        for i,(p,q) in enumerate(zip(edge,edge[1:])):
            n=(3,2,3)[i%3]
            mids=[c.point(c.v[p].lerp(c.v[q],a/n)) for a in range(1,n)]
            ids.extend([p]+mids)
            for j in range(len(c.f)-1,-1,-1):
                f=c.f[j]
                if p in f and q in f:
                    for k,v in enumerate(f):
                        w=f[(k+1)%len(f)]
                        if {v,w}=={p,q}:
                            c.f[j]=f[:k+1]+tuple(mids if v==p else mids[::-1])+f[k+1:]
                            break
                    break
            else: raise ValueError('Missing metapodial boundary')
        return ids+[edge[-1]]
    dorsal=expand(distal[2:15])
    sole=expand(distal[18:31][::-1])
    rows=[dorsal]
    for j,(dx,cy,recess,groove,width) in enumerate(FAN):
        def station(i):
            # Tight support rails on both sides of each V. The two outside
            # digits recede and swing inward while III and IV sit higher.
            k=i//8
            u=(-1,-.915,-.715,-.392,0,.392,.715,.915)[i%8]
            t=(k+.5+.5*u)*.5-1
            edge=abs(t)
            q=(1,.59,.255,.067,0,.067,.255,.59)[i%8]
            taper=bell(j,7.6,6.3)
            bend=(.5+.5*taper)*edge**2
            flank=smooth(.78,1,edge)
            crest=cy-3.8*edge**2*smooth(5,15,cy)+.50*edge**2*(1-smooth(4,9,cy))
            h=crest-groove*q*(1-.56*flank)+.37*(1-q)*bell(j,5,3.35)
            d=dx-6.0*bend-recess*q*(1-.37*flank)-.42*bell(j,7.9,3.1)*smooth(.20,.91,edge)
            d-=.66*bell(j,4,1.6)*bell(edge,.5,.22)*q
            d-=.52*bell(j,7.35,1.04)*bell(u,0,.22)
            h-=.33*bell(j,6.2,1.03)*bell(u,0,.26)
            dz=width*t*(1-.067*flank*taper)-1.15*t*bell(j,8,3.2)
            return (x+d,h,s*(z+dz))
        rows.append(c.ring(station(i) for i in range(33)))
    rows.append(sole)
    def label(k):return key+' • Digit '+DIGITS[k]
    c.grid(lambda i,j:label(i//8)+(' • claw hood' if 7<=j<11 and i%8 in range(2,6) else ''),
           rows,[(8*k+1,11,6,5) for k in range(4)],False)
    for k,idx,side in [(0,0,[31,0,1]),(3,32,[17,16,15])]:
        # Round the abaxial sides into the palm.
        a=[r[idx] for r in rows]+[distal[i] for i in side]
        center=sum((c.v[v] for v in a),V())/len(a)
        center.z=s*(z+(-1 if k==0 else 1)*19.9)
        for t in (.31,.61):
            pts=[c.v[v].lerp(center,t)+V((0,0,s*(-1 if k==0 else 1)*(.42 if t<.5 else .08))) for v in a]
            a=c.extend(label(k),a,pts)
        c.cap(label(k),a,center)
    for k in range(4):
        name=label(k)
        pad=name+' • plantar pad'
        a=loop(rows,8*k+1,11,6,5)
        f=k-1.5
        # Ellipsoidal, mildly oblique beans seated around the three palmar lobes.
        cx=13.41-1.96*f*f
        cz=f*9.03
        for rad,y in [(.957,2.25),(1.02,1.13),(.80,0),(.5,0)]:
            pts=[]
            for i in range(len(a)):
                angle=TAU*(i-3)/len(a)
                u,v=sin(angle),cos(angle)
                dx=5.43*v-.50*f*u
                dz=4.36*u+.36*f*v
                pts.append((x+cx+rad*dx,y,s*(z+cz+rad*dz)))
            a=c.extend(pad,a,pts)
        c.cap(pad,a)
        c.samples[pad]=a
        c.samples[name]=[rows[5][8*k],rows[9][8*k+4]]
    c.samples[key+' valleys']=[(rows[4][i-4],rows[4][i],rows[4][i+4]) for i in (8,16,24)]

def paw(c,a,x,z,s,key):
    rows=[a]
    # Offset relative to metapodial pivot. The back of the carpus rounds into
    # a load-bearing sole while the extensor tendons arc over the paw.
    sections=[(-10,24,13.2,13.8,5),(-10.65,18.75,14.1,15.5,7.25),
              (-10.85,14.5,13.75,17.5,8.35),(-9,12.2,12.8,18.7,8.82),
              (-5,11.7,9.9,19.65,8.83),(-1,11.45,6.3,20,8.67),
              (2.2,11.13,3.53,19.9,8.49),(4.35,11.05,1.91,19.65,8.30),
              (6.91,11.18,0,19.60,8.42)]
    def rectangle(i):
        if 2<=i<=14: return (i-8)/6,1
        if 18<=i<=30: return (24-i)/6,-1
        if i<2 or i>30: return -1,((i+2)%32-2)/2
        return 1,(16-i)/2
    for j,(dx,y,rx,rz,ry) in enumerate(sections):
        def pt(i):
            u,v=rectangle(i)
            t=i*TAU/32
            blend=smooth(1,8,j)
            dz=-cos(t)*(1-blend)+u*blend
            dy=sin(t)*(1-blend)+v*blend
            dip=.60*bell(i%3,2,.48)*smooth(4,9,j)*max(0,v)
            return (x+dx+rx*sin(t)-2.65*dz*dz*smooth(4,8,j),
                    y+ry*dy-3.85*dz*dz*max(0,dy)*blend-dip+.78*dz*dz*max(0,-dy)*blend,
                    s*(z+rz*dz*(1-.106*dy*dy*bell(j,5.85,2.5))))
        rows.append(c.ring(pt(i) for i in range(32)))
    c.grid(key+' • palm',rows,[(18,4,12,4)])
    heart(c,loop(rows,18,4,12,4),x,z,s,key)
    knit(c,rows[-1],x,z,s,key)

def limb(c,base,fore,s):
    key=('F' if fore else 'H')+('L' if s>0 else 'R')
    z=39.6 if fore else 41.6
    sections=FORE if fore else HIND
    a=base
    for j,(x,inner,outer,rx,rz,rise) in enumerate(sections):
        # Restore the shoulder and biceps volume without changing distal joints.
        gain=1+.073*(1-smooth(2,8,j))
        rx*=gain
        rz*=gain
        def pt(i):
            t=TAU*i/32
            u,v=-cos(t),sin(t)
            px=x+rx*v
            y=inner+(outer-inner)*(.5+.5*u)+rise*v
            pz=z+rz*u/(gain if u<0 else 1)
            if fore:
                px-=3.9*bell(j,3,1.5)*max(-v,0)**5
                pz+=2.4*bell(j,1,1.8)*max(u,0)*v
                pz+=.71*bell(j,7,2.7)*u*bell(v,.56,.27)
            else:
                px+=3.6*bell(j,3,1.28)*max(v,0)**3
                px-=4.5*bell(j,8.4,1.55)*max(-v,0)**9
                pz-=1.9*bell(j,7.1,1.75)*u*bell(v,-.59,.24)
                pz+=2.9*bell(j,2,2)*max(u,0)
            p=V((px,y,s*pz))
            if j==0: p=c.v[base[i]].lerp(p,.60)
            return p
        def region(i):
            if fore:
                return key+(' • triceps / deltoid' if j<=3 else ' • extensor / carpus')
            if j<5: return key+(' • quadriceps' if i<17 else ' • biceps femoris')
            if 6<=j<=10 and 20<=i<=28: return key+' • Achilles / calcaneus'
            return key+' • crus / tarsus'
        a=c.extend(region,a,[pt(i) for i in range(32)])
    paw(c,a,117 if fore else -103,z,s,key)
