"""Monta a pose "rastejando" (de lado) a partir da folha de partes art/source/rastejar_partes.png.

Cada peça é recortada do fundo cinza, posicionada pela junta (âncora) no ponto da peça-mãe
e reduzida para a escala do jogo. O motor (game/main.js) anima as juntas: braços e pernas
alternados (marcha diagonal), cabeça e quadril balançando, física nos glúteos/peito/cabelo.
"""
import math
import numpy as np
from PIL import Image
from scipy import ndimage

SHEET = "art/source/de_quatro_partes.png"
# Caixas das peças na folha (x0, y0, x1, y1), sem os títulos
BOX = {"head": (55, 100, 225, 310), "hairF": (272, 100, 475, 305), "hairB": (512, 52, 838, 408),
       "torso": (40, 487, 305, 760), "armL": (357, 487, 562, 767), "armR": (620, 487, 823, 767),
       "legL": (25, 862, 298, 1125), "legR": (318, 862, 590, 1125), "pelvis": (617, 862, 838, 1058)}

# Ordem = camadas (de trás para frente). anchor/at em coordenadas da folha; ang em graus (anti-horário).
# Ela olha para a direita: braço "direito" (dedos para a frente) e perna "esquerda" (joelho para a frente);
# o braço/perna do outro lado são as mesmas peças, mais escuras (profundidade).
T_ANG = -62
HIP_REL = 62   # pelve fica na pose da folha
LEG_REL = 0    # perna volta à vertical (coxa para baixo, canela no chão)
LAYOUT = [
    dict(name="torso_ref", part="torso", anchor=(75, 700), target=(400, 300), ang=T_ANG, hide=True),
    dict(name="head_ref", part="head", anchor=(127, 292), parent="torso_ref", at=(196, 514), ang=-T_ANG, hide=True),
    dict(name="hairB", part="hairB", anchor=(720, 88), parent="head_ref", at=(140, 135), off=(0, 0), ang=0,
         rig_parent="head", sway=True, grid=(6, 8)),
    dict(name="armB", part="armR", anchor=(648, 540), parent="torso_ref", at=(140, 578), off=(10, -4), ang=-T_ANG - 12, dark=0.72,
         cut=[(628, 522), (664, 522), (664, 558), (628, 558)]),
    dict(name="hip_ref", part="pelvis", anchor=(770, 945), parent="torso_ref", at=(75, 700), ang=HIP_REL, hide=True),
    dict(name="legB", part="legL", anchor=(200, 915), parent="hip_ref", at=(690, 988), off=(14, -8), ang=LEG_REL, dark=0.72,
         cut=[(236, 896), (270, 896), (270, 932), (236, 932)]),
    dict(name="hip", part="pelvis", anchor=(770, 945), parent="torso_ref", at=(75, 700), off=(0, 0), ang=HIP_REL, grid=(6, 6),
         bump=dict(key="glute_l", c=(700, 975), r=(70, 60))),
    dict(name="torso", part="torso", anchor=(75, 700), target=(400, 300), ang=T_ANG, grid=(6, 6),
         bump=dict(key="chest", c=(225, 620), r=(60, 55))),
    dict(name="legF", part="legL", anchor=(200, 915), parent="hip", at=(690, 988), ang=LEG_REL, cut=[(236, 896), (270, 896), (270, 932), (236, 932)]),
    dict(name="armF", part="armR", anchor=(648, 540), parent="torso", at=(140, 578), ang=-T_ANG - 12, cut=[(628, 522), (664, 522), (664, 558), (628, 558)]),
    dict(name="head", part="head", anchor=(127, 292), parent="torso", at=(196, 514), ang=-T_ANG - 5, grid=(3, 3)),
    dict(name="hairF", part="hairF", anchor=(375, 138), parent="head", at=(145, 142)),
]


def extract():
    im = np.asarray(Image.open(SHEET).convert("RGB")).astype(int)
    sat = im.max(2) - im.min(2)
    mask = (sat > 45) | (im.sum(2) < 200)  # fundo cinza: pouca saturação e claro
    parts = {}
    for n, (x0, y0, x1, y1) in BOX.items():
        x0, y0, x1, y1 = x0 + 6, y0 + 6, x1 - 6, y1 - 6  # tira a moldura
        m = ndimage.binary_opening(mask[y0:y1, x0:x1], iterations=1)
        lab, k = ndimage.label(m)
        m = lab == (np.argmax(ndimage.sum(m, lab, range(1, k + 1))) + 1)
        m = ndimage.binary_fill_holes(m)
        p = Image.fromarray(np.dstack([im[y0:y1, x0:x1], m * 255]).astype(np.uint8))
        bx = p.getbbox()
        parts[n] = (p.crop(bx), (x0 + bx[0], y0 + bx[1]))
    return parts


def build(scale):
    """Devolve as peças já posicionadas e reduzidas: name, img, x, y, pivot, parent, grid, warps (coords da pose)."""
    src = extract()
    T, out = {}, []
    for e in LAYOUT:
        img, (bx, by) = src[e["part"]]
        if e.get("cut"):  # remove um pedaço que não existe nesta pose (coords da folha)
            from PIL import ImageDraw
            img = img.copy(); msk = Image.new("L", img.size, 0)
            ImageDraw.Draw(msk).polygon([(x - bx, y - by) for x, y in e["cut"]], fill=255)
            a = np.asarray(img).copy(); a[np.asarray(msk) > 0, 3] = 0; img = Image.fromarray(a)
        flip = e.get("flip", False)
        if flip:
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
        if e.get("dark"):
            a = np.asarray(img).astype(float); a[..., :3] *= e["dark"]; img = Image.fromarray(a.astype(np.uint8))

        def loc(p, flip=flip, bx=bx, by=by, w=img.width):
            x, y = p[0] - bx, p[1] - by
            return (w - 1 - x if flip else x), y
        ax, ay = loc(e["anchor"])
        if "parent" in e:
            P = T[e["parent"]]
            px, py = P["fn"](*e["at"]); off = e.get("off", (0, 0))
            tx, ty, tot = px + off[0], py + off[1], P["ang"] + e.get("ang", 0)
        else:
            (tx, ty), tot = e["target"], e.get("ang", 0)
        A = math.radians(tot)

        def fn(sx, sy, loc=loc, ax=ax, ay=ay, tx=tx, ty=ty, A=A):
            x, y = loc((sx, sy)); x -= ax; y -= ay
            return tx + math.cos(A) * x + math.sin(A) * y, ty - math.sin(A) * x + math.cos(A) * y
        T[e["name"]] = dict(fn=fn, ang=tot)
        if e.get("hide"):
            continue
        w, h = img.size
        R = int(math.hypot(max(ax, w - ax), max(ay, h - ay))) + 2
        pad = Image.new("RGBA", (2 * R, 2 * R), (0, 0, 0, 0)); pad.paste(img, (R - int(ax), R - int(ay)))
        rot = pad.rotate(tot, resample=Image.NEAREST)
        bb = rot.getbbox(); rot = rot.crop(bb)
        X, Y = tx - R + bb[0], ty - R + bb[1]
        # reduz para a escala do jogo (BOX + alfa duro = pixel art nítida)
        sw, sh = max(1, round(rot.width * scale)), max(1, round(rot.height * scale))
        sm = np.asarray(rot.resize((sw, sh), Image.BOX)).copy()
        sm[..., 3] = np.where(sm[..., 3] >= 128, 255, 0)
        warps = []
        if e.get("bump"):
            cx, cy = fn(*e["bump"]["c"])
            warps.append(dict(key=e["bump"]["key"], cx=cx * scale, cy=cy * scale,
                              rx=e["bump"]["r"][0] * scale, ry=e["bump"]["r"][1] * scale))
        if e.get("sway"):
            warps.append(dict(key="hair", kind="sway"))
        parent = e.get("rig_parent", e.get("parent"))
        out.append(dict(name="c_" + e["name"], img=Image.fromarray(sm), x=X * scale, y=Y * scale,
                        pivot=(tx * scale, ty * scale), parent=("c_" + parent.replace("_ref", "")) if parent else None, grid=e.get("grid", (2, 2)), warps=warps))
    return out
