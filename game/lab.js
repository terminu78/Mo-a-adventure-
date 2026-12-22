/* Casa Mágica Midiática — laboratório das robôs do amor.
 * Uma imagem por robô, desenhada numa malha deformável (WebGL, 1 draw call).
 * Glúteos = elipses com mola (balanço no ângulo da imagem, achatar, apertar).
 * Área colorida = polígono (bunda e pernas); o resto pode virar silhueta preta com contorno.
 * Quadro premium: o jogador importa imagens (ficam só no aparelho, IndexedDB) e ajusta a física.
 * Segurança: nada de innerHTML, nada de rede; dados salvos são validados ao carregar.
 */
'use strict';
window.MoaLab = function createLab(api) {
  const { S, D, save, SFX, toast, clamp, assets, onExit, icons, nyx, toyImg } = api;
  const F = D.fam;
  const L = D.lab;
  const $ = (s) => document.querySelector(s);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const root = $('#lab'), glc = $('#labgl'), fxc = $('#labfx');
  const hub = $('#labhub'), bar = $('#labbar'), man = $('#labman'), panel = $('#labpanel');
  const topName = $('#labname'), topBat = $('#labbat'), topCr = $('#labcr'), bubble = $('#labbubble');
  const fileIn = $('#labfile');
  const ctx = fxc.getContext('2d');
  const backc = $('#labback'), bctx = backc.getContext('2d'), PT = window.MoaPartner;
  const PS = { ph: 0, d: 0, peak: false };
  const ROBOTS = L.robots;
  const robotById = (id) => ROBOTS.find((r) => r.id === id);

  /* ===================== SAVE (créditos, compras, bateria) ===================== */
  const LS = S.lab;
  function dayKey(d = new Date()) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayIndex() { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function dailyCheck() {
    const k = dayKey();
    if (LS.day === k) return false;
    LS.day = k; LS.earned = 0; LS.cr += L.dailyBonus; save();
    return true;
  }
  let lastEarn = 0;
  function earn(n) {
    if (!cur || cur.kind !== 'robot' || st.fam) return;
    const now = performance.now() / 1000;
    if (now - lastEarn < L.earnGap || LS.earned >= L.earnCap) return;
    lastEarn = now; const g = Math.min(n, L.earnCap - LS.earned);
    LS.cr += g; LS.earned += g; topLine();
  }

  // ajustes do jogador (modo manual) para as robôs: chave própria, validada ao ler
  const CFG_KEY = 'moa_lab_cfg_v1';
  let cfgOver = {};
  try { const o = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); if (o && typeof o === 'object') cfgOver = o; } catch (e) { cfgOver = {}; }
  function saveOver() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfgOver)); } catch (e) { toast('Sem espaço para salvar o ajuste.'); } }

  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
  const pt = (p, d) => (Array.isArray(p) ? [num(p[0], -0.5, 1.5, d[0]), num(p[1], -0.5, 1.5, d[1])] : d.slice());
  function cleanCfg(c, def) {
    const out = JSON.parse(JSON.stringify(def));
    if (!c || typeof c !== 'object') return out;
    if (Array.isArray(c.poly) && c.poly.length >= 3 && c.poly.length <= 32) out.poly = c.poly.map((p) => pt(p, [0.5, 0.5]));
    if (Array.isArray(c.bumps) && c.bumps.length <= 6) {
      out.bumps = c.bumps.filter((b) => b && typeof b === 'object').map((b) => ({
        x: num(b.x, -0.5, 1.5, 0.5), y: num(b.y, -0.5, 1.5, 0.5), rx: num(b.rx, 0.02, 1, 0.15), ry: num(b.ry, 0.02, 1, 0.15), a: num(b.a, -180, 180, 0) }));
    }
    out.head = pt(c.head, def.head); out.slot = pt(c.slot, def.slot);
    out.bg = num(c.bg, 0, 100, def.bg || 0);
    return out;
  }
  const IMPORT_DEF = { poly: [[0, 0], [1, 0], [1, 1], [0, 1]], bumps: [{ x: 0.38, y: 0.62, rx: 0.16, ry: 0.18, a: 0 }, { x: 0.62, y: 0.62, rx: 0.16, ry: 0.18, a: 0 }],
    head: [0.5, 0.15], slot: [0.5, 0.45], bg: 0 };
  const robotDef = (id) => Object.assign({ bg: 0 }, assets.cfg[id]);

  /* ===================== IMPORTAÇÕES (IndexedDB, só no aparelho) ===================== */
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((ok, fail) => {
      if (!window.indexedDB) return fail(new Error('sem IndexedDB'));
      const r = indexedDB.open('moa_lab', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('imgs', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
    });
    return dbP;
  }
  function tx(mode, fn) {
    return db().then((d) => new Promise((ok, fail) => {
      const t = d.transaction('imgs', mode); const st = t.objectStore('imgs'); const req = fn(st);
      t.oncomplete = () => ok(req && req.result); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error);
    }));
  }
  const listImports = () => tx('readonly', (st) => st.getAll()).then((a) => (Array.isArray(a) ? a : []).filter((o) => o && o.blob instanceof Blob));
  const putImport = (o) => tx('readwrite', (st) => st.put(o));
  const delImport = (id) => tx('readwrite', (st) => st.delete(id));

  async function importFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return toast('Use PNG, JPG, WEBP ou GIF.');
    if (file.size > L.maxFileMB * 1024 * 1024) return toast(`Imagem grande demais (máx. ${L.maxFileMB} MB).`);
    let all;
    try { all = await listImports(); } catch (e) { return toast('O navegador bloqueou o armazenamento local.'); }
    if (all.length >= L.maxImports) return toast(`Limite de ${L.maxImports} imagens. Apague uma no quadro.`);
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) { return toast('Não consegui abrir essa imagem.'); }
    const k = Math.min(1, L.importSize / Math.max(bmp.width, bmp.height));
    const w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = k < 1; g.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) return toast('Não consegui converter a imagem.');
    const name = (file.name || 'imagem').replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 24) || 'imagem';
    const o = { id: 'i' + Date.now().toString(36), name, blob, cfg: JSON.parse(JSON.stringify(IMPORT_DEF)), t: Date.now() };
    try { await putImport(o); } catch (e) { return toast('Sem espaço para guardar a imagem.'); }
    SFX.play('coin');
    await openImport(o, true);
  }
  fileIn.addEventListener('change', () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; importFile(f); });

  /* ===================== WEBGL ===================== */
  const gl = glc.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog, U = {}, vbuf, ibuf, texImg, texReg;
  const G = 36; // malha G x G
  const NV = (G + 1) * (G + 1);
  const verts = new Float32Array(NV * 4);
  function initGL() {
    if (!gl || prog) return;
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
      attribute vec2 p; attribute vec2 uv; varying vec2 vuv;
      void main(){ gl_Position = vec4(p, 0.0, 1.0); vuv = uv; }`));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D tex; uniform sampler2D reg; uniform float sil; uniform float hide; uniform float gray; uniform float glow; uniform vec2 tx;
      varying vec2 vuv;
      void main(){
        vec4 c = texture2D(tex, vuv);
        if (c.a < 0.5) discard;
        float r = texture2D(reg, vuv).r;
        if (hide > 0.5 && r < 0.5) discard; // só bunda e pernas
        if (sil > 0.5 && r < 0.5) { // silhueta: preto com contorno (borda do desenho)
          float e = texture2D(tex, vuv + vec2(tx.x, 0.0)).a * texture2D(tex, vuv - vec2(tx.x, 0.0)).a
                  * texture2D(tex, vuv + vec2(0.0, tx.y)).a * texture2D(tex, vuv - vec2(0.0, tx.y)).a;
          c = e < 0.5 ? vec4(0.42, 0.25, 0.62, 1.0) : vec4(0.03, 0.01, 0.06, 1.0);
        }
        float l = dot(c.rgb, vec3(0.3, 0.59, 0.11));
        c.rgb = mix(c.rgb, vec3(l * 0.55), gray);
        c.rgb += glow * vec3(0.35, 0.2, 0.45) * r;
        gl_FragColor = vec4(c.rgb, 1.0);
      }`));
    gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['tex', 'reg', 'sil', 'hide', 'gray', 'glow', 'tx']) U[n] = gl.getUniformLocation(prog, n);
    gl.uniform1i(U.tex, 0); gl.uniform1i(U.reg, 1);
    vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbuf); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
    const idx = [];
    for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) { const n = j * (G + 1) + k; idx.push(n, n + 1, n + G + 1, n + 1, n + G + 2, n + G + 1); }
    ibuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(prog, 'p'), lu = gl.getAttribLocation(prog, 'uv');
    gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(lu); gl.vertexAttribPointer(lu, 2, gl.FLOAT, false, 16, 8);
    texImg = newTex(); texReg = newTex();
  }
  function newTex() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function upload(t, src) { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }

  /* ===================== ROBÔ ATUAL ===================== */
  // cur: { kind: 'robot'|'import', id, name, cfg, iw, ih, canvas (imagem já recortada), alpha, trial, rec (import) }
  let cur = null, active = false, mode = 'hub';
  const st = { // estado da física e das interações
    firm: 0.4, sil: true, hide: false, fam: false, deep: false, invis: false, climax: 0, climaxCd: 0, deepPh: 0, invT: 0, hump: 0, grind: false, twerk: false, ph: 0, humpT: 0, glow: 0, gray: 0, off: false,
    body: { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, kx: 0, ky: 0, kr: 0, px: 0, py: 0, pvx: 0, pvy: 0, ax: 0, ay: 0 },
    springs: [], dents: [], marks: [], parts: [], anim: null, lowSaid: false, t: 0,
  };
  const base = new Float32Array(NV * 2), wgt = new Float32Array(NV);
  const regCanvas = document.createElement('canvas');
  let view = { s: 1, ox: 0, oy: 0, W: 1, H: 1 };

  function px(c) { // config normalizada -> pixels da imagem
    const w = cur.iw, h = cur.ih;
    return {
      bumps: c.bumps.map((b) => ({ cx: b.x * w, cy: b.y * h, rx: b.rx * w, ry: b.ry * h, a: (b.a * Math.PI) / 180 })),
      head: [c.head[0] * w, c.head[1] * h], slot: [c.slot[0] * w, c.slot[1] * h],
    };
  }
  let P = null; // config atual em pixels
  function applyCfg(rebuildRegion) {
    P = px(cur.cfg);
    while (st.springs.length < P.bumps.length) st.springs.push({ x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0, tx: null, ty: 0, ts: 0 });
    st.springs.length = P.bumps.length;
    if (rebuildRegion) buildRegion();
  }
  function buildRegion() {
    const w = cur.iw, h = cur.ih;
    regCanvas.width = w; regCanvas.height = h;
    const g = regCanvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.beginPath();
    cur.cfg.poly.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
    g.closePath(); g.fill();
    if (gl) upload(texReg, regCanvas);
    // peso de cada vértice no movimento do quadril: 1 na área colorida, cai suave até o tronco
    const d = g.getImageData(0, 0, w, h).data;
    for (let j = 0, i = 0; j <= G; j++) for (let k = 0; k <= G; k++, i++) {
      const x = Math.min(w - 1, Math.round((k / G) * (w - 1))), y = Math.min(h - 1, Math.round((j / G) * (h - 1)));
      wgt[i] = d[(y * w + x) * 4] > 127 ? 1 : 0;
    }
    const tmp = new Float32Array(NV);
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j <= G; j++) for (let k = 0; k <= G; k++) {
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
          const jj = j + dj, kk = k + dk; if (jj < 0 || kk < 0 || jj > G || kk > G) continue;
          s += wgt[jj * (G + 1) + kk]; n++;
        }
        tmp[j * (G + 1) + k] = s / n;
      }
      wgt.set(tmp);
    }
    for (let i = 0; i < NV; i++) wgt[i] = 0.3 + 0.7 * wgt[i];
  }

  // recorte de fundo das imagens importadas: inunda a partir da borda com cores parecidas
  function removeBg(img, tol) {
    const w = img.width, h = img.height, d = img.data, seen = new Uint8Array(w * h), q = new Int32Array(w * h);
    let qh = 0, qt = 0; const t2 = (tol * 2.2) * (tol * 2.2);
    const push = (i) => { if (!seen[i]) { seen[i] = 1; q[qt++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i / w) | 0, o = i * 4;
      d[o + 3] = 0;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) {
        if (j < 0 || seen[j]) continue;
        const p = j * 4, dr = d[p] - d[o], dg = d[p + 1] - d[o + 1], db = d[p + 2] - d[o + 2];
        if (d[p + 3] < 128 || dr * dr + dg * dg + db * db < t2) push(j);
      }
    }
  }
  function prepareImage(src) { // desenha, recorta o fundo (importadas), guarda o alfa para o toque
    const w = cur.iw, h = cur.ih;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, w, h);
    const img = g.getImageData(0, 0, w, h);
    if (cur.kind === 'import' && cur.cfg.bg > 0) { removeBg(img, cur.cfg.bg); g.putImageData(img, 0, 0); }
    const a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3];
    cur.alpha = a; cur.canvas = c; cur.src = src;
    if (gl) { upload(texImg, c); gl.useProgram(prog); gl.uniform2f(U.tx, 1.5 / w, 1.5 / h); }
  }

  function resetPhysics() {
    const b = st.body; Object.assign(b, { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, kx: 0, ky: 0, kr: 0, px: 0, py: 0, pvx: 0, pvy: 0, ax: 0, ay: 0 });
    st.springs.forEach((s) => Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0, tx: null, ty: 0, ts: 0 }));
    st.dents = []; st.marks = []; st.parts = []; st.hump = 0; st.grind = false; st.twerk = false; st.anim = null; st.glow = 0;
    st.fam = false; st.deep = false; st.invis = false; st.climax = 0; st.climaxCd = 0; st.deepPh = 0; st.invT = 0;
  }
  async function loadImage(url) {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url; });
    return img;
  }
  async function openRobot(id, trial) {
    const r = robotById(id); if (!r) return;
    const img = await loadImage(assets.urls[id]);
    cur = { kind: 'robot', id, name: r.name, iw: img.width, ih: img.height, trial: !!trial, cfg: cleanCfg(cfgOver[id], robotDef(id)) };
    if (trial) cur.bat = L.trialBattery;
    startPlay(img);
    say(st.off ? 'lab_low' : 'lab_on');
  }
  async function openImport(o, manual) {
    let bmp;
    try { bmp = await createImageBitmap(o.blob); } catch (e) { return toast('Imagem salva corrompida.'); }
    cur = { kind: 'import', id: o.id, name: o.name, iw: bmp.width, ih: bmp.height, rec: o, cfg: cleanCfg(o.cfg, IMPORT_DEF) };
    startPlay(bmp);
    if (manual) enterManual();
  }
  async function openNyx(friend) { // modo Fuckable Ass: imagem própria, sem bateria nem créditos
    let img, def, kind = 'nyx', name = 'Nyx 🍑', id = 'nyx';
    if (friend) { img = friend.img; def = friend.cfg; kind = 'friend'; name = friend.name + ' 🍑'; id = friend.id; }
    else {
      if (!nyx) { toast('Imagem do modo não encontrada.'); return false; }
      img = await loadImage(nyx.url); def = nyx.cfg;
    }
    cur = { kind, id, name, iw: img.width, ih: img.height, cfg: cleanCfg(null, Object.assign({ bg: 0 }, def)) };
    startPlay(img); st.hide = true; st.sil = false; playBar();
    pLabel(); // neste modo o 👤 escolhe cilindro, corpo ou brinquedo
    say('fam_start'); return true;
  }
  function startPlay(src) {
    initGL();
    if (!gl) { toast('WebGL indisponível neste aparelho.'); return; }
    applyCfg(false); prepareImage(src); buildRegion(); resetPhysics();
    for (let j = 0, i = 0; j <= G; j++) for (let k = 0; k <= G; k++, i++) {
      base[i * 2] = (k / G) * cur.iw; base[i * 2 + 1] = (j / G) * cur.ih;
      verts[i * 4 + 2] = k / G; verts[i * 4 + 3] = j / G;
    }
    st.off = batteryOf() <= 0; st.gray = st.off ? 1 : 0; st.lowSaid = false;
    setMode('play'); layout(); playBar();
  }

  /* ===================== BATERIA ===================== */
  function batteryOf() {
    if (!cur || cur.kind !== 'robot') return 100;
    return cur.trial ? cur.bat : (LS.bat[cur.id] || 0);
  }
  function setBattery(v) {
    if (!cur || cur.kind !== 'robot') return;
    v = clamp(v, 0, 100);
    if (cur.trial) cur.bat = v; else LS.bat[cur.id] = v;
  }
  function drain(n) {
    if (!cur || cur.kind !== 'robot' || st.off || st.fam) return; // no Fuckable Ass é infinito
    const v = batteryOf() - n; setBattery(v);
    if (v < 15 && !st.lowSaid) { st.lowSaid = true; say('lab_low'); }
    if (v <= 0) powerOff();
  }
  function powerOff() {
    st.off = true; st.hump = 0; st.grind = false; st.twerk = false; say('lab_off'); SFX.play('boo');
    st.springs.forEach((s) => { s.tx = null; s.ts = 0; });
    save(); playBar();
    if (cur.trial) setTimeout(() => cur && cur.trial && trialEnd(), 1200);
  }
  function insertBattery() {
    if (!cur || cur.kind !== 'robot' || cur.trial) return;
    if (LS.cells <= 0) return toast('Sem baterias no estoque. Compre na loja.');
    if (batteryOf() >= 100) return toast('A bateria já está cheia.');
    if (st.anim) return;
    LS.cells--; save();
    st.anim = { t: 0, from: batteryOf() };
    SFX.play('ui');
    playBar();
  }

  /* ===================== LAYOUT ===================== */
  let dpr = 1;
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [glc, fxc, backc]) { c.style.width = W + 'px'; c.style.height = H + 'px'; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    if (!cur) return;
    const top = 44, bot = (mode === 'manual' ? man.offsetHeight : bar.offsetHeight) + 10;
    const aw = W - 12, ah = Math.max(80, H - top - bot);
    const s = Math.min(aw / cur.iw, ah / cur.ih);
    base0 = { s, ox: (W - cur.iw * s) / 2, oy: top + (ah - cur.ih * s) / 2 };
    view = { s, ox: base0.ox, oy: base0.oy, W, H }; zoomK = 1;
  }
  /* ---- zoom: roda do mouse, pinça com dois dedos e botões ---- */
  let base0 = { s: 1, ox: 0, oy: 0 }, zoomK = 1;
  function zoomAt(k, fx, fy) {
    const nk = clamp(k, 1, 5), r = nk / zoomK;
    view.ox = fx - (fx - view.ox) * r; view.oy = fy - (fy - view.oy) * r; view.s = base0.s * nk; zoomK = nk;
    if (nk === 1) { view.ox = base0.ox; view.oy = base0.oy; }
    panClamp();
  }
  function panClamp() { // a imagem nunca sai toda da tela
    const w = cur.iw * view.s, h = cur.ih * view.s, m = 60;
    view.ox = clamp(view.ox, m - w, view.W - m); view.oy = clamp(view.oy, m - h, view.H - m);
  }
  function zoomFocus() { // botões: aproxima nos glúteos
    const [cx, cy] = P && P.bumps.length ? centroid() : [cur.iw / 2, cur.ih / 2];
    return toScreen(cx, cy);
  }
  glc.addEventListener('wheel', (e) => {
    if (!cur || mode === 'hub') return;
    e.preventDefault(); const [sx, sy] = rel(e);
    zoomAt(zoomK * Math.exp(-e.deltaY * 0.0015), sx, sy);
  }, { passive: false });
  window.addEventListener('resize', () => active && layout());

  /* ===================== DEFORMAÇÃO ===================== */
  const out2 = new Float32Array(2);
  function deform(x0, y0, w, o) { // ponto da imagem (repouso) -> ponto deformado (px da imagem)
    let x = x0, y = y0;
    const bumps = P.bumps;
    for (let i = 0; i < bumps.length; i++) {
      const b = bumps[i], sp = st.springs[i];
      const ca = Math.cos(b.a), sa = Math.sin(b.a);
      const dx = x0 - b.cx, dy = y0 - b.cy;
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const nx = lx / b.rx, ny = ly / b.ry, d = nx * nx + ny * ny;
      if (d >= 1) continue;
      const f = (1 - d) * (1 - d);
      const ox = (sp.x + lx * sp.s * 0.45) * f, oy = (sp.y - ly * sp.s) * f;
      x += ox * ca - oy * sa; y += ox * sa + oy * ca;
    }
    for (const dn of st.dents) { // apertar: a pele "afunda" na direção do dedo
      const dx = x0 - dn.x, dy = y0 - dn.y, r2 = dn.r * dn.r, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const f = 1 - d2 / r2, k = dn.k * f * f; // puxa os pontos em volta para o dedo (fração da distância)
      x -= dx * k; y -= dy * k;
    }
    const B = st.body, bx = B.x + B.kx, by = B.y + B.ky, br = B.r + B.kr;
    if (bx || by || br) { // quadril (área colorida) mexe mais que o tronco
      const pxv = B.px, pyv = B.py, c = Math.cos(br), s = Math.sin(br);
      const tx = pxv + c * (x - pxv) - s * (y - pyv) + bx, ty = pyv + s * (x - pxv) + c * (y - pyv) + by;
      x += (tx - x) * w; y += (ty - y) * w;
    }
    o[0] = x; o[1] = y;
  }
  const toScreen = (x, y) => [view.ox + x * view.s, view.oy + y * view.s];
  function screenToImage(sx, sy) { // aproximado: desfaz só o deslocamento do quadril
    let x = (sx - view.ox) / view.s, y = (sy - view.oy) / view.s;
    const B = st.body; x -= B.x + B.kx; y -= B.y + B.ky;
    return [x, y];
  }

  /* ===================== FÍSICA ===================== */
  const STEP = 1 / 120;
  let acc = 0;
  function centroid() {
    let x = 0, y = 0; const n = P.bumps.length || 1;
    for (const b of P.bumps) { x += b.cx; y += b.cy; }
    return P.bumps.length ? [x / n, y / n] : [cur.iw / 2, cur.ih * 0.6];
  }
  function thrustDir() { // da bunda para o rosto: a estocada empurra ela "para dentro"
    const [cx, cy] = centroid(); let dx = P.head[0] - cx, dy = P.head[1] - cy; const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }
  function physics(dt) {
    st.t += dt;
    const f = st.firm, B = st.body;
    [B.px, B.py] = centroid();
    // movimentos automáticos (cinemáticos): twerk e encoxada
    let kx = 0, ky = 0, kr = 0;
    const unit = cur.ih / 384; // escala dos deslocamentos pelo tamanho da imagem
    if (!st.off && st.twerk) {
      st.ph += dt * Math.PI * 2 * 3.1;
      const s = Math.sin(st.ph);
      ky = -Math.pow(Math.abs(s), 0.7) * 12 * unit; kr = s * 0.025; kx = Math.sin(st.ph * 0.5) * 3 * unit;
      drain(L.drain.twerk * dt); if (Math.random() < dt * 2) earn(1);
    }
    if (!st.off && st.grind) {
      const [tx, ty] = thrustDir(), g = Math.sin(st.t * 2.4);
      kx += tx * (6 + 3 * g) * unit + Math.cos(st.t * 2.4) * 2 * unit; ky += ty * (6 + 3 * g) * unit;
      st.springs.forEach((sp, i) => { sp.ts = 0.14 + 0.06 * g; sp.tx = Math.sin(st.t * 2.4 + i) * 3 * unit; });
      drain(L.drain.grind * dt); if (Math.random() < dt * 1.5) earn(1);
      if (Math.random() < dt * 2) heart();
    }
    if (isNyx()) famStep(dt);
    if (!st.off && st.hump > 0) {
      st.humpT -= dt;
      if (st.humpT <= 0) { st.humpT = periods()[st.hump - 1]; humpHit(st.hump); }
    }
    // corpo (mola) + cinemático; a aceleração total mexe os glúteos pela inércia
    const bk = 110, bc = 10;
    B.vx += (-bk * B.x - bc * B.vx) * dt; B.vy += (-bk * B.y - bc * B.vy) * dt; B.vr += (-bk * B.r - bc * B.vr) * dt;
    B.x += B.vx * dt; B.y += B.vy * dt; B.r += B.vr * dt;
    if (st.deep) { const [tx2, ty2] = thrustDir(), d = Math.pow(Math.sin(st.deepPh * Math.PI), 2), u2 = cur.ih / 384; kx += tx2 * d * 14 * u2; ky += ty2 * d * 14 * u2; }
    B.kx += (kx - B.kx) * Math.min(1, dt * 30); B.ky += (ky - B.ky) * Math.min(1, dt * 30); B.kr += (kr - B.kr) * Math.min(1, dt * 30);
    const tx = B.x + B.kx, ty = B.y + B.ky;
    const vx = (tx - (B.lx || 0)) / dt, vy = (ty - (B.ly || 0)) / dt;
    B.ax = clamp((vx - B.pvx) / dt, -6000, 6000); B.ay = clamp((vy - B.pvy) / dt, -6000, 6000);
    B.lx = tx; B.ly = ty; B.pvx = vx; B.pvy = vy;
    // glúteos: mola no referencial da elipse (o eixo segue o ângulo da imagem)
    const k = 40 + 260 * f, c = 2 + 7 * f;
    P.bumps.forEach((b, i) => {
      const sp = st.springs[i], ca = Math.cos(b.a), sa = Math.sin(b.a);
      const alx = B.ax * ca + B.ay * sa, aly = -B.ax * sa + B.ay * ca;
      const max = (0.1 + 0.22 * (1 - f)) * Math.min(b.rx, b.ry);
      const gx = sp.tx === null ? 0 : sp.tx, gy = sp.tx === null ? 0 : sp.ty;
      sp.vx += (-k * 1.3 * (sp.x - gx) - c * sp.vx - alx * 0.9) * dt;
      sp.vy += (-k * (sp.y - gy) - c * sp.vy - aly * 0.9) * dt;
      sp.x += sp.vx * dt; sp.y += sp.vy * dt;
      if (Math.abs(sp.x) > max) { sp.x = Math.sign(sp.x) * max; sp.vx *= -0.3; }
      if (Math.abs(sp.y) > max) { sp.y = Math.sign(sp.y) * max; sp.vy *= -0.3; }
      sp.vs += (-k * 1.2 * (sp.s - sp.ts) - c * sp.vs) * dt; sp.s = clamp(sp.s + sp.vs * dt, -0.25, 0.5);
    });
    for (const dn of st.dents) dn.k += (dn.tk - dn.k) * Math.min(1, dt * 8);
    st.dents = st.dents.filter((d) => d.tk > 0 || d.k > 0.01);
  }
  // modo Fuckable Ass: Nyx e amigas (abertas direto) ou robô comprada/importada com o 🍑 ligado
  const direct = () => cur && (cur.kind === 'nyx' || cur.kind === 'friend');
  const isNyx = () => !!cur && (direct() || st.fam);
  const periods = () => (isNyx() ? F.periods : L.humpPeriod);
  /* ---- modo Fuckable Ass: empurrão fundo, invisível e clímax ---- */
  function famStep(dt) {
    const unit = cur.ih / 384, [tx, ty] = thrustDir(), [cx, cy] = centroid();
    if (st.deep) { // entra devagar, segura, sai: a bunda achata e o corpo vai junto
      const prev = st.deepPh; st.deepPh = (st.deepPh + dt / F.deep) % 1;
      const d = Math.pow(Math.sin(st.deepPh * Math.PI), 2);
      st.springs.forEach((sp) => { sp.ts = d * 0.3; });
      if (prev < 0.5 && st.deepPh >= 0.5) { SFX.play('thump'); ring(cx, cy, 0.9); if (Math.random() < 0.5) SFX.play('sigh'); if (Math.random() < 0.3) say('fam_deep'); heart(); }
    }
    if (st.invis) { // ninguém à vista, mas ela sente: o centro afunda no ritmo e ondas saem dali
      st.invT -= dt;
      if (st.invT <= 0) {
        st.invT = F.invis;
        const dn = { x: P.slot[0], y: P.slot[1], r: Math.min(P.bumps[0].rx, P.bumps[0].ry) * 0.9, k: 0, tk: 0.45, life: 0.22 };
        st.dents.push(dn); ring(P.slot[0], P.slot[1], 0.7);
        st.body.vx += tx * 60 * unit; st.body.vy += ty * 60 * unit;
        st.springs.forEach((sp) => { sp.vs += 1.8; sp.vy += (Math.random() - 0.5) * 50; });
        SFX.play('thump'); if (Math.random() < 0.25) SFX.play('sigh');
      }
      for (const dn of st.dents) if (dn.life !== undefined) { dn.life -= dt; if (dn.life <= 0) dn.tk = 0; }
    }
    if (st.climax > 0) { // tremedeira, brilho e corações; depois relaxa
      st.climax -= dt;
      const k = clamp(st.climax / F.climax, 0, 1);
      if (Math.random() < dt * 30) st.springs.forEach((sp) => { sp.vx += (Math.random() - 0.5) * 260 * k * unit; sp.vy += (Math.random() - 0.5) * 260 * k * unit; sp.vs += (Math.random() - 0.3) * 3 * k; });
      st.body.vx += (Math.random() - 0.5) * 900 * k * dt * unit; st.body.vy += (Math.random() - 0.5) * 900 * k * dt * unit;
      st.glow = 0.25 + 0.25 * Math.sin(st.t * 20) * k;
      if (Math.random() < dt * 10 * k) heart();
      if (Math.random() < dt * 1.6 * k) SFX.play('sigh');
      if (st.climax <= 0) { st.glow = 0; st.hump = 0; st.twerk = false; st.deep = false; st.invis = false; say('fam_after'); playBar(); }
    }
    st.climaxCd = Math.max(0, st.climaxCd - dt);
  }
  function climax() {
    if (st.climax > 0 || st.climaxCd > 0) return;
    st.climax = F.climax; st.climaxCd = F.climax + F.climaxCd;
    say('fam_climax'); SFX.play('sigh'); SFX.play('slap');
    for (let k = 0; k < 10; k++) heart();
    const [cx, cy] = centroid(); ring(cx, cy, 1.4);
  }
  function humpHit(level) {
    const [tx, ty] = thrustDir(), v = (50 + level * 22) * (cur.ih / 384);
    st.body.vx += tx * v; st.body.vy += ty * v;
    st.springs.forEach((sp) => { sp.vs += 1.2 + level * 0.45; sp.vy += (Math.random() - 0.5) * 40; });
    const p = level >= 4 ? 'slap' : 'thump'; SFX.play(p);
    const [cx, cy] = centroid(); ring(cx, cy, 0.5 + level * 0.12);
    if (Math.random() < 0.35 + level * 0.08) heart();
    drain(L.drain.hump * (0.6 + level * 0.25)); earn(1);
    if (Math.random() < 0.12) say(isNyx() ? 'fam_pound' : 'lab_slap');
    if (isNyx() && level >= 3 && Math.random() < 0.3) SFX.play('sigh');
  }

  /* ===================== EFEITOS (canvas 2D) ===================== */
  function part(kind, x, y, vx, vy, life, txt) { if (st.parts.length < 80) st.parts.push({ kind, x, y, vx, vy, life, t: 0, txt }); }
  function heart() { const [x, y] = toScreen(P.head[0], P.head[1]); part('txt', x + (Math.random() - 0.5) * 40, y, (Math.random() - 0.5) * 30, -50, 1.4, pick(['♥', '💕', '💜'])); }
  function ring(ix, iy, big) { deform(ix, iy, 1, out2); const [x, y] = toScreen(out2[0], out2[1]); part('ring', x, y, 0, 0, 0.45, big); }
  function drawFx(dt) {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, view.W, view.H);
    if (!cur || mode === 'hub') return;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // marcas de tapa (seguem a deformação)
    for (const m of st.marks) {
      m.t += dt; deform(m.x, m.y, 1, out2); const [x, y] = toScreen(out2[0], out2[1]);
      c.globalAlpha = clamp(1 - m.t / 1.6, 0, 1) * 0.7;
      c.save(); c.translate(x, y); c.rotate(m.rot); c.font = `${Math.round(30 * m.p + 22)}px system-ui, sans-serif`; if (!(icons && icons.draw(c, 'hand', 0, 0, 30 * m.p + 26))) c.fillText('✋', 0, 0); c.restore();
    }
    st.marks = st.marks.filter((m) => m.t < 1.6);
    for (const p of st.parts) {
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const a = clamp(1 - p.t / p.life, 0, 1); c.globalAlpha = a;
      if (p.kind === 'ring') {
        c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, (12 + p.t * 140) * p.txt, 0, Math.PI * 2); c.stroke();
      } else { c.font = '22px system-ui, sans-serif'; c.fillStyle = '#ff7ad0'; c.fillText(p.txt, p.x, p.y); }
    }
    st.parts = st.parts.filter((p) => p.t < p.life);
    c.globalAlpha = 1;
    if (st.anim) drawBatteryAnim(dt);
    drawPartner(dt);
    if (mode === 'manual') drawHandles();
  }
  // parceiro (👤): silhueta na frente, cilindro atrás (a ponta some no corpo); segue o hump/encoxada
  function drawPartner(dt) {
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.clearRect(0, 0, view.W, view.H);
    if (!PT || !(S.partner || isNyx()) || st.off || !P.bumps.length || st.invis) return;
    if (st.deep) PS.d = Math.pow(Math.sin(st.deepPh * Math.PI), 2);
    else if (st.hump > 0) PS.d = Math.pow(clamp(1 - st.humpT / periods()[st.hump - 1], 0, 1), 2);
    else if (st.grind) PS.d = 0.8 + 0.2 * Math.sin(st.t * 2.4);
    else { // ritmo próprio, de leve
      PS.ph += dt * Math.PI * 2 * 1.1; PS.d = Math.pow((1 - Math.cos(PS.ph)) / 2, 1.5);
      if (PS.d > 0.92 && !PS.peak) { PS.peak = true; st.springs.forEach((sp) => { sp.vs += 1.2; sp.vy += 40; }); drain(L.drain.hump * 0.3); }
      else if (PS.d < 0.5) PS.peak = false;
    }
    if (isNyx()) { // vista de trás: vem do lado do jogador até a entrada (slot)
      deform(P.slot[0], P.slot[1], 1, out2); const [ex, ey] = toScreen(out2[0], out2[1]), size = cur.ih * view.s;
      if (S.famP === 0) PT.cylinderFront(ctx, ex, ey, ex + size * 0.05, view.H + size * 0.1, size, PS.d);
      else if (S.famP === 1) PT.manFront(ctx, ex, ey, size, PS.d, 0.42);
      else if (toyImg && toyImg.complete && toyImg.naturalWidth) PT.toyFront(ctx, toyImg, ex, ey, ex + size * 0.05, view.H + size * 0.1, size, PS.d);
      return;
    }
    const [cx, cy] = centroid(); deform(cx, cy, 1, out2); const [x, y] = toScreen(out2[0], out2[1]);
    const size = cur.ih * view.s * 0.6, flip = P.head[0] > cx; // ele fica do lado oposto ao rosto
    if (S.partner === 2) PT.cylinder(bctx, x, y, size * 1.4, PS.d);
    else PT.man(ctx, x, y, size, PS.d, flip, 0.4);
  }
  function drawBattery(c, x, y, w, h, fill) {
    c.fillStyle = '#111'; c.fillRect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4);
    c.fillStyle = '#2d2d2d'; c.fillRect(x - w / 2, y - h / 2, w, h);
    c.fillStyle = '#7cf29a'; c.fillRect(x - w / 2 + 2, y + h / 2 - 2 - (h - 4) * fill, w - 4, (h - 4) * fill);
    c.fillStyle = '#111'; c.fillRect(x - w / 4, y - h / 2 - 6, w / 2, 5);
    c.fillStyle = '#ffe14d'; c.font = `${Math.round(w * 0.8)}px system-ui, sans-serif`; c.fillText('⚡', x, y);
  }
  function drawBatteryAnim(dt) {
    const A = st.anim; A.t += dt;
    const c = ctx, i = P.bumps.length ? slotBump() : -1;
    deform(P.slot[0], P.slot[1], 1, out2); const [sx, sy] = toScreen(out2[0], out2[1]);
    const x0 = view.W / 2, y0 = view.H + 30;
    if (A.t < 0.8) { // voa até a entrada
      const u = A.t / 0.8, e = 1 - Math.pow(1 - u, 3);
      const x = x0 + (sx - x0) * e, y = y0 + (sy - 60 - y0) * e - Math.sin(u * Math.PI) * 60;
      c.save(); c.translate(x, y); c.rotate((1 - e) * 1.2); drawBattery(c, 0, 0, 22, 40, 1); c.restore();
    } else if (A.t < 1.2) { // encaixa: desliza para dentro
      const u = (A.t - 0.8) / 0.4;
      c.save(); c.globalAlpha = 1 - u * 0.8; c.translate(sx, sy - 60 * (1 - u) - 10 * u); c.scale(1 - u * 0.6, 1 - u * 0.6);
      drawBattery(c, 0, 0, 22, 40, 1); c.restore();
      if (!A.clicked && u > 0.6) {
        A.clicked = true; SFX.play('kick');
        if (i >= 0) { st.springs[i].vs += 4; st.springs[i].vy += 120; }
      }
    } else { // carrega
      const u = clamp((A.t - 1.2) / 1.1, 0, 1);
      setBattery(A.from + (L.battery.charge) * u);
      c.strokeStyle = '#7cf29a'; c.lineWidth = 4; c.globalAlpha = 1 - u * 0.5;
      c.beginPath(); c.arc(sx, sy, 16 + u * 22, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); c.stroke(); c.globalAlpha = 1;
      if (Math.random() < 0.4) part('txt', sx + (Math.random() - 0.5) * 30, sy, 0, -60, 0.7, '⚡');
      st.glow = 0.6 * Math.sin(u * Math.PI);
      if (u >= 1) {
        st.anim = null; st.glow = 0; st.off = false; st.lowSaid = false; SFX.play('coin'); say('lab_on');
        st.body.vy -= 60; save(); playBar();
      }
    }
  }
  function slotBump() { // glúteo mais perto da entrada da bateria
    let best = 0, bd = Infinity;
    P.bumps.forEach((b, i) => { const d = Math.hypot(b.cx - P.slot[0], b.cy - P.slot[1]); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  /* ===================== DESENHO ===================== */
  function draw() {
    if (!gl || !cur) return;
    const W = view.W, H = view.H;
    for (let i = 0; i < NV; i++) {
      deform(base[i * 2], base[i * 2 + 1], wgt[i], out2);
      const sx = view.ox + out2[0] * view.s, sy = view.oy + out2[1] * view.s;
      verts[i * 4] = (sx / W) * 2 - 1; verts[i * 4 + 1] = 1 - (sy / H) * 2;
    }
    gl.viewport(0, 0, glc.width, glc.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texImg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texReg);
    gl.uniform1f(U.sil, st.sil ? 1 : 0); gl.uniform1f(U.hide, st.hide ? 1 : 0); gl.uniform1f(U.gray, st.gray); gl.uniform1f(U.glow, st.glow);
    gl.drawElements(gl.TRIANGLES, G * G * 6, gl.UNSIGNED_SHORT, 0);
  }

  /* ===================== FALA ===================== */
  let bubbleT = 0;
  function say(key) {
    const list = D.lines[key]; if (!list || !cur) return;
    bubble.textContent = pick(list); bubble.hidden = false; bubbleT = 2.6;
    bubble.style.left = '0px'; bubble.className = 'side-r'; bubbleW = Math.min(view.W * 0.7, bubble.offsetWidth + 4); // mede 1x por fala
  }
  let bubbleW = 180;
  function placeBubble() { // ao lado do rosto, sem cobrir
    const [x, y] = toScreen(P.head[0], P.head[1]), off = 0.09 * Math.max(cur.iw, cur.ih) * view.s;
    const right = x + off + bubbleW <= view.W || x - off - bubbleW < 0;
    bubble.className = right ? 'side-r' : 'side-l';
    bubble.style.left = (right ? clamp(x + off, 4, view.W - bubbleW) : clamp(x - off, bubbleW, view.W)) + 'px';
    bubble.style.top = clamp(y, 70, view.H - 60) + 'px';
  }

  /* ===================== TOQUE ===================== */
  let drag = null, edit = null;
  function hit(ix, iy) {
    if (ix < 0 || iy < 0 || ix >= cur.iw || iy >= cur.ih) return null;
    if (cur.alpha[(iy | 0) * cur.iw + (ix | 0)] < 128) return null;
    let bi = -1, bd = 1;
    P.bumps.forEach((b, i) => {
      const ca = Math.cos(b.a), sa = Math.sin(b.a), dx = ix - b.cx, dy = iy - b.cy;
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca, d = (lx / b.rx) ** 2 + (ly / b.ry) ** 2;
      if (d < bd) { bd = d; bi = i; }
    });
    if (bi >= 0) return { zone: 'bump', i: bi };
    if (Math.hypot(ix - P.head[0], iy - P.head[1]) < 0.09 * Math.max(cur.iw, cur.ih)) return { zone: 'head' };
    return { zone: 'body' };
  }
  function local(i, dx, dy) { const b = P.bumps[i], ca = Math.cos(b.a), sa = Math.sin(b.a); return [dx * ca + dy * sa, -dx * sa + dy * ca]; }
  function rel(e) { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  const touches = new Map(); let pinch = null;
  function pinchInfo() { const [a, b] = [...touches.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  glc.addEventListener('pointerdown', (e) => {
    if (!cur || mode === 'hub' || !panel.hidden) return;
    e.stopPropagation();
    const [sx, sy] = rel(e);
    if (e.pointerType === 'touch') touches.set(e.pointerId, [sx, sy]); // pinça só com os dedos
    if (touches.size === 2) { // dois dedos: zoom e mover (cancela o toque em andamento)
      if (drag) { const h = drag.h; if (h.zone === 'bump') { st.springs[h.i].tx = null; if (drag.squeeze) drag.squeeze.tk = 0; } drag = null; }
      edit = null; pinch = Object.assign(pinchInfo(), { k: zoomK }); glc.setPointerCapture(e.pointerId); return;
    }
    if (touches.size > 2) return;
    if (mode === 'manual' && editDown(sx, sy)) { glc.setPointerCapture(e.pointerId); edit.id = e.pointerId; return; }
    const [ix, iy] = screenToImage(sx, sy); const h = hit(ix, iy);
    if (!h) return;
    if (st.off) { say('lab_low'); SFX.play('miss'); return; }
    glc.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, h, ix, iy, sx, sy, t0: performance.now(), moved: false, squeeze: null };
  });
  glc.addEventListener('pointermove', (e) => {
    const [sx, sy] = rel(e);
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [sx, sy]);
    if (pinch && touches.size === 2) {
      const p = pinchInfo();
      view.ox += p.x - pinch.x; view.oy += p.y - pinch.y; pinch.x = p.x; pinch.y = p.y;
      zoomAt(pinch.k * (p.d / pinch.d), p.x, p.y); return;
    }
    if (edit && e.pointerId === edit.id) return editMove(sx, sy);
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(sx - drag.sx, sy - drag.sy) > 6 && !drag.squeeze) drag.moved = true;
    if (drag.moved && drag.h.zone === 'bump') { // segurar e arrastar: o glúteo segue o dedo (limitado)
      const sp = st.springs[drag.h.i], [lx, ly] = local(drag.h.i, (sx - drag.sx) / view.s, (sy - drag.sy) / view.s);
      sp.tx = lx * 0.6; sp.ty = ly * 0.6;
      if (Math.random() < 0.05) { drain(L.drain.squeeze * 0.2); earn(1); }
    }
  });
  function up(e) {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size < 2) pinch = null; return; }
    if (edit && e.pointerId === edit.id) { editUp(); return; }
    if (!drag || e.pointerId !== drag.id) return;
    const h = drag.h;
    if (h.zone === 'bump') {
      const sp = st.springs[h.i];
      if (drag.squeeze) { // soltou o aperto: volta quicando
        drag.squeeze.tk = 0; sp.ts = 0; sp.vs -= 3.5; sp.vy -= 60; SFX.play('thump');
      } else if (!drag.moved) slap(h.i, drag.ix, drag.iy);
      sp.tx = null;
    } else if (h.zone === 'head' && !drag.moved) { kiss(); }
    else if (!drag.moved) { st.body.vy -= 25; SFX.play('tap'); }
    drag = null;
  }
  glc.addEventListener('pointerup', up);
  glc.addEventListener('pointercancel', up);
  function holdStep() { // segurar parado num glúteo = apertar (afunda sob o dedo)
    if (!drag || drag.moved || drag.h.zone !== 'bump' || st.off) return;
    const el = (performance.now() - drag.t0) / 1000;
    if (el < 0.3) return;
    const sp = st.springs[drag.h.i];
    if (!drag.squeeze) {
      drag.squeeze = { x: drag.ix, y: drag.iy, r: Math.min(P.bumps[drag.h.i].rx, P.bumps[drag.h.i].ry) * 0.7, k: 0, tk: 0 };
      st.dents.push(drag.squeeze); SFX.play('squeeze');
    }
    drag.squeeze.tk = Math.min(0.55, (el - 0.3) * 0.8) * (1.2 - st.firm * 0.5);
    sp.ts = Math.min(0.32, (el - 0.3) * 0.45);
    drain(L.drain.squeeze / 60); if (Math.random() < 0.03) earn(1);
  }
  function slap(i, ix, iy) {
    const sp = st.springs[i], p = 0.6 + Math.random() * 0.4, unit = cur.ih / 384;
    const b = P.bumps[i], [lx, ly] = local(i, ix - b.cx, iy - b.cy);
    sp.vx += (-lx / b.rx) * 260 * p * unit; sp.vy += (160 + 260 * p) * unit * (ly < 0 ? 1 : 0.6);
    sp.vs += 3 + 3 * p; st.body.vx += (Math.random() - 0.5) * 30;
    st.marks.push({ x: ix, y: iy, t: 0, rot: (Math.random() - 0.5) * 0.8, p });
    SFX.play('slap'); drain(L.drain.slap); earn(2);
    if (Math.random() < 0.4) say('lab_slap');
  }
  function kiss() {
    if (st.off) return;
    for (let k = 0; k < 6; k++) heart();
    st.body.vy -= 40; st.glow = 0.4; setTimeout(() => { st.glow = 0; }, 250);
    SFX.play('kiss'); say('lab_kiss'); drain(L.drain.kiss); earn(2);
  }

  /* ===================== MODO MANUAL ===================== */
  let sel = { kind: 'bump', i: 0 }, tab = 'bumps';
  function handles() {
    const H = [];
    const cfg = cur.cfg, w = cur.iw, h = cur.ih;
    if (tab === 'bumps' || tab === 'test') P.bumps.forEach((b, i) => {
      const ca = Math.cos(b.a), sa = Math.sin(b.a);
      H.push({ k: 'c', i, x: b.cx, y: b.cy });
      H.push({ k: 'rx', i, x: b.cx + ca * b.rx, y: b.cy + sa * b.rx });
      H.push({ k: 'ry', i, x: b.cx - sa * b.ry, y: b.cy + ca * b.ry });
      const rr = b.ry + 26 / view.s; H.push({ k: 'rot', i, x: b.cx + sa * rr, y: b.cy - ca * rr });
    });
    if (tab === 'area') cfg.poly.forEach(([x, y], i) => H.push({ k: 'v', i, x: x * w, y: y * h }));
    if (tab === 'points') { H.push({ k: 'head', x: P.head[0], y: P.head[1] }); H.push({ k: 'slot', x: P.slot[0], y: P.slot[1] }); }
    return H;
  }
  function drawHandles() {
    const c = ctx, cfg = cur.cfg;
    c.lineWidth = 2;
    if (tab === 'area') {
      c.strokeStyle = '#fff'; c.setLineDash([6, 4]); c.beginPath();
      cfg.poly.forEach(([x, y], i) => { const [a, b] = toScreen(x * cur.iw, y * cur.ih); i ? c.lineTo(a, b) : c.moveTo(a, b); });
      c.closePath(); c.stroke(); c.setLineDash([]);
    }
    if (tab === 'bumps' || tab === 'test') P.bumps.forEach((b, i) => {
      const [x, y] = toScreen(b.cx, b.cy);
      c.strokeStyle = sel.kind === 'bump' && sel.i === i ? '#7cf29a' : '#fff';
      c.beginPath(); c.ellipse(x, y, b.rx * view.s, b.ry * view.s, b.a, 0, Math.PI * 2); c.stroke();
      // seta do eixo de balanço (para baixo no ângulo da elipse)
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.sin(b.a) * 24, y + Math.cos(b.a) * 24); c.stroke();
    });
    for (const hd of handles()) {
      const [x, y] = toScreen(hd.x, hd.y);
      if (hd.k === 'head' || hd.k === 'slot') { c.font = '24px system-ui, sans-serif'; c.fillText(hd.k === 'head' ? '💋' : '🔋', x, y); continue; }
      c.fillStyle = hd.k === 'rot' ? '#ffd35c' : hd.k === 'c' ? '#7cf29a' : '#fff';
      c.strokeStyle = '#000'; c.beginPath(); c.arc(x, y, hd.k === 'c' ? 8 : 6, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
  function editDown(sx, sy) {
    if (tab === 'test') return false;
    let best = null, bd = 22;
    for (const hd of handles()) { const [x, y] = toScreen(hd.x, hd.y); const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = hd; } }
    if (!best) return false;
    edit = { h: best }; if (best.i !== undefined) sel = { kind: best.k === 'v' ? 'v' : 'bump', i: best.i };
    SFX.play('ui'); return true;
  }
  function editMove(sx, sy) {
    const h = edit.h, w = cur.iw, hh = cur.ih, cfg = cur.cfg;
    const ix = clamp((sx - view.ox) / view.s, -0.5 * w, 1.5 * w), iy = clamp((sy - view.oy) / view.s, -0.5 * hh, 1.5 * hh);
    if (h.k === 'v') { cfg.poly[h.i] = [ix / w, iy / hh]; applyCfg(true); return; }
    if (h.k === 'head') cfg.head = [ix / w, iy / hh];
    else if (h.k === 'slot') cfg.slot = [ix / w, iy / hh];
    else {
      const b = cfg.bumps[h.i], B = P.bumps[h.i], dx = ix - B.cx, dy = iy - B.cy;
      const ca = Math.cos(B.a), sa = Math.sin(B.a);
      if (h.k === 'c') { b.x = ix / w; b.y = iy / hh; }
      else if (h.k === 'rx') b.rx = clamp(Math.abs(dx * ca + dy * sa) / w, 0.02, 1);
      else if (h.k === 'ry') b.ry = clamp(Math.abs(-dx * sa + dy * ca) / hh, 0.02, 1);
      else if (h.k === 'rot') b.a = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
    }
    applyCfg(false);
  }
  function editUp() { edit = null; }
  function enterManual() { setMode('manual'); tab = 'bumps'; manBar(); layout(); }
  async function doneManual() {
    if (cur.kind === 'robot') { cfgOver[cur.id] = cur.cfg; saveOver(); }
    else { cur.rec.cfg = cur.cfg; try { await putImport(cur.rec); } catch (e) { toast('Não consegui salvar o ajuste.'); } }
    setMode('play'); playBar(); layout(); toast('Pronto para teste! ✅'); SFX.play('coin');
  }

  /* ===================== INTERFACE (DOM) ===================== */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, fn, cls) { const b = el('button', cls, text); b.addEventListener('click', (e) => { e.stopPropagation(); SFX.play('ui'); fn(b); }); return b; }
  let crTxt = null;
  function topLine() {
    if (icons && !crTxt) { crTxt = document.createTextNode(''); topCr.replaceChildren(icons.el('gem'), crTxt); }
    if (crTxt) crTxt.data = ' ' + LS.cr; else topCr.textContent = '💠 ' + LS.cr;
    if (!cur || mode === 'hub') { topName.textContent = 'Casa Mágica'; topBat.textContent = '🔋×' + LS.cells; return; }
    topName.textContent = cur.name + (cur.trial ? ' (teste)' : '');
    topBat.textContent = isNyx() ? '♾️' : cur.kind === 'robot' ? '🔋 ' + Math.ceil(batteryOf()) + '%' : '🖼️';
  }
  function setMode(m) {
    mode = m;
    root.className = (m === 'hub' ? 'hub' : 'play') + (isNyx() && m !== 'hub' ? ' fam' : '');
    hub.hidden = m !== 'hub'; bar.hidden = m !== 'play'; man.hidden = m !== 'manual';
    glc.hidden = m === 'hub'; backc.hidden = m === 'hub'; bubble.hidden = true; zoomBox.hidden = m === 'hub';
    if (m === 'hub') { cur = null; drag = null; edit = null; }
    topLine();
  }
  function famBar() {
    bar.replaceChildren();
    const r1 = el('div', 'row'), r2 = el('div', 'row');
    const stopOthers = (keep) => { if (keep !== 'hump') st.hump = 0; if (keep !== 'deep') { st.deep = false; st.springs.forEach((s) => { s.ts = 0; }); } };
    r1.append(
      btn(st.hump ? `🍑 Pounding ${st.hump}/4` : '🍑 Pounding', () => { stopOthers('hump'); st.hump = (st.hump + 1) % 5; st.humpT = 0; playBar(); }, st.hump ? 'on' : ''),
      btn('🔁 Twerk', () => { st.twerk = !st.twerk; playBar(); }, st.twerk ? 'on' : ''),
      btn('⬇️ Deep push', () => { stopOthers('deep'); st.deep = !st.deep; st.deepPh = 0; playBar(); }, st.deep ? 'on' : ''),
      btn('👻 Invisível', () => { st.invis = !st.invis; st.invT = 0; if (st.invis) say('fam_invis'); playBar(); }, st.invis ? 'on' : ''),
    );
    const sl = el('label', 'firm'); sl.append(el('span', null, '🍮'));
    const rng = el('input'); rng.type = 'range'; rng.min = 0; rng.max = 100; rng.value = Math.round(st.firm * 100);
    rng.setAttribute('aria-label', 'Flácida ou durinha');
    rng.addEventListener('input', () => { st.firm = clamp(rng.value / 100, 0, 1); });
    sl.append(rng, el('span', null, '🍑'));
    const vis = st.hide ? '🙈 Só bunda' : st.sil ? '👤 Contorno' : '🎨 Corpo todo';
    r2.append(sl,
      btn(vis, () => { if (st.hide) { st.hide = false; st.sil = true; } else if (st.sil) st.sil = false; else st.hide = true; playBar(); }, st.hide ? 'on' : ''),
      btn('💥 Clímax', () => climax(), st.climax > 0 ? 'on' : ''),
    );
    if (!direct()) r2.append(btn('↩ Normal', () => famToggle(false)));
    bar.append(r1, r2); topLine();
  }
  function playBar() {
    if (isNyx()) return famBar();
    bar.replaceChildren();
    const r1 = el('div', 'row'), r2 = el('div', 'row');
    const off = st.off;
    r1.append(
      btn('💋 Beijo', () => kiss(), off ? 'dis' : ''),
      btn(st.hump ? `🍑 Hump ${st.hump}/5` : '🍑 Hump', () => { if (st.off) return; st.hump = (st.hump + 1) % 6; st.grind = false; st.humpT = 0; playBar(); }, st.hump ? 'on' : ''),
      btn('🫂 Encoxar', () => { if (st.off) return; st.grind = !st.grind; st.hump = 0; if (!st.grind) st.springs.forEach((s) => { s.ts = 0; s.tx = null; }); playBar(); }, st.grind ? 'on' : ''),
      btn('🔁 Auto twerk', () => { if (st.off) return; st.twerk = !st.twerk; playBar(); }, st.twerk ? 'on' : ''),
    );
    const sl = el('label', 'firm'); sl.append(el('span', null, '🍮'));
    const rng = el('input'); rng.type = 'range'; rng.min = 0; rng.max = 100; rng.value = Math.round(st.firm * 100);
    rng.setAttribute('aria-label', 'Flácida ou durinha');
    rng.addEventListener('input', () => { st.firm = clamp(rng.value / 100, 0, 1); });
    sl.append(rng, el('span', null, '🍑'));
    r2.append(sl,
      btn(st.sil ? '👤 Contorno' : '👤 Cores', () => { st.sil = !st.sil; playBar(); }, st.sil ? 'on' : ''),
      btn('🔋', () => batteryPanel()),
      btn('🔧', () => enterManual()),
    );
    // Fuckable Ass para robô comprada e imagem importada (as de teste não)
    if ((cur.kind === 'robot' && !cur.trial && LS.own.includes(cur.id)) || cur.kind === 'import') {
      r2.append(btn('🍑', () => famToggle(true), S.level >= F.level ? 'famgo' : 'famgo locked'));
    }
    bar.append(r1, r2);
    bar.querySelectorAll('.dis').forEach((b) => { b.disabled = off; });
    topLine();
  }
  function manBar() {
    man.replaceChildren();
    const tabs = el('div', 'row tabs');
    for (const [k, t] of [['bumps', 'Glúteos'], ['area', 'Área'], ['points', 'Pontos'], ['test', 'Testar']]) {
      tabs.append(btn(t, () => { tab = k; manBar(); }, tab === k ? 'on' : ''));
    }
    const row = el('div', 'row');
    if (tab === 'bumps') {
      row.append(
        btn('+ Glúteo', () => { if (cur.cfg.bumps.length >= 6) return toast('Máximo de 6.'); cur.cfg.bumps.push({ x: 0.5, y: 0.6, rx: 0.14, ry: 0.16, a: 0 }); sel = { kind: 'bump', i: cur.cfg.bumps.length - 1 }; applyCfg(false); }),
        btn('– Remover', () => { if (sel.kind !== 'bump' || !cur.cfg.bumps[sel.i]) return; cur.cfg.bumps.splice(sel.i, 1); sel.i = 0; applyCfg(false); }),
      );
      man.append(tabs, row, el('p', 'hint', 'Verde = mover · branco = tamanho · amarelo = ângulo do balanço'));
    } else if (tab === 'area') {
      row.append(
        btn('+ Ponto', () => { const p = cur.cfg.poly; if (p.length >= 32) return; let bi = 0, bl = -1;
          p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l > bl) { bl = l; bi = i; } });
          const a = p[bi], b = p[(bi + 1) % p.length]; p.splice(bi + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); applyCfg(true); }),
        btn('– Ponto', () => { const p = cur.cfg.poly; if (p.length <= 3) return; p.splice(sel.kind === 'v' && p[sel.i] ? sel.i : p.length - 1, 1); applyCfg(true); }),
      );
      man.append(tabs, row);
      if (cur.kind === 'import') {
        const lab = el('label', 'firm'); lab.append(el('span', null, '✂️ Fundo'));
        const r = el('input'); r.type = 'range'; r.min = 0; r.max = 60; r.value = cur.cfg.bg;
        r.addEventListener('change', () => { cur.cfg.bg = +r.value; prepareImage(cur.src); });
        lab.append(r); man.append(lab);
      }
      man.append(el('p', 'hint', 'A área dentro da linha fica colorida; o resto vira silhueta.'));
    } else if (tab === 'points') {
      man.append(tabs, el('p', 'hint', 'Arraste 💋 (rosto, beijo) e 🔋 (entrada da bateria).'));
    } else {
      row.append(btn('💋 Beijo', () => kiss()), btn('🍑 Hump', () => { st.hump = st.hump ? 0 : 3; st.grind = false; }),
        btn('🫂 Encoxada', () => { st.grind = !st.grind; st.hump = 0; if (!st.grind) st.springs.forEach((s) => { s.ts = 0; s.tx = null; }); }));
      man.append(tabs, row, el('p', 'hint', 'Toque, segure e arraste os glúteos para testar a física.'));
    }
    const last = el('div', 'row');
    last.append(btn('↺ Padrão', () => { cur.cfg = cur.kind === 'robot' ? robotDef(cur.id) : JSON.parse(JSON.stringify(IMPORT_DEF)); applyCfg(true); if (cur.kind === 'import') prepareImage(cur.src); }),
      btn('✅ Pronto para teste', () => doneManual(), 'good'));
    man.append(last);
    requestAnimationFrame(layout);
  }

  /* ---- painéis ---- */
  function showPanel(title, lines, buttons, extra) {
    panel.replaceChildren();
    const box = el('div'); box.append(el('h2', null, title));
    for (const l of lines) box.append(el('p', null, l));
    if (extra) box.append(extra);
    for (const [t, fn, cls] of buttons) box.append(btn(t, fn, cls || 'ghost'));
    panel.append(box); panel.hidden = false;
  }
  const closePanel = () => { panel.hidden = true; };
  function catalogToday() {
    const ids = ROBOTS.map((r) => r.id), di = dayIndex(), cyc = Math.ceil(ids.length / L.perDay);
    let seed = (Math.floor(di / cyc) * 2654435761) >>> 0; // embaralha a cada ciclo; cada robô aparece 1x por ciclo
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const s = (di % cyc) * L.perDay;
    return ids.slice(s, s + L.perDay);
  }
  function untilMidnight() {
    const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const s = Math.max(0, (m - n) / 1000); return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  }
  function card(id, actions) {
    const r = robotById(id), c = el('div', 'card');
    const img = el('img'); img.src = assets.urls[id]; img.alt = r.name; img.draggable = false;
    const info = el('div', 'info'); info.append(el('b', null, r.name), el('small', null, r.line));
    const acts = el('div', 'acts'); for (const [t, fn, cls] of actions) acts.append(btn(t, fn, cls));
    info.append(acts); c.append(img, info); return c;
  }
  function catalog() {
    const list = el('div', 'cards');
    for (const id of catalogToday()) {
      const r = robotById(id), own = LS.own.includes(id), tried = LS.trial[id] === dayKey();
      const acts = own ? [['💜 Abrir', () => { closePanel(); openRobot(id, false); }, 'good']]
        : [[tried ? 'Testada hoje' : '🧪 Testar', () => { if (tried) return; LS.trial[id] = dayKey(); save(); closePanel(); openRobot(id, true); }, tried ? 'dis' : ''],
          [`💠 ${r.price}`, () => buy(id), 'good']];
      list.append(card(id, acts));
    }
    showPanel('📖 Catálogo de hoje', [`3 robôs novas por dia · próximas em ${untilMidnight()}`], [['Fechar', closePanel]], list);
    list.querySelectorAll('button.dis').forEach((b) => { b.disabled = true; });
  }
  function buy(id) {
    const r = robotById(id);
    if (LS.own.includes(id)) return;
    if (LS.cr < r.price) return toast(`Faltam 💠 ${r.price - LS.cr}. Teste robôs para ganhar créditos.`);
    LS.cr -= r.price; LS.own.push(id); LS.bat[id] = 100; save(); SFX.play('coin');
    closePanel(); openRobot(id, false).then(() => say('lab_bought'));
  }
  function trialEnd() {
    const r = robotById(cur.id); say('lab_trialEnd');
    showPanel('Fim do teste', [`${r.name} gostou de você~`, `Comprada, ela fica sempre disponível.`],
      [[`💠 Comprar (${r.price})`, () => buy(cur.id), 'good'], ['📖 Catálogo', () => { closePanel(); setMode('hub'); catalog(); }]]);
  }
  function mine() {
    const list = el('div', 'cards');
    if (!LS.own.length) list.append(el('p', null, 'Nenhuma ainda. Compre no catálogo!'));
    for (const id of LS.own) list.append(card(id, [[`💜 Abrir · 🔋${Math.ceil(LS.bat[id] || 0)}%`, () => { closePanel(); openRobot(id, false); }, 'good']]));
    showPanel('💜 Minhas robôs', [], [['Fechar', closePanel]], list);
  }
  function shop(after) {
    showPanel('🔋 Baterias', [`Estoque: ${LS.cells}`, `Cada uma enche ${L.battery.charge}% · 💠 ${L.battery.cost}`, `Seus créditos: 💠 ${LS.cr}`],
      [[`Comprar 1 (💠 ${L.battery.cost})`, () => {
        if (LS.cr < L.battery.cost) return toast('Créditos insuficientes.');
        LS.cr -= L.battery.cost; LS.cells++; save(); SFX.play('coin'); shop(after); topLine();
      }, 'good'], ...(after ? [['🔌 Inserir na robô', () => { closePanel(); insertBattery(); }, 'good']] : []), ['Fechar', closePanel]]);
  }
  function batteryPanel() {
    if (!cur) return;
    if (cur.kind !== 'robot') return toast('Imagens do quadro não usam bateria.');
    if (cur.trial) return showPanel('Bateria de teste', [`Restam ${Math.ceil(batteryOf())}%.`, 'Compre a robô para usar baterias da loja.'],
      [[`💠 Comprar (${robotById(cur.id).price})`, () => buy(cur.id), 'good'], ['Fechar', closePanel]]);
    shop(true);
  }
  async function frame_() { // quadro premium: lista das imagens importadas
    let all = [];
    try { all = await listImports(); } catch (e) { toast('O navegador bloqueou o armazenamento local.'); }
    const list = el('div', 'cards');
    for (const o of all.sort((a, b) => b.t - a.t)) {
      const c = el('div', 'card'), cv = el('canvas', 'thumb'); cv.width = 64; cv.height = 64;
      createImageBitmap(o.blob).then((b) => { const g = cv.getContext('2d'); const k = Math.min(64 / b.width, 64 / b.height);
        g.drawImage(b, (64 - b.width * k) / 2, (64 - b.height * k) / 2, b.width * k, b.height * k); if (b.close) b.close(); }).catch(() => {});
      const info = el('div', 'info'), acts = el('div', 'acts');
      acts.append(btn('▶ Abrir', () => { closePanel(); openImport(o, false); }, 'good'),
        btn('🗑️', () => { delImport(o.id).then(frame_).catch(() => toast('Não consegui apagar.')); }));
      info.append(el('b', null, String(o.name).slice(0, 24)), acts); c.append(cv, info); list.append(c);
    }
    showPanel('🖼️ Quadro premium', [`Importe imagens (até ${L.maxImports}). Elas ficam só neste aparelho.`, 'Depois ajuste os glúteos no modo manual.'],
      [['📥 Importar imagem', () => { closePanel(); fileIn.click(); }, 'good'], ['Fechar', closePanel]], list);
  }

  const zoomBox = $('#labzoom');
  zoomBox.append(btn('＋', () => { const [x, y] = zoomFocus(); zoomAt(zoomK * 1.4, x, y); }),
    btn('－', () => { const [x, y] = zoomFocus(); zoomAt(zoomK / 1.4, x, y); }),
    btn('⟲', () => zoomAt(1, 0, 0)));
  const FAM_P = ['Cilindro', 'Corpo', 'Brinquedo rosa'];
  const pBtn = btn('👤', () => {
    if (isNyx()) { S.famP = (S.famP + 1) % 3; toast('Parceiro: ' + FAM_P[S.famP]); }
    else { S.partner = (S.partner + 1) % 3; toast('Parceiro: ' + PT.NAMES[S.partner]); }
    pLabel(); save();
  });
  function pLabel() {
    if (isNyx()) { pBtn.textContent = ['🧪', '🕺', '🩷'][S.famP]; pBtn.classList.add('on'); return; }
    pBtn.textContent = ['👤', '🕺', '🧪'][S.partner]; pBtn.classList.toggle('on', S.partner > 0);
  }
  pLabel(); zoomBox.append(pBtn);
  // hub: botões fixos da sala
  hub.replaceChildren();
  const screens = el('div', 'screens'); for (let i = 0; i < 3; i++) screens.append(el('i'));
  hub.append(screens,
    btn('🖼️\nQuadro premium', () => frame_(), 'frame'),
    btn('📖\nCatálogo', () => catalog(), 'cat'),
    btn('💜\nMinhas robôs', () => mine(), 'mine'),
    btn('🔋\nBaterias', () => shop(false), 'shop'),
    btn('🗺️\nMapa', () => close(), 'exit'));
  $('#labexit').addEventListener('click', (e) => {
    e.stopPropagation(); SFX.play('ui');
    if (mode === 'manual') { setMode('play'); playBar(); layout(); return; }
    if (mode === 'play' && direct()) { close(); return; }
    if (mode === 'play' && st.fam) { famToggle(false); return; }
    if (mode === 'play') { save(); setMode('hub'); return; }
    close();
  });
  // eventos do laboratório não chegam ao palco principal
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) root.addEventListener(ev, (e) => e.stopPropagation());

  /* ===================== CICLO ===================== */
  function open() {
    active = true; root.hidden = false; setMode('hub'); layout();
    if (dailyCheck()) toast(`Bônus do dia: 💠 +${L.dailyBonus}`);
    topLine();
  }
  function close() { const fromNyx = direct() ? cur.kind : ''; cur = null; pLabel(); save(); active = false; root.hidden = true; panel.hidden = true; setMode('hub'); onExit(fromNyx); }
  async function openFam(friend) { // entra direto no modo (sem o hub da Casa Mágica); friend = {id,name,img,cfg}
    active = true; root.hidden = false; root.classList.add('fam');
    if (!(await openNyx(friend))) close();
  }
  function famToggle(on) { // robô comprada / importada: liga e desliga o modo na própria cena
    if (on && S.level < F.level) { toast(`Fuckable Ass libera no ❤ Nv ${F.level}`); return; }
    st.fam = on; st.hump = 0; st.grind = false; st.twerk = false; st.deep = false; st.invis = false; st.climax = 0; st.glow = 0;
    st.springs.forEach((s) => { s.ts = 0; s.tx = null; });
    if (on) { st.off = false; st.gray = 0; st.hide = true; st.sil = false; say('fam_start'); } else { st.off = batteryOf() <= 0; st.hide = false; st.sil = true; }
    root.classList.toggle('fam', on); pLabel(); playBar();
  }
  let topT = 0;
  function frame(dt) {
    if (!active) return;
    if (mode === 'hub' || !cur) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, fxc.width, fxc.height); return; }
    holdStep();
    acc += dt; let n = 0;
    while (acc >= STEP && n++ < 8) { physics(STEP); acc -= STEP; }
    if (n >= 8) acc = 0;
    st.gray += ((st.off && !st.anim ? 1 : 0) - st.gray) * Math.min(1, dt * 3);
    draw(); drawFx(dt);
    if (bubbleT > 0) { bubbleT -= dt; if (bubbleT <= 0) bubble.hidden = true; else placeBubble(); }
    topT -= dt; if (topT <= 0) { topT = 0.25; topLine(); }
  }
  return { open, openFam, frame, get active() { return active; } };
};
