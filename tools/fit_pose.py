"""Encaixa as peças de uma folha de partes sobre uma imagem de referência da pose inteira.

Uso (na raiz do repositório): python3 tools/fit_pose.py sit | crawl
     sit: imprime FIT (encaixe por cor) | crawl: imprime POSE (encaixe na silhueta preta)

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


# ---------- encaixe por silhueta (referência preta, sem cores) ----------
# Otimiza a cadeia inteira de uma vez (escala, tronco e o ângulo de cada junta): as peças
# ficam sempre presas pelas juntas, e a união delas deve cobrir a silhueta (IoU máximo).

def chain_world(layout, parts, with_joints=False):
    """Repete a matemática de crawl_rig.build: devolve, por peça visível, os pontos no mundo."""
    T, out = {}, {}
    for e in layout:
        pts, _ = parts[e["part"]]
        if "parent" in e:
            P = T[e["parent"]]; px, py = P["fn"](*e["at"]); off = e.get("off", (0, 0))
            tx, ty, tot = px + off[0], py + off[1], P["ang"] + e.get("ang", 0)
        else:
            (tx, ty), tot = e["target"], e.get("ang", 0)
        A = math.radians(tot); k = e.get("scale", 1)  # membro alongado: escala em torno da peça
        c, s = math.cos(A) * k, math.sin(A) * k; ax, ay = e["anchor"]
        fn = lambda x, y, c=c, s=s, ax=ax, ay=ay, tx=tx, ty=ty: (tx + c * (x - ax) + s * (y - ay), ty - s * (x - ax) + c * (y - ay))
        T[e["name"]] = dict(fn=lambda x, y, f=fn, ax=ax, ay=ay, k=k: f(ax + (x - ax) * k, ay + (y - ay) * k), ang=tot)
        if not e.get("hide"):
            x, y = pts[:, 0] - ax, pts[:, 1] - ay
            out[e["name"]] = np.stack([tx + c * x + s * y, ty - s * x + c * y], 1)
    return (out, T) if with_joints else out


def fit_chain(make_layout, params, steps, sheet, box, sil_path, cell=4, iters=6000, bounds=None, contacts=(), bright=False):
    """make_layout(params) -> layout (unidades da folha; params["S"] leva à silhueta).
    steps: passo inicial de cada parâmetro. contacts: (peça, ponto na folha, y[, x] na silhueta):
    o que toca o chão (mãos, joelhos, pés) ou um ponto-guia (queixo); cada px de erro custa 0,0003 de IoU."""
    src = crawl_rig.extract(sheet, box, bright)
    parts = {}
    for n, (img, origin) in src.items():
        P, _ = part_points(img, origin, step=2)
        parts[n] = (P, None)
    a = np.asarray(Image.open(sil_path).convert("RGB")).astype(int)
    sil = a.sum(2) < 150
    h, w = sil.shape[0] // cell, sil.shape[1] // cell
    target = sil[:h * cell, :w * cell].reshape(h, cell, w, cell).mean((1, 3)) > 0.5

    def iou(p):
        m = np.zeros((h, w), bool)
        world, T = chain_world(make_layout(p), parts, with_joints=True)
        miss = 0
        for n, pt, *xy in contacts:  # (peça, ponto, y) ou (peça, ponto, y, x)
            wx, wy = (v * p.get("S", 1) for v in T[n]["fn"](*pt))
            miss += abs(wy - xy[0]) + (abs(wx - xy[1]) if len(xy) > 1 else 0)
        for pts in world.values():
            pts = pts * p.get("S", 1)  # mundo (unidades da folha) -> silhueta
            X = (pts[:, 0] // cell).astype(int); Y = (pts[:, 1] // cell).astype(int)
            ok = (X >= 0) & (X < w) & (Y >= 0) & (Y < h); m[Y[ok], X[ok]] = True
        m = ndimage.binary_closing(m)
        return (m & target).sum() / (m | target).sum() - 0.0003 * miss
    def ok(q):
        return all((bounds or {}).get(k, (-1e9, 1e9))[0] <= v <= (bounds or {}).get(k, (-1e9, 1e9))[1] for k, v in q.items())
    # busca aleatória com passos que encolhem (escapa dos mínimos locais da busca eixo a eixo)
    rnd = np.random.default_rng(1)
    p, best = dict(params), iou(params)
    keys = list(steps)
    for i in range(iters):
        t = 1 - i / iters
        q = dict(p)
        for k in rnd.choice(keys, size=rnd.integers(1, 4), replace=False):
            q[k] += rnd.normal() * steps[k] * (0.15 + t)
        q = {k: min(max(v, (bounds or {}).get(k, (-1e9, 1e9))[0]), (bounds or {}).get(k, (-1e9, 1e9))[1]) for k, v in q.items()}
        v = iou(q)
        if v > best:
            p, best = q, v
    print("IoU", round(best, 4))
    return {k: round(v, 3) for k, v in p.items()}


if __name__ == "__main__":
    if sys.argv[1:] == ["crawl"]:
        steps = dict(S=0.1, T=8, tx=15, ty=15, head=8, hair=8, armF=8, armB=8, legF=8, legB=8, armK=0.1, legK=0.1)
        steps.update({k: 10 for k in crawl_rig.POSE if k.endswith(("_dx", "_dy"))})
        print(fit_chain(crawl_rig.make_layout, crawl_rig.POSE, steps, crawl_rig.SHEET, crawl_rig.BOX,
                        "art/source/silhueta_quatro.png", bounds=crawl_rig.BOUNDS,
                        contacts=crawl_rig.CONTACTS))
    elif sys.argv[1:] == ["clarise"]:
        import clarise_rig as C
        steps = dict(S=0.1, hip=6, tx=15, ty=15, torso=6, head=6, armL=10, armR=10, thighL=6, thighR=6,
                     legL=6, legR=6, hipL_dx=8, hipL_dy=8, hipR_dx=8, hipR_dy=8)
        print(fit_chain(C.make_layout, C.POSE, steps, C.SHEET, C.BOX, C.SIL, cell=8, bounds=C.BOUNDS,
                        contacts=C.CONTACTS, bright=True))
    elif sys.argv[1:] == ["camila"]:
        import camila_rig as C
        steps = dict(S=0.1, hip=5, tx=15, ty=15, torso=5, head=5, armL=8, armR=8, thighL=6, thighR=6,
                     legL=6, legR=6, hipL_dx=6, hipL_dy=6, hipR_dx=6, hipR_dy=6)
        print(fit_chain(C.make_layout, C.POSE, steps, C.SHEET, C.BOX, C.SIL, cell=8, bounds=C.BOUNDS,
                        contacts=C.CONTACTS, bright=C.TINT))
    elif sys.argv[1:] == ["sit"]:
        import sit_rig
        fit_all(sit_rig.SHEET, sit_rig.BOX, sit_rig.REF, sit_rig.REF_SCALE, sit_rig.GUESS, bright=True)
    else:
        sys.exit(__doc__)
