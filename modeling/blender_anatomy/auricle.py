"""The pinna is an open double wall from the temporal patch to a folded free edge."""
from patches import *

def pinna(c,a,s):
    side='L' if s>0 else 'R'
    name='Tissue_Ear'+side+'_Pinna'
    front=name+'.Scapha'
    ridge=name+'.Helix'
    pocket=name+'.Henry pocket'
    # edge heights differ strongly at the base. The medial foot emerges
    # on the parietal dome while the lateral crus continues the jaw line.
    profile=[
    # Outer z,y   inner z,y       x   rake  cup    wall
      (57,289, 24,306, 164, .60, 8.8, 8.0),
      (59,293, 25,307, 164, .58, 9.9, 6.3),
      (60,296, 26,309, 164, .56,10.6, 4.6),
      (61,299, 28,311, 164, .55,10.7, 3.2),
      (62,302, 30,313, 164, .54,10.1, 2.7),
      (63,305, 33,315, 164, .53, 9.3, 2.3),
      (64,309, 36,317, 163, .53, 8.5, 2.1),
      (65,313, 39,319, 162, .52, 7.1, 2.0),
      (66,317, 43,322, 161, .51, 5.9, 1.95),
      (67,321, 47,325, 160, .5, 4.6, 1.87),
      (67.8,325, 51.5,328, 159, .48, 3.5, 1.85),
      (68.4,329.2, 55,330.6, 158.5, .45, 2.4, 1.86),
      (68.2,332.2, 58.4,333.15, 158.1, .4, 1.52, 1.84),
      (67.65,334.2, 60.5,334.68, 157.9, .38,.81,1.78),
      (66.54,335.42,62.1,335.53,157.7,.34,.36,1.47),
      (65.58,336.0,63.36,336.04,157.6,.31,.12,.91)]
    rows=[a]
    for j,(zo,yo,zi,yi,xc,rake,cup,th) in enumerate(profile):
        def edge(u,back=False):
            z=zo+(zi-zo)*u+1.63*bell(j,9,3.1)*(1-u)+2.65*u*(1-smooth(1,7,j))+3.1*smooth(1,14,j)
            y=yo+(yi-yo)*u+5.85*u*(1-smooth(1,11,j))+2.55*sin(pi*u)*bell(j,4,4)+4.5*smooth(0,11,j)
            y-=3.58*smooth(3,13,j)
            z+=(2.12-3.16*u)*bell(j,3.1,3.6)
            d=xc-(z-(zo+zi)/2)*rake-cup*4*u*(1-u)
            taper=1-smooth(8,14,j)
            helix=(3.67*bell(u,.92,.065)+1.3*bell(u,.065,.076))*taper
            anti=(5.65*bell(u,.11+.033*j,.075)*bell(j,6.5,3.3)
                  +4.15*bell(u,.70-.021*j,.078)*bell(j,6,2.1))
            tragus=6.4*bell(u,.40,.10)*bell(j,3.1,1.48)
            # Echo the relief on the postauricular face. A slight extra offset
            # at the crest compensates for obliquity through the shell.
            echo=smooth(2,8,j)
            d+=((-th*.54+echo*(.82*anti+.26*helix)-.13*cup*sin(pi*u)*(1-echo))
                if back else th*.54+helix+anti+tragus)
            d+=s*.95*bell(j,10,5)+14.8*bell(j,4.65,4.2)*(1-.30*u)+2.5*bell(j,9,3.5)
            return V((d,y+.74*s*smooth(4,13,j),s*z))
        f=[edge(k/14) for k in range(15)]
        b=[edge(k/14,True) for k in range(15)]
        def fold(i):
            direction=-1 if i else 1
            return [f[i].lerp(b[i],u)+V((0,0,s*direction*min(1.32,th*.55)*sin(pi*u))) for u in [.22,.5,.78]]
        points=f+fold(-1)+b[::-1]+fold(0)[::-1]
        if j<2:
            points=[c.v[q].lerp(p,[.46,.81][j]) for p,q in zip(points,a)]
        rows.append(c.ring(points))
    def region(i,j):
        if 14<=i<=17 or i>=32 or i in (0,13): return ridge
        if 0<i<13:
            if 3<=i<=8 and 1<=j<=3: return name+'.Tragus'
            if 2<=i<=9 and 4<=j<=7: return name+'.Antihelix'
            return front
        return name
    c.grid(region,rows,[(32,3,4,2)])
    # The lateral skin turns inward along a short crescent. The lower
    # leaflet folds back under the upper one inside the helix envelope.
    a=loop(rows,32,3,4,2)
    rim=[[c.v[rows[j][i%36]] for i in range(32,37)] for j in range(3,6)]
    def at(u,v):
        pu,pv=2+2*u,1+v
        i,j=min(3,int(pu)),min(1,int(pv))
        line=lambda r:rim[r][i].lerp(rim[r][i+1],pu-i)
        return line(j).lerp(line(j+1),pv-j)
    for scale,low,high,dl,dh in [(.88,-.48,.67,.32,.17),(.80,.04,.34,.54,.27),
                                  (.71,.16,.245,.32,-.08),(.62,-.11,.143,-.48,-.48),
                                  (.45,-.20,.014,-.88,-.87)]:
        ring=[]
        for i,j in perimeter(0,0,4,2):
            u=(i-2)*.5*scale
            v=low+(high-low)*j/2+.11*u*u+.13*u
            p=at(u,v)
            p.z+=s*(dl+(dh-dl)*j/2)*(1-.58*u*u)
            ring.append(p)
        a=c.extend(pocket,a,ring)
    c.cap(pocket,a)
    c.cap(ridge,rows[-1],sum((c.v[k] for k in rows[-1]),V())/36+V((-.04,.19,0)))
    c.samples['ear'+side]=[(rows[j][k],rows[j][32-k]) for k in (2,7,11) for j in range(9,15)]

