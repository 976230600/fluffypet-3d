"""Pack the texture assets, export vertex groups and a rest-pose curve groom."""
import bpy
import numpy as np
import json
from mathutils import Vector
from patches import collect, material

def skeleton(ob,d,group):
    rig=json.loads(str(d['rig']))
    specs=[]
    def add(name,start,end,parent=None):
        specs.append((f'{len(specs):02d} '+name,start,end,parent))
    for name,tip,parent in [('pelvis','spine',None),('spine','chest',0),('chest','neck',1),('neck','head',2),('head','jaw',3)]:
        add(name,rig[name],rig[tip],parent)
    add('jaw',rig['jaw'],[.223,.224,0],4)
    for s,side in [(1,'L'),(-1,'R')]:add('ear'+side,rig['ear'+side],[.156,.336,s*.067],4)
    for i,(a,b) in enumerate(zip(rig['tail'],rig['tail'][1:])):
        add('tail '+str(i+1),a,b,0 if i==0 else i+7)
    for i,key in enumerate(['fl','fr','hl','hr']):
        a,b,c,e=rig[key]
        add(key+' upper',a,b,2 if i<2 else 0)
        add(key+' lower',b,c,14+3*i)
        add(key+' paw',e,[e[0]+.018,.009,e[2]],15+3*i if i<2 else 24+i)
    for i,key in enumerate(['hl','hr']):add(key+' hock',*rig[key][2:],21+3*i)
    assert len(specs)==28
    arm=bpy.data.armatures.new('V6 anatomical pivots')
    obj=bpy.data.objects.new('V6 • 28 rest joints',arm)
    group.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bones=[]
    for name,start,end,parent in specs:
        b=arm.edit_bones.new(name)
        b.head=start;b.tail=end
        bones.append(b)
    for b,(_,_,_,parent) in zip(bones,specs):
        if parent is not None:b.parent=bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.hide_set(True)
    for i,(name,*_) in enumerate(specs):
        vg=ob.vertex_groups.new(name=name)
        rows,cols=np.where(d['ind']==i)
        for row,col in zip(rows,cols):
            weight=d['val'][row,col]
            if weight>0:vg.add([int(row)],float(weight),'REPLACE')
    mod=ob.modifiers.new('Skin • V6','ARMATURE');mod.object=obj
    for o in list(bpy.data.collections['04_Registered_Optics'].all_objects):
        if 'Caruncle' in o.name or 'meniscus' in o.name:o['contact']='Lid contact in the web rig'
        o.vertex_groups.new(name=specs[4][0]).add(list(range(len(o.data.vertices))),1,'REPLACE')
        o.modifiers.new('Rigid • cranium','ARMATURE').object=obj
    return obj

def shape_keys(ob,d):
    ob.shape_key_add(name='Basis')
    p=d['p'].astype(float)
    f=json.loads(str(d['face']))
    side=np.sign(p[:,2])
    a=f['orbitAngle']
    c,s=np.cos(a),np.sin(a)
    x,y,z=(p*[1,1,1]-np.array(f['eyeL'])).T
    u=(np.abs(p[:,2])-f['eyeL'][2])*c-x*s
    k=f['globeRadius']**2-u*u
    def sag(v):return np.sqrt(np.maximum(1e-9,k-v*v))
    for j,name in enumerate(['Blink','Happy squint']):
        v=d['lids'][:,3]
        t=np.clip((abs(v)-.84)/.16,0,1)
        seal=t*t*(3-2*t)
        dy=d['lids'][:,j]-.000041*np.sign(v)*seal
        depth=sag(y+dy)-sag(y)+.000083*seal*(v>0)
        key=ob.shape_key_add(name=name,from_mix=False)
        key.value=0.0
        key.data.foreach_set('co',(p+np.c_[c*depth,dy,s*side*depth]).astype('f').ravel())

def strands(name,group,points,radii,rgb):
    count,steps,_=points.shape
    data=bpy.data.hair_curves.new(name)
    obj=bpy.data.objects.new(name,data)
    group.objects.link(obj)
    data.add_curves([steps]*count)
    data.position_data.foreach_set('vector',points.astype('f').ravel())
    data.attributes.new('radius','FLOAT','POINT').data.foreach_set('value',radii.astype('f').ravel())
    data.attributes.new('pigment','FLOAT_COLOR','POINT').data.foreach_set('color',
        np.c_[rgb.reshape(-1,3),np.ones(count*steps)].astype('f').ravel())
    mat=material(name+' • fibres',(.58,.58,.56),.46)
    nt=mat.node_tree
    a=nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name='pigment';a.location=(-560,210)
    nt.links.new(a.outputs['Color'],nt.nodes['Principled BSDF'].inputs['Base Color'])
    data.materials.append(mat)
    return obj

def rest_groom(d,ob,group,image):
    rng=np.random.default_rng(409)
    p,t=d['p'],d['t']
    a,b,c=p[t].transpose(1,0,2)
    areas=np.linalg.norm(np.cross(b-a,c-a),axis=1)
    areas[d['length'][t].mean(axis=1)<.08]=0
    areas[d['params'][t,1].max(axis=1)>.22]=0
    areas[d['params'][t,3].max(axis=1)>.19]=0
    count=108000
    idx=rng.choice(len(t),size=count,p=areas.astype(float)/areas.astype(float).sum())
    weights=rng.dirichlet([1,1,1],count)
    interp=lambda z:np.einsum('ij,ij...->i...',weights,z[t[idx]])
    normalize=lambda a:a/np.maximum(1e-7,np.linalg.norm(a,axis=1)[:,None])
    n=normalize(interp(d['n']))
    flow=normalize(interp(d['flow'])+rng.normal(0,.1,n.shape))
    start=interp(p)
    steps=np.linspace(0,1,5)[None,:,None]
    length=interp(d['length'])*rng.uniform(.0056,.012,count)
    shape=flow[:,None,:]*steps*.95+n[:,None,:]*steps*(.54-.23*steps)
    points=start[:,None,:]+length[:,None,None]*shape
    points[:,:,1]=np.maximum(points[:,:,1],0)
    uv=np.einsum('ij,ijk->ik',weights,d['uv'][idx])
    buf=np.empty(2048*2048*4,'f')
    image.pixels.foreach_get(buf)
    pix=np.clip((uv*2048).astype(int),0,2047)
    roots=buf.reshape(2048,2048,4)[2047-pix[:,1],pix[:,0],:3]
    colour=roots[:,None,:]*(1-.24*steps)*rng.uniform(.87,1.1,(count,1,1))
    radius=rng.uniform(.000028,.000066,(count,1))*(1-.96*steps[0,:,0]**1.4)
    groom=strands('Rest groom • 108000',group,points,radius,colour)
    groom.data.surface=ob;groom.data.surface_uv_map='Tabby'
    groom.data.attributes.new('surface_uv_coordinate','FLOAT2','CURVE').data.foreach_set(
        'vector',np.c_[uv[:,0],1-uv[:,1]].astype('f').ravel())
    # A static artist reference. Runtime deformation uses root weights and aFurFlow.
    f=json.loads(str(d['face']))
    paths=[]
    t0=np.linspace(0,1,16)[:,None]
    for side,s in [('L',1),('R',-1)]:
        for k,base in enumerate(f['follicles' if s==1 else 'folliclesR']+f['brow'+side]):
            root=np.array(base)
            if k<16:
                row=k/15
                phi=np.sin(k*4.39+s*.74)
                spread=.056+.034*np.sin(k*2.09+.61*s)**2+.011*(1-row)
                tip=root+[-.008-.012*row+.007*phi,.009-.038*row+.008*phi,s*spread]
                mid=root+[.015+.003*phi,.013-.021*row+.005*phi,s*spread*.46]
            else:
                j=k-16
                tip=root+[-.004+j*.003,.027+.008*np.sin(j*4+s),s*(.009+.009*j)]
                mid=.5*(root+tip)+[.008,.009,-s*.003]
            paths.append((1-t0)**2*root+2*t0*(1-t0)*mid+t0*t0*tip)
    strands('Vibrissae • 32 + 6',group,np.array(paths),np.tile(.000122*(1-.92*t0.ravel()**2),(38,1)),
        np.ones((38,16,3))*.89)

def finish(ob,d,w,out):
    mat=ob.data.materials[0]
    nt=mat.node_tree
    shader=nt.nodes.get('Principled BSDF')
    images=[]
    for i,key in enumerate(['silver','grain','rough']):
        image=bpy.data.images.load(str(w/(key+'.jpg')))
        if i:image.colorspace_settings.name='Non-Color'
        image.pack();image.filepath='//'+key+'.jpg'
        images.append(image)
        node=nt.nodes.new('ShaderNodeTexImage')
        node.image=image;node.location=(-1000,350-i*330)
        if i==1:
            normal=nt.nodes.new('ShaderNodeNormalMap');normal.location=(-430,-130)
            normal.inputs['Strength'].default_value=.53
            nt.links.new(node.outputs[0],normal.inputs[1])
            nt.links.new(normal.outputs[0],shader.inputs['Normal'])
        else:nt.links.new(node.outputs[0],shader.inputs['Base Color' if i==0 else 'Roughness'])
    for name,color in [('Iris • graphite clay',(.135,.178,.118,1)),('Lacrimal corner',(.088,.038,.03,1))]:
        bpy.data.materials[name].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=color
    shape_keys(ob,d)
    skeleton(ob,d,ob.users_collection[0])
    rest_groom(d,ob,collect('07_Rest_Groom'),images[0])
    bpy.context.scene['stage']='B • web rig rest, static guide curves'
    bpy.context.scene['groom_note']='Rest pose only. Hide collection 07 before posing the skin. Interactive dynamics live in the web asset.'
    bpy.context.view_layer.objects.active=ob
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':area.spaces.active.shading.color_type='TEXTURE'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Ruirui.blend'),compress=True)
