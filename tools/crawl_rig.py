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

# Juntas na folha (coordenadas da própria peça)
WAIST = (80, 692)        # ponta da cintura do tronco (onde entram as pernas)
NECK = (198, 536)        # base do pescoço no tronco
SHOULDER = (140, 575)    # soquete do ombro no tronco
HEAD_NECK = (130, 268)   # base do pescoço na cabeça
ARM_BALL = (685, 537)    # centro da bola do ombro no braço
LEG_HIP = (200, 940)     # dentro do glúteo da perna
CUT_ARM_PEG = [(628, 522), (664, 522), (664, 558), (628, 558)]
CUT_LEG_PEG = [[(236, 896), (270, 896), (270, 932), (236, 932)],
               [(175, 868), (220, 868), (220, 881), (175, 881)]]  # + rebarba rosa da moldura no topo do glúteo
CUT_HEAD_PEG = [(95, 272), (175, 272), (175, 300), (95, 300)]
CUT_TORSO_PEG = [(170, 495), (225, 495), (225, 540), (170, 540)]  # pino rosa do pescoço (a cabeça tem o próprio)
# faixa escura + etiqueta da cintura: de quatro fica à mostra entre o glúteo e o peito -> vira roxo do macacão
FILL_WAIST = [(100, 628), (160, 628), (160, 700), (100, 700)]

# Pose encaixada na silhueta art/source/silhueta_quatro.png (python3 tools/fit_pose.py crawl).
# Ângulos em graus (anti-horário); *_dx/_dy deslocam a junta no tronco (unidades da folha).
POSE = {"S": 1.805, "T": -42.31, "tx": 196.24, "ty": 302.1, "head": 50, "hair": -5, "armF": 43.13, "armB": 39.23,
        "legF": 42.0, "legB": 43.47, "armK": 1.098, "legK": 1.005, "armF_dx": -2.03, "armF_dy": -11.28,
        "armB_dx": -9.27, "armB_dy": -0.44, "legF_dx": 15.2, "legF_dy": 15.57, "legB_dx": 24.05, "legB_dy": -23.85}
# limites do encaixe: o braço/perna de trás fica perto do da frente (vista de lado)
BOUNDS = {"armK": (0.9, 1.35), "legK": (0.9, 1.3), "armB_dx": (-20, 20), "armB_dy": (-20, 20),
          "legB_dx": (-25, 25), "legB_dy": (-25, 25), "armF_dx": (-30, 30), "armF_dy": (-30, 30),
          "legF_dx": (-40, 60), "legF_dy": (-40, 60), "head": (50, 50), "hair": (-5, -5), "S": (1.4, 2.0)}  # cabeça reta e cabelo caindo (a silhueta tem mais volume de cabelo que a peça)
# o que toca o chão na silhueta: palma das mãos, joelho e bico do tênis (y na silhueta)
CONTACTS = [("armF", (770, 745), 895), ("armB", (770, 745), 895), ("legF", (240, 1102), 880),
            ("legB", (240, 1102), 880), ("legF", (45, 1092), 862), ("legB", (45, 1092), 862),
            ("head", (165, 250), 405, 845)]  # queixo: a cabeça fica onde está a da silhueta


def make_layout(P=None):
    """Ordem = camadas (de trás para frente). Ela olha para a direita: os dois braços usam a peça
    "braço direito" (dedos para a frente) e as duas pernas a "perna esquerda" (pés para trás);
    braço/perna do outro lado ficam mais escuros (profundidade)."""
    P = P or POSE
    def j(p, *keys):
        return p[0] + sum(P[k + "_dx"] for k in keys), p[1] + sum(P[k + "_dy"] for k in keys)
    return [
        dict(name="torso_ref", part="torso", anchor=WAIST, target=(P["tx"], P["ty"]), ang=P["T"], hide=True),
        dict(name="head_ref", part="head", anchor=HEAD_NECK, parent="torso_ref", at=NECK, ang=P["head"], hide=True),
        dict(name="hairB", part="hairB", anchor=(720, 88), parent="head_ref", at=(140, 135), ang=P["hair"],
             rig_parent="head", sway=True, grid=(6, 8)),
        dict(name="armB", part="armR", anchor=ARM_BALL, parent="torso_ref", at=j(SHOULDER, "armF", "armB"), ang=P["armB"], scale=P["armK"],
             dark=0.72, cut=CUT_ARM_PEG, rig_parent="torso"),
        dict(name="legB", part="legL", anchor=LEG_HIP, parent="torso_ref", at=j(WAIST, "legF", "legB"), ang=P["legB"], scale=P["legK"],
             dark=0.72, cut=CUT_LEG_PEG),
        dict(name="torso", part="torso", anchor=WAIST, target=(P["tx"], P["ty"]), ang=P["T"], grid=(6, 6),
             cut=CUT_TORSO_PEG, fill=FILL_WAIST, bump=dict(key="chest", c=(225, 620), r=(60, 55))),
        dict(name="legF", part="legL", anchor=LEG_HIP, parent="torso", at=j(WAIST, "legF"), ang=P["legF"], scale=P["legK"], grid=(6, 6),
             cut=CUT_LEG_PEG, bump=dict(key="glute_l", c=(150, 935), r=(85, 65))),
        dict(name="armF", part="armR", anchor=ARM_BALL, parent="torso", at=j(SHOULDER, "armF"), ang=P["armF"], scale=P["armK"],
             cut=CUT_ARM_PEG),
        dict(name="head", part="head", anchor=HEAD_NECK, parent="torso", at=NECK, ang=P["head"], grid=(3, 3),
             cut=CUT_HEAD_PEG),
        dict(name="hairF", part="hairF", anchor=(375, 138), parent="head", at=(145, 142)),
    ]



def extract(sheet=None, box=None, bright=False):
    im = np.asarray(Image.open(sheet or SHEET).convert("RGB")).astype(int)
    sat = im.max(2) - im.min(2)
    mask = (sat > 45) | (im.sum(2) < 200)  # fundo cinza: pouca saturação e claro
    if bright:  # tênis brancos/azul-claro (a folha da sala tem fundo cinza mais escuro)
        mask |= im.sum(2) > 560
    tint = None
    if bright == "tint":  # camisa lilás acinzentada: o fundo cinza é quente (azul < vermelho); sombra suave fica de fora
        tint = mask | ((im[..., 2] - im[..., 0] > 4) & (im[..., 2] - im[..., 1] > 15) & (im.sum(2) > 430))
    parts = {}
    for n, (x0, y0, x1, y1) in (box or BOX).items():
        x0, y0, x1, y1 = x0 + 6, y0 + 6, x1 - 6, y1 - 6  # tira a moldura
        src = tint if tint is not None and n in ("torso", "armL", "armR") else mask  # só a camisa usa o lilás
        m = ndimage.binary_opening(src[y0:y1, x0:x1], iterations=1)
        lab, k = ndimage.label(m)
        m = lab == (np.argmax(ndimage.sum(m, lab, range(1, k + 1))) + 1)
        m = ndimage.binary_fill_holes(m)
        p = Image.fromarray(np.dstack([im[y0:y1, x0:x1], m * 255]).astype(np.uint8))
        bx = p.getbbox()
        parts[n] = (p.crop(bx), (x0 + bx[0], y0 + bx[1]))
    return parts


def build(scale, layout=None, sheet=None, box=None, prefix="c_", bright=False):
    """Devolve as peças já posicionadas e reduzidas: name, img, x, y, pivot, parent, grid, warps (coords da pose)."""
    src = extract(sheet, box, bright)
    T, out = {}, []
    for e in (layout or make_layout()):
        img, (bx, by) = src[e["part"]]
        if e.get("cut"):  # remove um pedaço que não existe nesta pose (coords da folha)
            from PIL import ImageDraw
            img = img.copy(); msk = Image.new("L", img.size, 0)
            polys = e["cut"] if isinstance(e["cut"][0][0], (list, tuple)) else [e["cut"]]  # um ou vários
            for poly in polys:
                ImageDraw.Draw(msk).polygon([(x - bx, y - by) for x, y in poly], fill=255)
            a = np.asarray(img).copy(); a[np.asarray(msk) > 0, 3] = 0; img = Image.fromarray(a)
        if e.get("fill"):  # tapa um pedaço (ex.: soquete) com a cor vizinha, sem abrir buraco
            from PIL import ImageDraw
            msk = Image.new("L", img.size, 0)
            ImageDraw.Draw(msk).polygon([(x - bx, y - by) for x, y in e["fill"]], fill=255)
            a = np.asarray(img).copy(); hole = (np.asarray(msk) > 0) & (a[..., 3] > 0)
            if e.get("fill_color"):  # cor lisa (sem puxar o contorno escuro para dentro)
                a[hole, :3] = e["fill_color"]
            else:
                _, (iy, ix) = ndimage.distance_transform_edt(hole | (a[..., 3] == 0), return_indices=True)
                a[hole] = a[iy[hole], ix[hole]]
            img = Image.fromarray(a)
        if e.get("patch"):  # pinta um pedaço novo (ex.: vão entre as coxas): (polígono, cor), coords da folha
            from PIL import ImageDraw
            a = np.asarray(img).copy()
            for poly, col in e["patch"]:
                msk = Image.new("L", img.size, 0)
                ImageDraw.Draw(msk).polygon([(x - bx, y - by) for x, y in poly], fill=255)
                m = np.asarray(msk) > 0
                a[m, :3] = col; a[m, 3] = 255
            img = Image.fromarray(a)
        k = e.get("scale", 1)  # alonga um membro (proporção da silhueta)
        if k != 1:
            img = img.resize((round(img.width * k), round(img.height * k)), Image.NEAREST)
        flip = e.get("flip", False)
        if flip:
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
        if e.get("dark"):
            a = np.asarray(img).astype(float); a[..., :3] *= e["dark"]; img = Image.fromarray(a.astype(np.uint8))

        def loc(p, flip=flip, bx=bx, by=by, w=img.width, k=k):
            x, y = (p[0] - bx) * k, (p[1] - by) * k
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
        out.append(dict(name=prefix + e["name"], img=Image.fromarray(sm), x=X * scale, y=Y * scale,
                        pivot=(tx * scale, ty * scale), parent=(prefix + parent.replace("_ref", "")) if parent else None, grid=e.get("grid", (2, 2)), warps=warps))
    return out
