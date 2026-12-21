"""Pose "sentada no sofá" (Sala) a partir da folha art/source/sentada_partes.png.

Usa o mesmo montador da pose rastejando (crawl_rig.build): cada peça é recortada do fundo,
girada e presa pela junta no ponto da peça-mãe. A peça QUADRIL não é usada (o tronco já
tem a cintura). O motor anima: levantar/sentar (tronco + coxas), balanço, física no
glúteo (topo da coxa), peito e cabelo.
"""
import crawl_rig

SHEET = "art/source/sentada_partes.png"
BOX = {"head": (85, 80, 240, 290), "hairF": (325, 90, 500, 245), "hairB": (535, 20, 835, 395),
       "torso": (75, 330, 295, 585), "armL": (345, 375, 505, 630), "armR": (590, 405, 765, 650),
       "thighL": (35, 635, 210, 850), "thighR": (295, 635, 475, 850),
       "legL": (95, 855, 220, 1130), "legR": (375, 855, 485, 1125)}
TH = 57   # coxa da folha aponta 67° para baixo; sentada fica quase na horizontal
THB = 40
LAYOUT = [
    dict(name="torso_ref", part="torso", anchor=(122, 550), target=(300, 330), ang=0, hide=True),
    dict(name="head_ref", part="head", anchor=(150, 250), parent="torso_ref", at=(155, 372), ang=0, hide=True),
    dict(name="hairB", part="hairB", anchor=(690, 70), parent="head_ref", at=(150, 105), ang=0,
         rig_parent="head", sway=True, grid=(6, 8)),
    dict(name="armB", part="armR", anchor=(612, 442), parent="torso_ref", at=(214, 396), ang=10, dark=0.72),
    dict(name="thighB", part="thighR", anchor=(335, 690), parent="torso_ref", at=(150, 540), ang=THB, dark=0.72),
    dict(name="legB", part="legR", anchor=(450, 885), parent="thighB", at=(440, 807), ang=-THB, dark=0.72),
    dict(name="torso", part="torso", anchor=(122, 550), target=(300, 330), ang=0, grid=(6, 6),
         bump=dict(key="chest", c=(220, 430), r=(70, 50))),
    dict(name="legF", part="legL", anchor=(172, 877), parent="torso", at=(0, 0), ang=0),  # posição real abaixo
    dict(name="thighF", part="thighL", anchor=(110, 665), parent="torso", at=(122, 550), ang=TH, grid=(6, 6),
         bump=dict(key="glute_l", c=(95, 700), r=(70, 60))),
    dict(name="head", part="head", anchor=(150, 250), parent="torso", at=(155, 372), ang=0, grid=(3, 3),
         cut=[(120, 252), (185, 252), (185, 290), (120, 290)]),
    dict(name="hairF", part="hairF", anchor=(415, 112), parent="head", at=(160, 108)),
    dict(name="armF", part="armL", anchor=(426, 413), parent="torso", at=(112, 408), ang=8),
]
# canela da frente pendurada no joelho da coxa da frente (a coxa vem depois na lista: desenhada por cima)
LAYOUT[7] = dict(name="legF", part="legL", anchor=(172, 877), parent="thighF_ref", at=(170, 807), ang=-TH)
LAYOUT.insert(7, dict(name="thighF_ref", part="thighL", anchor=(110, 665), parent="torso_ref", at=(122, 550), ang=TH, hide=True))


def build(scale):
    for e in LAYOUT:  # canela da frente se anima junto com a coxa da frente
        if e["name"] == "legF":
            e["rig_parent"] = "thighF"
    return crawl_rig.build(scale, LAYOUT, SHEET, BOX, prefix="s_", bright=True)
