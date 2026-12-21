"""Monta a personagem a partir da folha de partes e gera os assets do jogo.

Uso: python3 tools/build_rig.py art/source/partes_v2.png art/source/dormindo.png game/assets

Saída:
  game/assets/atlas.png   todas as peças num único atlas (1 textura = 1 draw call)
  game/assets/rig.json    posição, pai, pivô, malha e regiões de física de cada peça
  art/assembled.png       prévia da montagem (para conferir)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

SCALE = 2  # folha -> mundo do jogo (pixel art)
PAD = 12

# Onde cada peça está na folha (um ponto dentro dela)
SEEDS = {'hair_back': (666, 220), 'head': (180, 220), 'hair_front': (410, 150), 'torso': (200, 500),
         'arm_l': (440, 550), 'arm_r': (690, 550), 'leg_l': (175, 900), 'leg_r': (440, 900),
         'pelvis': (720, 800)}
# Deslocamento de cada peça para encaixar no tórax (coordenadas da folha)
OFF = {'hair_back': (-484, 164), 'head': (4, 129), 'hair_front': (-227, 129), 'torso': (0, 0),
       'arm_l': (-385, 0), 'arm_r': (-415, -18), 'pelvis': (-512, -160), 'leg_l': (-89, -93),
       'leg_r': (-150, -125)}
# Ordem de desenho (de trás para frente), pai e pivô (coordenadas da folha, na própria peça)
PARTS = [
    dict(name='hair_back', parent='head', pivot=(646, 248), grid=(6, 10)),
    dict(name='arm_r', parent='torso', pivot=(625, 478), grid=(5, 5)),
    dict(name='leg_r', parent=None, pivot=(378, 765), grid=(5, 10)),
    dict(name='leg_l', parent=None, pivot=(232, 748), grid=(5, 10)),
    dict(name='torso', parent='pelvis', pivot=(190, 600), grid=(10, 10)),
    dict(name='pelvis', parent=None, pivot=(702, 760), grid=(7, 5)),
    dict(name='arm_l', parent='torso', pivot=(500, 470), grid=(5, 5)),
    dict(name='head', parent='torso', pivot=(158, 283), grid=(2, 2)),
    dict(name='hair_front', parent='head', pivot=(389, 283), grid=(5, 4)),
]
# Regiões de física dentro das malhas (estilo "warp deformer" do Live2D):
# bump = parte que balança (centro move mais, borda não move), coordenadas da folha
WARPS = {
    'torso': [dict(key='chest', cx=205, cy=500, rx=82, ry=52)],
    'pelvis': [dict(key='hips', cx=690, cy=800, rx=70, ry=48)],
    'leg_l': [dict(key='thigh_l', cx=180, cy=830, rx=62, ry=80)],
    'leg_r': [dict(key='thigh_r', cx=435, cy=840, rx=62, ry=80)],
    'hair_back': [dict(key='hair', kind='sway')],
    'hair_front': [dict(key='hair', kind='sway', amount=0.35)],
}


# Rosto (coordenadas do mundo do jogo, medidas na prévia montada)
FACE = {
    'eyes': [dict(x0=108, y0=59, x1=130, y1=68, lid=65), dict(x0=132, y0=63, x1=148, y1=74, lid=70)],
    'skin_sample': (110, 73),
    'cheeks': [((110, 72), (5, 2.5)), ((143, 75), (3, 2))],
    'mouth': (128, 78),
}


def make_blink(head_img, hx, hy, skin):
    """Olhos fechados desenhados por código: pálpebra cor de pele + traço de cílios."""
    a = np.asarray(head_img).copy()
    for e in FACE['eyes']:
        x0, y0, x1, y1 = (round(v) for v in (e['x0'] - hx, e['y0'] - hy, e['x1'] - hx, e['y1'] - hy))
        box = a[y0:y1, x0:x1]
        box[box[..., 3] > 0, :3] = skin
        ly = round(e['lid'] - hy)
        for x in range(x0 + 1, x1 - 1):
            curve = 1 if x in (x0 + 1, x1 - 2) else 0  # cantos levemente para cima
            a[ly - curve, x] = (40, 18, 60, 255)
        a[ly - 2, x1 - 1] = (40, 18, 60, 255)  # cílio no canto externo
    return Image.fromarray(a)


def make_blush(hx, hy):
    pts = FACE['cheeks']
    x0 = min(c[0] - r[0] for c, r in pts); y0 = min(c[1] - r[1] for c, r in pts)
    x1 = max(c[0] + r[0] for c, r in pts); y1 = max(c[1] + r[1] for c, r in pts)
    w, h = int(np.ceil(x1 - x0)) + 1, int(np.ceil(y1 - y0)) + 1
    a = np.zeros((h, w, 4), np.uint8)
    for (cx, cy), (rx, ry) in pts:
        for y in range(h):
            for x in range(w):
                d = ((x + x0 + .5 - cx) / rx) ** 2 + ((y + y0 + .5 - cy) / ry) ** 2
                if d < .45 or (d < 1 and (x + y) % 2 == 0):
                    a[y, x] = (255, 95, 150, 210)
    return Image.fromarray(a), (x0, y0)


def clean_sheet(a):
    """Tronco único: espelha o quadril (lado limpo cobre o soquete) e alisa marcas internas."""
    a = a.copy()
    x0, x1, y0, y1, cx = 600, 780, 735, 860, 690
    reg = a[y0:y1, x0:x1].copy()
    for x in range(x0, cx):
        mx = 2 * cx - x
        if mx < x1:
            a[y0:y1, x] = reg[:, mx - x0]
    sub = a[y0:y1, x0:x1]
    inside = ndimage.binary_erosion(sub[..., 3] > 128, iterations=6)
    lum = sub[..., :3].astype(int).sum(2)
    dark = ndimage.binary_dilation(inside & (lum < 300), iterations=1) & inside
    ok = (sub[..., 3] > 128) & ~dark & (lum >= 300)
    _, (iy, ix) = ndimage.distance_transform_edt(~ok, return_indices=True)
    sub[dark] = sub[iy[dark], ix[dark]]
    return a


def extract(a):
    lab, _ = ndimage.label(a[..., 3] > 128, structure=np.ones((3, 3)))
    out = {}
    for name, (x, y) in SEEDS.items():
        w = lab[y - 15:y + 15, x - 15:x + 15]
        idx = int(np.bincount(w[w > 0]).argmax())
        m = ndimage.binary_dilation(lab == idx, iterations=1)
        ys, xs = np.where(m)
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        p = a[y0:y1, x0:x1].copy()
        p[..., 3] = np.where(m[y0:y1, x0:x1], p[..., 3], 0)
        out[name] = (p, int(x0), int(y0))
    assert len({id(v) for v in out.values()}) == len(SEEDS)
    return out


def shrink(arr, w=None):
    im = Image.fromarray(arr)
    w = w or max(1, round(im.width / SCALE))
    h = max(1, round(im.height * w / im.width))
    im = im.resize((w, h), Image.BOX)
    b = np.asarray(im).copy()
    b[..., 3] = np.where(b[..., 3] >= 128, 255, 0)  # borda dura = pixel art nítida
    return Image.fromarray(b)


def pack(images, width=512, pad=2):
    x = y = shelf = 0
    pos = {}
    for name, im in sorted(images.items(), key=lambda kv: -kv[1].height):
        if x + im.width + pad > width:
            x, y, shelf = 0, y + shelf + pad, 0
        pos[name] = (x, y)
        x += im.width + pad
        shelf = max(shelf, im.height)
    h = 1 << (y + shelf).bit_length()
    atlas = Image.new('RGBA', (width, h), (0, 0, 0, 0))
    for name, im in images.items():
        atlas.paste(im, pos[name])
    return atlas, pos


def main(sheet, sleep, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    a = clean_sheet(np.asarray(Image.open(sheet).convert('RGBA')))
    pieces = extract(a)

    # Posição de cada peça no "mundo da folha" e deslocamento global para margem
    tl = {n: (x0 + OFF[n][0], y0 + OFF[n][1]) for n, (_, x0, y0) in pieces.items()}
    minx = min(v[0] for v in tl.values()) - PAD * SCALE
    miny = min(v[1] for v in tl.values()) - PAD * SCALE

    def W(n, x, y):  # ponto da folha (na peça n) -> mundo do jogo
        return round((x + OFF[n][0] - minx) / SCALE, 2), round((y + OFF[n][1] - miny) / SCALE, 2)

    small = {n: shrink(p) for n, (p, _, _) in pieces.items()}
    s = Image.open(sleep).convert('RGBA')
    small['sleep'] = shrink(np.asarray(s.crop(s.getbbox())), w=230)
    hx, hy = W('head', pieces['head'][1], pieces['head'][2])
    hx, hy = round(hx), round(hy)
    skin = np.asarray(small['head'])[FACE['skin_sample'][1] - hy, FACE['skin_sample'][0] - hx, :3]
    small['head_blink'] = make_blink(small['head'], hx, hy, skin)
    small['blush'], blush_xy = make_blush(hx, hy)

    atlas, pos = pack(small)
    atlas.save(out / 'atlas.png', optimize=True)

    parts = []
    preview_w = preview_h = 0
    for z, p in enumerate(PARTS):
        n = p['name']
        x, y = W(n, pieces[n][1], pieces[n][2])
        x, y = round(x), round(y)  # alinhado à grade de pixels
        im = small[n]
        preview_w, preview_h = max(preview_w, x + im.width), max(preview_h, y + im.height)
        warps = []
        for w in WARPS.get(n, []):
            w = dict(w)
            if 'cx' in w:
                w['cx'], w['cy'] = W(n, w['cx'], w['cy'])
                w['rx'], w['ry'] = w['rx'] / SCALE, w['ry'] / SCALE
            warps.append(w)
        parts.append(dict(name=n, z=z, parent=p['parent'], x=x, y=y, w=im.width, h=im.height,
                          u=pos[n][0], v=pos[n][1], pivot=W(n, *p['pivot']), grid=p['grid'],
                          warps=warps))
    world = [int(preview_w + PAD), int(preview_h + PAD)]
    rig = dict(world=world, atlas=[atlas.width, atlas.height], parts=parts,
               sprites={k: dict(u=pos[k][0], v=pos[k][1], w=small[k].width, h=small[k].height)
                        for k in ('sleep', 'head_blink', 'blush')},
               anchors=dict(mouth=FACE['mouth']))
    rig['sprites']['blush'].update(x=blush_xy[0], y=blush_xy[1])
    (out / 'rig.json').write_text(json.dumps(rig, indent=1))

    prev = Image.new('RGBA', tuple(world), (30, 40, 80, 255))
    for p in parts:
        prev.alpha_composite(small[p['name']], (round(p['x']), round(p['y'])))
    prev.save(Path('art') / 'assembled.png')
    print('world', world, 'atlas', atlas.size)


if __name__ == '__main__':
    main(*sys.argv[1:4])
