"""Render the measured V8c geometry and optical sections locally."""
from pathlib import Path
import json
import numpy as np
from kitten import WORK


def path(y,scale=1):
    return ' '.join(f'{32+i*724/(len(y)-1)},{306-h*scale:.3f}' for i,h in enumerate(y))


def run():
    g=json.loads((WORK/'geometry.json').read_text(encoding='utf-8'))
    data=np.load(WORK/'Dango.npz')
    face=json.loads(data['face'].item())
    pts=data['points']*1000
    c,s=np.cos(face['orbitAngle']),np.sin(face['orbitAngle'])
    rel=pts-1000*np.array(face['eyeL'])
    horizontal=rel[:,2]*c-rel[:,0]*s
    selected=(np.abs(horizontal)<.75)&(pts[:,0]>192)&(np.abs(rel[:,1])<24)
    def section(p):
        q=p[selected]
        a=q[:,0]*c+q[:,2]*s
        return ''.join(f'<circle cx="{363+9*x:.2f}" cy="{240-9*y:.2f}" r="1.8"/>' for x,y in zip(a,q[:,1]))
    html=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>睿睿 V8c · 模型截面</title><style>
    body{{max-width:830px;margin:4vh auto;padding:0 20px 50px;font:16px/1.6 system-ui;color:#28342f;background:#f6f5f0}}
    svg{{display:block;width:100%;background:white;border-radius:20px}}a{{color:#34614c}}button{{padding:7px 16px}}
    section{{margin-top:32px}}text{{fill:#4e554e;font-size:15px}}</style>
    <a href="comparison.html">回到对照页</a>
    <h1>睿睿 V8c · 模型截面</h1><p>闭合主体有 {g['vertices']:,} 个几何顶点和 {g['triangles']:,} 个三角面。眼球独立于身体，头骨转动时一起运动。</p>
    <section><h2>上眼睑与下眼睑</h2>
    <p>从眼轴左右 0.75 毫米的薄片取样。灰点是脸部和眼窝的真实顶点，蓝线标示透明角膜的球弧，绿色是凹面虹膜。鼻尖朝右。</p>
    <p><button onclick="shift(0)">睁眼</button> <button onclick="shift(1)">闭眼</button> <button onclick="shift(2)">眯眼</button></p>
    <svg viewBox="0 0 760 480"><path d="M299 112 A158 158 0 0 1 299 368" stroke="#79a5c2" fill="none" stroke-width="3"/>
    <path d="M319 136 Q310 240 319 344" stroke="#819748" stroke-width="6" fill="none"/>
    <g fill="#4a4745">{section(rel)}</g><g fill="#4a4745" visibility="hidden">{section(rel+1000*data['blink'])}</g>
    <g fill="#4a4745" visibility="hidden">{section(rel+1000*data['smile'])}</g>
    <text x="480" y="214">上睑遮盖 {g['iris_top_coverage']*100:.2f}%</text>
    <text x="480" y="244">前房深度 {g['aqueous_depth_mm']:.2f} 毫米</text>
    <text x="480" y="274">鼻尖前伸 {g['nose_projection_mm']:.2f} 毫米</text></svg></section>
    <section><h2>脊背与腹部</h2><p>从尾根到肩颈，每隔 15 毫米测一个中线截面，折线只表示高度变化。沿中缝测得腹底最低 {min(g['abdomen_y_mm']):.2f} 毫米。</p>
    <svg viewBox="0 0 788 336"><polyline points="{path(g['back_y_mm'])}" fill="none" stroke="#436149" stroke-width="4"/>
    <polyline points="{path(g['abdomen_y_mm'])}" fill="none" stroke="#a76642" stroke-width="4"/>
    <text x="28" y="299">后腰</text><text x="710" y="299">胸前</text><path d="M32 306H752" stroke="#969993"/></svg>
    <p><a href="geometry.json">完整测量记录</a> · <a href="v8c_report.md">验收报告</a></p></section>
    <script>function shift(i){{document.querySelectorAll('g').forEach((g,n)=>g.setAttribute('visibility',n===i?'visible':'hidden'))}}</script></html>"""
    (WORK/'review.html').write_text(html,encoding='utf-8')


if __name__=='__main__':
    run()
