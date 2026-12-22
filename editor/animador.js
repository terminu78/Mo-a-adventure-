/* Moa Animador: monta personagens em peças, anima com poses-chave, edita a física e exporta.
 * Tudo local: nada vai para a internet. Projetos ficam no arquivo .moa que você salva
 * (e uma cópia de segurança automática no navegador, IndexedDB).
 */
'use strict';
(() => {
  const M = window.MoaAnim, LIB = window.MOA_LIB || { chars: [], bgs: [] };
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clamp = M.clamp, FPS = 24, MAX_IMG = 1024;
  const stage = $('#stage'), over = $('#overlay'), octx = over.getContext('2d'), keysCv = $('#keys'), kctx = keysCv.getContext('2d');

  let proj = M.newProject();
  const P = M.Player(stage, { fxCanvas: document.querySelector('#fxl') });
  const ED = { mode: 'rig', tool: 'move', sel: { char: null, part: null, bump: -1 }, dirty: false, tlDirty: true, lib: 'chars', fxSel: null, cd: {} };

  /* ===================== utilidades ===================== */
  function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, ms); }
  const curClip = () => proj.clips[P.clip] || proj.clips[0];
  const charById = (id) => proj.chars.find((c) => c.id === id);
  const selChar = () => charById(ED.sel.char);
  const selPart = () => { const c = selChar(); return c && ED.sel.part && ED.sel.part !== '_root' ? c.parts.find((q) => q.id === ED.sel.part) : null; };
  const trackKey = () => ED.sel.char && ED.sel.part ? ED.sel.char + '/' + ED.sel.part : null;
  const snapT = (t) => Math.round(t * FPS) / FPS;
  const linInv = (m) => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, 0, 0]; };
  const det = (m) => m[0] * m[3] - m[1] * m[2];
  function download(blob, name) {
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[^\w\- .()]/g, '_');
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // imagem enviada -> PNG limpo (tira metadados, limita o tamanho)
  function fileToPng(file) {
    return new Promise((ok, bad) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 30e6) return bad(new Error('Use PNG, JPG ou WEBP de até 30 MB.'));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, MAX_IMG / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
        const c = el('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url); ok({ data: c.toDataURL('image/png'), w, h, name: file.name.replace(/\.[^.]+$/, '') });
      };
      img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('Imagem inválida.')); };
      img.src = url;
    });
  }

  /* ===================== histórico (desfazer) ===================== */
  const H = { undo: [], redo: [] };
  const snap = () => JSON.stringify(proj, (k, v) => (k === 'assets' ? undefined : v));
  let lastSnap = null;
  function commit() {
    const s = snap(); if (s === lastSnap) return;
    if (lastSnap) { H.undo.push(lastSnap); if (H.undo.length > 80) H.undo.shift(); }
    H.redo.length = 0; lastSnap = s; ED.dirty = true; ED.tlDirty = true;
  }
  function restore(s) {
    const assets = proj.assets; proj = JSON.parse(s); proj.assets = assets; lastSnap = s;
    P.proj = proj; P.rebuild(); fixSel(); refresh();
  }
  function undo() { if (!H.undo.length) return; H.redo.push(snap()); restore(H.undo.pop()); }
  function redo() { if (!H.redo.length) return; H.undo.push(snap()); restore(H.redo.pop()); }
  function fixSel() {
    if (!charById(ED.sel.char)) ED.sel = { char: proj.chars[0] ? proj.chars[0].id : null, part: null, bump: -1 };
    else if (ED.sel.part && ED.sel.part !== '_root' && !selPart()) ED.sel.part = null;
    P.clip = clamp(P.clip, 0, proj.clips.length - 1);
  }

  /* ===================== armazenamento local (IndexedDB) ===================== */
  const DB = (() => {
    let db = null;
    const open = () => db ? Promise.resolve(db) : new Promise((ok, bad) => {
      const r = indexedDB.open('moa-animador', 2);
      r.onupgradeneeded = () => { for (const n of ['kv', 'chars', 'imgs']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
      r.onsuccess = () => { db = r.result; ok(db); }; r.onerror = () => bad(r.error);
    });
    const tx = (store, mode, fn) => open().then((d) => new Promise((ok, bad) => {
      const t = d.transaction(store, mode), s = t.objectStore(store), req = fn(s);
      t.oncomplete = () => ok(req && req.result); t.onerror = () => bad(t.error);
    }));
    return {
      get: (st, k) => tx(st, 'readonly', (s) => s.get(k)), put: (st, k, v) => tx(st, 'readwrite', (s) => s.put(v, k)),
      del: (st, k) => tx(st, 'readwrite', (s) => s.delete(k)), all: (st) => tx(st, 'readonly', (s) => s.getAll()),
    };
  })();
  setInterval(() => {
    if (!ED.dirty) return; ED.dirty = false;
    DB.put('kv', 'autosave', JSON.stringify(pruned())).catch(() => {});
  }, 5000);

  /* ===================== projeto ===================== */
  function pruned() { // tira imagens que ninguém usa
    const used = new Set(); if (proj.bg.asset) used.add(proj.bg.asset);
    for (const c of proj.chars) for (const q of c.parts) q.imgs.forEach((i) => used.add(i));
    for (const f of proj.fx) if (f.img) used.add(f.img);
    for (const so of proj.sounds) used.add(so.asset);
    const out = JSON.parse(JSON.stringify(proj, (k, v) => (k === 'assets' ? undefined : v)));
    out.assets = {}; for (const id of used) if (proj.assets[id]) out.assets[id] = proj.assets[id];
    out.v = M.VER; return out;
  }
  async function setProject(p, keepView) {
    proj = p; P.clip = 0; P.t = 0; ED.sel = { char: p.chars[0] ? p.chars[0].id : null, part: null, bump: -1 };
    await P.load(proj); P.resetPhysics(); if (!keepView) P.fit();
    H.undo.length = H.redo.length = 0; lastSnap = snap(); refresh();
  }
  function charBox(parts) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of parts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x + q.w); y1 = Math.max(y1, q.y + q.h); }
    return parts.length ? { x0, y0, x1, y1 } : { x0: -50, y0: -100, x1: 50, y1: 0 };
  }
  // biblioteca -> projeto (as animações se juntam pelo nome)
  async function addChar(src, place) {
    if (proj.chars.length >= M.LIM.chars) return toast('Máximo de ' + M.LIM.chars + ' personagens por cena.');
    const id = M.newId('c');
    for (const [aid, data] of Object.entries(src.assets)) proj.assets[aid] = { data: typeof data === 'string' ? data : data.data };
    const parts = JSON.parse(JSON.stringify(src.parts));
    const b = charBox(parts), hgt = b.y1 - b.y0;
    const s = place && place.s ? place.s : clamp((proj.h * 0.8) / Math.max(1, hgt), 0.05, 8);
    const ch = { id, name: src.name, x: place && place.x != null ? place.x : proj.w / 2, y: place && place.y != null ? place.y : proj.h * 0.95 - b.y1 * s, s, flip: !!(place && place.flip), parts };
    proj.chars.push(ch);
    for (const c of src.clips || []) {
      let dst = proj.clips.find((x) => x.name === c.name);
      if (!dst) {
        if (proj.clips.length === 1 && !Object.keys(proj.clips[0].tracks).length && !proj.clips[0].ev.length && proj.clips[0].id === 'idle' && !src.keepIdle) {
          dst = proj.clips[0]; Object.assign(dst, { name: c.name, dur: c.dur, loop: c.loop });
        } else { dst = { id: M.newId('a'), name: c.name, dur: c.dur, loop: c.loop, tracks: {}, ev: [] }; proj.clips.push(dst); }
        dst.ev = (c.ev || []).map((e) => ({ ...e }));
      }
      for (const [k, v] of Object.entries(c.tracks)) dst.tracks[id + '/' + k] = v.map((x) => Object.assign({ r: 0, x: 0, y: 0, sx: 1, sy: 1, a: 1, f: 0, e: 'ease' }, x));
    }
    await P.load(proj); ED.sel = { char: id, part: null, bump: -1 }; commit(); refresh();
    return ch;
  }
  function charToLib(ch) { // personagem do projeto -> item de "Meus"
    const assets = {}; for (const q of ch.parts) for (const i of q.imgs) if (proj.assets[i]) assets[i] = proj.assets[i].data;
    const clips = [];
    for (const c of proj.clips) {
      const tracks = {}; let n = 0;
      for (const [k, v] of Object.entries(c.tracks)) if (k.startsWith(ch.id + '/')) { tracks[k.slice(ch.id.length + 1)] = v; n++; }
      if (n) clips.push({ name: c.name, dur: c.dur, loop: c.loop, tracks, ev: c.ev });
    }
    return { id: M.newId('m'), name: ch.name, group: 'Meus', assets, parts: ch.parts, clips };
  }

  /* ---- personagens gerados na hora (parceiro do jogo) ---- */
  function genChar(kind) {
    const c = el('canvas'), g = c.getContext('2d');
    if (kind === 'man') {
      c.width = 150; c.height = 300; window.MoaPartner.man(g, 75, 182, 240, 1, false, 0.75);
    } else {
      c.width = 44; c.height = 220; const r = 18;
      const gr = g.createLinearGradient(4, 0, 40, 0);
      gr.addColorStop(0, 'rgba(200,240,255,0.55)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.65, 'rgba(160,210,255,0.4)'); gr.addColorStop(1, 'rgba(120,170,255,0.6)');
      g.fillStyle = gr; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(4, 216); g.lineTo(4, 4 + r); g.arc(22, 4 + r, r, Math.PI, 0); g.lineTo(40, 216); g.closePath(); g.fill(); g.stroke();
    }
    const id = 'gen_' + kind, w = c.width, h = c.height;
    return { id, name: kind === 'man' ? 'Parceiro (silhueta)' : 'Cilindro', group: 'Objetos', assets: { [id]: c.toDataURL('image/png') },
      parts: [{ id: 'corpo', name: 'corpo', imgs: [id], x: -w / 2, y: -h, w, h, px: w / 2, py: h, parent: null, z: 0, vis: true, grid: [2, 2], sway: 0, bumps: [] }],
      clips: [{ name: 'Pounding', dur: 0.6, loop: true, tracks: { _root: [{ t: 0, y: 30 }, { t: 0.12, y: 0, e: 'out' }, { t: 0.6, y: 30 }] }, ev: [] }] };
  }
  const libChar = (id) => (id === 'gen_man' || id === 'gen_cyl' ? genChar(id.slice(4)) : LIB.chars.find((c) => c.id === id));
  // cenas prontas: personagens + cenário + animações sincronizadas
  const SCENES = [
    { name: 'Quarto: Nyx', bg: null, color: '#3b2a5c', chars: [['nyx']] },
    { name: 'Sala: Nyx no sofá', color: '#4a2d4f', chars: [['sala']] },
    { name: 'Fuckable Ass (Nyx + cilindro)', color: '#1d1430', chars: [['nyx_deitada'], ['gen_cyl', 'slot']] },
    { name: 'Cozinha: Clarise', bg: 'bg_clarise_wall', chars: [['clarise']] },
    { name: 'Cortina: Camila', bg: 'bg_m_curtain_bg', chars: [['camila']] },
    { name: 'Mina: Camila', bg: 'bg_m_mine_bg', chars: [['camila']] },
    { name: 'Casa Mágica: Lyra + parceiro', color: '#2b1840', chars: [['robo_r01'], ['gen_man', 'behind']] },
  ];
  async function loadScene(sc) {
    const p = M.newProject(); p.name = sc.name;
    if (sc.color) p.bg.color = sc.color;
    await setProject(p);
    if (sc.bg) setBg(sc.bg);
    let first = null;
    for (const [id, how] of sc.chars) {
      const src = libChar(id); if (!src) continue;
      if (!how) { first = await addChar(src); continue; }
      const q = first.parts[0], cfgSlot = [0.47, 0.6];
      const sx = first.x + (q.x + q.w * cfgSlot[0]) * first.s, sy = first.y + (q.y + q.h * cfgSlot[1]) * first.s;
      if (how === 'slot') await addChar(src, { x: sx, y: sy + 230 * first.s, s: first.s * 1.1 });
      else await addChar(src, { x: first.x + q.w * 0.3 * first.s, y: first.y + 20, s: first.s * 1.2 });
      const ch = proj.chars[proj.chars.length - 1]; ch.parts[0].z = how === 'behind' ? -1 : 1;
    }
    P.rebuild(); P.fit(); commit(); refresh();
  }
  function setBg(id) {
    if (!id) { proj.bg.asset = null; } else {
      const b = LIB.bgs.find((x) => x.id === id); if (!b) return;
      proj.assets[b.id] = { data: b.data }; proj.bg.asset = b.id;
    }
    P.load(proj).then(() => { commit(); refresh(); });
  }

  /* ===================== biblioteca (esquerda) ===================== */
  async function renderLib() {
    const box = $('#libList'); box.textContent = '';
    document.querySelectorAll('#lib .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.lib === ED.lib));
    const item = (name, sub, img, fn, del) => {
      const b = el('button', 'item'); if (img) { const i = el('img'); i.src = img; i.alt = ''; b.append(i); }
      const t = el('span'); t.append(el('b', null, name)); if (sub) t.append(el('small', null, sub)); b.append(t);
      b.addEventListener('click', fn);
      if (del) { const x = el('span', 'del', '🗑'); x.title = 'Apagar'; x.addEventListener('click', (e) => { e.stopPropagation(); del(); }); b.append(x); }
      box.append(b);
    };
    if (ED.lib === 'chars') {
      const imp = btn('📥 Importar PNG/JPG para animar', () => importHub([]), 'Imagem inteira, recortar em peças, quadros ou peças separadas', 'wide big');
      box.append(imp);
      let grp = '';
      const all = LIB.chars.concat([genChar('cyl'), genChar('man')].map((c) => Object.assign(c, { gen: true })));
      for (const c of all) {
        if (c.group !== grp) { grp = c.group; box.append(el('h4', null, grp)); }
        const big = c.parts.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
        const data = c.assets[big.imgs[0]];
        item(c.name, c.clips.map((x) => x.name).join(' · ') || 'sem animação', typeof data === 'string' ? data : data.data, () => addChar(c.gen ? genChar(c.id.slice(4)) : c));
      }
    } else if (ED.lib === 'bgs') {
      box.append(el('h4', null, 'Cenas prontas do jogo'));
      for (const sc of SCENES) item(sc.name, sc.chars.length + ' personagem(ns)', null, () => { if (confirm('Trocar o projeto atual por "' + sc.name + '"? (Salve antes se quiser guardar.)')) loadScene(sc); });
      box.append(el('h4', null, 'Cenários'));
      item('Só cor', 'sem imagem', null, () => setBg(null));
      for (const b of LIB.bgs) item(b.name, 'imagem do jogo', b.data, () => setBg(b.id));
      item('📁 Minha imagem…', 'PNG/JPG/WEBP', null, () => $('#fileBg').click());
    } else if (ED.lib === 'imgs') {
      box.append(el('h4', null, 'Minhas imagens'));
      item('📁 Adicionar imagens…', 'ficam guardadas neste navegador', null, () => $('#fileLibImg').click());
      const grid = (list, del) => { const g = el('div', 'imggrid'); for (const im of list) { const b = el('button'); const i = el('img'); i.src = im.data; i.alt = ''; b.append(i, el('span', null, im.name.slice(0, 18))); b.addEventListener('click', () => imgActions(im)); if (del) b.addEventListener('contextmenu', async (e) => { e.preventDefault(); if (confirm('Apagar ' + im.name + '?')) { await DB.del('imgs', im.id); renderLib(); } }); g.append(b); } box.append(g); };
      grid(await userImgs(), true);
      box.append(el('h4', null, 'Imagens do jogo'));
      grid(LIB.imgs);
      box.append(el('h4', null, 'Cenários do jogo'));
      grid(LIB.bgs);
    } else {
      box.append(el('h4', null, 'Meus personagens'));
      const mine = await DB.all('chars').catch(() => []);
      if (!mine.length) box.append(el('p', 'muted', 'Selecione um personagem na cena e toque em ⭐ Guardar em Meus.'));
      for (const c of mine) {
        const d = c.parts[0] && c.assets[c.parts[0].imgs[0]];
        item(c.name, c.parts.length + ' peças', d, () => addChar(c), async () => { if (confirm('Apagar "' + c.name + '" de Meus?')) { await DB.del('chars', c.id); renderLib(); } });
      }
      box.append(el('h4', null, 'Criar do zero'));
      item('➕ Personagem com minhas peças', 'carregue PNGs: cabeça, tronco, coxa…', null, () => { ED.newChar = true; $('#filePng').click(); });
    }
  }
  document.querySelectorAll('#lib .tabs button').forEach((b) => b.addEventListener('click', () => { ED.lib = b.dataset.lib; renderLib(); }));

  /* ===================== peças próprias ===================== */
  $('#filePng').addEventListener('change', async (e) => { const fs = [...e.target.files]; e.target.value = ''; await addPieces(fs); });
  async function addPieces(fs) {
    const files = fs.slice(0, M.LIM.parts);
    if (!files.length) return;
    let ch = ED.newChar ? null : selChar(); ED.newChar = false;
    const imgs = [];
    for (const f of files) { try { imgs.push(await fileToPng(f)); } catch (err) { toast(err.message); } }
    if (!imgs.length) return;
    if (!ch) {
      if (proj.chars.length >= M.LIM.chars) return toast('Máximo de personagens.');
      const maxH = Math.max(...imgs.map((i) => i.h)), totW = imgs.reduce((t, i) => t + i.w + 10, 0);
      ch = { id: M.newId('c'), name: 'Meu personagem', x: proj.w / 2, y: proj.h * 0.9, s: clamp(Math.min((proj.h * 0.6) / maxH, (proj.w * 0.9) / totW), 0.05, 4), flip: false, parts: [] };
      proj.chars.push(ch);
    }
    // peças lado a lado, em cima do chão; depois é só arrastar para montar
    let x = -imgs.reduce((a, i) => a + i.w + 10, 0) / 2;
    for (const im of imgs) {
      if (ch.parts.length >= M.LIM.parts) break;
      const aid = M.newId('i'); proj.assets[aid] = { data: im.data };
      const pid = M.newId('p');
      ch.parts.push({ id: pid, name: im.name.slice(0, 40) || 'peça', imgs: [aid], x, y: -im.h, w: im.w, h: im.h, px: im.w / 2, py: im.h * 0.15,
        parent: null, z: ch.parts.length, vis: true, grid: [6, 6], sway: 0, bumps: [] });
      x += im.w + 10;
      ED.sel = { char: ch.id, part: pid, bump: -1 };
    }
    await P.load(proj); commit(); refresh(); toast('Peças adicionadas. Arraste para montar e marque o pivô (◎).');
  }
  $('#fileFrame').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; const q = selPart(); if (!f || !q) return;
    if (q.imgs.length >= M.LIM.imgs) return toast('Máximo de ' + M.LIM.imgs + ' imagens por peça.');
    try { const im = await fileToPng(f), aid = M.newId('i'); proj.assets[aid] = { data: im.data }; q.imgs.push(aid); await P.load(proj); commit(); refresh(); }
    catch (err) { toast(err.message); }
  });
  $('#fileBg').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const im = await fileToPng(f), aid = M.newId('b'); proj.assets[aid] = { data: im.data }; proj.bg.asset = aid; await P.load(proj); commit(); refresh(); }
    catch (err) { toast(err.message); }
  });

  /* ===================== chaves ===================== */
  function sampled(track, t) { const o = {}; M.sample(curClip().tracks[track], t, o); return o; }
  function setKey(track, t, vals) {
    const clip = curClip(); t = clamp(snapT(t), 0, clip.dur);
    let ks = clip.tracks[track];
    if (!ks) { ks = clip.tracks[track] = []; if (t > 0) ks.push({ t: 0, r: 0, x: 0, y: 0, sx: 1, sy: 1, a: 1, f: 0, e: 'ease' }); }
    let k = ks.find((x) => Math.abs(x.t - t) < 0.5 / FPS);
    if (!k) { const s = sampled(track, t); k = { t, r: s.r, x: s.x, y: s.y, sx: s.sx, sy: s.sy, a: s.a, f: s.f, e: $('#kEase').value }; ks.push(k); ks.sort((a, b) => a.t - b.t); }
    Object.assign(k, vals); ED.tlDirty = true; return k;
  }
  const keyAt = (track, t) => { const ks = curClip().tracks[track]; return ks && ks.find((x) => Math.abs(x.t - t) < 0.5 / FPS); };

  /* ===================== modos e ferramentas ===================== */
  const TOOLS = { rig: [['move', '✥', 'Mover a peça (os filhos vão junto; Alt = sozinha)'], ['pivot', '◎', 'Mudar o pivô (ponto onde a peça gira)'], ['scale', '⤢', 'Tamanho da peça']],
    anim: [['rot', '↻', 'Girar no pivô'], ['move', '✥', 'Mover'], ['scale', '⤢', 'Esticar']],
    phys: [['bump', '🍑', 'Mexer nas áreas de física (centro e bordas)']], fx: [], sim: [], test: [] };
  TOOLS.rig.splice(1, 0, ['rot', '↻', 'Girar o personagem inteiro (selecione 🧍)']);
  function setMode(m) {
    const prev = ED.mode; ED.mode = m; document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    if (P.rec && m !== prev) toggleRec();
    if (m === 'sim' && !P.simOn) P.simReset();
    P.simOn = m === 'sim'; ED.pickAttach = null;
    P.rest = m === 'rig'; P.playing = m === 'test' || m === 'fx'; if (m === 'rig') P.t = 0;
    const tl = TOOLS[m]; if (!tl.some((t) => t[0] === ED.tool)) ED.tool = tl.length ? tl[0][0] : null;
    document.body.dataset.mode = m;
    refresh();
  }
  document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  function renderTools() {
    const box = $('#tools'); box.querySelectorAll('[data-tool]').forEach((b) => b.remove());
    for (const [id, ic, tip] of TOOLS[ED.mode].slice().reverse()) {
      const b = el('button', ED.tool === id ? 'on' : '', ic); b.dataset.tool = id; b.title = tip;
      b.addEventListener('click', () => { ED.tool = id; renderTools(); hint(); });
      box.prepend(b);
    }
  }
  function hint() {
    const H2 = { rig: 'Montar: toque numa peça para selecionar e arraste. ◎ = pivô. Pai e ordem (Z) ficam à direita.',
      anim: 'Animar: escolha o tempo embaixo, arraste a peça (↻ gira, ✥ move). A chave é gravada sozinha.',
      phys: 'Física: selecione a peça, ➕ área de física à direita; arraste o centro/bordas. Toque fora para testar o tapa.',
      fx: 'Efeitos: crie partículas, escolha os efeitos de toque e monte habilidades à direita. Toque no palco para ver o efeito.',
      sim: 'Simulador: arraste membros (IK) e o corpo; 🪂 ragdoll com gravidade, chão e sofá; 🔗 encaixe com vai-e-vem; 📸 poses e ⏺ gravar viram animação.',
      test: 'Testar: botões tocam animações e habilidades. Toque = tapa, arrastar = puxar, segurar = apertar. ⏺ grava tudo como animação.' };
    $('#hint').textContent = H2[ED.mode];
  }

  /* ===================== inspetor (direita) ===================== */
  function numIn(label, val, step, fn, opt = {}) {
    const l = el('label', 'num'); l.append(el('span', null, label));
    const i = el('input'); i.type = 'number'; i.step = step; i.value = Math.round(val * 1000) / 1000;
    if (opt.min != null) i.min = opt.min; if (opt.max != null) i.max = opt.max;
    i.addEventListener('input', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) { fn(clamp(v, opt.min ?? -1e4, opt.max ?? 1e4)); ED.tlDirty = true; } });
    i.addEventListener('change', commit);
    l.append(i); return l;
  }
  function slider(label, val, min, max, step, fn, after) {
    const l = el('label', 'sld'); l.append(el('span', null, label));
    const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = val;
    const o = el('output', null, (+val).toFixed(2));
    i.addEventListener('input', () => { fn(+i.value); o.textContent = (+i.value).toFixed(2); });
    i.addEventListener('change', () => { commit(); if (after) after(); });
    l.append(i, o); return l;
  }
  function btn(txt, fn, tip, cls) { const b = el('button', cls || '', txt); if (tip) b.title = tip; b.addEventListener('click', fn); return b; }
  function textIn(val, fn, ph) {
    const i = el('input'); i.type = 'text'; i.maxLength = 40; i.value = val; if (ph) i.placeholder = ph;
    i.addEventListener('input', () => fn(i.value.replace(/[<>]/g, '').slice(0, 40))); i.addEventListener('change', () => { commit(); renderLib(); }); return i;
  }
  const sec = (title) => { const s = el('section'); s.append(el('h3', null, title)); return s; };

  function renderInsp() {
    const box = $('#insp'); box.textContent = '';
    // ---- cena ----
    const s0 = sec('🎬 Cena');
    s0.append(textIn(proj.name, (v) => { proj.name = v || 'Minha cena'; }, 'nome da cena'));
    const row = el('div', 'row2');
    row.append(numIn('larg.', proj.w, 10, (v) => { proj.w = v; }, { min: 64, max: 4000 }), numIn('alt.', proj.h, 10, (v) => { proj.h = v; }, { min: 64, max: 4000 }));
    const col = el('input'); col.type = 'color'; col.value = proj.bg.color; col.title = 'Cor de fundo';
    col.addEventListener('input', () => { proj.bg.color = col.value; }); col.addEventListener('change', commit);
    const px = el('label', 'chk'); const pc = el('input'); pc.type = 'checkbox'; pc.checked = proj.pixel;
    pc.addEventListener('change', async () => { proj.pixel = pc.checked; for (const k in P.tex) { P.gl.deleteTexture(P.tex[k]); delete P.tex[k]; } await reloadTex(); commit(); });
    px.append(pc, ' pixel art');
    row.append(col, px); s0.append(row);
    box.append(s0);

    // ---- personagens e peças ----
    const s1 = sec('🧍 Personagens');
    if (!proj.chars.length) s1.append(el('p', 'muted', 'Toque num personagem da biblioteca (esquerda) para colocar na cena.'));
    for (const ch of proj.chars) {
      const on = ch.id === ED.sel.char;
      const head = el('div', 'charrow' + (on ? ' on' : ''));
      head.append(btn((on && ED.sel.part === '_root' ? '▣ ' : '🧍 ') + ch.name, () => { ED.sel = { char: ch.id, part: '_root', bump: -1 }; refresh(); }, 'Selecionar o personagem inteiro'));
      s1.append(head);
      if (!on) continue;
      const tools = el('div', 'btns');
      tools.append(
        btn('⇋', () => { ch.flip = !ch.flip; commit(); }, 'Espelhar'),
        btn('⬆', () => moveChar(ch, -1), 'Para trás (desenha antes)'), btn('⬇', () => moveChar(ch, 1), 'Para frente'),
        btn('⧉', () => dupChar(ch), 'Duplicar personagem'),
        btn('⭐', async () => { await DB.put('chars', M.newId('m'), Object.assign(charToLib(ch), {})).then(() => toast('Guardado em Meus.')).catch(() => toast('Sem espaço no navegador.')); }, 'Guardar em Meus'),
        btn('🖼️＋', () => $('#filePng').click(), 'Adicionar peças (PNGs) a este personagem'),
        btn('🗑', () => { if (confirm('Apagar ' + ch.name + '?')) delChar(ch); }, 'Apagar personagem'));
      s1.append(textIn(ch.name, (v) => { ch.name = v || 'Personagem'; }), tools);
      const r2 = el('div', 'row2');
      r2.append(numIn('x', ch.x, 1, (v) => { ch.x = v; }), numIn('y', ch.y, 1, (v) => { ch.y = v; }), numIn('escala', ch.s, 0.05, (v) => { ch.s = v; }, { min: 0.05, max: 20 }), numIn('giro°', ch.r || 0, 1, (v) => { ch.r = v; }, { min: -360, max: 360 }));
      s1.append(r2);
      // árvore de peças (por pai)
      const tree = el('div', 'tree');
      const kids = (pid) => ch.parts.filter((q) => (q.parent || null) === pid).sort((a, b) => b.z - a.z);
      const add = (q, d) => {
        const r = el('div', 'part' + (q.id === ED.sel.part ? ' on' : '')); r.style.paddingLeft = (4 + d * 12) + 'px';
        const eye = btn(q.vis ? '👁' : '🚫', (e) => { e.stopPropagation(); q.vis = !q.vis; commit(); refresh(); }, 'Mostrar/esconder');
        const nm = el('span', null, q.name + (q.bumps.length ? ' 🍑' : '') + (q.sway ? ' 〰' : '') + (q.imgs.length > 1 ? ' 🎞' + q.imgs.length : ''));
        r.append(eye, nm); r.addEventListener('click', () => { ED.sel = { char: ch.id, part: q.id, bump: -1 }; refresh(); });
        tree.append(r); for (const k of kids(q.id)) add(k, d + 1);
      };
      for (const q of kids(null)) add(q, 0);
      s1.append(tree);
    }
    box.append(s1);

    if (ED.mode === 'fx') { fxPanel(box); return; }
    if (ED.mode === 'sim') { simPanel(box); return; }
    if (ED.mode === 'phys') box.append(physLimits());
    const ch = selChar(), q = selPart();
    if (ch && q) box.append(partPanel(ch, q));
    if (ch && ED.sel.part && (ED.mode === 'anim' || ED.mode === 'test')) box.append(keyPanel());
  }
  function partPanel(ch, q) {
    const s = sec('🧩 Peça: ' + q.name);
    if (ED.mode === 'phys') return physPanel(s, q);
    s.append(textIn(q.name, (v) => { q.name = v || 'peça'; }));
    const par = el('select'); par.title = 'Pai: a peça acompanha o movimento do pai';
    par.append(new Option('— sem pai (raiz) —', ''));
    const desc = (id) => { const out = new Set([id]); let ch2 = true; while (ch2) { ch2 = false; for (const x of ch.parts) if (x.parent && out.has(x.parent) && !out.has(x.id)) { out.add(x.id); ch2 = true; } } return out; };
    const bad = desc(q.id);
    for (const x of ch.parts) if (!bad.has(x.id)) par.append(new Option('pai: ' + x.name, x.id, false, x.id === q.parent));
    par.addEventListener('change', () => { q.parent = par.value || null; P.rebuild(); commit(); refresh(); });
    s.append(par);
    const bt = el('div', 'btns');
    bt.append(btn('⬆ Z', () => { q.z += 1; P.rebuild(); commit(); refresh(); }, 'Desenhar na frente'),
      btn('⬇ Z', () => { q.z -= 1; P.rebuild(); commit(); refresh(); }, 'Desenhar atrás'),
      btn('⧉', () => dupPart(ch, q), 'Duplicar peça'),
      ...(q.toy ? [btn('🧸 Editar', () => $('#bToy').click(), 'Editar este brinquedo')] : []),
      btn('🗑', () => { delPart(ch, q); }, 'Apagar peça'));
    s.append(bt);
    const g = el('div', 'grid3');
    g.append(numIn('x', q.x, 1, (v) => { q.x = v; }), numIn('y', q.y, 1, (v) => { q.y = v; }), numIn('z', q.z, 1, (v) => { q.z = v; P.rebuild(); }),
      numIn('larg.', q.w, 1, (v) => { q.w = Math.max(1, v); }, { min: 1 }), numIn('alt.', q.h, 1, (v) => { q.h = Math.max(1, v); }, { min: 1 }),
      numIn('pivô x', q.px, 1, (v) => { q.px = v; }), numIn('pivô y', q.py, 1, (v) => { q.py = v; }));
    s.append(g);
    // imagens (troca de quadro: olhos fechados, mão aberta…)
    const im = el('div', 'frames'); im.append(el('small', null, 'Imagens da peça (troca de quadro na animação):'));
    q.imgs.forEach((aid, i) => {
      const f = el('span', 'frame'); const img = el('img'); img.src = proj.assets[aid] ? proj.assets[aid].data : ''; img.alt = '';
      f.append(img, el('b', null, String(i)));
      if (q.imgs.length > 1) f.append(btn('✖', () => { q.imgs.splice(i, 1); P.rebuild(); commit(); refresh(); }, 'Tirar esta imagem'));
      im.append(f);
    });
    im.append(btn('＋', () => $('#fileFrame').click(), 'Adicionar outra imagem para esta peça'));
    s.append(im);
    return s;
  }
  function physPanel(s, q) {
    s.append(el('p', 'muted', 'Áreas de física fazem a imagem balançar com o movimento e com o toque (glúteos, peito, coxas).'));
    s.append(slider('Balanço tipo cabelo', q.sway, 0, 3, 0.05, (v) => { q.sway = v; }, () => P.rebuild()));
    q.bumps.forEach((b, i) => {
      const box = el('div', 'bump' + (i === ED.sel.bump ? ' on' : ''));
      const head = el('div', 'btns'); head.append(btn('🍑 Área ' + (i + 1), () => { ED.sel.bump = i; refresh(); }), btn('🗑', () => { q.bumps.splice(i, 1); ED.sel.bump = -1; P.rebuild(); commit(); refresh(); }, 'Apagar área'));
      box.append(head,
        slider('Firmeza', b.f, 0, 1, 0.01, (v) => { b.f = v; }), slider('Peso (inércia)', b.m, 0, 3, 0.05, (v) => { b.m = v; }),
        slider('Ângulo', b.a, -180, 180, 1, (v) => { b.a = v; }));
      const g = el('div', 'grid3');
      g.append(numIn('cx', b.cx, 1, (v) => { b.cx = v; }), numIn('cy', b.cy, 1, (v) => { b.cy = v; }), numIn('raio x', b.rx, 1, (v) => { b.rx = Math.max(1, v); }, { min: 1 }), numIn('raio y', b.ry, 1, (v) => { b.ry = Math.max(1, v); }, { min: 1 }));
      box.append(g); s.append(box);
    });
    if (q.bumps.length < M.LIM.bumps) s.append(btn('➕ Área de física', () => {
      q.bumps.push({ cx: q.w / 2, cy: q.h / 2, rx: q.w / 4, ry: q.h / 4, a: 0, f: 0.35, m: 1 });
      ED.sel.bump = q.bumps.length - 1; P.rebuild(); commit(); refresh();
    }, 'Nova área de física no meio da peça', 'wide'));
    const g = el('div', 'grid3');
    g.append(numIn('malha x', q.grid[0], 1, (v) => { q.grid[0] = Math.round(clamp(v, 1, 24)); P.rebuild(); }, { min: 1, max: 24 }),
      numIn('malha y', q.grid[1], 1, (v) => { q.grid[1] = Math.round(clamp(v, 1, 24)); P.rebuild(); }, { min: 1, max: 24 }));
    s.append(el('small', 'muted', 'Malha: mais quadradinhos = dobra mais suave (e pesa mais).'), g);
    return s;
  }
  function keyPanel() {
    const s = sec('◆ Chave em ' + P.t.toFixed(2) + 's'), tk = trackKey();
    const k = keyAt(tk, P.t), v = k || sampled(tk, P.t);
    if (!k) s.append(el('p', 'muted', 'Sem chave neste tempo (valores interpolados). Mexer cria uma.'));
    const g = el('div', 'grid3'), set = (c) => (x) => { setKey(tk, P.t, { [c]: x }); };
    g.append(numIn('giro°', v.r, 1, set('r')), numIn('x', v.x, 1, set('x')), numIn('y', v.y, 1, set('y')),
      numIn('esc. x', v.sx, 0.01, set('sx'), { min: -20, max: 20 }), numIn('esc. y', v.sy, 0.01, set('sy'), { min: -20, max: 20 }),
      numIn('opac.', v.a, 0.05, set('a'), { min: 0, max: 1 }));
    const q = selPart();
    if (q && q.imgs.length > 1) g.append(numIn('imagem', v.f, 1, (x) => setKey(tk, P.t, { f: Math.round(clamp(x, 0, q.imgs.length - 1)) }), { min: 0, max: q.imgs.length - 1 }));
    s.append(g);
    return s;
  }
  function moveChar(ch, d) { const i = proj.chars.indexOf(ch), j = clamp(i + d, 0, proj.chars.length - 1); proj.chars.splice(i, 1); proj.chars.splice(j, 0, ch); P.rebuild(); commit(); refresh(); }
  function delChar(ch) {
    proj.chars.splice(proj.chars.indexOf(ch), 1);
    for (const c of proj.clips) for (const k of Object.keys(c.tracks)) if (k.startsWith(ch.id + '/')) delete c.tracks[k];
    P.rebuild(); fixSel(); commit(); refresh();
  }
  async function dupChar(ch) {
    const src = charToLib(ch); src.keepIdle = true;
    const c2 = await addChar(src, { x: ch.x + 40, y: ch.y, s: ch.s, flip: ch.flip });
    if (c2) c2.name = ch.name + ' 2';
    refresh();
  }
  function dupPart(ch, q) {
    if (ch.parts.length >= M.LIM.parts) return;
    const n = JSON.parse(JSON.stringify(q)); n.id = M.newId('p'); n.name = q.name + ' 2'; n.x += 10; n.y += 10; ch.parts.push(n);
    ED.sel.part = n.id; P.rebuild(); commit(); refresh();
  }
  function delPart(ch, q) {
    for (const x of ch.parts) if (x.parent === q.id) x.parent = q.parent;
    ch.parts.splice(ch.parts.indexOf(q), 1);
    for (const c of proj.clips) delete c.tracks[ch.id + '/' + q.id];
    ED.sel.part = null; P.rebuild(); commit(); refresh();
  }
  async function reloadTex() { for (const k of Object.keys(P.tex)) delete P.tex[k]; await P.load(Object.assign(proj, {})); }

  /* ===================== animações (clips) ===================== */
  function renderClips() {
    const s = $('#clipSel'); s.textContent = '';
    proj.clips.forEach((c, i) => s.append(new Option(c.name, i, false, i === P.clip)));
    const c = curClip(); $('#clipDur').value = c.dur; $('#clipLoop').checked = c.loop;
  }
  $('#clipSel').addEventListener('change', (e) => { P.clip = +e.target.value; P.t = 0; ED.tlDirty = true; refresh(); });
  $('#clipAdd').addEventListener('click', () => {
    if (proj.clips.length >= M.LIM.clips) return toast('Máximo de animações.');
    const n = prompt('Nome da animação (vira um botão no jogo):', 'Nova'); if (!n) return;
    proj.clips.push({ id: M.newId('a'), name: n.replace(/[<>]/g, '').slice(0, 40), dur: 1, loop: true, tracks: {}, ev: [] });
    P.clip = proj.clips.length - 1; P.t = 0; commit(); refresh();
  });
  $('#clipRen').addEventListener('click', () => { const n = prompt('Novo nome:', curClip().name); if (n) { curClip().name = n.replace(/[<>]/g, '').slice(0, 40); commit(); refresh(); } });
  $('#clipDup').addEventListener('click', () => {
    if (proj.clips.length >= M.LIM.clips) return;
    const c = JSON.parse(JSON.stringify(curClip())); c.id = M.newId('a'); c.name += ' 2'; proj.clips.push(c); P.clip = proj.clips.length - 1; commit(); refresh();
  });
  $('#clipDel').addEventListener('click', () => {
    if (proj.clips.length < 2) return toast('Precisa ter pelo menos uma animação.');
    if (!confirm('Apagar a animação "' + curClip().name + '"?')) return;
    proj.clips.splice(P.clip, 1); P.clip = 0; commit(); refresh();
  });
  $('#clipDur').addEventListener('change', (e) => {
    const c = curClip(), d = clamp(parseFloat(e.target.value) || c.dur, 0.1, M.LIM.dur);
    if (confirm('Esticar as chaves para a nova duração? (Cancelar = só cortar/estender o fim)')) {
      const k = d / c.dur; for (const ks of Object.values(c.tracks)) ks.forEach((x) => { x.t *= k; }); c.ev.forEach((x) => { x.t *= k; });
    }
    c.dur = d; P.t = Math.min(P.t, d); commit(); refresh();
  });
  $('#clipLoop').addEventListener('change', (e) => { curClip().loop = e.target.checked; commit(); });
  $('#tStart').addEventListener('click', () => { P.t = 0; P.resetPhysics(); ED.tlDirty = true; refresh(); });
  $('#tPlay').addEventListener('click', togglePlay);
  function togglePlay() {
    if (ED.mode === 'rig') setMode('anim');
    P.playing = !P.playing; if (P.playing && P.t >= curClip().dur) P.t = 0;
    $('#tPlay').textContent = P.playing ? '⏸' : '▶'; if (!P.playing) { P.t = snapT(P.t); refresh(); }
  }
  $('#kAdd').addEventListener('click', () => { const tk = trackKey(); if (!tk) return toast('Selecione uma peça.'); setKey(tk, P.t, {}); commit(); refresh(); });
  $('#kAll').addEventListener('click', () => {
    const ch = selChar(); if (!ch) return toast('Selecione um personagem.');
    setKey(ch.id + '/_root', P.t, {}); for (const q of ch.parts) setKey(ch.id + '/' + q.id, P.t, {}); commit(); refresh();
  });
  $('#kDel').addEventListener('click', () => {
    const tk = trackKey(), ks = tk && curClip().tracks[tk]; if (!ks) return;
    const i = ks.findIndex((x) => Math.abs(x.t - P.t) < 0.5 / FPS); if (i < 0) return toast('Nenhuma chave neste tempo.');
    ks.splice(i, 1); if (!ks.length) delete curClip().tracks[tk]; commit(); refresh();
  });
  $('#kEase').addEventListener('change', (e) => { const k = keyAt(trackKey(), P.t); if (k) { k.e = e.target.value; commit(); } });
  $('#sndAdd').addEventListener('click', () => {
    const c = curClip(); if (c.ev.length >= M.LIM.ev) return;
    const o = { t: snapT(P.t), s: $('#sndSel').value }; c.ev.push(o); c.ev.sort((a, b) => a.t - b.t); P.playSound($('#sndSel').value); commit(); ED.tlDirty = true;
  });
  $('#sndDel').addEventListener('click', () => {
    const c = curClip(), i = c.ev.findIndex((e) => Math.abs(e.t - P.t) < Math.max(0.05, c.dur * 0.03));
    if (i >= 0) { c.ev.splice(i, 1); commit(); ED.tlDirty = true; } else toast('Nada perto deste tempo.');
  });

  /* ===================== linha do tempo ===================== */
  const TL = { left: 92, rows: [], drag: null };
  function tlRows() {
    const ch = selChar(); const rows = [{ key: null, name: '🔊 sons' }];
    if (!ch) return rows;
    const c = curClip();
    rows.push({ key: ch.id + '/_root', name: '🧍 ' + ch.name });
    for (const q of ch.parts.slice().sort((a, b) => b.z - a.z)) {
      const k = ch.id + '/' + q.id;
      if (c.tracks[k] || q.id === ED.sel.part) rows.push({ key: k, name: q.name });
    }
    return rows;
  }
  function drawTimeline() {
    const r = keysCv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    TL.rows = tlRows(); const hgt = 18 + TL.rows.length * 16;
    if (keysCv.style.height !== hgt + 'px') keysCv.style.height = hgt + 'px';
    const W = Math.max(50, r.width); keysCv.width = Math.round(W * dpr); keysCv.height = Math.round(hgt * dpr);
    const c = kctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, hgt);
    const clip = curClip(), x = (t) => TL.left + (t / clip.dur) * (W - TL.left - 10);
    TL.x = x; TL.W = W;
    c.fillStyle = '#1a1230'; c.fillRect(0, 0, W, hgt);
    c.font = '10px sans-serif'; c.textBaseline = 'middle';
    // régua
    const step = clip.dur > 8 ? 1 : clip.dur > 3 ? 0.5 : clip.dur > 1 ? 0.25 : 0.1;
    c.fillStyle = '#7d6aa8';
    for (let t = 0; t <= clip.dur + 1e-6; t += step) { const X = x(t); c.fillRect(X, 0, 1, 6); c.fillText(t.toFixed(t % 1 ? 2 : 0), X + 2, 7); }
    TL.rows.forEach((row, i) => {
      const y = 18 + i * 16;
      c.fillStyle = row.key && row.key.endsWith('/' + ED.sel.part) ? '#3a2860' : i % 2 ? '#211839' : '#1d1533'; c.fillRect(0, y, W, 16);
      c.fillStyle = '#d9c9ff'; c.fillText(row.name.slice(0, 14), 4, y + 8);
      if (!row.key) {
        for (const e of clip.ev) { c.fillStyle = e.hit ? '#7ad0ff' : e.fx ? '#ff9ad8' : '#ffd166'; c.fillText(e.hit ? '✋' : e.fx ? '✨' : '♪', x(e.t) - 4, y + 8); }
      } else for (const k of clip.tracks[row.key] || []) {
        const X = x(k.t); c.fillStyle = Math.abs(k.t - P.t) < 0.5 / FPS ? '#ffffff' : '#ff7ad0';
        c.beginPath(); c.moveTo(X, y + 3); c.lineTo(X + 5, y + 8); c.lineTo(X, y + 13); c.lineTo(X - 5, y + 8); c.closePath(); c.fill();
      }
    });
    c.fillStyle = '#ffffff'; c.fillRect(x(P.t), 0, 2, hgt);
    $('#tLabel').textContent = P.t.toFixed(2) + 's / ' + clip.dur.toFixed(2) + 's';
  }
  keysCv.addEventListener('pointerdown', (e) => {
    const r = keysCv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, clip = curClip();
    const row = TL.rows[Math.floor((my - 18) / 16)], tAt = (X) => clamp(((X - TL.left) / (TL.W - TL.left - 10)) * clip.dur, 0, clip.dur);
    if (ED.mode === 'rig') setMode('anim');
    P.playing = false; $('#tPlay').textContent = '▶';
    let k = null;
    if (row && row.key) k = (clip.tracks[row.key] || []).find((x) => Math.abs(TL.x(x.t) - mx) < 6);
    if (row && row.key) { const pid = row.key.split('/')[1]; ED.sel.part = pid; }
    TL.drag = k ? { k, row } : { scrub: true };
    keysCv.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const X = ev.clientX - r.left;
      if (TL.drag.k) { TL.drag.k.t = snapT(tAt(X)); P.t = TL.drag.k.t; } else P.t = snapT(tAt(X));
      ED.tlDirty = true;
    };
    move(e);
    keysCv.onpointermove = move;
    keysCv.onpointerup = () => {
      keysCv.onpointermove = keysCv.onpointerup = null;
      if (TL.drag.k) { const ks = clip.tracks[TL.drag.row.key]; ks.sort((a, b) => a.t - b.t); for (let i = ks.length - 1; i > 0; i--) if (Math.abs(ks[i].t - ks[i - 1].t) < 0.5 / FPS) ks.splice(i - 1, 1); commit(); }
      TL.drag = null; refresh();
    };
  });

  /* ===================== palco: arrastar, zoom ===================== */
  const PT = new Map(); let drag = null, pinch = null;
  function pivotWorld(ch, pid) {
    if (pid === '_root') return M.ap(P.roots[ch.id], 0, 0);
    const q = ch.parts.find((x) => x.id === pid), m = P.partMatrix(ch.id + '/' + pid);
    return m ? M.ap(m, q.x + q.px, q.y + q.py) : [0, 0];
  }
  function parentMatrix(ch, pid) {
    if (pid === '_root') return P.charMatrix(ch);
    const q = ch.parts.find((x) => x.id === pid);
    return q.parent ? P.partMatrix(ch.id + '/' + q.parent) : P.roots[ch.id];
  }
  function bumpHandles(ch, q) {
    const m = P.partMatrix(ch.id + '/' + q.id); if (!m) return [];
    return q.bumps.map((b, i) => {
      const A = (b.a * Math.PI) / 180, c = Math.cos(A), s = Math.sin(A);
      const L = (ux, uy) => P.toScreen(...M.ap(m, q.x + b.cx + ux * c - uy * s, q.y + b.cy + ux * s + uy * c));
      return { i, c: L(0, 0), rx: L(b.rx, 0), ry: L(0, b.ry), L };
    });
  }
  over.addEventListener('wheel', (e) => { e.preventDefault(); P.zoomAt(clamp(P.view.s * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.05, 30), e.offsetX, e.offsetY); }, { passive: false });
  over.addEventListener('pointerdown', (e) => {
    over.setPointerCapture(e.pointerId); PT.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (PT.size === 2) { const [a, b] = [...PT.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: P.view.s, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ox: P.view.ox, oy: P.view.oy }; drag = null; return; }
    const x = e.offsetX, y = e.offsetY;
    if (e.button === 1 || e.button === 2 || ED.space) { drag = { pan: true, x, y, ox: P.view.ox, oy: P.view.oy }; return; }
    if (ED.mode === 'sim') {
      const h = P.hit(x, y);
      if (ED.pickAttach != null) {
        const a = proj.sim.attach[ED.pickAttach];
        if (h && a && h.char.id !== a.who) { a.to = h.key; a.lx = h.part.x + h.lx - h.part.x; a.ly = h.ly; ED.pickAttach = null; commit(); refresh(); toast('Ponto do encaixe escolhido.'); }
        else toast('Toque no corpo de outro personagem.');
        return;
      }
      if (!h) { drag = { pan: true, x, y, ox: P.view.ox, oy: P.view.oy }; return; }
      ED.sel = { char: h.char.id, part: h.part.id, bump: -1 };
      drag = { sim: h, x, y, t0: performance.now(), moved: false };
      return;
    }
    if (ED.mode === 'fx') {
      const f = proj.fx.find((v) => v.id === ED.fxSel) || proj.fx[0];
      if (f) P.emit(f, P.toStage(x, y), true); else toast('Crie um efeito à direita (➕ Novo efeito).');
      return;
    }
    const ch = selChar(), q = selPart();
    // física: alças das áreas
    if (ED.mode === 'phys' && ch && q) {
      for (const h of bumpHandles(ch, q)) for (const [kind, p] of [['c', h.c], ['rx', h.rx], ['ry', h.ry]]) {
        if (Math.hypot(p[0] - x, p[1] - y) < 12) { ED.sel.bump = h.i; drag = { bump: h.i, kind, q, ch, b0: { ...q.bumps[h.i] }, x, y }; renderInsp(); return; }
      }
    }
    if (ED.mode === 'test' || ED.mode === 'phys') {
      const h = P.hit(x, y);
      if (h && h.b >= 0) { drag = { touch: h, x, y, t0: performance.now(), moved: false }; drag.lp = setTimeout(() => { if (drag && drag.touch && !drag.moved) { P.squeeze(h, 0.35); drag.sq = true; } }, 350); return; }
      if (ED.mode === 'test') { drag = { pan: true, x, y, ox: P.view.ox, oy: P.view.oy }; return; }
    }
    // selecionar peça
    let pid = ED.sel.part;
    const near = ch && pid && Math.hypot(...((p) => [p[0] - x, p[1] - y])(P.toScreen(...pivotWorld(ch, pid)))) < 12;
    if (!near) {
      const h = P.hit(x, y);
      if (h) { ED.sel = { char: h.char.id, part: h.part.id, bump: -1 }; pid = h.part.id; refresh(); }
      else { drag = { pan: true, x, y, ox: P.view.ox, oy: P.view.oy }; return; }
    }
    const c2 = selChar(); if (!c2 || !pid) return;
    const tk = c2.id + '/' + pid, q2 = pid === '_root' ? null : c2.parts.find((v) => v.id === pid);
    drag = { edit: true, ch: c2, pid, q: q2, x, y, piv: P.toScreen(...pivotWorld(c2, pid)), pm: parentMatrix(c2, pid),
      start: ED.mode === 'anim' ? sampled(tk, P.t) : null, q0: q2 ? JSON.parse(JSON.stringify(q2)) : { x: c2.x, y: c2.y, s: c2.s, r: c2.r || 0 },
      kids: q2 ? c2.parts.filter((v) => isDesc(c2, v, q2.id)).map((v) => [v, v.x, v.y]) : [], alt: e.altKey };
  });
  function isDesc(ch, v, pid) { let c = v; const seen = new Set(); while (c && c.parent && !seen.has(c.id)) { seen.add(c.id); if (c.parent === pid) return true; c = ch.parts.find((x) => x.id === c.parent); } return false; }
  over.addEventListener('pointermove', (e) => {
    if (!PT.has(e.pointerId)) return; PT.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pinch && PT.size === 2) {
      const [a, b] = [...PT.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), s = clamp(pinch.s * d / pinch.d, 0.05, 30);
      const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      P.view.s = s; P.view.ox = c[0] - (pinch.c[0] - pinch.ox) * (s / pinch.s); P.view.oy = c[1] - (pinch.c[1] - pinch.oy) * (s / pinch.s); return;
    }
    if (!drag) return;
    const x = e.offsetX, y = e.offsetY, dx = (x - drag.x) / P.view.s, dy = (y - drag.y) / P.view.s;
    if (drag.pan) { P.view.ox = drag.ox + x - drag.x; P.view.oy = drag.oy + y - drag.y; return; }
    if (drag.sim) {
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) > 6) { drag.moved = true; P.grab(drag.sim, ...P.toStage(drag.x, drag.y)); }
      if (drag.moved) P.drag(...P.toStage(x, y)); return;
    }
    if (drag.touch) {
      if (Math.hypot(x - drag.x, y - drag.y) > 6) drag.moved = true;
      if (drag.moved) P.pull(drag.touch, dx / (drag.touch.char.s || 1), dy / (drag.touch.char.s || 1)); return;
    }
    if (drag.bump != null) {
      const m = P.partMatrix(drag.ch.id + '/' + drag.q.id), li = linInv(m), [lx, ly] = M.ap(li, dx, dy), b = drag.q.bumps[drag.bump], b0 = drag.b0;
      const A = (b.a * Math.PI) / 180, ux = lx * Math.cos(A) + ly * Math.sin(A), uy = -lx * Math.sin(A) + ly * Math.cos(A);
      if (drag.kind === 'c') { b.cx = b0.cx + lx; b.cy = b0.cy + ly; } else if (drag.kind === 'rx') b.rx = Math.max(2, b0.rx + ux); else b.ry = Math.max(2, b0.ry + uy);
      return;
    }
    if (!drag.edit) return;
    const li = linInv(drag.pm), [lx, ly] = M.ap(li, x - drag.x, y - drag.y).map((v) => v / P.view.s);
    const tk = drag.ch.id + '/' + drag.pid;
    if (ED.mode === 'rig') {
      const q = drag.q, q0 = drag.q0;
      if (!q) { // personagem inteiro
        if (ED.tool === 'scale') drag.ch.s = clamp(q0.s * Math.exp(-(y - drag.y) / 150), 0.05, 20);
        else if (ED.tool === 'rot') { const a0 = Math.atan2(drag.y - drag.piv[1], drag.x - drag.piv[0]), a1 = Math.atan2(y - drag.piv[1], x - drag.piv[0]); let d = ((a1 - a0) * 180) / Math.PI; if (e.shiftKey) d = Math.round(d / 15) * 15; drag.ch.r = Math.round(((q0.r || 0) + d) * 10) / 10; }
        else { drag.ch.x = q0.x + dx; drag.ch.y = q0.y + dy; }
      } else if (ED.tool === 'move' || ED.tool === 'rot') {
        q.x = q0.x + lx; q.y = q0.y + ly;
        if (!drag.alt) for (const [v, vx, vy] of drag.kids) { v.x = vx + lx; v.y = vy + ly; }
      } else if (ED.tool === 'pivot') { q.px = q0.px + lx; q.py = q0.py + ly; }
      else if (ED.tool === 'scale') {
        const k = clamp(Math.exp(-(y - drag.y) / 150), 0.05, 20), ax = q0.x + q0.px, ay = q0.y + q0.py;
        q.w = q0.w * k; q.h = q0.h * k; q.px = q0.px * k; q.py = q0.py * k; q.x = ax - q.px; q.y = ay - q.py;
        q.bumps.forEach((b, i) => { const b0 = q0.bumps[i]; Object.assign(b, { cx: b0.cx * k, cy: b0.cy * k, rx: b0.rx * k, ry: b0.ry * k }); });
      }
      return;
    }
    if (ED.mode === 'anim') {
      const s0 = drag.start;
      if (ED.tool === 'rot') {
        const a0 = Math.atan2(drag.y - drag.piv[1], drag.x - drag.piv[0]), a1 = Math.atan2(y - drag.piv[1], x - drag.piv[0]);
        let d = ((a1 - a0) * 180) / Math.PI; if (det(drag.pm) < 0) d = -d;
        if (e.shiftKey) d = Math.round(d / 15) * 15;
        setKey(tk, P.t, { r: Math.round((s0.r + d) * 10) / 10 });
      } else if (ED.tool === 'move') setKey(tk, P.t, { x: s0.x + lx, y: s0.y + ly });
      else if (ED.tool === 'scale') {
        const d0 = Math.hypot(drag.x - drag.piv[0], drag.y - drag.piv[1]) || 1, d1 = Math.hypot(x - drag.piv[0], y - drag.piv[1]);
        const k = clamp(d1 / d0, 0.05, 20); setKey(tk, P.t, e.shiftKey ? { sy: s0.sy * k } : { sx: s0.sx * k, sy: s0.sy * k });
      }
    }
  });
  const endPtr = (e) => {
    PT.delete(e.pointerId); if (PT.size < 2) pinch = null;
    if (!drag) return;
    if (drag.sim) { if (drag.moved) P.ungrab(); else if (drag.sim.b >= 0) P.slap(drag.sim); drag = null; return; }
    if (drag.touch) {
      clearTimeout(drag.lp);
      if (!drag.moved && !drag.sq && performance.now() - drag.t0 < 350) P.slap(drag.touch);
      P.release(drag.touch);
    }
    if (drag.edit || drag.bump != null) { commit(); renderInsp(); }
    drag = null;
  };
  over.addEventListener('pointerup', endPtr); over.addEventListener('pointercancel', endPtr);
  over.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#zIn').addEventListener('click', () => P.zoomAt(clamp(P.view.s * 1.25, 0.05, 30), P.W / 2, P.H / 2));
  $('#zOut').addEventListener('click', () => P.zoomAt(clamp(P.view.s / 1.25, 0.05, 30), P.W / 2, P.H / 2));
  $('#zFit').addEventListener('click', () => P.fit());

  /* ===================== sobreposição (pivôs, seleção, física) ===================== */
  function drawOverlay() {
    const dpr = P.dpr; if (over.width !== stage.width || over.height !== stage.height) { over.width = stage.width; over.height = stage.height; }
    const c = octx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, P.W, P.H);
    // borda do palco
    const [x0, y0] = P.toScreen(0, 0), [x1, y1] = P.toScreen(proj.w, proj.h);
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.setLineDash([4, 4]); c.strokeRect(x0, y0, x1 - x0, y1 - y0); c.setLineDash([]);
    if (ED.mode === 'sim') { drawSimOverlay(c); return; }
    if (ED.mode === 'test' || ED.mode === 'fx') return;
    const ch = selChar(); if (!ch || !P.roots) return;
    // pivôs e ligações de todas as peças do personagem
    for (const q of ch.parts) {
      const m = P.partMatrix(ch.id + '/' + q.id); if (!m) continue;
      const p = P.toScreen(...M.ap(m, q.x + q.px, q.y + q.py));
      if (q.parent) { const pp = pivotWorld(ch, q.parent), s = P.toScreen(...pp); c.strokeStyle = 'rgba(255,122,208,0.35)'; c.beginPath(); c.moveTo(s[0], s[1]); c.lineTo(p[0], p[1]); c.stroke(); }
      c.fillStyle = q.id === ED.sel.part ? '#ffffff' : 'rgba(255,122,208,0.7)'; c.beginPath(); c.arc(p[0], p[1], q.id === ED.sel.part ? 5 : 3, 0, 7); c.fill();
    }
    const q = selPart();
    if (q) {
      const m = P.partMatrix(ch.id + '/' + q.id);
      if (m) {
        const cs = [[0, 0], [q.w, 0], [q.w, q.h], [0, q.h]].map(([a, b]) => P.toScreen(...M.ap(m, q.x + a, q.y + b)));
        c.strokeStyle = '#ff7ad0'; c.lineWidth = 1.5; c.beginPath(); cs.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.stroke(); c.lineWidth = 1;
        const p = P.toScreen(...M.ap(m, q.x + q.px, q.y + q.py));
        c.strokeStyle = '#fff'; c.beginPath(); c.arc(p[0], p[1], 9, 0, 7); c.moveTo(p[0] - 13, p[1]); c.lineTo(p[0] + 13, p[1]); c.moveTo(p[0], p[1] - 13); c.lineTo(p[0], p[1] + 13); c.stroke();
      }
      if (ED.mode === 'phys') for (const h of bumpHandles(ch, q)) {
        const on = h.i === ED.sel.bump; c.strokeStyle = on ? '#ffd166' : 'rgba(255,209,102,0.6)'; c.lineWidth = on ? 2 : 1;
        c.beginPath(); for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2, b = q.bumps[h.i], pt = h.L(Math.cos(a) * b.rx, Math.sin(a) * b.ry); i ? c.lineTo(...pt) : c.moveTo(...pt); } c.stroke();
        for (const [p, col] of [[h.c, '#ffd166'], [h.rx, '#7ad0ff'], [h.ry, '#7affb0']]) { c.fillStyle = col; c.beginPath(); c.arc(p[0], p[1], 6, 0, 7); c.fill(); }
        c.lineWidth = 1;
      }
    } else if (ED.sel.part === '_root') {
      const p = P.toScreen(...pivotWorld(ch, '_root'));
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(p[0] - 8, p[1] - 8, 16, 16); c.lineWidth = 1;
    }
  }

  /* ===================== modo Testar ===================== */
  function renderTest() {
    const bar = $('#testbar'); bar.hidden = ED.mode !== 'test'; bar.textContent = '';
    if (ED.mode !== 'test') return;
    const acts = el('div', 'acts');
    proj.clips.forEach((c, i) => acts.append(btn(c.name, () => { P.clip = i; P.t = 0; P.playing = true; renderClips(); renderTest(); }, null, i === P.clip ? 'on' : '')));
    bar.append(acts);
    if (proj.skills.length) {
      const sk = el('div', 'acts');
      for (const k of proj.skills) {
        const b = btn(k.icon + ' ' + k.name, () => { const now = performance.now() / 1000; if ((ED.cd[k.id] || 0) > now) return; ED.cd[k.id] = now + k.cd; P.useSkill(k); renderClips(); }, 'Habilidade', 'skill');
        b.append(el('i')); b.dataset.sk = k.id; sk.append(b);
      }
      bar.append(sk);
    }
    const r = el('div', 'row2');
    r.append(btn(P.rec ? '⏹ Parar e salvar' : '⏺ Gravar jogada', toggleRec, 'Grava o que você faz e vira uma animação editável', 'rec' + (P.rec ? ' on' : '')));
    r.append(slider('Velocidade', P.speed, 0.25, 3, 0.05, (v) => { P.speed = v; }));
    const f = slider('Firmeza', P.firm == null ? 0.35 : P.firm, 0, 1, 0.01, (v) => { P.firm = v; });
    r.append(f, btn('↺ do arquivo', () => { P.firm = null; renderTest(); }, 'Usar a firmeza de cada área'));
    bar.append(r);
  }

  /* ===================== salvar / abrir / exportar ===================== */
  const slug = () => (proj.name || 'cena').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').slice(0, 40) || 'cena';
  function saveMoa() { const s = JSON.stringify(pruned()); download(new Blob([s], { type: 'application/json' }), slug() + '.moa'); ED.dirty = false; toast('Salvo: ' + slug() + '.moa (' + (s.length / 1e6).toFixed(1) + ' MB)'); }
  $('#bSave').addEventListener('click', saveMoa);
  $('#bOpen').addEventListener('click', () => $('#fileOpen').click());
  $('#fileOpen').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 100e6) return toast('Arquivo grande demais (máx. 100 MB).');
    try { await setProject(M.sanitize(JSON.parse(await f.text()))); toast('Aberto: ' + proj.name); }
    catch (err) { toast('Não deu para abrir: ' + err.message); }
  });
  $('#bNew').addEventListener('click', () => { if (confirm('Começar um projeto novo? O atual some se não foi salvo.')) setProject(M.newProject()); });
  $('#bUndo').addEventListener('click', undo); $('#bRedo').addEventListener('click', redo);

  function modal(title, body) {
    const m = $('#modal'), box = m.querySelector('.box'); box.textContent = '';
    box.append(el('h2', null, title), body, btn('Fechar', () => { m.hidden = true; }, null, 'close'));
    m.hidden = false;
  }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') e.target.hidden = true; });

  // jogador separado, fora da tela, para gerar quadros no tamanho da cena
  async function offPlayer(maxSide) {
    const k = Math.min(1, maxSide / Math.max(proj.w, proj.h)), w = Math.round(proj.w * k / 2) * 2, h = Math.round(proj.h * k / 2) * 2;
    const cv = el('canvas'); cv.width = w; cv.height = h;
    const X = M.Player(cv, { preserve: true, onSound: () => {} });
    await X.load(JSON.parse(JSON.stringify(pruned()))); X.W = w; X.H = h; X.dpr = 1; X.view = { s: k, ox: 0, oy: 0 }; X.clip = P.clip;
    return { X, cv, w, h };
  }
  function frames(X, fps, n, each) { // pré-roda um ciclo para a física assentar
    const clip = X.proj.clips[X.clip]; X.playing = false;
    for (let i = 0; i < fps * Math.min(clip.dur, 3); i++) { X.t = (i / fps) % clip.dur; X.update(1 / fps); }
    for (let i = 0; i < n; i++) { X.t = Math.min(clip.dur, i / fps); X.update(1 / fps); X.render(); each(i); }
  }
  $('#bExport').addEventListener('click', () => {
    const b = el('div', 'export');
    const clipSel = el('select'); proj.clips.forEach((c, i) => clipSel.append(new Option(c.name, i, false, i === P.clip)));
    const size = el('select'); [[256, 'pequeno 256'], [512, 'médio 512'], [1024, 'grande 1024']].forEach(([v, t]) => size.append(new Option(t, v, false, v === 512)));
    const fps = el('select'); [12, 15, 24, 30].forEach((v) => fps.append(new Option(v + ' qps', v, false, v === 15)));
    const opts = el('div', 'row2'); opts.append(clipSel, size, fps);
    const status = el('p', 'muted');
    const run = (fn) => async () => { status.textContent = 'Gerando…'; try { await fn(); status.textContent = 'Pronto!'; } catch (err) { status.textContent = 'Erro: ' + err.message; } };
    b.append(el('p', null, 'Animação, tamanho e quadros por segundo (para vídeo, GIF e sprite sheet):'), opts,
      btn('📦 Pacote para o jogo (.moa)', () => { saveMoa(); }, 'Abra no jogo: Mapa → 🎬 Minhas cenas → Importar', 'wide'),
      btn('🎥 Vídeo WebM (com som)', run(() => exportVideo(+clipSel.value, +size.value, +fps.value)), 'Grava a animação em vídeo, com os sons', 'wide'),
      btn('🌀 GIF animado', run(() => exportGif(+clipSel.value, +size.value, +fps.value)), 'GIF (até 256 cores)', 'wide'),
      btn('🖼️ Sprite sheet PNG', run(() => exportSheet(+clipSel.value, +size.value, +fps.value)), 'Todos os quadros numa imagem', 'wide'), status);
    modal('📤 Exportar', b);
  });
  async function exportSheet(ci, side, fps) {
    const keep = P.clip; P.clip = ci; const { X, cv, w, h } = await offPlayer(side); P.clip = keep;
    const n = clamp(Math.round(X.proj.clips[ci].dur * fps), 1, 240), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    const k = Math.min(1, 8192 / (cols * w), 8192 / (rows * h)), fw = Math.floor(w * k), fh = Math.floor(h * k);
    const sh = el('canvas'); sh.width = cols * fw; sh.height = rows * fh; const g = sh.getContext('2d'); g.imageSmoothingEnabled = !proj.pixel;
    frames(X, fps, n, (i) => g.drawImage(cv, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh));
    sh.toBlob((bl) => download(bl, `${slug()}_${X.proj.clips[ci].name}_${fw}x${fh}_${n}q.png`), 'image/png');
    X.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  async function exportVideo(ci, side, fps) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('Este navegador não grava vídeo.');
    const keep = P.clip; P.clip = ci; const { X, cv } = await offPlayer(side); P.clip = keep;
    const clip = X.proj.clips[ci], loops = clip.loop ? Math.max(1, Math.ceil(4 / clip.dur)) : 1;
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const stream = cv.captureStream(fps);
    let hum = null;
    try {
      const A = M.ac(), dest = A.createMediaStreamDestination(); X.audioDest = dest; X.onSound = (n) => X.playSound(n);
      hum = A.createOscillator(); const z = A.createGain(); z.gain.value = 0; hum.connect(z); z.connect(dest); hum.start(); // silêncio contínuo: o vídeo não trava sem som
      stream.addTrack(dest.stream.getAudioTracks()[0]);
    } catch (e) { /* sem som */ }
    const type2 = stream.getAudioTracks().length ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'].find((t) => MediaRecorder.isTypeSupported(t)) : null;
    const rec = new MediaRecorder(stream, { mimeType: type2 || type, videoBitsPerSecond: 6e6 }), chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((ok) => { rec.onstop = ok; });
    X.playing = true; X.t = 0; rec.start();
    const total = clip.dur * loops; let last = performance.now(), el2 = 0;
    await new Promise((ok) => { const tick = (now) => { const dt = (now - last) / 1000; last = now; el2 += dt; X.update(dt); X.render(); if (el2 < total) requestAnimationFrame(tick); else ok(); }; requestAnimationFrame(tick); });
    rec.stop(); await done; if (hum) hum.stop();
    download(new Blob(chunks, { type: 'video/webm' }), `${slug()}_${clip.name}.webm`);
    X.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  async function exportGif(ci, side, fps) {
    const keep = P.clip; P.clip = ci; const { X, cv, w, h } = await offPlayer(Math.min(side, 512)); P.clip = keep;
    const n = clamp(Math.round(X.proj.clips[ci].dur * fps), 1, 200), c2 = el('canvas'); c2.width = w; c2.height = h;
    const g = c2.getContext('2d', { willReadFrequently: true }); const fr = [];
    frames(X, fps, n, () => { g.drawImage(cv, 0, 0); fr.push(g.getImageData(0, 0, w, h).data); });
    download(new Blob([gifEncode(fr, w, h, Math.round(100 / fps))], { type: 'image/gif' }), `${slug()}_${X.proj.clips[ci].name}.gif`);
    X.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  // GIF: paleta com as 256 cores mais usadas (15 bits) + LZW
  function gifEncode(frames2, w, h, delay) {
    const cnt = new Uint32Array(32768);
    for (const d of frames2) for (let i = 0; i < d.length; i += 8) cnt[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++;
    const top = [...cnt.keys()].filter((i) => cnt[i]).sort((a, b) => cnt[b] - cnt[a]).slice(0, 256);
    const pal = top.map((c) => [((c >> 10) & 31) * 8 + 4, ((c >> 5) & 31) * 8 + 4, (c & 31) * 8 + 4]);
    while (pal.length < 256) pal.push([0, 0, 0]);
    const map = new Int16Array(32768).fill(-1);
    const near = (c) => { if (map[c] >= 0) return map[c]; const r = ((c >> 10) & 31) * 8 + 4, gg = ((c >> 5) & 31) * 8 + 4, b = (c & 31) * 8 + 4; let bi = 0, bd = 1e9; for (let i = 0; i < 256; i++) { const p = pal[i], d = (p[0] - r) ** 2 + (p[1] - gg) ** 2 + (p[2] - b) ** 2; if (d < bd) { bd = d; bi = i; } } return (map[c] = bi); };
    const out = []; const b8 = (v) => out.push(v & 255), b16 = (v) => { b8(v); b8(v >> 8); };
    'GIF89a'.split('').forEach((c) => b8(c.charCodeAt(0)));
    b16(w); b16(h); b8(0xf7); b8(0); b8(0); for (const p of pal) { b8(p[0]); b8(p[1]); b8(p[2]); }
    b8(0x21); b8(0xff); b8(11); 'NETSCAPE2.0'.split('').forEach((c) => b8(c.charCodeAt(0))); b8(3); b8(1); b16(0); b8(0);
    for (const d of frames2) {
      b8(0x21); b8(0xf9); b8(4); b8(4); b16(delay); b8(0); b8(0);
      b8(0x2c); b16(0); b16(0); b16(w); b16(h); b8(0);
      const idx = new Uint8Array(w * h); for (let i = 0; i < idx.length; i++) { const o = i * 4; idx[i] = near(((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3)); }
      b8(8); const data = lzw(idx);
      for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); b8(n); for (let j = 0; j < n; j++) out.push(data[i + j]); }
      b8(0);
    }
    b8(0x3b); return new Uint8Array(out);
  }
  function lzw(idx) {
    const out = [], CLEAR = 256, EOI = 257; let size = 9, next = 258, acc = 0, nb = 0; const dict = new Map();
    const emit = (c) => { acc |= c << nb; nb += size; while (nb >= 8) { out.push(acc & 255); acc >>>= 8; nb -= 8; } };
    emit(CLEAR); let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = prefix * 256 + k, v = dict.get(key);
      if (v !== undefined) { prefix = v; continue; }
      emit(prefix);
      if (next === 4096) { emit(CLEAR); dict.clear(); next = 258; size = 9; }
      else { if (next >= (1 << size)) size++; dict.set(key, next++); }
      prefix = k;
    }
    emit(prefix); emit(EOI); if (nb > 0) out.push(acc & 255);
    return out;
  }

  /* ===================== ajuda ===================== */
  $('#bHelp').addEventListener('click', () => {
    const b = el('div', 'help');
    const steps = [
      ['1. Escolha', 'Na esquerda: Personagens (todas do jogo, já desmontadas), Cenários (com cenas prontas) e Meus (os que você guardou ou criou).'],
      ['2. 🧩 Montar', 'Toque numa peça e arraste (✥). Use ◎ para pôr o pivô na junta (ombro, quadril, joelho). Na direita escolha o pai de cada peça e a ordem Z (quem fica na frente).'],
      ['3. 🎞️ Animar', 'Escolha o tempo na linha embaixo e arraste a peça: ↻ gira, ✥ move, ⤢ estica. Cada mexida grava uma chave ◆. Várias chaves = movimento. Cada animação vira um botão de interação.'],
      ['4. 🍑 Física', 'Selecione a peça e toque em ➕ Área de física. Arraste o ponto amarelo (centro), o azul (largura) e o verde (altura). Firmeza baixa = balança mais.'],
      ['5. ▶ Testar', 'Toque nos botões das animações. Toque na área = tapa, arrastar = puxar, segurar = apertar.'],
      ['6. 💾 Salvar e 📤 Exportar', 'Salvar gera um arquivo .moa (abre de novo aqui com 📂). Exportar: pacote para o jogo, vídeo WebM, GIF ou sprite sheet.'],
      ['✨ Efeitos e ⚡ habilidades', 'Crie partículas (corações, brilhos, gotas, emoji, imagem), escolha o efeito de cada toque e monte habilidades: animação + efeito + som + empurrão na física, com recarga.'],
      ['⏺ Gravar jogada', 'No ▶ Testar, grave: tudo que você fizer (animações, toques, puxões, habilidades) vira uma animação nova e editável.'],
      ['🖼️ Animar imagem / 🧸 Brinquedo', 'Animar imagem: carrega uma imagem, recorta o fundo e já sai com física e animações. Brinquedo: crie por formas (ou PNG) com Vai-e-vem, Vibrar e Girar.'],
      ['⚙️ Física sem limite', 'No 🍑 Física: dureza (1 = parado), deformação máxima, força e velocidade da cena toda. ⚙️ Gerar cria movimento automático (onda, quique, mola).'],
      ['🎵 Sons', 'Importe MP3/WAV/OGG (modo ✨ Efeitos ou 🎵＋ na linha do tempo). Use com 🔊＋, nos toques e nas habilidades. O vídeo exportado sai com som.'],
      ['📥 Importar PNG/JPG', 'Imagem inteira com física, recortar em peças (desenhe contornos), quadro a quadro (várias imagens ou sprite sheet) ou peças separadas. Também dá para arrastar arquivos para a janela.'],
      ['🦴 Simulador', 'Arraste membros (IK) ou o corpo. 🪂 Ragdoll com gravidade, chão e sofá; 🔗 Encaixe com vai-e-vem que empurra o corpo; 📸 poses salvas viram chave; ⏺ grava a simulação como animação.'],
      ['Atalhos', 'Espaço = tocar/pausar · Ctrl+Z/Ctrl+Y = desfazer/refazer · Ctrl+S = salvar · roda/pinça = zoom · arrastar fundo = mover a vista · Shift ao girar = passos de 15°.'],
    ];
    for (const [t, d] of steps) { b.append(el('h4', null, t), el('p', null, d)); }
    b.append(el('p', 'muted', 'O manual completo está em docs/ANIMADOR.md.'));
    modal('❓ Como usar', b);
  });


  /* ===================== limites da física (cena) ===================== */
  function physLimits() {
    const s = sec('⚙️ Limites da física (cena toda)'), ph = proj.phys;
    s.append(el('p', 'muted', 'Vale para todas as áreas. Dureza 1 = parado; deformação alta = mole ao máximo.'));
    const own = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = ph.firm == null;
    cb.addEventListener('change', () => { ph.firm = cb.checked ? null : 0.35; commit(); refresh(); });
    own.append(cb, ' usar a firmeza de cada área'); s.append(own);
    if (ph.firm != null) s.append(slider('Dureza (1 = parado)', ph.firm, 0, 1, 0.01, (v) => { ph.firm = v; }));
    s.append(slider('Deformação máxima', ph.soft, 0, 8, 0.05, (v) => { ph.soft = v; }),
      slider('Força (toque/inércia)', ph.force, 0, 5, 0.05, (v) => { ph.force = v; }),
      slider('Velocidade da física', ph.speed, 0.1, 3, 0.05, (v) => { ph.speed = v; }));
    const pre = el('div', 'btns');
    for (const [n, v] of [['🪨 Parado', { firm: 1, soft: 1, force: 1, speed: 1 }], ['💪 Durinha', { firm: 0.8, soft: 0.6, force: 1, speed: 1 }],
      ['🍑 Normal', { firm: null, soft: 1, force: 1, speed: 1 }], ['🍮 Mole', { firm: 0.1, soft: 3, force: 1.6, speed: 1 }], ['🌊 Máximo', { firm: 0, soft: 8, force: 3, speed: 1.4 }]]) {
      pre.append(btn(n, () => { Object.assign(ph, v); commit(); refresh(); }));
    }
    s.append(pre);
    return s;
  }

  /* ===================== efeitos, toque e habilidades ===================== */
  const FX_PRESETS = {
    'Corações': { shape: 'heart', color: '#ff4fa8', color2: '#ffd0ea', count: 10, size: 9, speed: 160, spread: 70, dir: -90, grav: -60, life: 1.2, grow: 0.3 },
    'Brilhos': { shape: 'spark', color: '#ffe680', color2: '#ffffff', count: 16, size: 7, speed: 260, spread: 360, dir: 0, grav: 0, life: 0.6, spin: 4 },
    'Gotas': { shape: 'drop', color: '#7ad0ff', color2: '#ffffff', count: 12, size: 6, speed: 220, spread: 120, dir: -90, grav: 900, life: 0.9 },
    'Estrelas': { shape: 'star', color: '#ffd166', color2: '#fff6cc', count: 8, size: 10, speed: 200, spread: 360, dir: 0, grav: 300, life: 1, spin: 3 },
    'Onda de impacto': { shape: 'ring', color: '#ffffff', count: 1, size: 40, speed: 0, spread: 0, grav: 0, life: 0.35, grow: 2 },
    'Marca de mão': { shape: 'img', img: 'im_ico_8', count: 1, size: 18, speed: 0, spread: 0, grav: 0, life: 0.9 },
    'Emoji': { shape: 'text', txt: '💦', count: 6, size: 10, speed: 180, spread: 90, dir: -90, grav: 500, life: 1 },
  };
  function newFx(preset) {
    if (proj.fx.length >= M.LIM.fx) return toast('Máximo de efeitos.');
    const p = Object.assign({ id: M.newId('f'), name: preset }, FX_PRESETS[preset]);
    if (p.img) { const li = LIB.imgs.find((i) => i.id === p.img); if (li) proj.assets[li.id] = { data: li.data }; }
    const f = M.fxDef(p, (id) => !!proj.assets[id]); proj.fx.push(f); ED.fxSel = f.id; commit(); refresh(); return f;
  }
  const fxOptions = (sel, val, none = '— nenhum —') => { sel.append(new Option(none, '')); for (const f of proj.fx) sel.append(new Option(f.name, f.id, false, f.id === val)); };
  function atOptions(sel, val) {
    sel.append(new Option('— meio da cena —', ''));
    for (const ch of proj.chars) {
      sel.append(new Option('🧍 ' + ch.name, ch.id + '/_root', false, val === ch.id + '/_root'));
      for (const q of ch.parts) sel.append(new Option('   ' + ch.name + ' › ' + q.name, ch.id + '/' + q.id, false, val === ch.id + '/' + q.id));
    }
  }
  function fxPanel(box) {
    const s = sec('✨ Efeitos (partículas)');
    s.append(el('p', 'muted', 'Toque no palco para testar o efeito escolhido. Use nos sons/tempo (✨＋), no toque e nas habilidades.'));
    const add = el('select'); add.append(new Option('➕ Novo efeito…', ''));
    for (const k of Object.keys(FX_PRESETS)) add.append(new Option(k, k));
    add.addEventListener('change', () => { if (add.value) newFx(add.value); });
    s.append(add);
    const list = el('div', 'btns');
    for (const f of proj.fx) list.append(btn(f.name, () => { ED.fxSel = f.id; refresh(); }, null, 'fxitem' + (f.id === ED.fxSel ? ' on' : '')));
    s.append(list);
    const f = proj.fx.find((x) => x.id === ED.fxSel);
    if (f) {
      s.append(textIn(f.name, (v) => { f.name = v || 'Efeito'; }));
      const sh = el('select'); for (const k of M.SHAPES) sh.append(new Option({ heart: 'coração', star: 'estrela', spark: 'brilho', drop: 'gota', circle: 'bolinha', ring: 'onda (anel)', text: 'emoji/texto', img: 'imagem' }[k], k, false, k === f.shape));
      sh.addEventListener('change', () => { f.shape = sh.value; commit(); refresh(); });
      const c1 = el('input'); c1.type = 'color'; c1.value = f.color; c1.addEventListener('input', () => { f.color = c1.value; }); c1.addEventListener('change', commit);
      const c2 = el('input'); c2.type = 'color'; c2.value = f.color2; c2.addEventListener('input', () => { f.color2 = c2.value; }); c2.addEventListener('change', commit);
      const r = el('div', 'row2'); r.append(sh, c1, c2); s.append(r);
      if (f.shape === 'text') s.append(textIn(f.txt, (v) => { f.txt = [...v].slice(0, 2).join('') || '💖'; }, 'emoji'));
      if (f.shape === 'img') {
        const im = el('select'); im.append(new Option('— escolha a imagem —', ''));
        for (const i of LIB.imgs) im.append(new Option(i.name, i.id, false, i.id === f.img));
        for (const id of Object.keys(proj.assets)) if (id.startsWith('u')) im.append(new Option('minha ' + id, id, false, id === f.img));
        im.addEventListener('change', () => { const li = LIB.imgs.find((i) => i.id === im.value); if (li) proj.assets[li.id] = { data: li.data }; f.img = im.value || null; commit(); });
        s.append(im);
      }
      s.append(slider('Quantidade', f.count, 1, 200, 1, (v) => { f.count = v; }), slider('Tamanho', f.size, 1, 200, 1, (v) => { f.size = v; }),
        slider('Velocidade', f.speed, 0, 3000, 10, (v) => { f.speed = v; }), slider('Abertura°', f.spread, 0, 360, 1, (v) => { f.spread = v; }),
        slider('Direção°', f.dir, -180, 180, 1, (v) => { f.dir = v; }), slider('Gravidade', f.grav, -3000, 3000, 10, (v) => { f.grav = v; }),
        slider('Duração (s)', f.life, 0.05, 6, 0.05, (v) => { f.life = v; }), slider('Giro', f.spin, -20, 20, 0.1, (v) => { f.spin = v; }),
        slider('Crescer', f.grow, -2, 4, 0.05, (v) => { f.grow = v; }));
      s.append(btn('🗑 Apagar efeito', () => {
        proj.fx = proj.fx.filter((x) => x !== f);
        for (const k of ['slap', 'pull', 'squeeze']) if (proj.touch[k] === f.id) proj.touch[k] = null;
        for (const sk of proj.skills) if (sk.fx === f.id) sk.fx = null;
        for (const c of proj.clips) c.ev = c.ev.filter((e) => e.fx !== f.id || e.s || e.hit).map((e) => { if (e.fx === f.id) delete e.fx; return e; });
        ED.fxSel = null; commit(); refresh();
      }));
    }
    box.append(s);
    // toque
    soundsPanel(box);
    const t = sec('👆 Efeitos e sons de toque');
    for (const [k, n] of [['slap', 'Tapa (toque)'], ['pull', 'Puxar (arrastar)'], ['squeeze', 'Apertar (segurar)']]) {
      const l = el('label', 'num'); l.append(el('span', null, n)); const sel = el('select'); fxOptions(sel, proj.touch[k]);
      sel.addEventListener('change', () => { proj.touch[k] = sel.value || null; commit(); });
      const ss = el('select'); sndOptions(ss, proj.touch['s' + k], '— sem som —');
      ss.addEventListener('change', () => { proj.touch['s' + k] = ss.value || null; commit(); if (ss.value) P.playSound(ss.value); });
      const r = el('div', 'row2'); r.append(sel, ss); l.append(r); t.append(l);
    }
    box.append(t);
    // habilidades
    const h = sec('⚡ Habilidades (botões no Testar e no jogo)');
    h.append(btn('➕ Nova habilidade', () => {
      if (proj.skills.length >= M.LIM.skills) return toast('Máximo de habilidades.');
      const ch = selChar();
      proj.skills.push({ id: M.newId('k'), name: 'Habilidade', icon: '✨', clip: null, fx: proj.fx[0] ? proj.fx[0].id : null, s: 'pop', at: ch ? ch.id + '/_root' : null, push: 1, cd: 1 });
      commit(); refresh();
    }, null, 'wide'));
    for (const sk of proj.skills) {
      const b = el('div', 'bump');
      const r1 = el('div', 'row2'); const ic = textIn(sk.icon, (v) => { sk.icon = [...v].slice(0, 2).join('') || '✨'; }); ic.style.width = '46px';
      r1.append(ic, textIn(sk.name, (v) => { sk.name = v || 'Habilidade'; })); b.append(r1);
      const mk = (label, sel, fn) => { const l = el('label', 'num'); l.append(el('span', null, label), sel); sel.addEventListener('change', () => { fn(sel.value || null); commit(); }); return l; };
      const cs = el('select'); cs.append(new Option('— sem animação —', '')); for (const c of proj.clips) cs.append(new Option(c.name, c.id, false, c.id === sk.clip));
      const fs = el('select'); fxOptions(fs, sk.fx);
      const ss = el('select'); sndOptions(ss, sk.s, '— sem som —');
      const as = el('select'); atOptions(as, sk.at);
      b.append(mk('Animação', cs, (v) => { sk.clip = v; }), mk('Efeito', fs, (v) => { sk.fx = v; }), mk('Som', ss, (v) => { sk.s = v; }), mk('Onde (efeito e empurrão)', as, (v) => { sk.at = v; }),
        slider('Empurrão na física', sk.push, 0, 5, 0.05, (v) => { sk.push = v; }), slider('Recarga (s)', sk.cd, 0, 60, 0.5, (v) => { sk.cd = v; }));
      const bt = el('div', 'btns'); bt.append(btn('▶ Usar', () => P.useSkill(sk)), btn('🗑', () => { proj.skills = proj.skills.filter((x) => x !== sk); commit(); refresh(); }));
      b.append(bt); h.append(b);
    }
    box.append(h);
  }
  function renderFxSel() {
    const s = $('#fxSel'); s.textContent = ''; fxOptions(s, ED.fxSel, '— efeito —');
  }
  $('#fxSel').addEventListener('change', (e) => { ED.fxSel = e.target.value || null; });
  $('#fxAdd').addEventListener('click', () => {
    const f = proj.fx.find((x) => x.id === $('#fxSel').value);
    if (!f) return toast('Crie um efeito no modo ✨ Efeitos primeiro.');
    const c = curClip(); if (c.ev.length >= M.LIM.ev) return;
    const o = { t: snapT(P.t), fx: f.id }; if (trackKey()) o.at = trackKey();
    c.ev.push(o); c.ev.sort((a, b) => a.t - b.t); P.emit(f, o.at ? P.atPoint(o.at, -1) : [proj.w / 2, proj.h / 2], true); commit(); ED.tlDirty = true;
  });

  /* ===================== gravar a jogada (vira animação editável) ===================== */
  function toggleRec() {
    if (!P.rec) { P.startRec(); if (ED.mode === 'test') P.playing = true; toast('⏺ Gravando: toque, puxe, use as habilidades e troque de animação.'); refresh(); return; }
    const n = proj.clips.filter((c) => c.name.startsWith('Gravação')).length + 1, clip = P.stopRec('Gravação ' + n);
    if (!clip) { renderTest(); return toast('Gravação curta demais.'); }
    const nk = proj.clips.reduce((a, c) => a + Object.values(c.tracks).reduce((b, k) => b + k.length, 0), 0) + Object.values(clip.tracks).reduce((b, k) => b + k.length, 0);
    if (nk > M.LIM.keys || proj.clips.length >= M.LIM.clips) { renderTest(); return toast('Gravação grande demais (limite de chaves/animações).'); }
    proj.clips.push(clip); P.clip = proj.clips.length - 1; P.t = 0; commit();
    toast('Gravação salva como animação "' + clip.name + '" (' + clip.dur.toFixed(1) + 's). Edite no 🎞️ Animar.'); setMode('anim');
  }

  /* ===================== gerar movimento (animação por física) ===================== */
  $('#genBtn').addEventListener('click', () => {
    const tk = trackKey(); if (!tk) return toast('Selecione uma peça ou o personagem (🧍).');
    const b = el('div');
    const type = el('select');
    [['r', 'Balançar (giro)'], ['y', 'Quicar (sobe e desce)'], ['x', 'Vai-e-vem (lado)'], ['s', 'Pulsar (escala)'], ['shake', 'Tremer / vibrar']].forEach(([v, n]) => type.append(new Option(n, v)));
    const V = { amp: 8, n: 2, damp: false, phase: 0 };
    const dmp = el('label', 'chk'), dc = el('input'); dc.type = 'checkbox'; dmp.append(dc, ' amortecido (como mola: começa forte e para)');
    dc.addEventListener('change', () => { V.damp = dc.checked; });
    b.append(el('p', 'muted', 'Cria as chaves sozinho na animação atual (' + curClip().name + '), em ' + (ED.sel.part === '_root' ? 'o personagem inteiro' : 'a peça selecionada') + '.'),
      type, slider('Força (graus/pixels/%)', V.amp, 0, 60, 0.5, (v) => { V.amp = v; }), slider('Repetições', V.n, 1, 12, 1, (v) => { V.n = v; }),
      slider('Atraso (fase)', V.phase, 0, 1, 0.05, (v) => { V.phase = v; }), dmp,
      btn('⚙️ Gerar', () => {
        const c = curClip(), d = c.dur, ty = type.value, base = sampled(tk, 0);
        delete c.tracks[tk];
        if (ty === 'shake') {
          for (let i = 0; i <= Math.round(d * FPS); i++) { const t = i / FPS, a = V.damp ? V.amp * Math.exp((-3 * t) / d) : V.amp; setKey(tk, t, { x: base.x + (i % 2 ? 1 : -1) * a * 0.3, y: base.y + (Math.random() - 0.5) * a * 0.2, e: 'linear' }); }
        } else {
          const steps = V.n * 2;
          for (let i = 0; i <= steps; i++) {
            const t = (((i / steps) + V.phase / steps) % 1.0001) * d, sign = i % 2 ? 1 : -1, a = (V.damp ? V.amp * Math.exp((-3 * i) / steps) : V.amp) * (i === 0 || i === steps ? (V.damp ? 1 : 1) : 1);
            const v = ty === 'r' ? { r: base.r + sign * a } : ty === 'x' ? { x: base.x + sign * a } : ty === 'y' ? { y: base.y - (i % 2 ? a : 0) } : { sx: base.sx * (1 + (i % 2 ? a / 100 : 0)), sy: base.sy * (1 + (i % 2 ? a / 100 : 0)) };
            setKey(tk, Math.min(d, t), Object.assign(v, { e: 'ease' }));
          }
          if (c.loop) { const ks = c.tracks[tk]; const f = Object.assign({}, ks[0], { t: d }); ks.push(f); ks.sort((a, b2) => a.t - b2.t); }
        }
        commit(); refresh(); $('#modal').hidden = true; P.playing = true; $('#tPlay').textContent = '⏸';
      }, null, 'wide'));
    modal('⚙️ Gerar movimento', b);
  });

  /* ===================== editor de brinquedos ===================== */
  function drawToy(T) {
    const L = T.len, W = T.thick, cv = L * 0.25 * T.curve;
    const baseH = T.base === 'handle' ? W * 1.4 : T.base === 'ring' ? W * 1.1 : T.base === 'flat' ? W * 0.4 : 4;
    const pad = 6, cw = Math.ceil(Math.max(W * (T.base === 'flat' ? 1.7 : 1.4), W * 1.4 + Math.abs(cv) * 2) + pad * 2), ch = Math.ceil(L + baseH + W * 0.3 + pad * 2);
    const c = el('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d');
    const cx = cw / 2 - cv / 2, y0 = ch - pad - baseH, N = 40;
    const P2 = []; for (let i = 0; i <= N; i++) { const t = i / N; P2.push([cx + cv * t * t, y0 - L * t, (W / 2) * (1 - T.taper * t) * (T.tip === 'bulb' && t > 0.8 ? 1 + (t - 0.8) * 1.6 : 1)]); }
    const gr = g.createLinearGradient(cx - W, 0, cx + W, 0);
    gr.addColorStop(0, T.color); gr.addColorStop(0.35, T.color2); gr.addColorStop(0.6, T.color); gr.addColorStop(1, '#2a0d24');
    g.globalAlpha = T.alpha; g.fillStyle = gr;
    // base
    if (T.base === 'flat') { g.beginPath(); g.ellipse(cx, y0 + baseH * 0.5, W * 0.85, baseH * 0.55, 0, 0, 6.283); g.fill(); }
    else if (T.base === 'ring') { g.strokeStyle = gr; g.lineWidth = W * 0.22; g.beginPath(); g.arc(cx, y0 + baseH * 0.5, W * 0.4, 0, 6.283); g.stroke(); }
    else if (T.base === 'handle') { g.beginPath(); g.roundRect(cx - W * 0.33, y0 - 2, W * 0.66, baseH, W * 0.2); g.fill(); }
    // corpo
    g.beginPath();
    P2.forEach(([x, y, r], i) => (i ? g.lineTo(x - r, y) : g.moveTo(x - r, y)));
    const [tx, ty, tr] = P2[N];
    if (T.tip === 'point') g.lineTo(tx, ty - tr * 1.6);
    else if (T.tip === 'flat') { g.lineTo(tx - tr, ty); g.lineTo(tx + tr, ty); }
    else g.arc(tx, ty, tr, Math.PI, 0);
    for (let i = N; i >= 0; i--) g.lineTo(P2[i][0] + P2[i][2], P2[i][1]);
    g.closePath(); g.fill();
    // anéis
    g.strokeStyle = 'rgba(40,10,40,0.35)'; g.lineWidth = Math.max(1, W * 0.05);
    for (let k = 1; k <= T.ridges; k++) { const [x, y, r] = P2[Math.round((k / (T.ridges + 1)) * N * 0.9)]; g.beginPath(); g.ellipse(x, y, r, r * 0.22, 0, 0, Math.PI); g.stroke(); }
    // brilho
    g.globalAlpha = T.alpha * T.gloss * 0.7; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1, W * 0.1); g.lineCap = 'round';
    g.beginPath(); P2.slice(4, N - 3).forEach(([x, y, r], i) => (i ? g.lineTo(x - r * 0.45, y) : g.moveTo(x - r * 0.45, y))); g.stroke();
    return c;
  }
  function toyChar(T, data, w, h) {
    const id = M.newId('t');
    const clips = [
      { name: 'Vai-e-vem', dur: 0.6, loop: true, tracks: { corpo: [{ t: 0, y: 0 }, { t: 0.3, y: -T.len * 0.3 }, { t: 0.6, y: 0 }] }, ev: [] },
      { name: 'Vibrar', dur: 0.25, loop: true, tracks: { corpo: Array.from({ length: 7 }, (_, i) => ({ t: (i / 6) * 0.25, x: i % 2 ? 1.5 : -1.5, e: 'linear' })) }, ev: [] },
      { name: 'Girar', dur: 1.2, loop: true, tracks: { corpo: [{ t: 0, r: -15 }, { t: 0.6, r: 15 }, { t: 1.2, r: -15 }] }, ev: [] },
    ];
    return { id, name: 'Brinquedo', group: 'Objetos', assets: { [id]: data }, keepIdle: true,
      parts: [{ id: 'corpo', name: 'corpo', imgs: [id], x: -w / 2, y: -h, w, h, px: w / 2, py: h, parent: null, z: 2, vis: true, grid: [2, 6], sway: 0, bumps: [], toy: T }], clips };
  }
  $('#bToy').addEventListener('click', () => {
    const q = selPart(), editing = q && q.toy ? q : null;
    const T = M.toyParams(editing ? editing.toy : {});
    const b = el('div'); const prev = el('canvas', 'prev');
    const redraw = () => { const c = drawToy(T); prev.width = c.width; prev.height = c.height; prev.getContext('2d').drawImage(c, 0, 0); prev.style.height = Math.min(260, c.height) + 'px'; prev.style.width = 'auto'; };
    const sel = (label, opts, key) => { const l = el('label', 'num'); const s = el('select'); opts.forEach(([v, n]) => s.append(new Option(n, v, false, T[key] === v))); s.addEventListener('change', () => { T[key] = s.value; redraw(); }); l.append(el('span', null, label), s); return l; };
    const col = (key) => { const i = el('input'); i.type = 'color'; i.value = T[key]; i.addEventListener('input', () => { T[key] = i.value; redraw(); }); return i; };
    const sl = (label, key, a, z, st) => { const l = slider(label, T[key], a, z, st, (v) => { T[key] = v; redraw(); }); l.querySelector('input').addEventListener('change', (e) => e.stopImmediatePropagation(), true); return l; };
    const r = el('div', 'row2'); r.append(sel('Ponta', [['round', 'redonda'], ['point', 'fina'], ['bulb', 'cabeçuda'], ['flat', 'reta']], 'tip'),
      sel('Base', [['none', 'sem'], ['flat', 'ventosa'], ['ring', 'argola'], ['handle', 'cabo']], 'base'), col('color'), col('color2'));
    b.append(prev, r, sl('Comprimento', 'len', 40, 600, 1), sl('Grossura', 'thick', 6, 160, 1), sl('Curva', 'curve', -1, 1, 0.01), sl('Afinar na ponta', 'taper', 0, 0.8, 0.01),
      sl('Anéis', 'ridges', 0, 12, 1), sl('Transparência', 'alpha', 0.15, 1, 0.01), sl('Brilho', 'gloss', 0, 1, 0.01));
    const make = async () => {
      const c = drawToy(T), data = c.toDataURL('image/png');
      if (editing) {
        const aid = editing.imgs[0]; proj.assets[aid] = { data }; const k = c.width / editing.w;
        editing.toy = M.toyParams(T); const ax = editing.x + editing.px, ay = editing.y + editing.py;
        editing.w = c.width; editing.h = c.height; editing.px = c.width / 2; editing.py = c.height; editing.x = ax - editing.px; editing.y = ay - editing.py;
        void k; await P.load(proj); commit(); refresh(); toast('Brinquedo atualizado.');
      } else { await addChar(toyChar(M.toyParams(T), data, c.width, c.height), { s: 1 }); toast('Brinquedo criado: gire com ↻ no 🧩 Montar (personagem 🧍) e use Vai-e-vem/Vibrar/Girar.'); }
      $('#modal').hidden = true;
    };
    b.append(btn(editing ? '✔ Atualizar brinquedo' : '🧸 Criar brinquedo', make, null, 'wide'),
      btn('📁 Usar meu PNG como brinquedo', () => { ED.toyPng = true; $('#fileAnim').click(); }, null, 'wide'),
      el('p', 'muted', 'O ponto de encaixe é a base (pivô). Os movimentos andam na direção da ponta, então é só girar o brinquedo.'));
    modal(editing ? '🧸 Editar brinquedo' : '🧸 Novo brinquedo', b); redraw();
  });

  /* ===================== animar imagem (importar uma imagem e dar vida) ===================== */
  function removeBg(img, tol) { // inunda a partir da borda com cores parecidas
    const w = img.width, h = img.height, d = img.data, seen = new Uint8Array(w * h), q = new Int32Array(w * h);
    let qh = 0, qt = 0; const t2 = (tol * 2.2) ** 2;
    const push = (i) => { if (!seen[i]) { seen[i] = 1; q[qt++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qh < qt) {
      const i = q[qh++], x = i % w, o = i * 4; d[o + 3] = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1]) {
        if (j < 0 || seen[j]) continue;
        const p = j * 4, dr = d[p] - d[o], dg = d[p + 1] - d[o + 1], db = d[p + 2] - d[o + 2];
        if (d[p + 3] < 128 || dr * dr + dg * dg + db * db < t2) push(j);
      }
    }
  }
  const PRESETS_IMG = {
    'Respirar': { dur: 2.4, tracks: { _root: [{ t: 0, sy: 1 }, { t: 1.2, sy: 1.015 }, { t: 2.4, sy: 1 }] } },
    'Twerk': { dur: 0.5, tracks: { _root: [{ t: 0, y: 0, r: -2 }, { t: 0.25, y: -7, r: 2 }, { t: 0.5, y: 0, r: -2 }] }, ev: [{ t: 0.25, s: 'slap' }] },
    'Pounding': { dur: 0.6, tracks: { _root: [{ t: 0, y: 0, sy: 1 }, { t: 0.12, y: -5, sy: 0.96, e: 'out' }, { t: 0.6, y: 0, sy: 1 }] }, ev: [{ t: 0.1, s: 'slap' }] },
    'Rebolar': { dur: 1.2, tracks: { _root: [{ t: 0, r: -4 }, { t: 0.6, r: 4 }, { t: 1.2, r: -4 }] } },
    'Quicar': { dur: 0.7, tracks: { _root: [{ t: 0, y: 0, sy: 1 }, { t: 0.25, y: -28, sy: 1.03, e: 'in' }, { t: 0.5, y: 0, sy: 0.93 }, { t: 0.7, y: 0, sy: 1 }] }, ev: [{ t: 0.5, s: 'thump' }] },
  };
  function animWizard(srcData, name) {
    const b = el('div'); const img = new Image(); const prev = el('canvas', 'prev');
    const V = { tol: 0, glutes: true, chest: false, clips: { Respirar: true, Twerk: true, Pounding: true, Rebolar: false, Quicar: false } };
    let out = null;
    const redo = () => {
      if (!img.width) return;
      const k = Math.min(1, MAX_IMG / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = el('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h); if (V.tol > 0) removeBg(d, V.tol);
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d.data[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
      g.putImageData(d, 0, 0);
      const cw = x1 - x0 + 1, chh = y1 - y0 + 1; const o = el('canvas'); o.width = cw; o.height = chh; o.getContext('2d').drawImage(c, x0, y0, cw, chh, 0, 0, cw, chh);
      out = o; prev.width = cw; prev.height = chh; const pg = prev.getContext('2d'); pg.drawImage(o, 0, 0);
      pg.strokeStyle = '#ffd166'; pg.lineWidth = Math.max(2, cw / 150);
      for (const [x, y, rx, ry] of areas(cw, chh)) { pg.beginPath(); pg.ellipse(x, y, rx, ry, 0, 0, 6.283); pg.stroke(); }
      prev.style.width = '100%'; prev.style.height = 'auto';
    };
    const areas = (w, h) => [...(V.glutes ? [[0.36 * w, 0.58 * h, 0.15 * w, 0.17 * h], [0.64 * w, 0.58 * h, 0.15 * w, 0.17 * h]] : []),
      ...(V.chest ? [[0.4 * w, 0.3 * h, 0.1 * w, 0.08 * h], [0.6 * w, 0.3 * h, 0.1 * w, 0.08 * h]] : [])];
    img.onload = redo; img.src = srcData;
    const chk = (label, get, set) => { const l = el('label'); const i = el('input'); i.type = 'checkbox'; i.checked = get(); i.addEventListener('change', () => { set(i.checked); redo(); }); l.append(i, label); return l; };
    const chips = el('div', 'chips'); for (const n of Object.keys(PRESETS_IMG)) chips.append(chk(n, () => V.clips[n], (v) => { V.clips[n] = v; }));
    const areasRow = el('div', 'chips'); areasRow.append(chk('🍑 2 áreas em baixo (glúteos)', () => V.glutes, (v) => { V.glutes = v; }), chk('2 áreas em cima (peito)', () => V.chest, (v) => { V.chest = v; }));
    const sl = slider('Recortar fundo (0 = não)', 0, 0, 60, 1, (v) => { V.tol = v; clearTimeout(sl.h); sl.h = setTimeout(redo, 120); });
    b.append(prev, sl, el('small', 'muted', 'Física (amarelo = áreas; ajuste depois no 🍑 Física):'), areasRow, el('small', 'muted', 'Animações prontas:'), chips,
      btn('✨ Animar esta imagem', async () => {
        if (!out) return;
        const w = out.width, h = out.height, k = Math.min(1, 400 / Math.max(w, h)), id = M.newId('u');
        const src = { id, name: (name || 'Imagem').slice(0, 40), assets: { [id]: out.toDataURL('image/png') }, keepIdle: false,
          parts: [{ id: 'corpo', name: 'corpo', imgs: [id], x: -w / 2, y: -h, w, h, px: w / 2, py: h, parent: null, z: 0, vis: true, grid: [12, 12], sway: 0,
            bumps: areas(w, h).map(([x, y, rx, ry]) => ({ cx: x, cy: y, rx, ry, a: 0, f: 0.35, m: 1 })) }],
          clips: Object.keys(PRESETS_IMG).filter((n) => V.clips[n]).map((n) => Object.assign({ name: n, loop: true, ev: [] }, JSON.parse(JSON.stringify(PRESETS_IMG[n])))) };
        void k; await addChar(src); $('#modal').hidden = true; setMode('phys');
        toast('Pronto! Ajuste as áreas de física (arraste os pontos) e teste no ▶.');
      }, null, 'wide'));
    modal('🖼️ Animar imagem', b);
  }
  $('#fileAnim').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 30e6) return toast('Use PNG, JPG ou WEBP de até 30 MB.');
    const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
    if (ED.toyPng) {
      ED.toyPng = false; const im = await fileToPng(f).catch((er) => toast(er.message)); if (!im) return;
      await addChar(toyChar(M.toyParams({ len: im.h }), im.data, im.w, im.h), { s: 1 });
      const ch = proj.chars[proj.chars.length - 1]; delete ch.parts[0].toy; $('#modal').hidden = true; refresh(); return;
    }
    animWizard(data, f.name.replace(/\.[^.]+$/, ''));
  });

  /* ===================== biblioteca de imagens ===================== */
  async function userImgs() { return DB.all('imgs').catch(() => []); }
  function imgActions(im) {
    const b = el('div'); const p = el('img', 'prev'); p.src = im.data; p.alt = '';
    const useAsset = () => { const id = im.id.startsWith('im_') ? im.id : 'u' + im.id.replace(/[^A-Za-z0-9]/g, '').slice(-20); proj.assets[id] = { data: im.data }; return id; };
    b.append(p,
      btn('🖼️ Usar como fundo', async () => { proj.bg.asset = useAsset(); await P.load(proj); commit(); $('#modal').hidden = true; }, null, 'wide'),
      btn('✨ Animar esta imagem (física + animações)', () => animWizard(im.data, im.name), null, 'wide'),
      btn('🧩 Virar peça do personagem selecionado', async () => {
        const ch = selChar(); if (!ch) return toast('Selecione um personagem.');
        const id = useAsset(), i2 = new Image(); i2.src = im.data; await i2.decode().catch(() => {});
        const w = i2.width || 64, h = i2.height || 64, pid = M.newId('p');
        ch.parts.push({ id: pid, name: im.name.slice(0, 40), imgs: [id], x: -w / 2, y: -h, w, h, px: w / 2, py: h / 2, parent: null, z: ch.parts.length, vis: true, grid: [4, 4], sway: 0, bumps: [] });
        ED.sel = { char: ch.id, part: pid, bump: -1 }; await P.load(proj); commit(); refresh(); $('#modal').hidden = true;
      }, null, 'wide'),
      btn('✨ Usar no efeito selecionado', () => {
        const f = proj.fx.find((x) => x.id === ED.fxSel); if (!f) return toast('Selecione um efeito no modo ✨ Efeitos.');
        f.shape = 'img'; f.img = useAsset(); commit(); refresh(); $('#modal').hidden = true;
      }, null, 'wide'));
    modal(im.name, b);
  }
  $('#fileLibImg').addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, 40); e.target.value = '';
    for (const f of files) { try { const im = await fileToPng(f); const id = M.newId('l'); await DB.put('imgs', id, { id, name: im.name, data: im.data }); } catch (er) { toast(er.message); } }
    renderLib();
  });


  /* ===================== sons (prontos + importados) ===================== */
  const SND_PT = { slap: 'tapa', thump: 'batida', sigh: 'suspiro', kiss: 'beijo', pop: 'pop', moan: 'gemido' };
  const sndName = (id) => SND_PT[id] || ((proj.sounds.find((x) => x.id === id) || {}).name) || id;
  function sndOptions(sel, val, none) {
    if (none) sel.append(new Option(none, ''));
    const g1 = el('optgroup'); g1.label = 'Prontos'; for (const n of M.SNDS) g1.append(new Option(SND_PT[n], n, false, n === val)); sel.append(g1);
    if (proj.sounds.length) { const g2 = el('optgroup'); g2.label = 'Meus sons'; for (const so of proj.sounds) g2.append(new Option('🎵 ' + so.name, so.id, false, so.id === val)); sel.append(g2); }
  }
  function renderSndSel() { const s = $('#sndSel'), v = s.value || 'slap'; s.textContent = ''; sndOptions(s, v); if (!s.value) s.value = 'slap'; }
  $('#sndImp').addEventListener('click', () => $('#fileSnd').click());
  $('#fileSnd').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    let last = null;
    for (const f of files) {
      if (proj.sounds.length >= M.LIM.sounds) { toast('Máximo de ' + M.LIM.sounds + ' sons.'); break; }
      if (!/^audio\//.test(f.type) || f.size > 5e6) { toast(f.name + ': use MP3, WAV, OGG ou M4A de até 5 MB.'); continue; }
      let data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
      data = data.replace(/^data:audio\/[^;]+;/, (m) => (M.AUD_RE.test(m + 'base64,AA') ? m : 'data:audio/mpeg;'));
      if (!M.AUD_RE.test(data)) { toast(f.name + ': formato não aceito.'); continue; }
      try { await M.ac().decodeAudioData(b64(data)); } catch (er) { toast(f.name + ': o navegador não conseguiu ler este som.'); continue; }
      const aid = M.newId('a'), sid = M.newId('s'); proj.assets[aid] = { data };
      proj.sounds.push({ id: sid, name: f.name.replace(/\.[^.]+$/, '').replace(/[<>]/g, '').slice(0, 40) || 'Som', asset: aid, vol: 1 }); last = sid;
    }
    if (!last) return;
    await P.load(proj); commit(); refresh(); $('#sndSel').value = last; P.playSound(last); toast('Som importado. Use 🔊＋ na linha do tempo, nas habilidades ou nos toques.');
  });
  function b64(data) { const b = atob(data.slice(data.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function soundsPanel(box) {
    const s = sec('🎵 Sons');
    s.append(el('p', 'muted', 'Importe MP3/WAV/OGG/M4A (até 5 MB cada). Use na linha do tempo (🔊＋), nos toques e nas habilidades. Saem também no vídeo exportado.'),
      btn('📁 Importar sons…', () => $('#fileSnd').click(), null, 'wide'));
    const pre = el('div', 'btns'); for (const n of M.SNDS) pre.append(btn('▶ ' + SND_PT[n], () => P.playSound(n))); s.append(pre);
    for (const so of proj.sounds) {
      const b = el('div', 'bump');
      b.append(textIn(so.name, (v) => { so.name = v || 'Som'; }), slider('Volume', so.vol, 0, 2, 0.05, (v) => { so.vol = v; }));
      const bt = el('div', 'btns');
      bt.append(btn('▶ Ouvir', () => P.playSound(so.id)), btn('🗑', () => {
        if (!confirm('Apagar o som "' + so.name + '"?')) return;
        proj.sounds = proj.sounds.filter((x) => x !== so);
        for (const c of proj.clips) c.ev = c.ev.filter((e) => e.s !== so.id || e.fx || e.hit).map((e) => { if (e.s === so.id) delete e.s; return e; });
        for (const k of proj.skills) if (k.s === so.id) k.s = null;
        for (const k of ['sslap', 'spull', 'ssqueeze']) if (proj.touch[k] === so.id) proj.touch[k] = null;
        commit(); refresh();
      }));
      b.append(bt); s.append(b);
    }
    box.append(s);
  }

  /* ===================== 📥 importar PNG/JPG para animar ===================== */
  const readURL = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  const okImg = (f) => /^image\/(png|jpeg|webp)$/.test(f.type) && f.size <= 30e6;
  const loadImg = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Imagem inválida.')); i.src = src; });
  function importHub(files) {
    files = (files || []).filter(okImg);
    const b = el('div');
    const go = (fn) => () => { if (files.length) fn(files); else { ED.pick = fn; $('#fileImp').click(); } };
    b.append(el('p', 'muted', files.length ? files.length + ' imagem(ns) escolhida(s). Como quer animar?' : 'PNG ou JPG (também WEBP). Você também pode arrastar os arquivos para a janela.'),
      btn('🖼️ Animar a imagem inteira (física + animações prontas)', go(async (fs) => animWizard(await readURL(fs[0]), fs[0].name.replace(/\.[^.]+$/, ''))), 'Uma imagem vira um personagem com física', 'wide'),
      btn('✂️ Recortar em peças (cabeça, braço, coxa…)', go(async (fs) => cutWizard(await readURL(fs[0]), fs[0].name.replace(/\.[^.]+$/, ''))), 'Desenhe os recortes e anime cada peça', 'wide'),
      btn('🎞️ Vários quadros / sprite sheet (quadro a quadro)', go((fs) => framesWizard(fs)), 'Várias imagens ou uma folha de quadros', 'wide'),
      btn('🧩 Peças já separadas (um PNG por peça)', go(async (fs) => { ED.newChar = true; await addPieces(fs); $('#modal').hidden = true; }), 'Monte no 🧩 Montar', 'wide'),
      btn('🌄 Usar como fundo da cena', go(async (fs) => { const im = await fileToPng(fs[0]); const aid = M.newId('b'); proj.assets[aid] = { data: im.data }; proj.bg.asset = aid; await P.load(proj); commit(); $('#modal').hidden = true; }), null, 'wide'));
    modal('📥 Importar PNG/JPG', b);
  }
  $('#fileImp').addEventListener('change', async (e) => { const fs = [...e.target.files]; e.target.value = ''; const fn = ED.pick; ED.pick = null; if (fn && fs.length) { const ok = fs.filter(okImg); if (!ok.length) return toast('Use PNG, JPG ou WEBP de até 30 MB.'); fn(ok); } });
  $('#bAnimImg').addEventListener('click', () => importHub([]));
  // arrastar e soltar: imagens -> importar; .moa -> abrir projeto
  window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop'); });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  window.addEventListener('drop', async (e) => {
    e.preventDefault(); document.body.classList.remove('drop');
    const fs = [...(e.dataTransfer && e.dataTransfer.files || [])]; if (!fs.length) return;
    const moa = fs.find((f) => /\.(moa|json)$/i.test(f.name));
    if (moa) { if (moa.size > 100e6) return toast('Arquivo grande demais.'); try { await setProject(M.sanitize(JSON.parse(await moa.text()))); toast('Aberto: ' + proj.name); } catch (er) { toast('Não deu para abrir: ' + er.message); } return; }
    const snd = fs.filter((f) => /^audio\//.test(f.type));
    if (snd.length) { const dt = new DataTransfer(); snd.forEach((f) => dt.items.add(f)); $('#fileSnd').files = dt.files; $('#fileSnd').dispatchEvent(new Event('change')); }
    const imgs = fs.filter(okImg); if (imgs.length) importHub(imgs);
  });

  /* ---- vários quadros: imagens soltas ou sprite sheet -> uma peça com quadros + animação ---- */
  async function framesWizard(files) {
    const srcs = [];
    for (const f of files.slice(0, M.LIM.imgs)) srcs.push(await loadImg(await readURL(f)));
    const b = el('div'); const prev = el('canvas', 'prev');
    const V = { cols: srcs.length > 1 ? 1 : 4, rows: 1, fps: 10, tol: 0, loop: true, glutes: false };
    let frames = [];
    const build = () => {
      frames = [];
      const cells = [];
      if (srcs.length > 1) srcs.forEach((im) => cells.push([im, 0, 0, im.width, im.height]));
      else { const im = srcs[0], cw = Math.floor(im.width / V.cols), chh = Math.floor(im.height / V.rows); for (let r = 0; r < V.rows; r++) for (let c = 0; c < V.cols; c++) cells.push([im, c * cw, r * chh, cw, chh]); }
      const W = Math.max(...cells.map((c) => c[3])), H = Math.max(...cells.map((c) => c[4])), k = Math.min(1, 512 / Math.max(W, H));
      const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
      for (const [im, x, y, cw, chh] of cells.slice(0, M.LIM.imgs)) {
        const c = el('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, x, y, cw, chh, (w - cw * k) / 2, h - chh * k, cw * k, chh * k);
        if (V.tol > 0) { const d = g.getImageData(0, 0, w, h); removeBg(d, V.tol); g.putImageData(d, 0, 0); }
        frames.push(c);
      }
      const n = frames.length, cols = Math.min(n, 6), tw = Math.min(90, 520 / cols), th = (tw * h) / w;
      prev.width = cols * tw; prev.height = Math.ceil(n / cols) * th; const pg = prev.getContext('2d');
      frames.forEach((c, i) => { pg.drawImage(c, (i % cols) * tw, Math.floor(i / cols) * th, tw, th); pg.strokeStyle = '#4b3780'; pg.strokeRect((i % cols) * tw, Math.floor(i / cols) * th, tw, th); });
      prev.style.width = '100%'; prev.style.height = 'auto'; info.textContent = n + ' quadros de ' + w + '×' + h + ' px';
    };
    const info = el('small', 'muted');
    const regrid = () => { clearTimeout(regrid.h); regrid.h = setTimeout(build, 120); };
    b.append(prev, info);
    if (srcs.length === 1) {
      const r = el('div', 'row2');
      r.append(numIn('colunas', V.cols, 1, (v) => { V.cols = Math.round(clamp(v, 1, 16)); regrid(); }, { min: 1, max: 16 }), numIn('linhas', V.rows, 1, (v) => { V.rows = Math.round(clamp(v, 1, 16)); regrid(); }, { min: 1, max: 16 }));
      b.append(el('small', 'muted', 'Sprite sheet: diga quantas colunas e linhas de quadros tem a folha.'), r);
    }
    const lp = el('label', 'chk'), lc = el('input'); lc.type = 'checkbox'; lc.checked = true; lc.addEventListener('change', () => { V.loop = lc.checked; }); lp.append(lc, ' repetir');
    const gl2 = el('label', 'chk'), gc = el('input'); gc.type = 'checkbox'; gc.addEventListener('change', () => { V.glutes = gc.checked; }); gl2.append(gc, ' 🍑 física nos glúteos');
    b.append(slider('Recortar fundo (0 = não)', 0, 0, 60, 1, (v) => { V.tol = v; regrid(); }), slider('Quadros por segundo', V.fps, 1, 30, 1, (v) => { V.fps = v; }), lp, gl2,
      btn('🎞️ Criar animação quadro a quadro', async () => {
        if (!frames.length) return;
        const w = frames[0].width, h = frames[0].height, assets = {}, imgs = [];
        for (const c of frames) { const id = M.newId('q'); assets[id] = c.toDataURL('image/png'); imgs.push(id); }
        const n = imgs.length, dur = n / V.fps, keys = imgs.map((_, i) => ({ t: Math.round((i / V.fps) * 1000) / 1000, f: i, e: 'step' }));
        keys.push({ t: Math.round(dur * 1000) / 1000, f: V.loop ? 0 : n - 1, e: 'step' });
        const bumps = V.glutes ? [[0.36, 0.58], [0.64, 0.58]].map(([x, y]) => ({ cx: x * w, cy: y * h, rx: 0.15 * w, ry: 0.17 * h, a: 0, f: 0.35, m: 1 })) : [];
        await addChar({ id: 'fr', name: (files[0].name.replace(/\.[^.]+$/, '') || 'Quadros').slice(0, 40), assets, keepIdle: true,
          parts: [{ id: 'quadros', name: 'quadros', imgs, x: -w / 2, y: -h, w, h, px: w / 2, py: h, parent: null, z: 0, vis: true, grid: bumps.length ? [12, 12] : [2, 2], sway: 0, bumps }],
          clips: [{ name: 'Quadros', dur, loop: V.loop, tracks: { quadros: keys }, ev: [] }] });
        P.clip = proj.clips.findIndex((c) => c.name === 'Quadros'); P.t = 0; $('#modal').hidden = true; setMode('test');
        toast('Animação "Quadros" criada (' + n + ' quadros). Edite os tempos no 🎞️ Animar.');
      }, null, 'wide'));
    modal('🎞️ Quadro a quadro', b); build();
  }

  /* ---- recortar em peças: desenhe contornos na imagem ---- */
  async function cutWizard(data, name) {
    const im0 = await loadImg(data), k = Math.min(1, MAX_IMG / Math.max(im0.width, im0.height));
    const W = Math.round(im0.width * k), H = Math.round(im0.height * k);
    const base = el('canvas'); base.width = W; base.height = H; const bg2 = base.getContext('2d', { willReadFrequently: true }); bg2.drawImage(im0, 0, 0, W, H);
    const V = { tol: 0, pad: 3, rest: true }; const pieces = []; let cur = [];
    const b = el('div'); const cv = el('canvas', 'prev'); cv.width = W; cv.height = H; cv.style.touchAction = 'none'; cv.style.cursor = 'crosshair';
    let src = base;
    const applyTol = () => { const c = el('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(base, 0, 0); if (V.tol > 0) { const d = g.getImageData(0, 0, W, H); removeBg(d, V.tol); g.putImageData(d, 0, 0); } src = c; draw(); };
    const COLS = ['#ff7ad0', '#7ad0ff', '#ffd166', '#7affb0', '#c59bff', '#ff9a7a'];
    function draw() {
      const g = cv.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(src, 0, 0);
      const lw = Math.max(1.5, W / 300);
      pieces.forEach((p, i) => { g.fillStyle = COLS[i % 6] + '44'; g.strokeStyle = COLS[i % 6]; g.lineWidth = lw; g.beginPath(); p.pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#fff'; g.font = `${Math.max(12, W / 40)}px sans-serif`; g.fillText(p.name, p.pts[0][0], p.pts[0][1]); });
      if (cur.length) { g.strokeStyle = '#fff'; g.lineWidth = lw; g.setLineDash([lw * 3, lw * 2]); g.beginPath(); cur.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
        cur.forEach(([x, y]) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, lw * 2.5, 0, 6.283); g.fill(); }); }
    }
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
      if (cur.length > 2 && Math.hypot(x - cur[0][0], y - cur[0][1]) < W / 40) return closePiece();
      cur.push([x, y]); draw();
    });
    const nameIn = el('input'); nameIn.type = 'text'; nameIn.maxLength = 40; nameIn.placeholder = 'nome da peça (ex.: cabeça)';
    const list = el('div', 'btns');
    const renderList = () => { list.textContent = ''; pieces.forEach((p, i) => list.append(btn('🗑 ' + p.name, () => { pieces.splice(i, 1); renderList(); draw(); }, 'Apagar recorte'))); };
    function closePiece() {
      if (cur.length < 3) return toast('Marque pelo menos 3 pontos em volta da peça.');
      if (pieces.length >= M.LIM.parts - 1) return toast('Peças demais.');
      pieces.push({ name: (nameIn.value.replace(/[<>]/g, '').trim() || 'peça ' + (pieces.length + 1)).slice(0, 40), pts: cur }); cur = []; nameIn.value = ''; renderList(); draw();
    }
    const tools = el('div', 'btns');
    tools.append(btn('✔ Fechar peça', closePiece), btn('↩ Ponto', () => { cur.pop(); draw(); }), btn('✖ Limpar', () => { cur = []; draw(); }));
    const rc = el('label', 'chk'), rcb = el('input'); rcb.type = 'checkbox'; rcb.checked = true; rcb.addEventListener('change', () => { V.rest = rcb.checked; }); rc.append(rcb, ' o que sobrar vira a peça "corpo" (atrás)');
    b.append(el('p', 'muted', 'Toque em volta de cada parte (cabeça, braço, coxa…) para desenhar o contorno. Toque no primeiro ponto ou em ✔ para fechar. Depois, no 🧩 Montar, ponha o pivô na junta e escolha o pai.'),
      cv, nameIn, tools, list, slider('Recortar fundo (0 = não)', 0, 0, 60, 1, (v) => { V.tol = v; clearTimeout(applyTol.h); applyTol.h = setTimeout(applyTol, 120); }),
      slider('Sobra nas bordas (px)', V.pad, 0, 20, 1, (v) => { V.pad = v; }), rc,
      btn('✂️ Criar personagem com estas peças', async () => {
        if (cur.length > 2) closePiece();
        if (!pieces.length) return toast('Desenhe pelo menos uma peça.');
        const assets = {}, parts = [], cut = (pts, pad, invert) => {
          const m = el('canvas'); m.width = W; m.height = H; const g = m.getContext('2d', { willReadFrequently: true });
          const path = () => { g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
          if (!invert) { path(); g.fillStyle = '#000'; g.fill(); if (pad) { g.lineWidth = pad * 2; g.lineJoin = 'round'; g.strokeStyle = '#000'; g.stroke(); } g.globalCompositeOperation = 'source-in'; g.drawImage(src, 0, 0); }
          else { g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; for (const p of pieces) { g.beginPath(); p.pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); } }
          const d = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (x1 < 0) return null;
          const w = x1 - x0 + 1, h = y1 - y0 + 1, o = el('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(m, x0, y0, w, h, 0, 0, w, h);
          return { data: o.toDataURL('image/png'), x: x0 - W / 2, y: y0 - H, w, h };
        };
        const add = (nm, r, z) => { if (!r) return; const id = M.newId('k'); assets[id] = r.data; parts.push({ id: M.newId('p'), name: nm, imgs: [id], x: r.x, y: r.y, w: r.w, h: r.h, px: r.w / 2, py: Math.min(r.h, r.w) * 0.3, parent: null, z, vis: true, grid: [6, 6], sway: 0, bumps: [] }); };
        if (V.rest) add('corpo', cut(null, 0, true), 0);
        pieces.forEach((p, i) => add(p.name, cut(p.pts, V.pad, false), i + 1));
        if (V.rest && parts.length > 1 && parts[0].name === 'corpo') for (const q of parts.slice(1)) q.parent = parts[0].id;
        await addChar({ id: 'cut', name: (name || 'Recortado').slice(0, 40), assets, parts, clips: [], keepIdle: true });
        $('#modal').hidden = true; setMode('rig'); toast('Peças criadas! Ponha o pivô (◎) em cada junta e anime no 🎞️ Animar.');
      }, null, 'wide'));
    modal('✂️ Recortar em peças', b); draw();
  }


  /* ===================== 🦴 Simulador (esqueleto, ragdoll, chão, encaixe, poses) ===================== */
  function simPanel(box) {
    const S = proj.sim;
    const s = sec('🦴 Simulador');
    s.append(el('p', 'muted', 'Arraste uma mão, pé ou cabeça: o membro segue pelas juntas (IK). Arraste o tronco para mover o corpo todo (solte em movimento para jogar). Toque rápido numa área 🍑 = tapa.'));
    const chk = (label, get, set) => { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = get(); i.addEventListener('change', () => { set(i.checked); commit(); refresh(); }); l.append(i, label); return l; };
    s.append(chk(' 🪂 Ragdoll (gravidade no corpo e nas juntas)', () => S.ragdoll, (v) => { S.ragdoll = v; }),
      chk(' 📌 Preso no lugar (só os membros caem)', () => S.anchor, (v) => { S.anchor = v; }),
      chk(' 🦴 Mostrar ossos', () => ED.bones !== false, (v) => { ED.bones = v; }));
    s.append(slider('Gravidade', S.grav, 0, 3, 0.05, (v) => { S.grav = v; }), slider('Rigidez das juntas', S.stiff, 0, 1, 0.01, (v) => { S.stiff = v; }),
      slider('Flexibilidade (°)', S.flex, 5, 180, 1, (v) => { S.flex = v; }), slider('Quique', S.bounce, 0, 0.95, 0.01, (v) => { S.bounce = v; }),
      slider('Atrito', S.fric, 0, 1, 0.01, (v) => { S.fric = v; }), slider('Altura do chão', S.floor, 0.05, 1.5, 0.005, (v) => { S.floor = v; }));
    s.append(chk(' 🛋️ Sofá / plataforma', () => S.sofa.on, (v) => { S.sofa.on = v; }));
    if (S.sofa.on) s.append(slider('Sofá x', S.sofa.x, -1, 2, 0.01, (v) => { S.sofa.x = v; }), slider('Sofá altura', S.sofa.y, 0, 1.5, 0.005, (v) => { S.sofa.y = v; }), slider('Sofá largura', S.sofa.w, 0.02, 3, 0.01, (v) => { S.sofa.w = v; }));
    const bt = el('div', 'btns');
    bt.append(btn('↺ Resetar', () => P.simReset(), 'Volta tudo para a pose da animação'),
      btn('💥 Empurrão', () => { const ch = selChar() || proj.chars[0]; if (!ch) return; P.push(ch.id, (Math.random() - 0.5) * 900, -700); P.playSound('thump'); }, 'Joga o personagem selecionado para cima'),
      btn(P.playing ? '⏸ Animação' : '▶ Animação', () => { P.playing = !P.playing; refresh(); }, 'A animação continua por baixo da simulação'),
      btn(P.rec ? '⏹ Parar gravação' : '⏺ Gravar simulação', toggleRec, 'O que acontecer vira uma animação editável', P.rec ? 'on' : ''));
    s.append(bt); box.append(s);
    // poses salvas
    const ps = sec('📸 Poses');
    ps.append(btn('📸 Salvar pose do personagem selecionado', () => {
      const ch = selChar(); if (!ch) return toast('Selecione um personagem.');
      if (proj.poses.length >= 40) return toast('Máximo de 40 poses.');
      const n = prompt('Nome da pose:', 'Pose ' + (proj.poses.length + 1)); if (!n) return;
      proj.poses.push(Object.assign({ id: M.newId('o'), name: n.replace(/[<>]/g, '').slice(0, 40), char: ch.id }, P.capturePose(ch.id))); commit(); refresh();
    }, null, 'wide'));
    for (const pz of proj.poses) {
      const ch = charById(pz.char); if (!ch) continue;
      const r = el('div', 'btns');
      r.append(el('span', 'muted', pz.name + ' · ' + ch.name), btn('▶ Aplicar', () => P.applyPose(pz), 'Põe o personagem nesta pose'),
        btn('◆ Virar chave', () => {
          for (const q of ch.parts) if (pz.r[q.id] != null) setKey(ch.id + '/' + q.id, P.t, { r: pz.r[q.id] });
          setKey(ch.id + '/_root', P.t, { x: pz.root[0], y: pz.root[1], r: pz.root[2] }); commit(); toast('Chaves gravadas em ' + P.t.toFixed(2) + 's de "' + curClip().name + '".'); refresh();
        }, 'Grava a pose como chave no tempo atual'),
        btn('🗑', () => { proj.poses = proj.poses.filter((x) => x !== pz); commit(); refresh(); }));
      ps.append(r);
    }
    box.append(ps);
    // encaixe
    const at = sec('🔗 Encaixe (parceiro / brinquedo)');
    at.append(el('p', 'muted', 'O personagem escolhido aponta a ponta para um ponto do corpo e faz vai-e-vem; no fundo, empurra o corpo e sacode a física.'));
    at.append(btn('➕ Novo encaixe', () => {
      if (proj.chars.length < 2) return toast('Precisa de 2 personagens (ex.: Cilindro ou 🧸 Brinquedo + alguém).');
      if (S.attach.length >= 6) return;
      const who = proj.chars[proj.chars.length - 1], tgt = proj.chars.find((c) => c !== who), q = tgt.parts.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
      const b = q.bumps.length > 1 ? [(q.bumps[0].cx + q.bumps[1].cx) / 2, Math.max(q.bumps[0].cy, q.bumps[1].cy) + Math.min(q.bumps[0].ry, q.bumps[1].ry) * 0.4] : [q.w / 2, q.h * 0.6];
      S.attach.push({ who: who.id, to: tgt.id + '/' + q.id, lx: b[0], ly: b[1], ang: 90, depth: 0.3, speed: 1.5, force: 1, on: true, s: 'slap' });
      commit(); refresh(); toast('Encaixe criado. Toque em 🎯 e depois no corpo para escolher o ponto.');
    }, null, 'wide'));
    S.attach.forEach((a, i) => {
      const b = el('div', 'bump');
      const who = el('select'); for (const c of proj.chars) who.append(new Option('quem: ' + c.name, c.id, false, c.id === a.who));
      who.addEventListener('change', () => { if (a.to.startsWith(who.value + '/')) return toast('Escolha outro personagem.'); a.who = who.value; commit(); });
      const on = el('label', 'chk'), oc = el('input'); oc.type = 'checkbox'; oc.checked = a.on; oc.addEventListener('change', () => { a.on = oc.checked; commit(); }); on.append(oc, ' ligado');
      const ss = el('select'); sndOptions(ss, a.s, '— sem som —'); ss.addEventListener('change', () => { a.s = ss.value || null; commit(); });
      const tc = charById(a.to.split('/')[0]), tp = tc && tc.parts.find((x) => x.id === a.to.split('/')[1]);
      b.append(who, el('small', 'muted', 'ponto: ' + (tc ? tc.name + ' › ' + (tp ? tp.name : 'corpo') : '?')),
        btn(ED.pickAttach === i ? '🎯 toque no corpo…' : '🎯 Escolher ponto', () => { ED.pickAttach = ED.pickAttach === i ? null : i; refresh(); }, 'Depois toque no lugar do corpo', ED.pickAttach === i ? 'on' : ''),
        slider('Direção° (de onde vem)', a.ang, -180, 180, 1, (v) => { a.ang = v; }), slider('Profundidade', a.depth, 0, 1, 0.01, (v) => { a.depth = v; }),
        slider('Velocidade (vezes/s)', a.speed, 0, 6, 0.05, (v) => { a.speed = v; }), slider('Força', a.force, 0, 5, 0.05, (v) => { a.force = v; }), on, ss,
        btn('🗑 Apagar encaixe', () => { S.attach.splice(i, 1); commit(); refresh(); }));
      at.append(b);
    });
    box.append(at);
  }

  function drawSimOverlay(c) {
    const S = proj.sim;
    const fy = P.toScreen(0, S.floor * proj.h)[1];
    c.strokeStyle = 'rgba(122,255,176,0.7)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, fy); c.lineTo(P.W, fy); c.stroke();
    c.fillStyle = 'rgba(122,255,176,0.08)'; c.fillRect(0, fy, P.W, P.H - fy);
    if (S.sofa.on) { const [a, b] = P.toScreen(S.sofa.x * proj.w, S.sofa.y * proj.h), [a2] = P.toScreen((S.sofa.x + S.sofa.w) * proj.w, 0); c.fillStyle = 'rgba(255,122,208,0.25)'; c.fillRect(a, b, a2 - a, 10 * P.view.s); c.strokeStyle = '#ff7ad0'; c.strokeRect(a, b, a2 - a, 10 * P.view.s); }
    if (ED.bones !== false && P.roots) for (const ch of proj.chars) for (const q of ch.parts) {
      const m = P.partMatrix(ch.id + '/' + q.id); if (!m) continue;
      const p = P.toScreen(...M.ap(m, q.x + q.px, q.y + q.py));
      // osso: do pivô até o ponto mais longe da peça (a "ponta")
      let far = [q.x + q.w / 2, q.y + q.h / 2], fd = -1;
      for (const [u, v] of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h], [q.w / 2, 0], [q.w / 2, q.h], [0, q.h / 2], [q.w, q.h / 2]]) { const d = (q.x + u - q.x - q.px) ** 2 + (q.y + v - q.y - q.py) ** 2; if (d > fd) { fd = d; far = [q.x + u, q.y + v]; } }
      const ends = [[q.x + q.px + (far[0] - q.x - q.px) * 0.8, q.y + q.py + (far[1] - q.y - q.py) * 0.8]];
      for (const en of ends) {
        const t = P.toScreen(...M.ap(m, en[0], en[1])), dx = t[0] - p[0], dy = t[1] - p[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * Math.min(6, L * 0.15), ny = dx / L * Math.min(6, L * 0.15);
        c.fillStyle = q.id === ED.sel.part ? 'rgba(255,209,102,0.55)' : 'rgba(255,255,255,0.28)'; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + dx * 0.2 + nx, p[1] + dy * 0.2 + ny); c.lineTo(t[0], t[1]); c.lineTo(p[0] + dx * 0.2 - nx, p[1] + dy * 0.2 - ny); c.closePath(); c.fill(); c.stroke();
      }
      c.fillStyle = q.parent ? '#ffd166' : '#ff7ad0'; c.beginPath(); c.arc(p[0], p[1], q.parent ? 3.5 : 5, 0, 7); c.fill();
    }
    S.attach.forEach((a, i) => { const T = P.attachTarget(a); if (!T) return; const p = P.toScreen(...T); c.strokeStyle = ED.pickAttach === i ? '#ffd166' : '#7ad0ff'; c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 8, 0, 7); c.moveTo(p[0] - 12, p[1]); c.lineTo(p[0] + 12, p[1]); c.moveTo(p[0], p[1] - 12); c.lineTo(p[0], p[1] + 12); c.stroke(); });
    c.lineWidth = 1;
  }
  /* ===================== teclado ===================== */
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (ctrl && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); saveMoa(); }
    else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Delete' && selPart() && ED.mode === 'rig') delPart(selChar(), selPart());
    else if (e.key === 'k' && trackKey()) { setKey(trackKey(), P.t, {}); commit(); refresh(); }
  });

  /* ===================== laço ===================== */
  function refresh() { renderTools(); renderClips(); renderFxSel(); renderSndSel(); renderInsp(); renderTest(); hint(); ED.tlDirty = true; $('#tPlay').textContent = P.playing ? '⏸' : '▶'; }
  let lastT = performance.now(), lastInspT = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    const r = stage.getBoundingClientRect();
    if (Math.round(r.width * P.dpr) !== stage.width || Math.round(r.height * P.dpr) !== stage.height) { P.resize(); if (P.proj) P.fit(); }
    P.update(dt); P.render(); drawOverlay();
    if (P.playing || ED.tlDirty) { drawTimeline(); ED.tlDirty = false; }
    if (ED.mode === 'test') { const now2 = performance.now() / 1000; document.querySelectorAll('#testbar .skill').forEach((b) => { const k = proj.skills.find((v) => v.id === b.dataset.sk); const left = Math.max(0, (ED.cd[b.dataset.sk] || 0) - now2); b.lastChild.style.width = k && k.cd ? (100 * left / k.cd) + '%' : '0'; }); if (P.rec) $('#testbar .rec').textContent = '⏹ Parar e salvar (' + P.rec.t.toFixed(1) + 's)'; }
    if (!P.playing && ED.mode === 'anim' && now - lastInspT > 250 && !drag && !document.activeElement.matches('#insp input')) { lastInspT = now; }
    requestAnimationFrame(frame);
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Alt') ED.alt = true; });

  /* ===================== início ===================== */
  (async () => {
    P.resize();
    let saved = null;
    try { saved = await DB.get('kv', 'autosave'); } catch (e) { /* sem IndexedDB */ }
    if (saved) {
      try { await setProject(M.sanitize(JSON.parse(saved))); toast('Continuando o último projeto (salvo automático).'); } catch (e) { saved = null; }
    }
    if (!saved) await loadScene(SCENES[0]);
    setMode('rig'); renderLib(); requestAnimationFrame(frame);
  })();
})();
