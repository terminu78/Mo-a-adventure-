"""Brinquedo rosa (Fuckable Ass e Sala): tira o fundo branco e reduz.

Entrada: art/source/brinquedo_rosa.webp. Saída: game/assets/toy.png (altura 192px, ponta para cima).
"""
import numpy as np
from PIL import Image
from scipy import ndimage


def main():
    im = Image.open('art/source/brinquedo_rosa.webp').convert('RGBA')
    a = np.array(im).astype(int)
    white = (a[..., :3].min(2) > 235) | (a[..., 3] < 20)
    lab, _ = ndimage.label(white)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(edge))
    out = a.copy(); out[..., 3] = np.where(bg, 0, 255)
    img = Image.fromarray(out.astype(np.uint8), 'RGBA')
    img = img.crop(img.getbbox())
    h = 192; img = img.resize((round(img.width * h / img.height), h), Image.LANCZOS)
    al = np.array(img)[..., 3]; arr = np.array(img); arr[..., 3] = np.where(al > 110, 255, 0)
    Image.fromarray(arr).save('game/assets/toy.png', optimize=True)
    print('toy', img.size)


if __name__ == '__main__':
    main()
