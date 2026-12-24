"""Run on the saved .blend. Explode registered parts only in memory, never resave."""
import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from patches import *
from studio_setup import render

out=Path(bpy.data.filepath).parent
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
quick='preview' in args
selected=set(args)-{'preview'}
sc=bpy.context.scene
cam=sc.camera
bones,tissues,skin,eyes,studio=[bpy.data.collections.get(name) for name in
    ['01_Osteology_Guides','02_Anatomical_Tissues','03_Unified_Skin_Clay','04_Registered_Optics','05_Studio']]

def plate(group,shots,samples=24):
    use={k:v for k,v in shots.items() if not selected or group in selected or k in selected}
    if not use:return
    if quick:
        use={k:(*v[:4],v[4]//2,v[5]//2,*v[6:]) for k,v in use.items()}
    render(out,'test' if quick else 'cycles',use,4 if quick else samples)

def bounce(at,power):
    lamp=bpy.data.lights.new('Mobile reflector','AREA')
    lamp.shape='DISK'
    lamp.size=.155
    lamp.energy=power
    obj=bpy.data.objects.new(lamp.name,lamp)
    studio.objects.link(obj)
    obj.location=at
    obj.rotation_euler=(V((.115,.037,.036))-V(at)).to_track_quat('-Z','Y').to_euler()
    return obj

def body_shots():
    # Fit the projected silhouette without changing the rig or camera roll.
    vertices=np.array([v.co[:] for v in skin.objects[0].data.vertices])*1000
    shots={}
    for name,yaw,pitch in [('front',0,2),('front34',42,8),('left',90,1.2),('rear34',138,9),
                          ('back',180,2),('right34',-42,8),('right',-90,1.2),('dorsal',0,90)]:
        a,b=map(radians,(yaw,pitch))
        right=V((sin(a),0,-cos(a)))
        back=V((cos(a)*cos(b),sin(b),sin(a)*cos(b)))
        up=back.cross(right)
        basis=np.array([right,up,back])
        unit=vertices@basis.T
        center=((unit.min(axis=0)+unit.max(axis=0))*.5)@basis
        w,h=1260,1060
        span=1.115*max(np.ptp(unit[:,0]),np.ptp(unit[:,1])*w/h)
        shots[name]=(center,yaw,pitch,span,w,h)
    return shots

if not selected or selected.intersection({'body',*body_shots()}):
    floor=object_mesh('Ground • Y=0',[(-900,0,-900),(-900,0,900),(900,0,900),(900,0,-900)],
                  [(0,1,2,3)],studio,material('Plaster ground',(.43,.43,.43)))
    floor.is_shadow_catcher=True
    plate('body',body_shots(),18)
    floor.hide_render=True
# A far clip behind the neck excludes the posed tail from tight portraits.
cam.data.clip_end=1.646
plate('face',{
   'p631':((186,272,0),2,7,163,1040,978),
   'p630':((187,275,-2),-24,14,173,1040,978,-4),
   'v50':((189,288,1),-1,12,200,1040,978,-32),
   'v53':((189,288,4),-1,11,194,1040,978,-24),
   'v02':((181,278,0),-4,72,156,1040,978,-3),
   'v59':((202,265,0),12,-46,163,1040,978,-79),
   'v56':((193,270,0),-5,-23,177,1040,978,-21),
   'profile':((181,276,0),-90,0,165,1040,978)
},72)
plate('macro',{
   'socket':((215,271,25),3,4,42,1260,940),
   'oblique':((215,271,25),62,13,43,1260,940),
   'bridge':((212,274,0),-4,6,99,1260,940),
   'nose':((225,241,0),0,2,67,1260,940),
   'alar':((225,241,12),43,0,72,1260,940),
   'jaw':((222,229,0),-10,-30,69,1260,940),
   'pinna':((163,313,48),18,9,88,1260,940),
   'helix':((163,313,49),72,12,83,1260,940),
   'scapha':((161,313,48),42,58,81,1260,940)
},64)
cam.data.clip_end=1.537
cam.data.clip_start=1.435
plate('foot',{
   'wrist':((115,28,39.6),58,16,105,1260,940),
   'digits':((121,13,39.6),6,57,80,1260,940)
},24)
lamp=bounce((.21,-.083,.163),.40)
plate('foot',{'plantar':((120,10,39.6),0,-84,78,1260,940,0)},28)
lamp.hide_render=True
cam.data.clip_end=30
cam.data.clip_start=.001
skin.hide_render=True
eyes.hide_render=True
bones.hide_render=bones.hide_viewport=False
plate('layers',{'skeleton':((-31,202,0),75,10,594,1800,1370)},22)
cam.data.clip_end=1.599
for sub in list(bones.children): sub.hide_render=sub.name!='Feline Skull'
plate('layers',{'skull':((181,270,0),38,10,142,1310,975)},20)
cam.data.clip_end=30
for sub in list(bones.children): sub.hide_render=False
tissues.hide_render=tissues.hide_viewport=False
for o in list(tissues.all_objects):
    o.hide_render=o.get('layer')!='deep guide'
plate('layers',{'muscle':((-31,201,0),68,12,594,1800,1370)},22)
bones.hide_render=True
eyes.hide_render=False
for o in list(tissues.all_objects):
    o.hide_render=o.get('layer')=='deep guide'
plate('layers',{'musculature':((-28,199,0),75,9,605,1800,1370)},22)
# Preserve all boundaries. Bleed neighboring patches apart by moving whole
# objects. Fornices sit behind the eyes and are hidden for these projections.
for o in list(tissues.all_objects):
    n=o.name
    group=o.get('family')
    if o.hide_render:continue
    base=''.join(n.split(' • ')[0])
    s=1 if ('.L' in n or 'EyeL' in n or 'EarL' in n or base in ['FL','HL']) else -1
    shift=(0,0,0)
    if group=='Vault':shift=(-3,1,0)
    elif group=='Lid':
        if 'Fornix' in n: o.hide_render=True
        shift=(12,4 if 'Superior' in n else -2,4*s)
    elif group=='Bridge':shift=(16,1,0)
    elif group=='Ala':shift=(25,1,0)
    elif group=='Lip':shift=(15,-12,0)
    elif group=='Jaw':shift=(7,-20,0)
    elif group=='Cushion':shift=(12,-6,s*9)
    elif group in ['Fold','Pinna']:shift=(-6,12,10*s)
    elif group in ['Phalanx','Pad','Palm']:
        if 'Digit' in n:
            k=['II','III','IV','V'].index(n.split('Digit ')[1].split()[0])
            shift=(6,-7 if 'pad' in n else 0,(k-1.5)*3.8*s)
        elif group=='Pad':shift=(0,-7,0)
    else:o.hide_render=True
    o.location=V(shift)*.001
for o in list(eyes.all_objects):
    s=1 if 'EyeL' in o.name else -1
    o.location=V((8,0,s*4))*.001
cam.data.clip_end=1.62
plate('layers',{'explode':((188,276,0),27,6,218,1590,1410),
                'sections':((188,275,0),-69,5,215,1590,1410)},28)
for ob in list(tissues.all_objects):
    ob.hide_render=not ob.name.startswith('FL')
eyes.hide_render=True
lamp=bounce((.19,-.095,.124),.55)
plate('layers',{'beans':((125,7,39.6),32,-38,92,1310,975)},24)
tissues.hide_render=True
eyes.hide_render=False
lamp.hide_render=True
for ob in list(eyes.all_objects):
    ob.hide_render='EyeL' not in ob.name
    shift=0
    for part,dx in [('Sclera',-10),('Pupil',-1),('Iris',9),('Corneal',20),('Tear',28),('Caruncle',28)]:
        if part in ob.name: shift=dx
    ob.location=V((shift,0,.27*shift))*.001
plate('layers',{'optics':((216,270,26),76,12,75,1310,975)},32)
