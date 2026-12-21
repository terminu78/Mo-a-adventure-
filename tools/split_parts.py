"""Separa a personagem (pose frontal) em camadas para o rig.

Uso: python3 tools/split_parts.py <imagem_frontal> <pasta_saida>
Gera um PNG por parte (recortado) + rig.json com posição, pivô e ordem.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

BG = np.array([31, 46, 89])  # azul do fundo

# Polígonos em coordenadas da imagem original (1600x1600).
# pivot = ponto de ancoragem; feather = suavizar borda (camadas sobrepostas)
PARTS = [
    dict(name="hair_back", pivot=(700, 330), dark_only=True, cut=True,
         poly=[(450, 300), (700, 300), (700, 720), (450, 720)]),
    dict(name="arm_r", pivot=(1025, 585), cut=True,
         poly=[(1005, 555), (1065, 555), (1085, 640), (1150, 695), (1262, 755),
               (1262, 805), (1140, 805), (1105, 765), (1025, 695), (995, 620)]),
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
               (522, 742), (484, 772), (474, 868), (328, 872), (328, 758),
               (440, 690), (520, 600), (588, 520)]),
    dict(name="head", pivot=(810, 430), cut=True,
         poly=[(636, 78), (1002, 78), (1002, 478), (905, 478), (862, 432),
               (760, 418), (700, 405), (636, 385)]),
]


def silhouette(rgb):
    d = np.abs(rgb - BG).sum(2)
    lum = rgb.sum(2)
    ys = np.arange(rgb.shape[0])[:, None]
    m = (d > 40) & ~((ys > 1400) & (lum < 140))  # remove sombra no chão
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


def main(src, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(int)
    sil = silhouette(rgb).astype(float)
    dark = rgb.sum(2) < 230  # pixels de cabelo/contorno

    alphas = {}
    base = sil.copy()
    for p in PARTS:
        if p.get("base"):
            continue
        a = poly_mask(sil.shape, p["poly"], p.get("feather", 0)) * sil
        if p.get("dark_only"):
            a *= dark
        alphas[p["name"]] = a
        if p.get("cut"):  # tira do corpo-base para não "duplicar" ao mover
            base = np.minimum(base, 1 - (a > 0.5))
    alphas["body"] = base

    rig = {"source": Path(src).name, "size": [sil.shape[1], sil.shape[0]], "parts": []}
    sheet = Image.new("RGBA", (sil.shape[1], sil.shape[0]), (255, 255, 255, 255))
    for z, p in enumerate(PARTS):
        a = alphas[p["name"]]
        ys, xs = np.where(a > 0.01)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        rgba = np.dstack([rgb, np.clip(a * 255, 0, 255)]).astype(np.uint8)
        Image.fromarray(rgba[y0:y1, x0:x1]).save(out / f"{p['name']}.png", optimize=True)
        rig["parts"].append({
            "name": p["name"], "z": z, "x": int(x0), "y": int(y0),
            "w": int(x1 - x0), "h": int(y1 - y0),
            "pivot": [p["pivot"][0] - int(x0), p["pivot"][1] - int(y0)],
        })
        tint = Image.fromarray(rgba)
        sheet.alpha_composite(tint)
    (out / "rig.json").write_text(json.dumps(rig, indent=2))
    print(json.dumps(rig["parts"], indent=0))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
