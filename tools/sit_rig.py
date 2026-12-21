"""Pose "sentada no sofá" (Sala) a partir da folha art/source/sentada_partes.png.

As peças são encaixadas sobre a arte de referência dela sentada (art/source/sentada_ref.webp):
FIT guarda, para cada peça, o ângulo e onde um ponto da peça cai na referência (gerado por
tools/fit_pose.py sit). Daqui saem as juntas (ombro, quadril, joelho, pescoço) no formato do
montador da pose rastejando (crawl_rig.build), então o motor continua animando igual:
levantar/sentar (tronco + coxas), balanço, física no glúteo, peito e cabelo.
A peça QUADRIL não é usada (o tronco já tem a cintura e a coxa da frente tem o glúteo).
"""
import math

import crawl_rig

SHEET = "art/source/sentada_partes.png"
REF = "art/source/sentada_ref.webp"
REF_SCALE = 2.0  # a referência é 2x a folha
BOX = {"head": (85, 80, 240, 290), "hairF": (325, 90, 500, 245), "hairB": (535, 20, 835, 395),
       "torso": (75, 330, 295, 585), "armL": (345, 375, 505, 630), "armR": (590, 405, 765, 650),
       "thighL": (35, 635, 210, 850), "thighR": (295, 635, 475, 850),
       "legL": (95, 855, 220, 1130), "legR": (375, 855, 485, 1125)}
# chute inicial para tools/fit_pose.py: (ângulo, centro da peça na referência)
GUESS = {"head": (0, 810, 330), "hairF": (0, 800, 215), "hairB": (0, 700, 430), "torso": (0, 830, 650),
         "armL": (0, 760, 730), "armR": (10, 1040, 760), "thighL": (45, 720, 930), "thighR": (35, 1010, 900),
         "legL": (0, 830, 1200), "legR": (0, 1100, 1200)}
# resultado do encaixe: peça -> (ângulo, ponto na folha, mesmo ponto na referência)
FIT = {
    "head": (0.0, (150.0, 250.0), (793, 449)),
    "hairF": (0.0, (419.0, 153.2), (847, 237)),
    "hairB": (0.0, (685.3, 216.3), (737, 462)),
    "torso": (0.0, (174.1, 473.1), (842, 648)),
    "armL": (0.0, (408.9, 496.2), (712, 682)),
    "armR": (-0.5, (666.9, 514.8), (1011, 700)),
    "thighL": (25.5, (121.4, 743.1), (681, 922)),
    "thighR": (30.5, (385.2, 740.8), (979, 930)),
    "legL": (0.0, (147.4, 983.8), (817, 1183)),
    "legR": (0.0, (425.9, 993.6), (1094, 1203)),
}
# juntas (na folha, na própria peça): onde a peça gira em relação à mãe
JOINT = {"torso": (122, 540),        # cintura/quadril: raiz do corpo
         "head": (150, 250),         # pescoço
         "hairB": (690, 70), "hairF": (415, 112),
         "armL": (426, 413), "armR": (612, 442),  # ombros
         "thighL": None, "thighR": (335, 690),   # quadril (coxa da frente: soquete do tronco, abaixo)
         "legL": (172, 877), "legR": (450, 885)}  # joelhos
# centro da bola do joelho (na folha, na peça da coxa): a canela gira aqui, sem desalinhar ao levantar
KNEE = {"thighL": (170, 810), "thighR": (440, 807)}
# nome no motor -> (peça da folha, mãe na animação, recorte do pino do pescoço)
NECK_PEG = [(120, 252), (185, 252), (185, 290), (120, 290)]
ORDER = [  # de trás para frente
    ("hairB", "hairB", "head"),
    ("armB", "armR", "torso"),
    ("legB", "legR", "thighB"),
    ("thighB", "thighR", "torso"),
    ("torso", "torso", None),
    ("legF", "legL", "thighF"),
    ("thighF", "thighL", "torso"),
    ("head", "head", "torso"),
    ("hairF", "hairF", "head"),
    ("armF", "armL", "torso"),
]
EXTRA = {"torso": dict(grid=(6, 6), bump=dict(key="chest", c=(220, 430), r=(70, 50))),
         "thighF": dict(grid=(6, 6), bump=dict(key="glute_l", c=(95, 700), r=(70, 60))),
         "head": dict(grid=(3, 3), cut=NECK_PEG),
         "hairB": dict(sway=True, grid=(6, 8)),
         # soquete do topo da coxa de trás: escondido sentada, mas aparece quando ela é levantada
         "thighB": dict(fill=[(321, 677), (349, 677), (349, 706), (321, 706)])}


def _pose(part):
    """folha -> mundo (unidades da folha) e o inverso, segundo o encaixe na referência."""
    ang, (sx, sy), (rx, ry) = FIT[part]
    A, k = math.radians(ang), 1 / REF_SCALE
    c, s = math.cos(A), math.sin(A)

    def fwd(x, y):
        x, y = x - sx, y - sy
        return rx * k + c * x + s * y, ry * k - s * x + c * y

    def inv(X, Y):
        X, Y = X - rx * k, Y - ry * k
        return sx + c * X - s * Y, sy + s * X + c * Y
    return ang, fwd, inv


def layout():
    piece = {n: p for n, p, _ in ORDER}
    joint = dict(JOINT)
    joint["thighL"] = _pose("thighL")[2](*_pose("torso")[1](*JOINT["torso"]))  # gira no quadril do tronco
    for leg, thigh in (("legL", "thighL"), ("legR", "thighR")):  # canela gira no centro da bola do joelho da coxa
        joint[leg] = _pose(leg)[2](*_pose(thigh)[1](*KNEE[thigh]))
    out = [dict(name="torso_ref", part="torso", anchor=JOINT["torso"],
                target=_pose("torso")[1](*JOINT["torso"]), ang=FIT["torso"][0], hide=True)]
    names = [n for n, _, _ in ORDER]
    late = {m for i, (_, _, m) in enumerate(ORDER) if m and m != "torso" and names.index(m) > i}
    for ref_of in sorted(late):  # mães desenhadas depois dos filhos: cópia invisível só para a junta
        out.append(entry(ref_of + "_ref", piece[ref_of], "torso_ref", "torso", joint, hide=True))
    for name, part, mother in ORDER:
        if mother is None:
            e = dict(name=name, part=part, anchor=joint[part], target=_pose(part)[1](*joint[part]), ang=FIT[part][0])
        else:
            drawn = [o["name"] for o in out]
            ref = mother if mother in drawn else mother + "_ref"
            e = entry(name, part, ref, piece[mother], joint, rig_parent=mother)
        e.update(EXTRA.get(name, {}))
        out.append(e)
    return out


def entry(name, part, parent, parent_part, joint, **kw):
    ang, fwd, _ = _pose(part)
    pang, _, pinv = _pose(parent_part)
    at = pinv(*fwd(*joint[part]))  # junta da peça, em coordenadas da peça-mãe
    return dict(name=name, part=part, anchor=joint[part], parent=parent, at=at, ang=ang - pang, **kw)


def build(scale):
    return crawl_rig.build(scale, layout(), SHEET, BOX, prefix="s_", bright=True)
