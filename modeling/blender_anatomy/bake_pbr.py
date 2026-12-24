"""Run inside Blender 5.3 on a clean reload of the approved file."""
import bpy,sys,json
from pathlib import Path
import numpy as np
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import polish
root=Path(bpy.data.filepath).parent
work=root/'work'/'stageB'
out=root.parent/'Mochi'
d=dict(np.load(work/'rig.npz'))
face=json.loads(str(d['face']))
src=bpy.data.collections['03_Unified_Skin_Clay'].objects[0]
assert len(src.data.vertices)==54918
p,t,uv=d['p'],d['t'],d['uv']
ob=bpy.data.objects.new('Ruirui • V9b',bpy.data.meshes.new('A2 • web triangulation'))
collection=bpy.data.collections.new('06_PBR_Web')
bpy.context.scene.collection.children.link(collection)
collection.objects.link(ob)
mesh=ob.data
mesh.from_pydata(p.tolist(),[],t.tolist())
mesh.update()
mesh.polygons.foreach_set('use_smooth',np.ones(len(t),dtype=bool))
mesh.uv_layers.new(name='Tabby')
chart=uv.copy()
chart[:,:,1]=1-uv[:,:,1]
mesh.uv_layers.active.data.foreach_set('uv',chart.ravel())
mesh.attributes.new('tissue','INT','FACE').data.foreach_set('value',d['zone'].astype('i'))
ob['tissues']=d['names'].tolist()
for key,array in [('aFurFlow',d['flow']),('aFurParam',d['params']),('aLid',d['lids'])]:
    vec=array.shape[1]==3
    mesh.attributes.new(key,'FLOAT_VECTOR' if vec else 'FLOAT_COLOR','POINT').data.foreach_set(
        'vector' if vec else 'color',array.astype('f').ravel())
src.hide_viewport=src.hide_render=True
bpy.ops.object.select_all(action='DESELECT')
ob.select_set(True)
bpy.context.view_layer.objects.active=ob
mat=bpy.data.materials.new('Ruirui • calibrated silver')
mat.use_nodes=True
mesh.materials.append(mat)
nt=mat.node_tree
nodes,links=nt.nodes,nt.links
shader=nodes.get('Principled BSDF')
def S(a,b,x):
    r=np.clip((x-a)/(b-a),0,1)
    return r*r*(3-2*r)
def mix(a,b,t):return a+(b-a)*t[:,None]

def fields():
    # Resolve observations on the actual welded A2 tissue triangles. Fine
    # normals use the difference from a low-pass copy in the mesh tangent frame.
    sample=dict(np.load(work/'observations.npz'))
    count=2048**2
    addresses=np.flatnonzero(sample['idx']>=0)
    tri=sample['idx'][addresses]
    assert tri.max()<len(t)
    corners=t[tri]
    w=sample['bary'][addresses]
    def interp(x):return np.einsum('ij,ij...->i...',w,x[corners])
    pos=interp(p)*1000
    x,y,z=pos.T
    az=abs(z)
    ids=d['zone'][tri]
    def zone(*tokens):
        return np.array([any(token in n for token in tokens) for n in d['names']],bool)[ids]
    mask=interp(d['params'].astype('f'));liner=interp(d['lids'].astype('f'))[:,2]
    nose=zone('Rhinarium •','Alar wing')
    alar=zone('Alar wing')
    oral=zone('Oral vestibule','Lower lip')
    pads=zone('metapodial pad','plantar pad')
    ears=zone('Pinna')
    inside=zone('Scapha','Tragus','Antihelix')
    gate=zone('Fornix')
    grain=sample['h'][addresses]
    rgb=sample['rgb'][addresses]
    front=S(179,203,x)*S(227,236,y)
    head=(x>139)&(y>249)&(az<43)&(~nose)&(~ears)
    rgb[head]=polish.face(rgb[head],pos[head],grain[head])
    # Shades roll into the chin and do not paint a second lip or nose.
    muzzle=zone('VibrissalPads','Mandible_LowerLip')
    chin=front*(1-S(236,247,y))*(1-S(14,32,az))
    rgb=mix(rgb,[.664,.655,.611],np.maximum(.49*chin,.22*muzzle))
    rgb=mix(rgb,[.018,.016,.014],np.clip(liner,0,1))
    rails=interp(np.minimum(20,np.abs(d['rail'])).astype('f'))
    eyelid=S(7.5,4.3,rails)*S(190,208,x)
    rgb=mix(rgb,[.008,.007,.006],.98*eyelid)
    rgb[gate]=[.009,.008,.006]
    normals=interp(d['n'])
    rim=zone('Helix','Henry pocket')
    rgb[ears]=polish.pinna(rgb[ears],pos[ears],normals[ears],inside[ears],rim[ears],grain[ears])
    rgb*=1-.13*front[:,None]*S(.23,.54,rgb[:,1:2])*(1-np.exp(-((y-240)/10)**2))[:,None]
    rgb*=1-.15*front[:,None]*S(.27,.64,rgb[:,1:2])
    # Carpal rings are carried around the shaft. Follow the actual web
    # as opposed to continuing the toes with a painted gap.
    sleeve=zone('extensor / carpus','crus / tarsus')
    h=y+.28*(x-np.where(x>0,102,-119))+.10*(az-40)+grain*1.35
    wband=np.minimum.reduce([abs(h-36),abs(h-61),abs(h-86)])
    rings=(1-S(3.65,7.6,wband))*S(27,35,y)*(1-S(95,109,y))*sleeve
    rgb=mix(rgb,[.019,.022,.025],.85*rings)
    foot=zone('Digit','palm')
    gaps=np.abs(az-np.where(x>0,39.6,41.6))
    seam=1-S(.18,1.16,np.minimum(gaps,abs(gaps-9.4)))
    cold=mix(np.array([[.52,.54,.55]],'f'),[.073,.076,.079],.8*seam*S(5,11,y))
    rgb=mix(rgb,cold,.77*foot*(1-S(14,28,y)))
    paws=y<54
    rgb[paws]=polish.paw(rgb[paws],pos[paws],grain[paws],pads[paws])
    # Ease the albedo through both commissures instead of outlining a polygon.
    recess=S(235.45,232.76,y-.16*z+.32*grain)*S(229.68,232.40,y-.16*z+.22*grain)
    lip=S(8.27,3.52,az+.39*grain)*S(218,223,x)
    rgb=mix(rgb,[.043,.029,.031],np.maximum(.42*oral,.88*recess)*lip)
    colour=mix(np.array([[.131,.067,.060]],'f'),[.248,.131,.115],S(244,251,y))
    colour=mix(colour,[.008,.006,.006],S(237,235,x)*alar)
    colour=mix(colour,[.015,.010,.011],(1-S(.05,.59,az))*(1-S(245,248,y)))
    # Attenuate at the edge of the shield with the measured alar contour.
    arc=252.83-.019*az**2-.38*np.exp(-.5*az*az)-y
    edge=y-243.31-.51*az-.015*az*az
    wing=9.53-az-.18*(y-249.65)**2
    silhouette=np.minimum.reduce([arc,edge,wing])
    power=S(229,234,x)
    colour=mix(colour,[.017,.014,.015],.87*(1-S(-.33,1.98,silhouette+.13*grain)))
    rgb=mix(rgb,colour,np.maximum(alar.astype('f'),S(-1.27,.24,silhouette+.22*grain)*power))
    # Coat highlights from the source exposures remain bounded indoors.
    rgb*=np.clip(1+grain[:,None]*.248,.51,1.48)
    rgb=np.clip(rgb,.003,.795)
    rough=np.clip(.853+.051*grain,.82,.88)
    rough[ears]=.78
    rough[gate]=.46
    rough[liner>.4]=.39
    rough[nose]=np.clip(.322+.052*grain[nose],.28,.36)
    rough[oral]=.35
    rough[pads]=np.clip(.528+.031*grain[pads],.50,.56)
    mesh.calc_tangents(uvmap='Tabby')
    tan=np.empty(len(mesh.loops)*3,'f');mesh.loops.foreach_get('tangent',tan)
    bit=np.empty(len(mesh.loops)*3,'f');mesh.loops.foreach_get('bitangent',bit)
    def loop_field(data):return np.einsum('ij,ijk->ik',w,data.reshape(-1,3,3)[tri])
    tvec=loop_field(tan);bvec=loop_field(bit)
    normal=d['n'].copy()
    low=normal.copy()
    u=t.ravel();v=np.roll(t,-1,axis=1).ravel()
    for i in range(4):
        avg=np.zeros_like(low);np.add.at(avg,u,low[v])
        low=avg/np.maximum(1e-6,np.linalg.norm(avg,axis=1)[:,None])
    residual=interp(normal-low)
    amp=.31+.32*(ears|nose|pads|foot|oral)
    variation=grain*(.11+.26*nose+.10*pads)
    dx=(residual*tvec).sum(1)*amp+variation
    dy=(residual*bvec).sum(1)*amp+.8*variation+.07*np.sin(5.2*x+9.7*y+z)*nose
    # Keep finely combed variation but suppress residual curvature along
    # the former sharp junction between the nose bridge and the inner brow.
    filtered=S(208,220,x)*S(250.6,255.5,y)*S(283,271,y)*S(13,6,az)
    dx*=1-.80*filtered
    dy*=1-.80*filtered
    bump=np.c_[dx,dy,np.ones(len(x),'f')]
    bump/=np.linalg.norm(bump,axis=1)[:,None]
    print('Resolved pixels',len(x),{key:float(np.median(rough[reg])) for key,reg in
          [('nose',nose),('lips',oral),('pads',pads),('fur',rough>.81)]},flush=True)
    for key,values in [('silver',rgb),('grain',.5+.5*bump),('rough',np.repeat(rough[:,None],3,axis=1))]:
        canvas=np.empty((count,3),'f')
        canvas[addresses]=values
        canvas=canvas[sample['fill']].reshape(2048,2048,3)
        np.save(work/(key+'_field.npy'),canvas)

def bake():
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=1
    scene.cycles.use_denoising=False
    scene.cycles.device='CPU'
    scene.render.bake.margin=5
    scene.render.bake.margin_type='EXTEND'
    normal=nodes.new('ShaderNodeNormalMap')
    feed=nodes.new('ShaderNodeTexImage')
    sink=nodes.new('ShaderNodeTexImage')
    for key,kind,res in [('silver','EMIT',2048),('grain','NORMAL',1024),('rough','ROUGHNESS',1024)]:
        buffer=np.load(work/(key+'_field.npy'))
        temp=bpy.data.images.new('Surface observation',2048,2048,float_buffer=True)
        temp.colorspace_settings.name='Non-Color'
        rgba=np.ones((2048,2048,4),'f')
        rgba[:,:,:3]=buffer[::-1]
        temp.pixels.foreach_set(rgba.ravel());temp.update()
        feed.image=temp
        if kind=='EMIT':
            links.new(feed.outputs[0],shader.inputs['Emission Color'])
            shader.inputs['Emission Strength'].default_value=1
        elif kind=='NORMAL':
            links.new(feed.outputs[0],normal.inputs['Color'])
            links.new(normal.outputs[0],shader.inputs['Normal'])
        else:
            links.new(feed.outputs[0],shader.inputs['Roughness'])
        image=bpy.data.images.new('A2 '+key,res,res,float_buffer=True)
        image.colorspace_settings.name='Non-Color'
        sink.image=image
        nodes.active=sink
        bpy.ops.object.bake(type=kind,normal_space='TANGENT',margin=5,use_clear=True)
        arr=np.empty(res*res*4,'f');image.pixels.foreach_get(arr)
        arr=arr.reshape(res,res,4)[::-1,:,:3]
        if key=='silver':arr=np.where(arr>.0031308,1.055*np.maximum(0,arr)**(1/2.4)-.055,12.92*arr)
        if key=='grain':arr[:,:,1]=1-arr[:,:,1]
        print('Cycles bake',key,np.percentile(arr,[10,50,90]),flush=True)
        assert np.isfinite(arr).all() and arr.max()>.25
        np.save(work/(key+'_bake.npy'),np.clip(arr*255+.5,0,255).astype('B'))
        for port in ('Emission Color','Normal','Roughness'):
            for link in list(shader.inputs[port].links):links.remove(link)
        shader.inputs['Emission Strength'].default_value=0
        bpy.data.images.remove(temp);bpy.data.images.remove(image)
    nodes.remove(sink);nodes.remove(feed);nodes.remove(normal)

if '--finish' not in sys.argv:
    if '--reuse' not in sys.argv:fields()
    bake()
else:
    from importlib import import_module
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import_module('finish_pbr').finish(ob,d,work,out)
