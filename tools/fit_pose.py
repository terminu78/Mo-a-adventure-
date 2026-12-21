"""Encaixa as peças de uma folha de partes sobre uma imagem de referência da pose inteira.

Uso (na raiz do repositório): python3 tools/fit_pose.py sit
     (imprime o dicionário FIT para colar no *_rig.py da pose)

Para cada peça procura o ângulo e a posição (escala fixa) em que mais pixels da peça
batem com a cor da referência; pixels que caem no fundo da referência penalizam (a peça
não pode "vazar" do corpo). Busca em três passos: grosso -> fino -> ajuste.
"""
import math
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

import crawl_rig


def load_ref(path):
    ref = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    body = np.abs(ref - ref[10, 10]).sum(2) >= 45  # fundo liso: cor do canto
    return ref, body


def part_points(img, origin, step=3):
    a = np.asarray(img).astype(np.float32)
    ys, xs = np.where(a[..., 3] > 128)
    keep = (ys % step == 0) & (xs % step == 0)
    ys, xs = ys[keep], xs[keep]
    return np.stack([xs + origin[0], ys + origin[1]], 1), a[ys, xs, :3]


def score(ref, body, P, C, s, ang, tx, ty, ax, ay):
    A = math.radians(ang)  # mesma convenção de crawl_rig.build (anti-horário)
    x, y = P[:, 0] - ax, P[:, 1] - ay
    X = np.round(tx + s * (math.cos(A) * x + math.sin(A) * y)).astype(int)
    Y = np.round(ty + s * (-math.sin(A) * x + math.cos(A) * y)).astype(int)
    h, w = body.shape
    ok = (X >= 0) & (X < w) & (Y >= 0) & (Y < h)
    hit = np.zeros(len(P), bool)
    hit[ok] = np.abs(ref[Y[ok], X[ok]] - C[ok]).sum(1) < 70
    inside = np.zeros(len(P), bool)
    inside[ok] = body[Y[ok], X[ok]]
    return hit.sum() - 1.5 * (~inside).sum()


def fit_part(ref, body, img, origin, anchor, s, guess, rng=(30, 80)):
    P, C = part_points(img, origin)
    best = (-1e9, guess)
    for r_ang, r_t, st_ang, st_t in ((rng[0], rng[1], 5, 10), (6, 10, 1.5, 3), (2, 3, 0.5, 1)):
        a0, x0, y0 = best[1]
        for ang in np.arange(a0 - r_ang, a0 + r_ang + 1e-6, st_ang):
            for tx in np.arange(x0 - r_t, x0 + r_t + 1e-6, st_t):
                for ty in np.arange(y0 - r_t, y0 + r_t + 1e-6, st_t):
                    v = score(ref, body, P, C, s, ang, tx, ty, *anchor)
                    if v > best[0]:
                        best = (v, (float(ang), float(tx), float(ty)))
    return best[1]


def fit_all(sheet, box, ref_path, s, guesses, bright=False):
    """guesses: peça -> (ângulo, x, y) aproximados do centro da peça na referência."""
    parts = crawl_rig.extract(sheet, box, bright)
    ref, body = load_ref(ref_path)
    out = {}
    for name, g in guesses.items():
        img, origin = parts[name]
        cy, cx = ndimage.center_of_mass(np.asarray(img)[..., 3] > 128)
        anchor = (round(float(cx) + origin[0], 1), round(float(cy) + origin[1], 1))
        ang, tx, ty = fit_part(ref, body, img, origin, anchor, s, g)
        out[name] = (round(ang, 1), anchor, (round(tx), round(ty)))
        print(f'    "{name}": {out[name]},', flush=True)
    return out


if __name__ == "__main__":
    if sys.argv[1:] == ["sit"]:
        import sit_rig
        fit_all(sit_rig.SHEET, sit_rig.BOX, sit_rig.REF, sit_rig.REF_SCALE, sit_rig.GUESS, bright=True)
    else:
        sys.exit(__doc__)
