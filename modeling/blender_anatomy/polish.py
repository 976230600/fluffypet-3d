"""V9b material transitions in A2 rest-space mm; all returns are linear RGB."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from coat import field,ramp as S,mix

def mask_noise(pos,scale,seed):
    return field(pos*np.array(scale,'f'),seed).astype('f')

def face(col,positions,fine):
    x,y,z=positions.T
    a=np.abs(z)
    # Elongated noise along the hair shafts provides two independently
    # varying feather widths, neither tied to a UV island or a tissue boundary.
    fleck=mask_noise(positions,[.41,.21,1.14],2732)
    fan=mask_noise(positions,[.065,.057,.117],805)
    down=mask_noise(positions,[.18,.105,.45],37)
    scatter=fleck+.71*fine+.31*down
    local=y-275
    # Reduce the harder, already-registered crown tracks before reintroducing
    # the bifurcation, broken medial strokes and the two lateral hooks.
    arch=local-.30*(x-201)
    weight=S(276,287,y)*S(143,187,x)*S(40,23,a)
    sweep=np.clip((arch-2)/41,0,1)
    pen=a+1.38*fan+.92*down+.76*scatter+.68*np.sign(z)
    crossing=abs(pen-(.55*np.clip(arch-1,0,16)+.56))
    fork=S(3.7,.27,crossing)*S(-1,5,arch)*S(19,11,arch)
    centre=S(3.7,.18,abs(z-.65-1.39*fan-.84*scatter))*S(10,25,arch)*S(51,36,arch)
    wedge=5.5+11*sweep+2.1*np.sin(4.73*sweep+.32*np.sign(z))
    split=S(4.85,.93,abs(pen-wedge))*S(4,11,arch)
    hook=17.2+12.4*sweep-5.5*np.exp(-((arch-13)/6.8)**2)
    side=S(5.4,1.24,abs(pen-hook))*S(1,11,arch)
    streak=np.maximum.reduce([fork,centre,split,side])
    fray=np.clip(.81+.28*down+.23*scatter+.16*fan,.28,1)
    silver=np.clip(.337+.07*fan+.098*down+.116*scatter,.106,.565)
    base=np.c_[silver*.963,silver,silver*1.036]
    pigment=mix(base,[.013,.017,.022],streak*fray)
    col=mix(col,pigment,.77*weight)
    # Continue three fractured tufts over the crown into the dark collar.
    back=S(136,153,x)*S(204,171,x)*S(281,302,y)*S(37,28,a)
    splay=12.5+4.6*S(193,147,x)+1.8*down+2.1*fan
    m=np.minimum(np.abs(pen-splay),np.abs(z+1.7*fan+scatter))
    col=mix(col,[.024,.026,.033],back*S(7.5,1.25,m)*np.clip(.65+.21*scatter+.18*fan,.12,.87))
    # A tapered pale wedge above each medial canthus crosses the ends
    # of the ink strokes. Keep the two shapes similar but not mirrored.
    width=3.95-S(8,23,local)*1.31
    mark=np.exp(-((pen-11.35-.08*local)/width)**2-((local-12-.85*np.sign(z))/8.2)**2)
    col=mix(col,[.652,.671,.665],.83*mark*S(179,206,x))
    # Desaturate the older registered biscuit region, then tint a continuous
    # narrow volume, retaining luminance variation from the coat photographs.
    width=7.2+.14*(y-253)+1.3*fan
    edge=np.abs(z+.46*down+.38*scatter)
    bridge=S(207,219,x)*S(251,256,y)*S(285,269,y)
    blend=bridge*S(15.4,5.2,edge)
    light=col@np.array([.26,.63,.11])
    luminance=np.clip(.30*light+.70*(.389+.034*down+.027*scatter),.125,.58)
    warm=np.exp(-(edge/np.maximum(3,width))**2-((y-258.7)/10.4)**2)
    tint=mix(np.array([[.972,1.,1.04]]),[1.119,.974,.797],warm)
    col=mix(col,luminance[:,None]*tint,.93*blend)
    return col

def paw(col,positions,grain,pads):
    x,y,z=positions.T
    p=x-np.where(x>0,117,-103)
    q=abs(z)-np.where(x>0,39.6,41.6)
    fleck=mask_noise(positions,[.22,.29,.41],1187)
    tufts=mask_noise(positions,[.097,.088,.118],3951)
    dust=.46*grain+.59*fleck+.79*tufts
    # A broken lower bracelet turns obliquely from the outer wrist to
    # the medial metacarpal rise. A smaller secondary fleck reaches the toes.
    axis=y+.42*p-.28*q+1.65*dust
    bend=axis-24.1-.012*q*q
    broken=S(-.35,.25,tufts+.28*fleck+.24)
    streak=S(5.4,1.1,abs(bend))*broken
    cluster=np.exp(-((q+5.-.27*(p-9)+1.35*dust)/5.6)**2-((p-10+1.82*dust)/5.7)**2)
    offset=np.exp(-((q-9.2+1.72*dust)/3.9)**2-((p-5+1.2*dust)/6.35)**2)
    spot=np.maximum(cluster,offset)*S(10,19,y)
    band=np.maximum(.69*streak,.56*spot)
    base=mix(np.array([[.365,.391,.431]]),[.466,.485,.511],S(5,16,y))
    base*=np.clip(.97+.19*dust,.64,1.17)[:,None]
    # Preserve the transverse fur divisions; the axial mask softens
    # before the wrist and does not end at the palm topology boundary.
    norm=S(5,16,y)*S(41,25,axis)
    col=mix(col,base,norm*.72)
    col=mix(col,[.029,.033,.042],band*S(11,17,y))
    dip=np.minimum(abs(q),abs(abs(q)-9.4))
    col=mix(col,[.064,.073,.091],.65*S(1.52,.15,dip)*S(6,15,p)*S(25,15,y))
    # Smoky web and feathered toe undersides. Preserve dark leather
    # only on the load-bearing centres of the pad objects.
    shade=np.clip(.123+.030*dust+.032*tufts,.074,.222)
    smoke=np.c_[.90*shade,.98*shade,1.12*shade]
    depth=S(12.45,3.75,y+.65*dust)
    col=mix(col,smoke,depth)
    return mix(col,[.029,.030,.036],pads*S(3.19,1.38,y))

def pinna(col,positions,n,inside,helix,grain):
    x,y,z=positions.T
    a=abs(z)
    nap=mask_noise(positions,[.14,.29,.83],262)
    dust=mask_noise(positions,[.092,.084,.127],2514)
    incidence=n[:,0]+.4*n[:,2]*np.sign(z)
    concha=S(-.21,.68,incidence)*S(335,320,y)
    inner=concha*(.73+.27*inside)
    rim=np.maximum(helix*S(-.65,.21,incidence),S(-.55,.34,incidence)*S(302,325,y))
    shell=mix(np.array([[.060,.068,.082]]),[.176,.184,.190],rim)
    shell*=1-.32*S(320,336,y)[:,None]
    tissue=mix(np.array([[.182,.149,.152]]),[.251,.206,.205],S(332,307,y))
    shell=mix(shell,tissue,inner*(1-.28*rim))
    shell*=np.clip(.99+.15*dust+.121*nap+.105*grain,.64,1.37)[:,None]
    fold=S(286,311,y+.20*(a-46)+1.91*grain+2.42*dust)
    return mix(col,shell,fold)
