"""Camila (personagem nova) montada a partir da folha art/source/camila_partes.png.

De frente (cabeça em 3/4), braços soltos ao lado do corpo, corpo e pernas encaixados na silhueta
da pose-base (art/source/silhueta_pe.png) com `python3 tools/fit_pose.py camila`.
Os pinos rosados de encaixe saem (CUT) para nenhuma peça aparecer por cima da outra.
O motor anima pelo nome (m_*).
"""
import crawl_rig

SHEET = "art/source/camila_partes.png"
SIL = "art/source/silhueta_pe.png"
BOX = {"head": (20, 42, 268, 270), "hairF": (307, 42, 557, 270), "hairB": (595, 42, 845, 270),
       "torso": (20, 330, 268, 558), "armL": (307, 330, 557, 558), "armR": (595, 330, 845, 558),
       "hip": (20, 620, 268, 848), "thighL": (307, 620, 557, 848), "thighR": (595, 620, 845, 848),
       "legL": (167, 903, 412, 1135), "legR": (452, 903, 697, 1135)}
TINT = "tint"  # camisa lilás acinzentada (ver crawl_rig.extract)

HIP_WAIST = (115, 668)
TORSO_WAIST = (140, 522)
TORSO_NECK = (151, 374)
SHOULDER_L, SHOULDER_R = (84, 402), (210, 406)
HEAD_NECK = (164, 214)
ARM_L, ARM_R = (502, 372), (642, 372)
HIP_L, HIP_R = (86, 792), (190, 792)
THIGH_L, THIGH_R = (470, 678), (662, 678)
KNEE_L, KNEE_R = (388, 784), (760, 784)  # um pouco acima do pino: a canela entra embaixo da coxa
LEG_L, LEG_R = (300, 944), (549, 944)
CUT = {"head": [(146, 224), (184, 224), (184, 244), (146, 244)],
       "torso": [(126, 334), (168, 334), (168, 360), (126, 360)],
       # quadril cortado logo acima das tampas escuras das coxas (e dos pinos): a coxa continua por baixo
       "hip": [[(94, 626), (136, 626), (136, 660), (94, 660)],
               [(10, 776), (36, 776), (50, 769), (70, 768), (90, 772), (110, 779), (128, 790), (133, 806), (140, 806), (145, 790),
                (150, 777), (170, 769), (190, 767), (210, 770), (230, 777), (262, 786), (262, 860), (10, 860)]],
       "armL": [(500, 352), (530, 352), (530, 388), (500, 388)],
       "armR": [(614, 352), (644, 352), (644, 388), (614, 388)],
       "thighL": [(362, 796), (402, 796), (402, 840), (362, 840)],
       "thighR": [(746, 796), (790, 796), (790, 840), (746, 840)],
       "legL": [(282, 908), (320, 908), (320, 936), (282, 936)],
       "legR": [(530, 908), (568, 908), (568, 936), (530, 936)]}

POSE = {"S": 1.783, "hip": -6.352, "tx": 466.012, "ty": 362.432, "torso": 14.781, "head": -15.529, "armL": 19.924,
        "armR": -19.824, "thighL": 31.011, "thighR": -42.888, "legL": -6.762, "legR": 5.451, "hipL_dx": -4,
        "hipL_dy": -14, "hipR_dx": -8, "hipR_dy": -14}  # coxas mais altas: o topo fica sob o quadril (sem buraco)
BOUNDS = {"S": (1.4, 2.0), "hip": (-12, 12), "torso": (-15, 15), "head": (-20, 20), "armL": (5, 50), "armR": (-50, -5),
          "thighL": (5, 60), "thighR": (-60, -5), "legL": (-30, 30), "legR": (-30, 30),
          "hipL_dx": (-15, 15), "hipL_dy": (-20, 10), "hipR_dx": (-15, 15), "hipR_dy": (-20, 10)}
CONTACTS = []
# soquetes escuros no topo das coxas: viram calça na sombra (cor lisa; o quadril cobre a junta)
SOCKET = {"thighL": [(430, 626), (520, 626), (520, 730), (430, 730)],
          "thighR": [(616, 626), (706, 626), (706, 730), (616, 730)]}
PANTS_SHADE = (97, 40, 129)
# vão entre as coxas logo abaixo do gancho (o quadril cortado não cobre mais): sombra da calça
CROTCH = [([(126, 786), (148, 786), (137, 812)], (57, 27, 102))]


def make_layout(P=None):
    """De trás para frente: cabelo de trás, braço esquerdo (atrás do busto), pernas, coxas,
    quadril, tronco, braço direito, cabeça e franja."""
    P = P or POSE
    hl = (HIP_L[0] + P["hipL_dx"], HIP_L[1] + P["hipL_dy"])
    hr = (HIP_R[0] + P["hipR_dx"], HIP_R[1] + P["hipR_dy"])
    return [
        dict(name="hip_ref", part="hip", anchor=HIP_WAIST, target=(P["tx"], P["ty"]), ang=P["hip"], hide=True),
        dict(name="torso_ref", part="torso", anchor=TORSO_WAIST, parent="hip_ref", at=HIP_WAIST, ang=P["torso"], hide=True),
        dict(name="head_ref", part="head", anchor=HEAD_NECK, parent="torso_ref", at=TORSO_NECK, ang=P["head"], hide=True),
        dict(name="thighL_ref", part="thighL", anchor=THIGH_L, parent="hip_ref", at=hl, ang=P["thighL"], hide=True),
        dict(name="thighR_ref", part="thighR", anchor=THIGH_R, parent="hip_ref", at=hr, ang=P["thighR"], hide=True),
        dict(name="hairB", part="hairB", anchor=(718, 120), parent="head_ref", at=(143, 120), rig_parent="head",
             sway=True, grid=(4, 4)),
        dict(name="armL", part="armL", anchor=ARM_L, parent="torso_ref", at=SHOULDER_L, ang=P["armL"],
             cut=CUT["armL"], rig_parent="torso"),
        dict(name="legL", part="legL", anchor=LEG_L, parent="thighL_ref", at=KNEE_L, ang=P["legL"],
             cut=CUT["legL"], rig_parent="thighL"),
        dict(name="legR", part="legR", anchor=LEG_R, parent="thighR_ref", at=KNEE_R, ang=P["legR"],
             cut=CUT["legR"], rig_parent="thighR"),
        dict(name="thighL", part="thighL", anchor=THIGH_L, parent="hip_ref", at=hl, ang=P["thighL"], rig_parent="hip",
             cut=CUT["thighL"], fill=SOCKET["thighL"], fill_color=PANTS_SHADE, grid=(3, 5), bump=dict(key="thigh_l", c=(430, 730), r=(60, 80))),
        dict(name="thighR", part="thighR", anchor=THIGH_R, parent="hip_ref", at=hr, ang=P["thighR"], rig_parent="hip",
             cut=CUT["thighR"], fill=SOCKET["thighR"], fill_color=PANTS_SHADE, grid=(3, 5), bump=dict(key="thigh_r", c=(715, 730), r=(60, 80))),
        dict(name="hip", part="hip", anchor=HIP_WAIST, target=(P["tx"], P["ty"]), ang=P["hip"], grid=(8, 8),
             cut=CUT["hip"], patch=CROTCH, bump=dict(key="glute_l", c=(80, 745), r=(62, 62))),
        dict(name="torso", part="torso", anchor=TORSO_WAIST, parent="hip", at=HIP_WAIST, ang=P["torso"],
             cut=CUT["torso"], grid=(4, 4), bump=dict(key="chest", c=(110, 440), r=(80, 50))),
        dict(name="armR", part="armR", anchor=ARM_R, parent="torso", at=SHOULDER_R, ang=P["armR"], cut=CUT["armR"]),
        dict(name="head", part="head", anchor=HEAD_NECK, parent="torso", at=TORSO_NECK, ang=P["head"],
             cut=CUT["head"], grid=(2, 2)),
        dict(name="hairF", part="hairF", anchor=(430, 110), parent="head", at=(143, 110), sway=True),
    ]


def build(scale, P=None):
    out = crawl_rig.build(scale, make_layout(P), SHEET, BOX, prefix="m_", bright=TINT)
    hip = next(p for p in out if p["name"] == "m_hip")  # segunda banda do quadril
    g = hip["warps"][0]
    hip["warps"].append(dict(key="glute_r", cx=g["cx"] + 108 * scale, cy=g["cy"], rx=g["rx"], ry=g["ry"]))
    return out
