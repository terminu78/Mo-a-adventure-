from PIL import Image
import numpy as np
from scipy import ndimage
im=Image.open('art/source/partes_v2.png').convert('RGBA'); a=np.asarray(im)
# encaixes (soquetes) viram buracos transparentes: a peça de trás aparece por dentro
a=a.copy(); Y,X=np.mgrid[:a.shape[0],:a.shape[1]]
for cx,cy,rx,ry in [(657,818,28,25),(122,613,22,22)]:
    hole=((X-cx)/rx)**2+((Y-cy)/ry)**2<1
    # preenche com o roxo claro vizinho (pixel mais próximo que seja 'tecido' claro)
    light=(a[...,3]>128)&(a[...,:3].astype(int).sum(2)>330)&~hole
    _,(iy,ix)=ndimage.distance_transform_edt(~light,return_indices=True)
    a[hole]=a[iy[hole],ix[hole]]
lab,_=ndimage.label(a[...,3]>128, structure=np.ones((3,3)))
IDS={'hair_back':83,'head':227,'hair_front':228,'torso':707,'arm_l':864,'arm_r':865,'leg_l':1480,'leg_r':1489,'pelvis':1491}
OFF={'hair_back':(-484,164),'head':(4,129),'hair_front':(-227,129),'torso':(0,0),'arm_l':(-385,0),
     'arm_r':(-415,-18),'pelvis':(-512,-160),'leg_l':(-89,-93),'leg_r':(-150,-125)}
ORDER=['hair_back','arm_r','leg_r','leg_l','pelvis','torso','arm_l','head','hair_front']
W,H=520,820; O=(180,0)  # origem do torso no canvas = O + torso coords - (0,?) 
canvas=Image.new('RGBA',(W,H),(30,40,80,255))
for n in ORDER:
    m=ndimage.binary_dilation(lab==IDS[n],iterations=1)
    p=a.copy(); p[...,3]=np.where(m,a[...,3],0)
    ys,xs=np.where(m); x0,y0=xs.min(),ys.min()
    piece=Image.fromarray(p[y0:ys.max()+1,x0:xs.max()+1])
    dx,dy=OFF[n]
    canvas.alpha_composite(piece,(int(x0+dx-0+O[0]-90), int(y0+dy-260)))
canvas.resize((W*2//2,H*2//2)).save('/tmp/claude-0/s/474870857555/scratchpad/assembled.png')
