"""Clarise (personagem nova) montada a partir da folha art/source/clarise_partes.png.

Ela aparece de costas, olhando por cima do ombro, na mesma pose-base da personagem principal
(art/source/pose_base_pe.webp -> silhueta art/source/silhueta_pe.png): um braço levantado
(acenando) e a outra mão na cintura. As peças são encaixadas na silhueta com
`python3 tools/fit_pose.py clarise`, que imprime o POSE abaixo.
Usa o mesmo montador das outras poses (crawl_rig.build) e o motor anima pelo nome (k_*).
"""
import crawl_rig

SHEET = "art/source/clarise_partes.png"
SIL = "art/source/silhueta_pe.png"
BOX = {"head": (94, 81, 255, 247), "hairF": (367, 93, 500, 229), "hairB": (614, 80, 773, 250),
       "torso": (76, 322, 255, 541), "armL": (338, 329, 550, 509), "armR": (621, 320, 788, 541),
       "hip": (52, 609, 291, 841), "thighL": (383, 612, 513, 841), "thighR": (637, 618, 770, 843),
       "legL": (250, 887, 363, 1132), "legR": (498, 881, 611, 1133)}

# Juntas na folha (coordenadas da própria peça)
HIP_WAIST = (160, 652)      # cintura no quadril (raiz do corpo)
TORSO_WAIST = (165, 508)    # cintura no tronco
TORSO_NECK = (156, 356)     # base do pescoço no tronco
SHOULDER_L = (110, 398)     # soquete do ombro (lado de quem olha: esquerda)
SHOULDER_R = (236, 392)
HEAD_NECK = (196, 222)
ARM_L = (522, 424)          # bola do ombro no braço esquerdo (acenando)
ARM_R = (684, 362)          # bola do ombro no braço direito (mão na cintura)
HIP_L, HIP_R = (112, 800), (228, 800)   # onde as coxas entram, sob os glúteos
THIGH_L, THIGH_R = (478, 650), (670, 652)  # soquete no topo das coxas
KNEE_L, KNEE_R = (478, 812), (662, 816)    # joelho na coxa
LEG_L, LEG_R = (298, 905), (548, 900)      # topo da canela
# pinos rosados de encaixe: saem (cada peça já tem a pele/roupa por baixo)
CUT = {"head": [(178, 226), (218, 226), (218, 248), (178, 248)],
       "torso": [[(138, 328), (172, 328), (172, 351), (138, 351)], [(118, 504), (222, 504), (222, 546), (118, 546)]],  # + boca da cintura: aparece a pele do quadril
       "hip": [(132, 609), (168, 609), (168, 641), (132, 641)],
       "armL": [(533, 408), (556, 408), (556, 442), (533, 442)],
       "armR": [(640, 346), (669, 346), (669, 378), (640, 378)]}

SOCKET_L = [(86, 362), (148, 362), (148, 438), (86, 438)]  # soquete do ombro: vira jaqueta

POSE = {"S": 1.672, "hip": -5.61, "tx": 480.13, "ty": 347.55, "torso": -11.41, "head": 29.05, "armL": 0.28,
        "armR": 14.33, "thighL": 2.21, "thighR": -0.37, "legL": -7.21, "legR": 18.57, "hipL_dx": 30, "hipL_dy": 15.66,
        "hipR_dx": -30, "hipR_dy": -30}
BOUNDS = {"S": (1.2, 2.2), "torso": (-25, 25), "head": (-30, 30), "armL": (-60, 60), "armR": (-60, 60),
          "thighL": (-35, 35), "thighR": (-35, 35), "legL": (-35, 35), "legR": (-35, 35),
          "hipL_dx": (-30, 30), "hipL_dy": (-30, 20), "hipR_dx": (-30, 30), "hipR_dy": (-30, 20)}
CONTACTS = []


def make_layout(P=None):
    """De trás para frente: cabelo de trás, braço da mão na cintura, pernas, coxas, quadril, tronco,
    cabeça, mecha da frente e o braço que acena."""
    P = P or POSE
    hl = (HIP_L[0] + P["hipL_dx"], HIP_L[1] + P["hipL_dy"])
    hr = (HIP_R[0] + P["hipR_dx"], HIP_R[1] + P["hipR_dy"])
    return [
        dict(name="hip_ref", part="hip", anchor=HIP_WAIST, target=(P["tx"], P["ty"]), ang=P["hip"], hide=True),
        dict(name="torso_ref", part="torso", anchor=TORSO_WAIST, parent="hip_ref", at=HIP_WAIST, ang=P["torso"], hide=True),
        dict(name="head_ref", part="head", anchor=HEAD_NECK, parent="torso_ref", at=TORSO_NECK, ang=P["head"], hide=True),
        dict(name="thighL_ref", part="thighL", anchor=THIGH_L, parent="hip_ref", at=hl, ang=P["thighL"], hide=True),
        dict(name="thighR_ref", part="thighR", anchor=THIGH_R, parent="hip_ref", at=hr, ang=P["thighR"], hide=True),
        dict(name="hairB", part="hairB", anchor=(693, 120), parent="head_ref", at=(196, 118), rig_parent="head",
             sway=True, grid=(4, 4)),
        dict(name="armR", part="armR", anchor=ARM_R, parent="torso_ref", at=SHOULDER_R, ang=P["armR"],
             cut=CUT["armR"], rig_parent="torso"),
        dict(name="legL", part="legL", anchor=LEG_L, parent="thighL_ref", at=KNEE_L, ang=P["legL"], rig_parent="thighL"),
        dict(name="legR", part="legR", anchor=LEG_R, parent="thighR_ref", at=KNEE_R, ang=P["legR"], rig_parent="thighR"),
        dict(name="thighL", part="thighL", anchor=THIGH_L, parent="hip_ref", at=hl, ang=P["thighL"], rig_parent="hip",
             grid=(3, 5), bump=dict(key="thigh_l", c=(448, 720), r=(55, 80))),
        dict(name="thighR", part="thighR", anchor=THIGH_R, parent="hip_ref", at=hr, ang=P["thighR"], rig_parent="hip",
             grid=(3, 5), bump=dict(key="thigh_r", c=(705, 725), r=(55, 80))),
        dict(name="hip", part="hip", anchor=HIP_WAIST, target=(P["tx"], P["ty"]), ang=P["hip"], grid=(8, 8),
             cut=CUT["hip"], bump=dict(key="glute_l", c=(122, 728), r=(72, 70))),
        dict(name="torso", part="torso", anchor=TORSO_WAIST, parent="hip", at=HIP_WAIST, ang=P["torso"],
             cut=CUT["torso"], fill=SOCKET_L, grid=(3, 3)),
        dict(name="head", part="head", anchor=HEAD_NECK, parent="torso", at=TORSO_NECK, ang=P["head"],
             cut=CUT["head"], grid=(2, 2)),
        dict(name="hairF", part="hairF", anchor=(430, 110), parent="head", at=(150, 112), sway=True),
        dict(name="armL", part="armL", anchor=ARM_L, parent="torso", at=SHOULDER_L, ang=P["armL"], cut=CUT["armL"]),
    ]


def build(scale, P=None):
    out = crawl_rig.build(scale, make_layout(P), SHEET, BOX, prefix="k_", bright=True)
    # segunda banda do glúteo: mesma peça (quadril), outra região de física
    hip = next(p for p in out if p["name"] == "k_hip")
    g = hip["warps"][0]
    hip["warps"].append(dict(key="glute_r", cx=g["cx"] + 92 * scale, cy=g["cy"] - 4 * scale, rx=g["rx"], ry=g["ry"]))
    return out
