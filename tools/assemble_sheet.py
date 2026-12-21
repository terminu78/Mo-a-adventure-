import sys
from PIL import Image
import numpy as np
from scipy import ndimage
im=Image.open('art/source/partes_v2.png').convert('RGBA'); a=np.asarray(im)
# Tronco único: o quadril é espelhado (lado direito limpo -> lado esquerdo com soquete)
# e desenhado por cima do fim do tórax, escondendo os dois soquetes.
a=a.copy()
PX0,PX1,PY0,PY1,PCX=600,780,735,860,690
reg=a[PY0:PY1,PX0:PX1].copy()
for x in range(PX0,PCX):
    mx=2*PCX-x
    if mx<PX1: a[PY0:PY1,x]=reg[:,mx-PX0]
# Limpa marcas escuras internas (umbigo duplicado/vinco no centro): macacão liso
sub=a[PY0:PY1,PX0:PX1]
inside=ndimage.binary_erosion(sub[...,3]>128,iterations=6)
dark=inside&(sub[...,:3].astype(int).sum(2)<300)
dark=ndimage.binary_dilation(dark,iterations=1)&inside
ok=(sub[...,3]>128)&~dark&(sub[...,:3].astype(int).sum(2)>=300)
_,(iy,ix)=ndimage.distance_transform_edt(~ok,return_indices=True)
sub[dark]=sub[iy[dark],ix[dark]]
lab,_=ndimage.label(a[...,3]>128, structure=np.ones((3,3)))
SEEDS={'hair_back':(666,220),'head':(180,220),'hair_front':(410,150),'torso':(200,500),'arm_l':(440,550),
       'arm_r':(690,550),'leg_l':(175,900),'leg_r':(440,900),'pelvis':(720,800)}
def _seed(x,y):
    w=lab[y-15:y+15,x-15:x+15]; v=w[w>0]
    return int(np.bincount(v).argmax())
IDS={k:_seed(*v) for k,v in SEEDS.items()}
assert len(set(IDS.values()))==len(IDS), IDS
OFF={'hair_back':(-484,164),'head':(4,129),'hair_front':(-227,129),'torso':(0,0),'arm_l':(-385,0),
     'arm_r':(-415,-18),'pelvis':(-512,-160),'leg_l':(-89,-93),'leg_r':(-150,-125)}
ORDER=['hair_back','arm_r','leg_r','leg_l','torso','pelvis','arm_l','head','hair_front']
W,H=520,820; O=(180,0)  # origem do torso no canvas = O + torso coords - (0,?) 
canvas=Image.new('RGBA',(W,H),(30,40,80,255))
for n in ORDER:
    m=ndimage.binary_dilation(lab==IDS[n],iterations=1)
    p=a.copy(); p[...,3]=np.where(m,a[...,3],0)
    ys,xs=np.where(m); x0,y0=xs.min(),ys.min()
    piece=Image.fromarray(p[y0:ys.max()+1,x0:xs.max()+1])
    dx,dy=OFF[n]
    canvas.alpha_composite(piece,(int(x0+dx-0+O[0]-90), int(y0+dy-260)))
canvas.save(sys.argv[1] if len(sys.argv)>1 else 'assembled.png')
