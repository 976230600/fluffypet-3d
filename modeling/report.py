"""Generate an offline, interactive review of the 100 sculpting passes."""
import argparse
import base64
import json
from pathlib import Path

labels = dict(width="颅骨半宽",crown="头顶弧高",depth="头部纵深",cheek="脸颊外扩",cheekY="颊部高度",
              jaw="下巴宽度",jawY="下巴高度",whisker="胡须垫半宽",lipX="嘴垫前伸",noseX="鼻梁前伸",noseY="鼻头高度",
              eyeSep="眼心到中线",eyeY="眼心高度",eyeRx="眼裂水平半宽",eyeRy="眼裂垂直半高",earGap="耳根到中线",earSpread="耳尖外展",
              earEnd="耳尖高度",earBase="耳根半宽",temple="颞部半宽",earCup="耳窝深度",neck="颈围半径",ruff="胸部半宽",
              hip="臀部半宽",rib="胸腔半宽",belly="腹部半高",thigh="大腿半宽",arm="前腿半径",wrist="腕部半径",
              thighZ="后腿到中线",paw="爪掌半宽",foot="脚掌前后长度参数",ankle="后踝半径",tail="尾根半径",legZ="前腿到中线")
page="""<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>团子 · 100 轮造型记录</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f2ea;color:#352e2b;font:15px/1.7 "Microsoft YaHei",sans-serif}
main{max-width:990px;margin:auto;padding:32px 24px} h1{font-size:clamp(26px,4vw,41px);margin:0;letter-spacing:-.02em}
small{color:#885939;letter-spacing:.13em;font-weight:bold}h2{font-size:18px;margin:0}
p{color:#665d56} section{background:#fffdfa;border-radius:20px;padding:22px;box-shadow:0 2px 16px #4336290b}
.row{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0;min-width:0}
img{width:100%;border-radius:12px;display:block;margin:10px 0}figcaption{font-weight:bold}
strong{color:#934b24;font-size:24px}input{width:100%;accent-color:#9c5927}
button{border:0;padding:8px 14px;border-radius:20px;background:#f0e7db;font:inherit;color:#493526;cursor:pointer}
button:hover{background:#e9ceae}svg{display:block;margin-top:12px;width:100%}
#checks{font-size:14px;background:#eaf1e7;color:#3a5c43;padding:12px 16px;border-radius:12px}
#change{font-size:16px}a{color:#874a23} #loss{font-variant-numeric:tabular-nums}footer{margin-top:24px}
@media(max-width:600px){.grid{grid-template-columns:1fr}main{padding:20px 12px}section{padding:14px}}
</style>
<main>
<small>DANGO &nbsp; / &nbsp; MODEL STUDY</small>
<h1>团子第六版的 100 轮全身拟合记录</h1>
<p>拖动滑块，逐轮对照团子的正面和侧面。左图固定为起始网格。后几轮的微调只有零点几毫米，轮廓图上可能看不出差别。</p>
<section>
<div class="grid">
<figure><figcaption>起始网格</figcaption><img id="original" alt="起始的两面轮廓"></figure>
<figure><figcaption id="stage"></figcaption><img id="model" alt="选中轮次的两面轮廓"></figure>
</div>
<div class="row"><strong id="step"></strong><div class="row"><button id="previous">上一轮</button><button id="next">下一轮</button><button id="end">到最后</button></div></div>
<input type="range" id="cursor" aria-label="优化轮次" min="1" max="100" value="100">
<div id="change"></div>
<svg viewBox="0 0 900 106" role="img" aria-label="几何目标误差从高到低">
<path id="line" fill="none" stroke="#a46131" stroke-width="3"/><circle id="mark" r="6" fill="#352e2b"/>
</svg>
<div class="row"><b>几何目标误差</b><span id="loss"></span></div>
<p id="checks"></p>
<details><summary>这一轮怎么选出来的</summary>
<p>本轮拟合椭圆颅顶、面颊、眼鼻、吻垫、耳廓、肩腰臀和后肢的控制量与表面测点，另检查颈围和跖部半径。脚底由五块掌趾垫构成，使用精细网格复核。对参数逐一做正负扰动，比较两种修改幅度。选择能降低总误差的方案，重建三维网格，检查表面闭合、面朝向、连通性、左右对称和四爪接地。</p>
<p>折线是预设比例和表面位置的加权平方误差。目标依照成年短毛猫的体态设定，用于比较网格轮廓。每轮以 4 毫米间隔取样。最后一轮用相同参数以 1.22 毫米间隔重建，再简化、平滑和绑定，成品有 VERTICES 个顶点和 FACES 个三角面。轮廓为静态无毛站姿。</p>
</details></section>
<footer><h2>观察资料</h2>
<p>坐姿与目光参考了 <a href="https://niannian-cat.pages.dev/?lang=en">Niannian</a>。毛色与三角耳另参照了 <a href="https://www.purina.es/encuentra-mascota/razas-de-gato/gato-calico">Purina 三花猫照片</a>。本次按成年猫体态重建曲面，眼形、毛流与动作由本项目生成。轮廓中的尾巴为绑定姿势，网页使用六段尾骨实时弯曲。</p></footer></main>
<script>
const rows=ROWS, pics=PICS, names=NAMES
const get=id=>document.getElementById(id)
const xy=i=>[7+8.86*i,98-89*(rows[i].loss-rows[100].loss)/(rows[0].loss-rows[100].loss)]
get('line').setAttribute('d','M'+rows.map((_,i)=>xy(i).join(',')).join(' L'))
get('original').src=pics[0]
function paint(i){
 i=Math.max(1,Math.min(100,i))
 const r=rows[i], q=r.checks
 get('stage').textContent='第 '+i+' 轮 · '+q.faces.toLocaleString()+' 个三角面'
 get('step').textContent=String(i).padStart(3,'0')+' / 100'
 get('change').textContent=names[r.parameter]+'　'+r.before.toFixed(3)+' → '+r.after.toFixed(3)+' 毫米'
 get('loss').textContent=rows[i-1].loss.toFixed(4)+' → '+r.loss.toFixed(4)
 get('checks').textContent='本轮复检通过　·　单一闭合网格　·　四爪离地偏差不超过 '+Math.max(...q.floor.map(Math.abs)).toFixed(3)+' 毫米'
 get('mark').setAttribute('cx',xy(i)[0]); get('mark').setAttribute('cy',xy(i)[1])
 get('model').src=pics[i];get('cursor').value=i
}
get('cursor').oninput=e=>paint(+e.target.value)
get('previous').onclick=()=>paint(+get('cursor').value-1)
get('next').onclick=()=>paint(+get('cursor').value+1)
get('end').onclick=()=>paint(100)
paint(100)
</script></html>"""
if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('directory',type=Path)
    root=parser.parse_args().directory
    data=json.loads((root/'rounds.json').read_text())
    assert len(data)==101 and len({r['checks']['digest'] for r in data})==101
    assert all(r['checks']['ok'] for r in data)
    assert all(b['loss']<a['loss'] for a,b in zip(data,data[1:]))
    images=['data:image/png;base64,'+base64.b64encode((root/f'{i:03}.png').read_bytes()).decode() for i in range(101)]
    import numpy as np
    with np.load(root.parent/'Dango.npz',allow_pickle=False) as model:
        page=page.replace('VERTICES',f"{len(model['points']):,}").replace('FACES',f"{len(model['tri']):,}")
    page=page.replace('ROWS', json.dumps(data)).replace('NAMES',json.dumps(labels)).replace('PICS',json.dumps(images))
    (root.parent/'review.html').write_text(page,encoding='utf-8')
