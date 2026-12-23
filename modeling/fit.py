"""Register the V4 craniofacial landmarks in the existing body frame.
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
    return [2*rx-23., 2*ry-19.52, 2*(sep-rx)-27.8, y-HEAD_DROP-257.1,
            nose_x-APEX-19.6, y-nose_y-18.50, 2*base-46.8,
            2*(ear_gap-base)-39.2, ear_gap+spread-63.8, end-EAR_Y-52.65]

def run():
    path=Path(__file__).with_name('shape.json')
    p=json.loads(path.read_text(encoding='utf-8'))
    keys=['eyeSep','eyeY','eyeRx','eyeRy','noseX','noseY','earGap','earSpread','earEnd','earBase']
    fit=least_squares(residual,[24.,278.,11.,9.5,232.,256.,34.,16.,347.,21.])
    assert fit.success and np.max(np.abs(fit.fun))<1e-5
    p.update(zip(keys,np.round(fit.x,4).tolist()))
    p["lipX"]=round(p["noseX"]-22.4,4)
    p["whisker"]=17.5
    p["upperLidDrop"]=1.06
    p["tipSplay"]=2.5
    p.update(neck=51.5,ruff=69.2,hip=69.4,rib=72.5,belly=74.8,
             arm=21.1,wrist=16.9,thigh=31.4,ankle=15.9,paw=21.4,
             foot=21.95,tail=18.6,jaw=24.25)
    assert IRIS<p['eyeRx'] and p['eyeSep']>2*p['eyeRx']
    assert 0<YAW<.3
    # Check the forehead and the nose on the same orbital field that
    # defines the final sliding eyelid surface.
    from scipy.optimize import brentq
    def front(y,z):
        return brentq(lambda x:head(x,y,z,p),188.,250.)
    assert front(290,0)>front(305,0)>front(315,0)
    assert front(260.6,0)>front(277,0)+9
    path.write_text(json.dumps(p,indent=2)+'\n',encoding='utf-8',newline='\n')
    print('Craniofacial registration',dict(zip(keys,fit.x.round(4).tolist())))

if __name__=='__main__':
    run()
