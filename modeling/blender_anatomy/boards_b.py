"""Local contact sheets, no model retouching or synthesis. Keep outside the website."""
from pathlib import Path
import json,os,sys
from PIL import Image,ImageDraw,ImageFont,ImageOps
import numpy as np

root=Path(sys.argv[1])
media=root.parent/'Mochi'
source=Path(os.environ['RUIRUI_HD'])
video=Path(os.environ['RUIRUI_CLOSEUPS'])
survey=Path(os.environ['RUIRUI_SURVEY'])
dest=root/'renders_stageB'
dest.mkdir(exist_ok=True)
w=root/'work'/'stageB'
pet=json.loads((media/'pet_test.json').read_text())
fontdir=Path('C:/Windows/Fonts')
paper='#eeeae2'
ink='#202d33'
muted='#50676b'
accent='#9c422d'
light='#fffaf1'
M=84
G=22
H=245

def text(x,y,s,n=33,face='msyh.ttc',colour=ink,anchor='lm'):
    draw.text((x,y),s,font=ImageFont.truetype(str(fontdir/face),n),fill=colour,anchor=anchor)
def mono(x,y,s,n=32,col=accent,anchor='lm'):
    text(x,y,s,n,'consolab.ttf',col,anchor)
def header(width,height,number,title,note):
    global img,draw
    img=Image.new('RGB',(width,height),paper)
    draw=ImageDraw.Draw(img)
    mono(M,65,'RUIRUI     /     V09b     +     LIVE WEBGL',35)
    mono(width-M,65,'GATE   C      /      '+number+'   OF   04',34,ink,'rm')
    text(M,151,title,69,'msyhbd.ttc')
    text(width-M,157,note,35,'msyh.ttc',muted,'rm')
    draw.line((M,H-27,width-M,H-27),fill=ink,width=3)
def finish(key,note):
    width,height=img.size
    draw.line((M,height-102,width-M,height-102),fill=muted,width=2)
    text(M,height-56,note,28,'msyh.ttc',muted)
    mono(width-M,height-56,'108,000   STRANDS    /    LOCAL REVIEW',28,accent,'rm')
    filename=key if key=='v9a_vs_v9b' else 'stageB_'+key
    img.save(dest/(filename+'.png'),compress_level=4)
    print(key,img.size)
    img.thumbnail((1760,1670),Image.Resampling.LANCZOS)
    img.save(w/(key+'.jpg'),quality=94)
def frame(key,x,y,width,height,box=None,contain=False):
    if isinstance(key,Image.Image):tile=key
    else:
        path=key if isinstance(key,Path) else media/(key+'.png')
        tile=Image.open(path).convert('RGB')
    if box:tile=tile.crop(box)
    fn=ImageOps.contain if contain else ImageOps.fit
    tile=fn(tile,(width,height),method=Image.Resampling.LANCZOS)
    img.paste(tile,(x+(width-tile.width)//2,y+(height-tile.height)//2))
def caption(x,y,number,title):
    mono(x,y,number)
    text(x+86,y,title,34,'msyhbd.ttc')
def identity():
    side=1080;height=1012;space=78
    width=2*M+4*side+2*G+space
    header(width,H+3*(height+121)+109,'01','睿睿    /    实拍与网页模型','每组左侧为实拍，右侧为 V9b 实机画面    ·    私人影像仅供本机评审')
    pairs=[
      (source/'crop_631.png',None,'front9','631    正面坐姿','眼距、鼻梁与中央唇缝'),
      (source/'crop_630.png',None,'loaf9','630    斜前方','揣手姿态与下颊轮廓'),
      (video/'t50.0s.jpg',(14,95,372,431),'video50','947    50.0 s','侧躺时的眼神、颊纹与胸口'),
      (video/'t53.0s.jpg',(15,114,362,440),'video53','947    53.0 s','头部倾角与偏斜下唇'),
      (next(survey.glob('frame_02_*.jpg')),(0,45,540,551),'crown9','947    08.3 s','额纹、耳背与头顶轮廓'),
      (next(survey.glob('frame_04_*.jpg')),(33,326,380,651),'sleeve9','947    16.7 s    /    小图 49.0 s','前臂环纹与承重爪')]
    for i,(src,box,shot,tag,info) in enumerate(pairs):
        x=M+(i%2)*(side*2+G+space);y=H+(i//2)*(height+121)
        frame(src,x,y,side,height,box)
        frame(shot,x+side+G,y,side,height)
        if i==5:
            ix,iy=x+side-404,y+height-404
            draw.rectangle((ix-6,iy-6,ix+390,iy+390),fill=paper)
            frame(video/'t49.0s.jpg',ix,iy,385,385,(335,294,506,465))
        caption(x,y+height+50,'%02d'%(i+1),tag)
        text(x+side+G,y+height+50,info)
        mono(x+2*side+G,y+height+50,'WEBGL',29,muted,'rm')
    finish('video_identity_board','以骨骼局部坐标调整镜头方向。实拍包含手部遮挡和软垫挤压，模型取相近姿态，前爪取站姿。')
def macro():
    width,height=1010,860
    header(2*M+4*width+3*G,H+4*(height+114)+110,'02','组织近景与抚摸响应','四爪共 20 枚肉垫    ·    真实指针经过肩胛外侧    ·    固定姿态与相机')
    a,b=[np.asarray(Image.open(media/('pet_strands_'+i+'.png')).convert('RGB'),int) for i in ['before','during']]
    delta=np.max(abs(a-b),axis=2)
    heat=Image.fromarray(np.rint(np.minimum(1,delta[:,:,None]/70.)*[230,168,96]+[18,31,36]).astype('B'))
    heat.save(w/'hair_difference.png')
    views=[('eye9','角膜、泪线与内眦'),('nose9','鼻镜、须垫与唇缘'),('muzzle9','斜侧口鼻与下颌'),('ear9','耳轮与耳内细毛'),
           ('arch9','爪背与三道趾沟'),('toe9','腕部与四个趾峰'),('paw_pads','翻身时的掌垫'),('squint','眯眼与睑缘闭合'),
           ('sole_fl','左前掌'),('sole_fr','右前掌'),('sole_hl','左后掌'),('sole_hr','右后掌'),
           ('pet_before','抚摸前'),('pet_during','指针划过'),(heat,'纯毛发差分'),('pet_released','松手后')]
    for i,(shot,label) in enumerate(views):
        x=M+(i%4)*(width+G);y=H+i//4*(height+114)
        frame(shot,x,y,width,height if i<12 else 705)
        caption(x,y+(height if i<12 else 705)+50,chr(65+i//4)+str(i%4+1),label)
    text(M,img.height-186,'纯毛发层    %s 像素变化超过 12 级    /    松手后与原帧逐像素差异 %s    /    有效笔触 %s → 0'%(
        format(pet['strandOnlyPixelsDeltaOver12'],','),pet['releasedStrandExactDiffPixels'],pet['pointerStamps']),41,'msyhbd.ttc')
    finish('macros_and_petting','差分将纯毛发层的最大通道变化映射为亮度，70 级饱和。掌底机位隐藏房间以排除地板遮挡。')
def turn():
    width=1030;height=887
    header(2*M+4*width+3*G,H+4*(height+106)+116,'03','八向环视与全身姿态','同一份 GLB    ·    网页运行时实拍    ·    坐姿、站姿、睡眠与翻身')
    orbit=Image.open(media/'orbit.png').convert('RGB')
    sw,sh=orbit.width//4,orbit.height//2
    angles=[('正面',4),('左前斜',5),('左侧',6),('左后斜',7),('后面',0),('右后斜',1),('右侧',2),('右前斜',3)]
    shots=[(orbit.crop(((n%4)*sw,(n//4)*sh,(n%4+1)*sw,(n//4+1)*sh)),name) for name,n in angles]
    shots.extend([('profile','站姿侧面'),('front_chest','胸前与前肢'),('rear_sit','后坐与尾根'),('rear_stand','后站与飞节'),
                  ('top_stand','背部三线与腰身'),('close_sleep','闭眼浅睡'),('loaf','揣手'),('supine','翻身与腹侧')])
    for i,(shot,name) in enumerate(shots):
        x=M+(i%4)*(width+G);y=H+(i//4)*(height+106)
        frame(shot,x,y,width,height,contain=True)
        caption(x,y+height+46,'%02d'%(i+1),name)
    finish('360_turntable','环视按 45° 步进，后半圈轻微俯视。全身视图按各自动作取景。')
def paired():
    previous=root/'work'/'stageC'/'v9a'/'views'
    tile=1038;height=839;space=72
    width=2*M+4*tile+2*G+space
    header(width,H+5*(height+109)+113,'04','V9a 与 V9b    /    同机位复核',
           '每组左图为 V9a，右图为 V9b    ·    固定相机、姿态与光照')
    views=[
      ('front9','下颊、颏部与颈毛','01',None),
      ('nose9','鼻梁、鼻翼与中央唇线','02',(144,0,1156,966)),
      ('eye9','虹膜、上睑投影与窗光','03',None),
      ('ear9','耳轮与内耳绒毛','04',None),
      ('crown9','额纹分叉与后颈过渡','05',None),
      ('orbit','耳后轮廓与颊部毛流','06',(1236,612,1854,1224)),
      ('paw_pads','翻身时的趾间底色','07',None),
      ('toe9','趾尖下缘与承重轮廓','08',None),
      ('arch9','掌背与腕下碎斑','09',None),
      ('sleeve9','前臂环纹到前爪的过渡','10',None)]
    for i,(key,topic,idx,box) in enumerate(views):
        x=M+(i%2)*(2*tile+G+space);y=H+(i//2)*(height+109)
        for j,folder in enumerate((previous,media)):
            px=x+j*(tile+G)
            frame(folder/(key+'.png'),px,y,tile,height,box,contain=True)
            mono(px,y+height+46,'V9a' if j==0 else 'V9b',31,muted if j==0 else accent)
        mono(x+116,y+height+46,idx,30,muted)
        text(x+189,y+height+45,topic,34,'msyhbd.ttc')
    finish('v9a_vs_v9b','同一 A2 网格与 28 骨静止位。使用浏览器原始帧等比排版，鼻部及环视采用两版相同裁切范围。')
if __name__=='__main__':
    identity();macro();turn();paired()
