"""Robôs compráveis: cada pose é uma imagem quadrada (com o próprio cenário, como um "holograma").

A malha deforma só nas elipses dos glúteos/peito (física), o resto fica parado.
Coordenadas em pixels da imagem original (768x768).
"""
# arquivo, glúteos [(cx, cy, rx, ry), ...], peito opcional, cabeça (x0, y0, x1, y1)
POSES = {
    "rb_ametista": dict(src="r01.png", glutes=[(330, 470, 150, 140), (530, 470, 140, 140)], head=(190, 0, 380, 190)),
    "rb_prata": dict(src="r02.png", glutes=[(420, 360, 110, 110), (590, 340, 110, 110)], head=(110, 10, 320, 210)),
    "rb_neon": dict(src="r03.png", glutes=[(340, 430, 130, 120), (540, 400, 140, 130)], head=(100, 20, 300, 200)),
    "rb_lilas": dict(src="r04.png", glutes=[(140, 430, 110, 100), (310, 380, 100, 100)], chest=(570, 400, 70, 60), head=(420, 60, 640, 260)),
    "rb_jade": dict(src="r08.png", glutes=[(185, 390, 130, 120), (380, 360, 140, 120)], head=(470, 20, 640, 220)),
    "rb_esm1": dict(src="r05.png", glutes=[(470, 330, 110, 110), (640, 310, 100, 110)], head=(160, 100, 330, 280)),
    "rb_esm2": dict(src="r06.png", glutes=[(560, 320, 120, 100), (420, 440, 140, 120)], head=(70, 30, 270, 240)),
    "rb_esm3": dict(src="r07.png", glutes=[(380, 320, 150, 130), (595, 260, 120, 120)], head=(110, 20, 290, 210)),
    "rb_esm4": dict(src="r09.png", glutes=[(300, 500, 170, 150), (540, 470, 150, 150)], head=(230, 10, 420, 210)),
    "rb_esm5": dict(src="r10.png", glutes=[(470, 390, 140, 110), (620, 300, 90, 90)], head=(40, 30, 240, 220)),
    "rb_esm6": dict(src="r11.png", glutes=[(250, 260, 95, 95), (350, 230, 80, 85)], head=(390, 80, 570, 270)),
}
SIZE = 252  # largura do mundo do jogo: a imagem ocupa a largura toda


def build():
    """Devolve (imagens para o atlas, função que monta as vistas depois do empacotamento)."""
    from PIL import Image
    imgs, info = {}, {}
    for name, p in POSES.items():
        im = Image.open("art/source/robos/" + p["src"]).convert("RGB").resize((SIZE, SIZE), Image.BOX)
        # paleta reduzida (pixel art): menos cores = PNG bem menor no arquivo único
        im = im.quantize(40, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        imgs[name] = im.convert("RGBA")
        info[name] = p

    def views(pos, world_w, feet):
        out = {}
        k = SIZE / 768
        x0, y0 = (world_w - SIZE) / 2, feet - SIZE
        cv = lambda px, py: (round(x0 + px * k, 2), round(y0 + py * k, 2))
        for name, p in info.items():
            warps = []
            for i, (cx, cy, rx, ry) in enumerate(p["glutes"]):
                X, Y = cv(cx, cy)
                warps.append(dict(key="glute_l" if i == 0 else "glute_r", cx=X, cy=Y, rx=rx * k, ry=ry * k))
            if p.get("chest"):
                cx, cy, rx, ry = p["chest"]; X, Y = cv(cx, cy)
                warps.append(dict(key="chest", cx=X, cy=Y, rx=rx * k, ry=ry * k))
            hx0, hy0 = cv(p["head"][0], p["head"][1]); hx1, hy1 = cv(p["head"][2], p["head"][3])
            out[name] = dict(parts=[dict(name=name, z=0, parent=None, x=round(x0), y=round(y0), w=SIZE, h=SIZE,
                                         u=pos[name][0], v=pos[name][1], grid=[10, 10], warps=warps,
                                         pivot=[x0 + SIZE / 2, y0 + SIZE])],
                             head=[(hx0 + hx1) / 2, hy0], zones=dict(head=[hx0, hy0, hx1, hy1]))
        return out
    return imgs, views
