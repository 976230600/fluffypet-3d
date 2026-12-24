"""Local, masked multi-view projection. No source images in the distribution.

Coordinates are annotations in a 480-wide upright proof, not baked pixels.
Only samples within the hand-labelled fur polygons can contribute. The
luminance pyramid is normalized over valid fur (no out-of-mask bleed).
"""
import json
from pathlib import Path
import numpy as np
from coat import HEAD_SHIFT
from PIL import Image, ImageDraw, ImageOps
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates
from coat import ramp, mix, dorsal_mask


class View:
    def __init__(self,path,outline,exclude,levels):
        with Image.open(path) as src:
            im=ImageOps.exif_transpose(src).convert('L')
        # Work in sensor pixels. Crop to the labelled region first.
        self.scale=im.width/480
        self.origin=np.floor(np.min(outline,axis=0)*self.scale)-2
        end=np.ceil(np.max(outline,axis=0)*self.scale)+2
        crop=im.crop((*self.origin,*end))
        mask=Image.new('L',crop.size)
        brush=ImageDraw.Draw(mask)
        def poly(points,value):
            brush.polygon(list(map(tuple,np.rint(np.array(points)*self.scale-self.origin).astype(int))),value)
        poly(outline,255)
        for points in exclude: poly(points,0)
        # Feather inwards. Disallow samples even one texel outside the
        # valid region. Normalize local exposure without lifting dark bands.
        tiny=tuple(max(8,k//4) for k in crop.size)
        valid=mask.resize(tiny,Image.Resampling.BOX)
        dist=distance_transform_edt(np.asarray(valid)>254)
        self.fade=dist.astype('f')*4/self.scale
        self.mask=np.asarray(mask)
        self.rgb=np.asarray(crop)
        from PIL import ImageFilter
        def blur(img):
            return np.asarray(img.resize(tiny,Image.Resampling.BOX).filter(
                ImageFilter.GaussianBlur(4*self.scale)),dtype='f')
        base=blur(Image.composite(crop,Image.new('L',crop.size),mask))
        self.mean=base*255/np.maximum(blur(mask),1)
        self.lo,self.hi=levels
        self.count=0

    def read(self,uv):
        q=(((uv*self.scale-self.origin)-.5).T)[::-1]
        def sample(arr,ratio=1):
            return map_coordinates(arr,q/ratio,order=1,mode='constant',output='f')
        alpha=ramp(2,10,sample(self.fade,4))
        alpha[sample(self.mask)<255]=0
        value=sample(self.rgb)
        mean=sample(self.mean,4)
        lo,hi=self.lo,self.hi
        mid=(hi+lo)*.5
        luma=(value-.26*(mean-mid)-lo)/(hi-lo)
        shade=np.clip(23+217*luma,20,246)
        return shade,alpha


# Separate safely inside fur boundaries. Optical and oral openings get
# wider exclusion polygons than their anatomical extents.
FRONT=[(109,120),(168,81),(219,74),(277,79),(313,125),(325,190),
       (322,222),(289,251),(254,263),(214,275),(160,261),(99,222),(99,182)]
HOLES=[[(141,151),(184,149),(207,188),(199,204),(155,199),(141,181)],
       [(231,190),(244,154),(289,151),(301,169),(278,201),(236,207)],
       [(195,211),(242,211),(238,231),(227,243),(252,259),(204,267),(181,257),(211,238)]]
SIDE=[(137,152),(162,106),(219,66),(255,66),(312,125),(347,125),(378,176),
      (372,216),(307,253),(257,273),(204,283),(155,251),(134,206)]
S_HOLES=[[(139,169),(175,170),(191,202),(171,216),(140,200)],
         [(211,205),(215,162),(271,151),(277,182),(240,213)],
         [(172,228),(229,222),(218,256),(239,266),(196,278),(182,250)]]
V_HOLES=[[(121,472),(164,465),(195,502),(173,522),(123,511)],
         [(223,504),(241,472),(297,460),(294,501),(249,526)],
         [(185,525),(243,529),(227,565),(251,594),(176,600),(188,566)]]
# (lateral coordinate in camera plane, height, image x and y).
FACE=[
    (-26,257,173,178),(26,257,264,181),(-14,255,195,189),(14,255,243,191),
    (-37,259,153,165),(37,259,284,167),(0,233.65,219,225),(0,220.2,219,252),
    (0,207,217,277),(-14,274,198,143),(14,274,243,145),(0,265,220,162),
    (0,303,212,74),(-34,290,153,104),(34,290,277,106),
    (-55,265,119,158),(55,265,308,164),(-64,245,101,199),(64,245,323,203),
    (-43,239,144,217),(43,239,298,222),(-23,229,178,239),(23,229,259,241),
    (-46,222,138,249),(46,222,296,251),(-22,204,173,272),(22,204,253,272)]
SIDE_FACE=[(-25,257,164,193),(25,257,247,180),(0,233.65,198,242),
           (0,220.2,202,265),(0,207,212,286),(0,302,198,67),
           (17,272,212,150),(41,259,279,168),(66,242,331,203),
           (42,236,278,230),(37,222,270,264),(61,278,311,121)]
V_FACE=[(-25,257,158,497),(25,257,264,493),(0,233.65,212,547),
        (0,220.2,211,580),(0,206,214,608),(0,303,215,391),
        (-13,273,185,458),(13,273,229,455),(-62,247,84,517),
        (62,247,335,511),(-43,229,119,566),(43,229,331,563)]


class ScanCoat:
    """Sample surplus angles on the registered scan, in its own UVs.
    Interpolate within each triangle before looking up luminance. Never
    blend coordinates across discontinuities in the source atlas.
    """
    def __init__(self,sources):
        from scan_fit import registered
        from scipy.spatial import cKDTree
        p=json.loads(Path(__file__).with_name('shape.json').read_text())
        mesh,_=registered(sources['scan'],p,textured=True)
        atlas=np.asarray(Image.open(sources['albedo']).convert('L'))
        weights=np.array([(i,j,6-i-j) for i in range(7) for j in range(7-i)])/6
        def samples(values):
            return np.einsum('ki,fid->fkd',weights,values[mesh.faces]).reshape(-1,values.shape[1])
        uv=samples(mesh.visual.uv)
        self.tree=cKDTree(samples(mesh.vertices))
        self.shade=map_coordinates(atlas,[(1-uv[:,1])*atlas.shape[0]-.5,uv[:,0]*atlas.shape[1]-.5],order=1,output='f')
        self.count=0

    def apply(self,pts,out):
        x,y,z=pts.T*1000
        # Behind the cheek, around the occiput and along the ear backs.
        weight=ramp(115,148,x)*(1-ramp(167,201,x))*ramp(230,267,y)
        idx=np.flatnonzero(weight>.001)
        if not len(idx):return
        d,j=self.tree.query(1000*pts[idx],k=5)
        w=1/(.25+d*d)
        luma=(w*self.shade[j]).sum(1)/w.sum(1)
        alpha=.51*weight[idx]*(1-ramp(3.,10.,d[:,0]))
        self.count+=int((alpha>.01).sum())
        colour=np.clip((luma[:,None]+[11.,14.,17.])/269.025,0,1)**2.4
        out[idx]=mix(out[idx],colour,alpha)


class Projection:
    def __init__(self,manifest,*,use_scan=True):
        sources=json.loads(Path(manifest).read_text(encoding='utf-8-sig'))
        self.scan=ScanCoat(sources) if use_scan else None
        self.views={}
        self.maps={}
        def add(key,poly,levels,holes=()):
            self.views[key]=View(sources[key],poly,holes,levels)
        add('631',FRONT,(66,246),HOLES)
        add('630',SIDE,(45,225),S_HOLES)
        # The more recent phone shots use a different crop and roll.
        # Keep only fur, including separate small patches on the resting
        # portraits. No fingers, surroundings, eyes or mouth transfer.
        add('p0',[(154,139),(203,83),(250,111),(322,116),(367,167),
                  (337,230),(270,252),(228,231),(193,216),(129,168)],(42,212),
            [[(137,169),(187,174),(190,211),(151,211)],
             [(214,200),(221,156),(276,149),(281,190),(237,209)],
             [(169,224),(228,219),(224,254),(177,255)]])
        add('p1',FRONT,(60,242),HOLES)
        add('p2',[(52,184),(99,143),(186,136),(255,175),(236,277),
                  (182,328),(85,315),(50,253)],(41,181))
        add('p3',[(166,185),(199,164),(238,169),(222,190),(200,201),(176,200)],(22,125))
        add('p4',[(146,212),(183,198),(229,243),(228,281),(256,296),
                  (234,335),(162,326),(142,292)],(57,222))
        add('p5',[(293,235),(347,209),(401,259),(361,356),(274,363),
                  (250,339),(270,308)],(39,209))
        add('633',[(181,235),(220,205),(245,209),(227,243),(198,246)],(21,145))
        for key,delta in [('v12',0),('v18',-22)]:
            add(key,[(x,y+delta) for x,y in [(89,452),(163,395),(252,389),(322,425),
                (343,515),(309,563),(224,603),(167,593),(90,546)]],(40,200),
                [[(x,y+delta) for x,y in row] for row in V_HOLES])
        # Pure cheek patches, separated from hands/eyes by a wide collar.
        add('634',[(169,219),(198,213),(223,243),(245,249),(235,277),
                   (194,275),(164,253)],(60,219))
        add('635',[(144,268),(180,253),(230,248),(249,282),(229,303),(174,290)],(37,164))
        add('641',[(268,281),(328,233),(381,270),(361,367),(283,381),(242,342)],(45,213))
        add('637',[(187,239),(232,230),(245,283),(190,319),(166,282)],(18,114))
        add('v29',[(116,176),(181,124),(247,153),(272,192),(249,232),(181,251)],(79,166))
        add('638',[(177,117),(227,106),(314,104),(375,133),(408,176),(392,217),
                   (365,238),(318,237),(273,222),(235,215),(203,186)],(20,168))
        add('632',[(65,211),(104,170),(157,143),(216,146),(275,187),(257,237),
                   (209,288),(178,303),(108,266)],(43,185))
        add('v23',[(170,487),(255,492),(279,543),(263,639),(176,658),(140,589)],(42,171))
        # Multiple independent cut-outs on the same source.
        for name,key,poly,levels in [
            ('collar','631',[(94,266),(177,284),(246,286),(323,259),(305,361),
               (229,397),(101,371)],(43,202)),
            ('arm','638',[(185,233),(249,215),(268,223),(239,245),(195,256)],(28,186)),
            ('tail','638',[(320,257),(354,275),(385,268),(370,291),(350,293),(329,279)],(12,122)),
            ('ear','631',[(90,40),(131,64),(167,71),(143,102),(118,93)],(67,225))]:
            self.views[name]=View(sources[key],poly,[],levels)
        def align(key,table):
            a=np.array(table,float)
            self.maps[key]=RBFInterpolator(a[:,:2]/55,a[:,2:],kernel='thin_plate_spline',smoothing=.003)
        align('631',FACE)
        align('630',SIDE_FACE)
        align('p0',[(-25,257,165,191),(25,257,248,182),(0,235,201,242),
            (0,223,206,268),(0,207,215,284),(0,301,207,79),
            (15,274,220,145),(43,255,283,182),(64,240,339,201),
            (45,236,278,229),(59,277,311,131)])
        align('v12',V_FACE)
        align('638',[(-151,181,400,194),(-133,212,386,154),(-105,160,376,221),
            (-67,191,348,189),(-39,161,327,218),(-35,215,328,158),(-24,243,308,117),
            (4,175,301,203),(18,220,279,146),(48,144,264,217),(65,197,247,171),
            (82,241,239,118),(99,175,228,191),(130,198,199,159),(129,239,197,124)])
        align('632',[(-147,0,73,203),(-99,-60,135,155),(-76,0,131,202),
            (-102,53,107,262),(-12,-49,196,155),(0,0,193,212),
            (0,54,178,280),(77,-45,254,190),(90,0,241,229),(68,54,221,269)])
        align('collar',[(-57,190,103,292),(0,201,202,295),(57,190,302,293),
            (-42,166,134,320),(40,166,280,330),(0,172,206,330),(0,135,205,384),
            (-60,142,107,353),(60,142,304,357)])

    def apply(self,pts,rgb,lids,tail):
        x,y,z=pts.T*1000
        a=np.abs(z)
        out=rgb.copy()
        if self.scan is not None:self.scan.apply(pts,out)
        def layer(key,weight,u,v,warp=None,offset=0):
            ids=np.flatnonzero(weight>.001)
            if not ids.size:return
            uv=np.c_[u[ids],v[ids]]
            if warp:uv=self.maps[warp](uv/55)
            uv[:,1]+=offset
            shade,alpha=self.views[key].read(uv)
            blend=alpha*weight[ids]
            self.views[key].count+=int((blend>.01).sum())
            # Re-map the two populations separately. Keep the deepest
            # ink in the bullseye and lift the silver gaps between whorls.
            if key in ('638','632','p2','arm','tail'):
                tone=25.+.35*shade+61*ramp(45,165,shade)
            else:
                tone=26.+.532*shade+47*ramp(46,184,shade)
            col=np.clip((tone[:,None]+[11.,14.,17.])/269.025,0,1)**2.4
            out[ids]=mix(out[ids],col,blend)
        # Match the rounded sides in a slightly elevated camera and mirror
        # with a small longitudinal phase offset on the unseen side.
        body=(1-ramp(.08,.46,tail))*ramp(-166,-138,x)*(1-ramp(102,143,x))
        # Register the upper flank to the raised tuck and the narrowing
        # croup. Leave the gauntlet and socks fixed in ground space.
        tuck=1-ramp(-45,48,x)
        rib_y=y-(10+16*tuck)*(1-ramp(119,210,y))+10*(1-ramp(-142,-82,x))*ramp(162,229,y)
        side=ramp(24,58,a)*ramp(118,156,y)*(1-ramp(213,255,y))
        layer('638',.91*body*side,x+2.15*np.sin(.071*rib_y)*np.sign(z),rib_y,'638')
        # Oblique views include curled limbs crossing the photographed
        # midline. Suppress that projection inside the saddle only.
        back=body*(1-.90*dorsal_mask(x,y,z,tail))
        layer('p2',.38*back*ramp(190,230,y),146+.59*x,220+.86*z+.23*x)
        layer('632',.88*back*ramp(198,244,y),x,z*1.06,'632')
        layer('v23',.42*body*(1-ramp(115,138,rib_y))*(1-ramp(19,49,a))*(1-ramp(43,81,abs(x))),210+x,568+1.4*z)
        sleeve=ramp(62,86,x)*(1-ramp(120,153,x))*ramp(31,59,y)*(1-ramp(119,156,y))
        layer('arm',sleeve*.29,186+.60*y,245-.169*y+.43*(x-99))
        layer('tail',tail*.09,351+13*np.sin(.1*y),282+z*.52)
        y=y-HEAD_SHIFT*ramp(107,166,x)*ramp(115,211,y)
        chest=ramp(108,146,x)*ramp(108,150,y)*(1-ramp(192,215,y))
        layer('collar',chest*.66,-z,y,'collar')
        y=pts[:,1]*1000-HEAD_SHIFT
        ear=ramp(284,310,y)*ramp(29,50,a)*(1-ramp(169,187,x))
        layer('ear',ear*.28,135-(a-49)-.41*(y-298),93-.93*(y-286))
        back=(1-ramp(142,155,x)) if self.scan is not None else (1-ramp(160,173,x))
        layer('637',ear*.34*back,214+(a-48),268-.92*(y-307))
        # No image data on mobile lid margins, the nasal leather or
        # the lip recess. Collar and cheek gates are disjoint.
        eye=np.hypot((a-25.675)/11.95,(y-257.1-.13*(a-25.675))/9.18)
        safe=ramp(1.11,1.49,eye)*(1-ramp(.01,.55,abs(lids[:,3])))
        safe*=ramp(.97,1.36,np.hypot(a/9,(y-233.65)/6.4))
        safe*=ramp(.96,1.55,np.hypot(a/16,(y-220.2)/5.2))
        face=safe*ramp(188,209,y)*(1-ramp(302,316,y))*ramp(141,176,x)
        flank=face*ramp(29,55,a)*(1-ramp(200,215,x))
        h=a+.46*(202-x)
        layer('v29',.21*flank,272-2.8*(h-30),213-1.60*(y-250))
        layer('p5',.46*flank,272+2.06*(h-29),324-1.7*(y-242))
        layer('641',.39*flank,268+1.98*(h-29),333-1.59*(y-242))
        layer('634',.24*flank,224-1.25*(h-33),254-1.21*(y-247))
        layer('p4',.47*flank,217-1.6*(h-33),294-1.3*(y-247)-.55*(h-33))
        # Keep the silver whisker cushions distinct from the jaw shadow.
        front=face*ramp(171,208,x)
        front*=.28+.72*ramp(0,1,np.maximum((y-231)/12,(a-25)/15))
        mid=front*ramp(253,273,y)*(1-ramp(13,23,a))
        layer('633',.22*mid,213-.82*z,231-.73*(y-276))
        layer('p3',.25*mid,202-.95*z,184-.77*(y-276))
        layer('635',.35*mid,206-1.64*z,281-1.34*(y-276))
        layer('630',.66*front*ramp(-18,14,-z),-z+.23*(214-x),y,'630')
        layer('v18',.32*front,-z,y,'v12',-22)
        layer('v12',.49*front,-z,y,'v12')
        layer('p0',.73*front*ramp(-17,15,-z),-z+.26*(219-x),y,'p0')
        layer('p1',.5*front,-z,y,'631',-3)
        # Preserve the photographed crown tufts between the fork
        # and brow arches, with softer exposure on the temple edges.
        crown=ramp(261,275,y)*(1-ramp(302,311,y))*(1-ramp(27,42,a))
        layer('631',front*(.75+.15*crown),-z,y,'631')
        # Deepen charcoal without dyeing the silver whorls and lower legs.
        shade=body*ramp(98,134,pts[:,1]*1000)*(1-ramp(.1,.36,out[:,1]))
        out*=1-.12*shade[:,None]
        return out

    def report(self,work):
        counts={k:v.count for k,v in self.views.items()}
        if self.scan is not None:counts['scan_albedo']=self.scan.count
        print('Photo contributions',counts,flush=True)
        assert all(n>0 for n in counts.values())
        (work/'projection.json').write_text(json.dumps(counts,indent=2))
