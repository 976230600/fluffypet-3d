"""Reload the packed artist file, check the deliverables and render three studio views."""
from pathlib import Path
import bpy,sys
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from studio_setup import view,device
target=Path(bpy.data.filepath).parent
mesh=bpy.data.objects['Ruirui • V9b']
curves=bpy.data.objects['Rest groom • 108000'].data
assert len(curves.curves)==108000
assert len(bpy.data.objects['Vibrissae • 32 + 6'].data.curves)==38
assert len(mesh.vertex_groups)==28
assert len(mesh.data.shape_keys.key_blocks)==3
assert all(k.value==0 for k in list(mesh.data.shape_keys.key_blocks)[1:])
images=[o for o in bpy.data.images if o.packed_file]
assert len(images)==3 and sorted([o.size[0] for o in images])==[1024,1024,2048]
print('Packed maps',[(o.name,o.size[0]) for o in images],flush=True)
scene=bpy.context.scene
device()
scene.cycles.samples=32
scene.render.film_transparent=False
scene.render.use_persistent_data=True
for name,params in [
    ('render',((-25,194,0),58,11,576,1536,1296)),
    ('face',((183,272,0),13,10,177,1440,1300)),
    ('paw',((119,25,39.6),32,23,99,1320,1030))]:
    view(*params)
    scene.camera.data.clip_end={'render':4,'face':1.64,'paw':1.546}[name]
    scene.render.filepath=str(target/('Blender-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
