"""Empacota o Animador num único HTML offline: game/dist/animador.html

Uso: python3 tools/editor_assets.py && python3 tools/build_editor.py

Segurança: CSP só com os hashes dos scripts/estilo embutidos; sem rede (connect-src 'none'),
imagens só data:/blob:, vídeo exportado só blob:.
"""
import base64
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ED = ROOT / 'editor'


def sha(text):
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode()).digest()).decode() + "'"


def main():
    html = (ED / 'animador.html').read_text()
    css = (ED / 'animador.css').read_text()
    scripts = [(ROOT / 'game' / 'moa_anim.js').read_text(), (ROOT / 'game' / 'partner.js').read_text(),
               (ED / 'assets.js').read_text(), (ED / 'animador.js').read_text()]
    for s in scripts:
        assert '</script' not in s.lower(), 'script com </script>'
    html = html.replace('<link rel="stylesheet" href="animador.css">', '<style>' + css + '</style>')
    tags = ['<script src="../game/moa_anim.js"></script>', '<script src="../game/partner.js"></script>',
            '<script src="assets.js"></script>', '<script src="animador.js"></script>']
    for t, s in zip(tags, scripts):
        assert t in html, t
        html = html.replace(t, '<script>' + s + '</script>', 1)
    csp = ("default-src 'none'; img-src data: blob:; media-src blob:; style-src " + sha(css) + "; script-src "
           + ' '.join(sha(s) for s in scripts) + "; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="' + csp + '">', 1)
    out = ROOT / 'game' / 'dist' / 'animador.html'
    out.write_text(html)
    print(out, round(len(html) / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
