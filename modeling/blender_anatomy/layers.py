"""Separate, registered surface subtools and independent deep muscle guides."""
from patches import *

def family(name):
    if name[:2] in ('FL','FR','HL','HR'):
        if 'pad' in name: return 'Pad'
        if 'Digit' in name: return 'Phalanx'
        if 'palm' in name: return 'Palm'
        if 'Achilles' in name: return 'Tendon'
        if 'femoris' in name or 'triceps' in name: return 'Flexor'
        return 'Extensor'
    for key,kind in [('Ear','Pinna'),('Tragus','Fold'),('Eye','Lid'),('Vibrissal','Cushion'),
                     ('Rhinarium •','Ala'),('Nasal','Bridge'),('Alar','Ala'),
                     ('Lower lip','Lip'),('Oral','Lip'),('Mandible','Jaw'),('Caudal','Tail'),
                     ('Trapezius','Scapula'),('Gluteal','Scapula'),('Oblique','Abdomen'),
                     ('Tissue_Cranium','Vault'),('Sterno','Neck')]:
        if key in name:
            if kind=='Pinna' and any(k in name for k in ['Helix','Antihelix','Tragus','Henry']):return 'Fold'
            return kind
    return 'Rib'

PALETTE={'Vault':'d59c79','Bridge':'f5ce86','Cushion':'d67758','Ala':'ab5842','Lip':'702f40','Jaw':'995465',
     'Pinna':'de8b7e','Fold':'b45c50','Lid':'508d94','Tail':'729b9c','Rib':'a0baba','Neck':'7697a4',
     'Scapula':'417887','Abdomen':'629289','Extensor':'bf7158','Flexor':'995569','Tendon':'e8c078',
     'Palm':'cc9c78','Pad':'a24848','Phalanx':'d88d74','Muscle':'904d48'}
def pigment(hexcode):
    return tuple((int(hexcode[i:i+2],16)/255)**2.18 for i in (0,2,4))

def dissect(c,col,skin):
    colors={k:material('Section • '+k,pigment(h)) for k,h in PALETTE.items()}
    names=list(skin['tissues'])
    root=collect('Head • facial planes',col)
    cushions=collect('Tissue_VibrissalPads_UpperLip',root)
    body=collect('Trunk • axial musculature',col)
    feet=collect('Tissue_Limbs_4ToePaws',col)
    sub={k:collect(k+' • appendicular',feet) for k in ['FL','FR','HL','HR']}
    e={s:collect('Ear '+s+' • cartilage',col) for s in 'LR'}
    eye={s:collect('Eye '+s+' • lids + fornix',col) for s in 'LR'}
    mesh=skin.data
    xyz=[v.co*1000 for v in mesh.vertices]
    patches=[[] for name in names]
    idx=mesh.attributes['tissue']
    for f in mesh.polygons:
        patches[idx.data[f.index].value].append(tuple(f.vertices))
    for k,(label,faces) in enumerate(zip(names,patches)):
        group=family(label)
        if label.startswith('Tissue_Ear'): owner=e[label[10]]
        elif label.startswith('Tissue_Eye'): owner=eye[label[10]]
        elif group=='Cushion': owner=cushions
        elif label[:2] in sub: owner=sub[label[:2]]
        elif group in ['Neck','Tail','Rib','Scapula','Abdomen']: owner=body
        else: owner=root
        ob=object_mesh(label,xyz,faces,owner,colors[group],0,False)
        ob['family']=group
        ob['patch']=k
        ob['layer']='continuous surface'
        ob['registration']='tissue (face index on unified skin)'
        ids=sorted({v for f in faces for v in f})
        vg=skin.vertex_groups.new(name=label)
        vg.add(ids,1,'REPLACE')
    deep=collect('Deep • paired muscle bellies',col)
    for s in (1,-1):
        suffix='.L' if s>0 else '.R'
        def belly(name,points):
            ob=sweep(name+suffix,[(x,y,s*z) for x,y,z,w,d in points],[(w,d) for x,y,z,w,d in points],
                     deep,colors['Muscle'],14,2)
            ob['layer']='deep guide'
        belly('Masseter',[(187,261,40,2,4),(179,254,44,7,13),(174,243,42,8,14),
                          (174,236,37,5,10),(172,231,34,2,5)])
        belly('Temporalis',[(150,298,17,3,6),(156,290,31,6,16),(161,280,40,6,19),
                            (167,267,41,4,13),(174,255,36,2,5)])
        belly('Sternocephalicus',[(147,251,34,4,5),(148,227,37,7,9),(140,202,39,8,11),
                                  (135,171,27,7,10),(127,151,12,4,6),(115,135,7,2,3)])
        belly('Trapezius cervicalis',[(124,248,18,3,3),(99,240,30,5,18),(76,227,46,6,25),
                                       (71,207,58,6,22),(86,197,60,3,5)])
        belly('Triceps brachii',[(82,213,44,2,4),(85,185,51,12,15),(81,156,50,15,18),(81,129,44,8,10),(85,119,41,3,4)])
        belly('Biceps femoris', [(-133,203,46,5,4),(-121,186,55,10,15),(-119,161,59,11,21),
                                  (-112,139,58,11,21),(-95,115,54,6,14),(-88,107,50,3,5)])
        belly('Vastus lateralis', [(-98,188,49,4,5),(-87,166,58,10,15),(-75,146,55,13,16),
                                   (-71,128,49,10,12),(-72,116,44,3,5)])
        belly('Gastrocnemius', [(-86,127,47,3,4),(-100,114,49,11,13),(-115,103,49,10,12),
                                (-129,91,44,5,6),(-140,77,43,2,3)])
