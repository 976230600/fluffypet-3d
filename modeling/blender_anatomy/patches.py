"""A single indexed subdivision cage. The tissue labels partition faces, never points."""
from math import pi, sin, cos, exp, sqrt, atan2, radians
from mathutils import Vector as V
import bpy
import bmesh
import numpy as np

TAU = 2*pi
def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)

def bell(u,c,w):
    return exp(-((u-c)/w)**2)

def roll(r,n):
    n %= len(r)
    return r[n:]+r[:n]

def perimeter(i,j,w,h):
    """Cyclic indices for a rectangular opening in a patch."""
    return ([(i+t,j) for t in range(w)]+[(i+w,j+t) for t in range(h)]+
            [(i+w-t,j+h) for t in range(w)]+[(i,j+h-t) for t in range(h)])

def loop(rows,i,j,w,h):
    return [rows[y][x%len(rows[y])] for x,y in perimeter(i,j,w,h)]

class Cage:
    def __init__(self):
        self.v=[]
        self.f=[]
        self.labels=[]
        self.samples={}

    def point(self,p):
        self.v.append(V(p))
        return len(self.v)-1

    def ring(self,points):
        return [self.point(p) for p in points]

    def face(self,name,*face):
        assert len(set(face))==len(face)
        self.f.append(face)
        self.labels.append(name)

    def link(self,name,a,b):
        assert len(a)==len(b),(name,len(a),len(b))
        for i in range(len(a)):
            self.face(name if isinstance(name,str) else name(i),a[i-1],a[i],b[i],b[i-1])

    def extend(self,name,a,points):
        b=self.ring(points)
        self.link(name,a,b)
        return b

    def cap(self,name,a,pt=None):
        p=self.point(pt if pt is not None else sum((self.v[k] for k in a),V())/len(a))
        for i in range(len(a)):
            self.face(name,p,a[i-1],a[i])

    def reduce(self,name,a,points):
        """2:1 transition. Keep extraordinary vertices away from moving folds."""
        b=self.ring(points)
        assert len(a)==len(b)*2
        for i in range(len(b)):
            self.face(name,b[i-1],a[2*i-2],a[2*i-1])
            self.face(name,b[i-1],a[2*i-1],a[2*i],b[i])
        return b

    def grid(self,name,rows,holes=(),cyclic=True):
        for j,(a,b) in enumerate(zip(rows,rows[1:])):
            for i in range(len(a)-int(not cyclic)):
                if any((i-x)%len(a)<w and y<=j<y+h for x,y,w,h in holes):
                    continue
                k=(i+1)%len(a)
                self.face(name if isinstance(name,str) else name(i,j),a[i],a[k],b[k],b[i])

    def used(self,group=None):
        return [f for f,n in zip(self.f,self.labels) if group is None or n==group]

def collect(name,parent=None):
    c=bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c

def material(name,rgb,rough=.62):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*rgb,1)
    p.inputs['Roughness'].default_value=rough
    if rough>=.5:
        ao=m.node_tree.nodes.new('ShaderNodeAmbientOcclusion')
        ao.inputs['Color'].default_value=(*rgb,1)
        ao.inputs['Distance'].default_value=.014
        ao.samples=8
        ao.location=(-300,380)
        m.node_tree.links.new(ao.outputs[0],p.inputs['Base Color'])
    return m

def object_mesh(name,verts,faces,collection,mat=None,sub=0,recalc=True):
    # Author in millimetres, store in metres as in the rest rig.
    ix=sorted(set(v for f in faces for v in f))
    ids={v:i for i,v in enumerate(ix)}
    me=bpy.data.meshes.new(name)
    me.from_pydata([V(verts[v])*.001 for v in ix],[],[tuple(ids[v] for v in f) for f in faces])
    me.update()
    if recalc:
        bm=bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
    ob=bpy.data.objects.new(name,me)
    collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=bool))
    if sub:
        mod=ob.modifiers.new('Catmull-Clark • support loops','SUBSURF')
        mod.levels=mod.render_levels=sub
        mod.show_only_control_edges=True
    return ob

def apply_subdivision(ob):
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.modifier_apply(modifier=ob.modifiers[0].name)

def sweep(name,coords,rs,col,mat,n=10,sub=1,pole=(0,0,1)):
    """Variable elliptical sections in successive planes perpendicular to the guide."""
    c=Cage()
    a=None
    points=list(map(V,coords))
    axis=V(pole)
    for j,(p,r) in enumerate(zip(points,rs)):
        t=(points[min(j+1,len(points)-1)]-points[max(j-1,0)]).normalized()
        if abs(t.dot(axis))>.97:
            axis=V((1,0,0)) if abs(t.x)<.9 else V((0,1,0))
        axis=(axis-t*t.dot(axis)).normalized()
        side=t.cross(axis)
        u,v=(r,r) if isinstance(r,(float,int)) else r
        b=c.ring(p+axis*(u*cos(i*TAU/n))+side*(v*sin(i*TAU/n)) for i in range(n))
        if a is None:
            c.cap(name,b)
        else:
            c.link(name,a,b)
        a=b
    c.cap(name,b)
    return object_mesh(name,c.v,c.f,col,mat,sub)
