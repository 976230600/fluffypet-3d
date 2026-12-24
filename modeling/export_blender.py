"""Build the editable Ruirui studio from the same bind data as the web model.

Run with Blender 4.3's standalone bpy and NumPy, for example
    python export_blender.py Dango.npz Ruirui.blend
All colours, UV maps, lighting and textures are included in the saved project.
"""
import argparse
import json
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, Matrix
import numpy as np


def blender_coordinates(p):
    """Y-up, nose +X, left +Z to Blender Z-up, facing the front view."""
    return np.asarray(p)[..., [2, 0, 1]] * np.array([-1., -1., 1.])


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0., 1.)
    return t * t * (3. - 2. * t)


def linear(rgb):
    c = np.asarray(rgb, dtype=np.float32) / 255.
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def blend(a, b, amount):
    return a + (b - a) * np.asarray(amount)[..., None]


def load_source(path):
    with np.load(path, allow_pickle=False) as f:
        points = f['points'].astype(np.float64)
        tri = f['tri'].astype(np.int32)
        bones = f['bones'].astype(np.int32)
        weights = f['weights'].astype(np.float64)
        rig = json.loads(f['rig'].item())
        face = json.loads(f['face'].item())
        face['pigment']=f['pigment'].astype(float)
        for name in f.files:
            if name.startswith('Eye') or name in ('lids','uv','blink','smile'):
                face[name]=f[name]
        face['folder']=path.parent
        grain, params = f['grain'], f['params']
    if (points.shape[1:] != (3,) or tri.shape[1:] != (3,) or
            bones.shape != (len(points), 4) or weights.shape != bones.shape):
        raise ValueError('Invalid vertex, index or skinning array shape')
    if not np.isfinite(points).all() or not np.isfinite(weights).all():
        raise ValueError('Invalid coordinate or weight')
    if tri.min() < 0 or tri.max() >= len(points) or bones.min() < 0 or bones.max() >= 28:
        raise ValueError('Invalid triangle or joint index')
    if weights.min() < 0 or np.abs(weights.sum(axis=1) - 1).max() > 1e-4:
        raise ValueError('Weights must be nonnegative and sum to one')
    a, b, c = points[tri].transpose(1, 0, 2)
    volume = np.einsum('ij,ij->', a, np.cross(b, c)) / 6.
    if volume < 0:
        tri = tri[:, [0, 2, 1]]
    return points, tri, bones, weights, rig, face, grain, params


def create_object(collection, name, data):
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    return obj


def make_rig(collection, points, joints, weights, rig, face):
    # Preserve the web joint indices as explicit metadata and vertex group order.
    specs = {}
    def bone(index, name, start, end, parent, group):
        specs[index] = (name, np.array(start), np.array(end), parent, group)

    bone(0, 'Pelvis', rig['pelvis'], rig['spine'], None, 'Body')
    bone(1, 'Spine', rig['spine'], rig['chest'], 0, 'Body')
    bone(2, 'Chest', rig['chest'], rig['neck'], 1, 'Body')
    bone(3, 'Neck', rig['neck'], rig['head'], 2, 'Body')
    bone(4, 'Head', rig['head'], face['nose'], 3, 'Face')
    jaw_tip = np.array(face['nose']) - [.003, .014, 0]
    bone(5, 'Jaw', rig['jaw'], jaw_tip, 4, 'Face')
    for i, suffix in enumerate(('L', 'R')):
        base = np.array(rig['ear' + suffix])
        ear = points[(weights * (joints == 6 + i)).sum(axis=1) > .35]
        tip = (ear[ear[:, 1] >= ear[:, 1].max() - .004].mean(axis=0) if len(ear)
               else base + [0, .032, .011 if i == 0 else -.011])
        bone(6+i, 'Ear.' + suffix, base, tip, 4, 'Face')
    for i, (a, b) in enumerate(zip(rig['tail'], rig['tail'][1:])):
        bone(8+i, f'Tail.{i+1:02}', a, b, 7+i if i else 0, 'Tail')
    for i, key in enumerate(('fl', 'fr', 'hl', 'hr')):
        side = '.L' if i % 2 == 0 else '.R'
        start, mid, ankle, paw = np.array(rig[key])
        front = i < 2
        n = 14 + i * 3
        group = 'Forelegs' if front else 'Hindlegs'
        bone(n, ('Upper arm' if front else 'Thigh') + side, start, mid, 2 if front else 0, group)
        bone(n+1, ('Forearm' if front else 'Shin') + side, mid, ankle, n, group)
        if not front:
            bone(24+i, 'Hock' + side, ankle, paw, n+1, group)
        bone(n+2, ('Front paw' if front else 'Back paw') + side, ankle if front else paw,
             paw + [.016, 0, 0], n+1 if front else 24+i, group)

    data = bpy.data.armatures.new('Ruirui | 28 joints')
    obj = create_object(collection, 'Ruirui | Rig', data)
    data.display_type = 'STICK'
    obj.show_in_front = True
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    edit = {}
    for i, (name, start, end, parent, group) in specs.items():
        b = data.edit_bones.new(name)
        b.head = blender_coordinates(start)
        b.tail = blender_coordinates(end)
        if b.length < 1e-5:
            raise ValueError(f'Zero length bone {name}')
        # Local Z is the flexion axis for limbs. Keep the same roll down a chain.
        axis = Vector((1, 0, 0))
        if abs((b.tail - b.head).normalized().dot(axis)) > .96:
            axis = Vector((0, 0, 1))
        b.align_roll(axis)
        if parent is not None:
            b.parent = edit[parent]
            b.use_connect = (b.parent.tail - b.head).length < 1e-6
        edit[i] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    groups = {label: data.collections.new(label) for label in ('Body', 'Face', 'Forelegs', 'Hindlegs', 'Tail')}
    for i, (name, _, _, _, group) in specs.items():
        b = data.bones[name]
        b['web_index'] = i
        groups[group].assign(b)
        b.color.palette = {'Body': 'THEME04', 'Face': 'THEME09', 'Forelegs': 'THEME03',
                           'Hindlegs': 'THEME02', 'Tail': 'THEME06'}[group]
    obj.select_set(False)
    return obj, [specs[i][0] for i in range(28)]


def bind_surface(collection, armature, names, points, tri, joints, weights):
    mesh = bpy.data.meshes.new('Ruirui | Sculpt')
    mesh.from_pydata(blender_coordinates(points).tolist(), [], tri.tolist())
    mesh.update()
    if mesh.validate(verbose=True):
        raise ValueError('Mesh needed repairs. Check source geometry before binding.')
    obj = create_object(collection, 'Ruirui | Adult Silver tabby', mesh)
    obj.parent = armature
    for name in names:
        obj.vertex_groups.new(name=name)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.index_update()
    deform = bm.verts.layers.deform.verify()
    for v in bm.verts:
        group = v[deform]
        for joint, w in zip(joints[v.index], weights[v.index]):
            if w > 0:
                key = int(joint)
                group[key] = group.get(key, 0.) + float(w)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    mesh.update()
    modifier = obj.modifiers.new('Ruirui | Deform', 'ARMATURE')
    modifier.object = armature
    modifier.use_vertex_groups = True
    modifier.use_bone_envelopes = False
    modifier.use_deform_preserve_volume = False
    return obj


def paint_face(mesh, p, rig, face):
    """Pack a front projection into the file so editing the UV or posing both work."""
    size = 1024
    hy = rig['head'][1]
    width = .158
    y, z = np.meshgrid(((np.arange(size)+.5)/size-.5)*width+hy,
                       (.5-(np.arange(size)+.5)/size)*width, indexing='ij')
    # Reuse the fitted follicles and the planum profile from dangoMuzzle.
    w=np.abs(z)*1000
    dy=(y-face['nose'][1])*1000
    def rim(a,b,r):
        return np.maximum(a,b)+.25*np.maximum(0,r-np.abs(a-b))**2/r
    w=w/.955
    dy=dy/.912
    roof=dy-3.78+.018*w*w+.27*np.exp(-.34*w*w)
    wing=w-7.2+.074*(dy-.83)**2
    bottom=-dy-4.92+.38*w+.049*w*w+.31*np.exp(-.8*(w-3)**2)
    border=rim(rim(roof,wing,1.55),bottom,1.84)
    bridge=smooth(.4,3.4,dy)
    rose=1-smooth(-.29-.11*bridge,.76+.41*bridge,border)
    delta=w-4.46
    alar=dy+.32-.48*delta+.125*delta*delta
    nostril=np.hypot(delta*.456,alar*(.945+.18*delta))
    nose=linear((126,84,73))*(.79+.29*smooth(-3.9,3.4,dy))[...,None]
    nose*= (1-.49*np.exp(-3.8*w*w)*(1-smooth(-3,.5,dy)))[...,None]
    nose=blend(nose,np.array([.022,.015,.014]),(1.-.18*bridge)*smooth(-1.72,-.34,border))
    nose=blend(nose,np.array([.013,.009,.008]),1-smooth(.45,1.38,nostril))
    nose*=np.random.default_rng(79).uniform(.93,1.07,size=(*dy.shape,1))
    w=w*.955
    dy=dy*.912
    lip=dy+13.45+1.22*(1-np.exp(-w*w/27))+.32*smooth(7.,18.,w)
    lip-=.80*np.tanh(1000*z/4.35)*(1-smooth(13.,24.,w))
    half=.98*(1-smooth(1.35,9.1,np.abs(1000*z-1.4)))
    fringe=.51-.12*smooth(.05,1.,half)
    aperture=(1-smooth(half-fringe,half+fringe,np.abs(lip)))*smooth(.015,.61,half)
    tail=1-smooth(8.,18.,w)
    seam=np.exp(-2.16*w*w)*smooth(-14.,-12.86,dy)*(1-smooth(-5,-3,dy))
    lips=np.exp(-1.85*lip*lip)*tail
    shadow=.48*np.exp(-.129*(lip+1)**2)*tail+.062*np.exp(-.023*(dy+19)**2-.0031*w*w)
    pores=np.zeros_like(w)
    for side,key in [(1,'follicles'),(-1,'folliclesR')]:
        for i,(_,fy,fz) in enumerate(face[key]):
            dz=z*1000*side-1000*abs(fz)
            pores=np.maximum(pores,(.75+.25*np.cos(5*i))*np.exp(-.49*dz**2-2.33*(y*1000-fy*1000-.139*dz)**2))
    muzzle=blend(np.array([.062,.039,.033]),nose,rose)
    mouth=np.maximum.reduce([rose, .376*pores,.69*lips,.66*seam,shadow,(.23-.085*bridge)*np.exp(-.53*border**2)])
    # Keep the exponentially small tails of the muzzle mask off the
    # forehead, including when Blender converts packed float pixels.
    mouth *= 1-smooth(8.,11.,dy)
    muzzle=blend(muzzle,blend(np.array([.027,.016,.017]),np.array([.16,.061,.067]),.56*np.exp(-20*(lip+.72*half)**2)),aperture)
    alpha=np.maximum(mouth,aperture)
    alpha[alpha<1.e-6]=0.
    pixels = np.concatenate([muzzle,alpha[...,None]],axis=-1)
    image = bpy.data.images.new('Ruirui | Muzzle paint', size, size, alpha=True, float_buffer=True)
    image.colorspace_settings.name = 'Linear Rec.709'
    image.alpha_mode = 'STRAIGHT'
    image.pixels.foreach_set(pixels.astype('f').ravel())
    image.update()
    image.pack()
    uv = np.column_stack([.5-p[:,2]/width,.5+(p[:,1]-hy)/width])
    loops = np.empty(len(mesh.loops),dtype=np.int32)
    mesh.loops.foreach_get('vertex_index',loops)
    chart = mesh.uv_layers.new(name='Face projection')
    chart.data.foreach_set('uv',uv[loops].astype('f').ravel())
    # Clip the projection before it wraps around the sides or back of the head.
    start = min(face['eyeL'][0], face['eyeR'][0])
    gate = smooth(start-.027,start-.013,p[:,0])
    mask = mesh.attributes.new('Face mask','FLOAT','POINT')
    mask.data.foreach_set('value',gate.astype('f'))
    return image


def calico_material(obj, points, bones, weights, rig, face, params):
    mesh = obj.data
    color = mesh.color_attributes.new(name='Silver tabby', type='FLOAT_COLOR', domain='POINT')
    # Keep a colour guide for the curve roots and the sole material.
    base = face['pigment'].copy()
    # Use the same geodesically attached sole mask as the web shader.
    density=np.where(points[:,1]<.009,params[:,3],0.)
    pad=smooth(.12,.36,density)
    leather=blend(linear((32,29,30)),linear((54,48,48)),smooth(.1,.93,density))
    base=blend(base,leather,pad)
    skin=mesh.attributes.new('Paw leather','FLOAT','POINT')
    skin.data.foreach_set('value',density.astype('f'))
    color=mesh.color_attributes['Silver tabby']
    color.data.foreach_set('color',np.column_stack([base,np.ones(len(points))]).astype('f').ravel())
    paint = paint_face(mesh,points,rig,face)
    mat = bpy.data.materials.new('Ruirui | Silver and cream')
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()

    def new(shader, label, x, y):
        node = tree.nodes.new('ShaderNode' + shader)
        node.label = label
        node.location = x, y
        return node

    def link(a, out, b, inp):
        tree.links.new(a.outputs[out], b.inputs[inp])

    uv = new('UVMap','Face projection', -1120,550)
    uv.uv_map = 'Face projection'
    image = new('TexImage','Eyes and muzzle',-880,560)
    image.image = paint
    image.extension = 'CLIP'
    link(uv,'UV',image,'Vector')
    mask = new('Attribute','Facial surface',-830,219)
    mask.attribute_name = 'Face mask'
    clip = new('Math','Face coverage',-500,494)
    clip.operation = 'MULTIPLY'
    link(image,'Alpha',clip,0)
    link(mask,'Fac',clip,1)
    col = new('VertexColor','Editable coat paint',-840,-56)
    col.layer_name = 'Silver tabby'
    coords = new('TexCoord','Rest space',-1300,-354)
    stretch = new('VectorMath','Grain direction',-1080,-351)
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (1.4,.59,1.15)
    link(coords,'Generated',stretch,0)
    grain = new('TexNoise','Down',-849,-305)
    grain.inputs['Scale'].default_value = 292.
    grain.inputs['Detail'].default_value = 2.2
    grain.inputs['Roughness'].default_value = .62
    link(stretch,0,grain,'Vector')
    pigment = new('MixRGB','Fibre variation',-481,-74)
    pigment.blend_type = 'OVERLAY'
    pigment.inputs['Fac'].default_value = .52
    chart=mesh.uv_layers.new(name='Silver coat')
    coords2=face['uv'].copy()
    coords2[:,:,1]=1-coords2[:,:,1]
    chart.data.foreach_set('uv',coords2.astype('f').ravel())
    atlas=new('UVMap','Mirrored atlas',-1600,90)
    atlas.uv_map=chart.name
    maps=[]
    for j,name in enumerate(('silver','grain','rough')):
        tex=new('TexImage',name,-1250,-750*j)
        tex.image=bpy.data.images.load(str(face['folder']/(name+'.jpg')))
        if j:tex.image.colorspace_settings.name='Non-Color'
        tex.image.pack()
        link(atlas,'UV',tex,'Vector')
        maps.append(tex)
    # Sub-pixel islands in the webbing between the toes can sample
    # dark neighbours. Use the same white fur as the surrounding paw.
    web=mesh.attributes.new('Toe web','FLOAT','POINT')
    web.data.foreach_set('value',(1-smooth(.005,.012,points[:,1])).astype('f'))
    sock=new('Attribute','Clean webbing',-1220,366)
    sock.attribute_name='Toe web'
    white=new('MixRGB','Silver toe fur',-836,135)
    white.inputs[2].default_value=(.82,.84,.86,1)
    link(sock,'Fac',white,0)
    link(maps[0],'Color',white,1)
    link(white,0,pigment,1)
    link(grain,'Fac',pigment,2)
    mix = new('MixRGB','Coat and expression',-124,405)
    link(clip,0,mix,'Fac')
    link(pigment,'Color',mix,1)
    link(image,'Color',mix,2)
    surface = new('MapRange','Soft to glossy',-133,115)
    surface.inputs['To Min'].default_value = .81
    surface.inputs['To Max'].default_value = .24
    link(clip,0,surface,'Value')
    strength = new('MapRange','Fuzz mask',-454,-380)
    strength.inputs['To Min'].default_value = .20
    strength.inputs['To Max'].default_value = 0.
    link(clip,0,strength,'Value')
    bump = new('Bump','Fine fur',-118,-347)
    bump.inputs['Distance'].default_value = .00048
    link(strength,0,bump,'Strength')
    link(grain,'Fac',bump,'Height')
    bsdf = new('BsdfPrincipled','Velvet coat',188,346)
    bsdf.inputs['Specular IOR Level'].default_value = .30
    bsdf.inputs['Coat Roughness'].default_value = .16
    bsdf.inputs['Coat IOR'].default_value = 1.20
    link(mix,0,bsdf,'Base Color')
    nm=new('NormalMap','Velvet normal',-655,-840)
    nm.uv_map=chart.name
    nm.inputs['Strength'].default_value=.36
    link(maps[1],'Color',nm,'Color')
    link(nm,0,bump,'Normal')
    split=new('SeparateColor','Fibre roughness',-750,-1290)
    link(maps[2],'Color',split,'Color')
    link(split,1,surface,'To Min')
    link(surface,0,bsdf,'Roughness')
    link(strength,0,bsdf,'Sheen Weight')
    link(clip,0,bsdf,'Coat Weight')
    link(bump,0,bsdf,'Normal')
    output = new('OutputMaterial','Ruirui',535,341)
    sole=new('Attribute','Pad coverage',-435,-740)
    sole.attribute_name='Paw leather'
    pores=new('TexNoise','Pebbled skin',-415,-973)
    pores.inputs['Scale'].default_value=3200
    pores.inputs['Detail'].default_value=2.5
    link(coords,'Generated',pores,'Vector')
    relief=new('Bump','Pad grain',-66,-802)
    relief.inputs['Strength'].default_value=.21
    relief.inputs['Distance'].default_value=.000093
    link(pores,'Fac',relief,'Height')
    satin=new('BsdfPrincipled','Peach satin',215,-568)
    satin.inputs['Roughness'].default_value=.41
    satin.inputs['Coat Weight'].default_value=.14
    satin.inputs['Coat Roughness'].default_value=.29
    link(col,'Color',satin,'Base Color')
    link(relief,'Normal',satin,'Normal')
    material=new('MixShader','Paw and coat',575,192)
    output.location=(835,195)
    edge = new('MapRange','Feathered leather',-32,-588)
    edge.interpolation_type='SMOOTHSTEP'
    edge.inputs['From Min'].default_value=.12
    edge.inputs['From Max'].default_value=.36
    link(sole,'Fac',edge,'Value')
    link(edge,0,material,0)
    link(bsdf,0,material,1)
    link(satin,0,material,2)
    link(material,0,output,'Surface')
    tree.nodes.active = image
    mesh.materials.append(mat)


def add_fur(obj, points, face, flows, params):
    """Scatter once in rest coordinates and interpolate the deformed positions."""
    mesh = obj.data
    x, y, z = points.T
    feather = smooth(.09,.70,-params[:,3])
    length = params[:,0]*(1.31+.79*feather)
    length[(y<.009)&(params[:,3]>.17)] = 0
    # Silver furnishings are rooted in the taupe cup, with separate
    # strand colour, so the skin stays visible beneath the hairs.
    pigment = mesh.color_attributes.new(name='Hair pigment', type='FLOAT_COLOR', domain='POINT')
    colors = blend(face['pigment'],np.array([.89,.932,.992]),.86*feather)
    pigment.data.foreach_set('color',np.column_stack([colors,np.ones(len(points))]).astype('f').ravel())
    eye = np.asarray(face['eyeL'])
    rx, ry, tilt = face['eyeShapeL']
    u = (np.abs(z)-eye[2])/rx
    v = (y-eye[1])/ry - tilt*u
    length[np.abs(face['lids'][:,3])>=1]=0
    mask = mesh.attributes.new('Fur length','FLOAT','POINT')
    mask.data.foreach_set('value',length.astype('f'))

    flow = mesh.attributes.new('Fur grain','FLOAT_VECTOR','POINT')
    flow.data.foreach_set('vector',blender_coordinates(flows).astype('f').ravel())
    rest = mesh.attributes.new('Fur rest','FLOAT_VECTOR','POINT')
    rest.data.foreach_set('vector',blender_coordinates(points).astype('f').ravel())

    mat = bpy.data.materials.new('Ruirui | Fine hairs')
    mat.use_nodes = True
    mt = mat.node_tree
    mt.nodes.clear()
    col = mt.nodes.new('ShaderNodeAttribute')
    col.attribute_name = 'Hair pigment'
    col.location = (-400,0)
    fiber = mt.nodes.new('ShaderNodeBsdfHairPrincipled')
    fiber.parametrization = 'COLOR'
    fiber.inputs['Roughness'].default_value = .48
    output = mt.nodes.new('ShaderNodeOutputMaterial')
    output.location = (320,0)
    # Match agouti() in pigment.ts: select pale-to-medium roots, then
    # vary the density of charcoal on individual strand tips.
    shade = colors @ np.array([.30,.59,.11])
    mask = smooth(.038,.185,shade)*(1-smooth(.405,.673,shade))
    attr_mask=mesh.attributes.new('Ticked silver','FLOAT','POINT')
    attr_mask.data.foreach_set('value',mask.astype('f'))
    info=mt.nodes.new('ShaderNodeHairInfo')
    info.location=(-1180,-165)
    ticked=mt.nodes.new('ShaderNodeAttribute')
    ticked.attribute_name='Ticked silver'
    ticked.location=(-920,-580)
    def falloff(src,lo,hi,x,y):
        n=mt.nodes.new('ShaderNodeMapRange')
        n.location=(x,y)
        n.interpolation_type='SMOOTHSTEP'
        n.inputs['From Min'].default_value=lo
        n.inputs['From Max'].default_value=hi
        mt.links.new(src,n.inputs[0])
        return n.outputs[0]
    def product(a,b,x,y):
        n=mt.nodes.new('ShaderNodeMath')
        n.operation='MULTIPLY'
        n.location=(x,y)
        mt.links.new(a,n.inputs[0])
        mt.links.new(b,n.inputs[1])
        return n.outputs[0]
    tip=falloff(info.outputs['Intercept'],.42,.84,-930,-45)
    char=falloff(info.outputs['Random'],.60,.28,-930,-314)
    depth=product(product(tip,char,-706,-230),ticked.outputs['Fac'],-515,-346)
    dye=mt.nodes.new('ShaderNodeMixRGB')
    dye.location=(-214,-65)
    dye.blend_type='MULTIPLY'
    dye.inputs[2].default_value=(.18,.18,.18,1)
    mt.links.new(depth,dye.inputs[0])
    mt.links.new(col.outputs['Color'],dye.inputs[1])
    mt.links.new(dye.outputs[0],fiber.inputs['Color'])
    mt.links.new(fiber.outputs[0],output.inputs['Surface'])

    tree = bpy.data.node_groups.new('Ruirui | Groom', 'GeometryNodeTree')
    for direction in ('INPUT','OUTPUT'):
        tree.interface.new_socket(name='Geometry', in_out=direction, socket_type='NodeSocketGeometry')
    density = tree.interface.new_socket(name='Hairs per square metre', in_out='INPUT', socket_type='NodeSocketFloat')
    density.default_value = 672000
    density.min_value = 0
    density.max_value = 1800000
    def node(name,label,x,y):
        n = tree.nodes.new(name)
        n.label = label
        n.location = (x,y)
        return n

    def link(a,out,b,inp):
        tree.links.new(a.outputs[out],b.inputs[inp])

    def vector(op,label,x,y):
        n = node('ShaderNodeVectorMath',label,x,y)
        n.operation = op
        return n

    def attr(name,typ,x,y):
        n = node('GeometryNodeInputNamedAttribute',name,x,y)
        n.data_type = typ
        n.inputs['Name'].default_value = name
        return n

    def capture(name, field, x):
        store = node('GeometryNodeStoreNamedAttribute',name,x,885)
        store.domain = 'POINT'
        store.data_type = 'FLOAT_VECTOR'
        store.inputs['Name'].default_value = name
        value = node(field,name,x-215,528)
        link(value,0,store,'Value')
        return store

    # A bent joint changes triangle area. Scattering directly on the pose
    # would add and remove hairs on every frame, even with a fixed seed.
    src = node('NodeGroupInput','Density',-1280,686)
    body = node('GeometryNodeObjectInfo','Deformed skin',-2520,884)
    body.inputs['Object'].default_value = obj
    body.transform_space = 'RELATIVE'
    position = capture('Posed P','GeometryNodeInputPosition',-2270)
    normal = capture('Posed N','GeometryNodeInputNormal',-2020)
    original = node('GeometryNodeSetPosition','Rest surface',-1750,880)
    bind = attr('Fur rest','FLOAT_VECTOR',-1950,487)
    link(body,'Geometry',position,'Geometry')
    link(position,0,normal,'Geometry')
    link(normal,0,original,'Geometry')
    link(bind,0,original,'Position')
    size = attr('Fur length','FLOAT',-1510,407)
    allow = node('ShaderNodeMath','Bare skin mask',-1290,409)
    allow.operation = 'GREATER_THAN'
    allow.inputs[1].default_value = .14
    link(size,0,allow,0)
    scatter = node('GeometryNodeDistributePointsOnFaces','Roots',-1050,570)
    link(original,0,scatter,'Mesh')
    link(allow,0,scatter,'Selection')
    link(src,1,scatter,'Density')
    posed = node('GeometryNodeSetPosition','Root anchors',-732,706)
    anchors = attr('Posed P','FLOAT_VECTOR',-978,854)
    normals = attr('Posed N','FLOAT_VECTOR',-1280,-120)
    link(scatter,0,posed,'Geometry')
    link(anchors,0,posed,'Position')
    grain = attr('Fur grain','FLOAT_VECTOR',-1260,153)
    project = vector('PROJECT','Normal component',-1020,137)
    link(grain,0,project,0)
    link(normals,0,project,1)
    tangent = vector('SUBTRACT','Along surface',-786,143)
    link(grain,0,tangent,0)
    link(project,0,tangent,1)
    lift = vector('SCALE','Lift',-785,410)
    lift.inputs['Scale'].default_value = .37
    link(normals,0,lift,0)
    direction = vector('ADD','Outward grain',-573,222)
    link(lift,0,direction,0)
    link(tangent,0,direction,1)
    aim = node('FunctionNodeAlignRotationToVector','Align fibre',-363,224)
    aim.axis = 'Z'
    link(direction,0,aim,'Vector')
    length_rand = node('FunctionNodeRandomValue','Variation',-560,-64)
    length_rand.data_type = 'FLOAT'
    length_rand.inputs[2].default_value = .68
    length_rand.inputs[3].default_value = 1.39
    length_attr = attr('Fur length','FLOAT',-558,-337)
    scale = node('ShaderNodeMath','Local length',-351,-101)
    scale.operation = 'MULTIPLY'
    link(length_rand,1,scale,0)
    link(length_attr,0,scale,1)
    curve = node('GeometryNodeCurvePrimitiveBezierSegment','Curved fibre',-1060,-133)
    curve.inputs['Resolution'].default_value = 4
    for key,co in [('Start',(0,0,0)), ('Start Handle',(.00052,0,.0019)),
                   ('End Handle',(.00035,0,.0044)), ('End',(0,0,.0066))]:
        curve.inputs[key].default_value = co
    fac = node('GeometryNodeSplineParameter','Root to tip',-1300,-504)
    radius = node('ShaderNodeMapRange','Taper',-1030,-571)
    radius.inputs['To Min'].default_value = .000105
    radius.inputs['To Max'].default_value = .000014
    link(fac,'Factor',radius,'Value')
    hair = node('GeometryNodeSetCurveRadius','Fibre radius',-775,-304)
    link(radius,0,hair,'Radius')
    link(curve,0,hair,'Curve')
    layer = node('GeometryNodeInstanceOnPoints','Coat',-87,439)
    link(posed,0,layer,'Points')
    link(hair,0,layer,'Instance')
    link(aim,0,layer,'Rotation')
    link(scale,0,layer,'Scale')
    realize = node('GeometryNodeRealizeInstances','Transfer pigment',145,433)
    link(layer,0,realize,0)
    shade = node('GeometryNodeSetMaterial','Hair shading',370,429)
    shade.inputs['Material'].default_value = mat
    link(realize,0,shade,0)
    dst = node('NodeGroupOutput','Ruirui',612,429)
    link(shade,0,dst,0)
    # Cycles needs a Curves object to retain the fine hairs in the final render.
    fur = create_object(obj.users_collection[0], 'Ruirui | Groom', bpy.data.hair_curves.new('Ruirui | Fibres'))
    fur.parent = obj
    fur.data.materials.append(mat)
    mod = fur.modifiers.new('Ruirui | Groom', 'NODES')
    mod.node_group = tree
    mod.show_viewport = False



def whiskers(collection, rig, face):
    curves = bpy.data.curves.new('Ruirui | Whiskers', 'CURVE')
    curves.dimensions = '3D'
    curves.resolution_u = 10
    curves.bevel_depth = .000158
    curves.bevel_resolution = 2
    mat = bpy.data.materials.new('Ruirui | Ivory')
    mat.use_nodes = True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.98,.98,.97,1)
    curves.materials.append(mat)
    hairs = create_object(collection, 'Ruirui | Whiskers', curves)
    for side in (1,-1):
        for i, (x,y,z) in enumerate(face['follicles' if side==1 else 'folliclesR']):
            u=i/(len(face['follicles'])-1)
            phase=np.sin(i*4.39+side*.74)
            root=np.array([x-.00038,y,z])
            length=.056+.034*np.sin(i*2.09+.61*side)**2+.011*(1-u)
            guide=root+[.015+.003*phase,.013-.021*u+.005*phase,side*length*.46]
            tip=root+[-.008-.012*u+.007*phase,.009-.038*u+.008*phase,side*length]
            mid = .25*(root+2*guide+tip)
            spline = curves.splines.new('BEZIER')
            spline.bezier_points.add(2)
            for pt, co, rad in zip(spline.bezier_points, (root,mid,tip), (.54,.92,.05)):
                pt.co = blender_coordinates(co)
                pt.handle_left_type = pt.handle_right_type = 'AUTO'
                pt.radius = rad
        eye = np.array(face['eyeL' if side>0 else 'eyeR'])
        for i in range(3):
            root = eye+[-.012,.015+i*.002,side*.0018*i]
            tip = root+[-.004+i*.003,.027+.008*np.sin(i*4+side),side*(.009+.009*i)]
            middle = .5*(root+tip)+[.004,.0045,-side*.0015]
            spline = curves.splines.new('BEZIER')
            spline.bezier_points.add(2)
            for pt,co,rad in zip(spline.bezier_points,(root,middle,tip),(.45,.72,.04)):
                pt.co = blender_coordinates(co)
                pt.handle_left_type = pt.handle_right_type = 'AUTO'
                pt.radius = rad
    bpy.context.view_layer.update()
    hairs.parent = rig
    hairs.parent_type = 'BONE'
    hairs.parent_bone = 'Head'
    head = rig.pose.bones['Head']
    hairs.matrix_parent_inverse = (rig.matrix_world @ head.matrix @ Matrix.Translation((0.,head.length,0.))).inverted()
    return hairs


def ear_tufts(collection, arm, points, joints, weights, grain, params):
    """Fine guides in the lower concha follow each rotating pinna."""
    rng = np.random.default_rng(17)
    for side, index, name in [(1,6,'Ear.L'), (-1,7,'Ear.R')]:
        data = bpy.data.curves.new('Ruirui | Ear silk '+name[-1],'CURVE')
        data.dimensions = '3D'
        data.resolution_u = 5
        data.bevel_depth = .000081
        data.bevel_resolution = 1
        data.materials.append(bpy.data.materials['Ruirui | Ivory'])
        obj = create_object(collection,data.name,data)
        source = (params[:,3]<-.18)&((weights*(joints==index)).sum(axis=1)>.66)
        for j in np.flatnonzero(source):
            a = points[j]
            reach = rng.uniform(.005,.014)*(.7-.65*params[j,3])
            v = grain[j]+[.35,.05,side*rng.uniform(-.19,.19)]
            end = a+reach*v
            middle = .5*(a+end)+[.0013,.0004,0]
            spline = data.splines.new('BEZIER')
            spline.bezier_points.add(2)
            for pt,co,rad in zip(spline.bezier_points,(a,middle,end),(.7,1,.04)):
                pt.co = blender_coordinates(co)
                pt.handle_left_type = pt.handle_right_type = 'AUTO'
                pt.radius = rad
        obj.parent = arm
        obj.parent_type = 'BONE'
        obj.parent_bone = name
        ear = arm.pose.bones[name]
        obj.matrix_parent_inverse = (arm.matrix_world @ ear.matrix @ Matrix.Translation((0.,ear.length,0.))).inverted()


def build_optics(collection,arm,body,face,points):
    """Use the same eye mesh arrays and welded lid deltas as WebGL."""
    body.shape_key_add(name='Basis')
    for key in ('blink','smile'):
        coords=points+face[key]
        block=body.shape_key_add(name=key.title(),from_mix=False)
        block.data.foreach_set('co',blender_coordinates(coords).astype('f').ravel())
        # A corrective at half closure keeps the interpolated lid on
        # the spherical shell rather than taking a chord through it.
        target=points+.5*face[key]
        for side,eye in [(1,'eyeL'),(-1,'eyeR')]:
            mask=(points[:,2]*side>0)&(face[key][:,1]!=0)
            axis=np.array([np.cos(face['orbitAngle']),0.,side*np.sin(face['orbitAngle'])])
            dz=face[key][mask]@axis
            rel=points[mask]-face[eye]
            radius=face['globeRadius']
            u=rel@np.array([-np.sin(face['orbitAngle']),0,side*np.cos(face['orbitAngle'])])
            sag=lambda y:np.sqrt(np.maximum(1.e-9,radius**2-u*u-y*y))
            corr=sag(rel[:,1]+.5*face[key][mask,1])-sag(rel[:,1])-.5*dz
            target[mask]+=corr[:,None]*axis
        fix=body.shape_key_add(name=key+' arc',from_mix=False)
        fix.data.foreach_set('co',blender_coordinates(points+target-(points+.5*face[key])).astype('f').ravel())
        driver=fix.driver_add('value').driver
        var=driver.variables.new()
        var.name='t'
        var.type='SINGLE_PROP'
        var.targets[0].id_type='KEY'
        var.targets[0].id=body.data.shape_keys
        var.targets[0].data_path=block.path_from_id('value')
        driver.expression='4*t*(1-t)'
    N=1024
    yy,xx=np.mgrid[-1:1:complex(N),-1:1:complex(N)]*1.6
    r=np.hypot(xx,yy)
    # Independent angular bundles, warped by a coarser layer of stroma.
    rng=np.random.default_rng(71)
    def fibre(a,n):
        knots=rng.uniform(-1,1,n)
        return np.interp(a*n/(2*np.pi),np.arange(n),knots,period=n)
    theta=np.arctan2(yy,xx)
    ray=theta+.032*fibre(theta,39)*(1-r)
    f=fibre(ray,331)+.68*fibre(ray,127)+.33*fibre(ray,621)
    pupil=np.abs(xx/.522)**1.947+np.abs((yy+.025)/.698)**2.12
    c=blend(linear((119,129,88)),linear((81,96,74)),smooth(.57,.97,r))
    c=blend(c,linear((147,130,82)),.53*np.exp(-((np.sqrt(pupil)-1.14-.04*f)/.19)**2))
    c*=((.91+.14*f)*(1-.42*smooth(-.53,.47,yy)))[...,None]
    c=blend(c,linear((30,35,31)),smooth(.79,.976,r))
    c=blend(linear((10,12,10)),c,smooth(.94,1.07,pupil))
    iris=bpy.data.images.new('Ruirui | Radial iris',N,N,alpha=False,float_buffer=True)
    iris.colorspace_settings.name='Linear Rec.709'
    iris.pixels.foreach_set(np.dstack([c,np.ones_like(xx)]).astype('f').ravel())
    iris.update()
    iris.pack()
    for side,name in [(1,'EyeL'),(-1,'EyeR')]:
        group=create_object(collection,name,None)
        group.empty_display_size=.014
        pole=np.array(face['eyeL' if side==1 else 'eyeR'])
        axis=np.array([np.cos(face['orbitAngle']),0,side*np.sin(face['orbitAngle'])])
        origin=pole-axis*face['globeRadius']
        group.location=blender_coordinates(origin)
        group.parent=arm
        group.parent_type='BONE'
        group.parent_bone='Head'
        bone=arm.pose.bones['Head']
        group.matrix_parent_inverse=(arm.matrix_world@bone.matrix@Matrix.Translation((0.,bone.length,0.))).inverted()
        for i,label in enumerate(['Iris','Cornea']):
            v=face[name+str(i)+'Vertices']
            t=face[name+str(i)+'Triangles']
            mesh=bpy.data.meshes.new(name+' | '+label)
            mesh.from_pydata(blender_coordinates(v-origin).tolist(),[],t.tolist())
            mesh.update()
            mesh.polygons.foreach_set('use_smooth',np.ones(len(t),bool))
            obj=create_object(collection,mesh.name,mesh)
            obj.parent=group
            mat=bpy.data.materials.new(mesh.name)
            mesh.materials.append(mat)
            mat.use_nodes=True
            tree=mat.node_tree
            shader=tree.nodes.get('Principled BSDF')
            if i:
                shader.inputs['Base Color'].default_value=(1.,1.,1.,1.)
                shader.inputs['Transmission Weight'].default_value=1.
                shader.inputs['Roughness'].default_value=.043
                shader.inputs['IOR'].default_value=1.376
                obj.visible_shadow=False
            else:
                coords=np.c_[(v-pole)@np.array([-axis[2],0,axis[0]]),v[:,1]-pole[1]]
                uv=.5+coords/(3.2*face['irisRadius'])
                layer=mesh.uv_layers.new(name='Iris')
                layer.data.foreach_set('uv',uv[t].astype('f').ravel())
                im=tree.nodes.new('ShaderNodeTexImage')
                im.image=iris
                im.location=(-451,250)
                tree.links.new(im.outputs['Color'],shader.inputs['Base Color'])
                shader.inputs['Roughness'].default_value=.56

def studio(collection, points):
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.length_unit = 'CENTIMETERS'
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 36
    scene.cycles.max_bounces = 5
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 1440
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = '//Ruirui.png'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Studio | Daylight')
    scene.world.use_nodes = True
    env = scene.world.node_tree.nodes['Background']
    env.inputs['Color'].default_value = (.84,.88,.96,1)
    env.inputs['Strength'].default_value = .38

    # Rolled paper backdrop. Its floor coincides with the paw soles.
    angles = np.linspace(0,np.pi/2,24)
    profile = [(-4.,0.)] + [(.44+.34*np.sin(a), .34*(1-np.cos(a))) for a in angles] + [(.78,4.)]
    verts = [(x,y,z) for y,z in profile for x in (-4.,4.)]
    quads = [(i,i+1,i+3,i+2) for i in range(0,len(verts)-2,2)]
    paper = bpy.data.meshes.new('Studio | Cyclorama')
    paper.from_pydata(verts,[],quads)
    for p in paper.polygons:
        p.use_smooth = True
    create_object(collection,'Studio | Backdrop',paper)
    mat = bpy.data.materials.new('Studio | Oat')
    mat.use_nodes = True
    shader = mat.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (.49,.377,.284,1)
    shader.inputs['Roughness'].default_value = .90
    paper.materials.append(mat)

    xyz = blender_coordinates(points)
    center = Vector((xyz.max(0)+xyz.min(0))*.5)
    direction = Vector((-.89,-1.,.20)).normalized()
    rotation = (-direction).to_track_quat('-Z','Y')
    camera = create_object(collection,'Studio | Portrait',bpy.data.cameras.new('Portrait 65mm'))
    camera.rotation_euler = rotation.to_euler()
    camera.data.lens = 65.
    camera.data.sensor_fit = 'HORIZONTAL'
    camera.data.clip_start = .01
    camera.data.clip_end = 32.
    scene.camera = camera
    # Center the silhouette in the image plane and leave room for the whiskers.
    projected = (xyz - np.array(center)) @ np.array(rotation.to_matrix())
    for axis in (0,1):
        offset = (projected[:,axis].max()+projected[:,axis].min())*.5
        projected[:,axis] -= offset
        center += Vector(rotation.to_matrix().col[axis])*offset
    distance = float(np.max(projected[:,2] + np.max(np.abs(projected[:,:2]),axis=1)
                            * camera.data.lens * 2 / (camera.data.sensor_width * .79)))
    camera.location = center + direction * distance

    def softbox(name, position, size, power, color):
        light = bpy.data.lights.new('Studio | ' + name,'AREA')
        light.shape = 'DISK'
        light.energy = power
        light.size = size
        light.color = color
        lamp = create_object(collection, 'Studio | ' + name, light)
        lamp.location = position
        lamp.rotation_euler = (center - lamp.location).to_track_quat('-Z','Y').to_euler()

    softbox('Window',(-.58,-.48,.79),.59,12.,(.98,.99,1))
    softbox('Bounce',(.51,-.53,.53),.66,4.2,(.80,.89,1))
    softbox('Rim',(.30,.44,.70),.39,13.,(.93,.97,1))
    # Keep the studio out of the modelling viewport, but active for F12.
    for obj in collection.objects:
        obj.hide_set(True)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            view = area.spaces.active
            view.clip_start = .001
            view.clip_end = 50
            view.region_3d.view_location = center
            view.region_3d.view_rotation = rotation
            view.region_3d.view_distance = .74
            view.region_3d.view_perspective = 'ORTHO'
            if screen.name == 'Layout':
                view.shading.type = 'MATERIAL'
                view.shading.use_scene_world = False
                view.shading.use_scene_lights = False
                view.overlay.show_floor = False
                view.overlay.show_axis_x = False
                view.overlay.show_axis_y = False
                view.overlay.show_cursor = False
                view.overlay.show_outline_selected = False


def build(points, tri, joints, weights, rig, face, grain, params):
    if not bpy.app.background:
        raise RuntimeError('Run in standalone bpy or Blender background mode')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'Ruirui'
    animal = bpy.data.collections.new('Ruirui')
    props = bpy.data.collections.new('Portrait studio')
    for c in (animal, props):
        scene.collection.children.link(c)
    arm, names = make_rig(animal,points,joints,weights,rig,face)
    obj = bind_surface(animal,arm,names,points,tri,joints,weights)
    calico_material(obj,points,joints,weights,rig,face,params)
    build_optics(animal,arm,obj,face,points)
    add_fur(obj,points,face,grain,params)
    hairs = whiskers(animal,arm,face)
    ear_tufts(animal,arm,points,joints,weights,grain,params)
    studio(props,points)
    bpy.context.view_layer.update()

    # Confirm the evaluated armature does not move the rest mesh at all.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    posed = obj.evaluated_get(depsgraph).data
    actual = np.zeros(3*len(points),dtype='f')
    posed.vertices.foreach_get('co',actual)
    err = np.abs(actual.reshape(-1,3)-blender_coordinates(points)).max()
    if not np.isfinite(err) or err > 1.e-6:
        raise ValueError(f'Unexpected displacement of rest vertices: {err}')
    if len(arm.data.bones) != 28 or len(obj.vertex_groups) != 28 or len(posed.polygons) != len(tri):
        raise ValueError('The exported topology or skeleton has changed')
    if not np.allclose(np.asarray(hairs.matrix_world), np.eye(4), atol=1e-5):
        raise ValueError('Whiskers offset from bind pose')
    print(f'Ruirui: {len(points)} vertices, {len(tri)} triangles, 28 bones, max rest error {err:.3g} m')
    arm.hide_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    notes = bpy.data.texts.new('Ruirui | 使用说明')
    notes.write("""睿睿 · 可编辑成年猫模型

在右上角展开 Ruirui，点亮 Ruirui | Rig 旁的眼睛，选中骨架后按 Ctrl+Tab 进入姿态模式。
骨骼按身体、脸、前腿、后腿、尾巴分组。每根骨骼的 web_index 对应网页骨骼编号。
全选骨骼后按 Alt+R、Alt+G 和 Alt+S 还原姿态。

毛色使用内嵌 2K 贴图，法线与粗糙度使用内嵌 1K 贴图。眼球位于 EyeL、EyeR，两组都包含虹膜与角膜。调节主体形态键 Blink、Smile 控制闭眼。
绒毛使用 Ruirui | Groom 几何节点。视口预览默认关闭，渲染时可见，修改器中可调毛发密度。
四只脚底使用与主网格连为一体的立体肉垫，Paw leather 属性控制皮革材质。\n胡须与眉须绑定在头骨，内耳绒毛曲线分别跟随两侧耳骨。
Portrait studio 在编辑时隐藏。按 F12 可渲染柔光棚拍，灯光与相机均可调整。
""")


def face_study(target,rig):
    """Match the web portrait without changing the saved full-body camera."""
    scene=bpy.context.scene
    center=Vector(blender_coordinates(rig['head']))
    camera=scene.camera
    distance=.236*camera.data.lens/camera.data.sensor_width
    camera.location=center+Vector((0,-distance,.06*distance))
    camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=1152
    scene.render.resolution_y=1040
    # Ease the lifted tail down behind the shoulders for the portrait.
    # Otherwise the tip lines up exactly between the ears in this view.
    arm=bpy.data.objects['Ruirui | Rig']
    bones=[arm.pose.bones[f'Tail.{i:02}'] for i in range(1,7)]
    saved=[b.matrix_basis.copy() for b in bones]
    rim=bpy.data.lights['Studio | Rim']
    original_power=rim.energy
    try:
        for b,angle in zip(bones,(-.26,-.47,-.52,-.38,-.26,-.17)):
            origin=Matrix.Translation(b.head)
            b.matrix=origin @ Matrix.Rotation(angle,4,'X') @ origin.inverted() @ b.matrix
            bpy.context.view_layer.update()
        rim.energy*=.34
        scene.render.filepath=str(target.with_name('Blender-face.png'))
        bpy.ops.render.render(write_still=True)
    finally:
        rim.energy=original_power
        for b,basis in zip(bones,saved):
            b.matrix_basis=basis
        bpy.context.view_layer.update()


def pad_studies(target, rig):
    """Render the finished paw and the untextured sculpt after saving the studio."""
    scene = bpy.context.scene
    bpy.data.objects['Studio | Backdrop'].hide_render=True
    for light in scene.objects:
        if light.type=='LIGHT': light.hide_render=True
    center=Vector(blender_coordinates(rig['fl'][3]))
    center.z=.005
    camera=scene.camera
    camera.data.type='ORTHO'
    camera.data.ortho_scale=.069
    camera.location=center+Vector((-.053,.019,-.088))
    # Rotate the lens about the view axis so the toes point up.
    view=(center-camera.location).normalized()
    right=view.cross(Vector((0,-1,0))).normalized()
    up=right.cross(view).normalized()
    camera.rotation_euler=Matrix((right,up,-view)).transposed().to_euler()
    scene.render.resolution_x=scene.render.resolution_y=880
    scene.cycles.samples=12
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.19
    for name,pos,power,size in [('Key',(-.06,-.045,-.022),.139,.03),('Fill',(.055,.03,-.051),.026,.04)]:
        light=bpy.data.lights.new(name,'AREA')
        light.energy=power
        light.size=size
        lamp=create_object(scene.collection,name,light)
        lamp.location=center+Vector(pos)
        lamp.rotation_euler=(center-lamp.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(target.with_name('Blender-paw.png'))
    bpy.ops.render.render(write_still=True)
    bpy.data.objects['Ruirui | Groom'].hide_render=True
    material=bpy.data.materials.new('Matte clay')
    material.diffuse_color=(.73,.73,.73,1)
    scene.view_layers[0].material_override=material
    scene.render.filepath=str(target.with_name('Blender-clay.png'))
    bpy.ops.render.render(write_still=True)


def main():
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',nargs='?',type=Path,default=root/'output'/'pet-3d-studio'/'Mochi'/'Dango.npz')
    parser.add_argument('target',nargs='?',type=Path,default=root/'output'/'pet-3d-studio'/'Mochi'/'Ruirui.blend')
    parser.add_argument('--render',action='store_true')
    args = parser.parse_args()
    source=load_source(args.source)
    build(*source)
    args.target.parent.mkdir(exist_ok=True, parents=True)
    bpy.context.preferences.filepaths.save_version = 0
    result = bpy.ops.wm.save_as_mainfile(filepath=str(args.target.resolve()), compress=True)
    if 'FINISHED' not in result:
        raise RuntimeError('Blender save did not finish')
    if args.render:
        scene=bpy.context.scene
        scene.render.filepath=str(args.target.resolve().with_name('Blender-render.png'))
        scene.cycles.samples=12
        scene.render.resolution_percentage=100
        bpy.ops.render.render(write_still=True)
        face_study(args.target.resolve(),source[4])
        pad_studies(args.target.resolve(),source[4])


if __name__ == '__main__':
    main()
