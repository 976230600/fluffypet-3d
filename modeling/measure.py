"""Check the final bind surface, including relief of the upper lid in mm."""
from pathlib import Path
import json
import numpy as np
from scipy.optimize import brentq
from scipy.spatial import cKDTree
import trimesh
import kitten as sculpt


def lid_relief(mesh,face,lid):
    import orbits
    heights,overhang=[],[]
    for side,key in [(1,'eyeL'),(-1,'eyeR')]:
        u,y,d=((mesh.vertices-1000*np.array(face[key]))@orbits.basis(side).T).T
        margin=(lid[:,3]==1.)&(side*mesh.vertices[:,2]>0)
        gap=d[margin]-orbits.sag(u[margin],y[margin])
        heights.extend([min(gap),max(gap)])
        for j in range(-7,8):
            patch=(np.abs(u-j)<1.2)&(y>7)&(y<16)&(d>-10)
            overhang.append(max(d[patch])-orbits.sag(j,0))
    return heights,overhang


def temple_hollow(mesh):
    """Compare the narrowest temple with the lower rim in frontal projection."""
    a,b = mesh.vertices[mesh.edges].transpose(1,0,2)
    def half_width(y):
        y-=sculpt.HEAD_DROP
        i = (a[:,1]<=y)&(y<b[:,1])&(a[:,0]>130)
        t = (y-a[i,1])/(b[i,1]-a[i,1])
        return np.max(a[i,2]+t*(b[i,2]-a[i,2]))
    rim = max(half_width(y) for y in range(302,316))
    temple = min(half_width(y) for y in range(278,302))
    return max(0.,rim-temple)


def check_transition(p):
    """Compare one-sided slopes and curvatures across both ends of the
    eyelid blending interval, including the retessellation boundary.
    Derivatives are of the signed field, millimetres in the eye frame.
    """
    import orbits
    theta=np.arange(128)*np.pi/64
    c,s=np.cos(theta),np.sin(theta)
    u,v=sculpt.lid_curve(c,s,p)
    axes=orbits.basis(1)
    pole=np.array([orbits.APEX,p['eyeY']-sculpt.HEAD_DROP,p['eyeSep']])
    worst=np.zeros(2)
    for radius in (.32,6.8,9.8):
        # Find the actual offset contour, including the inner canthus.
        r=np.full_like(u,radius)
        for _ in range(9):
            h,k=u+r*c,v+r*s
            r+=radius-sculpt.orbital_field(h,k,p)[0]
        base=orbits.project(np.c_[h,k,np.zeros_like(k)],pole,axes,p)
        x,y,z=(pole+base@axes).T
        y+=sculpt.HEAD_DROP+sculpt.FLOOR_OFFSET
        def jet(delta):
            f=[]
            for j in range(4):
                a,b,e=(axes[0][:,None]*c+axes[1][:,None]*s)*j*delta
                f.append(sculpt.head(x+a,y+b,z+e,p))
            return np.array([(-3*f[0]+4*f[1]-f[2])/(2*delta),
                (2*f[0]-5*f[1]+4*f[2]-f[3])/delta**2])
        worst=np.maximum(worst,np.max(np.abs(jet(.0005)-jet(-.0005)),axis=1))
    return worst.tolist()

def check():
    p = json.loads(Path(__file__).with_name('shape.json').read_text())
    with np.load(sculpt.WORK/'Dango.npz',allow_pickle=False) as data:
        v = data['points'].astype(float)*1000
        mesh = trimesh.Trimesh(v,data['tri'],process=False)
        bone = data['bones'][:,0]
        face = json.loads(data['face'].item())
        rig = json.loads(data['rig'].item())
        groom = data['params']
        lid = data['lids']
        uv = data['uv']
    x,y,z = v.T
    fy=y-sculpt.HEAD_SHIFT
    mouth=(x>202)&(fy>208)&(fy<245)&(abs(z)<26)
    mirror=cKDTree(v).query(v*[1,1,-1])[0]
    sym=np.percentile(mirror[~mouth],99)
    gap=2*float(sculpt.mouth_profile(1.4)[1])
    skew=float(sculpt.mouth_offset(9)-sculpt.mouth_offset(-9))
    # Compare the actual left/right rows with the lip deformation.
    liprow=mouth&(x>223)&(abs(y-(sculpt.lip_height(abs(z))-sculpt.HEAD_DROP+sculpt.mouth_offset(z)))<2)
    assert 1.8<=gap<=2.1 and 1.4<=skew<=1.6 and np.sum(mirror[liprow]>.3)>20
    assert len(sculpt.tail_samples)>=31 and 36000<=len(v)<=52000
    assert (sculpt.WEB/'dango.glb').stat().st_size<=5200000
    feet = [min(y[(x*a>0)&(z*b>0)]) for a in (1,-1) for b in (1,-1)]
    relief,overhang = lid_relief(mesh,face,lid)
    hollow = temple_hollow(mesh)
    assert hollow < 3.2, hollow
    assert min(overhang)>.3 and max(overhang)<6.5,overhang
    assert .32<min(relief)<=max(relief)<.6
    assert 6.7 <= mesh.volume/1.e6 <= 7.1
    assert mesh.is_volume and mesh.body_count==1 and mesh.euler_number==2
    # The exposed eye strips must be front-facing on the frontal UV chart.
    rim=np.abs(lid[mesh.faces,3])
    strips=(rim.max(1)>0)&(rim.max(1)<=1.)
    assert np.all(mesh.face_normals[strips,0]>0), 'Fold at eyelid transition'
    assert sym<1 and max(np.abs(feet))<.01
    # Use the same midline and cheek landmarks as the web tests. Ears,
    # whiskers and ribbons do not contribute to the skull calipers.
    hy = y+sculpt.HEAD_DROP
    cheek = (x>141)&(hy>245)&(hy<sculpt.EAR_Y)
    width = 2*np.max(z[cheek])
    center = (np.abs(z)<9)&(x>135)
    crown = np.max(y[center])
    chin = np.min(y[center&(x>200)])
    height = crown-chin
    chest = 2*np.max(z[(x>64)&(x<110)&(y>135)&(y<215)])
    ear_height = max(hy[bone==6])-sculpt.EAR_Y
    # Measure the separate field before the root is fused into the vault.
    # The projection spans both edges of the curved blade, at 0.05 mm pitch.
    u,vv = np.ix_(np.arange(115.,190.,.25),np.arange(0.,75.,.05))
    ear_slice = sculpt.pinna(u,sculpt.EAR_Y,vv,p)
    lateral = vv.ravel()[(ear_slice<=0).any(axis=0)]
    ear_width = np.ptp(lateral)
    rx,ry,slope = face['eyeShapeL']
    eye_x,eye_y,eye_z = np.array(face['eyeL'])*1000
    angle = np.rad2deg(np.arctan(slope*ry/rx))
    projection = face['nose'][0]*1000-eye_x
    patches = [np.degrees(face['orbitAngle'])]*2
    shoulder = 2*np.max(z[(x>60)&(x<120)&(y>125)&(y<218)])
    hips = 2*np.max(z[(x>-130)&(x<-73)&(y>125)&(y<218)])
    waist = 2*np.max(z[(x>-47)&(x<-20)&(y>125)&(y<218)])
    muzzle = 2*max(z[(x>face["nose"][0]*1000-12.7)&(hy>243)&(hy<263)])
    dome = crown-max(y[(x>138)&(np.abs(z-22)<1.5)])
    arc = [max(z[(x>141)&(np.abs(hy-h)<1.8)]) for h in (245,270,290)]
    assert 2.4<dome<5.5 and 56<=muzzle<=62,(dome,muzzle)
    assert arc[1]-arc[0]>1 and 1<arc[1]-arc[2]<6,arc
    assert 124<waist<136 and 134<hips<146 and waist+6<min(hips,shoulder) and 150<shoulder<156,(waist,hips,shoulder)
    assert 140<=width<=145 and 98<=height<=110,(width,height)
    assert 1.32<=width/height<=1.45 and .91<=width/chest<=.96,(width,height,chest)
    # Match these slices to the calipers in the GLB regression suite.
    forehead = [max(x[(np.abs(z)<6)&(np.abs(hy-h)<1.8)]) for h in (290,305,315)]
    metatarsus = [np.ptp(z[(x<0)&(z>0)&(np.abs(y-h)<1.4)]) for h in (32,42,52)]
    heel = [min(y[(np.abs(x-117-u)<.92)&(np.abs(z-rig['fl'][3][2]*1000)<4)]) for u in (-17,-20,-24)]
    assert 7 < forehead[0]-forehead[1] < 14 and forehead[1]-forehead[2] > 8
    assert all(27 < w < 37 for w in metatarsus)
    assert heel[0] < heel[1] < heel[2] and heel[2]-heel[0] > 2
    # Use the measured lower surface of each paw. For each dome compare
    # its contact patch and the median height in the adjacent furred web.
    pads={}
    for limb in ('fl','fr','hl','hr'):
        foot=np.array(rig[limb][3])*1000
        px,pz=x-foot[0],z-foot[2]
        values=[]
        for a,b in [(-6,0),(13.6,4.45),(13.6,-4.45),(8.3,12),(8.3,-12)]:
            radius=np.hypot(px-a,pz-b)
            contact=np.min(y[radius<(5 if b==0 else 2)])
            web=y[(radius<(11 if b==0 else 6))&(groom[:,3]<.01)&(y<3.55)]
            assert contact==0 and len(web)>=3
            values.append(float(np.median(web)-contact))
        pads[limb]=values
        assert 2.9<=values[0]<=3.2 and all(2.6<=h<=3.2 for h in values[1:]),values
    assert 38<=ear_height<=42 and 23.5<=projection<=25.5 and 212<=eye_x<=214
    assert .76<=ry/rx<=.78 and 6.8<=angle<=8.2
    assert 11.8<=rx*1000<=12.1 and 9.1<=ry*1000<=9.25
    bridge = 2*(eye_z-rx*1000)
    assert 24.5<=eye_z<=26.5 and 1.05<=bridge/(2000*rx)<=1.22
    lip = [sculpt.lip_height(w) for w in (0,4,8,12,14)]
    assert 1.25<max(lip)-min(lip)<1.6 and lip[4]<lip[3]<lip[2]
    cheek_y=y[np.argmax(np.where(cheek,z,-np.inf))]
    assert 234<cheek_y-sculpt.HEAD_SHIFT<246 and cheek_y<eye_y-12
    eye_plane_width=2*max(z[(x>141)&(np.abs(y-eye_y)<1.8)])
    assert 135<eye_plane_width<141 and width-eye_plane_width>1.4
    # Compare the new medial arc with the same aperture at zero lift.
    phi=np.linspace(-np.pi,np.pi,721)
    c,s=np.cos(phi),np.sin(phi)
    lift=sculpt.lid_curve(c,s,p)[1]-sculpt.lid_curve(c,s,{**p,'medialLift':0.})[1]
    assert .35<=lift.max()<=.45 and np.all(lift[(s<=0)|(c>=0)]==0.)
    covered = face["lidCoverage"]
    assert .155<=covered<=.175
    assert min(patches)>=6.5 and max(patches)<=8, patches
    assert sym==0 and max(np.abs(feet))==0
    # Intersect the sagittal seam. A flat flank can have long triangles
    # spanning the entire sample band, especially near the sacrum.
    edges=mesh.edges_unique
    a,b=v[edges[np.all(np.abs(z[edges])<1e-5,axis=1)]].transpose(1,0,2)
    back,belly=[],[]
    for sample in range(-150,121,15):
        sel=(np.minimum(a[:,0],b[:,0])<sample)&(np.maximum(a[:,0],b[:,0])>=sample)
        u=(sample-a[sel,0])/(b[sel,0]-a[sel,0])
        column=a[sel,1]+u*(b[sel,1]-a[sel,1])
        back.append(max(column))
        belly.append(min(column))
    # A sagittal caliper separates the belly from the near and far thighs.
    loin=max(back[6:11])
    withers=max(back[14:16])
    flank=max(belly[6:9])
    sternum=min(belly[12:16])
    assert 263<loin<271 and 251<withers<259 and crown>withers+50,back
    assert 27<loin-back[0]<39 and np.diff(back[:7]).min()>0,back
    assert 116<sternum<124 and 134<flank<144 and 12<flank-sternum<23,belly
    wrist=np.ptp(z[(x>80)&(x<135)&(y>30)&(y<60)&(z>0)])
    paw=np.ptp(z[(x>88)&(x<154)&(y<25)&(z>0)])
    # Measure the bend of the tapered rest shaft at constant arc stations.
    trail=np.array(rig['tail'])*1000
    links=np.diff(trail,axis=0)
    arc_length=np.linalg.norm(links,axis=1).sum()
    chord=np.linalg.norm(trail[-1]-trail[0])
    pitch=np.degrees(np.arctan2(links[:,1],-links[:,0]))
    assert 280<arc_length<310 and chord/arc_length<.85
    assert 0<pitch[0]<15 and pitch[-1]>110 and np.all(np.diff(pitch)<39)
    tip=np.ptp(z[(bone==13)&(y>380)])
    assert 30<wrist<36 and 42<paw<45 and 28<tip<31
    jets=check_transition(p)
    assert max(jets)<.001,jets
    # The luminance split is in sRGB under neutral light. Weight triangles
    # by area so that extra topology at joints cannot skew pattern coverage.
    from PIL import Image
    pixels=np.asarray(Image.open(sculpt.WORK/'silver.jpg').convert('RGB'),float)
    assert pixels.shape==(2048,2048,3)
    sample=mesh.triangles_center
    xx,yy,_=sample.T
    sel=(xx>-131)&(xx<94)&(yy>124)&(yy<265)
    u,t=np.clip(uv.mean(axis=1)*2048,0,2047).astype(int).T
    rgb=pixels[t,u]
    body_rgb=np.average(rgb[sel],weights=mesh.area_faces[sel],axis=0)
    head=(xx>170)&(yy>214+sculpt.HEAD_SHIFT)&(yy<310+sculpt.HEAD_SHIFT)
    face_rgb=np.average(rgb[head],weights=mesh.area_faces[head],axis=0)
    for colour in (body_rgb,face_rgb):
        assert 0 < colour[2]-colour[0] < 12,colour
    coverage=np.average(rgb[sel]@[.2126,.7152,.0722]<88,weights=mesh.area_faces[sel])
    assert .58<coverage<.70,coverage
    # Actual lip recession relative to the uncompressed rest positions.
    # Undo the signed local lift for the central, full-weight patch.
    mid=(abs(z-1.4)<2)&(x>218)&(abs(y-sculpt.mouth_profile(z)[0])<.65)
    dy=y[mid]-sculpt.mouth_profile(z[mid])[0]
    radius=sculpt.mouth_profile(z[mid])[1]
    depth=max(sculpt.lip_depth(dy,radius))
    assert 1.65<depth<1.95 and max(groom[mid,0])<.01
    metrics = dict(tail_arc_mm=arc_length,tail_chord_ratio=chord/arc_length,tail_pitch_deg=pitch.tolist(),
                   head_shift_mm=sculpt.HEAD_SHIFT,section_x_mm=list(range(-150,121,15)),
                   loin_mm=loin,withers_mm=withers,sternum_mm=sternum,flank_mm=flank,
                   tuck_mm=flank-sternum,croup_drop_mm=loin-back[0],body_rgb=body_rgb.tolist(),face_rgb=face_rgb.tolist(),lip_depth_mm=depth,mouth_gap_mm=gap,lip_skew_mm=skew,tail_segments=len(sculpt.tail_samples)-1,orbit_jet_residuals=jets,dark_coat_fraction=coverage,back_y_mm=back,abdomen_y_mm=belly,volume_litres=mesh.volume/1e6,
                   forearm_width_mm=wrist,front_paw_width_mm=paw,tail_tip_width_mm=tip,
                   vertices=len(v),triangles=len(mesh.faces),watertight=bool(mesh.is_watertight),
                   components=int(mesh.body_count),euler=int(mesh.euler_number),symmetry_p99_mm=sym,
                   feet_mm=feet,lid_relief_mm=relief,brow_overhang_mm=overhang,
                   medial_lift_mm=float(lift.max()),upper_lid_drop_mm=1000*face["upperLidDrop"],iris_top_coverage=covered,temple_hollow_mm=hollow,
                   head_width_mm=width,head_height_mm=height,face_aspect=width/height,
                   chest_width_mm=chest,head_chest_ratio=width/chest,
                   crown_drop_22mm=dome,muzzle_span_mm=muzzle,cheek_profile_mm=arc,
                   shoulder_mm=shoulder,waist_mm=waist,hip_mm=hips,
                   hock_spacing_mm=2*rig['hl'][2][2]*1000,pad_relief_mm=pads,
                   chin_y_mm=chin,crown_y_mm=crown,above_eye_mm=crown-eye_y,
                   ear_height_mm=ear_height,ear_root_width_mm=ear_width,
                   ear_root_x_mm=rig['earL'][0]*1000,ear_root_y_mm=sculpt.EAR_Y-sculpt.HEAD_DROP,
                   ear_tip_x_mm=x[np.argmax(np.where(bone==6,y,-np.inf))],
                   ear_furnishing_vertices=int(np.sum(groom[:,3]<-.1)),
                   pinna_degrees=np.rad2deg(np.arctan(p['earSpread']/(p['earEnd']-sculpt.EAR_Y))),
                   corneal_pole_x_mm=eye_x,nose_x_mm=face['nose'][0]*1000,nose_projection_mm=projection,eye_rx_mm=rx*1000,eye_ry_mm=ry*1000,
                   lip_rest_y_mm=(np.asarray(lip)-sculpt.HEAD_DROP).tolist(),
                   eye_sep_mm=eye_z,intercanthal_mm=bridge,bridge_to_eye=bridge/(2000*rx),
                   eye_plane_width_mm=eye_plane_width,cheek_apex_y_mm=cheek_y,ear_opening_yaw_deg=np.degrees(face['earYaw']),
                   nose_size_mm=[1000*t for t in face['noseSize']],follicles_per_side=len(face['follicles']),
                   eye_aspect=rx/ry,eye_degrees=angle,orbit_yaw_degrees=patches,
                   aqueous_depth_mm=face['corneaDepth']*1000,
                   lower_cheek_width_mm=2*max(z[(x>150)&(hy>245)&(hy<270)]),
                   forehead_x_mm=forehead,metatarsus_width_mm=metatarsus,heel_y_mm=heel,
                   chest_bottom_mm=min(y[(x>65)&(x<110)&(np.abs(z)<10)]))
    result=json.dumps(metrics,indent=2)
    print(result)
    (sculpt.WORK/'geometry.json').write_text(result+'\n',encoding='utf-8')


if __name__=='__main__':
    check()
