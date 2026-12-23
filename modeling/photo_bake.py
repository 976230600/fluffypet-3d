"""Local, masked multi-view projection. No source images in the distribution.

Coordinates are annotations in a 480-wide upright proof, not baked pixels.
Only samples within the hand-labelled fur polygons can contribute. The
luminance pyramid is normalized over valid fur (no out-of-mask bleed).
"""
import json
from pathlib import Path
import numpy as np
from kitten import HEAD_SHIFT
from PIL import Image, ImageDraw
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates
from coat import ramp, mix


class View:
    def __init__(self,path,rotate,outline,exclude,levels):
        with Image.open(path) as src:
            im=src.convert('L')
        if rotate:
            im=im.transpose(Image.Transpose.ROTATE_270)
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
    (-25.4,257,173,178),(25.4,257,264,181),(-14,255,195,189),(14,255,243,191),
    (-37,259,153,165),(37,259,284,167),(0,239,220,225),(0,224,219,252),
    (0,207,217,277),(-14,274,198,143),(14,274,243,145),(0,265,220,162),
    (0,303,212,74),(-34,290,153,104),(34,290,277,106),
    (-55,265,119,158),(55,265,308,164),(-64,245,101,199),(64,245,323,203),
    (-43,239,144,217),(43,239,298,222),(-23,229,178,239),(23,229,259,241),
    (-46,222,138,249),(46,222,296,251),(-22,204,173,272),(22,204,253,272)]
SIDE_FACE=[(-25,257,164,193),(25,257,247,180),(0,239,201,242),
           (0,224,206,265),(0,207,212,286),(0,302,198,67),
           (17,272,212,150),(41,259,279,168),(66,242,331,203),
           (42,236,278,230),(37,222,270,264),(61,278,311,121)]
V_FACE=[(-25,257,158,497),(25,257,264,493),(0,239,212,547),
        (0,224,211,580),(0,206,214,608),(0,303,215,391),
        (-13,273,185,458),(13,273,229,455),(-62,247,84,517),
        (62,247,335,511),(-43,229,119,566),(43,229,331,563)]


class Projection:
    def __init__(self,manifest):
        sources=json.loads(Path(manifest).read_text(encoding='utf-8-sig'))
        self.views={}
        self.maps={}
        def add(key,poly,levels,holes=()):
            self.views[key]=View(sources[key],key in ('631','634','635','637','641'),poly,holes,levels)
        add('631',FRONT,(66,246),HOLES)
        add('630',SIDE,(45,225),S_HOLES)
        for key,delta in [('v12',0),('v18',-22)]:
            add(key,[(x,y+delta) for x,y in [(89,452),(163,395),(252,389),(322,425),
                (343,515),(309,563),(224,603),(167,593),(90,546)]],(40,200),
                [[(x,y+delta) for x,y in row] for row in V_HOLES])
        # Pure cheek patches, separated from hands/eyes by a wide collar.
        add('634',[(151,240),(214,204),(230,223),(234,286),(251,300),
                   (211,318),(166,307),(145,278)],(60,219))
        add('635',[(170,277),(245,289),(253,325),(211,346),(166,317)],(37,164))
        add('641',[(277,339),(304,306),(338,270),(408,300),(399,357),(324,383),(265,380)],(45,213))
        add('637',[(125,289),(191,264),(217,270),(190,334),(143,340)],(18,114))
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
            self.views[name]=View(sources[key],key=='631',poly,[],levels)
        def align(key,table):
            a=np.array(table,float)
            self.maps[key]=RBFInterpolator(a[:,:2]/55,a[:,2:],kernel='thin_plate_spline',smoothing=.003)
        align('631',FACE)
        align('630',SIDE_FACE)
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
        def layer(key,weight,u,v,warp=None,offset=0):
            ids=np.flatnonzero(weight>.001)
            if not ids.size:return
            uv=np.c_[u[ids],v[ids]]
            if warp:uv=self.maps[warp](uv/55)
            uv[:,1]+=offset
            shade,alpha=self.views[key].read(uv)
            blend=alpha*weight[ids]
            self.views[key].count+=int((blend>.01).sum())
            col=np.clip((shade[:,None]+[11.,14.,17.])/269.025,0,1)**2.4
            out[ids]=mix(out[ids],col,blend)
        # Match the rounded sides in a slightly elevated camera and mirror
        # with a small longitudinal phase offset on the unseen side.
        body=(1-ramp(.08,.46,tail))*ramp(-166,-138,x)*(1-ramp(102,143,x))
        # Register the upper flank to the raised tuck and the narrowing
        # croup. Leave the gauntlet and socks fixed in ground space.
        tuck=1-ramp(-45,48,x)
        rib_y=y-(10+16*tuck)*(1-ramp(119,210,y))+10*(1-ramp(-142,-82,x))*ramp(162,229,y)
        side=ramp(24,58,a)*ramp(118,156,y)*(1-ramp(213,255,y))
        layer('638',.88*body*side,x+2.15*np.sin(.071*rib_y)*np.sign(z),rib_y,'638')
        layer('632',.88*body*ramp(198,244,y),x,z*1.06,'632')
        layer('v23',.42*body*(1-ramp(115,138,rib_y))*(1-ramp(19,49,a))*(1-ramp(43,81,abs(x))),210+x,568+1.4*z)
        sleeve=ramp(62,86,x)*(1-ramp(120,153,x))*ramp(31,59,y)*(1-ramp(119,156,y))
        layer('arm',sleeve*.7,186+.60*y,245-.169*y+.43*(x-99))
        layer('tail',tail*.42,351+13*np.sin(.1*y),282+z*.52)
        y=y-HEAD_SHIFT*ramp(107,166,x)*ramp(115,211,y)
        chest=ramp(108,146,x)*ramp(108,150,y)*(1-ramp(192,215,y))
        layer('collar',chest*.81,-z,y,'collar')
        y=pts[:,1]*1000-HEAD_SHIFT
        ear=ramp(284,310,y)*ramp(29,50,a)*(1-ramp(169,187,x))
        layer('ear',ear*.63,135-(a-49)-.41*(y-298),93-.93*(y-286))
        layer('637',ear*.66*(1-ramp(142,155,x)),162+(a-48),305-.92*(y-307))
        # No image data on mobile lid margins, the nasal leather or
        # the lip recess. Collar and cheek gates are disjoint.
        eye=np.hypot((a-25.4)/11.5,(y-257.1-.13*(a-25.4))/9.76)
        safe=ramp(1.11,1.49,eye)*(1-ramp(.01,.55,abs(lids[:,3])))
        safe*=ramp(.97,1.36,np.hypot(a/9,(y-238.6)/6.4))
        safe*=ramp(.96,1.55,np.hypot(a/16,(y-223)/5.2))
        face=safe*ramp(188,209,y)*(1-ramp(302,316,y))*ramp(141,176,x)
        flank=face*ramp(29,55,a)*(1-ramp(200,215,x))
        h=a+.46*(202-x)
        layer('v29',.46*flank,272-2.8*(h-30),213-1.60*(y-250))
        layer('641',.59*flank,279+2.37*(h-29),348-1.38*(y-242))
        layer('634',.65*flank,242-2*(h-33),265-1.64*(y-247))
        # Keep the silver whisker cushions distinct from the jaw shadow.
        front=face*ramp(171,208,x)
        front*=.28+.72*ramp(0,1,np.maximum((y-231)/12,(a-25)/15))
        mid=front*ramp(253,273,y)*(1-ramp(13,23,a))
        layer('635',.26*mid,212-1.98*z,323-1.2*(y-276))
        layer('630',.66*front*ramp(-18,14,-z),-z+.23*(214-x),y,'630')
        layer('v18',.32*front,-z,y,'v12',-22)
        layer('v12',.49*front,-z,y,'v12')
        layer('631',front*.95,-z,y,'631')
        # Only the short hairs on the bridge carry a sand tint.
        bridge=np.exp(-(a/7.4)**2-((y-247)/9.6)**2)*ramp(207,222,x)
        out*=1+bridge[:,None]*[.16,.015,-.17]
        return out

    def report(self,work):
        counts={k:v.count for k,v in self.views.items()}
        print('Photo contributions',counts,flush=True)
        assert all(n>0 for n in counts.values())
        (work/'projection.json').write_text(json.dumps(counts,indent=2))
