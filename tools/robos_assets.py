"""Robôs da Casa Mágica: art/source/robos/roboNN.png + mascaras/roboNN.png -> game/assets/robos/.

Uso: python3 tools/robos_assets.py

Saídas:
  game/assets/robos/roboNN.png  384x384 RGBA, fundo recortado, paleta reduzida (arquivo leve)
  game/assets/robos.json        regiões padrão de cada robô (coordenadas 0..1 da imagem)
      poly   área que fica colorida (bunda e pernas); o resto vira silhueta quando o contorno está ligado
      bumps  glúteos com física: centro, raios e ângulo (graus) do eixo de balanço
      head   ponto do rosto (beijo); slot = entrada da bateria
O jogador pode corrigir tudo no modo manual (o ajuste fica salvo no aparelho).
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'art' / 'source' / 'robos'
OUT = ROOT / 'game' / 'assets' / 'robos'
SIZE = 384
SRC_SIZE = 768

# coordenadas na imagem original 768x768; glúteo = (cx, cy, rx, ry, ângulo)
R = {
    '01': dict(poly=[(300, 120), (768, 100), (768, 768), (230, 768), (250, 560)],
               g=[(370, 320, 100, 160, 0), (570, 300, 130, 150, 0)], head=(100, 130), slot=(650, 230)),
    '02': dict(poly=[(150, 366), (720, 250), (768, 250), (768, 768), (150, 768)],
               g=[(520, 440, 120, 115, -10), (650, 410, 80, 105, -10)], head=(330, 60), slot=(610, 350)),
    '03': dict(poly=[(560, 120), (768, 120), (768, 768), (200, 768), (260, 560), (420, 420)],
               g=[(560, 350, 95, 110, -15), (690, 320, 70, 110, -15)], head=(180, 60), slot=(620, 260)),
    '04': dict(poly=[(130, 350), (300, 325), (700, 285), (768, 280), (768, 768), (130, 768), (100, 500)],
               g=[(320, 470, 150, 140, 0), (590, 460, 150, 140, 0)], head=(230, 130), slot=(680, 380)),
    '05': dict(poly=[(330, 240), (768, 200), (768, 768), (250, 768), (260, 560), (330, 430)],
               g=[(450, 470, 150, 165, 10), (600, 400, 140, 170, 10)], head=(200, 90), slot=(680, 300)),
    '06': dict(poly=[(330, 180), (380, 120), (768, 100), (768, 768), (200, 768), (230, 450), (280, 280)],
               g=[(420, 360, 120, 180, 0), (580, 330, 110, 180, 0)], head=(120, 130), slot=(640, 200)),
    '07': dict(poly=[(150, 290), (300, 250), (700, 250), (768, 270), (768, 768), (40, 768), (60, 560), (130, 400)],
               g=[(260, 450, 200, 190, 0), (580, 430, 180, 190, 0)], head=(220, 60), slot=(700, 330)),
    '08': dict(poly=[(160, 420), (300, 330), (480, 290), (768, 250), (768, 768), (80, 768)],
               g=[(330, 470, 210, 170, 0), (630, 430, 140, 170, 0)], head=(330, 120), slot=(700, 350)),
    '09': dict(poly=[(330, 200), (768, 180), (768, 768), (220, 768), (250, 500), (320, 400)],
               g=[(420, 370, 150, 150, 0), (640, 340, 130, 150, 0)], head=(160, 120), slot=(700, 260)),
    '10': dict(poly=[(160, 300), (330, 240), (768, 200), (768, 768), (160, 768)],
               g=[(360, 480, 170, 220, 0), (600, 430, 160, 220, 0)], head=(240, 80), slot=(680, 300)),
    '11': dict(poly=[(0, 100), (520, 100), (470, 350), (500, 768), (0, 768)],
               g=[(150, 270, 130, 130, 0), (340, 270, 140, 140, 0)], head=(650, 130), slot=(100, 200)),
    '12': dict(poly=[(200, 470), (300, 430), (560, 420), (768, 380), (768, 768), (200, 768)],
               g=[(420, 610, 150, 160, 0), (640, 580, 130, 160, 0)], head=(290, 110), slot=(700, 500)),
}


def norm(v):
    return round(v / SRC_SIZE, 4)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cfg = {}
    for n, c in R.items():
        rgb = Image.open(SRC / f'robo{n}.png').convert('RGB')
        m = Image.open(SRC / 'mascaras' / f'robo{n}.png').convert('L')
        rgba = rgb.copy()
        rgba.putalpha(m)
        small = rgba.resize((SIZE, SIZE), Image.BOX)
        a = np.asarray(small).copy()
        a[..., 3] = np.where(a[..., 3] >= 128, 255, 0)  # alfa duro = pixel art nítida
        a[a[..., 3] == 0, :3] = 0
        small = Image.fromarray(a)
        q = small.quantize(colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        q.save(OUT / f'robo{n}.png', optimize=True)
        cfg['r' + n] = dict(
            poly=[[norm(x), norm(y)] for x, y in c['poly']],
            bumps=[dict(x=norm(x), y=norm(y), rx=norm(rx), ry=norm(ry), a=ang) for x, y, rx, ry, ang in c['g']],
            head=[norm(c['head'][0]), norm(c['head'][1])],
            slot=[norm(c['slot'][0]), norm(c['slot'][1])])
        print(n, (OUT / f'robo{n}.png').stat().st_size // 1024, 'KB')
    (ROOT / 'game' / 'assets' / 'robos.json').write_text(json.dumps(cfg, separators=(',', ':')))


if __name__ == '__main__':
    main()
