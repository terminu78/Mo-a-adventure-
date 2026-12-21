"""Empacota o jogo num único HTML (funciona offline, abrindo direto no celular).

Uso: python3 tools/build_game.py   ->  game/dist/moa.html

Segurança: a CSP do arquivo final só permite os scripts/estilos embutidos que têm
exatamente o hash calculado aqui (nada externo, sem rede: connect-src 'none').
"""
import base64
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'game'


def sha(text):
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode()).digest()).decode() + "'"


def main():
    html = (ROOT / 'index.html').read_text()
    css = (ROOT / 'style.css').read_text()
    data_js = (ROOT / 'data.js').read_text()
    main_js = (ROOT / 'main.js').read_text()
    rig = json.loads((ROOT / 'assets' / 'rig.json').read_text())
    atlas = base64.b64encode((ROOT / 'assets' / 'atlas.png').read_bytes()).decode()
    # Dados viram JSON (sem </script> possível dentro: '<' é escapado)
    assets = json.dumps({'rig': rig, 'atlasUrl': 'data:image/png;base64,' + atlas}).replace('<', '\\u003c')
    assets_js = 'window.MOA_ASSETS=' + assets + ';'

    scripts = [assets_js, data_js, main_js]
    csp = ("default-src 'none'; img-src data:; style-src " + sha(css) + "; script-src "
           + ' '.join(sha(s) for s in scripts)
           + "; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")

    html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>',
                  lambda m: f'<meta http-equiv="Content-Security-Policy" content="{csp}">', html)
    html = html.replace('<link rel="stylesheet" href="style.css">', lambda_style(css))
    html = html.replace('<script src="data.js"></script>\n<script src="main.js"></script>',
                        ''.join(f'<script>{s}</script>\n' for s in scripts))
    assert 'src="main.js"' not in html and 'href="style.css"' not in html
    out = ROOT / 'dist'
    out.mkdir(exist_ok=True)
    (out / 'moa.html').write_text(html)
    print('ok', out / 'moa.html', f'{len(html) / 1024:.0f} KB')


def lambda_style(css):
    return f'<style>{css}</style>'


if __name__ == '__main__':
    main()
