"""Gera editor/assets.js: a biblioteca do Animador com todos os personagens e cenários do jogo,
já desmontados em peças (PNG), com pivôs, pais, física e animações prontas.

Uso: python3 tools/editor_assets.py

Fontes: game/assets/rig.json + atlas.png (Nyx, Sala, Clarise, Camila...), robos.json + robos/*.png,
nyx_back.png (+ .json), toy.png. Rode de novo sempre que a arte do jogo mudar.
"""
import base64
import io
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'game' / 'assets'
OUT = ROOT / 'editor' / 'assets.js'

ATLAS = Image.open(A / 'atlas.png').convert('RGBA')
RIG = json.loads((A / 'rig.json').read_text())
W, H = RIG['world']
OX, OY = W / 2, 366  # origem do personagem: entre os pés

FIRM = {'glute_l': 0.35, 'glute_r': 0.35, 'chest': 0.45, 'thigh_l': 0.6, 'thigh_r': 0.6, 'hair': 0.15}


def png(img):
    b = io.BytesIO()
    img.save(b, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()


def crop(u, v, w, h):
    return ATLAS.crop((int(u), int(v), int(u + w), int(v + h)))


def k(t, **c):
    d = {'t': round(t, 3)}
    d.update(c)
    return d


def wave(t0, dur, n, field, a, b, e='ease', **rest):
    """n idas e voltas entre a e b no campo `field`."""
    out = []
    for i in range(n * 2 + 1):
        d = {field: a if i % 2 == 0 else b}
        d.update(rest)
        out.append(k(t0 + dur * i / (n * 2), e=e, **d))
    return out


def rig_char(cid, name, group, parts, extra_imgs=None, hide=()):
    assets, out = {}, []
    for p in parts:
        aid = f'{cid}_{p["name"]}'
        assets[aid] = png(crop(p['u'], p['v'], p['w'], p['h']))
        imgs = [aid]
        for j, sp in enumerate((extra_imgs or {}).get(p['name'], [])):
            a2 = f'{aid}_{j + 1}'
            assets[a2] = png(crop(sp['u'], sp['v'], p['w'], p['h']))
            imgs.append(a2)
        bumps, sway = [], 0
        for w in p.get('warps', []):
            if w.get('kind') == 'sway':
                sway = 1
                continue
            if w.get('axis') == 'x':  # cabelo na imagem única: só balança de lado
                sway = 0.6
                continue
            bumps.append({'cx': round(w['cx'] - p['x'], 2), 'cy': round(w['cy'] - p['y'], 2), 'rx': w['rx'], 'ry': w['ry'],
                          'a': 0, 'f': FIRM.get(w['key'], 0.4), 'm': 1, 'name': w['key']})
        out.append({'id': p['name'], 'name': p['name'], 'imgs': imgs, 'x': round(p['x'] - OX, 2), 'y': round(p['y'] - OY, 2),
                    'w': p['w'], 'h': p['h'], 'px': round(p['pivot'][0] - p['x'], 2), 'py': round(p['pivot'][1] - p['y'], 2),
                    'parent': p['parent'], 'z': p['z'], 'vis': p['name'] not in hide, 'grid': p['grid'], 'sway': sway,
                    'bumps': [{kk: vv for kk, vv in b.items() if kk != 'name'} for b in bumps]})
    return {'id': cid, 'name': name, 'group': group, 'assets': assets, 'parts': out, 'clips': []}


def image_char(cid, name, group, img, height, cfg=None):
    """Personagem de uma imagem só (robôs, Nyx deitada...): a física vem dos 'bumps' do cfg (0..1)."""
    img = img.convert('RGBA')
    k_ = height / img.height
    w, h = round(img.width * k_), round(height)
    aid = cid + '_img'
    bumps = []
    for b in (cfg or {}).get('bumps', []):
        bumps.append({'cx': round(b['x'] * w, 1), 'cy': round(b['y'] * h, 1), 'rx': round(b['rx'] * w, 1), 'ry': round(b['ry'] * h, 1),
                      'a': b.get('a', 0), 'f': 0.35, 'm': 1})
    part = {'id': 'corpo', 'name': 'corpo', 'imgs': [aid], 'x': -w / 2, 'y': -h, 'w': w, 'h': h, 'px': w / 2, 'py': h,
            'parent': None, 'z': 0, 'vis': True, 'grid': [8, 8], 'sway': 0, 'bumps': bumps}
    return {'id': cid, 'name': name, 'group': group, 'assets': {aid: png(img)}, 'parts': [part], 'clips': []}


def clip(c, name, dur, tracks, loop=True, ev=()):
    c['clips'].append({'name': name, 'dur': dur, 'loop': loop, 'tracks': tracks, 'ev': [{'t': t, 's': s} for t, s in ev]})


def view(name):
    return RIG['views'][name]['parts']


def main():
    lib = []
    sp = RIG['sprites']

    # ---------- Nyx de frente (tela principal) ----------
    head = next(p for p in RIG['parts'] if p['name'] == 'head')
    nyx = rig_char('nyx', 'Nyx (frente)', 'Nyx', RIG['parts'], {'head': [sp['head_blink']]})
    clip(nyx, 'Respirar', 2.4, {
        'body': [k(0, sy=1), k(1.2, sy=1.012), k(2.4, sy=1)],
        'head': [k(0, r=0), k(1.2, r=2), k(2.4, r=0)],
        'arm_l': [k(0, r=0), k(1.2, r=-2), k(2.4, r=0)], 'arm_r': [k(0, r=0), k(1.2, r=2), k(2.4, r=0)]})
    clip(nyx, 'Piscar', 3, {'head': [k(0, f=0, e='step'), k(2.7, f=1, e='step'), k(2.85, f=0, e='step')]})
    clip(nyx, 'Acenar', 1.6, {'arm_r': wave(0, 1.6, 2, 'r', -10, -55), 'head': [k(0, r=0), k(0.8, r=-6), k(1.6, r=0)]})
    clip(nyx, 'Pular', 1.0, {'_root': [k(0, y=0, sy=1), k(0.12, y=0, sy=0.9, e='out'), k(0.4, y=-40, sy=1.05, e='in'),
                                       k(0.7, y=0, sy=1.04), k(0.8, y=0, sy=0.92), k(1.0, y=0, sy=1)]}, ev=[(0.7, 'thump')])
    clip(nyx, 'Rebolar', 1.2, {'_root': wave(0, 1.2, 1, 'r', -3, 3), 'body': wave(0, 1.2, 1, 'x', -4, 4)})
    lib.append(nyx)

    # ---------- Nyx sentada (Sala) ----------
    sala = rig_char('sala', 'Nyx sentada (Sala)', 'Nyx', view('sit'))
    clip(sala, 'Quicar', 0.7, {'_root': [k(0, y=0, sy=1), k(0.25, y=-28, sy=1.03, e='in'), k(0.5, y=0, sy=0.93), k(0.7, y=0, sy=1)]},
         ev=[(0.5, 'thump')])
    clip(sala, 'Rebolar', 1.0, {'s_torso': wave(0, 1.0, 1, 'r', -6, 6), 's_head': wave(0, 1.0, 1, 'r', 4, -4)})
    clip(sala, 'Levantar', 1.6, {'s_torso': [k(0, y=0), k(0.8, y=-40), k(1.6, y=0)],
                                 's_thighB': [k(0, r=0), k(0.8, r=-20), k(1.6, r=0)], 's_thighF': [k(0, r=0), k(0.8, r=-15), k(1.6, r=0)]}, loop=False)
    lib.append(sala)

    # ---------- Nyx engatinhando (Trincheira) ----------
    cr = rig_char('crawl', 'Nyx engatinhando', 'Nyx', view('crawl_c'))
    clip(cr, 'Engatinhar', 0.9, {'c_legF': wave(0, 0.9, 1, 'r', -8, 8), 'c_legB': wave(0, 0.9, 1, 'r', 8, -8),
                                'c_armF': wave(0, 0.9, 1, 'r', 10, -10), 'c_armB': wave(0, 0.9, 1, 'r', -10, 10),
                                'c_torso': wave(0, 0.9, 2, 'y', 0, -3)})
    lib.append(cr)

    # ---------- Nyx de costas e outras vistas (imagem única com física) ----------
    for vn, nm in [('back', 'Nyx de costas'), ('back_hit', 'Nyx tomando dano'), ('celebrate', 'Nyx comemorando'),
                   ('fallen', 'Nyx caída'), ('sleep_b1', 'Nyx dormindo 1'), ('sleep_b2', 'Nyx dormindo 2'), ('sleep_b3', 'Nyx dormindo 3')]:
        c = rig_char('v_' + vn, nm, 'Nyx', view(vn))
        if vn == 'back':
            clip(c, 'Twerk', 0.5, {'_root': [k(0, y=0, r=-2), k(0.25, y=-6, r=2), k(0.5, y=0, r=-2)]}, ev=[(0.25, 'slap')])
            clip(c, 'Rebolar', 1.2, {'_root': wave(0, 1.2, 1, 'r', -4, 4)})
        lib.append(c)
    nb = json.loads((A / 'nyx_back.json').read_text())
    fam = image_char('nyx_deitada', 'Nyx deitada (Fuckable Ass)', 'Nyx', Image.open(A / 'nyx_back.png'), 300, nb)
    clip(fam, 'Pounding', 0.6, {'_root': [k(0, y=0, sy=1), k(0.12, y=-5, sy=0.96, e='out'), k(0.6, y=0, sy=1)]}, ev=[(0.1, 'slap')])
    clip(fam, 'Twerk', 0.45, {'_root': [k(0, y=0, r=-1.5), k(0.22, y=-8, r=1.5), k(0.45, y=0, r=-1.5)]})
    lib.append(fam)

    # ---------- Clarise e Camila ----------
    cl = rig_char('clarise', 'Clarise (em pé)', 'Clarise', view('clarise_pe'))
    clip(cl, 'Respirar', 2.4, {'k_torso': [k(0, sy=1), k(1.2, sy=1.015), k(2.4, sy=1)], 'k_head': [k(0, r=0), k(1.2, r=3), k(2.4, r=0)]})
    clip(cl, 'Acenar', 1.6, {'k_armL': wave(0, 1.6, 2, 'r', 0, 25)})
    clip(cl, 'Rebolar', 1.0, {'k_hip': wave(0, 1.0, 1, 'r', -5, 5), 'k_torso': wave(0, 1.0, 1, 'r', 4, -4)})
    clip(cl, 'Esfregar louça', 0.6, {'k_armL': wave(0, 0.6, 1, 'r', -6, 10), 'k_hip': wave(0, 0.6, 1, 'x', -2, 2)})
    lib.append(cl)
    lib.append(rig_char('clarise_pia', 'Clarise na pia', 'Clarise', view('clarise')))
    cm = rig_char('camila', 'Camila (em pé)', 'Camila', view('camila_pe'))
    clip(cm, 'Respirar', 2.4, {'m_torso': [k(0, sy=1), k(1.2, sy=1.015), k(2.4, sy=1)], 'm_head': [k(0, r=0), k(1.2, r=-3), k(2.4, r=0)]})
    clip(cm, 'Rebolar', 1.0, {'m_hip': wave(0, 1.0, 1, 'r', -5, 5), 'm_torso': wave(0, 1.0, 1, 'r', 4, -4)})
    clip(cm, 'Acenar', 1.6, {'m_armR': wave(0, 1.6, 2, 'r', 0, -30)})
    lib.append(cm)
    lib.append(rig_char('camila_mina', 'Camila na mina', 'Camila', view('camila_mina')))
    lib.append(rig_char('camila_cortina', 'Camila na cortina', 'Camila', view('camila_cortina')))

    # ---------- Robôs da Casa Mágica ----------
    data_js = (ROOT / 'game' / 'data.js').read_text()
    import re
    names = dict(re.findall(r"id: '(r\d\d)', name: '([^']+)'", data_js))
    for rid, cfg in json.loads((A / 'robos.json').read_text()).items():
        r = image_char('robo_' + rid, names.get(rid, rid), 'Robôs', Image.open(A / 'robos' / f'robo{rid[1:]}.png'), 300, cfg)
        clip(r, 'Twerk', 0.5, {'_root': [k(0, y=0, r=-2), k(0.25, y=-7, r=2), k(0.5, y=0, r=-2)]})
        clip(r, 'Pounding', 0.6, {'_root': [k(0, y=0, sy=1), k(0.12, y=-5, sy=0.96, e='out'), k(0.6, y=0, sy=1)]}, ev=[(0.1, 'slap')])
        lib.append(r)

    # ---------- Objetos ----------
    toy = image_char('brinquedo', 'Brinquedo rosa', 'Objetos', Image.open(A / 'toy.png'), 90)
    lib.append(toy)
    mon = rig_char('monstro', 'Monstro', 'Objetos', [{'name': 'monstro', 'parent': None, 'z': 0, 'x': OX - 100, 'y': OY - 136,
                   'w': 200, 'h': 136, 'u': sp['monster']['u'], 'v': sp['monster']['v'], 'grid': [2, 2], 'pivot': [OX, OY]}])
    clip(mon, 'Andar', 0.8, {'_root': [k(0, y=0), k(0.4, y=-6), k(0.8, y=0)]})
    lib.append(mon)
    for key, nm in [('boyfriend', 'Namorado'), ('boyfriend_sit', 'Namorado sentado')]:
        s = sp.get(key)
        if s and 'w' in s:
            lib.append(rig_char('bf_' + key, nm, 'Objetos', [{'name': key, 'parent': None, 'z': 0, 'x': OX - s['w'] / 2, 'y': OY - s['h'],
                                 'w': s['w'], 'h': s['h'], 'u': s['u'], 'v': s['v'], 'grid': [2, 2], 'pivot': [OX, OY]}]))

    # ---------- Cenários ----------
    bgs = []
    for key, nm in [('m_mine_bg', 'Mina'), ('m_curtain_bg', 'Casa da Camila (cortina)'), ('clarise_wall', 'Cozinha da Clarise')]:
        s = sp[key]
        bgs.append({'id': 'bg_' + key, 'name': nm, 'data': png(crop(s['u'], s['v'], s['w'], s['h']))})

    # cenários desenhados pelo jogo (fotografados por tools/capture_bgs.js, sem a personagem)
    NOMES = {'quarto': 'Quarto', 'quarto_noite': 'Quarto à noite', 'banheiro': 'Banheiro', 'sala': 'Sala (sofá)', 'corrida': 'Corrida',
             'esconde': 'Quarto escuro (monstro)', 'trincheira': 'Trincheira', 'mapa': 'Mapa', 'casa_clarise': 'Casa da Clarise', 'mina': 'Mina (entrada)'}
    for f in sorted((ROOT / 'art' / 'bgs').glob('*.png')):
        im = Image.open(f).convert('RGB')
        kk = 720 / max(im.size)
        im = im.resize((round(im.width * kk), round(im.height * kk)), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, 'JPEG', quality=86)
        bgs.append({'id': 'bg_' + f.stem, 'name': NOMES.get(f.stem, f.stem), 'data': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()})

    # imagens soltas do jogo (ícones, objetos, sprites) para efeitos, peças e fundos
    imgs = []
    icons = Image.open(A / 'icons.png').convert('RGBA')
    ICN = ['comer', 'banho', 'dormir', 'virar', 'amor', 'sala', 'jogos', 'mapa', 'mão', 'espada', 'explosão', 'bomba', 'gema']
    for i, n in enumerate(ICN):
        imgs.append({'id': 'im_ico_' + str(i), 'name': 'Ícone ' + n, 'data': png(icons.crop((i * 64, 0, i * 64 + 64, 64)))})
    for key, n in [('blush', 'Rubor'), ('sleep', 'Nyx dormindo (sprite)'), ('monster', 'Monstro'), ('boyfriend', 'Namorado'), ('boyfriend_sit', 'Namorado sentado'), ('m_mine_rim', 'Borda da mina')]:
        s2 = sp.get(key)
        if s2 and 'w' in s2:
            imgs.append({'id': 'im_' + key, 'name': n, 'data': png(crop(s2['u'], s2['v'], s2['w'], s2['h']))})
    imgs.append({'id': 'im_toy', 'name': 'Brinquedo rosa', 'data': png(Image.open(A / 'toy.png'))})
    imgs.append({'id': 'im_nyx_back', 'name': 'Nyx deitada', 'data': png(Image.open(A / 'nyx_back.png'))})

    js = '/* gerado por tools/editor_assets.py: não edite à mão */\nwindow.MOA_LIB = ' + json.dumps({'chars': lib, 'bgs': bgs, 'imgs': imgs}, separators=(',', ':')).replace('<', '\\u003c') + ';\n'
    OUT.write_text(js)
    print(OUT, round(len(js) / 1e6, 2), 'MB,', len(lib), 'personagens,', len(bgs), 'cenários')


if __name__ == '__main__':
    main()
