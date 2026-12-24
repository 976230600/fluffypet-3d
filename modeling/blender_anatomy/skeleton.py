"""Proportional osteology for the rest pose. This is a rigging guide, not CT data."""
from patches import *

def skeleton(col):
    bone=material('Bone • limestone',(.685,.598,.473))
    joint=material('Articular end • ivory',(.78,.714,.597))
    skull=collect('Feline Skull',col)
    axial=collect('Axial • vertebral column',col)
    ribs=collect('Thorax • ribs and sternum',col)
    girdle=collect('Pectoral + pelvic girdles',col)
    def part(parent,name,points,r,n=10,sub=1,mat=bone,pole=(0,0,1)):
        radii=r if isinstance(r,list) else [r]*len(points)
        return sweep(name,points,radii,parent,mat,n,sub,pole)
    def long(parent,name,a,b,r,pole=(0,0,1)):
        a,b=V(a),V(b)
        return part(parent,name,[a.lerp(b,t) for t in [0,.055,.14,.35,.68,.86,.945,1]],
                  [(r*x,r*y) for x,y in [(1.26,1.08),(1.48,1.36),(1.1,1),(.8,.71),(.76,.72),(1,.9),
                                        (1.4,1.2),(1.29,1.06)]],10,1,joint,pole)
    part(skull,'Cranium • occipital to frontal',
         [(131,273,0),(136,275,0),(145,277,0),(160,279,0),(176,282,0),(188,285,0),(201,285,0),(209,283,0)],
         [(9,9),(21,17),(30,26),(35,28),(33,25),(26,18),(16,10),(6,6)],24,2)
    part(skull,'Nasal bones',[(203,285,0),(210,278,0),(215,267,0),(219,260,0),(229,253,0)],
         [(8,5),(8,6),(7,4),(7,4),(6,3)],12)
    part(skull,'Maxilla',[(179,260,0),(194,257,0),(211,251,0),(220,243,0)],
         [(14,7),(24,11),(18,11),(15,4)],14)
    part(skull,'Premaxilla',[(212,248,0),(219,245,0),(226,241,0)],[(12,4),(13,6),(8,3)])
    part(skull,'Mandible • mental symphysis',[(211,230,-12),(215,229,-7),(216,229,0),(215,229,7),(211,230,12)],
         [(3,5),(4,5),(4,6),(4,5),(3,5)],pole=(1,0,0))
    for s in (1,-1):
        side='.L' if s>0 else '.R'
        def lateral(parent,name,pts,r,n=10,sub=1):
            return part(parent,name+side,[(x,y,s*z) for x,y,z in pts],r,n,sub)
        lateral(skull,'Zygomatic arch',[(149,267,29),(155,263,39),(172,260,48),(184,256,46),
               (196,254,40),(205,253,29),(212,253,14)],[3,4,3,3.5,5,5,4],12)
        lateral(skull,'Orbital rim',[(192-5*cos(a)+5*sin(a),271+17*sin(a),23.5+17*cos(a))
                for a in np.linspace(-.42,TAU-.44,25)],2.7)
        lateral(skull,'Zygomatic process of frontal',[(170,287,25),(180,289,31),(191,287,33),(192,283,36)],
                [(4,7),(4,6),(3,4),(3,3)])
        lateral(skull,'Alveolar process',[(190,250,18),(198,244,19),(209,242,16),(221,241,12)],
                [(4,7),(5,5),(5,4),(4,3)])
        lateral(skull,'Tympanic bulla',[(139,258,14),(143,252,18),(150,249,21),(156,251,22)],
                [(4,5),(8,8),(8,8),(5,4)],14)
        lateral(skull,'Maxillary canine',[(216,243,12),(218,239,12),(219,235,12),(218,231,12)],
                [2.4,2.7,1.6,.27])
        lateral(skull,'Mandible • condyle and ramus',[(154,260,30),(163,251,34),(168,242,34),
               (174,236,30),(191,234,24),(208,231,14),(214,229,9)],[(5,4),(6,11),(5,13),(4,10),(4,7),(3,5),(4,4)])
        lateral(skull,'Coronoid process',[(167,243,32),(169,254,35),(169,266,35),(165,272,33)],
               [(3,10),(3,7),(2,5),(1,3)])
        lateral(girdle,'Floating scapula',[(56,244,33),(60,238,37),(65,231,42),(82,211,49),
              (99,193,45),(107,182,39.6)],[(2,17),(3,24),(3,25),(3,18),(4,9),(5,6)],14,2)
        lateral(girdle,'Scapular spine',[(53,243,35),(62,232,47),(79,213,55),(99,191,52),(105,186,46)],
               [1.2,3.8,4,3,2])
        lateral(girdle,'Pelvis • iliac wing', [(-91,231,16),(-94,220,18),(-101,209,24),(-104,190,36),
            (-111,182,40),(-131,176,31),(-143,180,23)],[(3,10),(4,15),(4,13),(6,7),(7,7),(4,6),(4,5)])
        lateral(girdle,'Pubis + ischial arch',[(-105,184,39),(-110,175,24),(-116,173,1),(-140,174,12),(-141,180,24)],4)
        for f in (True,False):
            key=('Fore' if f else 'Hind')+side
            foot=collect(key,col)
            z=s*(39.6 if f else 41.6)
            def shaft(name,a,b,r):
                return long(foot,key+' • '+name,a,b,r)
            if f:
                shaft('Humerus',(107,182,z),(88,120,z),5.9)
                shaft('Radius',(92,119,z-2*s),(111,28,z-2*s),3.9)
                shaft('Ulna',(80,128,z+2*s),(106,29,z+2*s),3)
                shaft('Carpus',(109,31,z),(111,21,z),5.4)
            else:
                shaft('Femur',(-104,183,z),(-75,120,z),6.9)
                shaft('Tibia',(-75,120,z-2*s),(-131,72,z-2*s),5)
                shaft('Fibula',(-81,119,z+5*s),(-134,73,z+4*s),2.6)
                shaft('Calcaneus',(-142,82,z),(-130,70,z),4.35)
                shaft('Tarsus',(-131,73,z),(-125,62,z),5.4)
            x=117 if f else -103
            for k,digit in enumerate(['II','III','IV','V']):
                u=(k-1.5)*9.72*s
                p=V((111,23,z+.39*u)) if f else V((-125,62,z+.40*u))
                q=V((x+4,11,z+.88*u))
                shaft(('Metacarpal ' if f else 'Metatarsal ')+digit,p,q,1.58)
                for n,(dx,h) in enumerate([(11,13),(17,11),(22 if k in (1,2) else 19.7,7.2)]):
                    b=V((x+dx,h,z+u*(1+.03*n)))
                    shaft('Digit '+digit+' • P'+str(n+1),q,b,1.48 if n<2 else 1.15)
                    q=b
    # Atlas → sacrum → tail. Resample each run by distance along the centreline.
    runs=[('Cervical',7,[(141,267,0),(134,248,0),(113,230,0),(94,225,0)],7.4),
          ('Thoracic',13,[(94,225,0),(59,228,0),(22,231,0),(-22,236,0)],6.1),
          ('Lumbar',7,[(-22,236,0),(-52,241,0),(-78,242,0),(-105,232,0)],6.8),
          ('Sacral',3,[(-105,232,0),(-125,225,0),(-145,215,0)],5.5),
          ('Caudal',23,[(-145,215,0),(-157,214,0),(-204,217,0),(-249,235,0),(-282,270,0),
               (-290,316,0),(-278,364,0),(-244,398,0)],4.5)]
    for name,n,path,r0 in runs:
        path=np.array(path)
        d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
        pts=[V([np.interp(t,d,v) for v in path.T]) for t in np.linspace(0,d[-1],n+1)]
        group=collect(name,axial)
        for i,(a,b) in enumerate(zip(pts,pts[1:])):
            tag=name+' '+str(i+1).zfill(2)
            r=r0*(1-.61*i/n) if name=='Caudal' else r0
            long(group,tag,a,b,r)
            center=a.lerp(b,.5)
            if name!='Caudal':
                peak=17 if name=='Thoracic' else 12
                part(group,tag+' • spinous process',[center,center+V((-3,.5*peak,0)),center+V((-5,peak,0))],[3,2.5,1.45],7)
                part(group,tag+' • transverse processes',[center+V((0,0,z*r)) for z in (-2.3,0,2.3)],[2,4,2],8)
            if name=='Thoracic':
                for s in (1,-1):
                    x,y,_=center
                    w=42+17*sin((i+1)*pi/15)
                    lateral_ct=[(x,y,3),(x-2,y+4,w*.43),(x-6,y-5,w*.78),
                                (x-10,y-29,w),(x-10,y-55,w*.98),(x-7,y-77,w*.72),
                                (x+8+2.8*max(i-6,0),136+2.3*max(0,i-6),6+2.6*max(0,i-7))]
                    part(ribs,'Rib '+str(i+1).zfill(2)+('.L' if s>0 else '.R'),
                         [(a,h,s*z) for a,h,z in lateral_ct],[2.2,2.2,1.96,1.83,1.84,1.62,1.5],8,2)
    part(ribs,'Sternum',[(115,147,0),(98,138,0),(55,132,0),(17,136,0),(-3,144,0)],[(5,4),(7,5),(8,4),(6,3),(2,2)])
