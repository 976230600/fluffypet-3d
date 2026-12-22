"""Fit the sculpt to an adult cat silhouette. Run with python -B modeling/fit.py."""
from kitten import *
import argparse, csv
from PIL import Image,ImageDraw
from hashlib import sha256

# Adult proportions in millimetres. All targets are design choices.
# Freeze the fitted body. Only cranial landmarks enter this pass.
GOALS = dict(width=55.29, crown=46.03, depth=51.1, cheek=6.46, cheekY=262., jaw=16.55,
             jawY=241.9, whisker=14.65, lipX=217.15, noseX=237.85, noseY=260.,
             eyeSep=24.78, eyeY=281.55, eyeRx=10.72, eyeRy=7.48, earGap=31.3, earSpread=25.2,
             earEnd=350.9, earBase=22.2, earCup=9.15)
PROBES = np.array([
 (169,322.,0),(169,318.5,20),(173,312,32),(169,300,48),(170,283,57),(175,267,61),
 (177,250,55),(177,241,44),(206,230,0),(218,234,0),(228,245,10),
 (231,252,11),(238,260,0),(227,270,0),(218,281,0),(209,302,0),
 (218,281,25),(220,290,25),(216,295,26),(210,273,37),(216,266,20),
 (151,278,-55),(137,272,44),(159,290,53),(152,299,50),(170,286,56)
],float)
def errors(p):
    # The controls are soft priors. Boundary and landmark terms compete.
    a = [(p[k] - target) * (3.2 if k in ('eyeSep','eyeRx','eyeRy','eyeY','noseY','noseX','earGap','earEnd','depth','crown','width','cheek','earBase','earSpread') else 1.55)
         for k,target in GOALS.items()]
    surf = field(*PROBES.T,p)
    return np.r_[a, surf*.69]

def score(r): return float(np.dot(r,r))

def topology(p):
    v,t = volume(p,4.)
    m=trimesh.Trimesh(v,t,process=True)
    v=m.vertices
    # Independent of triangle order: reflected surface distance and ground contacts.
    mirror=v*[1,1,-1]
    sym=np.percentile(cKDTree(v).query(mirror)[0],99)
    feet=[np.min(v[(v[:,0]*sx>5)&(v[:,2]*sz>0),1]) for sx in [1,-1] for sz in [1,-1]]
    norm=np.linalg.norm(m.face_normals,axis=1)
    valid=(m.is_watertight and m.body_count==1 and m.is_winding_consistent and
           m.euler_number==2 and sym < 1.0 and max(np.abs(feet))<=1.6 and
           np.all(np.isfinite(v)) and norm.min()>.99)
    return m,dict(ok=bool(valid),vertices=len(v),faces=len(m.faces),parts=m.body_count,
        floor=list(np.round(feet,4)),symmetry99_mm=round(float(sym),5),
        digest=sha256(np.ascontiguousarray(v,dtype='<f4').tobytes()).hexdigest()[:16])

def silhouettes(m,out):
    # Project triangles, not vertices, so holes and pinches remain visible.
    canvas=Image.new('L',(680,440),247)
    draw=ImageDraw.Draw(canvas)
    for side in (False,True):
        u=(m.vertices[:,0]*.88+447 if side else m.vertices[:,2]*.97+101)
        v=424-m.vertices[:,1]*.93
        pts=list(zip(u,v))
        faces=m.faces if side else m.faces[m.triangles_center[:,0]>0]
        for a,b,c in faces:
            draw.polygon((pts[a],pts[b],pts[c]),49)
    canvas.save(out)

def run(output):
    output.mkdir(exist_ok=True,parents=True)
    p=initial.copy()
    metrics=[]
    for i in range(101):
        if i:
            start=errors(p)
            # Rank actual residual reductions after perturbing every active
            # control. An update never uses a score from an earlier mesh.
            trials=[]
            for k in GOALS:
                diff=(errors({**p,k:p[k]+.08})-errors({**p,k:p[k]-.08}))/.16
                delta=-np.dot(diff,start)/(np.dot(diff,diff)+.001)
                for rate in (.52,.76):
                    q={**p,k:float(p[k]+delta*rate)}
                    trials.append((score(errors(q)),k,q))
            for after,k,q in sorted(trials,key=lambda v:v[0]):
                if after>=score(start): break
                m,qa=topology(q)
                if qa['ok']: break
            else: raise RuntimeError(f'No safe improvement at round {i}')
            old=p[k]
            p=q
        else:
            m,qa=topology(p)
            print(qa,flush=True)
            assert qa['ok']
        row=dict(round=i,parameter=k if i else 'base',before=old if i else None,
                 after=p[k] if i else None,loss=score(errors(p)),checks=qa,parameters=p)
        metrics.append(row)
        silhouettes(m,output/f'{i:03}.png')
        if i%10==0: print(i,row['loss'],qa['digest'],flush=True)
        (output/'rounds.json').write_text(json.dumps(metrics,indent=1),encoding='utf-8')
    assert len(set(r['checks']['digest'] for r in metrics))==101
    with open(output/'rounds.csv','w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['round','parameter','before_mm','after_mm','loss','mesh','parts','faces','symmetry99_mm','max_foot_error_mm'])
        for r in metrics:
            c=r['checks']
            writer.writerow([r['round'],r['parameter'],r['before'],r['after'],r['loss'],c['digest'],c['parts'],c['faces'],c['symmetry99_mm'],max(np.abs(c['floor']))])
    (Path(__file__).parent/'shape.json').write_text(json.dumps(p,indent=2)+'\n',encoding='utf-8')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    run(parser.parse_args().output)
