# Mo-a-adventure-
## Protótipo (namorada virtual / virtual pet) — 18+

- Jogar no celular: abra `game/dist/moa.html` (arquivo único, funciona offline).
- Código: `game/` (`main.js` motor WebGL + física, `data.js` falas e ajustes, `style.css`).
- Arte: `art/source/partes_v2.png` (folha de partes) → `python3 tools/build_rig.py art/source/partes_v2.png art/source/dormindo.png game/assets`
- Gerar o arquivo único: `python3 tools/build_game.py`
- Pose sentada (Sala): `tools/sit_rig.py` monta as peças de `art/source/sentada_partes.png` encaixadas sobre `art/source/sentada_ref.webp` (encaixe gerado por `python3 tools/fit_pose.py sit`); assets: `python3 tools/split_parts.py art/source/frente.webp art/source/frente_olhos_fechados.webp art/source/dormindo.png <pasta>` e copiar `atlas.png`/`rig.json` para `game/assets`.
- Pose de quatro (Trincheira): `tools/crawl_rig.py` monta `art/source/de_quatro_partes.png` sobre a silhueta `art/source/silhueta_quatro.png` (`python3 tools/fit_pose.py crawl` gera o `POSE`).
- Clarise (aba 🗺️ Mapa → 🏡 Clarise): `tools/clarise_rig.py` monta `art/source/clarise_partes.png` na silhueta da pose base (`art/source/silhueta_pe.png`, encaixe `python3 tools/fit_pose.py clarise`). A cena da pia sai de `art/source/clarise_parede.png` via `tools/clarise_assets.py`: só quadril/bunda/coxas ficam coloridos e com física, o resto é silhueta atrás da janela da cozinha. Minigame da louça: ela propõe o desafio, pode pedir calma (os tapas pausam), pontos compram upgrades (esponja, luvas, mão), tapa carregado pode dar crítico. Habilidades: 🍑 Bouncing ass (fôlego) desde o início; 🫂 Encoxada (lava mais rápido) e 💞 Humping (energia dela) só depois da primeira vitória, quando ela mesma pede. Ajustes em `D.clarise` (`game/data.js`).
