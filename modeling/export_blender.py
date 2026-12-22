"""Build the editable Dango studio from the same bind data as the web model.

Run with Blender 4.3's standalone bpy and NumPy, for example
    python export_blender.py Dango.npz Dango.blend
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

    data = bpy.data.armatures.new('Dango | 28 joints')
    obj = create_object(collection, 'Dango | Rig', data)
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
    mesh = bpy.data.meshes.new('Dango | Sculpt')
    mesh.from_pydata(blender_coordinates(points).tolist(), [], tri.tolist())
    mesh.update()
    if mesh.validate(verbose=True):
        raise ValueError('Mesh needed repairs. Check source geometry before binding.')
    obj = create_object(collection, 'Dango | Adult Calico', mesh)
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
    modifier = obj.modifiers.new('Dango | Deform', 'ARMATURE')
    modifier.object = armature
    modifier.use_vertex_groups = True
    modifier.use_bone_envelopes = False
    modifier.use_deform_preserve_volume = False
    return obj


def paint_coat(p, face):
    """Evaluate dangoCoat from pigment.ts at the rest vertices, in linear RGB."""
    x,y,z = p.T*1000
    a = np.abs(z)
    sin = np.sin
    snow = np.array([.916,.88,.816])
    smoke = np.array([.181,.155,.137])
    apricot = np.array([.76,.385,.168])
    ripple = (2.7*sin(x*.078+z*.08)*sin(y*.13+z*.025)
              +1.6*sin(.12*z+.025*y+.09*x)+.89*sin(.31*z+.13*x+.25*y))
    warp = 1.6*ripple+5.3*sin(.082*x-.04*y+.08*z)*sin(.052*y+.046*z)
    bars = smooth(.26,.91,sin(.175*x+.029*z+1.65*sin(y*.054+.016*x)+ripple*.16))
    trail = x-.58*(y-182)+.26*z+warp
    edge = trail+12*sin(.061*y+.022*z)
    buff = smooth(-109,-89,edge)*(1-smooth(-61,-36,trail-10*sin(.088*y)))
    buff *= smooth(122,160,y+.20*z+warp)*smooth(-38,33,z+.24*(y-194))
    flank = sin(.042*x+.036*y+.039*z)+.55*sin(.071*x-.054*y+.012*z)+.064*warp
    buff = np.maximum(buff,smooth(.31,1.13,flank)*smooth(-99,-11,x+warp)*smooth(74,130,y))
    jacket = blend(smoke*(1.14-.42*bars+.16*sin(.052*x+.024*y))[:,None],
                   apricot*(1.03-.25*bars)[:,None],buff)
    bib = smooth(73,108,x+.18*z-.29*(y-125)+warp)
    sock = 1-smooth(91,125,y+warp+.22*x+.15*z)
    belly = 1-smooth(115,157,y+a*.31+warp)
    coat = blend(jacket,snow,np.maximum.reduce([bib,sock,belly]))
    rings = sin(.166*(y-.55*x)+.19*ripple)
    bands = (.45+1.08*smooth(-.64,.81,rings))*(1-.55*smooth(397,420,y))
    coat = blend(coat,smoke*bands[:,None],1-smooth(-196,-160,x))

    # Curved cap, broken blaze, silver temples and a rolled peach pinna.
    fringe = 1.2*ripple+1.7*sin(.43*x-.18*y+.24*z)+.73*sin(.79*z+.54*x)
    head = smooth(206,268,y+.40*(x-141)+fringe)*smooth(78,139,x)*((x>65)&(y>194))
    crown = sin(.37*(a+.18*(y-272)+.51*ripple))
    brow = smooth(281,299,y)*(1-smooth(34,51,a))
    cheek = sin(.45*(y-.22*a+ripple*.58))
    stripes = .18*brow*smooth(.05,1,crown)+.105*smooth(30,44,a)*cheek
    crest = z+14-.49*(y-295)+6*sin(.084*(y-273))+.85*ripple
    warm = (1-smooth(9,21,np.abs(crest)+.08*(y-295)))*smooth(257,283,y-.23*z+ripple)
    stroke = y+.17*z+.25*(x-174)+.67*fringe
    warm = np.maximum(warm,.71*smooth(26,47,z+ripple)*(1-smooth(265,288,stroke))*
                      smooth(233,271,stroke)*smooth(128,162,x+fringe))
    warm = np.maximum(warm,smooth(296,327,y+ripple)*smooth(-54,-24,-z+ripple)*.48)
    mask = blend(smoke*1.29,apricot,warm)*(1-stripes+.12*sin(.13*z+.08*x+.02*y))[:,None]
    bridge = np.abs(z-1.6*sin(.123*y)+.33*ripple-.115*(y-274))
    blaze = (1-smooth(3.9,12.6,bridge+.183*(y-280)))*(1-smooth(276,296,y))
    falloff = 1-smooth(173,205,x)
    muzzle = 1-smooth(257-11*falloff,272+3*falloff,
                      y+.26*a+.049*z+ripple*.62+falloff*(.18*(175-x)+.75*fringe))
    throat = (1-smooth(230,269,y+.24*(x-172)+.56*fringe))*smooth(111,144,x)*(1-smooth(182,206,x))
    mask = blend(mask,snow,np.maximum(np.maximum(muzzle,.74*throat),blaze*smooth(175,208,x)*.78))
    brow_light = np.exp(-((y-291-.174*(a-24.8))/4.5)**2)
    mask *= (1+.31*brow_light*smooth(192,213,x))[:,None]
    front = smooth(186,211,x)
    vert=(y-281.55-.174*(a-24.8))/7.48
    eyes=np.hypot((a-24.8)/10.72,vert)
    grain=.47*ripple+.26*sin(.88*a+.25*y+.4*x)
    ring=np.exp(-((eyes-1.23+.028*grain)/.32)**2)
    mask=blend(mask,np.array([.93,.835,.68]),(.26-.13*np.clip(vert,-1,1))*front*ring)
    side=(a-34)+.36*(209-x)
    upper=y-284-(side*.14-.017*side**2)+grain
    lower=y-270+.30*(a-34)-.008*side**2+.95*grain
    ink1=np.exp(-.18*upper**2)*smooth(30,37,a)
    ink2=np.exp(-.18*lower**2)*smooth(23,39,a)
    stripe_ink=np.maximum(.86*ink1,.71*ink2)*smooth(152,186,x)*(.94+.06*sin(.53*x+grain))
    spread=smooth(294,324,y)
    stem=a-7.6-4.6*spread+.91*grain
    branch=a-18.1-6.5*spread+.88*grain
    arch=y-306+.91*np.abs(a-9.4)+.84*grain
    m=np.maximum(np.exp(-.15*stem**2)*smooth(297,311,y+grain),
                 np.exp(-.135*branch**2)*smooth(292,304,y+grain))
    m=np.maximum(m,.62*np.exp(-.059*arch**2)*(1-smooth(12,17,a)))
    m=np.maximum(m,.36*np.exp(-.43*(a-.31*grain)**2)*smooth(292,308,y))
    m*=smooth(291,302,y+grain)*smooth(154,193,x)*(.91+.09*sin(.31*y+grain))
    mask=blend(mask,np.array([.034,.025,.021]),np.maximum(stripe_ink,.83*m))
    high, gap, spread, base = face['pinna']
    h = np.clip((y-300)/high,0,1)
    seat = 1-smooth(271,310,y)
    dz = a-gap-spread*h+15*seat
    across = dz/(2.35+(base-2.35)*(1-h**.96))
    plane = x-153-5.8*h+.81*dz-5*seat
    mid = 9.15*(1-h**1.35)*(np.minimum(1,across*across)-.57)
    cup = ((1-smooth(.64,.96,np.abs(across+.02)))*smooth(303,315,y)*
           (1-smooth(289+high,296+high,y))*smooth(.15,2.85,plane-mid)*(1-smooth(169,182,x)))
    inner = blend(np.array([.264,.175,.154]),np.array([.69,.454,.386]),h)
    lip_shade = np.exp(-((np.abs(across)-.78)/.17)**2)
    inner *= (.78+.22*h-.17*lip_shade-.12*sin(.49*y+.35*dz)*(1-h))[:,None]
    mask = blend(mask,inner,cup)
    return blend(coat,mask,head)


def paint_face(mesh, p, rig, face):
    """Pack a front projection into the file so editing the UV or posing both work."""
    size = 1024
    hy = rig['head'][1]
    width = .158
    y, z = np.meshgrid(((np.arange(size)+.5)/size-.5)*width+hy,
                       (.5-(np.arange(size)+.5)/size)*width, indexing='ij')
    # Overlay the two irises, dark limbal rings and a paired softbox reflection.
    _, y0, z0 = np.where(z[..., None] > 0., face['eyeL'], face['eyeR']).transpose(2, 0, 1)
    rx, ry, tilt = face['eyeShapeL']
    u = (z0-z) / rx
    v = (y-y0) / ry + np.sign(z0)*tilt*u
    outward = -np.sign(z0)*u
    corner = smooth(.46,1,-outward)
    gap = np.maximum(0,1-u*u)**.684*(1-.165*corner)
    v += .088*corner
    top = .902*gap*(1-.148*outward)-v
    edge = np.maximum(np.abs(u)-1,np.maximum(-top,-gap*(.975+.082*outward)-v))
    v = (y-y0)/rx
    u -= .036*np.sign(z0)
    radial = np.hypot(u,v)
    angle = np.arctan2(v,u)+.025*np.sin(12*radial-8*u)+.015*np.sin(32*radial+4*v)
    fibres = np.sin(79*angle+radial*4)+.7*np.sin(119*angle-radial*10)+.53*np.sin(186*angle+4*radial)
    pupil = np.abs(u/.417)**1.78+np.abs((v+.031)/.512)**2.12
    gold = blend(linear((151,182,150)),linear((113,162,149)),smooth(.48,.84,radial))
    collarette = np.exp(-((np.sqrt(pupil)-1.115-.032*fibres)/.165)**2)
    iris = blend(gold,linear((162,162,128)),.75*collarette)
    iris *= ((.81+.067*fibres+.075*np.sin(angle*24+radial*7))*(1-.495*smooth(-.48,.57,v)))[...,None]
    iris = blend(iris,linear((46,64,57)),smooth(.705,.969,radial))
    caustic = np.exp(-79*(np.hypot(u-.102,v+.018)-.677)**2)*smooth(.17,.70,-v+.24*u)
    iris += caustic[...,None]*[.061,.068,.042]
    iris = blend(linear((18,27,28)),iris,smooth(.88,1.11,pupil))
    shade = smooth(.032,.624,top)
    iris *= (.38+.62*shade)[...,None]
    g,h = u+.279,v-.273
    g -= .15*h
    upper = np.exp(-(g*g+h*h)*6)
    iris += (upper*shade)[...,None]*[.062,.083,.096]
    glint = 1-smooth(.032,.093,np.hypot(g*1.16,h*.85))
    glint += .37*(1-smooth(.013,.043,np.hypot(g-.118,h-.041)))
    iris = blend(iris,linear((255,252,237)),glint*smooth(0,.21,top))
    iris = blend(iris,linear((55,36,27)),smooth(-.116,.034,edge)*(.24+.65*smooth(-.2,.5,v))*(1-.17*corner))
    eye = 1-smooth(-.019,.047+.018*smooth(-.2,.4,v),edge)
    # Reuse the fitted follicles and the planum profile from dangoMuzzle.
    w=np.abs(z)*1000
    dy=y*1000-260
    def rim(a,b,r):
        return np.maximum(a,b)+.25*np.maximum(0,r-np.abs(a-b))**2/r
    roof=dy-3.78+.018*w*w+.27*np.exp(-.34*w*w)
    wing=w-7.2+.074*(dy-.83)**2
    bottom=-dy-4.92+.38*w+.049*w*w+.31*np.exp(-.8*(w-3)**2)
    border=rim(rim(roof,wing,1.55),bottom,1.84)
    bridge=smooth(.4,3.4,dy)
    rose=1-smooth(-.22-.17*bridge,.52+.42*bridge,border)
    delta=w-4.46
    alar=dy+.32-.48*delta+.125*delta*delta
    nostril=np.hypot(delta*.456,alar*(.945+.18*delta))
    nose=linear((185,115,107))*(.67+.265*smooth(-3.9,3.4,dy))[...,None]
    nose*= (1-.49*np.exp(-3.8*w*w)*(1-smooth(-3,.5,dy)))[...,None]
    nose=blend(nose,np.array([.094,.052,.038]),(.85-.27*bridge)*smooth(-.82,-.045,border))
    nose=blend(nose,np.array([.019,.011,.009]),1-smooth(.53,1.13,nostril))
    nose*=np.random.default_rng(79).uniform(.93,1.07,size=(*dy.shape,1))
    lip=dy+12.90+1.22*(1-np.exp(-w*w/12))-.28*smooth(5.5,14,w)
    tail=1-smooth(6.,15.,w)
    seam=np.exp(-1.81*w*w)*smooth(-13.55,-12.55,dy)*(1-smooth(-5,-3,dy))
    lips=np.exp(-2.36*lip*lip)*tail
    shadow=.25*np.exp(-.129*(lip+1)**2)*tail+.24*np.exp(-.023*(dy+19)**2-.0031*w*w)
    pores=np.zeros_like(w)
    for i,(_,fy,fz) in enumerate(face['follicles']):
        dz=w-1000*fz
        pores=np.maximum(pores,(.88+.12*np.cos(5*i))*np.exp(-.83*dz**2-1.44*(y*1000-fy*1000-.23*dz)**2))
    muzzle=blend(np.array([.103,.067,.05]),nose,rose)
    mouth=np.maximum.reduce([rose,.648*pores,.55*lips,.74*seam,shadow,(.23-.085*bridge)*np.exp(-.53*border**2)])
    # Keep the exponentially small tails of the muzzle mask off the
    # forehead, including when Blender converts packed float pixels.
    mouth *= 1-smooth(8.,11.,dy)
    alpha = np.maximum(eye, mouth)
    alpha[alpha<1.e-6]=0.
    pixels = np.concatenate([blend(muzzle, iris, eye)[...,:3],alpha[...,None]],axis=-1)
    image = bpy.data.images.new('Dango | Eye and nose paint', size, size, alpha=True, float_buffer=True)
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
    color = mesh.color_attributes.new(name='Calico', type='FLOAT_COLOR', domain='POINT')
    base = paint_coat(points, face)
    # Use the same geodesically attached sole mask as the web shader.
    density=np.where(points[:,1]<.009,params[:,3],0.)
    pad=smooth(.12,.36,density)
    leather=blend(linear((166,83,82)),linear((247,147,141)),smooth(.1,.93,density))
    base=blend(base,leather,pad)
    skin=mesh.attributes.new('Paw leather','FLOAT','POINT')
    skin.data.foreach_set('value',density.astype('f'))
    color=mesh.color_attributes['Calico']
    color.data.foreach_set('color',np.column_stack([base,np.ones(len(points))]).astype('f').ravel())
    paint = paint_face(mesh,points,rig,face)
    mat = bpy.data.materials.new('Dango | Silver and cream')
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
    col.layer_name = 'Calico'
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
    link(col,'Color',pigment,1)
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
    link(surface,0,bsdf,'Roughness')
    link(strength,0,bsdf,'Sheen Weight')
    link(clip,0,bsdf,'Coat Weight')
    link(bump,0,bsdf,'Normal')
    output = new('OutputMaterial','Dango',535,341)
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
    length = params[:,0]*(1+.95*feather)
    length[(y<.009)&(params[:,3]>.17)] = 0
    # Ivory furnishings are rooted in the pink cup, with separate
    # strand colour, so the skin stays visible beneath the hairs.
    pigment = mesh.color_attributes.new(name='Hair pigment', type='FLOAT_COLOR', domain='POINT')
    colors = blend(paint_coat(points,face),np.array([.968,.918,.805]),.86*feather)
    pigment.data.foreach_set('color',np.column_stack([colors,np.ones(len(points))]).astype('f').ravel())
    eye = np.asarray(face['eyeL'])
    rx, ry, tilt = face['eyeShapeL']
    u = (np.abs(z)-eye[2])/rx
    v = (y-eye[1])/ry - tilt*u
    length *= 1-(1-smooth(.95,1.15,np.hypot(u,v)))*smooth(eye[0]-.028,eye[0]-.015,x)
    mask = mesh.attributes.new('Fur length','FLOAT','POINT')
    mask.data.foreach_set('value',length.astype('f'))

    flow = mesh.attributes.new('Fur grain','FLOAT_VECTOR','POINT')
    flow.data.foreach_set('vector',blender_coordinates(flows).astype('f').ravel())
    rest = mesh.attributes.new('Fur rest','FLOAT_VECTOR','POINT')
    rest.data.foreach_set('vector',blender_coordinates(points).astype('f').ravel())

    mat = bpy.data.materials.new('Dango | Fine hairs')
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
    mt.links.new(col.outputs['Color'],fiber.inputs['Color'])
    mt.links.new(fiber.outputs[0],output.inputs['Surface'])

    tree = bpy.data.node_groups.new('Dango | Groom', 'GeometryNodeTree')
    for direction in ('INPUT','OUTPUT'):
        tree.interface.new_socket(name='Geometry', in_out=direction, socket_type='NodeSocketGeometry')
    density = tree.interface.new_socket(name='Hairs per square metre', in_out='INPUT', socket_type='NodeSocketFloat')
    density.default_value = 515000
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
    lift.inputs['Scale'].default_value = .24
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
    radius.inputs['To Min'].default_value = .000090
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
    dst = node('NodeGroupOutput','Dango',612,429)
    link(shade,0,dst,0)
    # Cycles needs a Curves object to retain the fine hairs in the final render.
    fur = create_object(obj.users_collection[0], 'Dango | Groom', bpy.data.hair_curves.new('Dango | Fibres'))
    fur.parent = obj
    fur.data.materials.append(mat)
    mod = fur.modifiers.new('Dango | Groom', 'NODES')
    mod.node_group = tree
    mod.show_viewport = False



def whiskers(collection, rig, face):
    curves = bpy.data.curves.new('Dango | Whiskers', 'CURVE')
    curves.dimensions = '3D'
    curves.resolution_u = 10
    curves.bevel_depth = .000158
    curves.bevel_resolution = 2
    mat = bpy.data.materials.new('Dango | Ivory')
    mat.use_nodes = True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.88,.80,.64,1)
    curves.materials.append(mat)
    hairs = create_object(collection, 'Dango | Whiskers', curves)
    for side in (1,-1):
        for i, (x,y,z) in enumerate(face['follicles']):
            u=i/(len(face['follicles'])-1)
            phase=np.sin(i*4.39+side*.74)
            root=np.array([x-.00038,y,z*side])
            length=.049+.035*np.sin(i*2.09+.61*side)**2+.011*(1-u)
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
        data = bpy.data.curves.new('Dango | Ear silk '+name[-1],'CURVE')
        data.dimensions = '3D'
        data.resolution_u = 5
        data.bevel_depth = .000081
        data.bevel_resolution = 1
        data.materials.append(bpy.data.materials['Dango | Ivory'])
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
    scene.render.filepath = '//Dango.png'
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

    softbox('Window',(-.58,-.48,.79),.59,12.,(1,.89,.76))
    softbox('Bounce',(.51,-.53,.53),.66,4.2,(.80,.89,1))
    softbox('Rim',(.30,.44,.70),.39,13.,(1,.88,.69))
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
    scene.name = 'Dango'
    animal = bpy.data.collections.new('Dango')
    props = bpy.data.collections.new('Portrait studio')
    for c in (animal, props):
        scene.collection.children.link(c)
    arm, names = make_rig(animal,points,joints,weights,rig,face)
    obj = bind_surface(animal,arm,names,points,tri,joints,weights)
    calico_material(obj,points,joints,weights,rig,face,params)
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
    print(f'Dango: {len(points)} vertices, {len(tri)} triangles, 28 bones, max rest error {err:.3g} m')
    arm.hide_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    notes = bpy.data.texts.new('Dango | 使用说明')
    notes.write("""团子 · 可编辑成年猫模型

在右上角展开 Dango，点亮 Dango | Rig 旁的眼睛，选中骨架后按 Ctrl+Tab 进入姿态模式。
骨骼按身体、脸、前腿、后腿、尾巴分组。每根骨骼的 web_index 对应网页骨骼编号。
全选骨骼后按 Alt+R、Alt+G 和 Alt+S 还原姿态。

使用顶点绘制修改 Calico 毛色层，眼鼻图案在已打包的 Dango | Eye and nose paint 图像中。
绒毛使用 Dango | Groom 几何节点。视口预览默认关闭，渲染时可见，修改器中可调毛发密度。
四只脚底使用与主网格连为一体的立体肉垫，Paw leather 属性控制皮革材质。\n胡须与眉须绑定在头骨，内耳绒毛曲线分别跟随两侧耳骨。
Portrait studio 在编辑时隐藏。按 F12 可渲染柔光棚拍，灯光与相机均可调整。
""")


def face_study(target,rig):
    """Match the web portrait without changing the saved full-body camera."""
    scene=bpy.context.scene
    center=Vector(blender_coordinates(rig['head']))
    camera=scene.camera
    distance=.222*camera.data.lens/camera.data.sensor_width
    camera.location=center+Vector((0,-distance,.06*distance))
    camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=1152
    scene.render.resolution_y=1040
    # Ease the lifted tail down behind the shoulders for the portrait.
    # Otherwise the tip lines up exactly between the ears in this view.
    arm=bpy.data.objects['Dango | Rig']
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
    camera.data.ortho_scale=.062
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
    bpy.data.objects['Dango | Groom'].hide_render=True
    material=bpy.data.materials.new('Matte clay')
    material.diffuse_color=(.73,.73,.73,1)
    scene.view_layers[0].material_override=material
    scene.render.filepath=str(target.with_name('Blender-clay.png'))
    bpy.ops.render.render(write_still=True)


def main():
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',nargs='?',type=Path,default=root/'output'/'pet-3d-studio'/'Mochi'/'Dango.npz')
    parser.add_argument('target',nargs='?',type=Path,default=root/'output'/'pet-3d-studio'/'Mochi'/'Dango.blend')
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
