/* Motor de animação "Moa" (usado pelo Animador e pelo jogo em "Minhas cenas").
 *
 * Projeto (arquivo .moa = JSON):
 *  { v:1, name, w, h, pixel, bg:{color, asset}, assets:{id:{data:'data:image/png;base64,...'}},
 *    chars:[{ id, name, x, y, s, flip, parts:[{ id, name, imgs:[assetId,...], x, y, w, h, px, py, parent, z, vis,
 *             grid:[gx,gy], sway, bumps:[{cx,cy,rx,ry,a,f}] }] }],
 *    clips:[{ id, name, dur, loop, tracks:{'charId/partId'|'charId/_root':[{t,r,x,y,sx,sy,a,f,e}]}, ev:[{t,s}] }] }
 *  Peça: retângulo (x,y,w,h) no espaço do personagem (origem = entre os pés), pivô (px,py) dentro da peça.
 *  Chave: r = graus, x/y = deslocamento, sx/sy = escala, a = opacidade, f = qual imagem (troca de quadro), e = suavização.
 *
 * Segurança: todo arquivo aberto passa por sanitize(): só números finitos dentro de limites, ids simples, nomes
 * curtos sem '<>', imagens só data:image/png|jpeg|webp em base64 e com tamanho máximo. Nada vira HTML.
 */
'use strict';
window.MoaAnim = (() => {
  const VER = 1;
  const LIM = { chars: 12, parts: 80, imgs: 8, clips: 40, keys: 6000, ev: 300, bumps: 6, assets: 160, img: 8e6, total: 80e6, name: 40, dur: 120 };
  const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const SNDS = ['slap', 'thump', 'sigh', 'kiss', 'pop', 'moan'];
  const EASES = ['linear', 'ease', 'in', 'out', 'step'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
  const str = (v, d, n = LIM.name) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, n) || d : d);
  const okId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v);
  let uid = 0;
  const newId = (p) => p + Date.now().toString(36).slice(-5) + (uid++).toString(36);

  /* ===================== PROJETO ===================== */
  function newProject() {
    return { v: VER, name: 'Minha cena', w: 400, h: 600, pixel: true, bg: { color: '#2a1f4a', asset: null }, assets: {}, chars: [],
      clips: [{ id: 'idle', name: 'Parado', dur: 2, loop: true, tracks: {}, ev: [] }] };
  }
  function sanitize(src) {
    if (!src || typeof src !== 'object') throw new Error('Arquivo inválido.');
    const p = newProject();
    p.name = str(src.name, 'Minha cena');
    p.w = num(src.w, 64, 4000, 400); p.h = num(src.h, 64, 4000, 600); p.pixel = src.pixel !== false;
    let total = 0;
    const A = src.assets && typeof src.assets === 'object' ? src.assets : {};
    for (const id of Object.keys(A).slice(0, LIM.assets)) {
      const d = A[id] && A[id].data;
      if (!okId(id) || typeof d !== 'string' || d.length > LIM.img || !IMG_RE.test(d)) continue;
      total += d.length; if (total > LIM.total) throw new Error('Arquivo grande demais.');
      p.assets[id] = { data: d };
    }
    const has = (id) => okId(id) && !!p.assets[id];
    const bg = src.bg || {};
    p.bg = { color: /^#[0-9a-fA-F]{6}$/.test(bg.color) ? bg.color : '#2a1f4a', asset: has(bg.asset) ? bg.asset : null };
    const chars = Array.isArray(src.chars) ? src.chars.slice(0, LIM.chars) : [];
    const charIds = new Set();
    for (const c of chars) {
      if (!c || !okId(c.id) || charIds.has(c.id)) continue;
      charIds.add(c.id);
      const ch = { id: c.id, name: str(c.name, 'Personagem'), x: num(c.x, -1e4, 1e4, 200), y: num(c.y, -1e4, 1e4, 560),
        s: num(c.s, 0.05, 20, 1), flip: c.flip === true, parts: [] };
      const ids = new Set();
      for (const q of (Array.isArray(c.parts) ? c.parts : []).slice(0, LIM.parts)) {
        if (!q || !okId(q.id) || ids.has(q.id)) continue;
        const imgs = (Array.isArray(q.imgs) ? q.imgs : []).filter(has).slice(0, LIM.imgs);
        if (!imgs.length) continue;
        ids.add(q.id);
        const w = num(q.w, 1, 1e4, 50), h = num(q.h, 1, 1e4, 50);
        ch.parts.push({ id: q.id, name: str(q.name, 'Peça'), imgs, x: num(q.x, -1e4, 1e4, 0), y: num(q.y, -1e4, 1e4, 0), w, h,
          px: num(q.px, -1e4, 1e4, w / 2), py: num(q.py, -1e4, 1e4, h / 2), parent: okId(q.parent) ? q.parent : null,
          z: num(q.z, -1000, 1000, 0), vis: q.vis !== false,
          grid: [Math.round(num(q.grid && q.grid[0], 1, 24, 4)), Math.round(num(q.grid && q.grid[1], 1, 24, 4))],
          sway: num(q.sway, 0, 3, 0),
          bumps: (Array.isArray(q.bumps) ? q.bumps : []).slice(0, LIM.bumps).filter((b) => b && typeof b === 'object').map((b) => ({
            cx: num(b.cx, -1e4, 1e4, w / 2), cy: num(b.cy, -1e4, 1e4, h / 2), rx: num(b.rx, 1, 1e4, w / 4), ry: num(b.ry, 1, 1e4, h / 4),
            a: num(b.a, -180, 180, 0), f: num(b.f, 0, 1, 0.4), m: num(b.m, 0, 3, 1) })) });
      }
      for (const q of ch.parts) if (q.parent && (!ids.has(q.parent) || q.parent === q.id)) q.parent = null;
      breakCycles(ch.parts);
      p.chars.push(ch);
    }
    const clips = Array.isArray(src.clips) ? src.clips.slice(0, LIM.clips) : [];
    let nkeys = 0; const clipIds = new Set();
    p.clips = [];
    for (const c of clips) {
      if (!c || !okId(c.id) || clipIds.has(c.id)) continue;
      clipIds.add(c.id);
      const cl = { id: c.id, name: str(c.name, 'Animação'), dur: num(c.dur, 0.1, LIM.dur, 2), loop: c.loop !== false, tracks: {}, ev: [] };
      const T = c.tracks && typeof c.tracks === 'object' ? c.tracks : {};
      for (const key of Object.keys(T)) {
        const [ci, pi] = key.split('/');
        if (!charIds.has(ci) || !(pi === '_root' || okId(pi)) || !Array.isArray(T[key])) continue;
        const ks = [];
        for (const k of T[key]) {
          if (!k || typeof k !== 'object' || ++nkeys > LIM.keys) break;
          ks.push({ t: num(k.t, 0, LIM.dur, 0), r: num(k.r, -3600, 3600, 0), x: num(k.x, -1e4, 1e4, 0), y: num(k.y, -1e4, 1e4, 0),
            sx: num(k.sx, -20, 20, 1), sy: num(k.sy, -20, 20, 1), a: num(k.a, 0, 1, 1), f: Math.round(num(k.f, 0, LIM.imgs - 1, 0)),
            e: EASES.includes(k.e) ? k.e : 'ease' });
        }
        if (ks.length) cl.tracks[key] = ks.sort((a, b) => a.t - b.t);
      }
      cl.ev = (Array.isArray(c.ev) ? c.ev : []).slice(0, LIM.ev).filter((e) => e && SNDS.includes(e.s))
        .map((e) => ({ t: num(e.t, 0, LIM.dur, 0), s: e.s })).sort((a, b) => a.t - b.t);
      p.clips.push(cl);
    }
    if (!p.clips.length) p.clips = newProject().clips;
    return p;
  }
  function breakCycles(parts) {
    const by = Object.fromEntries(parts.map((q) => [q.id, q]));
    for (const q of parts) {
      const seen = new Set([q.id]); let c = q;
      while (c.parent) { if (seen.has(c.parent)) { q.parent = null; break; } seen.add(c.parent); c = by[c.parent]; if (!c) break; }
    }
  }

  /* ===================== MATRIZES ===================== */
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  function local(px, py, ang, sx, sy, tx, ty) { // T(p+t) R S T(-p)
    const c = Math.cos(ang), s = Math.sin(ang), a = c * sx, b = s * sx, cc = -s * sy, d = c * sy;
    return [a, b, cc, d, px + tx - (a * px + cc * py), py + ty - (b * px + d * py)];
  }
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  function inv(m) {
    const det = m[0] * m[3] - m[1] * m[2] || 1e-9, a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
    return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
  }

  /* ===================== POSE (chaves) ===================== */
  const REST = { r: 0, x: 0, y: 0, sx: 1, sy: 1, a: 1, f: 0 };
  function ease(e, u) {
    if (e === 'step') return 0;
    if (e === 'linear') return u;
    if (e === 'in') return u * u;
    if (e === 'out') return 1 - (1 - u) * (1 - u);
    return u * u * (3 - 2 * u);
  }
  function sample(keys, t, out) {
    if (!keys || !keys.length) return Object.assign(out, REST);
    if (t <= keys[0].t) return Object.assign(out, keys[0]);
    const last = keys[keys.length - 1];
    if (t >= last.t) return Object.assign(out, last);
    let i = 0; while (keys[i + 1].t < t) i++;
    const k0 = keys[i], k1 = keys[i + 1], u = ease(k0.e, (t - k0.t) / Math.max(1e-6, k1.t - k0.t));
    for (const c of ['r', 'x', 'y', 'sx', 'sy', 'a']) out[c] = k0[c] + (k1[c] - k0[c]) * u;
    out.f = u >= 1 ? k1.f : k0.f;
    return out;
  }

  /* ===================== SOM (sintetizado, sem arquivos) ===================== */
  let AC = null;
  function sound(name, vol = 0.5) {
    try {
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
      const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
      const P = { slap: ['square', 900, 120, 0.08], thump: ['sine', 140, 50, 0.2], sigh: ['triangle', 420, 260, 0.5],
        kiss: ['sine', 1200, 1700, 0.12], pop: ['sine', 500, 900, 0.08], moan: ['triangle', 330, 240, 0.7] }[name];
      if (!P) return;
      o.type = P[0]; o.frequency.setValueAtTime(P[1], t); o.frequency.exponentialRampToValueAtTime(P[2], t + P[3]);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + P[3]);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + P[3] + 0.02);
    } catch (e) { /* sem áudio */ }
  }

  /* ===================== PLAYER (render + física + toque) ===================== */
  function Player(canvas, opts = {}) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: !!opts.preserve });
    if (!gl) throw new Error('WebGL indisponível.');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec2 uv; varying vec2 v; void main(){ gl_Position=vec4(p,0.0,1.0); v=uv; }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; uniform sampler2D t; uniform float a; uniform vec3 tint; uniform float tk; varying vec2 v;'
      + ' void main(){ vec4 c=texture2D(t,v); c.rgb=mix(c.rgb, tint*c.a, tk); gl_FragColor=c*a; }'));
    gl.linkProgram(prog); gl.useProgram(prog);
    const U = { a: gl.getUniformLocation(prog, 'a'), tint: gl.getUniformLocation(prog, 'tint'), tk: gl.getUniformLocation(prog, 'tk') };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    const lp = gl.getAttribLocation(prog, 'p'), lu = gl.getAttribLocation(prog, 'uv');

    const P = {
      proj: null, tex: {}, alpha: {}, clip: 0, t: 0, playing: true, speed: 1, view: { s: 1, ox: 0, oy: 0 }, dpr: 1, W: 1, H: 1,
      firm: null, rest: false, onSound: opts.onSound || ((s) => sound(s)), onEnd: null, highlight: null, ready: false,
    };
    let parts = [], verts = new Float32Array(0), order = [], solid = null, ns = 0;

    function texFrom(img) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const f = P.proj && P.proj.pixel ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function alphaOf(img) { // mapa reduzido de transparência para o toque acertar o desenho
      const k = Math.min(1, 160 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      return { w, h, a };
    }
    const loaded = {};
    async function load(proj) {
      P.proj = proj; P.ready = false;
      for (const id of Object.keys(proj.assets)) {
        if (loaded[id] === proj.assets[id].data) continue; // já carregada (edição)
        const img = new Image();
        await new Promise((ok) => { img.onload = ok; img.onerror = ok; img.src = proj.assets[id].data; });
        if (!img.width) continue;
        if (P.tex[id]) gl.deleteTexture(P.tex[id]);
        P.tex[id] = texFrom(img); P.alpha[id] = alphaOf(img); P.alpha[id].iw = img.width; P.alpha[id].ih = img.height;
        loaded[id] = proj.assets[id].data;
      }
      if (!solid) { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); solid = texFrom(c); }
      rebuild(); P.ready = true;
    }
    // malhas: uma grade por peça; tudo num buffer só
    function rebuild() {
      const proj = P.proj; parts = []; let nv = 4; const idx = [0, 1, 2, 1, 3, 2]; // 4 primeiros vértices = fundo
      proj.chars.forEach((ch, ci) => {
        const by = {};
        for (const q of ch.parts) {
          const old = P.state && P.state[ch.id + '/' + q.id];
          const st = old || { M: [1, 0, 0, 1, 0, 0], a: 1, f: 0, sw: { x: 0, vx: 0 }, prev: null, bs: [] };
          while (st.bs.length < q.bumps.length) st.bs.push({ x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0, ts: 0, tx: null, ty: 0, prev: null, pv: null });
          st.bs.length = q.bumps.length;
          const [gx, gy] = q.bumps.length || q.sway ? [Math.max(q.grid[0], 6), Math.max(q.grid[1], 6)] : q.grid;
          const e = { ch, ci, q, st, gx, gy, v0: nv, i0: idx.length };
          for (let j = 0; j < gy; j++) for (let k = 0; k < gx; k++) { const n = nv + j * (gx + 1) + k; idx.push(n, n + 1, n + gx + 1, n + 1, n + gx + 2, n + gx + 1); }
          e.count = idx.length - e.i0; nv += (gx + 1) * (gy + 1);
          parts.push(e); by[q.id] = e;
        }
        for (const e of parts) if (e.ch === ch) e.parent = e.q.parent ? by[e.q.parent] : null;
      });
      if (nv > 65535) throw new Error('Peças demais (malha grande).');
      P.state = {}; for (const e of parts) P.state[e.ch.id + '/' + e.q.id] = e.st;
      verts = new Float32Array(nv * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      const depth = (e) => (e.parent ? 1 + depth(e.parent) : 0);
      P.evalOrder = parts.slice().sort((a, b) => depth(a) - depth(b));
      order = parts.slice().sort((a, b) => a.ci - b.ci || a.q.z - b.q.z);
    }

    /* ---- pose da animação no tempo t ---- */
    const tmp = {};
    function pose() {
      const clip = P.rest ? null : P.proj.clips[P.clip] || P.proj.clips[0]; // rest = pose de montagem (sem chaves)
      const roots = {};
      for (const ch of P.proj.chars) {
        sample(clip && clip.tracks[ch.id + '/_root'], P.t, tmp);
        const fl = ch.flip ? -1 : 1;
        roots[ch.id] = mul([ch.s * fl, 0, 0, ch.s, ch.x, ch.y], local(0, 0, (tmp.r * Math.PI) / 180, tmp.sx, tmp.sy, tmp.x, tmp.y));
        roots[ch.id].a = tmp.a;
      }
      P.roots = roots;
      for (const e of P.evalOrder) {
        const q = e.q; sample(clip && clip.tracks[e.ch.id + '/' + q.id], P.t, tmp);
        const L = local(q.x + q.px, q.y + q.py, (tmp.r * Math.PI) / 180, tmp.sx, tmp.sy, tmp.x, tmp.y);
        e.st.M = mul(e.parent ? e.parent.st.M : roots[e.ch.id], L);
        e.st.a = tmp.a * (e.parent ? e.parent.st.a : roots[e.ch.id].a);
        e.st.f = Math.min(q.imgs.length - 1, tmp.f);
      }
    }
    /* ---- física: glúteos/peito (molas) e balanço (cabelo) ---- */
    function physics(dt) {
      for (const e of parts) {
        const q = e.q, st = e.st;
        q.bumps.forEach((b, i) => {
          const s = st.bs[i], [wx, wy] = ap(st.M, q.x + b.cx, q.y + b.cy);
          if (!s.prev) { s.prev = [wx, wy]; s.pv = [0, 0]; }
          const vx = (wx - s.prev[0]) / dt, vy = (wy - s.prev[1]) / dt;
          const ax = clamp((vx - s.pv[0]) / dt, -8000, 8000), ay = clamp((vy - s.pv[1]) / dt, -8000, 8000);
          s.prev = [wx, wy]; s.pv = [vx, vy];
          const f = P.firm == null ? b.f : P.firm, k = 40 + 260 * f, c = 2 + 7 * f, inert = 0.9 * b.m;
          const A = (b.a * Math.PI) / 180, ca = Math.cos(A), sa = Math.sin(A);
          // aceleração do mundo -> eixo da peça (aprox. pela rotação da matriz)
          const m = st.M, sc = Math.hypot(m[0], m[1]) || 1, rx = m[0] / sc, ry = m[1] / sc;
          const lax = ax * rx + ay * ry, lay = -ax * ry + ay * rx;
          const alx = lax * ca + lay * sa, aly = -lax * sa + lay * ca;
          const gx = s.tx === null ? 0 : s.tx, gy = s.tx === null ? 0 : s.ty, max = (0.1 + 0.22 * (1 - f)) * Math.min(b.rx, b.ry) * 1.4;
          s.vx += (-k * 1.3 * (s.x - gx) - c * s.vx - (alx / sc) * inert) * dt;
          s.vy += (-k * (s.y - gy) - c * s.vy - (aly / sc) * inert) * dt;
          s.x = clamp(s.x + s.vx * dt, -max, max); s.y = clamp(s.y + s.vy * dt, -max, max);
          s.vs += (-k * 1.2 * (s.s - s.ts) - c * s.vs) * dt; s.s = clamp(s.s + s.vs * dt, -0.3, 0.5);
        });
        if (q.sway) {
          const [wx] = ap(st.M, q.x + q.px, q.y + q.py), w = st.sw;
          if (w.prev == null) { w.prev = wx; w.pv = 0; }
          const v = (wx - w.prev) / dt, a = clamp((v - w.pv) / dt, -8000, 8000); w.prev = wx; w.pv = v;
          w.vx += (-45 * w.x - 4 * w.vx - a * 0.02) * dt; w.x = clamp(w.x + w.vx * dt, -q.w * 0.15, q.w * 0.15);
        }
      }
    }
    function deform(e, lx, ly, out) { // ponto da peça (repouso) -> ponto deformado (local da peça)
      const q = e.q; let x = lx, y = ly;
      q.bumps.forEach((b, i) => {
        const s = e.st.bs[i], A = (b.a * Math.PI) / 180, ca = Math.cos(A), sa = Math.sin(A);
        const dx = lx - b.cx, dy = ly - b.cy, ux = dx * ca + dy * sa, uy = -dx * sa + dy * ca;
        const d = (ux / b.rx) ** 2 + (uy / b.ry) ** 2; if (d >= 1) return;
        const f = (1 - d) * (1 - d), ox = (s.x + ux * s.s * 0.45) * f, oy = (s.y - uy * s.s) * f;
        x += ox * ca - oy * sa; y += ox * sa + oy * ca;
      });
      if (q.sway) { const t = clamp(ly / q.h, 0, 1); x += e.st.sw.x * t * t * q.sway; }
      out[0] = x; out[1] = y;
    }

    /* ---- desenho ---- */
    const o2 = [0, 0];
    function toClip(sx, sy, o, i) { o[i] = ((sx * P.view.s + P.view.ox) / P.W) * 2 - 1; o[i + 1] = 1 - ((sy * P.view.s + P.view.oy) / P.H) * 2; }
    function render() {
      if (!P.ready) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.06, 0.04, 0.1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      const proj = P.proj;
      // fundo: retângulo do palco
      const bgT = proj.bg.asset && P.tex[proj.bg.asset];
      let u0 = 0, v0 = 0, u1 = 1, v1 = 1;
      if (bgT) { const al = P.alpha[proj.bg.asset], ar = al.iw / al.ih, sr = proj.w / proj.h; if (ar > sr) { const k = sr / ar; u0 = (1 - k) / 2; u1 = 1 - u0; } else { const k = ar / sr; v0 = (1 - k) / 2; v1 = 1 - v0; } }
      const cs = [[0, 0, u0, v0], [proj.w, 0, u1, v0], [0, proj.h, u0, v1], [proj.w, proj.h, u1, v1]];
      cs.forEach(([x, y, u, v], i) => { toClip(x, y, verts, i * 4); verts[i * 4 + 2] = u; verts[i * 4 + 3] = v; });
      for (const e of parts) {
        const q = e.q; let o = e.v0 * 4;
        for (let j = 0; j <= e.gy; j++) for (let k = 0; k <= e.gx; k++, o += 4) {
          deform(e, (k / e.gx) * q.w, (j / e.gy) * q.h, o2);
          const [wx, wy] = ap(e.st.M, q.x + o2[0], q.y + o2[1]);
          toClip(wx, wy, verts, o); verts[o + 2] = k / e.gx; verts[o + 3] = j / e.gy;
        }
      }
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(lu); gl.vertexAttribPointer(lu, 2, gl.FLOAT, false, 16, 8);
      gl.activeTexture(gl.TEXTURE0);
      // fundo: cor + imagem
      const hex = proj.bg.color, col = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      gl.bindTexture(gl.TEXTURE_2D, solid); gl.uniform1f(U.a, 1); gl.uniform3f(U.tint, col[0], col[1], col[2]); gl.uniform1f(U.tk, 1);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(U.tk, 0);
      if (bgT) { gl.bindTexture(gl.TEXTURE_2D, bgT); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); }
      for (const e of order) {
        if (!e.q.vis || e.st.a <= 0.003) continue;
        const t = P.tex[e.q.imgs[e.st.f] || e.q.imgs[0]]; if (!t) continue;
        gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1f(U.a, e.st.a);
        const hl = P.highlight && P.highlight === e.ch.id + '/' + e.q.id;
        gl.uniform3f(U.tint, 1, 0.55, 0.85); gl.uniform1f(U.tk, hl ? 0.25 : 0);
        gl.drawElements(gl.TRIANGLES, e.count, gl.UNSIGNED_SHORT, e.i0 * 2);
      }
      gl.uniform1f(U.tk, 0);
    }

    /* ---- tempo ---- */
    const STEP = 1 / 120; let acc = 0;
    function update(dt) {
      if (!P.ready) return;
      const clip = P.proj.clips[P.clip] || P.proj.clips[0];
      if (P.playing && clip) {
        const t0 = P.t; P.t += dt * P.speed;
        for (const ev of clip.ev) if (ev.t > t0 && ev.t <= P.t) P.onSound(ev.s);
        if (P.t >= clip.dur) {
          if (clip.loop) { P.t %= clip.dur; for (const ev of clip.ev) if (ev.t <= P.t) P.onSound(ev.s); }
          else { P.t = clip.dur; P.playing = false; if (P.onEnd) P.onEnd(clip); }
        }
      }
      acc += Math.min(dt, 0.1); let n = 0;
      while (acc >= STEP && n++ < 10) { pose(); physics(STEP); acc -= STEP; }
      if (n === 0) pose();
    }
    function resetPhysics() { for (const e of parts) { e.st.bs.forEach((s) => Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0, ts: 0, tx: null, prev: null })); e.st.sw = { x: 0, vx: 0 }; } }

    /* ---- câmera ---- */
    function resize() {
      const r = canvas.getBoundingClientRect(); P.dpr = Math.min(window.devicePixelRatio || 1, 2);
      P.W = Math.max(1, r.width); P.H = Math.max(1, r.height);
      canvas.width = Math.round(P.W * P.dpr); canvas.height = Math.round(P.H * P.dpr);
    }
    function fit(margin = 0.96) {
      const s = Math.min(P.W / P.proj.w, P.H / P.proj.h) * margin;
      P.view = { s, ox: (P.W - P.proj.w * s) / 2, oy: (P.H - P.proj.h * s) / 2 };
    }
    function zoomAt(k, x, y) { const r = k / P.view.s; P.view.ox = x - (x - P.view.ox) * r; P.view.oy = y - (y - P.view.oy) * r; P.view.s = k; }
    const toStage = (x, y) => [(x - P.view.ox) / P.view.s, (y - P.view.oy) / P.view.s];
    const toScreen = (x, y) => [x * P.view.s + P.view.ox, y * P.view.s + P.view.oy];

    /* ---- toque: acha a peça (desenho opaco) e o glúteo/peito sob o dedo ---- */
    function hit(sx, sy, onlyChar) {
      const [x, y] = toStage(sx, sy);
      for (let i = order.length - 1; i >= 0; i--) {
        const e = order[i]; if (!e.q.vis || (onlyChar && e.ch.id !== onlyChar)) continue;
        const [lx, ly] = ap(inv(e.st.M), x, y); const q = e.q;
        const px = lx - q.x, py = ly - q.y;
        if (px < 0 || py < 0 || px >= q.w || py >= q.h) continue;
        const al = P.alpha[q.imgs[e.st.f] || q.imgs[0]]; if (!al) continue;
        if (al.a[Math.floor((py / q.h) * al.h) * al.w + Math.floor((px / q.w) * al.w)] < 100) continue;
        let bi = -1, bd = 1;
        q.bumps.forEach((b, j) => { const d = ((px - b.cx) / b.rx) ** 2 + ((py - b.cy) / b.ry) ** 2; if (d < bd) { bd = d; bi = j; } });
        return { e, key: e.ch.id + '/' + q.id, char: e.ch, part: q, b: bi, lx: px, ly: py };
      }
      return null;
    }
    function slap(h, power = 1) {
      if (!h || h.b < 0) return false;
      const s = h.e.st.bs[h.b], b = h.part.bumps[h.b], p = (0.6 + Math.random() * 0.4) * power;
      s.vx += (-(h.lx - b.cx) / b.rx) * 220 * p; s.vy += (160 + 240 * p) * (h.ly < b.cy ? 1 : 0.6); s.vs += 3 + 3 * p;
      P.onSound('slap'); return true;
    }
    function pull(h, dx, dy) { if (!h || h.b < 0) return; const s = h.e.st.bs[h.b]; s.tx = dx * 0.6; s.ty = dy * 0.6; }
    function squeeze(h, amt) { if (!h || h.b < 0) return; const s = h.e.st.bs[h.b]; s.ts = amt; }
    function release(h) { if (!h || h.b < 0) return; const s = h.e.st.bs[h.b]; s.tx = null; if (s.ts > 0.05) { s.vs -= 3; s.vy -= 50; } s.ts = 0; }
    function partMatrix(key) { const e = parts.find((x) => x.ch.id + '/' + x.q.id === key); return e ? e.st.M : null; }
    function charMatrix(ch) { return [ch.s * (ch.flip ? -1 : 1), 0, 0, ch.s, ch.x, ch.y]; }

    Object.assign(P, { load, rebuild, update, render, resize, fit, zoomAt, toStage, toScreen, hit, slap, pull, squeeze, release,
      resetPhysics, partMatrix, charMatrix, pose, gl, canvas });
    return P;
  }

  return { VER, LIM, SNDS, EASES, newProject, sanitize, newId, Player, sound, sample, local, mul, ap, inv, clamp, num };
})();
