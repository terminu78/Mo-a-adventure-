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

BG = np.array([31, 46, 89])
HAIR_POLY = [(430, 120), (760, 120), (760, 770), (430, 770)]  # área onde procurar o cabelo de trás
SCALE = 4                    # 1600px -> 400 unidades no jogo (visual pixelado)
FILL_BAND = 40               # px de "pele/cabelo" inventados atrás das partes recortadas

# Polígonos em coordenadas da imagem original (1600x1600).
# pivot = ponto de ancoragem; feather = borda suave (camadas de física sobrepostas)
# cut = sai do corpo-base (a área por trás é preenchida automaticamente)
PARTS = [
    dict(name="hair_back", pivot=(700, 330), cut=True, minus=("head",), under=("arm_l",),
         poly=HAIR_POLY),
    # braço direito começa ABAIXO do peito e na beira do tronco: o corte não atravessa o antebraço
    # (antes cortava o antebraço e o peito, e o tranco do balanço abria um "dente" no cotovelo)
    dict(name="arm_r", pivot=(1025, 585), cut=True,
         poly=[(990, 652), (1040, 630), (1062, 630), (1090, 660), (1150, 690), (1268, 745),
               (1268, 870), (1130, 870), (1085, 790), (1010, 748), (962, 742), (962, 668)]),
    dict(name="body", pivot=(800, 1490), base=True),
    dict(name="thigh_l", pivot=(690, 700), feather=10,
         poly=[(578, 690), (800, 690), (812, 820), (792, 1065), (578, 1065)]),
    dict(name="thigh_r", pivot=(900, 720), feather=10,
         poly=[(800, 690), (1002, 690), (1002, 1065), (792, 1065), (812, 820)]),
    dict(name="chest", pivot=(890, 470), feather=8,
         poly=[(718, 462), (780, 445), (1000, 448), (1062, 498), (1062, 602),
               (990, 622), (900, 616), (800, 612), (718, 572)]),
    dict(name="arm_l", pivot=(680, 470), cut=True, no_hair=True,
         poly=[(608, 418), (700, 408), (748, 470), (742, 540), (640, 642),
               (530, 745), (500, 775), (490, 880), (320, 880), (320, 745),
               (420, 670), (500, 585), (580, 505)]),
    dict(name="head", pivot=(810, 430), cut=True,  # borda esquerda além do contorno do cabelo
         poly=[(612, 78), (1002, 78), (1002, 478), (905, 478), (862, 432),
               (760, 418), (700, 405), (636, 385), (612, 300)]),
]


SLEEP_WIDTH = 240
MARGIN = 12
# Como cada camada se comporta no motor
ENGINE = {
    "hair_back": dict(parent="head", grid=(4, 8), sway=True),
    "arm_r": dict(parent="body", grid=(4, 4)),
    "body": dict(grid=(2, 2)),
    "thigh_l": dict(parent="body", grid=(6, 8), bump="thigh_l", cy=.45),
    "thigh_r": dict(parent="body", grid=(6, 8), bump="thigh_r", cy=.45),
    "chest": dict(parent="body", grid=(8, 6), bump="chest", cy=.55),
    "arm_l": dict(parent="body", grid=(4, 4)),
    "head": dict(parent="body", grid=(2, 2)),
}
# Pontos de referência (coordenadas da imagem original)
ANCHORS = {"mouth": (850, 382), "feet": (800, 1490), "head_top": (810, 90)}
CHEEKS = [((785, 358), (22, 9)), ((913, 366), (12, 8))]  # centro, raios


# Vistas extras: desenhos inteiros (coerentes), animados por deformação de malha.
# Coordenadas em "unidades /4" (imagem 1600px dividida por 4), medidas na prévia com grade.
VIEWS = {
    "back": dict(src="art/source/costas.png", grid=(10, 18), head=(200, 30), warps=[
        dict(key="glute_l", cx=178, cy=212, rx=26, ry=24),
        dict(key="glute_r", cx=209, cy=212, rx=28, ry=26),
        dict(key="thigh_l", cx=172, cy=258, rx=22, ry=30),
        dict(key="thigh_r", cx=212, cy=258, rx=22, ry=30),
        dict(key="hair", cx=180, cy=150, rx=52, ry=45, axis="x"),
    ], zones=dict(head=(165, 18, 240, 75))),
    "back_hit": dict(src="art/source/costas_dano.png", grid=(2, 2), head=(200, 60)),
    "fallen": dict(src="art/source/caida.png", grid=(2, 2), fit_w=240, head=(70, 150)),
    "crawl": dict(src="art/source/silhueta_quatro.png", shadow=True, grid=(12, 10), fit_w=220, head=(197, 0), warps=[
        dict(key="glute_l", cx=92, cy=145, rx=30, ry=32),
        dict(key="chest", cx=192, cy=140, rx=14, ry=18),
        dict(key="hair", cx=170, cy=85, rx=40, ry=45, axis="x"),
    ]),
    # dormindo de bruços/de lado (o botão Virar alterna enquanto ela dorme)
    "sleep_b1": dict(src="art/source/dormindo_costas1.png", cutout=True, grid=(2, 2), fit_w=236, head=(60, 100)),
    "sleep_b2": dict(src="art/source/dormindo_costas2.png", cutout=True, grid=(2, 2), fit_w=200, head=(60, 100)),
    "sleep_b3": dict(src="art/source/dormindo_costas3.png", cutout=True, grid=(2, 2), fit_w=220, head=(60, 100)),
    "celebrate": dict(src="art/source/pulando.webp", grid=(2, 2), head=(200, 40), blue_bg=True),
}


def build_views(small):
    """Recorta cada vista e devolve {nome: (info)} para montar o rig depois do atlas."""
    info = {}
    for name, v in VIEWS.items():
        im = Image.open(v["src"]).convert("RGBA")
        if v.get("shadow"):  # silhueta preta sobre fundo cinza: alfa pela luminância
            rgb = np.asarray(im.convert("RGB")).astype(int)
            m = rgb.sum(2) < 200
            m = ndimage.binary_opening(m, iterations=2)
            lab, n = ndimage.label(m)
            m = lab == (np.argmax(ndimage.sum(m, lab, range(1, n + 1))) + 1)
            m = ndimage.binary_fill_holes(m)
            col = np.zeros(rgb.shape, np.uint8); col[...] = (16, 8, 26)
            im = Image.fromarray(np.dstack([col, m.astype(np.uint8) * 255]))
        if v.get("cutout"):  # já recortada: limpa a franja verde/cinza da borda
            a = np.asarray(im).astype(int)
            al = a[..., 3] > 128
            green = (a[..., 1] > a[..., 0] + 10) & (a[..., 1] > a[..., 2])
            al &= ~green
            al = ndimage.binary_opening(al, iterations=1)
            lab, n = ndimage.label(al)
            al = lab == (np.argmax(ndimage.sum(al, lab, range(1, n + 1))) + 1)
            al = ndimage.binary_fill_holes(al)
            a[..., 3] = al * 255
            im = Image.fromarray(a.astype(np.uint8))
        if v.get("blue_bg"):
            rgb = np.asarray(im.convert("RGB")).astype(int)
            sil = silhouette(rgb, shadow_y=1300)
            im = Image.fromarray(np.dstack([rgb, sil * 255]).astype(np.uint8))
        x0, y0, x1, y1 = im.getbbox()
        crop = im.crop((x0, y0, x1, y1))
        if v.get("fit_w"):
            k = v["fit_w"] / crop.width
            w, h = v["fit_w"], round(crop.height * k)
        else:
            k = 1 / SCALE
            w, h = round(crop.width * k), round(crop.height * k)
        sm = crop.resize((w, h), Image.BOX)
        a = np.asarray(sm).copy(); a[..., 3] = np.where(a[..., 3] >= 128, 255, 0)
        small["v_" + name] = Image.fromarray(a)
        info[name] = dict(v=v, x0=x0 / SCALE, y0=y0 / SCALE, k=k * SCALE, w=w, h=h)
    return info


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


MONSTER_CROP_Y = 440   # corta na cintura: o jogo não mostra nudez
MONSTER_W = 200
MONSTER_EYES = []      # preenchido em make_monster (posição dos olhos no sprite)


def make_monster(src="art/source/monstro.png"):
    """Monstro do esconde-esconde: tira o fundo magenta, corta na cintura e esmaece a base (pontilhado)."""
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(int)[:MONSTER_CROP_Y]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    bgm = (r > 120) & (b > 110) & (g < 110) & (r - g > 60)
    m = ndimage.binary_opening(~bgm, iterations=1)
    lab, n = ndimage.label(m)
    m = lab == (np.argmax(ndimage.sum(m, lab, range(1, n + 1))) + 1)
    m = ndimage.binary_fill_holes(m) & ~bgm  # magenta entre os dedos também sai
    im = Image.fromarray(np.dstack([rgb, m * 255]).astype(np.uint8))
    x0, y0, x1, y1 = im.getbbox()
    im = im.crop((x0, y0, x1, y1))
    k = MONSTER_W / im.width
    sm = np.asarray(im.resize((MONSTER_W, round(im.height * k)), Image.BOX)).copy()
    sm[..., 3] = np.where(sm[..., 3] >= 128, 255, 0)
    h = sm.shape[0]
    for y in range(h - 24, h):  # base some aos poucos (pontilhado = pixel art)
        t = (y - (h - 24)) / 24
        for x in range(sm.shape[1]):
            if ((x * 7 + y * 3) % 10) / 10 < t:
                sm[y, x, 3] = 0
    MONSTER_EYES[:] = [[74, 33], [91, 26]]  # medido no sprite reduzido (largura 200)
    return Image.fromarray(sm)


def make_boyfriend(src="art/source/namorado.jpg", height=260):
    """Personagem do jogador: fundo azul-escuro liso sai por preenchimento a partir das bordas."""
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(int)
    bgc = np.median(np.concatenate([rgb[:8].reshape(-1, 3), rgb[:, :8].reshape(-1, 3)]), 0)
    # fundo + sombra no chão (jpg tem ruído); o fundo é azulado (G > R), a sombra do rosto não
    near = (np.abs(rgb - bgc).sum(2) < 42) & (rgb[..., 1] > rgb[..., 0])
    lab, n = ndimage.label(near)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgm = np.isin(lab, list(border))
    m = ndimage.binary_opening(~bgm, iterations=2)
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, [i + 1 for i, v in enumerate(sizes) if v > 2000])  # corpo + cabelo (podem ficar separados)
    m = ndimage.binary_fill_holes(m)
    im = Image.fromarray(np.dstack([rgb, m * 255]).astype(np.uint8))
    im = im.crop(im.getbbox())
    k = height / im.height
    sm = np.asarray(im.resize((round(im.width * k), height), Image.BOX)).copy()
    sm[..., 3] = np.where(sm[..., 3] >= 128, 255, 0)
    return Image.fromarray(sm)


def make_boyfriend_sit(src="art/source/namorado_sentado.png", height=200):
    """Ele sentado (lapdance): fundo cinza com textura sai por saturação/brilho."""
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(int)
    sat, lum = rgb.max(2) - rgb.min(2), rgb.sum(2)
    m = (sat > 38) | (lum < 200) | (lum > 600)
    m = ndimage.binary_opening(m, iterations=2)
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, [i + 1 for i, v in enumerate(sizes) if v > 3000])
    m = ndimage.binary_fill_holes(ndimage.binary_closing(m, iterations=2))
    m &= ~((sat < 25) & (lum > 300) & (lum < 560))  # vão entre as pernas (cinza do fundo)
    m = ndimage.binary_opening(m, iterations=1)
    im = Image.fromarray(np.dstack([rgb, m * 255]).astype(np.uint8))
    im = im.crop(im.getbbox())
    k = height / im.height
    sm = np.asarray(im.resize((round(im.width * k), height), Image.BOX)).copy()
    sm[..., 3] = np.where(sm[..., 3] >= 128, 255, 0)
    return Image.fromarray(sm)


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
    shadow = (ys > shadow_y) & (lum < 140)
    near = ndimage.binary_dilation(lum > 250, iterations=8)  # contorno escuro do tênis fica (só a sombra sai)
    m = (d > 40) & ~(shadow & ~near)  # remove a sombra no chão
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


def pack(images, width=1024, pad=2):
    """Empacotamento simples em prateleiras."""
    x = y = shelf = 0
    pos = {}
    for name, im in sorted(images.items(), key=lambda kv: -kv[1].height):
        if x + im.width + pad > width:
            x, y, shelf = 0, y + shelf + pad, 0
        pos[name] = (x, y)
        x += im.width + pad
        shelf = max(shelf, im.height)
    h = (y + shelf + 7) // 8 * 8  # sem potência de 2: WebGL1 aceita com CLAMP + NEAREST sem mipmap (menos memória de vídeo)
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

    # Cabelo de trás pela COR (roxo-escuro), não por retângulo: evita levar pedaços do corpo/braço
    R = rgb[..., 0]
    head_m = poly_mask(sil.shape, next(p for p in PARTS if p["name"] == "head")["poly"]) > 0.5
    hair = (poly_mask(sil.shape, HAIR_POLY) > 0.5) & sil & ~head_m & (R < 110)
    hair = ndimage.binary_opening(hair, iterations=2)
    lab, n = ndimage.label(hair)
    sz = ndimage.sum(hair, lab, range(1, n + 1))
    hair = np.isin(lab, 1 + np.where(sz > 3000)[0])
    hair = ndimage.binary_closing(hair, iterations=3) & sil
    suit = ndimage.binary_dilation(sil & (R >= 110), iterations=4)  # contornos do braço/corpo ficam com eles
    hair &= ~suit
    hair = ndimage.binary_fill_holes(hair) & sil & ~ndimage.binary_dilation(sil & (R >= 110), iterations=1)
    hair = ndimage.binary_opening(hair, iterations=3)  # tira fiapos finos (linha solta perto da cabeça)
    HAIR_MASK = hair

    alphas, cut_all = {}, np.zeros_like(sil)
    for p in sorted(PARTS, key=lambda p: bool(p.get("minus"))):  # "minus" por último
        if p.get("base"):
            continue
        a = poly_mask(sil.shape, p["poly"], p.get("feather", 0)) * sil
        if p["name"] == "hair_back":
            a = HAIR_MASK.astype(float)
        if p.get("no_hair"):  # braço sem os fios de cabelo
            a = a * ~HAIR_MASK
            lab, n = ndimage.label(a > 0.5)
            if n > 1:
                a = a * (lab == np.argmax(ndimage.sum(a > 0.5, lab, range(1, n + 1))) + 1)
        if False:  # tira do braço só os fios de cabelo (roxo escuro) da área do cabelo
            lum = rgb.sum(2)
            hair_area = poly_mask(sil.shape, HAIR_POLY) > 0.5
            hairpx = hair_area & (lum > 60) & (lum < 230) & (rgb[..., 0] < 110)
            hairpx = ndimage.binary_opening(hairpx, iterations=2)  # ignora pixels soltos de sombra
            core = ndimage.binary_dilation((lum >= 300) & (a > 0.5), iterations=4)  # contornos internos do braço ficam
            hairpx &= ~core
            a = a * ~hairpx
            lab, n = ndimage.label(a > 0.5)  # só o braço (maior pedaço); fios soltos vão p/ o cabelo
            if n > 1:
                a = a * (lab == np.argmax(ndimage.sum(a > 0.5, lab, range(1, n + 1))) + 1)
        for other in p.get("minus", ()):
            a = a * (alphas[other] <= 0.5)
        alphas[p["name"]] = a
        if p.get("cut"):
            cut_all |= a > 0.5

    # Corpo-base: tira as partes móveis e inventa uma faixa por trás delas,
    # para que não apareça buraco quando a cabeça/braços se movem.
    keep = sil & ~cut_all
    # faixa por parte: atrás do braço esquerdo quase nada (ali atrás é cabelo/fundo, senão vira
    # um "braço fantasma"); atrás da cabeça só o pescoço; atrás do braço direito, o lado do peito.
    BAND = {"arm_l": 0, "arm_r": 0, "head": FILL_BAND}
    ys = np.arange(sil.shape[0])[:, None]
    band = np.zeros_like(sil)
    for n, w in BAND.items():
        if w <= 0:  # (iterations=0 no scipy = repetir até encher tudo)
            continue
        part = alphas[n] > 0.5
        if n == "head":
            part &= ys > 360
        band |= ndimage.binary_dilation(keep, iterations=w) & part
    band &= ~(alphas["hair_back"] > 0.5)  # atrás do cabelo não precisa preencher (é fundo)
    lum_all = rgb.sum(2)
    body_rgb = fill_hidden(rgb, keep & (lum_all > 250), band)  # copia o tecido roxo (não contorno preto)
    alphas["body"] = (keep | band).astype(float)

    srcs = {"body": body_rgb}
    for p in PARTS:
        for other in p.get("under", ()):  # pinta a área escondida pela peça da frente
            a = alphas[p["name"]] > 0.5
            # só onde o cabelo "abraça" o braço (atrás do ombro), nunca no antebraço/mão
            # atrás do braço = dentro do contorno (fecho convexo) da massa de cabelo
            from scipy.spatial import ConvexHull
            yy, xx = np.nonzero(a[::4, ::4]); pts = np.c_[xx * 4, yy * 4]
            hull = poly_mask(a.shape, [tuple(map(float, pts[i])) for i in ConvexHull(pts).vertices]) > 0.5
            hidden = (alphas[other] > 0.5) & hull & ~a
            # borda de segurança: o cabelo (atrás) passa 6px por baixo do braço/corpo, senão a redução
            # para pixel art abre frestas transparentes entre as camadas
            hidden |= ndimage.binary_dilation(a, iterations=6) & sil & ~a
            alphas[p["name"]] = (a | hidden).astype(float)
            dark = a & (rgb.sum(2) < 170) & ~ndimage.binary_dilation(alphas[other] > 0.5, iterations=10)
            srcs[p["name"]] = fill_hidden(rgb, dark, hidden)  # copia só fios escuros, longe do braço
    full, small, rig_parts = {}, {}, []
    for z, p in enumerate(PARTS):
        name = p["name"]
        src = srcs.get(name, rgb)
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

    view_info = build_views(small)
    import crawl_rig  # pose rastejando montada da folha de partes
    crawl = crawl_rig.build(0.42)
    import sit_rig  # pose sentada (Sala), sem a peça do quadril
    sit = sit_rig.build(0.42)
    for cp in crawl + sit:
        small[cp["name"]] = cp["img"]

    # Rubor e sombra: desenhados em pixel art direto na escala do jogo
    small["blush"], blush_xy = make_blush()
    small["monster"] = make_monster()
    small["boyfriend"] = make_boyfriend()
    small["boyfriend_sit"] = make_boyfriend_sit()
    # Clarise: modelo por peças (de costas, em pé) e a cena da pia (figura com física + parede)
    import clarise_rig, clarise_assets
    clar = clarise_rig.build(0.4)
    for cp in clar:
        small[cp["name"]] = cp["img"]
    k_fig, k_wall = clarise_assets.make()
    KW = 252  # largura do mundo
    kk = KW / k_fig.width
    def shrink_k(im, hard=True):
        im = im.resize((KW, round(im.height * kk)), Image.BOX)
        a = np.asarray(im).copy()
        if hard: a[..., 3] = np.where(a[..., 3] >= 128, 255, 0)
        return Image.fromarray(a)
    small["v_clarise"] = shrink_k(k_fig)
    small["clarise_wall"] = shrink_k(k_wall)
    # Camila: modelo por peças (de frente) e as cenas da mina e da cortina (mesma figura da imagem base)
    import camila_rig, camila_assets
    cam = camila_rig.build(0.4)
    for cp in cam:
        small[cp["name"]] = cp["img"]
    M = camila_assets.make()
    for k in ("fig_mine", "fig_curtain", "mine_bg", "mine_rim", "curtain_bg"):
        im = shrink_k(M[k])
        if k.endswith(("_bg", "_rim")):  # fundos: paleta curta (pixel art e PNG bem menor)
            al = im.getchannel("A")
            im = im.convert("RGB").quantize(40, dither=Image.Dither.NONE).convert("RGBA"); im.putalpha(al)
        small["m_" + k] = im

    atlas, pos = pack(small)
    atlas.save(out / "atlas.png", optimize=True)

    # Formato do motor (game/main.js): coordenadas do mundo com margem, pai, malha e física
    sx = [rp["x"] for rp in rig_parts]; sy = [rp["y"] for rp in rig_parts]
    ox, oy = round(min(sx)) - MARGIN, round(min(sy)) - MARGIN
    parts, maxx, maxy = [], 0, 0
    for rp in rig_parts:
        n = rp["name"]; im = small[n]; cfg = ENGINE[n]
        x, y = round(rp["x"] - ox), round(rp["y"] - oy)
        maxx, maxy = max(maxx, x + im.width), max(maxy, y + im.height)
        warps = []
        if cfg.get("bump"):  # região inteira balança; borda (suavizada) fica presa
            warps.append(dict(key=cfg["bump"], cx=x + im.width / 2, cy=y + im.height * cfg.get("cy", .5),
                              rx=im.width / 2, ry=im.height / 2))
        if cfg.get("sway"):
            warps.append(dict(key="hair", kind="sway"))
        parts.append(dict(name=n, z=rp["z"], parent=cfg.get("parent"), x=x, y=y, w=im.width, h=im.height,
                          u=pos[n][0], v=pos[n][1], grid=cfg["grid"], warps=warps,
                          pivot=[round(x + rp["pivot"][0], 2), round(y + rp["pivot"][1], 2)]))
    world = [maxx + MARGIN, maxy + MARGIN]
    sprites = {k: dict(u=pos[k][0], v=pos[k][1], w=small[k].width, h=small[k].height)
               for k in ("head_blink", "sleep", "blush", "monster", "boyfriend", "boyfriend_sit", "clarise_wall",
                                     "m_mine_bg", "m_mine_rim", "m_curtain_bg")}
    sprites["monster"]["eyes"] = MONSTER_EYES
    sprites["blush"].update(x=round(blush_xy[0] - ox, 2), y=round(blush_xy[1] - oy, 2))
    feet = world[1] - MARGIN
    views = {}
    for name, vi in view_info.items():
        v, w, h = vi["v"], vi["w"], vi["h"]
        if v.get("fit_w"):  # deitada: centralizada e apoiada no chão
            x, y = (world[0] - w) / 2, feet - h
        else:               # em pé: mesma escala/posição da arte de frente
            x, y = vi["x0"] - ox, vi["y0"] - oy
        x, y = round(x), round(y)
        conv = lambda px, py: (round(x + (px - vi["x0"]) * vi["k"], 2), round(y + (py - vi["y0"]) * vi["k"], 2))
        warps = []
        for wp in v.get("warps", []):
            cx, cy = conv(wp["cx"], wp["cy"])
            d = dict(key=wp["key"], cx=cx, cy=cy, rx=wp["rx"] * vi["k"], ry=wp["ry"] * vi["k"])
            if wp.get("axis"): d["axis"] = wp["axis"]
            warps.append(d)
        zones = {}
        for zn, (a, b, c, d2) in v.get("zones", {}).items():
            p0, p1 = conv(a, b), conv(c, d2)
            zones[zn] = [p0[0], p0[1], p1[0], p1[1]]
        n = "v_" + name
        views[name] = dict(parts=[dict(name=name, z=0, parent=None, x=x, y=y, w=w, h=h, u=pos[n][0], v=pos[n][1],
                                       grid=v["grid"], warps=warps, pivot=[x + w / 2, y + h])],
                           head=list(conv(*v["head"])) if not v.get("fit_w") else [round(x + v["head"][0], 2), round(y + v["head"][1] * 0 + h * 0.35, 2)],
                           zones=zones)
    # poses articuladas (rastejando / sentada): apoiadas no chão e centralizadas
    def place(rparts, head_name, shift_x=0):
        cx0 = min(cp["x"] for cp in rparts); cx1 = max(cp["x"] + cp["img"].width for cp in rparts)
        cy1 = max(cp["y"] + cp["img"].height for cp in rparts)
        dx, dy = (world[0] - (cx1 - cx0)) / 2 - cx0 + shift_x, feet - cy1
        cparts = []
        for z, cp in enumerate(rparts):
            n = cp["name"]; x, y = round(cp["x"] + dx), round(cp["y"] + dy)
            sx, sy = x - (cp["x"] + dx), y - (cp["y"] + dy)  # arredondamento
            warps = []
            for w in cp["warps"]:
                w = dict(w)
                if "cx" in w: w["cx"] = round(w["cx"] + dx + sx, 2); w["cy"] = round(w["cy"] + dy + sy, 2)
                warps.append(w)
            cparts.append(dict(name=n, z=z, parent=cp["parent"], x=x, y=y, w=cp["img"].width, h=cp["img"].height,
                               u=pos[n][0], v=pos[n][1], grid=list(cp["grid"]), warps=warps,
                               pivot=[round(cp["pivot"][0] + dx, 2), round(cp["pivot"][1] + dy, 2)]))
        head = next(c for c in cparts if c["name"] == head_name)
        return dict(parts=cparts, head=[head["x"] + head["w"] / 2, head["y"]], zones={})
    views["crawl_c"] = place(crawl, "c_head")
    views["sit"] = place(sit, "s_head", -20)  # um pouco à esquerda: as pernas vão para a direita
    views["clarise_pe"] = place(clar, "k_head")
    # pia: figura apoiada no chão, mesma posição do fundo (parede) desenhado no canvas 2D
    fw, fh = small["v_clarise"].size
    fx0, fy0 = (world[0] - fw) / 2, feet - fh
    sprites["clarise_wall"].update(x=fx0, y=fy0)
    kw = [dict(key=w["key"], cx=round(fx0 + w["cx"] * kk, 2), cy=round(fy0 + w["cy"] * kk, 2),
               rx=round(w["rx"] * kk, 2), ry=round(w["ry"] * kk, 2)) for w in clarise_assets.WARPS]
    views["clarise"] = dict(parts=[dict(name="clarise", z=0, parent=None, x=fx0, y=fy0, w=fw, h=fh,
                                        u=pos["v_clarise"][0], v=pos["v_clarise"][1], grid=[14, 14], warps=kw,
                                        pivot=[fx0 + fw * 0.55, fy0 + fh])],
                            head=[round(fx0 + clarise_assets.SINK[0] * kk, 2), round(fy0 + clarise_assets.SINK[1] * kk, 2)],
                            zones={}, sink=[round(fx0 + clarise_assets.SINK[0] * kk, 2), round(fy0 + clarise_assets.SINK[1] * kk, 2)])
    views["camila_pe"] = place(cam, "m_head")
    # mina e cortina: a mesma figura (com física) sobre fundos diferentes, alinhada como a da pia
    mw, mh = small["m_fig_mine"].size
    mx0, my0 = (world[0] - mw) / 2, feet - mh
    for k in ("m_mine_bg", "m_mine_rim", "m_curtain_bg"):
        sprites[k].update(x=mx0, y=my0)
    mwarps = [dict(key=w["key"], cx=round(mx0 + w["cx"] * kk, 2), cy=round(my0 + w["cy"] * kk, 2),
                   rx=round(w["rx"] * kk, 2), ry=round(w["ry"] * kk, 2)) for w in camila_assets.WARPS]
    hx, hy = round(mx0 + camila_assets.HEAD[0] * kk, 2), round(my0 + camila_assets.HEAD[1] * kk, 2)
    for vname, key in (("camila_mina", "m_fig_mine"), ("camila_cortina", "m_fig_curtain")):
        views[vname] = dict(parts=[dict(name=vname, z=0, parent=None, x=mx0, y=my0, w=mw, h=mh,
                                        u=pos[key][0], v=pos[key][1], grid=[14, 14], warps=mwarps,
                                        pivot=[mx0 + mw * 0.5, my0 + mh])], head=[hx, hy], zones={})
    rig = dict(world=world, atlas=[atlas.width, atlas.height], parts=parts, sprites=sprites, views=views,
               anchors=dict(mouth=[ANCHORS["mouth"][0] / SCALE - ox, ANCHORS["mouth"][1] / SCALE - oy]))
    (out / "rig.json").write_text(json.dumps(rig, indent=1))
    print("atlas", atlas.size, "world", world)


if __name__ == "__main__":
    main(*sys.argv[1:5])
