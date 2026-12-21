"""Imagem do modo "Bunda livre" (Nyx deitada de costas): recorta o fundo e gera a config de física.

Entrada: art/source/nyx_costas_deitada.png (768x768). Saída: game/assets/nyx_back.png (512px, alfa duro,
96 cores) e game/assets/nyx_back.json (região visível = bunda e pernas; glúteos; rosto; normalizado 0..1).
"""
import json

import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy import ndimage

SRC = 'art/source/nyx_costas_deitada.png'
S = 768.0
# área que se mexe e aparece (bunda + pernas); cabeça, braços e ombros ficam de fora (escondidos)
POLY = [(112, 300), (190, 205), (300, 185), (470, 183), (575, 210), (650, 300), (668, 420), (650, 540),
        (768, 650), (768, 768), (0, 768), (0, 700), (100, 560), (102, 420)]
BUMPS = [dict(x=245, y=330, rx=130, ry=145, a=-8), dict(x=470, y=318, rx=135, ry=150, a=8)]
CFG = dict(poly=[[round(x / S, 4), round(y / S, 4)] for x, y in POLY],
           bumps=[dict(x=round(b['x'] / S, 4), y=round(b['y'] / S, 4), rx=round(b['rx'] / S, 4),
                       ry=round(b['ry'] / S, 4), a=b['a']) for b in BUMPS],
           head=[0.56, 0.13], slot=[0.47, 0.6])


def main():
    im = Image.open(SRC).convert('RGB')
    m = np.array(remove(im, session=new_session('isnet-anime'), only_mask=True)) > 128
    m = ndimage.binary_opening(m, np.ones((5, 5)))
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.03])
    m = ndimage.binary_fill_holes(m)
    # chão azul-escuro entre as pernas (o recorte deixa): cor azulada ligada à borda de baixo sai
    px = np.array(im).astype(int); r, g, b = px[..., 0], px[..., 1], px[..., 2]
    navy = (g > r) & (b > g + 20) & (b < 150)
    lab2, _ = ndimage.label(navy)
    edge = set(np.unique(lab2[-1, :])) | set(np.unique(lab2[:, 0])) | set(np.unique(lab2[:, -1]))
    edge.discard(0)
    m &= ~np.isin(lab2, list(edge))
    m = ndimage.binary_opening(m, np.ones((3, 3)))
    rgba = np.dstack([np.array(im), (m * 255).astype(np.uint8)])
    out = Image.fromarray(rgba, 'RGBA').resize((512, 512), Image.NEAREST)
    a = out.getchannel('A')
    q = out.convert('RGB').quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGBA')
    q.putalpha(a)
    q.save('game/assets/nyx_back.png', optimize=True)
    json.dump(CFG, open('game/assets/nyx_back.json', 'w'))
    print('ok', q.size)


if __name__ == '__main__':
    main()
