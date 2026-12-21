"""Recorta a folha de ícones (art/source/icons/icones.webp, fundo transparente) num sprite 64px.

Saída: game/assets/icons.png (uma linha de ícones 64x64) e a ordem em ICON_NAMES (repetida em main.js).
"""
from PIL import Image
import numpy as np

NAMES = ['feed', 'bath', 'sleep', 'turn', 'love', 'sala', 'games', 'map', 'hand', 'sword', 'boom', 'bomb', 'gem']
SIZE = 64


def runs(v):
    r, s = [], None
    for i, x in enumerate(v):
        if x and s is None:
            s = i
        if not x and s is not None:
            r.append((s, i)); s = None
    if s is not None:
        r.append((s, len(v)))
    return r


def main():
    im = Image.open('art/source/icons/icones.webp').convert('RGBA')
    a = np.array(im)[:, :, 3] > 20
    boxes = []
    for y0, y1 in runs(a.any(1)):
        for x0, x1 in runs(a[y0:y1].any(0)):
            if x1 - x0 > 6:
                sub = a[y0:y1, x0:x1]; ys = np.where(sub.any(1))[0]
                boxes.append((x0, y0 + ys[0], x1, y0 + ys[-1] + 1))
    assert len(boxes) == len(NAMES), len(boxes)
    out = Image.new('RGBA', (SIZE * len(NAMES), SIZE), (0, 0, 0, 0))
    for i, (x0, y0, x1, y1) in enumerate(boxes):
        c = im.crop((x0, y0, x1, y1)); s = max(c.size)
        sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(c, ((s - c.width) // 2, (s - c.height) // 2))
        out.paste(sq.resize((SIZE - 2, SIZE - 2), Image.LANCZOS), (i * SIZE + 1, 1))
    out.save('game/assets/icons.png', optimize=True)
    print('icons', out.size)


if __name__ == '__main__':
    main()
