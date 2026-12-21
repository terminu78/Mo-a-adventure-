"""Máscaras (recorte do fundo) das robôs da Casa Mágica: art/source/robos/roboNN.png -> mascaras/roboNN.png.

Roda uma vez (precisa de `pip install "rembg[cpu]" opencv-python-headless`; baixa os modelos na 1ª vez).
As máscaras ficam no repositório, então o build normal (tools/robos_assets.py) não precisa do rembg.
Cada robô usa o modelo que recortou melhor; ERASE apaga sobras do cenário (coords 768x768);
ERASE_DARK apaga só pixels escuros e sem saturação (pedra/ferro) dentro do polígono.
"""
import glob
import cv2
import numpy as np
from PIL import Image, ImageDraw
from rembg import new_session, remove

MODEL = {'01': 'birefnet-general-lite', '10': 'isnet-general-use', '11': 'isnet-general-use'}  # resto: isnet-anime
ERASE = {'07': [[(0, 300), (45, 300), (45, 768), (0, 768)]],
         '12': [[(575, 260), (625, 260), (625, 360), (575, 360)], [(545, 330), (630, 330), (630, 425), (545, 425)]]}
ERASE_DARK = {'10': [[(0, 150), (205, 150), (205, 768), (0, 768)], [(0, 680), (768, 620), (768, 768), (0, 768)],
                     [(510, 0), (768, 0), (768, 220), (510, 220)], [(0, 0), (768, 0), (768, 40), (0, 40)]]}


def poly_mask(polys, shape):
    e = Image.new('L', (shape[1], shape[0]), 0)
    for p in polys:
        ImageDraw.Draw(e).polygon(p, fill=255)
    return np.asarray(e) > 0


def clean(m, rgb, n):
    m = m.copy()
    if n in ERASE:
        m &= ~poly_mask(ERASE[n], m.shape)
    if n in ERASE_DARK:
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
        dark = (hsv[..., 2] < 110) & (hsv[..., 1] < 90)
        m &= ~(poly_mask(ERASE_DARK[n], m.shape) & dark)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    k, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if k > 1:  # tira cisco solto, mas mantém peças grandes (ex.: cabeça separada pelo pescoço fino)
        areas = st[1:, cv2.CC_STAT_AREA]
        keep = 1 + np.where(areas >= areas.max() * 0.03)[0]
        m = np.isin(lab, keep).astype(np.uint8)
    ff = (1 - m).copy()
    cv2.floodFill(ff, None, (0, 0), 2)
    m[ff == 1] = 1  # buracos internos
    return m > 0


def main():
    sessions = {}
    for f in sorted(glob.glob('art/source/robos/robo*.png')):
        n = f[-6:-4]
        name = MODEL.get(n, 'isnet-anime')
        s = sessions.get(name) or sessions.setdefault(name, new_session(name))
        im = Image.open(f).convert('RGB')
        raw = np.asarray(remove(im, session=s, only_mask=True)) > 127
        m = clean(raw, np.asarray(im), n)
        Image.fromarray((m * 255).astype(np.uint8)).save(f'art/source/robos/mascaras/robo{n}.png', optimize=True)
        print(n, name, round(m.mean(), 3))


if __name__ == '__main__':
    main()
