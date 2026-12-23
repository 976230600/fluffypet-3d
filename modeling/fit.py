"""Fit the sculpt to an adult cat silhouette. Run with python -B modeling/fit.py."""
from kitten import *
import argparse, csv
from PIL import Image,ImageDraw
from hashlib import sha256

# Adult proportions in millimetres. All targets are design choices.
# Silver tabby with a short bridge and broad cheek pads.
GOALS = dict(width=62.4, crown=53.5, depth=51.3, cheek=11.7, cheekY=262., jaw=23.7,
             jawY=240.7, whisker=15.4, lipX=214.2, noseX=233.7, noseY=260.,
             eyeSep=24.65, eyeY=281.65, eyeRx=11.16, eyeRy=9.29, earGap=33.2, earSpread=20.6,
             earEnd=347.35, earBase=22.8, earCup=9.15, neck=59.5, ruff=78.6, hip=78.7,
             rib=82.1, belly=84.5, thigh=36.2, arm=25.1, wrist=20.7, paw=23.45, foot=23.6, ankle=19.4, tail=20.65)
PROBES = np.array([
 (169,329,0),(169,325,20),(173,319,32),(169,300,57),(170,283,68),(175,267,74),
 (177,250,67),(177,241,57),(204,227,0),(216,237,0),(224,245,10),
 (228.6,252,11),(234,260,0),(225,270,0),(218,281,0),(211,302,0),
 (217,281,25),(219,291,25),(216,295,26),(211,273,37),(217,266,20),
 (151,278,-68),(137,272,57),(159,290,65),(152,299,57),(170,286,68),
 (-106,169,79),(-30,166,82),(32,167,81),(85,171,79),(-118,136,73),
 (-35,80,0),(-8,258,0),(8,88,0),(112,42,60),(-124,44,61)
],float)
PROBES[:26,1]-=HEAD_DROP

def errors(p):
    # The controls are soft priors. Boundary and landmark terms compete.
    a = [(p[k] - target) * (3.2 if k in ('eyeSep','eyeRx','eyeRy','eyeY','noseY','noseX','earGap','earEnd','depth','crown','width','cheek','earBase','earSpread') else 1.55)
         for k,target in GOALS.items()]
    surf = field(*PROBES.T,p)
    return np.r_[a, surf*.69]

def score(r): return float(np.dot(r,r))

def topology(p):
    v,t = volume(p,3.6)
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

# Fit a continuous apple-shaped outline from the mandibular shelf
# through the eye line and temple. Endpoints join the unchanged neck
# and ear with zero slope. Work on the actual simplified mesh.
def fit_cheeks(p):
    from scipy.optimize import least_squares
    m=mesh(p,1.22,96000)
    x,y,z=m.vertices.T
    keep=(x>141)&(z>45)&(y>210)&(y<286)
    x,y,z=x[keep],y[keep],z[keep]
    sections=[np.abs(y-h)<1.8 for h in CHEEK_Y[1:-1]]
    target=np.array([64.1,67.1,69.1,69.65,69.31,68.47,66.86,64.40,61.33])
    def residual(q):
        outline=z-cheek_inset(x,y,z,np.r_[0.,q,0.])
        errors=[max(outline[i])-r for i,r in zip(sections,target)]
        return np.r_[errors,.19*np.diff(np.r_[0.,q,0.],n=2)]
    fit=least_squares(residual,np.array([0.,1.,2.55,4.,5.,5.45,5.35,4.69,2.72]),
                      bounds=(-1.,6.5))
    assert fit.success and np.max(np.abs(fit.fun[:len(target)]))<.45
    p['cheekInset']=np.r_[0.,fit.x,0.].round(5).tolist()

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
    save_shape(p)

def save_shape(p):
    fit_cheeks(p)
    (Path(__file__).parent/'shape.json').write_text(json.dumps(p,indent=2)+'\n',encoding='utf-8',newline='\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--cheeks-only',action='store_true',
                        help='Keep the validated body fit and update the cheek profile only')
    args=parser.parse_args()
    if args.cheeks_only:
        save_shape(json.loads(Path(__file__).with_name('shape.json').read_text()))
    else:
        run(args.output)
