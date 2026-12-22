// Fotografa os cenários do jogo (desenhados por código/CSS) sem a personagem, para a biblioteca do Animador.
// Uso: python3 tools/build_game.py && node tools/capture_bgs.js   -> art/bgs/*.png
const { chromium } = require('playwright');
const path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'art/bgs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 450, height: 800 }, deviceScaleFactor: 2 });
  p.setDefaultTimeout(5000);
  await p.goto('file://' + path.join(ROOT, 'game/dist/moa.html')); await p.waitForTimeout(500);
  if (await p.isVisible('#gate-yes')) await p.click('#gate-yes');
  const HIDE = '#gl,#fx,#pback,#zoombox,#bubble,#panel,#gamehud,#salabar,#clarbar,#tray,#toast,#curtain,#fade';
  const hide = (sel, on) => p.evaluate(([s, o]) => document.querySelectorAll(s).forEach((e) => { e.style.visibility = o ? 'hidden' : ''; }), [sel, on]);
  const shot = async (name, sel = '#stage') => {
    await hide(HIDE, true);
    await p.locator(sel).screenshot({ path: path.join(OUT, name + '.png') });
    await hide(HIDE, false);
    console.log('ok', name);
  };
  const panelBtn = (t) => p.locator('#panel button', { hasText: t }).first().click();
  const closePanels = async () => { for (let k = 0; k < 5 && await p.isVisible('#panel'); k++) { await p.locator('#panel button').last().click(); await p.waitForTimeout(150); } };
  try {
    await shot('quarto');
    await p.evaluate(() => document.querySelector('#stage').classList.add('night')); await shot('quarto_noite');
    await p.evaluate(() => document.querySelector('#stage').classList.remove('night'));
    await p.click('[data-act="bath"]'); await p.waitForTimeout(400); await shot('banheiro'); await p.click('[data-act="bath"]'); await p.waitForTimeout(300);
    await p.click('[data-act="sala"]'); await p.waitForTimeout(600); await shot('sala'); await p.click('[data-act="sala"]'); await p.waitForTimeout(300);
    for (const [g, n] of [['Corrida', 'corrida'], ['estrelas', 'estrelas'], ['Ritmo', 'ritmo'], ['Trincheira', 'trincheira'], ['Esconde', 'esconde']]) {
      await p.click('[data-act="games"]'); await p.waitForTimeout(200); await panelBtn(g); await p.waitForTimeout(900);
      await closePanels(); await p.waitForTimeout(300);
      await shot(n); await p.click('#gquit').catch(() => {}); await p.waitForTimeout(300); await closePanels();
    }
    await p.click('[data-act="map"]'); await p.waitForTimeout(300);
    await hide('#map .place,#map h2', true); await shot('mapa', '#map'); await hide('#map .place,#map h2', false);
    await p.click('[data-place="clarise"]'); await p.waitForTimeout(1500); await shot('casa_clarise'); await closePanels();
    await p.click('[data-act="map"]'); await p.click('[data-place="mine"]'); await p.waitForTimeout(1500); await shot('mina'); await closePanels();
    await p.click('[data-act="map"]').catch(() => {}); await p.waitForTimeout(200);
    if (await p.isVisible('#map')) { await p.click('[data-place="lab"]'); await p.waitForTimeout(600);
      await hide('#labhub,#labtop,#labbubble,#labgl,#labfx', true); await shot('casa_magica', '#lab'); }
  } catch (e) { console.log('ERR', e.message.split('\n')[0]); }
  await b.close();
})();
