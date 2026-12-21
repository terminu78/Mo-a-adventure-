/* Moa Adventure — protótipo (namorada virtual / virtual pet)
 * Renderização: WebGL puro, 1 textura (atlas) e 1 draw call por quadro.
 * Animação: malhas deformáveis com pontos de ancoragem (estilo Live2D) + física de mola.
 * Sem dependências externas, sem rede, sem eval/innerHTML com dados dinâmicos.
 */
'use strict';
(() => {
  const D = window.MOA_DATA;
  const ASSETS = window.MOA_ASSETS || { rigUrl: 'assets/rig.json', atlasUrl: 'assets/atlas.png' };
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  /* ===================== SAVE (local, com verificação de integridade) =====================
   * O hash só desencoraja edição casual do save; num jogo offline nada no aparelho é à prova
   * de trapaça. Tudo que é lido é validado e limitado antes de usar. */
  const SAVE_KEY = 'moa_save_v1';
  const SALT = 'moa|v1|';
  const NEEDS = ['fome', 'higiene', 'energia', 'humor'];
  const DEFAULT = { adult: false, fome: 80, higiene: 80, energia: 80, humor: 70, xp: 0, level: 1, sleeping: false, t: 0 };

  function hash(str) { // FNV-1a 32 bits
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  const num = (v, a, b, def) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : def);
  function sanitize(d) {
    const s = { ...DEFAULT, t: Date.now() };
    if (!d || typeof d !== 'object') return s;
    for (const k of NEEDS) s[k] = num(d[k], 0, 100, DEFAULT[k]);
    s.xp = num(d.xp, 0, 1e6, 0);
    s.level = Math.floor(num(d.level, 1, 99, 1));
    s.adult = d.adult === true;
    s.sleeping = d.sleeping === true;
    s.t = num(d.t, 0, Date.now(), Date.now()); // relógio no futuro = ignora
    return s;
  }
  let tampered = false;
  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return sanitize(null);
      const o = JSON.parse(raw);
      if (!o || typeof o.d !== 'string' || hash(SALT + o.d) !== o.h) { tampered = true; return sanitize(null); }
      return sanitize(JSON.parse(o.d));
    } catch (e) { tampered = true; return sanitize(null); }
  }
  function save() {
    try {
      S.t = Date.now();
      const d = JSON.stringify(S);
      localStorage.setItem(SAVE_KEY, JSON.stringify({ d, h: hash(SALT + d) }));
    } catch (e) { /* armazenamento cheio/bloqueado: o jogo continua */ }
  }
  const S = load();

  /* ===================== NECESSIDADES ===================== */
  function applyNeeds(hours) {
    const r = D.decayPerHour;
    S.fome = clamp(S.fome - r.fome * hours, 0, 100);
    S.higiene = clamp(S.higiene - r.higiene * hours, 0, 100);
    if (S.sleeping) S.energia = clamp(S.energia + D.sleepEnergyPerHour * hours, 0, 100);
    else S.energia = clamp(S.energia - r.energia * hours, 0, 100);
    const target = (S.fome + S.higiene + S.energia) / 3;
    S.humor += clamp(target - S.humor, -10 * hours, 10 * hours);
    S.humor = clamp(S.humor, 0, 100);
  }
  // Progresso enquanto o jogo estava fechado (limitado, e ignorando relógio voltando)
  applyNeeds(clamp((Date.now() - S.t) / 3.6e6, 0, D.offlineCapHours));

  function addXp(n) {
    S.xp += n;
    const need = D.levelXp * S.level;
    if (S.xp >= need && S.level < 99) {
      S.xp -= need; S.level++;
      say('levelUp', true); burst('heart', 8); bounce(-6);
    }
    hud();
  }
  function mood(delta) { S.humor = clamp(S.humor + delta, 0, 100); hud(); }

  /* ===================== HUD / TEXTO ===================== */
  const bars = {};
  document.querySelectorAll('.bar').forEach((el) => { bars[el.dataset.need] = el.querySelector('span'); });
  function hud() {
    for (const k of NEEDS) {
      const v = S[k], el = bars[k];
      el.style.width = v.toFixed(0) + '%';
      el.className = v < 25 ? 'low' : v < 55 ? 'mid' : '';
    }
    $('#level').textContent = '❤ Nv ' + S.level;
    $('#xp span').style.width = clamp((S.xp / (D.levelXp * S.level)) * 100, 0, 100) + '%';
  }
  $('#name').textContent = D.name;

  const bubble = $('#bubble');
  let bubbleT = 0, sayCooldown = 0;
  function say(key, force) {
    if (!force && sayCooldown > 0) return;
    const list = D.lines[key];
    if (!list) return;
    bubble.textContent = pick(list); // textContent: nunca interpreta HTML
    bubble.hidden = false;
    bubbleT = 2.8; sayCooldown = 1.2;
  }
  const toastEl = $('#toast');
  let toastT = 0;
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; toastT = 2.5; }

  /* ===================== RENDERIZAÇÃO (WebGL) ===================== */
  const canvas = $('#gl');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) { toast('WebGL indisponível neste aparelho.'); return; }

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
    attribute vec2 p; attribute vec2 uv; attribute float a;
    uniform vec2 world; uniform vec2 atlas;
    varying vec2 vuv; varying float va;
    void main(){ gl_Position = vec4(p.x/world.x*2.0-1.0, 1.0-p.y/world.y*2.0, 0.0, 1.0); vuv = uv/atlas; va = a; }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform sampler2D tex; varying vec2 vuv; varying float va;
    void main(){ gl_FragColor = texture2D(tex, vuv) * va; }`));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // textura pré-multiplicada

  const FLOATS = 5; // x, y, u, v, alpha

  /* ===================== MOLAS ===================== */
  class Spring {
    constructor(k, c, max) { this.k = k; this.c = c; this.max = max; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.tx = null; this.ty = 0; }
    step(dt, ax, ay) {
      let fx = -this.k * this.x - this.c * this.vx + ax;
      let fy = -this.k * this.y - this.c * this.vy + ay;
      if (this.tx !== null) { fx += 3 * this.k * (this.tx - this.x); fy += 3 * this.k * (this.ty - this.y); } // segurando
      this.vx += fx * dt; this.vy += fy * dt;
      this.x = clamp(this.x + this.vx * dt, -this.max, this.max);
      this.y = clamp(this.y + this.vy * dt, -this.max, this.max);
    }
    kick(vx, vy) { this.vx += vx; this.vy += vy; }
  }
  // Ajuste fino da física aqui (rigidez, amortecimento, deslocamento máximo em pixels)
  const SP = {
    chest: new Spring(170, 6, 5),
    hips: new Spring(190, 8, 5),
    thigh_l: new Spring(210, 9, 4),
    thigh_r: new Spring(210, 9, 4),
    hair: new Spring(45, 4, 6),
    head: new Spring(60, 9, 0.1),   // ângulo (rad) em x
    armL: new Spring(50, 6, 0.12),
    armR: new Spring(50, 6, 0.12),
    body: new Spring(140, 9, 14),    // agachar/pular (y)
  };
  const INERTIA = { chest: 1.0, hips: 0.8, thigh_l: 0.6, thigh_r: 0.6 };

  /* ===================== ESTADO DE ANIMAÇÃO ===================== */
  const R = {
    t: 0, blinkT: 2, blink: 0, blush: 0, headTarget: 0, headHold: 0, sway: 0,
    spam: 0, chew: 0, shiftT: 5, mode: 'room', lastDt: 1 / 60,
  };
  function bounce(v) { SP.body.kick(0, v * 25); }

  let RIG, parts, poseOrder, byName, verts, vbuf, indexCount, alphaMap, atlasW, atlasH, extra;

  function mat(a, b, c, d, e, f) { return [a, b, c, d, e, f]; }
  function mul(m, n) { // m * n
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  function local(px, py, ang, sx, sy, tx, ty) { // T(p+t) R S T(-p)
    const c = Math.cos(ang), s = Math.sin(ang);
    const a = c * sx, b = s * sx, cc = -s * sy, d = c * sy;
    return mat(a, b, cc, d, px + tx - (a * px + cc * py), py + ty - (b * px + d * py));
  }
  const apply = (m, x, y, out, o) => { out[o] = m[0] * x + m[2] * y + m[4]; out[o + 1] = m[1] * x + m[3] * y + m[5]; };
  function invert(m) {
    const det = m[0] * m[3] - m[1] * m[2], a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
    return mat(a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5]));
  }

  function buildMeshes() {
    parts = RIG.parts.slice().sort((p, q) => p.z - q.z);
    byName = {};
    let nv = 0; const idx = [];
    const quad = (n) => { idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); return 4; };
    for (const p of parts) {
      byName[p.name] = p;
      const [gx, gy] = p.grid;
      p.base = new Float32Array((gx + 1) * (gy + 1) * 2);
      p.v0 = nv;
      let i = 0;
      for (let j = 0; j <= gy; j++) for (let k = 0; k <= gx; k++) {
        p.base[i++] = p.x + (k / gx) * p.w; p.base[i++] = p.y + (j / gy) * p.h;
      }
      for (let j = 0; j < gy; j++) for (let k = 0; k < gx; k++) {
        const n = nv + j * (gx + 1) + k;
        idx.push(n, n + 1, n + gx + 1, n + 1, n + gx + 2, n + gx + 1);
      }
      nv += (gx + 1) * (gy + 1);
      p.M = mat(1, 0, 0, 1, 0, 0);
    }
    const depth = (p) => (p.parent ? 1 + depth(byName[p.parent]) : 0);
    poseOrder = parts.slice().sort((p, q) => depth(p) - depth(q));
    extra = { blush: nv, sleep: nv + 4 };
    nv += quad(nv); nv += quad(nv);
    verts = new Float32Array(nv * FLOATS);
    // UVs fixos (só a cabeça troca para a versão de olhos fechados)
    for (const p of parts) {
      const [gx, gy] = p.grid; let o = p.v0 * FLOATS;
      for (let j = 0; j <= gy; j++) for (let k = 0; k <= gx; k++, o += FLOATS) {
        verts[o + 2] = p.u + (k / gx) * p.w; verts[o + 3] = p.v + (j / gy) * p.h; verts[o + 4] = 1;
      }
    }
    vbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
    const ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    indexCount = idx.length;
    const st = FLOATS * 4;
    const loc = (n) => gl.getAttribLocation(prog, n);
    gl.enableVertexAttribArray(loc('p')); gl.vertexAttribPointer(loc('p'), 2, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(loc('uv')); gl.vertexAttribPointer(loc('uv'), 2, gl.FLOAT, false, st, 8);
    gl.enableVertexAttribArray(loc('a')); gl.vertexAttribPointer(loc('a'), 1, gl.FLOAT, false, st, 16);
    gl.uniform2f(gl.getUniformLocation(prog, 'world'), RIG.world[0], RIG.world[1]);
    gl.uniform2f(gl.getUniformLocation(prog, 'atlas'), atlasW, atlasH);
  }

  /* ---- poses: calcula a matriz de cada peça (hierarquia pai -> filho) ---- */
  function poseMatrices() {
    const W = RIG.world;
    const feetY = W[1] - 12, cx = W[0] / 2;
    const squash = SP.body.y / 160; // agachar/esticar a partir dos pés
    const breath = Math.sin(R.t * 1.8);
    const root = local(cx, feetY, 0, 1 - squash * 0.4, 1 + squash, 0, 0);
    for (const p of poseOrder) { // pais antes dos filhos
      const [px, py] = p.pivot;
      let L;
      switch (p.name) {
        case 'pelvis': L = local(px, py, 0, 1, 1, 0, breath * 0.2); break;
        case 'torso': L = local(px, py, R.sway * 0.03 + Math.sin(R.t * 0.7) * 0.012, 1, 1 + breath * 0.012, 0, 0); break;
        case 'chest': L = local(px, py, 0, 1 + breath * 0.008, 1 + breath * 0.012, 0, -breath * 0.5); break; // respiração
        case 'head': L = local(px, py, SP.head.x + Math.sin(R.t * 0.9 + 1) * 0.012 + R.sway * 0.01, 1, 1, 0, -R.chew * 0.6); break;
        case 'arm_l': L = local(px, py, SP.armL.x + Math.sin(R.t * 1.1) * 0.015, 1, 1, 0, 0); break;
        case 'arm_r': L = local(px, py, SP.armR.x - Math.sin(R.t * 1.1 + 0.5) * 0.015, 1, 1, 0, 0); break;
        default: L = mat(1, 0, 0, 1, 0, 0);
      }
      const parent = p.parent ? byName[p.parent].M : root;
      p.M = mul(parent, L);
    }
  }

  const tmp = new Float32Array(2);
  function writeVertices() {
    const sleeping = S.sleeping;
    for (const p of parts) {
      const [gx, gy] = p.grid; const b = p.base; const M = p.M;
      let o = p.v0 * FLOATS;
      const n = (gx + 1) * (gy + 1);
      for (let i = 0; i < n; i++, o += FLOATS) {
        let x = b[i * 2], y = b[i * 2 + 1];
        for (const w of p.warps) {
          const sp = SP[w.key];
          if (w.kind === 'sway') { // cabelo: a ponta balança mais que a raiz
            const t = clamp((y - p.y) / p.h, 0, 1);
            x += sp.x * t * t * (w.amount || 1);
            y += Math.abs(sp.x) * t * 0.15;
          } else { // "bump": centro mexe, borda fica presa (sem rasgar a malha)
            const nx = (x - w.cx) / w.rx, ny = (y - w.cy) / w.ry, d = nx * nx + ny * ny;
            if (d < 1) { const f = (1 - d) * (1 - d); x += sp.x * f; y += sp.y * f; }
          }
        }
        apply(M, x, y, verts, o);
        verts[o + 4] = sleeping ? 0 : 1;
      }
    }
    // cabeça: troca UV para olhos fechados
    const head = byName.head, hb = RIG.sprites.head_blink;
    const closed = R.blink > 0 || R.happyEyes > 0;
    const du = closed ? hb.u - head.u : 0, dv = closed ? hb.v - head.v : 0;
    { const [gx, gy] = head.grid; let o = head.v0 * FLOATS;
      for (let j = 0; j <= gy; j++) for (let k = 0; k <= gx; k++, o += FLOATS) {
        verts[o + 2] = head.u + du + (k / gx) * head.w; verts[o + 3] = head.v + dv + (j / gy) * head.h;
      } }
    // rubor preso à cabeça
    const bl = RIG.sprites.blush;
    quadAt(extra.blush, head.M, bl.x, bl.y, bl.w, bl.h, bl.u, bl.v, sleeping ? 0 : R.blush);
    // sprite dormindo (respira devagar)
    const sl = RIG.sprites.sleep, W = RIG.world;
    const sy = 1 + Math.sin(R.t * 1.2) * 0.015, x0 = (W[0] - sl.w) / 2, y1 = W[1] - 14;
    quadAt(extra.sleep, local(W[0] / 2, y1, 0, 1, sy, 0, 0), x0, y1 - sl.h, sl.w, sl.h, sl.u, sl.v, sleeping ? 1 : 0);
  }
  function quadAt(v0, M, x, y, w, h, u, v, a) {
    const c = [[x, y, u, v], [x + w, y, u + w, v], [x, y + h, u, v + h], [x + w, y + h, u + w, v + h]];
    for (let i = 0; i < 4; i++) {
      const o = (v0 + i) * FLOATS;
      apply(M, c[i][0], c[i][1], verts, o);
      verts[o + 2] = c[i][2]; verts[o + 3] = c[i][3]; verts[o + 4] = a;
    }
  }

  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
  }

  /* ===================== FÍSICA (passo fixo) ===================== */
  const anchors = {}; // posição/velocidade de cada região para inércia
  function physics(dt) {
    R.t += dt;
    poseMatrices();
    for (const p of parts) for (const w of p.warps) {
      if (!w.cx) continue;
      apply(p.M, w.cx, w.cy, tmp, 0);
      const a = anchors[w.key] || (anchors[w.key] = { x: tmp[0], y: tmp[1], vx: 0, vy: 0 });
      const vx = (tmp[0] - a.x) / dt, vy = (tmp[1] - a.y) / dt;
      const ax = (vx - a.vx) / dt, ay = (vy - a.vy) / dt;
      a.x = tmp[0]; a.y = tmp[1]; a.vx = vx; a.vy = vy;
      const k = INERTIA[w.key] || 0;
      SP[w.key].step(dt, clamp(-ax * k, -3000, 3000), clamp(-ay * k, -3000, 3000));
    }
    // cabelo reage ao giro da cabeça e ao balanço do corpo
    const headVel = SP.head.vx;
    SP.hair.step(dt, -headVel * 60 - R.sway * 20, 0);
    // cabeça vai para o alvo (inclinar ao toque) e volta
    SP.head.step(dt, SP.head.k * R.headTarget, 0);
    SP.armL.step(dt, 0, 0); SP.armR.step(dt, 0, 0);
    SP.body.step(dt, 0, 0);
  }

  /* ===================== PARTÍCULAS (canvas 2D por cima) ===================== */
  const fx = $('#fx'), ctx = fx.getContext('2d');
  const POOL = Array.from({ length: 80 }, () => ({ on: false }));
  function spawn(kind, x, y, vx, vy, life) {
    const p = POOL.find((q) => !q.on); if (!p) return; // pool cheio: ignora (sem alocar)
    Object.assign(p, { on: true, kind, x, y, vx, vy, life, max: life });
  }
  function burst(kind, n, wx, wy) {
    const h = byName && byName.head; if (!h) return;
    if (wx === undefined) { apply(h.M, h.pivot[0], h.y + 10, tmp, 0); wx = tmp[0]; wy = tmp[1]; }
    const c = worldToCss(wx, wy);
    for (let i = 0; i < n; i++) spawn(kind, c.x, c.y, (Math.random() - 0.5) * 120, -60 - Math.random() * 90, 1 + Math.random() * 0.6);
  }
  const GLYPH = { heart: '❤️', anger: '💢', sparkle: '✨', z: '💤', crumb: '' };
  function stepParticles(dt) {
    const dpr = fxScale;
    ctx.clearRect(0, 0, fx.width, fx.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of POOL) {
      if (!p.on) continue;
      p.life -= dt; if (p.life <= 0) { p.on = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 2);
      if (p.kind === 'bubble') {
        p.vy -= 10 * dt;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * dpr; ctx.fillStyle = '#ffffff55';
        ctx.beginPath(); ctx.arc(p.x * dpr, p.y * dpr, (4 + 6 * (1 - k)) * dpr, 0, 6.283); ctx.fill(); ctx.stroke();
      } else if (p.kind === 'drop') {
        ctx.fillStyle = '#9fe3ff'; ctx.fillRect(p.x * dpr, p.y * dpr, 2 * dpr, 7 * dpr);
      } else if (p.kind === 'crumb') {
        p.vy += 300 * dt; ctx.fillStyle = '#e8c27a'; ctx.fillRect(p.x * dpr, p.y * dpr, 3 * dpr, 3 * dpr);
      } else {
        p.vx *= 0.96; p.vy *= 0.97;
        ctx.font = `${18 * dpr}px system-ui, sans-serif`;
        ctx.fillText(GLYPH[p.kind], p.x * dpr, p.y * dpr);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ===================== LAYOUT ===================== */
  const stage = $('#stage');
  let cssRect = { x: 0, y: 0, w: 1, h: 1 }, fxScale = 1;
  function layout() {
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const [ww, wh] = RIG.world;
    const s = Math.min(sw / ww, sh / wh);
    const w = Math.round(ww * s), h = Math.round(wh * s);
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // limita custo em telas muito densas
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvas.style.left = Math.round((sw - w) / 2) + 'px'; canvas.style.top = (sh - h) + 'px';
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    fx.style.width = sw + 'px'; fx.style.height = sh + 'px'; fx.style.left = '0'; fx.style.top = '0';
    fx.width = Math.round(sw * dpr); fx.height = Math.round(sh * dpr); fxScale = dpr;
    cssRect = { x: (sw - w) / 2, y: sh - h, w, h };
  }
  function worldToCss(x, y) { return { x: cssRect.x + (x / RIG.world[0]) * cssRect.w, y: cssRect.y + (y / RIG.world[1]) * cssRect.h }; }
  function clientToWorld(cx, cy) {
    const r = stage.getBoundingClientRect();
    return { x: ((cx - r.left - cssRect.x) / cssRect.w) * RIG.world[0], y: ((cy - r.top - cssRect.y) / cssRect.h) * RIG.world[1] };
  }

  /* ===================== TOQUE ===================== */
  function hitTest(wx, wy) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const inv = invert(p.M); apply(inv, wx, wy, tmp, 0);
      const lx = tmp[0] - p.x, ly = tmp[1] - p.y;
      if (lx < 0 || ly < 0 || lx >= p.w || ly >= p.h) continue;
      if (alphaMap[(p.v + (ly | 0)) * atlasW + p.u + (lx | 0)] < 128) continue;
      return { part: p, lx: tmp[0], ly: tmp[1] };
    }
    return null;
  }
  function zoneOf(hit) {
    const p = hit.part, n = p.name;
    if (n === 'head' || n === 'hair_front' || n === 'hair_back') return 'head';
    if (n === 'arm_l' || n === 'arm_r') return n;
    if (n === 'chest' || n === 'thigh_l' || n === 'thigh_r') return n;
    if (n === 'body') { // corpo-base: acima do quadril = barriga; abaixo = pernas
      const t = byName.thigh_l; return t && hit.ly < t.y + 6 ? 'belly' : 'leg';
    }
    const w = p.warps[0];
    if (n === 'torso') { const dx = (hit.lx - w.cx) / w.rx, dy = (hit.ly - w.cy) / w.ry; return dx * dx + dy * dy < 1 ? 'chest' : 'belly'; }
    if (n === 'pelvis') return 'hips';
    if (n === 'leg_l' || n === 'leg_r') return hit.ly < w.cy + w.ry * 0.5 ? (n === 'leg_l' ? 'thigh_l' : 'thigh_r') : 'leg';
    return null;
  }
  const JIGGLE = { chest: 'chest', hips: 'hips', thigh_l: 'thigh_l', thigh_r: 'thigh_r' };

  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (!RIG || $('#gate').hidden === false) return;
    const w = clientToWorld(e.clientX, e.clientY);
    const hit = hitTest(w.x, w.y);
    if (S.sleeping) { if (hit) { say('sleep'); burst('z', 1); } return; }
    if (!hit) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, zone: zoneOf(hit), sx: w.x, sy: w.y, lx: w.x, ly: w.y, dist: 0, t: performance.now(), moved: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const w = clientToWorld(e.clientX, e.clientY);
    const dx = w.x - drag.lx, dy = w.y - drag.ly, d = Math.hypot(dx, dy);
    drag.lx = w.x; drag.ly = w.y; drag.dist += d;
    if (drag.dist > 3) drag.moved = true;
    const z = drag.zone;
    if (R.mode === 'bath') { // esfregar = espuma + higiene
      S.higiene = clamp(S.higiene + d * 0.08, 0, 100);
      if (Math.random() < 0.5) { const c = worldToCss(w.x, w.y); spawn('bubble', c.x, c.y, (Math.random() - 0.5) * 30, -20, 0.9); }
      if (JIGGLE[z]) SP[JIGGLE[z]].kick(dx * 4, dy * 4);
      if (S.higiene >= 100 && !R.bathDone) { R.bathDone = true; say('bathDone', true); addXp(5); burst('sparkle', 5); }
      hud();
      return;
    }
    if (JIGGLE[z]) { // segurar e arrastar: a mola segue o dedo (limitada)
      const sp = SP[JIGGLE[z]];
      sp.tx = clamp((w.x - drag.sx) * 0.5, -sp.max, sp.max);
      sp.ty = clamp((w.y - drag.sy) * 0.5, -sp.max, sp.max);
      if (!drag.reacted && drag.dist > 6) { drag.reacted = true; bodyTouch(z); }
    } else if (z === 'head') { // carinho
      SP.head.kick(dx * 0.01, 0);
      if (drag.dist > 40) { drag.dist = 0; R.happyEyes = 0.8; R.blush = Math.min(1, R.blush + 0.15); mood(1); addXp(1); say('pat'); burst('heart', 1); }
    }
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const z = drag.zone;
    if (JIGGLE[z]) { const sp = SP[JIGGLE[z]]; sp.tx = null; }
    if (!drag.moved && R.mode !== 'bath') tap(z, drag.sx);
    drag = null;
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  function tap(zone, wx) {
    const head = byName.head;
    if (zone === 'head') {
      R.headTarget = wx < head.pivot[0] ? 0.07 : -0.07; R.headHold = 1.2;
      R.happyEyes = 0.6; R.blush = Math.min(1, R.blush + 0.2);
      mood(1); addXp(2); say('pat'); burst('heart', 2); bounce(-2);
    } else if (zone === 'arm_l' || zone === 'arm_r') {
      (zone === 'arm_l' ? SP.armL : SP.armR).kick(zone === 'arm_l' ? 1.2 : -1.2, 0);
      say('wave'); addXp(1); bounce(-3);
    } else if (zone === 'belly') {
      say('tickle'); bounce(-4); R.happyEyes = 0.8; mood(1);
    } else if (zone === 'leg') {
      say('leg'); SP.body.kick(0, -40);
    } else if (JIGGLE[zone]) {
      SP[JIGGLE[zone]].kick((Math.random() - 0.5) * 40, 60);
      bodyTouch(zone);
    }
  }
  // Toque no corpo: reação depende da afeição e de insistência (spam)
  function bodyTouch(zone) {
    R.spam += 1;
    R.blush = Math.min(1, R.blush + 0.35);
    const away = 0.08;
    if (R.spam > 5) {
      say('spam', true); mood(-5); burst('anger', 1); R.headTarget = away; R.headHold = 2; bounce(4);
    } else if (S.level >= D.shyLevel) {
      say('shy'); mood(1); addXp(1); R.happyEyes = 0.5;
    } else {
      say('annoyed'); mood(-2); burst('anger', 1); R.headTarget = away; R.headHold = 1.2;
    }
  }

  /* ===================== AÇÕES ===================== */
  const tray = $('#tray');
  for (const f of D.foods) {
    const b = document.createElement('button');
    b.textContent = f.icon; b.dataset.food = f.id; b.setAttribute('aria-label', f.id);
    tray.appendChild(b);
  }
  let foodDrag = null;
  tray.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b || S.sleeping) return;
    const food = D.foods.find((f) => f.id === b.dataset.food); if (!food) return;
    const el = document.createElement('div'); el.className = 'drag'; el.textContent = food.icon;
    document.body.appendChild(el);
    foodDrag = { food, el, id: e.pointerId };
    b.setPointerCapture(e.pointerId);
    moveFood(e);
  });
  function moveFood(e) { if (foodDrag) { foodDrag.el.style.left = e.clientX + 'px'; foodDrag.el.style.top = e.clientY + 'px'; } }
  tray.addEventListener('pointermove', moveFood);
  function dropFood(e) {
    if (!foodDrag || e.pointerId !== foodDrag.id) return;
    const { food, el } = foodDrag; foodDrag = null; el.remove();
    const w = clientToWorld(e.clientX, e.clientY);
    const m = RIG.anchors.mouth; apply(byName.head.M, m[0], m[1], tmp, 0);
    if (Math.hypot(w.x - tmp[0], w.y - tmp[1]) > 22) { toast('Arraste até a boca dela'); return; }
    if (S.fome >= 95) { say('full', true); mood(-1); return; }
    S.fome = clamp(S.fome + food.fome, 0, 100); mood(food.humor); addXp(3);
    say('eat', true); R.chewT = 0.9; R.happyEyes = 0.9;
    const c = worldToCss(tmp[0], tmp[1]);
    for (let i = 0; i < 6; i++) spawn('crumb', c.x, c.y, (Math.random() - 0.5) * 80, -40 - Math.random() * 40, 0.7);
    hud(); save();
  }
  tray.addEventListener('pointerup', dropFood);
  tray.addEventListener('pointercancel', (e) => { if (foodDrag && e.pointerId === foodDrag.id) { foodDrag.el.remove(); foodDrag = null; } });

  function setMode(m) {
    R.mode = m;
    stage.className = m === 'bath' ? 'bath' : 'room';
    if (S.sleeping) stage.classList.add('night');
    document.querySelectorAll('#actions button').forEach((b) => b.classList.toggle('on',
      (b.dataset.act === 'bath' && m === 'bath') || (b.dataset.act === 'feed' && !tray.hidden) || (b.dataset.act === 'sleep' && S.sleeping)));
  }
  $('#actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'feed') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = !tray.hidden; if (R.mode === 'bath') setMode('room'); else setMode(R.mode);
    } else if (act === 'bath') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true;
      if (R.mode === 'bath') setMode('room');
      else { setMode('bath'); R.bathDone = S.higiene >= 100; say('bathStart', true); }
    } else if (act === 'sleep') {
      tray.hidden = true;
      if (!S.sleeping) { S.sleeping = true; say('sleep', true); setMode('room'); }
      else { S.sleeping = false; say(S.energia < 40 ? 'wakeTired' : 'wake', true); if (S.energia < 40) mood(-3); setMode('room'); }
      save();
    } else if (act === 'adventure') {
      say('adventure', true);
    }
  });

  /* ===================== LOOP ===================== */
  let last = 0, acc = 0, needT = 0, saveT = 0, idleT = 12;
  const STEP = 1 / 120;
  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n++ < 8) { physics(STEP); acc -= STEP; }
    if (n >= 8) acc = 0;

    // piscar, rubor, mastigar, voltar a cabeça
    R.blinkT -= dt;
    if (R.blinkT <= 0) { R.blink = 0.12; R.blinkT = 2 + Math.random() * 4; }
    R.blink = Math.max(0, R.blink - dt);
    R.happyEyes = Math.max(0, (R.happyEyes || 0) - dt);
    R.blush = Math.max(0, R.blush - dt * 0.12);
    R.spam = Math.max(0, R.spam - dt * 0.6);
    if (R.headHold > 0) { R.headHold -= dt; if (R.headHold <= 0) R.headTarget = 0; }
    if (R.chewT > 0) { R.chewT -= dt; R.chew = Math.abs(Math.sin(R.chewT * 18)) * 1.5; } else R.chew = 0;
    // troca o peso de perna de vez em quando (gera balanço natural pela inércia)
    R.shiftT -= dt;
    if (R.shiftT <= 0 && !S.sleeping) { R.shiftT = 5 + Math.random() * 6; bounce(2 + Math.random() * 2); R.swayTarget = (Math.random() - 0.5) * 2; }
    R.sway += ((R.swayTarget || 0) - R.sway) * Math.min(1, dt * 1.5);
    if (S.sleeping && Math.random() < dt * 0.8) { const c = worldToCss(RIG.world[0] * 0.3, RIG.world[1] - 80); spawn('z', c.x, c.y, 10, -30, 2); }
    if (R.mode === 'bath' && Math.random() < dt * 25) spawn('drop', Math.random() * stage.clientWidth, -10, 0, 260 + Math.random() * 80, 2.5);

    // texto
    sayCooldown -= dt;
    if (bubbleT > 0) {
      bubbleT -= dt;
      if (bubbleT <= 0) bubble.hidden = true;
      else { const h = byName.head; apply(h.M, h.pivot[0], h.y + 4, tmp, 0); const c = worldToCss(tmp[0], tmp[1]);
        bubble.style.left = clamp(c.x, 90, stage.clientWidth - 90) + 'px'; bubble.style.top = Math.max(50, c.y) + 'px'; }
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.hidden = true; }

    // necessidades (tempo real) e falas espontâneas
    needT += dt;
    if (needT >= 1) { applyNeeds(needT / 3600); needT = 0; hud(); }
    idleT -= dt;
    if (idleT <= 0) {
      idleT = 20 + Math.random() * 20;
      if (!S.sleeping) {
        if (S.fome < 30) say('hungry'); else if (S.higiene < 30) say('dirty'); else if (S.energia < 25) say('tired');
      }
    }
    saveT += dt; if (saveT > 10) { saveT = 0; save(); }

    writeVertices();
    draw();
    stepParticles(dt);
    raf = requestAnimationFrame(frame);
  }
  let raf = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(); cancelAnimationFrame(raf); raf = 0; } // pausa: zero CPU/GPU em segundo plano
    else if (!raf && RIG) { last = 0; raf = requestAnimationFrame(frame); }
  });
  window.addEventListener('pagehide', save);
  window.addEventListener('resize', () => RIG && layout());

  /* ===================== INÍCIO ===================== */
  async function loadAssets() {
    const rig = ASSETS.rig || await (await fetch(ASSETS.rigUrl)).json();
    const img = new Image();
    // onload (e não img.decode) para funcionar em navegadores Android antigos
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = ASSETS.atlasUrl; });
    return { rig, img };
  }
  function start({ rig, img }) {
    RIG = rig; atlasW = img.width; atlasH = img.height;
    // mapa de transparência para o toque acertar só o desenho (não o retângulo)
    const c = document.createElement('canvas'); c.width = atlasW; c.height = atlasH;
    const c2 = c.getContext('2d', { willReadFrequently: true }); c2.drawImage(img, 0, 0);
    const data = c2.getImageData(0, 0, atlasW, atlasH).data;
    alphaMap = new Uint8Array(atlasW * atlasH);
    for (let i = 0; i < alphaMap.length; i++) alphaMap[i] = data[i * 4 + 3];

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); // pixel art nítida
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    buildMeshes();
    layout();
    hud();
    setMode('room');
    if (tampered) toast('Save inválido — progresso reiniciado.');
    say(S.sleeping ? 'sleep' : 'hello', true);
    raf = requestAnimationFrame(frame);
  }

  function gate(ok) {
    if (S.adult) return ok();
    const g = $('#gate'); g.hidden = false;
    $('#gate-yes').addEventListener('click', () => { S.adult = true; save(); g.hidden = true; ok(); }, { once: true });
    $('#gate-no').addEventListener('click', () => {
      const p = g.querySelector('p'); p.textContent = 'Tudo bem. Até logo!';
      g.querySelectorAll('button').forEach((b) => b.remove());
    }, { once: true });
  }

  loadAssets().then((a) => gate(() => start(a))).catch(() => toast('Erro ao carregar os arquivos do jogo.'));
})();
