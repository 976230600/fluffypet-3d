"""Periorbital loops, scleral cup and optical section. Coordinates in the orbital frame."""
from patches import *
YAW=radians(14)
R=13.4
LIMBUS=10.75
A=10.87
BASE=sqrt(R*R-LIMBUS*LIMBUS)

def frame(s,u,v,d):
    return V((205.4+d*cos(YAW)-u*sin(YAW),270.7+v,s*(22.7+u*cos(YAW)+d*sin(YAW))))

def edge(s,t):
    f,g=cos(t),sin(t)
    u=A*f
    # Rounded lower lid, oblique flatter upper lid. At the medial
    # commissure the two tracks meet below the iris equator.
    v=1.57*f+(7.93+.12*s if g>0 else 8.52)*g*(1-.26*f*f)
    v-=.57*bell(f,-.94,.14)+.68*max(0,g)*f+.81*max(0,g)**6
    if g>0:
        v-=.67*bell(f,.59,.43)*smooth(0,.4,g)
    return u,v

def depth(u,v):
    return sqrt(max(.1,R*R-u*u-v*v))

def socket(c,outer,s):
    side='L' if s>0 else 'R'
    name='Tissue_Eye'+side+'_Assembly'
    def names(i):
        return name+('.Superior lid' if 12<i<=28 else '.Inferior lid')
    ts=[(i-12)*TAU/32 for i in range(32)]
    def lid(t,inflate,offset):
        u,v=edge(s,t)
        upper=sin(t)>0
        f,g=cos(t),sin(t)
        d=depth(u,v)+offset
        d+=.8*max(0,inflate-1)*(.35 if upper else -.3)
        return frame(s,u+inflate*f,v+inflate*g,d)
    a=outer
    for blend in [.32,.64,.86]:
        arr=[]
        for i,t in enumerate(ts):
            dest=lid(t,2.65,1.05)
            pt=c.v[outer[i]].lerp(dest,blend)
            pt.x+=(2.55 if sin(t)>0 else .94)*sin(blend*pi)*abs(sin(t))
            arr.append(pt)
        a=c.extend(names,a,arr)
    for shift,rise in [(2.95,.97),(2.32,1.23),(1.57,1.54),(.67,1.45),(.13,1.29),(-.10,.96),(.0,.22)]:
        a=c.extend(names,a,[lid(t,shift,rise) for t in ts])
        if shift==.67:
            c.samples['margin'+side]=a
        if shift==.0:
            c.samples['aperture'+side]=a
    # Reflect inside the conjunctival fornix, then wrap around the entire globe.
    for f in [.12,.32,.55,.76,1]:
        def socket_point(t):
            u,v=edge(s,t)
            r=sqrt(u*u+v*v)
            theta=atan2(r,depth(u,v))
            q=theta+(pi*.52-theta)*f
            ang=atan2(v,u)
            rad=R+.16+.45*f
            return frame(s,rad*sin(q)*cos(ang),rad*sin(q)*sin(ang),rad*cos(q))
        a=c.extend(name+'.Fornix',a,[socket_point(t) for t in ts])
    for q in [1.92,2.25,2.58,2.88]:
        a=c.extend(name+'.Fornix',a,[frame(s,14*sin(q)*cos(t),14*sin(q)*sin(t),14*cos(q)) for t in ts])
    c.cap(name+'.Fornix',a,frame(s,0,0,-14))

def seat_at_margin(ob,surface):
    """Conform the two contact strips to the subdivided lid, not the control cage."""
    apply_subdivision(ob)
    mesh=ob.data
    # The narrowest clearance is between cornea and tarsal rim.
    for v in mesh.vertices:
        point,normal,_,_=surface.find_nearest(v.co)
        d=(v.co-point).dot(normal)
        if d<.000022:
            v.co+=normal*(.000022-d)
    mesh.update()

def optics(col,skin):
    from mathutils.bvhtree import BVHTree
    surface=BVHTree.FromObject(skin,bpy.context.evaluated_depsgraph_get())
    scl=material('Unpigmented sclera',(.37,.38,.36),.38)
    iris=material('Iris • graphite clay',(.118,.128,.118),.48)
    pupil=material('Pupillary aperture',(.012,.011,.011),.32)
    duct=material('Lacrimal corner',(.25,.194,.167),.39)
    glass=material('Corneal surface • IOR 1.376',(.95,.95,.95),.08)
    nt=glass.node_tree
    p=nt.nodes.get('Principled BSDF')
    p.inputs['IOR'].default_value=1.376
    p.inputs['Transmission Weight'].default_value=1
    # Limit internal reflection in the neutral study while retaining the optical interface.
    out=nt.nodes.get('Material Output')
    trans=nt.nodes.new('ShaderNodeBsdfTransparent')
    mix=nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value=.995
    nt.links.new(trans.outputs[0],mix.inputs[1])
    nt.links.new(p.outputs[0],mix.inputs[2])
    nt.links.new(mix.outputs[0],out.inputs[0])
    for s in (1,-1):
        side='L' if s>0 else 'R'
        root='Eye'+side+' • '
        sub=collect('Tissue_Eye'+side+'_Assembly',col)
        def annuli(name,mat,levels,capfirst=False,caplast=False):
            cage=Cage()
            last=None
            for u,v,d,off in levels:
                ring=cage.ring(frame(s,u*cos(i*TAU/64)+off,v*sin(i*TAU/64),d-.28) for i in range(64))
                if last is None:
                    if capfirst: cage.cap(name,ring)
                else: cage.link(name,last,ring)
                last=ring
            if caplast: cage.cap(name,last)
            return object_mesh(root+name,cage.v,cage.f,sub,mat,1)
        q0=atan2(LIMBUS,BASE)
        annuli('Sclera',scl,[(R*sin(q),R*sin(q),R*cos(q),0) for q in np.linspace(pi-.08,q0,24)],True)
        annuli('Iris bowl',iris,[(10.79,10.79,BASE,0),(10.51,10.51,BASE+.06,0),(9.6,9.6,BASE-.10,-.23),
               (7.6,8.4,BASE-.33,-.85),(5.30,6.7,BASE-.57,-1.42),(4.99,6.31,BASE-.53,-1.48),
               (4.95,6.25,BASE-.70,-1.48)])
        annuli('Pupil • recessed',pupil,[(5.26,6.64,BASE-.87,-1.48),(4,5.7,BASE-1,-1.48)],False,True)
        dome=[(r,r,depth(r,0)+.38*(1-(r/LIMBUS)**2),0) for r in np.linspace(.35,LIMBUS,19)]
        cor=annuli('Corneal dome',glass,dome+[(r,r,d-.22,0) for r,_,d,_ in dome[::-1]],True,True)
        cor.visible_shadow=False
        glass.diffuse_color=(.115,.12,.12,.18)
        tear=[]
        for t in np.linspace(-2.88,-.19,24):
            u,v=edge(s,t)
            tear.append(frame(s,.968*u,.962*v,depth(u,v)+.42))
        tear_mesh=sweep(root+'Tear meniscus',tear,[.04+.19*sin(i*pi/23)**.5 for i in range(24)],sub,glass,8)
        membrane=[]
        for u,v in [(-10.42,-2.72),(-10.2,-2.96),(-9.98,-3.27),(-9.76,-3.77),(-9.18,-4.5)]:
            membrane.append(frame(s,u,v,depth(u,v)+.25))
        duct_mesh=sweep(root+'Caruncle + nictitating fold',membrane,[.18,(.76,.32),(.95,.38),(.93,.32),.18],
              sub,duct,12,1,(0,1,0))
        seat_at_margin(tear_mesh,surface)
        seat_at_margin(duct_mesh,surface)
