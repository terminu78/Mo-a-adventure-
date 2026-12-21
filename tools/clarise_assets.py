"""Cena da pia da Clarise a partir de art/source/clarise_parede.png (arte gerada, 768x768).

Saída:
  figure  RGBA: só ela, recortada. Calça (quadril, glúteos, coxas, pernas) colorida; o resto
          (jaqueta, cabeça, braço) vira silhueta escura: está do outro lado da janela, na pia.
  wall    RGBA: a parede sem ela (preenchida com a cor vizinha) e uma janela iluminada da
          cozinha onde o tronco dela entra. Fica no fundo (canvas 2D), parada.
O motor deforma só a figura (malha + molas nos glúteos/coxas), então a parede não "arrasta".
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SRC = "art/source/clarise_parede.png"
WINDOW = (36, 52, 468, 392)  # janela da cozinha (x0, y0, x1, y1) na imagem
SIL = (27, 16, 46)           # cor da silhueta


def masks(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = a.sum(2)
    pants = (r - g > 30) & (b - g > 30)
    pants = ndimage.binary_opening(pants, iterations=1)
    lab, n = ndimage.label(pants)
    pants = lab == (np.argmax(ndimage.sum(pants, lab, range(1, n + 1))) + 1)  # a calça é a maior mancha roxa
    yellow = (r > 140) & (g > 85) & (b < 100)
    skin = (r > 140) & (g > 80) & (r - b > 35) & ~yellow
    hair = (r - g > 12) & (b - g > 8) & (lum < 300) & ~pants
    white = lum > 560
    colored = yellow | skin | hair | white | pants
    dark = lum < 120
    fig = colored | (dark & ndimage.binary_dilation(colored, iterations=3))
    fig = ndimage.binary_closing(fig, iterations=2)
    fig = ndimage.binary_fill_holes(fig)
    fig = ndimage.binary_opening(fig, iterations=3)  # tira as rachaduras finas grudadas no contorno
    lab, n = ndimage.label(fig)
    fig = lab == (np.argmax(ndimage.sum(fig, lab, range(1, n + 1))) + 1)
    lower = fig & ndimage.binary_dilation(pants, iterations=4)  # calça + contorno
    return fig, lower


def make():
    a = np.asarray(Image.open(SRC).convert("RGB")).astype(int)
    fig, lower = masks(a)
    upper = fig & ~lower
    # figura: calça colorida, resto silhueta (contorno escuro de 2px mantém a forma legível)
    f = np.zeros(a.shape[:2] + (4,), np.uint8)
    f[..., :3] = a; f[..., 3] = fig * 255
    f[upper, :3] = SIL
    # parede: tira ela (cor do vizinho mais próximo) e suaviza a área preenchida
    w = a.copy()
    # sem rachaduras: traços escuros finos na parede viram a cor mediana do entorno
    med = np.stack([ndimage.median_filter(a[..., c], size=15) for c in range(3)], -1)
    crack = a.sum(2) < med.sum(2) - 45
    crack = ndimage.binary_dilation(crack, iterations=2) & ~fig
    w[crack] = med[crack]
    hole = ndimage.binary_dilation(fig, iterations=3)
    _, (iy, ix) = ndimage.distance_transform_edt(hole, return_indices=True)
    w[hole] = a[iy[hole], ix[hole]]
    sm = ndimage.uniform_filter(w.astype(float), size=(9, 9, 1))
    w[hole] = sm[hole].astype(int)
    wall = Image.fromarray(np.dstack([w, np.full(a.shape[:2], 255)]).astype(np.uint8))
    # janela da cozinha: luz quente por dentro, moldura clara, sombras de prateleira e azulejos
    d = ImageDraw.Draw(wall)
    x0, y0, x1, y1 = WINDOW
    for y in range(y0, y1):
        t = (y - y0) / (y1 - y0)
        d.line([(x0, y), (x1, y)], fill=(int(255 - 40 * t), int(214 - 50 * t), int(150 - 60 * t), 255))
    for ty in range(y0 + 150, y1, 22):  # azulejos atrás da pia
        d.line([(x0, ty), (x1, ty)], fill=(226, 178, 118, 255))
    for tx in range(x0 + 11, x1, 22):
        d.line([(tx, y0 + 150), (tx, y1)], fill=(226, 178, 118, 255))
    d.rectangle([x0 + 20, y0 + 70, x1 - 20, y0 + 78], fill=(150, 98, 60, 255))  # prateleira
    for k, cx in enumerate(range(x0 + 60, x1 - 40, 70)):  # potes na prateleira
        d.rectangle([cx, y0 + 40 + (k % 2) * 8, cx + 26, y0 + 70], fill=(120, 80, 52, 255))
    for i in range(8):  # moldura com contorno
        c = (40, 30, 30, 255) if i in (0, 7) else (222, 210, 190, 255) if i < 5 else (176, 160, 140, 255)
        d.rectangle([x0 - 8 + i, y0 - 8 + i, x1 + 7 - i, y1 + 7 - i], outline=c)
    d.rectangle([x0 - 16, y1 + 6, x1 + 16, y1 + 20], fill=(200, 188, 168, 255), outline=(40, 30, 30, 255))  # peitoril
    return Image.fromarray(f), wall


# física (coordenadas da imagem 768): glúteos grandes, coxas
WARPS = [dict(key="glute_l", cx=420, cy=340, rx=150, ry=135), dict(key="glute_r", cx=585, cy=325, rx=130, ry=125),
         dict(key="thigh_l", cx=335, cy=560, rx=80, ry=100), dict(key="thigh_r", cx=515, cy=560, rx=80, ry=100)]
# onde fica a pia (mãos dela): bolhas e louça saem daqui
SINK = (120, 200)
