"""Hand-set sagittal profiles. X is depth, Y is height, and signed Z is breadth."""
from patches import *
from eyes import socket
from auricle import pinna

HEAD='Tissue_Cranium_Brow_Cheeks'
JAW='Tissue_Mandible_LowerLip_OralPocket'
NOSE='Tissue_NasalBridge_Rhinarium'
PLATE='Rhinarium • leather'
MOUTH='Oral vestibule • labial return'
LIP='Lower lip • asymmetric vermilion'
PAD='Tissue_VibrissalPads_UpperLip'
NECK='Sternocephalicus • nuchal collar'

# Face stations from mentum through the rolled labial margin to the hairline.
# y, x at midline / whisker root / infraorbital / malar / lateral, side height, width
PLANES=[
 (219.9,207,205,200,192,184,233, .73),
 (220.9,215,213,205,194,185,235, .76),
 (223.4,221,219,209,195,186,237, .79),
 (226.45,223.5,220,211,197,187,239, .83),
 (228.1,222,219,212,198,187,241, .86),
 (229.1,223.4,220.6,213,199,188,243,.88),
 (230.2,222,220,213,199,188,245,.90),
 (230.6,216,214,210,199,188,247,.92),
 (231.0,215,213,210,199,188,249,.94),
 (231.5,220,222,213,200,188,250.5,.95),
 (232.0,225,228.3,217,201,189,252,.96),
 (233.7,229,232,221,202,189,253.5,.97),
 (241.8,232.7,234,222,204,190,255,.98),
 (245.2,235,233,219,205,191,256.7,.99),
 (248.4,236,230,216,206,192,258.4,1),
 (251.2,234,226,214,206,192,260.2,1),
 (254.2,231,222,213,204,192,262,1),
 (258.2,227,218,211,203,192,265,1),
 (262,224,216,209,201,191,268,1),
 (266,221,215,209,201,190,271,1),
 (270.5,219,215,210,202,189,274,1),
 (275,218,216,212,203,189,277,1),
 (279,218,217,213,204,188,280,1),
 (284,219,218,214,205,187,283,1),
 (288.5,218,217,213,204,186,286,1),
 (294,215,214,210,201,185,289,.97),
 (299,210,209,205,198,183,292,.94),
 (303,204,203,200,193,181,294,.88),
 (307,197,196,194,189,179,296,.82)]
KNOT=[0,1.25,3.5,6.3,9.5,13,17.5,22.7,28,33,38,43,47]

# Chin → lip return → whisker cushion. Only the inner few millimetres
# turn back into the oral vestibule. The sides form smooth convex columns.
# X along the sagittal meridian, on pad, outside pad, on mandibular angle.
LOWER=[
    (209,207,203,199), (219,216,211,203), (224,222,217,206),
    (225.8,224,219.8,209), (225.3,224.9,221.4,210.5), (226.2,225.8,222.4,211.6),
    (225.6,226.4,223.3,212.5), (221.5,227.1,224.2,213.4),
    (221.6,227.94,225.1,214.2), (225.7,229.56,225.5,215.1),
    (227.2,230.55,227.6,216.3), (230.1,232.95,229.2,218.2)]
CENTER_Y=[218.65,219.45,222.55,226.9,230.0,231.53,232.055,232.43,233.0,233.36,233.92,236.25]
PAD_Y=[219.55,220.45,223.35,226.45,227.63,228.45,229.15,229.91,230.67,231.5,232.8,235.22]

def face_point(i,j):
    y,xc,xm,xq,xh,xs,edge,scale=PLANES[j]
    s=1 if i>=0 else -1
    u=KNOT[abs(i)]
    z=u*scale
    if j<12:
        core,pad,outer,jaw=LOWER[j]
        # The medial ends of the labial rims overlap at slightly different heights.
        p=smooth(3.6,11.4,u)
        e=smooth(2.35,7.75,u)
        y=CENTER_Y[j]*(1-p)+PAD_Y[j]*p
        y+=s*(.72*bell(u,3.85,3.9)*bell(j,7.25,3.85)+.21*bell(u,10,6)*bell(j,7.25,3))
        y+=2.36*smooth(12,26,u)*(1-smooth(24,48,u))
        y+=(edge-2.3-y)*smooth(21,50,u)
        x=np.interp(u,[0,7.75,11,17.5,23,28,34,39,43,47],
                    [core,pad,pad,outer,.47*outer+.53*jaw,jaw,.58*jaw+.42*xh,xh,.5*(xh+xs),xs])
        if u<7.75:
            x=core*(1-e)+pad*e
        x+=.27*bell(j,6,2.5)*bell(u,2,3)
        x+=2.06*bell(u,7,13)*bell(j,2.3,2.1)
        x-=1.16*bell(u,12,6.8)*bell(j,5.2,1.65)
        x+=1.43*bell(u,12,7.5)*bell(j,10,1.93)
        if j>=9:
            x-=1.15*bell(u,0,1.12)*smooth(8,10,j)
            x+=.47*s*bell(u,12,8)*smooth(8,11,j)
    else:
        x=np.interp(u,[0,3.5,10.5,16,25,33,38,43,47],
                    [xc,xc*.35+xm*.65,xm,xm*.80+.20*xq,xq,.43*xq+.57*xh,xh,.52*xs+.48*xh,xs])
        y+=(edge-y)*smooth(26,51,u)
        if j<16:
            x+=2.65*bell(u,16,8)*bell(j,12,2.1)+.42*s*bell(u,14,8)*bell(j,12,2)
            x-=1.55*bell(u,0,1.4)*bell(j,12,1.6)
    if j>=16:
        x+=2.1*bell(j,23,1.6)*bell(u,24,14)-2.2*bell(j,21,2.3)*bell(u,44,6)
        x+=1.0*bell(j,18,2.5)*bell(u,39,7)
        x+=1.15*bell(j,23.65,1.35)*bell(u,30,19)
        x+=4.6*bell(j,26.4,2.24)*bell(u,0,34)
        y+=1.5*bell(j,27.8,1.65)*bell(u,0,32)
    x+=3.2*bell(j,19.3,4.5)*bell(u,0,26)+2.4*bell(j,15,2)*bell(u,27,13)
    if j<16:
        x+=3.25*bell(u,35,10)*bell(j,11,4.75)+2.7*bell(u,31,10)*bell(j,6,3.5)
        z+=3.45*bell(u,34,15)*bell(j,5,6)
        y-=1.5*bell(u,28,12)*bell(j,6,5)
    return (x,y,s*z)

def leather(c,rows):
    # A triangular plate with paired alar returns, nasal sill and septal notch.
    hole=loop(rows,7,12,10,4)
    def point(i,j):
        s=1 if i>=0 else -1
        u=abs(i)/5
        hw=[2.24,5.42,8.85,10.05,8.26][j]
        y=[243.32,245.14,247.46,249.97,253.15][j]+[1.36,1.28,1,.13,-1.62][j]*u*u
        y-=.41*bell(u,0,.24)*bell(j,4,.45)
        x=[236.9,238.13,238.95,238.41,235.85][j]-[.39,.76,1.30,2.51,3.54][j]*u*u
        x-=.43*bell(u,0,.14)*(1-smooth(0,3,j))
        return (x,y,s*hw*u)
    plate=[c.ring(point(i,j) for i in range(-5,6)) for j in range(5)]
    outer=loop(plate,0,0,10,4)
    rim=c.extend(NOSE,hole,[c.v[u].lerp(c.v[v],.48)+V((.26,0,0)) for u,v in zip(hole,outer)])
    c.link(NOSE,rim,outer)
    c.grid(PLATE,plate,[(1,1,3,2),(6,1,3,2)],False)
    for s in [-1,1]:
        nares='Alar wing + nasal vestibule.'+('L' if s>0 else 'R')
        a=[plate[j][5+s*i] for i,j in perimeter(1,1,3,2)]
        # Bottom → lateral cleft → alar arch → medial bulb.
        curve=[(2.32,245.98),(3.28,245.83),(4.04,246.36),(4.65,247.63),(6.8,248.7),
               (7.46,249.56),(5.01,248.98),(3.62,249.37),(2.23,248.76),(1.91,247.33)]
        for k,dx,dy in [(1.05,.50,.0),(.88,.69,.0),(.74,.20,0),(.69,-1.6,-.1),(.58,-3.45,-.35),(.37,-4.1,-.5)]:
            arr=[]
            for z,y in curve:
                zz=3.91+(z-3.91)*k
                yy=247.78+(y-247.78)*k+dy
                arr.append((238.34-.033*zz*zz+dx,yy,s*zz))
            a=c.extend(nares,a,arr)
        c.cap(nares,a)
    c.samples['septum']=plate[2][5]

def portrait(c):
    rows=[c.ring(face_point(i,j) for i in range(-12,13)) for j in range(29)]
    def names(i,j):
        u=abs(i-11.5)
        if u<=9:
            if j<4: return JAW
            if j<6: return LIP if j==5 and u<3 else JAW
            if j<9: return MOUTH if u<3 else JAW
            if j<15: return PAD+('.L' if i>=12 else '.R')
        if u<3 and j<23: return NOSE
        return HEAD
    c.grid(names,rows,[(7,12,10,4),(15,16,8,8),(1,16,8,8)],False)
    c.samples['mouth_corners']=[rows[7][i] for i in (9,15)]
    c.samples['labial_rims']=[(rows[6][i],rows[9][i]) for i in range(10,15)]
    leather(c,rows)
    for s in (1,-1):
        socket(c,[rows[j][12+s*i] for i,j in perimeter(3,16,8,8)],s)
    a=roll(loop(rows,0,0,24,28),12)
    shell=[a]
    # Throat / nape / arch width. Separate throat and occipital X stations
    # let the neck turn under the chin without a hard transverse seam.
    sections=[
        (199,220.5,189,311,54.7,181),(191,220.5,179,314,58.5,173),
        (183,221,169,315,60.7,164),(177,222,158,314,61.1,156),
        (173,221.8,147,311,59.4,149),(171,218,137,305,56.7,144),
        (170,212,129,296,54.5,141),(168,206,123,284,53.8,139),
        (165,197,115,271,55.3,134),(159,185,107,263,58,129)]
    for j,(bx,by,tx,ty,w,mx) in enumerate(sections):
        def vertex(i):
            t=TAU*i/104
            f=(1-cos(t))/2
            x=mx+max(cos(t),0)*(bx-mx)+max(-cos(t),0)*(tx-mx)
            y=by+(ty-by)*f
            z=w*sin(t)*(1+.038*cos(t))
            # Masseter shelf and groove behind the temporal line.
            z*=1+.027*bell(f,.275,.19)*bell(j,2,2.4)-.042*bell(f,.69,.105)*bell(j,2,2.35)
            y+=1.25*bell(f,.75,.1)*bell(j,2,1.3)
            p=V((x,y,z))
            if j<3:
                v=c.v[a[i]]
                p.x=min(v.x-(j+1)*2,p.x)
                p.y=v.y+(p.y-v.y)*[.36,.73,.95][j]
                p.z=v.z+(p.z-v.z)*[.48,.8,.98][j]
            return p
        shell.append(c.ring(vertex(i) for i in range(104)))
    c.grid(lambda i,j:HEAD if j<8 else NECK,shell,[(30,1,14,4),(60,1,14,4)])
    for s in (1,-1):
        earloop=[shell[j][(s*i)%104] for i,j in perimeter(30,1,14,4)]
        pinna(c,earloop,s)
    c.samples['head']=sum(shell[1:8],[])
    c.samples['occipital']=shell[7][52]
    return shell[-1]
