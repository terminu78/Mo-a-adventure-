"""Robôs compráveis: cada pose é uma imagem quadrada (com o próprio cenário, como um "holograma").

A malha deforma só nas elipses dos glúteos/peito (física), o resto fica parado.
Coordenadas em pixels da imagem original (768x768).

Desempenho: as robôs NÃO entram no atlas principal. Cada pose vira um PNG pequeno
(paleta reduzida) e o jogo só decodifica/envia para a GPU a pose que está na tela.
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
    "rb_esm7": dict(src="r14.png", glutes=[(390, 300, 130, 120), (540, 250, 110, 110)], head=(180, 20, 330, 170)),
    "rb_esm8": dict(src="r15.png", glutes=[(270, 380, 90, 100), (360, 380, 90, 100)], head=(300, 60, 460, 200)),
    # de frente: física no peito e nas coxas
    "rb_rubi": dict(src="r12.png", warps=[("chest", 290, 290, 85, 75), ("chest", 410, 300, 80, 70),
                                         ("thigh_l", 330, 460, 75, 90), ("thigh_r", 510, 450, 80, 95)], head=(300, 20, 520, 200)),
    "rb_noturna": dict(src="r13.png", warps=[("chest", 330, 320, 80, 75), ("chest", 450, 320, 75, 75),
                                            ("thigh_l", 320, 500, 60, 60), ("thigh_r", 450, 500, 60, 60)], head=(270, 20, 520, 210)),
    "rb_onix": dict(src="r16.png", glutes=[(440, 410, 120, 110), (600, 380, 100, 110)], head=(180, 60, 400, 260)),
    "rb_ametrina": dict(src="r17.png", glutes=[(135, 455, 110, 110), (305, 420, 110, 100)], head=(420, 40, 620, 260)),
    "rb_uva": dict(src="r18.png", glutes=[(300, 330, 110, 110), (460, 330, 110, 110)], head=(290, 40, 450, 210)),
    "rb_porcelana": dict(src="r19.png", glutes=[(410, 450, 130, 120), (580, 430, 100, 110)], head=(180, 40, 360, 220)),
    "rb_cristal": dict(src="r20.png", glutes=[(330, 440, 140, 130), (560, 450, 140, 130)], head=(140, 20, 340, 230)),
    "rb_iris": dict(src="r21.png", glutes=[(420, 440, 140, 130), (600, 350, 120, 110)], head=(110, 100, 300, 280)),
    "rb_coral": dict(src="r22.png", glutes=[(380, 300, 140, 130), (570, 300, 110, 120)], head=(60, 30, 220, 220)),
    "rb_sombra": dict(src="r24.png", warps=[("chest", 320, 390, 80, 70), ("chest", 440, 390, 80, 70),
                                           ("thigh_l", 230, 620, 170, 120), ("thigh_r", 530, 620, 170, 120)], head=(290, 150, 520, 300)),
    "rb_sol1": dict(src="r25.png", glutes=[(300, 440, 100, 110)], warps=[("chest", 650, 460, 80, 70)], head=(540, 130, 720, 330)),
    # desmaiada: sem física de toque; tocar só ajuda ela a acordar
    "rb_sol2": dict(src="r26.png", ko=True, head=(200, 80, 420, 260)),
    "rb_lavanda": dict(src="r23.png", glutes=[(240, 470, 170, 150), (480, 460, 180, 150)], head=(210, 40, 400, 240)),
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

    def views(world_w, feet):
        out = {}
        k = SIZE / 768
        x0, y0 = (world_w - SIZE) / 2, feet - SIZE
        cv = lambda px, py: (round(x0 + px * k, 2), round(y0 + py * k, 2))
        for name, p in info.items():
            warps = []
            for k2, cx, cy, rx, ry in p.get("warps", []):  # peito/coxas (poses de frente)
                X, Y = cv(cx, cy)
                warps.append(dict(key=k2, cx=X, cy=Y, rx=rx * k, ry=ry * k))
            for i, (cx, cy, rx, ry) in enumerate(p.get("glutes", [])):
                X, Y = cv(cx, cy)
                warps.append(dict(key="glute_l" if i == 0 else "glute_r", cx=X, cy=Y, rx=rx * k, ry=ry * k))
            if p.get("chest"):
                cx, cy, rx, ry = p["chest"]; X, Y = cv(cx, cy)
                warps.append(dict(key="chest", cx=X, cy=Y, rx=rx * k, ry=ry * k))
            hx0, hy0 = cv(p["head"][0], p["head"][1]); hx1, hy1 = cv(p["head"][2], p["head"][3])
            out[name] = dict(parts=[dict(name=name, z=0, parent=None, x=round(x0), y=round(y0), w=SIZE, h=SIZE,
                                         u=0, v=0, grid=[10, 10], warps=warps,
                                         pivot=[x0 + SIZE / 2, y0 + SIZE])],
                             head=[(hx0 + hx1) / 2, hy0], zones=dict(head=[hx0, hy0, hx1, hy1]), tex=name, ko=bool(p.get("ko")))
        return out
    return imgs, views
