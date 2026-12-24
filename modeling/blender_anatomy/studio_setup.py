"""Meters in Blender. Camera descriptions and studio layout are in rig-space mm."""
from patches import *
from mathutils import Matrix
from pathlib import Path

DRAFT={
  'portrait':((183,274,0),0,12,171,760,680),
  'angle':((183,274,0),29,15,172,760,680),
  'side':((187,269,0),90,1,168,760,660),
  'physique':((-32,200,0),80,6,610,960,720),
  'legs':((116,22,39.6),39,29,82,620,560),
  'pads':((119,12,39.6),2,-83,75,620,560),
  'muzzle':((222,240,0),14,-8,79,720,550),
  'ear':((162,313,45),32,20,77,660,600),
  'eye':((213,271,25),16,3,42,740,560),
  'rear':((-32,200,0),138,17,610,980,750),
  'front':((1,189,0),15,5,390,720,810),
  'inner':((165,313,48),50,36,82,620,600),
  'top':((182,273,0),0,84,181,740,720)
}

def device():
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for mode in ('OPTIX','CUDA'):
        try:
            prefs.compute_device_type=mode
            prefs.refresh_devices()
            print([(d.type,d.name) for d in prefs.devices],flush=True)
            for dev in prefs.devices: dev.use=(dev.type==mode)
            if any(d.use for d in prefs.devices):
                bpy.context.scene.cycles.device='GPU'
                break
        except TypeError:
            pass

def setup(col):
    sc=bpy.context.scene
    sc.world=bpy.data.worlds.new('Studio • diffused skylight')
    sc.world.use_nodes=True
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.35,.4,.48,1)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.34
    sc.render.engine='CYCLES'
    sc.cycles.samples=24
    sc.cycles.use_denoising=True
    sc.cycles.denoiser='OPTIX'
    sc.cycles.max_bounces=7
    sc.cycles.transmission_bounces=6
    sc.cycles.diffuse_bounces=2
    sc.cycles.transparent_max_bounces=10
    sc.cycles.use_adaptive_sampling=True
    sc.cycles.adaptive_threshold=.017
    sc.render.resolution_percentage=100
    sc.render.film_transparent=True
    sc.render.image_settings.file_format='PNG'
    sc.render.image_settings.color_mode='RGBA'
    sc.render.image_settings.color_depth='8'
    sc.render.use_persistent_data=True
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    cam=bpy.data.cameras.new('Portrait orthographic')
    cam.type='ORTHO'
    cam.clip_start=.001
    cam.clip_end=30
    camobj=bpy.data.objects.new('Review camera',cam)
    col.objects.link(camobj)
    sc.camera=camobj
    for i,(pos,watts,diam,color) in enumerate([
      ((.61,.84,.47),11,.34,(1,.89,.77)),
      ((.26,.37,-.60),3.2,.49,(.72,.83,1)),
      ((-.48,.69,-.13),13,.35,(1,.96,.91)),
      ((.40,.06,.44),.75,.32,(.92,.93,1))]):
        lamp=bpy.data.lights.new('Softbox '+str(i+1),'AREA')
        lamp.energy=watts
        lamp.shape='DISK'
        lamp.size=diam
        lamp.color=color
        obj=bpy.data.objects.new(lamp.name,lamp)
        col.objects.link(obj)
        obj.location=pos
        obj.rotation_euler=(V((0,.2,0))-obj.location).to_track_quat('-Z','Y').to_euler()
    view(*DRAFT['physique'])

def view(target,yaw,pitch,span,w,h,roll=0):
    sc=bpy.context.scene
    cam=sc.camera
    a,b=radians(yaw),radians(pitch)
    back=V((cos(a)*cos(b),sin(b),sin(a)*cos(b)))
    right=V((sin(a),0,-cos(a)))
    up=back.cross(right)
    mat=Matrix([right,up,back]).transposed().to_4x4()@Matrix.Rotation(radians(roll),4,'Z')
    mat.translation=V(target)*.001+back*1.5
    cam.matrix_world=mat
    cam.data.ortho_scale=.001*span*max(1,h/w)
    sc.render.resolution_x=w
    sc.render.resolution_y=h
    bpy.context.view_layer.update()

def render(out,group,shots=None,samples=None):
    sc=bpy.context.scene
    device()
    sc.cycles.samples=samples or (5 if group=='draft' else 28)
    folder=Path(out)/'work'/group
    folder.mkdir(exist_ok=True,parents=True)
    for key,desc in (shots or DRAFT).items():
        view(*desc)
        sc.render.filepath=str(folder/(key+'.png'))
        bpy.ops.render.render(write_still=True)
