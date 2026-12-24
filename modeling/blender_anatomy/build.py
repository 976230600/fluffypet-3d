"""Blender 5.3 background entrypoint. Run with -- <private output directory>."""
from pathlib import Path
import json,sys
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from patches import *
from portrait import portrait,PLATE,LIP,MOUTH
from axial import axial
from eyes import optics
from inspect_skin import check

args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]).resolve()
(out/'work').mkdir(exist_ok=True,parents=True)
(out/'renders_stageA').mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.length_unit='MILLIMETERS'
bpy.context.preferences.filepaths.save_version=0
bones=collect('01_Osteology_Guides')
tissues=collect('02_Anatomical_Tissues')
skin=collect('03_Unified_Skin_Clay')
eyes=collect('04_Registered_Optics')
studio=collect('05_Studio')
clay=material('Neutral • porcelain clay',(.49,.452,.396),.64)
oral=material('Inner labial clay',(.162,.132,.108))
lip=material('Lower lip margin',(.471,.429,.372))
nose=material('Nasal plate clay',(.469,.427,.369),.545)
c=Cage()
a=portrait(c)
axial(c,a)
# Draw the perineal sling and inner thigh down together so the caudal
# transition is continuous where it crosses the leg attachment window.
for pt in c.v:
    pt.y-=16.3*bell(pt.x,-110,40)*bell(pt.z,0,29)*bell(pt.y,135,39)
from detail import nose_detail,landmarks
nose_detail(c)
# Move the masseter envelope out below the arch with a long return to
# the neck. The inner orbital frame stays fixed in rig space.
for pt in c.v:
    x,y,z=pt
    az=abs(z)
    amount=smooth(124,148,x)*(1-smooth(200,224,x))*smooth(38,56,az)
    cheek=3.6*bell(y,261,21)+5.7*bell(y,238,16)
    pt.z+=(1 if z>0 else -1)*amount*cheek
    pt.x-=1.66*smooth(221,237,x)*(1-smooth(252,264,y))
# Redistribute poles over the masseter, shoulder insertion and tail root.
from collections import defaultdict
neighbors=defaultdict(set)
for f in c.f:
    for k,i in enumerate(f):
        neighbors[i].update((f[k-1],f[(k+1)%len(f)]))
def polish(p):
    x,y,z=p
    z=abs(z)
    ramus=smooth(16,31,z)*(1-smooth(249,259,y))*smooth(154,182,x)*smooth(205,225,y)
    tail=bell(x,-169,16)*bell(y,208,33)
    groin=bell(x,-111,31)*bell(y,126,20)*bell(z,0,19)
    shoulder=bell(y,144,48)*max(bell(x,92,62),bell(x,-93,58))
    lateral=abs(z-(39.6 if x>0 else 41.6))
    distal=x-(117 if x>0 else -103)
    paw=smooth(13.8,18.3,lateral)*smooth(0,6,distal)*(1-smooth(17,21,distal))*smooth(4,7,y)*(1-smooth(21,25,y))
    wrist=bell(distal,5.4,2.4)*smooth(12,17,y)*(1-smooth(21,25,y))
    nose=bell(x,233,5)*bell(y,252,2.4)*bell(z,0,13)
    return max(.25*nose,.56*ramus,.46*max(tail,shoulder),.74*paw,.47*wrist,.53*groin)
weights={k:polish(c.v[k]) for k in neighbors}
for _ in range(4):
    nexts={i:c.v[i].lerp(sum((c.v[k] for k in ns),V())/len(ns),weights[i])
           for i,ns in neighbors.items() if weights[i]>.002}
    for i,p in nexts.items(): c.v[i]=p
ob=object_mesh('Ruirui • continuous skin',c.v,c.f,skin,clay,1)
for m in (oral,lip,nose): ob.data.materials.append(m)
labels=list(dict.fromkeys(c.labels))
ob['tissues']=labels
ix=ob.data.attributes.new('tissue','INT','FACE')
for i,label in enumerate(c.labels):
    ix.data[i].value=labels.index(label)
    ob.data.polygons[i].material_index=1 if label==MOUTH and max(c.v[k].x for k in c.f[i])<224.0 else 2 if label==LIP else 3 if label==PLATE or label.startswith('Alar') else 0
apply_subdivision(ob)
for v in ob.data.vertices:
    if v.co.y<.00006: v.co.y=0
metrics=landmarks(c,ob,check(ob,out))
(out/'work'/'audit.json').write_text(json.dumps(metrics,indent=2))
optics(eyes,ob)
if 'fast' not in args:
    from layers import dissect
    from skeleton import skeleton
    dissect(c,tissues,ob)
    skeleton(bones)
bones.hide_viewport=bones.hide_render=tissues.hide_viewport=tissues.hide_render=True
metrics.update(blender=bpy.app.version_string,bones=len(bones.all_objects),
               surfaces=sum(o.get('layer')=='continuous surface' for o in tissues.all_objects),
               muscle_guides=sum(o.get('layer')=='deep guide' for o in tissues.all_objects),optics=len(eyes.all_objects))
if 'fast' not in args:
    if (metrics['non_manifold'] or metrics['non_manifold_vertices'] or metrics['winding_errors']
        or metrics['intersecting_triangle_pairs'] or metrics['signed_volume_L']<=0
        or metrics['components']!=1 or metrics['euler']!=2 or metrics['faces']!=metrics['quads']
        or any(metrics['paws_mm']) or len(metrics['pads_mm'])!=20 or any(metrics['pads_mm'].values())):
        raise RuntimeError('Geometry audit failed, keeping the last accepted file')
    (out/'measurements.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2),encoding='utf8')
import studio_setup
studio_setup.setup(studio)
bpy.context.view_layer.objects.active=ob
ob.select_set(True)
scene['axis_contract']='+X rostral, +Y dorsal, +Z L. Rest floor Y=0 m.'
scene['stage']='A2 / neutral anatomy / no binding or export'
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.region_3d.view_distance=.66
            view.region_3d.view_location=(.007,.198,0)
            view.region_3d.view_rotation=scene.camera.matrix_world.to_quaternion()
            view.clip_start=.0003
            view.overlay.show_overlays=False
            view.shading.color_type='MATERIAL'
            view.shading.show_cavity=True
            view.shading.cavity_type='WORLD'
bpy.ops.wm.save_as_mainfile(filepath=str(out/('work/draft.blend' if 'fast' in args else 'Ruirui_Anatomy.blend')))
if 'draft' in args:
    studio_setup.render(out,'draft')
