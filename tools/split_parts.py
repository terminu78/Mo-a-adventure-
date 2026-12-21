"""Separa a personagem (pose frontal) em camadas e gera os assets do jogo.

Uso:
  python3 tools/split_parts.py <frente.png> <frente_olhos_fechados.png> <dormindo.png> <saida>

Saída:
  <saida>/parts/*.png   camadas em resolução cheia (para editar/pintar)
  <saida>/atlas.png     todas as camadas reduzidas (1/4) num único atlas (1 textura = rápido)
  <saida>/rig.json      posição, pivô, ordem e coordenadas no atlas de cada camada
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

BG = np.array([31, 46, 89])  # azul do fundo da arte
SCALE = 4                    # 1600px -> 400 unidades no jogo (visual pixelado)
FILL_BAND = 40               # px de "pele/cabelo" inventados atrás das partes recortadas

# Polígonos em coordenadas da imagem original (1600x1600).
# pivot = ponto de ancoragem; feather = borda suave (camadas de física sobrepostas)
# cut = sai do corpo-base (a área por trás é preenchida automaticamente)
PARTS = [
    dict(name="hair_back", pivot=(700, 330), cut=True, minus=("head", "arm_l"),
         poly=[(440, 140), (690, 140), (690, 720), (440, 720)]),
    dict(name="arm_r", pivot=(1025, 585), cut=True,
         poly=[(1005, 555), (1065, 555), (1085, 640), (1150, 690), (1268, 745),
               (1268, 870), (1130, 870), (1085, 790), (1005, 725), (995, 620)]),
    dict(name="body", pivot=(800, 1490), base=True),
    dict(name="thigh_l", pivot=(690, 700), feather=10,
         poly=[(578, 690), (800, 690), (812, 820), (792, 1065), (578, 1065)]),
    dict(name="thigh_r", pivot=(900, 720), feather=10,
         poly=[(800, 690), (1002, 690), (1002, 1065), (792, 1065), (812, 820)]),
    dict(name="chest", pivot=(890, 470), feather=8,
         poly=[(718, 462), (780, 445), (1000, 448), (1062, 498), (1062, 602),
               (990, 622), (900, 616), (800, 612), (718, 572)]),
    dict(name="arm_l", pivot=(680, 470), cut=True,
         poly=[(608, 418), (700, 408), (748, 470), (742, 540), (640, 642),
               (530, 745), (500, 775), (490, 880), (320, 880), (320, 745),
               (420, 670), (500, 585), (580, 505)]),
    dict(name="head", pivot=(810, 430), cut=True,
         poly=[(636, 78), (1002, 78), (1002, 478), (905, 478), (862, 432),
               (760, 418), (700, 405), (636, 385)]),
]


SLEEP_WIDTH = 240
# Pontos de referência (coordenadas da imagem original)
ANCHORS = {"mouth": (850, 382), "feet": (800, 1490), "head_top": (810, 90)}
CHEEKS = [((785, 358), (22, 9)), ((913, 366), (12, 8))]  # centro, raios


def make_blush():
    """Duas manchas rosadas com borda pontilhada (dither), na escala do jogo."""
    xs = [c[0] - r[0] for c, r in CHEEKS] + [c[0] + r[0] for c, r in CHEEKS]
    ys = [c[1] - r[1] for c, r in CHEEKS] + [c[1] + r[1] for c, r in CHEEKS]
    x0, y0 = min(xs) / SCALE, min(ys) / SCALE
    w, h = int(np.ceil(max(xs) / SCALE - x0)) + 1, int(np.ceil(max(ys) / SCALE - y0)) + 1
    a = np.zeros((h, w, 4), np.uint8)
    for (cx, cy), (rx, ry) in CHEEKS:
        cx, cy, rx, ry = cx / SCALE - x0, cy / SCALE - y0, rx / SCALE, ry / SCALE
        for y in range(h):
            for x in range(w):
                d = ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2
                if d < 0.45 or (d < 1 and (x + y) % 2 == 0):
                    a[y, x] = (255, 95, 150, 200)
    return Image.fromarray(a), (x0, y0)


def make_shadow(w, h):
    a = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        for x in range(w):
            d = ((x + .5 - w / 2) / (w / 2)) ** 2 + ((y + .5 - h / 2) / (h / 2)) ** 2
            if d < 0.55 or (d < 1 and (x + y) % 2 == 0):
                a[y, x] = (10, 5, 30, 110)
    return Image.fromarray(a)


def silhouette(rgb, shadow_y=1400):
    d = np.abs(rgb - BG).sum(2)
    lum = rgb.sum(2)
    ys = np.arange(rgb.shape[0])[:, None]
    m = (d > 40) & ~((ys > shadow_y) & (lum < 140))  # remove a sombra no chão
    m = ndimage.binary_opening(m, iterations=1)
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = lab == (np.argmax(sizes) + 1)
    return ndimage.binary_fill_holes(m)


def poly_mask(shape, poly, feather=0):
    img = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(img).polygon(poly, fill=255)
    if feather:
        img = img.filter(ImageFilter.GaussianBlur(feather))
    return np.asarray(img).astype(float) / 255


def fill_hidden(rgb, keep, holes):
    """Preenche 'holes' copiando o pixel visível mais próximo de 'keep'.
    Vizinho mais próximo (e não borrão) para manter o visual de pixel art."""
    _, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
    out = rgb.copy()
    out[holes] = rgb[iy[holes], ix[holes]]
    return out


def crop_rgba(rgb, alpha):
    ys, xs = np.where(alpha > 0.01)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgba = np.dstack([rgb, np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    return Image.fromarray(rgba[y0:y1, x0:x1]), int(x0), int(y0)


def shrink(img, hard):
    w, h = max(1, round(img.width / SCALE)), max(1, round(img.height / SCALE))
    small = img.resize((w, h), Image.BOX)
    if hard:  # borda dura = pixel art nítida
        a = np.asarray(small).copy()
        a[:, :, 3] = np.where(a[:, :, 3] >= 128, 255, 0)
        small = Image.fromarray(a)
    return small


def pack(images, width=512, pad=2):
    """Empacotamento simples em prateleiras."""
    x = y = shelf = 0
    pos = {}
    for name, im in sorted(images.items(), key=lambda kv: -kv[1].height):
        if x + im.width + pad > width:
            x, y, shelf = 0, y + shelf + pad, 0
        pos[name] = (x, y)
        x += im.width + pad
        shelf = max(shelf, im.height)
    h = 1 << (y + shelf).bit_length()  # potência de 2 (compatível com GPUs antigas)
    atlas = Image.new("RGBA", (width, h), (0, 0, 0, 0))
    for name, im in images.items():
        atlas.paste(im, pos[name])
    return atlas, pos


def main(front, blink, sleep, out):
    out = Path(out)
    (out / "parts").mkdir(parents=True, exist_ok=True)
    rgb = np.asarray(Image.open(front).convert("RGB")).astype(int)
    rgb_blink = np.asarray(Image.open(blink).convert("RGB")).astype(int)
    sil = silhouette(rgb)

    alphas, cut_all = {}, np.zeros_like(sil)
    for p in sorted(PARTS, key=lambda p: bool(p.get("minus"))):  # "minus" por último
        if p.get("base"):
            continue
        a = poly_mask(sil.shape, p["poly"], p.get("feather", 0)) * sil
        for other in p.get("minus", ()):
            a = a * (alphas[other] <= 0.5)
        alphas[p["name"]] = a
        if p.get("cut"):
            cut_all |= a > 0.5

    # Corpo-base: tira as partes móveis e inventa uma faixa por trás delas,
    # para que não apareça buraco quando a cabeça/braços se movem.
    keep = sil & ~cut_all
    band = ndimage.binary_dilation(keep, iterations=FILL_BAND) & cut_all
    body_rgb = fill_hidden(rgb, keep, band)
    alphas["body"] = (keep | band).astype(float)

    full, small, rig_parts = {}, {}, []
    for z, p in enumerate(PARTS):
        name = p["name"]
        src = body_rgb if name == "body" else rgb
        img, x0, y0 = crop_rgba(src, alphas[name])
        img.save(out / "parts" / f"{name}.png", optimize=True)
        full[name] = (img, x0, y0)
        small[name] = shrink(img, hard=not p.get("feather"))
        rig_parts.append({"name": name, "z": z, "x": x0 / SCALE, "y": y0 / SCALE,
                          "pivot": [(p["pivot"][0] - x0) / SCALE, (p["pivot"][1] - y0) / SCALE]})

    # Cabeça de olhos fechados (mesma pose, mesmo recorte) para piscar/dormir
    img, x0, y0 = crop_rgba(rgb_blink, alphas["head"])
    img.save(out / "parts" / "head_blink.png", optimize=True)
    small["head_blink"] = shrink(img, hard=True)

    # Sprite inteiro dormindo (troca de estado, sem rig), reduzido p/ caber na tela
    s = Image.open(sleep).convert("RGBA")
    s = s.crop(s.getbbox())
    tw = SLEEP_WIDTH
    s = s.resize((tw, round(s.height * tw / s.width)), Image.BOX)
    a = np.asarray(s).copy()
    a[:, :, 3] = np.where(a[:, :, 3] >= 128, 255, 0)
    small["sleep"] = Image.fromarray(a)

    # Rubor e sombra: desenhados em pixel art direto na escala do jogo
    small["blush"], blush_xy = make_blush()
    small["shadow"] = make_shadow(70, 9)

    atlas, pos = pack(small)
    atlas.save(out / "atlas.png", optimize=True)
    rig = {"scale": SCALE, "world": [1600 / SCALE, 1600 / SCALE], "atlas": [atlas.width, atlas.height],
           "parts": [], "sprites": {}}
    for rp in rig_parts:
        im = small[rp["name"]]
        rp.update(u=pos[rp["name"]][0], v=pos[rp["name"]][1], w=im.width, h=im.height)
        rig["parts"].append(rp)
    for name in ("head_blink", "sleep", "blush", "shadow"):
        im = small[name]
        rig["sprites"][name] = dict(u=pos[name][0], v=pos[name][1], w=im.width, h=im.height)
    rig["sprites"]["blush"].update(x=blush_xy[0], y=blush_xy[1])
    rig["anchors"] = {k: [v[0] / SCALE, v[1] / SCALE] for k, v in ANCHORS.items()}
    (out / "rig.json").write_text(json.dumps(rig, indent=1))
    print("atlas", atlas.size, "->", out / "atlas.png")


if __name__ == "__main__":
    main(*sys.argv[1:5])
