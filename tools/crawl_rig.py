"""Monta a pose "rastejando" (de lado) a partir da folha de partes art/source/rastejar_partes.png.

Cada peça é recortada do fundo cinza, posicionada pela junta (âncora) no ponto da peça-mãe
e reduzida para a escala do jogo. O motor (game/main.js) anima as juntas: braços e pernas
alternados (marcha diagonal), cabeça e quadril balançando, física nos glúteos/peito/cabelo.
"""
import math
import numpy as np
from PIL import Image
from scipy import ndimage

SHEET = "art/source/rastejar_partes.png"
# Caixas das peças na folha (x0, y0, x1, y1), sem os títulos
BOX = {"head": (35, 92, 225, 320), "hairF": (245, 92, 470, 320), "hairB": (495, 92, 845, 360),
       "torso": (20, 458, 330, 725), "armF": (352, 458, 585, 720), "armB": (612, 458, 845, 720),
       "legU": (18, 838, 265, 1120), "hip": (592, 838, 845, 1045)}

# Ordem = camadas (de trás para frente). anchor/at em coordenadas da folha; ang em graus (anti-horário).
# hide: só serve de referência (o tronco precisa existir antes do cabelo de trás).
LAYOUT = [  # ângulos totais: tronco -40°, quadril -30°, pernas -30°, braços -20°/-25°, cabeça -20°
    dict(name="torso_ref", part="torso", anchor=(68, 662), target=(300, 250), ang=-40, hide=True),
    dict(name="hairB", part="hairB", anchor=(770, 118), parent="torso_ref", at=(228, 492), off=(-10, -120), ang=27,
         rig_parent="head", sway=True, grid=(6, 6)),
    dict(name="armB", part="armB", anchor=(690, 512), parent="torso_ref", at=(160, 527), off=(15, -5), ang=15, dark=0.72),
    dict(name="legB", part="legU", anchor=(110, 885), parent="torso_ref", at=(68, 662), off=(0, 40), ang=10, dark=0.72),
    dict(name="torso", part="torso", anchor=(68, 662), target=(300, 250), ang=-40, grid=(6, 4),
         bump=dict(key="chest", c=(255, 600), r=(60, 50))),
    dict(name="legF", part="legU", anchor=(110, 885), parent="torso", at=(68, 662), off=(-20, 50), ang=10),
    # quadril: tira o "toco" da coxa que apontaria para trás nesta pose
    dict(name="hip", part="hip", anchor=(815, 895), parent="torso", at=(68, 662), off=(35, 20), ang=10, grid=(6, 6),
         cut=[(600, 965), (700, 1000), (730, 1045), (600, 1045)], bump=dict(key="glute_l", c=(705, 945), r=(95, 80))),
    dict(name="armF", part="armF", anchor=(392, 500), parent="torso", at=(160, 527), ang=20),
    dict(name="head", part="head", flip=True, anchor=(102, 292), parent="torso", at=(228, 492), ang=20, grid=(3, 3)),
    dict(name="hairF", part="hairF", flip=True, anchor=(360, 125), parent="head", at=(128, 130)),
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
                        pivot=(tx * scale, ty * scale), parent=("c_" + parent) if parent and parent != "torso_ref" else
                        ("c_torso" if parent == "torso_ref" else None), grid=e.get("grid", (2, 2)), warps=warps))
    return out
