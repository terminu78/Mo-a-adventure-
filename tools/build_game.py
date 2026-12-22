"""Empacota o jogo num único HTML (funciona offline, abrindo direto no celular).

Uso: python3 tools/build_game.py   ->  game/dist/moa.html

Segurança: a CSP do arquivo final só permite os scripts/estilos embutidos que têm
exatamente o hash calculado aqui (nada externo, sem rede: connect-src 'none').
"""
import base64
import hashlib
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'game'


def sha(text):
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode()).digest()).decode() + "'"


def main():
    html = (ROOT / 'index.html').read_text()
    css = (ROOT / 'style.css').read_text()
    data_js = (ROOT / 'data.js').read_text()
    main_js = (ROOT / 'main.js').read_text()
    lab_js = (ROOT / 'lab.js').read_text()
    partner_js = (ROOT / 'partner.js').read_text()
    anim_js = (ROOT / 'moa_anim.js').read_text()
    scenes_js = (ROOT / 'scenes.js').read_text()
    robos_cfg = json.loads((ROOT / 'assets' / 'robos.json').read_text())
    robos = {'cfg': robos_cfg, 'urls': {
        rid: 'data:image/png;base64,' + base64.b64encode((ROOT / 'assets' / 'robos' / f'robo{rid[1:]}.png').read_bytes()).decode()
        for rid in robos_cfg}}
    b64 = lambda f: 'data:image/png;base64,' + base64.b64encode((ROOT / 'assets' / f).read_bytes()).decode()
    nyx_back = {'cfg': json.loads((ROOT / 'assets' / 'nyx_back.json').read_text()), 'url': b64('nyx_back.png')}
    rig = json.loads((ROOT / 'assets' / 'rig.json').read_text())
    atlas = base64.b64encode((ROOT / 'assets' / 'atlas.png').read_bytes()).decode()
    # Dados viram JSON (sem </script> possível dentro: '<' é escapado)
    assets = json.dumps({'rig': rig, 'atlasUrl': 'data:image/png;base64,' + atlas, 'robos': robos, 'nyxBack': nyx_back, 'iconsUrl': b64('icons.png'), 'toyUrl': b64('toy.png')}).replace('<', '\\u003c')
    assets_js = 'window.MOA_ASSETS=' + assets + ';'

    scripts = [assets_js, data_js, partner_js, anim_js, scenes_js, lab_js, main_js]
    csp = ("default-src 'none'; img-src data:; style-src " + sha(css) + "; script-src "
           + ' '.join(sha(s) for s in scripts)
           + "; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")

    html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>',
                  lambda m: f'<meta http-equiv="Content-Security-Policy" content="{csp}">', html)
    html = html.replace('<link rel="stylesheet" href="style.css">', lambda_style(css))
    html = html.replace('<script src="data.js"></script>\n<script src="partner.js"></script>\n<script src="moa_anim.js"></script>\n<script src="scenes.js"></script>\n<script src="lab.js"></script>\n<script src="main.js"></script>',
                        ''.join(f'<script>{s}</script>\n' for s in scripts))
    assert 'src="main.js"' not in html and 'href="style.css"' not in html
    out = ROOT / 'dist'
    out.mkdir(exist_ok=True)
    (out / 'moa.html').write_text(html)
    print('ok', out / 'moa.html', f'{len(html) / 1024:.0f} KB')

    # itch.io: zip com index.html na raiz (enviar como "HTML", marcar "This file will be played in the browser")
    with zipfile.ZipFile(out / 'moa_itch.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        info = zipfile.ZipInfo('index.html', date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, html)
    print('ok', out / 'moa_itch.zip')

    # Versão para abrir por link (página do claude.ai): a plataforma já aplica a própria CSP,
    # então a nossa (com hashes) sai para não bloquear o runtime dela.
    art = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n?', '', html)
    art = art.replace('<title>Moa Adventure</title>', '<title>Moa Adventure</title>\n<meta name="claude:search" content="'
                      'Jogo 18+ de companheira virtual em pixel art, estilo virtual pet. Toque na personagem animada com '
                      'física, alimente, dê banho e coloque para dormir. Tela vertical com barras de necessidades.">')
    (out / 'moa_artifact.html').write_text(art)
    print('ok', out / 'moa_artifact.html')


def lambda_style(css):
    return f'<style>{css}</style>'


if __name__ == '__main__':
    main()
