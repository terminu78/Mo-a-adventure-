"""Cenas da Camila a partir de art/source/camila_bunda.png (arte gerada, 768x768).

  lower   só calça, pernas e saltos (colorido): a parte que aparece e tem física.
  upper   o resto (tronco, cabeça, braços) como silhueta escura (cortina) ou escondido (mina).
Saídas (RGBA, 768x768):
  fig_mine     figura da mina: só a parte de baixo; a cintura entra na rocha.
  fig_curtain  figura de casa: parte de baixo colorida + silhueta escura do resto.
  mine_bg      parede de rocha da mina com vigas e lampião (fundo).
  mine_rim     borda de rocha que fica NA FRENTE da cintura (desenhada por cima da malha).
  curtain_bg   quarto com a cortina iluminada por trás (fundo).
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SRC = "art/source/camila_bunda.png"
SIL = (24, 14, 40)
WAIST = ((150, 336), (330, 176))  # linha da cintura: acima/esquerda é o tronco
WARPS = [dict(key="glute_l", cx=330, cy=300, rx=150, ry=120), dict(key="glute_r", cx=520, cy=290, rx=125, ry=120),
         dict(key="thigh_l", cx=215, cy=540, rx=75, ry=110), dict(key="thigh_r", cx=520, cy=545, rx=75, ry=110)]
HEAD = (150, 120)


def side(shape):
    (x0, y0), (x1, y1) = WAIST
    yy, xx = np.mgrid[:shape[0], :shape[1]]
    return (xx - x0) * (y1 - y0) - (yy - y0) * (x1 - x0) > 0  # True = acima/esquerda da linha


def masks(a):
    lum = a.sum(2)
    fig = ndimage.binary_opening(lum < 430, iterations=1)
    fig = ndimage.binary_fill_holes(ndimage.binary_closing(fig, iterations=5))
    lab, n = ndimage.label(fig)
    fig = lab == (np.argmax(ndimage.sum(fig, lab, range(1, n + 1))) + 1)
    up = side(a.shape[:2])
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    skin = (r > 180) & (r - b > 40) & (lum > 430)
    lower = fig & ~up & ~(skin & (np.mgrid[:a.shape[0], :a.shape[1]][0] < 600))  # tira mãos; tornozelo fica
    lower = ndimage.binary_opening(lower, iterations=2)
    lab, n = ndimage.label(lower)
    lower = lab == (np.argmax(ndimage.sum(lower, lab, range(1, n + 1))) + 1)
    paper = ((g > 195) & (r > 220)) | (lum > 700)  # papel bege / branco (pele e cabelo ficam)
    body_up = (~paper | fig) & up
    body_up = ndimage.binary_opening(body_up, iterations=3)
    lab, n = ndimage.label(body_up)
    if n:
        body_up = np.isin(lab, 1 + np.where(ndimage.sum(body_up, lab, range(1, n + 1)) > 1500)[0])
    upper = ndimage.binary_fill_holes(ndimage.binary_closing(body_up | fig & up, iterations=4)) & ~lower
    lab, n = ndimage.label(upper)
    if n:
        upper = lab == (np.argmax(ndimage.sum(upper, lab, range(1, n + 1))) + 1)  # sem cisco solto
    return lower, upper


def noise(shape, seed, scale):
    rng = np.random.default_rng(seed)
    n = rng.random((shape[0] // scale + 2, shape[1] // scale + 2))
    return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((shape[1] + 2 * scale, shape[0] + 2 * scale), Image.BICUBIC))[:shape[0], :shape[1]] / 255


def mine_bg(shape):
    h, w = shape
    n = 0.6 * noise(shape, 1, 48) + 0.4 * noise(shape, 2, 12)
    y = np.linspace(0, 1, h)[:, None]
    base = np.stack([46 + 40 * n - 18 * y, 38 + 32 * n - 16 * y, 40 + 30 * n - 10 * y], -1)
    yy, xx = np.mgrid[:h, :w]
    glow = np.exp(-((xx - 640) ** 2 + (yy - 120) ** 2) / 2 / 160 ** 2)  # lampião
    base += glow[..., None] * np.array([120, 80, 30])
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)
    q = lambda v: int(v // 6 * 6)  # degraus de pixel
    for x0 in (20, 690):  # vigas de madeira
        d.rectangle([x0, 0, x0 + 46, h], fill=(92, 60, 34, 255), outline=(40, 24, 14, 255), width=4)
        for yy0 in range(30, h, 120):
            d.line([(x0 + 6, yy0), (x0 + 40, yy0 + 8)], fill=(66, 42, 24, 255), width=3)
    d.rectangle([0, 0, w, 40], fill=(92, 60, 34, 255), outline=(40, 24, 14, 255), width=4)
    d.rectangle([q(620), 60, q(660), 74], fill=(60, 40, 20, 255))  # lampião
    d.rectangle([q(626), 74, q(654), 118], fill=(255, 196, 90, 255), outline=(60, 40, 20, 255), width=3)
    for cx, cy in ((260, 640), (520, 660), (120, 560)):  # pedras de carvão no chão
        d.ellipse([cx - 30, cy + 60, cx + 30, cy + 90], fill=(28, 24, 28, 255), outline=(10, 8, 10, 255), width=2)
    d.rectangle([0, 700, w, h], fill=(38, 30, 28, 255))
    return img


def rim(shape, lower):
    """Borda irregular de rocha em volta da cintura (fica na frente da figura)."""
    (x0, y0), (x1, y1) = WAIST
    m = Image.new("L", (shape[1], shape[0]), 0)
    d = ImageDraw.Draw(m)
    rng = np.random.default_rng(7)
    pts_a, pts_b = [], []
    for t in np.linspace(-0.15, 1.15, 16):
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        nx, ny = (y1 - y0), -(x1 - x0)
        L = np.hypot(nx, ny); nx, ny = nx / L, ny / L
        pts_a.append((x - nx * (22 + rng.random() * 14), y - ny * (22 + rng.random() * 14)))
        pts_b.append((x + nx * (8 + rng.random() * 10), y + ny * (8 + rng.random() * 10)))
    d.polygon(pts_a + pts_b[::-1], fill=255)
    m = np.asarray(m) > 0
    up = side(shape)
    yy, xx = np.mgrid[:shape[0], :shape[1]]
    alpha = (m | up) & (xx > 60) & (yy > 40)  # paredão de rocha: ela entra nele pela cintura
    alpha = ndimage.binary_closing(alpha, iterations=2)
    n = noise(shape, 3, 10)
    n2 = noise(shape, 4, 40)
    col = np.stack([40 + 40 * n + 20 * n2, 34 + 32 * n + 14 * n2, 36 + 30 * n + 12 * n2], -1)
    col = (col // 12) * 12  # tons em degraus (pixel art)
    hl = alpha & ~ndimage.binary_erosion(alpha, iterations=8)
    col[hl] = col[hl] * 1.5  # aresta iluminada
    edge = alpha & ~ndimage.binary_erosion(alpha, iterations=3)
    col[edge] = (20, 14, 16)
    out = np.zeros(shape + (4,), np.uint8)
    out[..., :3] = np.clip(col, 0, 255); out[..., 3] = alpha * 255
    return Image.fromarray(out)


def curtain_bg(shape):
    h, w = shape
    xx = np.arange(w)[None, :]
    yy = np.arange(h)[:, None]
    fold = 0.5 + 0.5 * np.sin(xx / 26.0 + 0.6 * np.sin(yy / 90.0))
    light = np.exp(-((xx - 230) ** 2) / 2 / 220 ** 2) * np.exp(-((yy - 220) ** 2) / 2 / 260 ** 2)
    r = 120 + 70 * fold + 80 * light
    g = 40 + 24 * fold + 60 * light
    b = 70 + 30 * fold + 40 * light
    img = np.stack([r + 0 * yy, g + 0 * yy, b + 0 * yy], -1)
    img[650:] = (70, 44, 40)  # chão de madeira
    img[650:654] = (40, 24, 22)
    img = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 26], fill=(70, 44, 30, 255), outline=(30, 18, 12, 255), width=3)  # varão
    for x in range(10, w, 52):
        d.ellipse([x, 14, x + 18, 32], outline=(200, 170, 90, 255), width=3)  # argolas
    return img


def make():
    a = np.asarray(Image.open(SRC).convert("RGB")).astype(int)
    lower, upper = masks(a)
    fm = np.zeros(a.shape[:2] + (4,), np.uint8)
    fm[..., :3] = a; fm[..., 3] = lower * 255
    r, g = a[..., 0], a[..., 1]
    fm[lower & (r > 150) & (g > 60) & (np.mgrid[:768, :768][0] < 600), :3] = (34, 8, 62)  # fundo rosa entre as coxas
    fc = fm.copy()
    fc[upper, :3] = SIL; fc[upper, 3] = 255
    return dict(fig_mine=Image.fromarray(fm), fig_curtain=Image.fromarray(fc), mine_bg=mine_bg(a.shape[:2]),
                mine_rim=rim(a.shape[:2], lower), curtain_bg=curtain_bg(a.shape[:2]))


if __name__ == "__main__":
    import sys
    out = make()
    prev = Image.new("RGBA", (768 * 2, 768))
    m = out["mine_bg"].copy(); m.alpha_composite(out["fig_mine"]); m.alpha_composite(out["mine_rim"])
    c = out["curtain_bg"].copy(); c.alpha_composite(out["fig_curtain"])
    prev.paste(m, (0, 0)); prev.paste(c, (768, 0)); prev.save(sys.argv[1] if len(sys.argv) > 1 else "camila_prev.png")
