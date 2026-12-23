"""Register the V2 craniofacial landmarks in the existing body frame.
The dimensions below are modelling targets, not inferred biometric data.
"""
from pathlib import Path
import json
import numpy as np
from scipy.optimize import least_squares
from kitten import HEAD_DROP, EAR_Y, head
from orbits import APEX, IRIS, YAW

def residual(a):
    sep,y,rx,ry,nose_x,nose_y,ear_gap,spread,end,base=a
    # Fit coupled widths, clearances and projection instead of varying
    # the eye centres independently. All dimensions are millimetres.
    return [2*rx-23.6, 2*ry-18.30, 2*(sep-rx)-26, y-HEAD_DROP-259.25,
            nose_x-APEX-23.3, y-nose_y-20.65, 2*base-49.5,
            2*(ear_gap-base)-30.5, ear_gap+spread-58.6, end-EAR_Y-54.8]

def run():
    path=Path(__file__).with_name('shape.json')
    p=json.loads(path.read_text(encoding='utf-8'))
    keys=['eyeSep','eyeY','eyeRx','eyeRy','noseX','noseY','earGap','earSpread','earEnd','earBase']
    fit=least_squares(residual,[24.,278.,11.,9.5,232.,256.,34.,16.,347.,21.])
    assert fit.success and np.max(np.abs(fit.fun))<1e-5
    p.update(zip(keys,np.round(fit.x,4).tolist()))
    p["lipX"]=round(p["noseX"]-22.3,4)
    assert IRIS<p['eyeRx'] and p['eyeSep']>2*p['eyeRx']
    assert 0<YAW<.3
    # Check the forehead and the nose against the actual field prior
    # to orbital surgery. The brow is finished on the lid mesh.
    from scipy.optimize import brentq
    def front(y,z):
        return brentq(lambda x:head(x,y,z,p),188.,250.)
    assert front(290,0)>front(305,0)>front(315,0)
    assert front(260.6,0)>front(277,0)+11
    path.write_text(json.dumps(p,indent=2)+'\n',encoding='utf-8',newline='\n')
    print('Craniofacial registration',dict(zip(keys,fit.x.round(4).tolist())))

if __name__=='__main__':
    run()
