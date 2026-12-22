/* 🎬 Minhas cenas: toca no jogo as cenas feitas no Animador (arquivo .moa).
 * Cada animação da cena vira um botão de interação; toque = tapa, arrastar = puxar, segurar = apertar.
 * As cenas ficam guardadas neste aparelho (IndexedDB). Todo arquivo passa por MoaAnim.sanitize
 * (só números/ids/nomes simples e imagens data:image base64; nada vira HTML).
 */
'use strict';
window.MoaScenes = function MoaScenes(api) {
  const M = window.MoaAnim, MAX_FILE = 100e6;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const root = el('div'); root.id = 'scenes'; root.hidden = true;
  const top = el('div', 'sctop'), title = el('span', 'scname', '🎬 Minhas cenas'), exit = el('button', null, '✖'); exit.setAttribute('aria-label', 'Voltar');
  top.append(title, exit);
  const list = el('div', 'sclist'), view = el('div', 'scview'), bar = el('div', 'scbar');
  const file = el('input'); file.type = 'file'; file.accept = '.moa,.json,application/json'; file.hidden = true;
  root.append(top, list, view, bar, file);
  document.querySelector('#stage, main, body').append(root);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());

  /* ---- banco local ---- */
  let db = null;
  const open = () => db ? Promise.resolve(db) : new Promise((ok, bad) => {
    const r = indexedDB.open('moa-cenas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('scenes');
    r.onsuccess = () => { db = r.result; ok(db); }; r.onerror = () => bad(r.error);
  });
  const tx = (mode, fn) => open().then((d) => new Promise((ok, bad) => {
    const t = d.transaction('scenes', mode), req = fn(t.objectStore('scenes'));
    t.oncomplete = () => ok(req && req.result); t.onerror = () => bad(t.error);
  }));

  let P = null, cv = null, raf = 0, last = 0; const skBtns = [];
  async function showList() {
    stop(); view.hidden = true; bar.hidden = true; list.hidden = false; title.textContent = '🎬 Minhas cenas';
    list.textContent = '';
    list.append(el('p', 'schint', 'Crie cenas e personagens no Animador (animador.html), exporte o pacote .moa e importe aqui. Ficam só neste aparelho.'));
    const imp = el('button', 'good', '📥 Importar cena (.moa)'); imp.addEventListener('click', () => file.click()); list.append(imp);
    let all = [];
    try { all = await tx('readonly', (s) => s.getAll()); } catch (e) { list.append(el('p', 'schint', 'Este navegador não deixa guardar cenas.')); }
    if (!all.length) list.append(el('p', 'schint', 'Nenhuma cena ainda.'));
    for (const sc of all.sort((a, b) => b.at - a.at)) {
      const row = el('div', 'scrow');
      row.append(el('b', null, sc.name), el('small', null, (sc.size / 1e6).toFixed(1) + ' MB · ' + sc.clips + ' interações'));
      const play = el('button', 'good', '▶ Abrir'); play.addEventListener('click', () => playScene(sc.id));
      const del = el('button', null, '🗑'); del.setAttribute('aria-label', 'Apagar');
      del.addEventListener('click', async () => { if (confirm('Apagar a cena "' + sc.name + '"?')) { await tx('readwrite', (s) => s.delete(sc.id)); showList(); } });
      row.append(play, del); list.append(row);
    }
  }
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    if (f.size > MAX_FILE) return api.toast('Arquivo grande demais.');
    try {
      const proj = M.sanitize(JSON.parse(await f.text()));
      if (!proj.chars.length) throw new Error('cena sem personagens');
      const json = JSON.stringify(proj), id = M.newId('s');
      await tx('readwrite', (s) => s.put({ id, name: proj.name, size: json.length, clips: proj.clips.length, at: Date.now(), json }, id));
      api.toast('Cena importada: ' + proj.name); showList();
    } catch (e) { api.toast('Não deu para importar: ' + e.message); }
  });

  async function playScene(id) {
    const sc = await tx('readonly', (s) => s.get(id)); if (!sc) return;
    let proj; try { proj = M.sanitize(JSON.parse(sc.json)); } catch (e) { return api.toast('Cena estragada.'); }
    list.hidden = true; view.hidden = false; bar.hidden = false; title.textContent = proj.name;
    view.textContent = ''; cv = el('canvas'); const fx = el('canvas', 'scfx'); view.append(cv, fx);
    try { P = M.Player(cv, { fxCanvas: fx }); } catch (e) { api.toast('WebGL indisponível.'); return showList(); }
    await P.load(proj); P.resize(); P.fit(); P.playing = true;
    buildBar(proj); touch();
    last = performance.now(); raf = requestAnimationFrame(loop);
  }
  function buildBar(proj) {
    bar.textContent = ''; skBtns.length = 0;
    const acts = el('div', 'scacts');
    proj.clips.forEach((c, i) => {
      const b = el('button', i === P.clip ? 'on' : '', c.name);
      b.addEventListener('click', () => { P.clip = i; P.t = 0; P.playing = true; acts.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j === i)); });
      acts.append(b);
    });
    const cd = {};
    if (proj.skills.length) {
      const sk = el('div', 'scacts');
      for (const k of proj.skills) {
        const b = el('button', 'skill', k.icon + ' ' + k.name), bar2 = el('i'); b.append(bar2);
        b.addEventListener('click', () => { const now = performance.now() / 1000; if ((cd[k.id] || 0) > now) return; cd[k.id] = now + k.cd; P.useSkill(k); });
        sk.append(b); skBtns.push([b, bar2, k, cd]);
      }
      bar.append(acts); acts.after(sk);
    }
    const ctl = el('div', 'scctl');
    const mk = (label, min, max, step, val, fn) => { const l = el('label', null, label); const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = val; r.addEventListener('input', () => fn(+r.value)); l.append(r); return l; };
    const ph = proj.phys;
    ctl.append(mk('⏩', 0.25, 3, 0.05, 1, (v) => { P.speed = v; }), mk('🍑', 0, 1, 0.01, ph.firm == null ? 0.35 : ph.firm, (v) => { P.firm = v; }),
      mk('💥', 0, 5, 0.05, ph.force, (v) => { ph.force = v; }));
    // 🦴 simulador: arrastar membros/corpo, ragdoll, encaixe
    const sim = el('button', null, '🦴 Simular'), rag = el('button', null, '🪂 Ragdoll'), kick = el('button', null, '💥'), rst = el('button', null, '↺');
    rag.hidden = kick.hidden = rst.hidden = true; kick.setAttribute('aria-label', 'Empurrão'); rst.setAttribute('aria-label', 'Resetar');
    const syncSim = () => { sim.classList.toggle('on', P.simOn); rag.classList.toggle('on', proj.sim.ragdoll); rag.hidden = kick.hidden = rst.hidden = !P.simOn; };
    sim.addEventListener('click', () => { P.simOn = !P.simOn; P.simReset(); syncSim(); if (P.simOn) api.toast('Arraste braços, pernas e o corpo. Toque rápido = tapa.'); });
    rag.addEventListener('click', () => { proj.sim.ragdoll = !proj.sim.ragdoll; if (proj.sim.ragdoll) proj.sim.anchor = false; syncSim(); });
    kick.addEventListener('click', () => { for (const c of proj.chars) P.push(c.id, (Math.random() - 0.5) * 900, -700); P.playSound('thump'); });
    rst.addEventListener('click', () => P.simReset());
    if (proj.sim.attach.length) { P.simOn = true; } // cena com encaixe já começa simulando
    syncSim();
    ctl.append(sim, rag, kick, rst);
    const back = el('button', null, '↩ Lista'); back.addEventListener('click', showList); ctl.append(back);
    if (!acts.isConnected) bar.append(acts);
    bar.append(ctl);
  }
  function touch() {
    let d = null;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = P.hit(x, y);
      if (!h || (h.b < 0 && !P.simOn)) return;
      cv.setPointerCapture(e.pointerId);
      d = { h, x, y, t0: performance.now(), moved: false, sq: false };
      if (h.b >= 0) d.lp = setTimeout(() => { if (d && !d.moved) { P.squeeze(h, 0.35); d.sq = true; } }, 350);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!d) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (!d.moved && Math.hypot(x - d.x, y - d.y) > 6) { d.moved = true; if (P.simOn) { d.sim = true; P.grab(d.h, ...P.toStage(d.x, d.y)); } }
      if (d.sim) P.drag(...P.toStage(x, y));
      else if (d.moved) P.pull(d.h, (x - d.x) / P.view.s / d.h.char.s, (y - d.y) / P.view.s / d.h.char.s);
    });
    const up = () => {
      if (!d) return; clearTimeout(d.lp);
      if (d.sim) P.ungrab();
      else { if (!d.moved && !d.sq && performance.now() - d.t0 < 350) P.slap(d.h); P.release(d.h); }
      d = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  function loop(now) {
    if (!P) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const r = cv.getBoundingClientRect();
    if (Math.round(r.width * P.dpr) !== cv.width || Math.round(r.height * P.dpr) !== cv.height) { P.resize(); P.fit(); }
    P.update(dt); P.render();
    const sec = now / 1000;
    for (const [, i, k, cd] of skBtns) i.style.width = k.cd ? (100 * Math.max(0, (cd[k.id] || 0) - sec) / k.cd) + '%' : '0';
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    cancelAnimationFrame(raf);
    if (P) { const ext = P.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); P = null; }
  }
  exit.addEventListener('click', () => { if (P) return showList(); close(); });
  function close() { stop(); root.hidden = true; api.onExit(); }
  return { open() { root.hidden = false; showList(); }, get active() { return !root.hidden; } };
};
