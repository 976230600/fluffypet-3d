"""Private presentation boards. Place existing camera frames without retouching or synthesis."""
import sys
import json,os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

root=Path(sys.argv[1])
src=root/'work'/'cycles'
dest=root/'renders_stageA'
dest.mkdir(exist_ok=True)
m=json.loads((root/'measurements.json').read_text(encoding='utf8'))
fonts=Path('C:/Windows/Fonts')
paper='#eeeae1'
ink='#232f34'
muted='#627379'
copper='#a44c34'
slate='#334147'
deep='#26343a'
light='#f8f6f2'
line='#a3b0ae'
types={'mono':'consola.ttf','code':'consolab.ttf','label':'msyh.ttc','bold':'msyhbd.ttc','serif':'georgia.ttf'}
M=90
G=24
H=238

def txt(x,y,s,n=34,ft='label',color=ink,anchor='lm'):
    d.text((x,y),s,font=ImageFont.truetype(str(fonts/types[ft]),n),fill=color,anchor=anchor)

def line_at(x,y,x1,clr=line,w=2):
    d.line((x,y,x1,y),fill=clr,width=w)

def sheet(w,h,k,title,subtitle):
    global img,d
    img=Image.new('RGB',(w,h),paper)
    d=ImageDraw.Draw(img)
    txt(M,65,'RUIRUI    /    V09      +      ANATOMY STUDY',35,'code',copper)
    txt(w-M,65,'GATE   A2     /      '+k+'   OF   04',34,'code',ink,'rm')
    txt(M,153,title,69,'bold')
    txt(w-M,162,subtitle,36,'label',muted,'rm')
    line_at(M,216,w-M,ink,3)

def finish(name,notes):
    w,h=img.size
    line_at(M,h-103,w-M)
    txt(M,h-56,notes,29,'label',muted)
    txt(w-M,h-56,'BLENDER  5.3.0    /    CYCLES    •    LOCAL REVIEW',28,'code',copper,'rm')
    img.save(dest/('stageA_'+name+'.png'),compress_level=5)
    sample=img.copy()
    sample.thumbnail((1720,1680),Image.Resampling.LANCZOS)
    sample.save(root/'work'/(name+'.jpg'),quality=95)
    print(name,w,h)

def frame(k,x,y,w,h,bg=slate):
    a=Image.open(src/(k+'.png')).convert('RGBA')
    a.thumbnail((w,h),Image.Resampling.LANCZOS)
    d.rectangle((x,y,x+w-1,y+h-1),fill=bg)
    img.paste(a,(x+(w-a.width)//2,y+(h-a.height)//2),a)

def caption(x,y,w,n,name,note=''):
    txt(x,y,n,32,'code',copper)
    txt(x+86,y,name,35,'bold')
    if note:txt(x+w,y,note,28,'mono',muted,'rm')

def body():
    w,h=1260,1060
    sheet(2*M+4*w+3*G,H+2*(h+116)+113,'04','站姿与比例    /    全身八视图',
          '头宽 %.1f mm     ·     胸宽 %.1f mm     ·     宽度比 %.3f     ·     四爪接地 0 mm'%(m['head_mm'],m['chest_mm'],m['ratio']))
    items=[('front','正面','0°'),('front34','左前斜','42°'),('left','左侧','90°'),('rear34','左后斜','138°'),
           ('back','背面','180°'),('right34','右前斜','−42°'),('right','右侧','−90°'),('dorsal','正俯视','+90°  ELEV')]
    for i,(key,title,tag) in enumerate(items):
        x=M+(i%4)*(w+G)
        y=H+(i//4)*(h+116)
        frame(key,x,y,w,h,'#526064')
        caption(x,y+h+49,w,'%02d'%(i+1),title,tag)
    finish('clay_body_360','同一静止姿态，正交相机按轮廓独立取景。正面头顶后方可见上扬的尾梢。')

def macro():
    w,h=1260,940
    sheet(2*M+3*w+2*G,H+4*(h+113)+116,'03','局部解剖    /    白模近察',
          '眼睑与角膜     ·     口鼻与颏部     ·     耳郭软骨     ·     趾节与掌垫')
    items=[('socket','内眦、上睑缘与下睑泪线','A1'),('oblique','角膜穹顶与虹膜深度','A2'),('bridge','眶上缘与鼻梁过渡','A3'),
           ('nose','鼻镜、鼻翼与人中','B1'),('alar','须垫与上唇转折','B2'),('jaw','下唇缘、口裂与颏部','B3'),
           ('pinna','耳轮、对耳轮与耳甲腔','C1'),('helix','外缘皮袋与耳背','C2'),('scapha','耳舟与耳轮弧线','C3'),
           ('wrist','前臂至腕关节','D1'),('digits','四趾背面与趾间沟','D2'),('plantar','掌垫与四枚趾垫','D3')]
    for i,(key,title,no) in enumerate(items):
        x=M+(i%3)*(w+G)
        y=H+(i//3)*(h+113)
        frame(key,x,y,w,h)
        caption(x,y+h+47,w,no,title)
    finish('clay_macros','中央唇缝 %.2f mm，趾间纵沟深 %.2f–%.2f mm。眼部光学件独立放置，脚底视角加侧向反光板。'%(m['lip_width_mm'],min(sum(m['valley_depth_mm'].values(),[])),max(sum(m['valley_depth_mm'].values(),[]))))

def layers():
    w,h=1500,1140
    W=2*M+3*w+2*G
    sheet(W,H+2*(h+115)+1130+112,'01','分层结构    /    从骨架到皮肤',
          '%d 件骨骼参照     ·     %d 组深层肌腹     ·     %d 块皮肤分区     ·     %d 件眼部组件'%(m['bones'],m['muscle_guides'],m['surfaces'],m['optics']))
    for i,(key,title) in enumerate([('skeleton','骨骼与关节参照'),('muscle','主要肌腹与肩胛位置'),('musculature','体表分区与趾节')]):
        x=M+i*(w+G)
        frame(key,x,H,w,h,deep)
        caption(x,H+h+50,w,'0'+str(i+1),title)
    y=H+h+115
    for i,(key,title) in enumerate([('skull','颅骨、眶缘、颧弓与下颌'),('explode','耳郭、眼睑、鼻镜与须垫'),('sections','面中部至下颌的前后层次')]):
        x=M+i*(w+G)
        frame(key,x,y,w,h,slate)
        caption(x,y+h+50,w,'0'+str(i+4),title)
    y+=h+115
    frame('optics',M,y,w,989,deep)
    caption(M,y+1035,w,'07','巩膜、瞳孔、虹膜、角膜与泪线')
    frame('beans',M+w+G,y,w,989,deep)
    caption(M+w+G,y+1035,w,'08','掌垫、近端趾节与趾垫')
    x=M+2*(w+G)
    txt(x+38,y+80,'分区图例',48,'bold')
    line_at(x+36,y+145,x+w-50)
    keys=[('d59c79','头颅、颊部'),('508d94','上下眼睑'),('de8b7e','耳郭软骨'),('f5ce86','鼻梁'),
          ('d67758','须垫与上唇'),('995465','下颌与唇缘'),('417887','肩胛与臀肌'),('a0baba','胸腹与躯干'),
          ('bf7158','前臂与小腿'),('a24848','掌垫与趾垫')]
    for i,(col,label) in enumerate(keys):
        xx=x+42+(i%2)*687
        yy=y+242+(i//2)*133
        d.rectangle((xx,yy-26,xx+68,yy+27),fill='#'+col)
        txt(xx+103,yy,label,42)
    line_at(x+36,y+900,x+w-50)
    txt(x+38,y+973,'各图分开取景。分解图中仅移动部件，保留原网格。',35,'label',muted)
    finish('anatomy_exploded','骨骼与深层肌腹用于校核位置。单独隐藏分区后，可在 Blender 中查看连续皮肤。')

def comparison():
    w,h=1040,978
    aisle=72
    W=2*M+4*w+2*G+aisle
    sheet(W,H+4*(h+122)+112,'02','睿睿    /    实拍与白模',
          '每对左侧为私人影像，右侧为同一静态白模     ·     仅限本机评审')
    photos=Path(os.environ['RUIRUI_HD'])
    vid=Path(os.environ['RUIRUI_SURVEY'])
    f=lambda t:Path(os.environ['RUIRUI_CLOSEUPS'])/('t'+t+'s.jpg')
    items=[
        ('p631',photos/'crop_631.png',None,'631　正面','眼距与下唇线'),
        ('p630',photos/'crop_630.png',None,'630　前斜','颧弓与须垫'),
        ('v50',f('50.0'),(13,95,372,433),'947　50.0 s','上睑与鼻梁'),
        ('v53',f('53.0'),(15,114,362,440),'947　53.0 s','耳位与口鼻'),
        ('v02',next(vid.glob('frame_02_*.jpg')),(0,48,540,556),'947　08.3 s','俯视头楔'),
        ('profile',photos/'crop_638.png',(0,28,640,630),'638　斜俯卧姿','另列白模纯侧面'),
        ('v56',f('56.0'),(3,137,297,414),'947　56.0 s','抬头与颏部'),
        ('v59',f('59.0'),(43,0,360,298),'947　59.0 s','下颌仰视，实拍有手部遮挡')]
    for i,(key,path,box,tag,title) in enumerate(items):
        x=M+(i%2)*(2*w+G+aisle)
        y=H+(i//2)*(h+122)
        a=Image.open(path).convert('RGB')
        if box:a=a.crop(box)
        img.paste(ImageOps.fit(a,(w,h),method=Image.Resampling.LANCZOS),(x,y))
        frame(key,x+w+G,y,w,h)
        caption(x,y+h+50,w,'%02d'%(i+1),tag)
        txt(x+w+G,y+h+50,title,34)
        txt(x+2*w+G,y+h+50,'CLAY',30,'code',muted,'rm')
    finish('clay_face_vs_video','镜头倾角根据眼线、耳位与下颌方向近似匹配。白模保持同一睁眼状态，未模拟手托、挤压与闭眼。')

def revisions():
    # Local-only paired views, generated from the exact cameras used for each gate.
    global img,d
    w,h=880,698
    aisle=72
    W=2*M+4*w+2*G+aisle
    img=Image.new('RGB',(W,H+4*(h+100)+105),paper)
    d=ImageDraw.Draw(img)
    txt(M,62,'RUIRUI     /     V09      +      A1   TO   A2',34,'code',copper)
    txt(M,147,'白模修订    /    同机位对照',64,'bold')
    txt(W-M,148,'每组左为 A1，右为 A2    ·    仅供本机评审',34,'label',muted,'rm')
    line_at(M,210,W-M)
    for i,(key,title) in enumerate([('digits','趾峰与趾间沟'),('plantar','趾垫弧线'),('nose','鼻镜、须垫与中央唇缝'),
               ('p631','下颊与上睑'),('profile','额面和下颌侧影'),('helix','耳尖与外缘皮袋'),('back','后躯下缘'),('left','胸腹与后腿')]):
        x=M+(i%2)*(2*w+G+aisle)
        y=H+(i//2)*(h+100)
        frame('../stageA1/cycles/'+key,x,y,w,h)
        frame(key,x+w+G,y,w,h)
        txt(x,y+h+42,'A1',32,'code',muted)
        txt(x+w+G,y+h+42,'A2',32,'code',copper)
        txt(x+2*w+G,y+h+42,title,32,'bold',ink,'rm')
    txt(M,img.height-57,'使用两次存档的原始渲染。全身机位按各自的轮廓取景。',30,'label',muted)
    img.save(root/'work'/'a1_vs_a2.png',compress_level=5)
    img.thumbnail((1680,1540),Image.Resampling.LANCZOS)
    img.save(root/'work'/'a1_vs_a2.jpg',quality=95)

if 'revisions' in sys.argv[2:]:revisions()
for name,fn in [('body',body),('face',comparison),('macro',macro),('layers',layers)]:
    if len(sys.argv)==2 or name in sys.argv[2:]:fn()
