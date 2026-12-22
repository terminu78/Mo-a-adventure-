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
  const LIM = { fx: 40, skills: 24, chars: 12, parts: 80, imgs: 48, sounds: 40, aud: 7e6, clips: 40, keys: 6000, ev: 300, bumps: 6, assets: 160, img: 8e6, total: 80e6, name: 40, dur: 120 };
  const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const AUD_RE = /^data:audio\/(mpeg|mp3|wav|x-wav|wave|ogg|webm|mp4|aac|x-m4a);base64,[A-Za-z0-9+/]+=*$/;
  const SNDS = ['slap', 'thump', 'sigh', 'kiss', 'pop', 'moan'];
  const EASES = ['linear', 'ease', 'in', 'out', 'step'];
  const SHAPES = ['heart', 'star', 'spark', 'drop', 'circle', 'ring', 'text', 'img'];
  const TIPS = ['round', 'point', 'bulb', 'flat'], BASES = ['none', 'flat', 'ring', 'handle'];
  const COLOR = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
  const str = (v, d, n = LIM.name) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, n) || d : d);
  const okId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v);
  let uid = 0;
  const newId = (p) => p + Date.now().toString(36).slice(-5) + (uid++).toString(36);

  /* ===================== PROJETO ===================== */
  function newProject() {
    return { v: VER, name: 'Minha cena', w: 400, h: 600, pixel: true, bg: { color: '#2a1f4a', asset: null }, assets: {}, chars: [],
      phys: { firm: null, soft: 1, force: 1, speed: 1 }, fx: [], sounds: [], skills: [], sim: simDefaults(), poses: [],
      touch: { slap: null, pull: null, squeeze: null, sslap: 'slap', spull: null, ssqueeze: null },
      clips: [{ id: 'idle', name: 'Parado', dur: 2, loop: true, tracks: {}, ev: [] }] };
  }
  function simDefaults() {
    return { ragdoll: false, anchor: true, grav: 1, stiff: 0.35, flex: 120, bounce: 0.25, fric: 0.6, floor: 0.97,
      sofa: { on: false, x: 0.15, y: 0.78, w: 0.7 }, attach: [] };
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
      if (!okId(id) || typeof d !== 'string') continue;
      if (!(d.length <= LIM.img && IMG_RE.test(d)) && !(d.length <= LIM.aud && AUD_RE.test(d))) continue;
      total += d.length; if (total > LIM.total) throw new Error('Arquivo grande demais.');
      p.assets[id] = { data: d };
    }
    const has = (id) => okId(id) && !!p.assets[id] && p.assets[id].data.startsWith('data:image');
    const hasAud = (id) => okId(id) && !!p.assets[id] && p.assets[id].data.startsWith('data:audio');
    const sndIds = new Set();
    for (const so of (Array.isArray(src.sounds) ? src.sounds : []).slice(0, LIM.sounds)) {
      if (!so || !okId(so.id) || sndIds.has(so.id) || SNDS.includes(so.id) || !hasAud(so.asset)) continue;
      sndIds.add(so.id); p.sounds.push({ id: so.id, name: str(so.name, 'Som'), asset: so.asset, vol: num(so.vol, 0, 2, 1) });
    }
    const sndOk = (v) => (SNDS.includes(v) || sndIds.has(v) ? v : null);
    const bg = src.bg || {};
    p.bg = { color: /^#[0-9a-fA-F]{6}$/.test(bg.color) ? bg.color : '#2a1f4a', asset: has(bg.asset) ? bg.asset : null };
    const chars = Array.isArray(src.chars) ? src.chars.slice(0, LIM.chars) : [];
    const charIds = new Set();
    for (const c of chars) {
      if (!c || !okId(c.id) || charIds.has(c.id)) continue;
      charIds.add(c.id);
      const ch = { id: c.id, name: str(c.name, 'Personagem'), x: num(c.x, -1e4, 1e4, 200), y: num(c.y, -1e4, 1e4, 560),
        s: num(c.s, 0.05, 20, 1), r: num(c.r, -360, 360, 0), flip: c.flip === true, parts: [] };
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
        if (q.toy && typeof q.toy === 'object') ch.parts[ch.parts.length - 1].toy = toyParams(q.toy);
      }
      for (const q of ch.parts) if (q.parent && (!ids.has(q.parent) || q.parent === q.id)) q.parent = null;
      breakCycles(ch.parts);
      p.chars.push(ch);
    }
    const ph = src.phys && typeof src.phys === 'object' ? src.phys : {};
    p.phys = { firm: ph.firm == null ? null : num(ph.firm, 0, 1, null), soft: num(ph.soft, 0, 8, 1), force: num(ph.force, 0, 5, 1), speed: num(ph.speed, 0.1, 3, 1) };
    const fxIds = new Set();
    for (const f of (Array.isArray(src.fx) ? src.fx : []).slice(0, LIM.fx)) {
      if (!f || !okId(f.id) || fxIds.has(f.id)) continue;
      fxIds.add(f.id); p.fx.push(fxDef(f, has));
    }
    const fxOk = (id) => (fxIds.has(id) ? id : null);
    const T0 = src.touch && typeof src.touch === 'object' ? src.touch : {};
    p.touch = { slap: fxOk(T0.slap), pull: fxOk(T0.pull), squeeze: fxOk(T0.squeeze),
      sslap: T0.sslap === undefined ? 'slap' : sndOk(T0.sslap), spull: sndOk(T0.spull), ssqueeze: sndOk(T0.ssqueeze) };
    const partsOf = Object.fromEntries(p.chars.map((c) => [c.id, new Set(c.parts.map((q) => q.id))]));
    const okAt = (at) => { if (typeof at !== 'string') return null; const [ci, pi] = at.split('/'); return partsOf[ci] && (pi === '_root' || partsOf[ci].has(pi)) ? ci + '/' + pi : null; };
    const clips = Array.isArray(src.clips) ? src.clips.slice(0, LIM.clips) : [];
    let nkeys = 0; const clipIds = new Set();
    p.clips = [];
    for (const c of clips) {
      if (!c || !okId(c.id) || clipIds.has(c.id)) continue;
      clipIds.add(c.id);
      const cl = { id: c.id, name: str(c.name, 'Animação'), dur: num(c.dur, 0.1, LIM.dur, 2), loop: c.loop !== false, tracks: {}, ev: [] };
      const T = c.tracks && typeof c.tracks === 'object' ? c.tracks : {};
      for (const key of Object.keys(T)) {
        const [ci, pb] = key.split('/'), [pi, bi] = (pb || '').split('#');
        if (!charIds.has(ci) || !(pi === '_root' || okId(pi)) || !Array.isArray(T[key])) continue;
        if (bi != null && !(/^[0-5]$/.test(bi) && pi !== '_root')) continue; // trilha de área de física: 'c/p#0'
        const ks = [];
        for (const k of T[key]) {
          if (!k || typeof k !== 'object' || ++nkeys > LIM.keys) break;
          ks.push({ t: num(k.t, 0, LIM.dur, 0), r: num(k.r, -3600, 3600, 0), x: num(k.x, -1e4, 1e4, 0), y: num(k.y, -1e4, 1e4, 0),
            sx: num(k.sx, -20, 20, 1), sy: num(k.sy, -20, 20, 1), a: num(k.a, 0, 1, 1), f: Math.round(num(k.f, 0, LIM.imgs - 1, 0)),
            e: EASES.includes(k.e) ? k.e : 'ease' });
        }
        if (ks.length) cl.tracks[key] = ks.sort((a, b) => a.t - b.t);
      }
      cl.ev = [];
      for (const e of (Array.isArray(c.ev) ? c.ev : []).slice(0, LIM.ev)) {
        if (!e || typeof e !== 'object') continue;
        const o = { t: num(e.t, 0, LIM.dur, 0) };
        if (sndOk(e.s)) o.s = e.s;
        if (fxOk(e.fx)) o.fx = e.fx;
        const at = okAt(e.at); if (at) o.at = at;
        if (at && e.hit && typeof e.hit === 'object') o.hit = { b: Math.round(num(e.hit.b, 0, 5, 0)), vx: num(e.hit.vx, -5000, 5000, 0), vy: num(e.hit.vy, -5000, 5000, 0), vs: num(e.hit.vs, -50, 50, 0) };
        if (o.s || o.fx || o.hit) cl.ev.push(o);
      }
      cl.ev.sort((a, b) => a.t - b.t);
      p.clips.push(cl);
    }
    if (!p.clips.length) p.clips = newProject().clips;
    const clipIds2 = new Set(p.clips.map((c) => c.id)), skIds = new Set();
    for (const k of (Array.isArray(src.skills) ? src.skills : []).slice(0, LIM.skills)) {
      if (!k || !okId(k.id) || skIds.has(k.id)) continue;
      skIds.add(k.id);
      p.skills.push({ id: k.id, name: str(k.name, 'Habilidade'), icon: str(k.icon, '✨', 4), clip: clipIds2.has(k.clip) ? k.clip : null,
        fx: fxOk(k.fx), s: sndOk(k.s), at: okAt(k.at), push: num(k.push, 0, 5, 1), cd: num(k.cd, 0, 60, 1) });
    }
    const S0 = src.sim && typeof src.sim === 'object' ? src.sim : {}, d0 = simDefaults(), so = S0.sofa && typeof S0.sofa === 'object' ? S0.sofa : {};
    p.sim = { ragdoll: S0.ragdoll === true, anchor: S0.anchor !== false, grav: num(S0.grav, 0, 3, d0.grav), stiff: num(S0.stiff, 0, 1, d0.stiff),
      flex: num(S0.flex, 5, 180, d0.flex), bounce: num(S0.bounce, 0, 0.95, d0.bounce), fric: num(S0.fric, 0, 1, d0.fric), floor: num(S0.floor, 0.05, 1.5, d0.floor),
      sofa: { on: so.on === true, x: num(so.x, -1, 2, 0.15), y: num(so.y, 0, 1.5, 0.78), w: num(so.w, 0.02, 3, 0.7) }, attach: [] };
    for (const a of (Array.isArray(S0.attach) ? S0.attach : []).slice(0, 6)) {
      if (!a || !charIds.has(a.who)) continue;
      const to = okAt(a.to); if (!to || to.split('/')[0] === a.who) continue;
      p.sim.attach.push({ who: a.who, to, lx: num(a.lx, -1e4, 1e4, 0), ly: num(a.ly, -1e4, 1e4, 0), ang: num(a.ang, -180, 180, 90),
        depth: num(a.depth, 0, 1, 0.3), speed: num(a.speed, 0, 6, 1.5), force: num(a.force, 0, 5, 1), on: a.on !== false, s: sndOk(a.s) });
    }
    for (const q of (Array.isArray(src.poses) ? src.poses : []).slice(0, 40)) {
      if (!q || !okId(q.id) || !charIds.has(q.char) || !q.r || typeof q.r !== 'object') continue;
      const r = {}; for (const k of Object.keys(q.r).slice(0, LIM.parts)) if (partsOf[q.char].has(k)) r[k] = num(q.r[k], -3600, 3600, 0);
      const rt = Array.isArray(q.root) ? q.root : [];
      p.poses.push({ id: q.id, name: str(q.name, 'Pose'), char: q.char, r, root: [num(rt[0], -1e4, 1e4, 0), num(rt[1], -1e4, 1e4, 0), num(rt[2], -3600, 3600, 0)] });
    }
    return p;
  }
  function fxDef(f, has) {
    return { id: f.id, name: str(f.name, 'Efeito'), shape: SHAPES.includes(f.shape) ? f.shape : 'heart', color: COLOR(f.color, '#ff7ad0'), color2: COLOR(f.color2, '#ffffff'),
      count: Math.round(num(f.count, 1, 200, 12)), size: num(f.size, 1, 200, 10), speed: num(f.speed, 0, 3000, 180), spread: num(f.spread, 0, 360, 360),
      dir: num(f.dir, -180, 180, -90), grav: num(f.grav, -3000, 3000, 200), life: num(f.life, 0.05, 6, 1), spin: num(f.spin, -20, 20, 0),
      grow: num(f.grow, -2, 4, 0), txt: str(f.txt, '💖', 4), img: has && has(f.img) ? f.img : null };
  }
  function toyParams(t) {
    t = t && typeof t === 'object' ? t : {};
    return { len: num(t.len, 40, 600, 200), thick: num(t.thick, 6, 160, 40), curve: num(t.curve, -1, 1, 0), tip: TIPS.includes(t.tip) ? t.tip : 'round',
      base: BASES.includes(t.base) ? t.base : 'flat', ridges: Math.round(num(t.ridges, 0, 12, 0)), taper: num(t.taper, 0, 0.8, 0.15),
      color: COLOR(t.color, '#ff6fc8'), color2: COLOR(t.color2, '#ffd0f0'), alpha: num(t.alpha, 0.15, 1, 0.9), gloss: num(t.gloss, 0, 1, 0.6) };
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
  function ac() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
  function b64buf(data) { const b = atob(data.slice(data.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function sound(name, vol = 0.5, dest) {
    try {
      ac();
      const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
      const P = { slap: ['square', 900, 120, 0.08], thump: ['sine', 140, 50, 0.2], sigh: ['triangle', 420, 260, 0.5],
        kiss: ['sine', 1200, 1700, 0.12], pop: ['sine', 500, 900, 0.08], moan: ['triangle', 330, 240, 0.7] }[name];
      if (!P) return;
      o.type = P[0]; o.frequency.setValueAtTime(P[1], t); o.frequency.exponentialRampToValueAtTime(P[2], t + P[3]);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + P[3]);
      o.connect(g); g.connect(AC.destination); if (dest) g.connect(dest); o.start(t); o.stop(t + P[3] + 0.02);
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
      firm: null, rest: false, onSound: opts.onSound || ((s) => playSound(s)), audioDest: null, mute: !!opts.mute, onEnd: null, highlight: null, ready: false,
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
    const loaded = {}, bufs = {};
    function playSound(name) { // som pronto (sintetizado) ou som importado
      if (!name || P.mute) return;
      const b = bufs[name];
      if (!b) return sound(name, 0.5, P.audioDest);
      try {
        const so = (P.proj.sounds || []).find((x) => x.id === name), src = ac().createBufferSource(), g = AC.createGain();
        g.gain.value = so ? so.vol : 1; src.buffer = b; src.connect(g); g.connect(AC.destination); if (P.audioDest) g.connect(P.audioDest); src.start();
      } catch (e) { /* sem áudio */ }
    }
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
      for (const so of proj.sounds || []) {
        const d = proj.assets[so.asset] && proj.assets[so.asset].data;
        if (!d || bufs[so.id] && bufs[so.id].src === d) continue;
        try { const b = await ac().decodeAudioData(b64buf(d)); b.src = d; bufs[so.id] = b; } catch (e) { /* som inválido: ignora */ }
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
          if (!st.sr) st.sr = { r: 0, v: 0, hold: false, pp: null, pv: null };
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
        const sr = P.simOn ? simRoot(ch.id) : ZR; tmp.r += sr.r; tmp.x += sr.x; tmp.y += sr.y;
        P.rootCh[ch.id] = [tmp.r, tmp.x, tmp.y, tmp.sx, tmp.sy, tmp.a, tmp.f];
        roots[ch.id] = mul(charMatrix(ch), local(0, 0, (tmp.r * Math.PI) / 180, tmp.sx, tmp.sy, tmp.x, tmp.y));
        roots[ch.id].a = tmp.a;
      }
      P.roots = roots;
      poseParts(clip, null);
      if (P.simOn) attachPose(clip, roots);
    }
    function attachPose(clip, roots) {
      for (const [i, a] of (P.proj.sim.attach || []).entries()) { // encaixe: o parceiro/brinquedo aponta para o ponto
        if (!a.on) continue;
        const ch = P.proj.chars.find((c) => c.id === a.who), T = attachTarget(a); if (!ch || !T) continue;
        const L = attachLen(ch), st2 = AT[i] || (AT[i] = { ph: 0 }), A = (a.ang * Math.PI) / 180, ux = Math.cos(A), uy = Math.sin(A);
        const far = L * 1.12, near = L * (1 - a.depth), dist = far - (far - near) * (0.5 - 0.5 * Math.cos(st2.ph));
        const Sx = T[0] + ux * dist, Sy = T[1] + uy * dist, th = Math.atan2(-ux, uy), c = Math.cos(th), sn = Math.sin(th), fl = ch.flip ? -1 : 1;
        roots[ch.id] = [c * ch.s * fl, sn * ch.s * fl, -sn * ch.s, c * ch.s, Sx, Sy]; roots[ch.id].a = 1;
        const il = linInv(charMatrix(ch)), lp = ap(il, Sx - ch.x, Sy - ch.y);
        P.rootCh[ch.id] = [((th * 180) / Math.PI - (ch.r || 0)) * fl, lp[0], lp[1], 1, 1, 1, 0];
        poseParts(clip, ch.id);
      }
    }
    function poseParts(clip, only) {
      const roots = P.roots;
      for (const e of P.evalOrder) {
        if (only && e.ch.id !== only) continue;
        const q = e.q; sample(clip && clip.tracks[e.ch.id + '/' + q.id], P.t, tmp);
        if (P.simOn) tmp.r += e.st.sr.r;
        const L = local(q.x + q.px, q.y + q.py, (tmp.r * Math.PI) / 180, tmp.sx, tmp.sy, tmp.x, tmp.y);
        e.st.M = mul(e.parent ? e.parent.st.M : roots[e.ch.id], L);
        e.st.a = tmp.a * (e.parent ? e.parent.st.a : roots[e.ch.id].a);
        e.st.f = Math.min(q.imgs.length - 1, tmp.f);
        e.st.ch = [tmp.r, tmp.x, tmp.y, tmp.sx, tmp.sy, tmp.a, tmp.f];
        // trilhas das áreas de física (gravadas): x,y = puxão, r = aperto, a = segurando (1) ou solto (0)
        for (let i = 0; i < q.bumps.length; i++) {
          const ks = clip && clip.tracks[e.ch.id + '/' + q.id + '#' + i], s = e.st.bs[i];
          if (!ks) { if (s.trk) { s.trk = false; s.tx = null; s.ts = 0; } continue; }
          sample(ks, P.t, tmp); s.trk = true;
          if (tmp.a > 0.5) { s.tx = tmp.x; s.ty = tmp.y; s.ts = tmp.r; } else { s.tx = null; s.ts = 0; }
        }
      }
    }

    /* ===================== SIMULADOR: esqueleto (IK), ragdoll, chão/sofá e encaixe ===================== */
    const ZR = { x: 0, y: 0, r: 0 }, SR = {}, AT = [];
    let G = null; // o que o dedo está segurando
    const simRoot = (id) => SR[id] || (SR[id] = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, held: false });
    const linInv = (m) => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, 0, 0]; };
    const lin = (m, x, y) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
    const sgn = (m) => (m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1);
    const pivotW = (e) => ap(e.st.M, e.q.x + e.q.px, e.q.y + e.q.py);
    const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    function attachTarget(a) { const [ci, pi] = a.to.split('/'); if (pi === '_root') return P.roots[ci] ? ap(P.roots[ci], a.lx, a.ly) : null; const e = byKey(a.to); return e ? ap(e.st.M, e.q.x + a.lx, e.q.y + a.ly) : null; }
    function attachLen(ch) { let y0 = 0; for (const q of ch.parts) y0 = Math.min(y0, q.y); return Math.max(10, -y0 * ch.s); }
    function simReset() { for (const e of parts) Object.assign(e.st.sr, { r: 0, v: 0, hold: false, pp: null, pv: null }); for (const k in SR) delete SR[k]; AT.length = 0; G = null; }
    function simStep(dt) {
      const S = P.proj.sim, g = S.ragdoll ? 1400 * S.grav : 0, K = 2 + 420 * S.stiff * S.stiff, D = 2 + 22 * S.stiff, flex = S.flex;
      // juntas: cada peça com pai é um pêndulo no seu pivô, puxado de volta para a pose da animação
      for (const e of parts) {
        if (!e.parent) continue;
        const sr = e.st.sr, pv = pivotW(e);
        if (!sr.pp) { sr.pp = pv; sr.pv = [0, 0]; }
        const vx = (pv[0] - sr.pp[0]) / dt, vy = (pv[1] - sr.pp[1]) / dt;
        const ax = clamp((vx - sr.pv[0]) / dt, -20000, 20000), ay = clamp((vy - sr.pv[1]) / dt, -20000, 20000);
        sr.pp = pv; sr.pv = [vx, vy];
        if (sr.hold) { sr.v = 0; continue; }
        const q = e.q, c = ap(e.st.M, q.x + q.w / 2, q.y + q.h / 2), rx = c[0] - pv[0], ry = c[1] - pv[1];
        const sc = Math.hypot(e.st.M[0], e.st.M[1]) || 1, k2 = ((q.w * q.w + q.h * q.h) / 12) * sc * sc, d2 = rx * rx + ry * ry + k2 + 1;
        const acc = (S.ragdoll ? sgn(e.parent.st.M) * ((rx * (g - ay) + ry * ax) / d2) * 57.3 * 0.6 : 0) - K * sr.r - D * sr.v;
        sr.v = clamp(sr.v + acc * dt, -2000, 2000); sr.r += sr.v * dt;
        if (sr.r > flex) { sr.r = flex; sr.v *= -0.2; } else if (sr.r < -flex) { sr.r = -flex; sr.v *= -0.2; }
      }
      // corpo inteiro: gravidade, chão/sofá, tombar; ou volta para o lugar
      for (const ch of P.proj.chars) {
        if ((S.attach || []).some((a) => a.on && a.who === ch.id)) continue;
        const R = simRoot(ch.id), cm = charMatrix(ch), il = linInv(cm);
        if (R.held) continue;
        if (!S.ragdoll || S.anchor) {
          const kk = S.ragdoll ? 60 : 30;
          R.vx += (-kk * R.x - 9 * R.vx) * dt; R.vy += (-kk * R.y - 9 * R.vy) * dt; R.vr += (-kk * R.r - 9 * R.vr) * dt;
        } else {
          const gl = lin(il, 0, g); R.vx += gl[0] * dt; R.vy += gl[1] * dt; R.vr *= 1 - 0.6 * dt;
        }
        R.x += R.vx * dt; R.y += R.vy * dt; R.r += R.vr * dt;
        if (!S.ragdoll || S.anchor) continue;
        // contato com o chão e o sofá (cantos das peças)
        const fy = S.floor * P.proj.h, so = S.sofa, sx0 = so.x * P.proj.w, sx1 = sx0 + so.w * P.proj.w, sy = so.y * P.proj.h;
        let pen = 0, cx0 = 1e9, cx1 = -1e9, mx = 0, my = 0, mw = 0, wl = 0, wr = 0;
        for (const e of parts) {
          if (e.ch !== ch || !e.q.vis) continue; const q = e.q;
          for (const [u, v] of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h], [q.w / 2, q.h]]) {
            const [x, y] = ap(e.st.M, q.x + u, q.y + v);
            let pp = y - fy;
            if (so.on && x > sx0 && x < sx1 && y > sy && y < sy + 50) pp = Math.max(pp, y - sy);
            if (pp > -1) { cx0 = Math.min(cx0, x); cx1 = Math.max(cx1, x); }
            if (pp > pen) pen = pp;
            if (x < 0) wl = Math.max(wl, -x); if (x > P.proj.w) wr = Math.max(wr, x - P.proj.w);
          }
          const c = ap(e.st.M, q.x + q.w / 2, q.y + q.h / 2), w = q.w * q.h; mx += c[0] * w; my += c[1] * w; mw += w;
        }
        if (wl || wr) { // paredes nas bordas da cena: não sai da tela
          const dx = wl - wr, c2 = lin(il, dx, 0); R.x += c2[0]; R.y += c2[1];
          let [svx, svy] = lin(cm, R.vx, R.vy); if (svx * dx < 0) svx = -svx * S.bounce; [R.vx, R.vy] = lin(il, svx, svy); R.vr *= 0.7;
        }
        if (pen > 0) {
          const corr = lin(il, 0, -pen); R.x += corr[0]; R.y += corr[1];
          let [svx, svy] = lin(cm, R.vx, R.vy); if (svy > 0) svy = -svy * S.bounce; svx *= Math.max(0, 1 - S.fric * 10 * dt);
          [R.vx, R.vy] = lin(il, svx, svy);
          // tomba se o centro de massa sai da base de apoio; atrito no giro
          const comx = mx / (mw || 1), comy = my / (mw || 1), mid = (cx0 + cx1) / 2, hgt = Math.max(30, fy - comy);
          const out = comx < cx0 ? comx - cx0 : comx > cx1 ? comx - cx1 : (comx - mid) * 0.15;
          R.vr += sgn(cm) * (57.3 * g * out) / (hgt * hgt) * dt * 0.8; R.vr *= Math.max(0, 1 - S.fric * 4 * dt);
          R.vr += -R.r * S.stiff * 6 * dt; // a rigidez tenta deixar o corpo em pé
        }
      }
      // encaixe: vai-e-vem; no fundo empurra o corpo e sacode a física
      for (const [i, a] of (S.attach || []).entries()) {
        if (!a.on) continue; const st2 = AT[i] || (AT[i] = { ph: 0 }), ph0 = st2.ph;
        st2.ph += dt * a.speed * 2 * Math.PI;
        if (Math.floor((ph0 - Math.PI) / (2 * Math.PI)) !== Math.floor((st2.ph - Math.PI) / (2 * Math.PI))) {
          const ci = a.to.split('/')[0], ch = P.proj.chars.find((c) => c.id === ci); if (!ch) continue;
          const A = (a.ang * Math.PI) / 180, ux = -Math.cos(A), uy = -Math.sin(A), f = a.force * ((P.proj.phys && P.proj.phys.force) ?? 1);
          const R = simRoot(ci), dv = lin(linInv(charMatrix(ch)), ux * 220 * f, uy * 220 * f); R.vx += dv[0]; R.vy += dv[1];
          for (const e of parts) if (e.ch === ch) { e.st.bs.forEach((b) => { b.vx += ux * 140 * f; b.vy += uy * 140 * f + 60 * f; b.vs += 2.5 * f; }); if (e.parent) e.st.sr.v += (Math.random() - 0.5) * 60 * f; }
          if (a.s) P.onSound(a.s);
        }
      }
      if (G && G.e) ik();
    }
    // segurar: membro (IK em cadeia até o tronco) ou o corpo inteiro
    function grab(h, sx, sy) {
      if (!h) return false;
      if (h.e.parent) {
        const chain = []; let c = h.e; while (c && c.parent && chain.length < 4) { chain.push(c); c = c.parent; }
        G = { e: h.e, pt: [h.part.x + h.lx, h.part.y + h.ly], tx: sx, ty: sy, chain };
        chain.forEach((j) => { j.st.sr.hold = true; });
      } else {
        const R = simRoot(h.char.id), o = ap(P.roots[h.char.id], 0, 0);
        R.held = true; G = { root: h.char.id, off: [sx - o[0], sy - o[1]], last: [sx, sy, performance.now()], vel: [0, 0] };
      }
      return true;
    }
    function drag(sx, sy) {
      if (!G) return;
      if (G.e) { G.tx = sx; G.ty = sy; return; }
      const ch = P.proj.chars.find((c) => c.id === G.root); if (!ch) return;
      const R = simRoot(G.root), o = ap(P.roots[G.root], 0, 0), dx = sx - G.off[0] - o[0], dy = sy - G.off[1] - o[1], d = lin(linInv(charMatrix(ch)), dx, dy);
      R.x += d[0]; R.y += d[1];
      const now = performance.now(), dt = Math.max(0.008, (now - G.last[2]) / 1000);
      G.vel = [(sx - G.last[0]) / dt, (sy - G.last[1]) / dt]; G.last = [sx, sy, now];
    }
    function ungrab() {
      if (!G) return;
      if (G.e) G.chain.forEach((j) => { j.st.sr.hold = false; j.st.sr.v = 0; });
      else { const R = simRoot(G.root), ch = P.proj.chars.find((c) => c.id === G.root); R.held = false; if (ch) { const v = lin(linInv(charMatrix(ch)), G.vel[0], G.vel[1]); R.vx = clamp(v[0], -3000, 3000); R.vy = clamp(v[1], -3000, 3000); } }
      G = null;
    }
    function ik() { // CCD: gira cada junta para levar o ponto segurado até o dedo
      const flex = P.proj.sim.flex;
      for (let it = 0; it < 4; it++) {
        for (const j of G.chain) {
          const E = ap(G.e.st.M, G.pt[0], G.pt[1]), Pj = pivotW(j);
          const d = wrap(Math.atan2(G.ty - Pj[1], G.tx - Pj[0]) - Math.atan2(E[1] - Pj[1], E[0] - Pj[0]));
          j.st.sr.r = clamp(j.st.sr.r + sgn(j.parent.st.M) * d * 57.3 * 0.7, -flex, flex);
          pose();
        }
      }
    }
    function push(chId, sx, sy) { // empurrão no corpo (coordenadas do palco)
      const ch = P.proj.chars.find((c) => c.id === chId); if (!ch) return;
      const R = simRoot(chId), v = lin(linInv(charMatrix(ch)), sx, sy); R.vx += v[0]; R.vy += v[1]; R.vr += (Math.random() - 0.5) * 200;
      for (const e of parts) if (e.ch === ch) { if (e.parent) e.st.sr.v += (Math.random() - 0.5) * 400; e.st.bs.forEach((b) => { b.vy += 200; b.vs += 3; }); }
    }
    function capturePose(chId) {
      const r = {}; for (const e of parts) if (e.ch.id === chId && e.st.ch) r[e.q.id] = Math.round(e.st.ch[0] * 10) / 10;
      const rc = P.rootCh[chId] || [0, 0, 0]; return { r, root: [rc[1], rc[2], rc[0]] };
    }
    function applyPose(pz) { // a pose salva vira o deslocamento do simulador
      for (const e of parts) if (e.ch.id === pz.char && pz.r[e.q.id] != null) { const anim = e.st.ch ? e.st.ch[0] - (P.simOn ? e.st.sr.r : 0) : 0; e.st.sr.r = pz.r[e.q.id] - anim; e.st.sr.v = 0; }
    }
    /* ---- física: glúteos/peito (molas) e balanço (cabelo) ---- */
    function physics(dt0) {
      const ph = P.proj.phys || {}, soft = ph.soft == null ? 1 : ph.soft, force = ph.force == null ? 1 : ph.force, dt = dt0 * (ph.speed || 1);
      const gfirm = P.firm != null ? P.firm : ph.firm;
      for (const e of parts) {
        const q = e.q, st = e.st;
        q.bumps.forEach((b, i) => {
          const s = st.bs[i], [wx, wy] = ap(st.M, q.x + b.cx, q.y + b.cy);
          if (!s.prev) { s.prev = [wx, wy]; s.pv = [0, 0]; }
          const vx = (wx - s.prev[0]) / dt, vy = (wy - s.prev[1]) / dt;
          const ax = clamp((vx - s.pv[0]) / dt, -8000, 8000), ay = clamp((vy - s.pv[1]) / dt, -8000, 8000);
          s.prev = [wx, wy]; s.pv = [vx, vy];
          const f = gfirm == null ? b.f : gfirm, k = 40 + 260 * f, c = 2 + 7 * f, inert = 0.9 * b.m * force;
          if (f >= 0.999 || soft <= 0) { s.x = s.y = s.s = s.vx = s.vy = s.vs = 0; return; } // duro: parado
          const A = (b.a * Math.PI) / 180, ca = Math.cos(A), sa = Math.sin(A);
          // aceleração do mundo -> eixo da peça (aprox. pela rotação da matriz)
          const m = st.M, sc = Math.hypot(m[0], m[1]) || 1, rx = m[0] / sc, ry = m[1] / sc;
          const lax = ax * rx + ay * ry, lay = -ax * ry + ay * rx;
          const alx = lax * ca + lay * sa, aly = -lax * sa + lay * ca;
          const gx = s.tx === null ? 0 : s.tx, gy = s.tx === null ? 0 : s.ty, max = 0.34 * (1 - f) * Math.min(b.rx, b.ry) * 1.4 * soft;
          s.vx += (-k * 1.3 * (s.x - gx) - c * s.vx - (alx / sc) * inert) * dt;
          s.vy += (-k * (s.y - gy) - c * s.vy - (aly / sc) * inert) * dt;
          s.x = clamp(s.x + s.vx * dt, -max, max); s.y = clamp(s.y + s.vy * dt, -max, max);
          s.vs += (-k * 1.2 * (s.s - s.ts) - c * s.vs) * dt; s.s = clamp(s.s + s.vs * dt, -0.3 * Math.min(soft, 2.5), 0.5 * Math.min(soft, 1.8));
        });
        if (q.sway) {
          const [wx] = ap(st.M, q.x + q.px, q.y + q.py), w = st.sw;
          if (w.prev == null) { w.prev = wx; w.pv = 0; }
          const v = (wx - w.prev) / dt, a = clamp((v - w.pv) / dt, -8000, 8000); w.prev = wx; w.pv = v;
          w.vx += (-45 * w.x - 4 * w.vx - a * 0.02 * force) * dt; w.x = clamp(w.x + w.vx * dt, -q.w * 0.15 * soft, q.w * 0.15 * soft);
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
      renderFx();
    }

    /* ---- tempo ---- */
    const STEP = 1 / 120; let acc = 0;
    function update(dt) {
      if (!P.ready) return;
      const clip = P.proj.clips[P.clip] || P.proj.clips[0];
      if (P.playing && clip) {
        const t0 = P.t; P.t += dt * P.speed;
        for (const ev of clip.ev) if (ev.t > t0 && ev.t <= P.t) fire(ev);
        if (P.t >= clip.dur) {
          if (clip.loop) { P.t %= clip.dur; for (const ev of clip.ev) if (ev.t <= P.t) fire(ev); }
          else { P.t = clip.dur; P.playing = false; if (P.onEnd) P.onEnd(clip); }
        }
      }
      acc += Math.min(dt, 0.1); let n = 0;
      while (acc >= STEP && n++ < 10) { pose(); if (P.simOn && P.proj.sim) simStep(STEP); physics(STEP); acc -= STEP; }
      if (n === 0) pose();
      stepFx(dt);
      if (P.rec) recFrame(dt);
    }
    // evento da animação: som, efeito e impulso de física (tapas gravados)
    function fire(ev) {
      if (ev.s) P.onSound(ev.s);
      const at = ev.at ? atPoint(ev.at, ev.hit ? ev.hit.b : -1) : null;
      if (ev.fx) emit(fxById(ev.fx), at || charCenter(), true);
      if (ev.hit && ev.at) { const e = byKey(ev.at), s = e && e.st.bs[ev.hit.b]; if (s) { s.vx += ev.hit.vx; s.vy += ev.hit.vy; s.vs += ev.hit.vs; } }
    }
    const byKey = (key) => parts.find((x) => x.ch.id + '/' + x.q.id === key);
    const fxById = (id) => (P.proj.fx || []).find((f) => f.id === id);
    function atPoint(key, b) { // ponto no palco: centro da área b, ou pivô da peça, ou raiz do personagem
      const [ci, pi] = key.split('/');
      if (pi === '_root') return P.roots && P.roots[ci] ? ap(P.roots[ci], 0, 0) : null;
      const e = byKey(key); if (!e) return null; const q = e.q, bb = q.bumps[b];
      return bb ? ap(e.st.M, q.x + bb.cx, q.y + bb.cy) : ap(e.st.M, q.x + q.px, q.y + q.py);
    }
    function charCenter() { return [P.proj.w / 2, P.proj.h / 2]; }

    /* ---- efeitos (partículas num canvas 2D por cima) ---- */
    const FX = [];
    function emit(def, pt, fromAnim, atKey) {
      if (!def || !pt) return;
      if (P.rec && !fromAnim) { const o = { t: P.rec.t, fx: def.id }; if (atKey) o.at = atKey; P.rec.ev.push(o); }
      const n = Math.min(def.count, 400 - FX.length);
      for (let i = 0; i < n; i++) {
        const a = ((def.dir + (Math.random() - 0.5) * def.spread) * Math.PI) / 180, sp = def.speed * (0.4 + Math.random() * 0.6);
        FX.push({ d: def, x: pt[0], y: pt[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: def.life * (0.6 + Math.random() * 0.4),
          r: Math.random() * 6.28, sz: def.size * (0.6 + Math.random() * 0.6) });
      }
    }
    function stepFx(dt) {
      for (let i = FX.length - 1; i >= 0; i--) {
        const f = FX[i]; f.t += dt; if (f.t >= f.life) { FX.splice(i, 1); continue; }
        f.vy += f.d.grav * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.r += f.d.spin * dt;
      }
    }
    function shapePath(c, sh, s) {
      c.beginPath();
      if (sh === 'heart') { c.moveTo(0, s * 0.35); c.bezierCurveTo(-s, -s * 0.3, -s * 0.45, -s, 0, -s * 0.45); c.bezierCurveTo(s * 0.45, -s, s, -s * 0.3, 0, s * 0.35); }
      else if (sh === 'star' || sh === 'spark') { const n = sh === 'star' ? 5 : 4, inr = sh === 'star' ? 0.45 : 0.2; for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? s * inr : s; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }
      else if (sh === 'drop') { c.moveTo(0, -s); c.quadraticCurveTo(s * 0.7, s * 0.1, 0, s * 0.6); c.quadraticCurveTo(-s * 0.7, s * 0.1, 0, -s); }
      else c.arc(0, 0, s * 0.6, 0, 6.283);
    }
    const imgCache = {};
    function renderFx() {
      const cv = P.fxCanvas; if (!cv) return;
      if (cv.width !== canvas.width || cv.height !== canvas.height) { cv.width = canvas.width; cv.height = canvas.height; }
      const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      const k = P.view.s * P.dpr;
      for (const f of FX) {
        const d = f.d, u = f.t / f.life, sz = f.sz * (1 + d.grow * u);
        c.setTransform(k, 0, 0, k, (f.x * P.view.s + P.view.ox) * P.dpr, (f.y * P.view.s + P.view.oy) * P.dpr); c.rotate(f.r);
        c.globalAlpha = Math.max(0, 1 - u * u);
        if (d.shape === 'text') { c.font = sz * 2 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d.txt, 0, 0); }
        else if (d.shape === 'img' && d.img && P.proj.assets[d.img]) {
          let im = imgCache[d.img]; if (!im) { im = imgCache[d.img] = new Image(); im.src = P.proj.assets[d.img].data; }
          if (im.complete && im.width) { const w = sz * 2, h = (w * im.height) / im.width; c.drawImage(im, -w / 2, -h / 2, w, h); }
        } else if (d.shape === 'ring') { c.strokeStyle = d.color; c.lineWidth = Math.max(0.5, sz * 0.15); c.beginPath(); c.arc(0, 0, sz * (0.3 + u), 0, 6.283); c.stroke(); }
        else {
          const g = c.createRadialGradient(0, -sz * 0.2, 0, 0, 0, sz); g.addColorStop(0, d.color2); g.addColorStop(0.5, d.color); g.addColorStop(1, d.color);
          c.fillStyle = g; shapePath(c, d.shape, sz); c.fill();
        }
      }
      c.globalAlpha = 1;
    }

    /* ---- habilidades: animação + efeito + som + empurrão na física ---- */
    function useSkill(sk) {
      if (!sk) return;
      if (sk.clip) { const i = P.proj.clips.findIndex((c) => c.id === sk.clip); if (i >= 0) { P.clip = i; P.t = 0; P.playing = true; } }
      if (sk.s) { P.onSound(sk.s); if (P.rec) P.rec.ev.push({ t: P.rec.t, s: sk.s }); }
      const pt = sk.at ? atPoint(sk.at, -1) : charCenter();
      if (sk.fx) emit(fxById(sk.fx), pt, false, sk.at);
      if (sk.push > 0) {
        const ci = sk.at ? sk.at.split('/')[0] : null, pid = sk.at ? sk.at.split('/')[1] : null, force = (P.proj.phys && P.proj.phys.force) ?? 1;
        for (const e of parts) {
          if (ci && e.ch.id !== ci) continue;
          if (pid && pid !== '_root' && e.q.id !== pid) continue;
          e.st.bs.forEach((s, i) => { const vx = (Math.random() - 0.5) * 160 * sk.push * force, vy = 260 * sk.push * force, vs = 3 * sk.push;
            s.vx += vx; s.vy += vy; s.vs += vs; recHit(e, i, vx, vy, vs); });
        }
      }
    }

    /* ---- gravação: o que você faz no Testar vira uma animação editável ---- */
    const RFPS = 24;
    function startRec() { P.rec = { t: 0, acc: 1 / RFPS, frames: [], ev: [] }; }
    function recHit(e, b, vx, vy, vs) { if (P.rec) P.rec.ev.push({ t: P.rec.t, at: e.ch.id + '/' + e.q.id, hit: { b, vx, vy, vs } }); }
    function recFrame(dt) {
      const R = P.rec; R.t += dt; R.acc += dt;
      if (R.acc < 1 / RFPS) return; R.acc = 0;
      const fr = { t: R.t, v: {}, b: {} };
      for (const ch of P.proj.chars) fr.v[ch.id + '/_root'] = P.rootCh[ch.id].slice();
      for (const e of parts) {
        fr.v[e.ch.id + '/' + e.q.id] = e.st.ch.slice();
        e.st.bs.forEach((s, i) => { if (s.tx !== null || s.ts) fr.b[e.ch.id + '/' + e.q.id + '#' + i] = [s.tx || 0, s.ty || 0, s.ts || 0]; });
      }
      R.frames.push(fr);
    }
    function stopRec(name) {
      const R = P.rec; P.rec = null; if (!R || R.frames.length < 2) return null;
      const t0 = R.frames[0].t, dur = Math.min(LIM.dur, R.frames[R.frames.length - 1].t - t0 + 1 / RFPS);
      const tracks = {}, TOL = [0.6, 0.6, 0.6, 0.006, 0.006, 0.02, 0.5];
      for (const key of Object.keys(R.frames[0].v)) { // simplifica: só guarda os quadros que não dá para adivinhar em linha reta
        const F = R.frames.map((f) => [f.t - t0, f.v[key]]).filter((f) => f[1]);
        const keep = [F[0]]; let last = F[0];
        for (let i = 1; i < F.length - 1; i++) {
          const nx = F[i + 1], u = (F[i][0] - last[0]) / (nx[0] - last[0] || 1);
          if (F[i][1].some((v, c) => Math.abs(last[1][c] + (nx[1][c] - last[1][c]) * u - v) > TOL[c])) { keep.push(F[i]); last = F[i]; }
        }
        keep.push(F[F.length - 1]);
        const moved = keep.some((k) => k[1].some((v, c) => Math.abs(v - [0, 0, 0, 1, 1, 1, 0][c]) > TOL[c]));
        if (!moved) continue;
        tracks[key] = keep.map(([t, v]) => ({ t: Math.round(t * 1000) / 1000, r: v[0], x: v[1], y: v[2], sx: v[3], sy: v[4], a: v[5], f: v[6], e: 'linear' }));
      }
      const bkeys = new Set(); R.frames.forEach((f) => Object.keys(f.b).forEach((k) => bkeys.add(k)));
      for (const key of bkeys) { // puxões/apertos: chaves só quando muda (segura/solta) e a cada ~4 quadros
        const ks = []; let was = false;
        R.frames.forEach((f, i) => {
          const v = f.b[key], on = !!v, t = Math.round((f.t - t0) * 1000) / 1000;
          if (on !== was || (on && i % 4 === 0)) ks.push({ t, r: v ? v[2] : 0, x: v ? v[0] : 0, y: v ? v[1] : 0, sx: 1, sy: 1, a: on ? 1 : 0, f: 0, e: 'linear' });
          was = on;
        });
        ks.push({ t: Math.round(dur * 1000) / 1000, r: 0, x: 0, y: 0, sx: 1, sy: 1, a: 0, f: 0, e: 'linear' });
        tracks[key] = ks;
      }
      const ev = R.ev.map((e) => Object.assign({}, e, { t: Math.max(0, Math.round((e.t - t0) * 1000) / 1000) })).filter((e) => e.t <= dur)
        ;
      return { id: newId('g'), name: name || 'Gravação', dur: Math.max(0.1, dur), loop: false, tracks, ev };
    }
    function resetPhysics() { FX.length = 0; for (const e of parts) { e.st.bs.forEach((s) => Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0, ts: 0, tx: null, prev: null })); e.st.sw = { x: 0, vx: 0 }; } }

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
    const touchPt = (h) => ap(h.e.st.M, h.part.x + h.lx, h.part.y + h.ly);
    const touchFx = (kind, h) => { const T = P.proj.touch || {}; if (T[kind]) emit(fxById(T[kind]), touchPt(h), false, h.key); };
    function slap(h, power = 1) {
      if (!h || h.b < 0) return false;
      const force = (P.proj.phys && P.proj.phys.force) ?? 1;
      const s = h.e.st.bs[h.b], b = h.part.bumps[h.b], p = (0.6 + Math.random() * 0.4) * power * force;
      const vx = (-(h.lx - b.cx) / b.rx) * 220 * p, vy = (160 + 240 * p) * (h.ly < b.cy ? 1 : 0.6), vs = 3 + 3 * p;
      s.vx += vx; s.vy += vy; s.vs += vs; recHit(h.e, h.b, vx, vy, vs);
      const ss = P.proj.touch ? P.proj.touch.sslap : 'slap';
      if (ss) { P.onSound(ss); if (P.rec) P.rec.ev.push({ t: P.rec.t, s: ss }); }
      touchFx('slap', h); return true;
    }
    function pull(h, dx, dy) {
      if (!h || h.b < 0) return; const s = h.e.st.bs[h.b], k = 0.6 * ((P.proj.phys && P.proj.phys.force) ?? 1);
      if (s.tx === null && P.proj.touch) { if (P.proj.touch.pull) touchFx('pull', h); if (P.proj.touch.spull) { P.onSound(P.proj.touch.spull); if (P.rec) P.rec.ev.push({ t: P.rec.t, s: P.proj.touch.spull }); } }
      s.tx = dx * k; s.ty = dy * k;
    }
    function squeeze(h, amt) {
      if (!h || h.b < 0) return; const s = h.e.st.bs[h.b]; s.ts = amt; touchFx('squeeze', h);
      const sq = P.proj.touch && P.proj.touch.ssqueeze; if (sq) { P.onSound(sq); if (P.rec) P.rec.ev.push({ t: P.rec.t, s: sq }); }
    }
    function release(h) { if (!h || h.b < 0) return; const s = h.e.st.bs[h.b]; s.tx = null; if (s.ts > 0.05) { s.vs -= 3; s.vy -= 50; } s.ts = 0; }
    function partMatrix(key) { const e = parts.find((x) => x.ch.id + '/' + x.q.id === key); return e ? e.st.M : null; }
    function charMatrix(ch) { // T(x,y) R(r) S(s·espelho, s)
      const a = ((ch.r || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), sx = ch.s * (ch.flip ? -1 : 1), sy = ch.s;
      return [c * sx, sn * sx, -sn * sy, c * sy, ch.x, ch.y];
    }

    Object.assign(P, { simOn: false, simStep, simReset, grab, drag, ungrab, capturePose, applyPose, attachTarget, push, playSound, emit, useSkill, startRec, stopRec, renderFx, atPoint, fxById, rootCh: {}, fxCanvas: opts.fxCanvas || null,
      load, rebuild, update, render, resize, fit, zoomAt, toStage, toScreen, hit, slap, pull, squeeze, release,
      resetPhysics, partMatrix, charMatrix, pose, gl, canvas });
    Object.defineProperty(P, 'holding', { get: () => !!G });
    return P;
  }

  return { simDefaults, ac, AUD_RE, VER, LIM, SNDS, EASES, SHAPES, TIPS, BASES, fxDef, toyParams, newProject, sanitize, newId, Player, sound, sample, local, mul, ap, inv, clamp, num };
})();
