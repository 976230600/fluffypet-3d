"""Check the final bind surface, including relief of the upper lid in mm."""
from pathlib import Path
import json
import numpy as np
from scipy.optimize import brentq
from scipy.spatial import cKDTree
import trimesh
import kitten as sculpt


def lid_relief(mesh, p):
    """Intersect each eye ray with the decimated triangles. Measure from
    that hit along the local normal to a reference field without the fold.
    """
    a, b, c = mesh.triangles.transpose(1, 0, 2)
    b, c = b-a, c-a
    det = b[:,1]*c[:,2]-b[:,2]*c[:,1]
    valid = np.abs(det)>1.e-10
    det = np.where(valid,det,1)
    def surface_x(y,z):
        l = ((y-a[:,1])*c[:,2]-(z-a[:,2])*c[:,1])/det
        r = ((z-a[:,2])*b[:,1]-(y-a[:,1])*b[:,2])/det
        hits = valid & (r>=0) & (l>=0) & (l+r<=1)
        return np.max((a[:,0]+l*b[:,0]+r*c[:,0])[hits])
    heights, overhang = [], []
    for dx in range(-7,8):
        u = dx/p['eyeRx']
        z = p['eyeSep']+dx
        eye_y = p['eyeY']-sculpt.HEAD_DROP+sculpt.EYE_SLOPE*dx
        # Compare the actual upper contour at 7–13 mm above the
        # central corneal line. Sampling is in the finished mesh frame.
        ridge = max(surface_x(eye_y+h,z) for h in np.arange(7,13.01,.5))
        overhang.append(ridge-surface_x(eye_y,z))
        # Compare the local fold against the field before floor alignment.
        y = eye_y+p['eyeRy']*sculpt.lid_margin(u)+2.32-.7
        x = surface_x(y,z)
        point = np.array([x,y+.7+sculpt.HEAD_DROP,z])
        def baseline(q):
            return sculpt.head(*q,p,lid_mm=0.)
        n = np.array([baseline(point+e)-baseline(point-e) for e in np.eye(3)*.01])
        n /= np.linalg.norm(n)
        heights.append(brentq(lambda t:baseline(point-t*n),0,4))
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


def check():
    p = json.loads(Path(__file__).with_name('shape.json').read_text())
    with np.load(sculpt.WORK/'Dango.npz',allow_pickle=False) as data:
        v = data['points'].astype(float)*1000
        mesh = trimesh.Trimesh(v,data['tri'],process=False)
        bone = data['bones'][:,0]
        face = json.loads(data['face'].item())
        rig = json.loads(data['rig'].item())
        groom = data['params']
    x,y,z = v.T
    sym = np.percentile(cKDTree(v).query(v*[1,1,-1])[0],99)
    feet = [min(y[(x*a>0)&(z*b>0)]) for a in (1,-1) for b in (1,-1)]
    relief,overhang = lid_relief(mesh,p)
    hollow = temple_hollow(mesh)
    assert hollow < .75, hollow
    assert min(overhang)>=1.4 and max(overhang)<=2.2,overhang
    assert 8.3 < mesh.volume/1.e6 < 8.5
    assert mesh.is_volume and mesh.body_count==1 and mesh.euler_number==2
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
    patches = []
    for sign in (-1,1):
        patch = (x>200)&(np.abs(y-eye_y)<7)&(np.abs(sign*z-eye_z)<7)
        plane = np.column_stack([sign*z[patch],y[patch],np.ones(sum(patch))])
        patches.append(np.rad2deg(np.arctan(-np.linalg.lstsq(plane,x[patch],rcond=None)[0][0])))
    shoulder = 2*np.max(z[(x>60)&(x<120)&(y>125)&(y<218)])
    hips = 2*np.max(z[(x>-130)&(x<-73)&(y>125)&(y<218)])
    waist = 2*np.max(z[(x>-47)&(x<-20)&(y>125)&(y<218)])
    muzzle = 2*max(z[(x>217)&(hy>243)&(hy<263)])
    dome = crown-max(y[(x>138)&(np.abs(z-22)<1.5)])
    arc = [max(z[(x>141)&(np.abs(hy-h)<1.8)]) for h in (245,270,290)]
    assert dome>2.5 and 48<=muzzle<=56,(dome,muzzle)
    assert arc[1]-arc[0]>2 and 2<arc[1]-arc[2]<7,arc
    assert 157<waist<170 and waist>hips>=150 and 151<shoulder<173,(waist,hips,shoulder)
    assert 136<=width<=141 and 98<=height<=110,(width,height)
    assert 1.29<=width/height<=1.35 and .82<=width/chest<=.855,(width,height,chest)
    # Match these slices to the calipers in the GLB regression suite.
    forehead = [max(x[(np.abs(z)<6)&(np.abs(hy-h)<1.8)]) for h in (290,305,315)]
    metatarsus = [np.ptp(z[(x<0)&(z>0)&(np.abs(y-h)<1.4)]) for h in (32,42,52)]
    heel = [min(y[(np.abs(x-117-u)<.92)&(np.abs(z-rig['fl'][3][2]*1000)<4)]) for u in (-17,-20,-24)]
    assert 7 < forehead[0]-forehead[1] < 14 and forehead[1]-forehead[2] > 8
    assert all(36 < w < 42 for w in metatarsus)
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
    assert 42<=ear_height<=45 and 15.5<=projection<=17.0
    assert 1.18<=rx/ry<=1.22 and 5<=angle<=7.5
    assert 10.9<=rx*1000<=11.2 and 9.1<=ry*1000<=9.5
    bridge = 2*(eye_z-rx*1000)
    assert 24.5<=eye_z<=26.5 and 1.10<=bridge/(2000*rx)<=1.22
    lip = [sculpt.lip_height(w) for w in (0,4,8,12,14)]
    assert max(lip)-min(lip)<1.3 and 0<lip[3]-lip[2]<.3
    cheek_y=y[np.argmax(np.where(cheek,z,-np.inf))]
    assert 234<cheek_y<244 and cheek_y<eye_y-16
    eye_plane_width=2*max(z[(x>141)&(np.abs(y-eye_y)<1.8)])
    assert 132<eye_plane_width<137 and width-eye_plane_width>3
    covered = .5*(1-sculpt.LID_CREST*ry/rx)
    assert .16<=covered<=.18
    assert min(patches)>=9 and max(patches)<=13, patches
    assert sym==0 and max(np.abs(feet))==0
    # Intersect the sagittal seam. A flat flank can have long triangles
    # spanning the entire sample band, especially near the sacrum.
    edges=mesh.edges_unique
    a,b=v[edges[np.all(np.abs(z[edges])<1e-5,axis=1)]].transpose(1,0,2)
    back,belly=[],[]
    for sample in range(-90,61,15):
        sel=(np.minimum(a[:,0],b[:,0])<sample)&(np.maximum(a[:,0],b[:,0])>=sample)
        u=(sample-a[sel,0])/(b[sel,0]-a[sel,0])
        column=a[sel,1]+u*(b[sel,1]-a[sel,1])
        back.append(max(column))
        belly.append(min(column))
    assert 78<=min(belly)<=90 and min(belly)<belly[-1]-7, belly
    assert max(back[3:8])>back[0]+3 and min(-np.diff(back,n=2))>-3,back
    wrist=np.ptp(z[(x>80)&(x<135)&(y>30)&(y<60)&(z>0)])
    paw=np.ptp(z[(x>88)&(x<154)&(y<25)&(z>0)])
    tip=np.ptp(z[(bone==13)&(y>400)])
    assert 41<wrist<46 and 45<paw<50 and 35<tip<40
    metrics = dict(back_y_mm=back,abdomen_y_mm=belly,volume_litres=mesh.volume/1e6,
                   forearm_width_mm=wrist,front_paw_width_mm=paw,tail_tip_width_mm=tip,
                   vertices=len(v),triangles=len(mesh.faces),watertight=bool(mesh.is_watertight),
                   components=int(mesh.body_count),euler=int(mesh.euler_number),symmetry_p99_mm=sym,
                   feet_mm=feet,lid_relief_mm=relief,brow_overhang_mm=overhang,
                   iris_top_coverage=covered,temple_hollow_mm=hollow,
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
                   nose_projection_mm=projection,eye_rx_mm=rx*1000,eye_ry_mm=ry*1000,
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
