/* Moa Adventure — protótipo (namorada virtual / virtual pet)
 * Renderização: WebGL puro, 1 textura (atlas); cada vista é desenhada com 1 draw call.
 * Animação: malhas deformáveis com pontos de ancoragem (estilo Live2D) + física de mola.
 * Vistas: frente (rig por camadas), costas, costas tomando dano, caída e comemorando.
 * Minigames: Corrida (vista de costas) e Chuva de estrelas (vista de frente).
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
  const DEFAULT = { adult: false, fome: 80, higiene: 80, energia: 80, humor: 70, xp: 0, level: 1,
    sleeping: false, fainted: false, bestRun: 0, bestStars: 0, t: 0 };

  function hash(str) { // FNV-1a 32 bits
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  const num = (v, a, b, def) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : def);
  function sanitize(d) {
    const s = Object.assign({}, DEFAULT, { t: Date.now() });
    if (!d || typeof d !== 'object') return s;
    for (const k of NEEDS) s[k] = num(d[k], 0, 100, DEFAULT[k]);
    s.xp = num(d.xp, 0, 1e6, 0);
    s.level = Math.floor(num(d.level, 1, 99, 1));
    s.bestRun = Math.floor(num(d.bestRun, 0, 1e7, 0));
    s.bestStars = Math.floor(num(d.bestStars, 0, 1e7, 0));
    s.adult = d.adult === true;
    s.sleeping = d.sleeping === true;
    s.fainted = d.fainted === true;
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
    let need = D.levelXp * S.level;
    while (S.xp >= need && S.level < 99) {
      S.xp -= need; S.level++; need = D.levelXp * S.level;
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
    glute_l: new Spring(180, 7, 5),
    glute_r: new Spring(180, 7, 5),
    thigh_l: new Spring(210, 9, 4),
    thigh_r: new Spring(210, 9, 4),
    hair: new Spring(45, 4, 6),
    head: new Spring(60, 9, 0.1),   // ângulo (rad) em x
    armL: new Spring(50, 6, 0.12),
    armR: new Spring(50, 6, 0.12),
    body: new Spring(140, 9, 14),    // agachar/pular (y)
  };
  const INERTIA = { chest: 1.0, glute_l: 0.9, glute_r: 0.9, thigh_l: 0.6, thigh_r: 0.6 };

  /* ===================== ESTADO DE ANIMAÇÃO ===================== */
  const R = {
    t: 0, blinkT: 2, blink: 0, blush: 0, headTarget: 0, headHold: 0, sway: 0, swayTarget: 0,
    spam: 0, chew: 0, chewT: 0, happyEyes: 0, shiftT: 5, mode: 'room', view: 'front',
    cam: { s: 1, x: 0, y: 0, lean: 0 }, help: 0, viewT: 0, viewBack: null,
  };
  function bounce(v) { SP.body.kick(0, v * 25); }

  let RIG, VIEWS, byName, verts, vbuf, alphaMap, atlasW, atlasH, extra;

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

  /* ---- malhas de todas as vistas num só buffer; cada vista tem sua faixa de índices ---- */
  function buildMeshes() {
    VIEWS = { front: { parts: RIG.parts } };
    for (const k in RIG.views) VIEWS[k] = RIG.views[k];
    byName = {};
    let nv = 0; const idx = [];
    for (const vn in VIEWS) {
      const view = VIEWS[vn];
      view.name = vn;
      view.parts = view.parts.slice().sort((p, q) => p.z - q.z);
      view.i0 = idx.length;
      for (const p of view.parts) {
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
      view.count = idx.length - view.i0;
    }
    for (const vn in VIEWS) {
      const depth = (p) => (p.parent ? 1 + depth(byName[p.parent]) : 0);
      VIEWS[vn].order = VIEWS[vn].parts.slice().sort((p, q) => depth(p) - depth(q));
    }
    // extras: rubor e sprite dormindo (sempre desenhados; alfa decide se aparecem)
    extra = { blush: nv, sleep: nv + 4, i0: idx.length };
    for (let q = 0; q < 2; q++, nv += 4) idx.push(nv, nv + 1, nv + 2, nv + 1, nv + 3, nv + 2);
    extra.count = idx.length - extra.i0;
    if (nv > 65535) throw new Error('malha grande demais');
    verts = new Float32Array(nv * FLOATS);
    for (const vn in VIEWS) for (const p of VIEWS[vn].parts) {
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
    const st = FLOATS * 4;
    const loc = (n) => gl.getAttribLocation(prog, n);
    gl.enableVertexAttribArray(loc('p')); gl.vertexAttribPointer(loc('p'), 2, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(loc('uv')); gl.vertexAttribPointer(loc('uv'), 2, gl.FLOAT, false, st, 8);
    gl.enableVertexAttribArray(loc('a')); gl.vertexAttribPointer(loc('a'), 1, gl.FLOAT, false, st, 16);
    gl.uniform2f(gl.getUniformLocation(prog, 'world'), RIG.world[0], RIG.world[1]);
    gl.uniform2f(gl.getUniformLocation(prog, 'atlas'), atlasW, atlasH);
  }
  const curView = () => VIEWS[R.view];
  function setView(v) {
    if (!VIEWS[v]) return;
    R.view = v;
    const t = document.querySelector('#actions [data-act=turn]'); if (t) t.classList.toggle('on', v === 'back');
  }
  // troca de vista temporária (ex.: tomar dano), volta sozinha
  function flashView(v, secs) { if (!R.viewBack) R.viewBack = R.view; setView(v); R.viewT = secs; }

  /* ---- poses: calcula a matriz de cada peça (hierarquia pai -> filho) ---- */
  function poseMatrices() {
    const W = RIG.world, view = curView();
    const feetY = W[1] - 12, cx = W[0] / 2, cam = R.cam;
    const squash = SP.body.y / 160; // agachar/esticar a partir dos pés
    const breath = Math.sin(R.t * 1.8);
    const root = local(cx, feetY, cam.lean, cam.s * (1 - squash * 0.4), cam.s * (1 + squash), cam.x, cam.y);
    for (const p of view.order) { // pais antes dos filhos
      const [px, py] = p.pivot;
      let L;
      switch (p.name) {
        case 'chest': L = local(px, py, 0, 1 + breath * 0.008, 1 + breath * 0.012, 0, -breath * 0.5); break; // respiração
        case 'head': L = local(px, py, SP.head.x + Math.sin(R.t * 0.9 + 1) * 0.012 + R.sway * 0.01, 1, 1, 0, -R.chew * 0.6); break;
        case 'arm_l': L = local(px, py, SP.armL.x + Math.sin(R.t * 1.1) * 0.015, 1, 1, 0, 0); break;
        case 'arm_r': L = local(px, py, SP.armR.x - Math.sin(R.t * 1.1 + 0.5) * 0.015, 1, 1, 0, 0); break;
        case 'back': L = local(px, py, R.sway * 0.012, 1 + breath * 0.004, 1 + breath * 0.008, 0, 0); break;
        case 'fallen': L = local(px, py, 0, 1, 1 + Math.sin(R.t * 1.2) * 0.012, 0, 0); break;
        case 'celebrate': L = local(px, py, 0, 1, 1, 0, -Math.abs(Math.sin(R.t * 6)) * 6); break;
        default: L = mat(1, 0, 0, 1, 0, 0);
      }
      const parent = p.parent ? byName[p.parent].M : root;
      p.M = mul(parent, L);
    }
  }

  const tmp = new Float32Array(2);
  function writeVertices() {
    const view = curView();
    for (const p of view.parts) {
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
            if (d < 1) { const f = (1 - d) * (1 - d); x += sp.x * f; if (w.axis !== 'x') y += sp.y * f; }
          }
        }
        apply(M, x, y, verts, o);
      }
    }
    const front = R.view === 'front';
    if (front) { // cabeça: troca UV para olhos fechados
      const head = byName.head, hb = RIG.sprites.head_blink;
      const closed = R.blink > 0 || R.happyEyes > 0;
      const du = closed ? hb.u - head.u : 0, dv = closed ? hb.v - head.v : 0;
      const [gx, gy] = head.grid; let o = head.v0 * FLOATS;
      for (let j = 0; j <= gy; j++) for (let k = 0; k <= gx; k++, o += FLOATS) {
        verts[o + 2] = head.u + du + (k / gx) * head.w; verts[o + 3] = head.v + dv + (j / gy) * head.h;
      }
    }
    // rubor preso à cabeça (só de frente)
    const bl = RIG.sprites.blush;
    quadAt(extra.blush, byName.head.M, bl.x, bl.y, bl.w, bl.h, bl.u, bl.v, front && !S.sleeping ? R.blush : 0);
    // sprite dormindo (respira devagar)
    const sl = RIG.sprites.sleep, W = RIG.world;
    const sy = 1 + Math.sin(R.t * 1.2) * 0.015, x0 = (W[0] - sl.w) / 2, y1 = W[1] - 14;
    quadAt(extra.sleep, local(W[0] / 2, y1, 0, 1, sy, 0, 0), x0, y1 - sl.h, sl.w, sl.h, sl.u, sl.v, S.sleeping ? 1 : 0);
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
    const view = curView();
    if (!S.sleeping) gl.drawElements(gl.TRIANGLES, view.count, gl.UNSIGNED_SHORT, view.i0 * 2);
    gl.drawElements(gl.TRIANGLES, extra.count, gl.UNSIGNED_SHORT, extra.i0 * 2);
  }

  /* ===================== FÍSICA (passo fixo) ===================== */
  const anchors = {}; // posição/velocidade de cada região para inércia
  function physics(dt) {
    R.t += dt;
    poseMatrices();
    for (const p of curView().parts) for (const w of p.warps) {
      if (!w.cx || w.key === 'hair') continue;
      apply(p.M, w.cx, w.cy, tmp, 0);
      const a = anchors[w.key] || (anchors[w.key] = { x: tmp[0], y: tmp[1], vx: 0, vy: 0 });
      const vx = (tmp[0] - a.x) / dt, vy = (tmp[1] - a.y) / dt;
      const ax = (vx - a.vx) / dt, ay = (vy - a.vy) / dt;
      a.x = tmp[0]; a.y = tmp[1]; a.vx = vx; a.vy = vy;
      const k = INERTIA[w.key] || 0;
      SP[w.key].step(dt, clamp(-ax * k, -3000, 3000), clamp(-ay * k, -3000, 3000));
    }
    // cabelo reage ao giro da cabeça, ao balanço e ao movimento lateral (corrida)
    const camVX = (R.cam.x - (R.camPrevX || 0)) / dt; R.camPrevX = R.cam.x;
    SP.hair.step(dt, -SP.head.vx * 60 - R.sway * 20 - clamp(camVX, -400, 400) * 3, 0);
    SP.head.step(dt, SP.head.k * R.headTarget, 0);
    SP.armL.step(dt, 0, 0); SP.armR.step(dt, 0, 0);
    SP.body.step(dt, 0, 0);
  }

  /* ===================== PARTÍCULAS (canvas 2D por cima) ===================== */
  const fx = $('#fx'), ctx = fx.getContext('2d');
  const bg = $('#bg'), bctx = bg.getContext('2d');
  const POOL = Array.from({ length: 96 }, () => ({ on: false }));
  function spawn(kind, x, y, vx, vy, life) {
    const p = POOL.find((q) => !q.on); if (!p) return; // pool cheio: ignora (sem alocar)
    p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.max = life;
  }
  function headPoint() { // ponto acima da cabeça na vista atual (mundo)
    const view = curView();
    if (R.view === 'front') { const h = byName.head; apply(h.M, h.pivot[0], h.y + 4, tmp, 0); }
    else apply(view.parts[0].M, view.head[0], view.head[1], tmp, 0);
    return { x: tmp[0], y: tmp[1] };
  }
  function burst(kind, n, wx, wy) {
    if (!byName) return;
    if (wx === undefined) { const h = headPoint(); wx = h.x; wy = h.y + 6; }
    const c = worldToCss(wx, wy);
    for (let i = 0; i < n; i++) spawn(kind, c.x, c.y, (Math.random() - 0.5) * 120, -60 - Math.random() * 90, 1 + Math.random() * 0.6);
  }
  const GLYPH = { heart: '❤️', anger: '💢', sparkle: '✨', z: '💤', dizzy: '💫', crumb: '' };
  function stepParticles(dt) {
    const dpr = fxScale;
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
  let cssRect = { x: 0, y: 0, w: 1, h: 1 }, fxScale = 1, SW = 1, SH = 1;
  function layout() {
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const [ww, wh] = RIG.world;
    const s = Math.min(sw / ww, sh / wh);
    const w = Math.round(ww * s), h = Math.round(wh * s);
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // limita custo em telas muito densas
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvas.style.left = Math.round((sw - w) / 2) + 'px'; canvas.style.top = (sh - h) + 'px';
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    for (const c of [fx, bg]) {
      c.style.width = sw + 'px'; c.style.height = sh + 'px'; c.style.left = '0'; c.style.top = '0';
      c.width = Math.round(sw * dpr); c.height = Math.round(sh * dpr);
    }
    fxScale = dpr; SW = sw; SH = sh;
    cssRect = { x: (sw - w) / 2, y: sh - h, w, h };
  }
  function worldToCss(x, y) { return { x: cssRect.x + (x / RIG.world[0]) * cssRect.w, y: cssRect.y + (y / RIG.world[1]) * cssRect.h }; }
  function clientToCss(cx, cy) { const r = stage.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; }
  function clientToWorld(cx, cy) {
    const c = clientToCss(cx, cy);
    return { x: ((c.x - cssRect.x) / cssRect.w) * RIG.world[0], y: ((c.y - cssRect.y) / cssRect.h) * RIG.world[1] };
  }

  /* ===================== TOQUE NA PERSONAGEM ===================== */
  function hitTest(wx, wy) {
    const ps = curView().parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      const inv = invert(p.M); apply(inv, wx, wy, tmp, 0);
      const lx = tmp[0] - p.x, ly = tmp[1] - p.y;
      if (lx < 0 || ly < 0 || lx >= p.w || ly >= p.h) continue;
      if (alphaMap[(p.v + (ly | 0)) * atlasW + p.u + (lx | 0)] < 128) continue;
      return { part: p, lx: tmp[0], ly: tmp[1] };
    }
    return null;
  }
  function zoneOf(hit) {
    const p = hit.part, n = p.name, view = curView();
    if (R.view === 'fallen') return 'fallen';
    if (R.view !== 'front') { // vistas de um desenho só: zonas por região
      const z = view.zones && view.zones.head;
      if (z && hit.lx >= z[0] && hit.lx <= z[2] && hit.ly >= z[1] && hit.ly <= z[3]) return 'head';
      for (const w of p.warps) {
        const dx = (hit.lx - w.cx) / w.rx, dy = (hit.ly - w.cy) / w.ry;
        if (dx * dx + dy * dy < 0.8) return w.key === 'hair' ? 'head' : w.key;
      }
      return 'back';
    }
    if (n === 'head' || n === 'hair_back') return 'head';
    if (n === 'arm_l' || n === 'arm_r') return n;
    if (n === 'chest' || n === 'thigh_l' || n === 'thigh_r') return n;
    if (n === 'body') { const t = byName.thigh_l; return t && hit.ly < t.y + 6 ? 'belly' : 'leg'; }
    return null;
  }
  const JIGGLE = { chest: 1, glute_l: 1, glute_r: 1, thigh_l: 1, thigh_r: 1 };

  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (!RIG || !$('#gate').hidden || !$('#panel').hidden) return;
    if (GAME) return GAME.down(e);
    const w = clientToWorld(e.clientX, e.clientY);
    const hit = hitTest(w.x, w.y);
    if (S.sleeping) { if (hit) { say('sleep'); burst('z', 1); } return; }
    if (!hit) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, zone: zoneOf(hit), sx: w.x, sy: w.y, lx: w.x, ly: w.y, dist: 0, moved: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (GAME) return GAME.move && GAME.move(e);
    if (!drag || e.pointerId !== drag.id) return;
    const w = clientToWorld(e.clientX, e.clientY);
    const dx = w.x - drag.lx, dy = w.y - drag.ly, d = Math.hypot(dx, dy);
    drag.lx = w.x; drag.ly = w.y; drag.dist += d;
    if (drag.dist > 3) drag.moved = true;
    const z = drag.zone;
    if (R.mode === 'bath') { // esfregar = espuma + higiene
      S.higiene = clamp(S.higiene + d * 0.08, 0, 100);
      if (Math.random() < 0.5) { const c = worldToCss(w.x, w.y); spawn('bubble', c.x, c.y, (Math.random() - 0.5) * 30, -20, 0.9); }
      if (JIGGLE[z]) SP[z].kick(dx * 4, dy * 4);
      if (S.higiene >= 100 && !R.bathDone) { R.bathDone = true; say('bathDone', true); addXp(5); burst('sparkle', 5); }
      hud();
      return;
    }
    if (JIGGLE[z]) { // segurar e arrastar: a mola segue o dedo (limitada)
      const sp = SP[z];
      sp.tx = clamp((w.x - drag.sx) * 0.5, -sp.max, sp.max);
      sp.ty = clamp((w.y - drag.sy) * 0.5, -sp.max, sp.max);
      if (!drag.reacted && drag.dist > 6) { drag.reacted = true; bodyTouch(z); }
    } else if (z === 'head') { // carinho
      SP.head.kick(dx * 0.01, 0); SP.hair.kick(dx * 3, 0);
      if (drag.dist > 40) { drag.dist = 0; R.happyEyes = 0.8; R.blush = Math.min(1, R.blush + 0.15); mood(1); addXp(1); say('pat'); burst('heart', 1); }
    }
  });
  function endDrag(e) {
    if (GAME) return GAME.up(e);
    if (!drag || e.pointerId !== drag.id) return;
    const z = drag.zone;
    if (JIGGLE[z]) SP[z].tx = null;
    if (!drag.moved && R.mode !== 'bath') tap(z, drag.sx);
    drag = null;
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', (e) => { if (!GAME) endDrag(e); });

  function tap(zone, wx) {
    if (zone === 'fallen') { // ajudar a levantar
      R.help++; burst('heart', 1); SP.body.kick(0, -30);
      if (R.help >= 4) standUp(); else say('helping');
      return;
    }
    if (zone === 'head') {
      const front = R.view === 'front';
      R.headTarget = front ? (wx < byName.head.pivot[0] ? 0.07 : -0.07) : 0; R.headHold = 1.2;
      R.happyEyes = 0.6; R.blush = Math.min(1, R.blush + 0.2); SP.hair.kick(60, 0);
      mood(1); addXp(2); say('pat'); burst('heart', 2); bounce(-2);
    } else if (zone === 'arm_l' || zone === 'arm_r') {
      (zone === 'arm_l' ? SP.armL : SP.armR).kick(zone === 'arm_l' ? 1.2 : -1.2, 0);
      say('wave'); addXp(1); bounce(-3);
    } else if (zone === 'belly') {
      say('tickle'); bounce(-4); R.happyEyes = 0.8; mood(1);
    } else if (zone === 'back') {
      say('back'); bounce(-2);
    } else if (zone === 'leg') {
      say('leg'); SP.body.kick(0, -40);
    } else if (JIGGLE[zone]) {
      SP[zone].kick((Math.random() - 0.5) * 40, 60);
      bodyTouch(zone);
    }
  }
  // Toque no corpo: reação depende da afeição e de insistência (spam)
  function bodyTouch(zone) {
    R.spam += 1;
    R.blush = Math.min(1, R.blush + 0.35);
    const backView = R.view === 'back';
    if (R.spam > 5) {
      say('spam', true); mood(-5); burst('anger', 1); R.headTarget = 0.08; R.headHold = 2; bounce(4);
    } else if (S.level >= D.shyLevel) {
      say(backView ? 'backShy' : 'shy'); mood(1); addXp(1); R.happyEyes = 0.5;
    } else {
      say(backView ? 'backAnnoyed' : 'annoyed'); mood(-2); burst('anger', 1); R.headTarget = 0.08; R.headHold = 1.2;
    }
  }

  /* ===================== DESMAIO (vista caída) ===================== */
  function faint() {
    S.fainted = true; R.help = 0; tray.hidden = true; setRoom('room'); setView('fallen');
    say('faint', true); save();
  }
  function standUp() {
    S.fainted = false; R.help = 0; S.energia = Math.max(S.energia, 15);
    setView('front'); bounce(-8); say('helped', true); addXp(5); save();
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

  function setRoom(m) {
    R.mode = m;
    stage.className = m === 'bath' ? 'bath' : m === 'run' ? 'run' : 'room';
    if (S.sleeping) stage.classList.add('night');
    document.querySelectorAll('#actions button').forEach((b) => b.classList.toggle('on',
      (b.dataset.act === 'bath' && m === 'bath') || (b.dataset.act === 'feed' && !tray.hidden) ||
      (b.dataset.act === 'sleep' && S.sleeping) || (b.dataset.act === 'turn' && R.view === 'back')));
  }
  $('#actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (S.fainted && act !== 'sleep') return toast('Ela desmaiou! Toque nela para ajudar.');
    if (act === 'feed') {
      if (S.sleeping) return toast('Ela está dormindo');
      setView('front'); tray.hidden = !tray.hidden; setRoom(R.mode === 'bath' ? 'room' : R.mode);
    } else if (act === 'bath') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true;
      if (R.mode === 'bath') setRoom('room');
      else { setRoom('bath'); R.bathDone = S.higiene >= 100; say('bathStart', true); }
    } else if (act === 'sleep') {
      tray.hidden = true;
      if (!S.sleeping) { S.sleeping = true; S.fainted = false; say('sleep', true); setRoom('room'); }
      else { S.sleeping = false; setView('front'); say(S.energia < 40 ? 'wakeTired' : 'wake', true); if (S.energia < 40) mood(-3); setRoom('room'); }
      save();
    } else if (act === 'turn') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true;
      setView(R.view === 'back' ? 'front' : 'back'); say(R.view === 'back' ? 'turnBack' : 'turnFront'); bounce(-3);
      setRoom(R.mode);
    } else if (act === 'games') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true; openGamesMenu();
    }
  });

  /* ===================== PAINEL (menu de jogos / resultado) ===================== */
  const panel = $('#panel');
  function showPanel(title, lines, buttons) {
    panel.replaceChildren();
    const box = document.createElement('div');
    const h = document.createElement('h2'); h.textContent = title; box.appendChild(h);
    for (const l of lines) { const p = document.createElement('p'); p.textContent = l; box.appendChild(p); }
    for (const [label, fn, cls] of buttons) {
      const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
      b.addEventListener('click', () => { panel.hidden = true; fn(); }, { once: true });
      box.appendChild(b);
    }
    panel.appendChild(box); panel.hidden = false;
  }
  function openGamesMenu() {
    const cost = D.games.energyCost;
    showPanel('Minigames', [`Cada partida gasta ${cost} de energia.`], [
      [`🏃 Corrida  —  recorde ${S.bestRun}`, () => startGame('run')],
      [`⭐ Chuva de estrelas  —  recorde ${S.bestStars}`, () => startGame('stars')],
      ['Voltar', () => {}, 'ghost'],
    ]);
  }

  /* ===================== MINIGAMES ===================== */
  let GAME = null;
  const ghud = $('#gamehud'), gscore = $('#gscore'), glives = $('#glives');
  const gquit = $('#gquit');
  gquit.addEventListener('pointerdown', (e) => e.stopPropagation()); // não conta como toque no jogo
  gquit.addEventListener('click', () => GAME && GAME.finish(true));
  function startGame(kind) {
    if (S.energia < D.games.minEnergy) { say('tooTired', true); return; }
    if (S.fainted || S.sleeping) return;
    $('#actions').hidden = true; ghud.hidden = false; bubble.hidden = true;
    GAME = kind === 'run' ? runGame() : starsGame();
  }
  function endGame(kind, score) {
    const best = kind === 'run' ? 'bestRun' : 'bestStars';
    const record = score > S[best];
    if (record) S[best] = score;
    const xp = Math.min(D.games.maxXp, Math.floor(score * (kind === 'run' ? 0.08 : 1)));
    S.energia = clamp(S.energia - D.games.energyCost, 0, 100);
    S.fome = clamp(S.fome - D.games.hungerCost, 0, 100);
    mood(score > 0 ? 6 : -2); addXp(xp); save();
    GAME = null; ghud.hidden = true; $('#actions').hidden = false;
    R.cam.s = 1; R.cam.x = 0; R.cam.y = 0; R.cam.lean = 0; bctx.clearRect(0, 0, bg.width, bg.height);
    showPanel(record ? 'Novo recorde! 🎉' : 'Fim de jogo', [`Pontos: ${score}`, `Recorde: ${S[best]}`, `+${xp} de afeição`], [
      ['Jogar de novo', () => { setRoom('room'); startGame(kind); }],
      ['Voltar', () => { setRoom('room'); setView('front'); say(record ? 'cheer' : 'gameOverTalk', true); if (S.energia <= 1) faint(); }, 'ghost'],
    ]);
  }
  function setGameHud(score, lives, max) {
    gscore.textContent = String(score);
    glives.textContent = '❤'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, max - lives));
  }

  /* ---- Corrida: vista de costas, 3 pistas; deslize para os lados para desviar e para cima para pular ---- */
  function runGame() {
    setView('back'); setRoom('run'); say('runStart', true);
    const G = { lane: 0, laneX: 0, items: [], speed: 0.42, dist: 0, score: 0, lives: 3, jumpT: 0, hitT: 0, spawnT: 0.8, over: false, overT: 0, down: null };
    const JUMP = 0.6;
    setGameHud(0, 3, 3);
    function moveLane(d) { if (!G.over) { G.lane = clamp(G.lane + d, -1, 1); SP.glute_l.kick(-d * 50, 0); SP.glute_r.kick(-d * 50, 0); } }
    function jump() { if (!G.over && G.jumpT <= 0) { G.jumpT = JUMP; bounce(4); } }
    const keys = (e) => {
      if (e.key === 'ArrowLeft') moveLane(-1); else if (e.key === 'ArrowRight') moveLane(1);
      else if (e.key === 'ArrowUp' || e.key === ' ') jump();
    };
    window.addEventListener('keydown', keys);
    const proj = (z) => { // perspectiva: z=1 no horizonte, z=0 nos pés dela
      const f = 1 / (1 + Math.max(z, -0.2) * 5), fmin = 1 / 6;
      const yh = SH * 0.3, yp = SH - 10;
      return { f, y: yh + (yp - yh) * (f - fmin) / (1 - fmin) };
    };
    const laneOff = () => cssRect.w * 0.3;
    function drawItem(c, it) {
      const p = proj(it.z), x = SW / 2 + it.lane * laneOff() * p.f;
      c.font = `${Math.round(46 * p.f * fxScale)}px system-ui, sans-serif`;
      c.fillText(it.icon, x * fxScale, (p.y - 18 * p.f) * fxScale);
    }
    return {
      update(dt) {
        if (G.over) { G.overT -= dt; if (G.overT <= 0) this.finish(); return; }
        G.speed = Math.min(1.15, G.speed + dt * 0.012);
        G.dist += G.speed * dt; G.score = Math.floor(G.dist * 100);
        G.spawnT -= dt;
        if (G.spawnT <= 0) {
          G.spawnT = (0.55 + Math.random() * 0.6) / (G.speed * 2.2);
          const r = Math.random();
          const type = r < 0.62 ? 'rock' : r < 0.95 ? 'gem' : 'life';
          G.items.push({ z: 1, lane: (Math.random() * 3 | 0) - 1, type, icon: type === 'rock' ? '🪨' : type === 'gem' ? '💎' : '💗' });
        }
        for (const it of G.items) {
          const prev = it.z; it.z -= G.speed * dt;
          if (prev > 0 && it.z <= 0 && it.lane === G.lane && !it.done) {
            it.done = true;
            if (it.type === 'rock') {
              if (G.jumpT <= 0.08) { // acertou (quase no chão = conta como acerto)
                G.lives--; G.hitT = 0.45; flashView('back_hit', 0.45); say('runHit', true);
                SP.glute_l.kick(0, -80); SP.glute_r.kick(0, -80); bounce(6);
                if (G.lives <= 0) { G.over = true; G.overT = 1.6; R.viewBack = null; setView('fallen'); R.cam.x = 0; R.cam.s = 0.75; say('gameOver', true); }
              }
            } else { it.gone = true; G.dist += it.type === 'gem' ? 0.25 : 0; if (it.type === 'life') G.lives = Math.min(3, G.lives + 1);
              const c = { x: SW / 2 + G.lane * laneOff(), y: SH - 80 }; spawn(it.type === 'gem' ? 'sparkle' : 'heart', c.x, c.y, 0, -80, 0.8); }
          }
        }
        G.items = G.items.filter((it) => it.z > -0.25 && !it.gone);
        // personagem: pista, pulo, corrida (balanço) — a física faz glúteos/coxas/cabelo reagirem
        G.laneX += (G.lane - G.laneX) * Math.min(1, dt * 12);
        if (G.jumpT > 0) G.jumpT -= dt;
        const jumpY = G.jumpT > 0 ? -Math.sin(Math.PI * (1 - G.jumpT / JUMP)) * 70 : 0;
        R.cam.s = 0.5; R.cam.x = (G.laneX * laneOff() / cssRect.w) * RIG.world[0];
        R.cam.y = jumpY - Math.abs(Math.sin(R.t * 11)) * 5 * (G.jumpT > 0 ? 0 : 1);
        R.cam.lean = (G.lane - G.laneX) * 0.12;
        setGameHud(G.score, G.lives, 3);
      },
      drawBack() { // estrada + itens longe (atrás dela)
        const c = bctx, d = fxScale; c.clearRect(0, 0, bg.width, bg.height);
        const yh = SH * 0.3, cx = SW / 2, lo = laneOff();
        c.fillStyle = '#3d2b6b'; c.beginPath();
        c.moveTo((cx - lo * 0.33) * d, yh * d); c.lineTo((cx + lo * 0.33) * d, yh * d);
        c.lineTo((cx + lo * 1.9) * d, SH * d); c.lineTo((cx - lo * 1.9) * d, SH * d); c.fill();
        c.strokeStyle = '#ffffff66'; c.lineWidth = 2 * d;
        for (const s of [-0.5, 0.5]) { c.beginPath(); c.moveTo((cx + s * lo / 6) * d, yh * d); c.lineTo((cx + s * lo * 1.2) * d, SH * d); c.stroke(); }
        c.fillStyle = '#ffffff44'; // faixas que passam (sensação de velocidade)
        for (let i = 0; i < 6; i++) {
          const z = 1 - ((G.dist * 2 + i / 6) % 1), p = proj(z);
          c.fillRect((cx - 2 * p.f) * d, p.y * d, 4 * p.f * d, 14 * p.f * d);
        }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let i = G.items.length - 1; i >= 0; i--) if (G.items[i].z > 0.02) drawItem(c, G.items[i]);
      },
      drawFront() { // itens que já passaram por ela (na frente)
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const it of G.items) if (it.z <= 0.02) drawItem(ctx, it);
      },
      down(e) { G.down = { x: e.clientX, y: e.clientY, id: e.pointerId }; stage.setPointerCapture(e.pointerId); },
      up(e) {
        if (!G.down || e.pointerId !== G.down.id) return;
        const dx = e.clientX - G.down.x, dy = e.clientY - G.down.y; G.down = null;
        if (dy < -30 && Math.abs(dy) > Math.abs(dx)) jump();
        else if (Math.abs(dx) > 30) moveLane(dx > 0 ? 1 : -1);
        else { const c = clientToCss(e.clientX, e.clientY); moveLane(c.x < SW / 2 ? -1 : 1); } // toque: lado da tela
      },
      finish() { window.removeEventListener('keydown', keys); endGame('run', G.score); },
    };
  }

  /* ---- Chuva de estrelas: vista de frente; toque nas estrelas antes de caírem, evite as bombas ---- */
  function starsGame() {
    setView('front'); setRoom('room'); say('starStart', true);
    const G = { items: [], score: 0, misses: 0, maxMiss: 5, combo: 0, spawnT: 0.5, t: 0 };
    setGameHud(0, G.maxMiss, G.maxMiss);
    return {
      update(dt) {
        G.t += dt; G.spawnT -= dt;
        if (G.spawnT <= 0) {
          G.spawnT = Math.max(0.35, 1.0 - G.t * 0.012);
          const bomb = Math.random() < 0.16;
          G.items.push({ x: SW * (0.1 + Math.random() * 0.8), y: -30, vy: Math.min(340, 110 + G.t * 4) * (0.85 + Math.random() * 0.3),
            icon: bomb ? '💣' : '⭐', bomb, rot: Math.random() * 6 });
        }
        for (const it of G.items) {
          it.y += it.vy * dt; it.rot += dt * 2;
          if (it.y > SH + 20 && !it.done) { it.done = true; if (!it.bomb) { G.misses++; G.combo = 0; } }
        }
        G.items = G.items.filter((it) => !it.done && !it.gone);
        setGameHud(G.score, G.maxMiss - G.misses, G.maxMiss);
        if (G.misses >= G.maxMiss) this.finish();
      },
      drawBack() {},
      drawFront() {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${36 * fxScale}px system-ui, sans-serif`;
        for (const it of G.items) {
          ctx.save(); ctx.translate(it.x * fxScale, it.y * fxScale); ctx.rotate(Math.sin(it.rot) * 0.3);
          ctx.fillText(it.icon, 0, 0); ctx.restore();
        }
      },
      down(e) {
        const c = clientToCss(e.clientX, e.clientY);
        let best = null, bd = 40;
        for (const it of G.items) { const d = Math.hypot(it.x - c.x, it.y - c.y); if (d < bd) { bd = d; best = it; } }
        if (!best) return;
        best.gone = true;
        if (best.bomb) {
          G.misses += 2; G.combo = 0; say('annoyed', true); burst('anger', 1); R.headTarget = 0.08; R.headHold = 0.8; bounce(5);
          for (let i = 0; i < 6; i++) spawn('anger', best.x, best.y, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200, 0.5);
        } else {
          G.score++; G.combo++; R.happyEyes = 0.4; SP.chest.kick(0, -25);
          for (let i = 0; i < 4; i++) spawn('sparkle', best.x, best.y, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 0.6);
          if (G.combo % 5 === 0) { flashView('celebrate', 0.8); say('cheer', true); bounce(-8); }
        }
      },
      up() {},
      finish() { endGame('stars', G.score); },
    };
  }

  /* ===================== LOOP ===================== */
  let last = 0, acc = 0, needT = 0, saveT = 0, idleT = 12;
  const STEP = 1 / 120;
  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n++ < 8) { physics(STEP); acc -= STEP; }
    if (n >= 8) acc = 0;

    // vista temporária (dano/comemoração) volta sozinha
    if (R.viewT > 0) { R.viewT -= dt; if (R.viewT <= 0 && R.viewBack) { setView(R.viewBack); R.viewBack = null; } }
    // piscar, rubor, mastigar, voltar a cabeça
    R.blinkT -= dt;
    if (R.blinkT <= 0) { R.blink = 0.12; R.blinkT = 2 + Math.random() * 4; }
    R.blink = Math.max(0, R.blink - dt);
    R.happyEyes = Math.max(0, R.happyEyes - dt);
    R.blush = Math.max(0, R.blush - dt * 0.12);
    R.spam = Math.max(0, R.spam - dt * 0.6);
    if (R.headHold > 0) { R.headHold -= dt; if (R.headHold <= 0) R.headTarget = 0; }
    if (R.chewT > 0) { R.chewT -= dt; R.chew = Math.abs(Math.sin(R.chewT * 18)) * 1.5; } else R.chew = 0;
    // troca o peso de perna de vez em quando (gera balanço natural pela inércia)
    R.shiftT -= dt;
    if (R.shiftT <= 0 && !S.sleeping && !GAME && R.view !== 'fallen') { R.shiftT = 5 + Math.random() * 6; bounce(2 + Math.random() * 2); R.swayTarget = (Math.random() - 0.5) * 2; }
    R.sway += (R.swayTarget - R.sway) * Math.min(1, dt * 1.5);

    ctx.clearRect(0, 0, fx.width, fx.height);
    if (GAME) { GAME.update(dt); if (GAME) GAME.drawBack(); }
    if (S.sleeping && Math.random() < dt * 0.8) { const c = worldToCss(RIG.world[0] * 0.3, RIG.world[1] - 80); spawn('z', c.x, c.y, 10, -30, 2); }
    if (R.view === 'fallen' && Math.random() < dt * 2) { const h = headPoint(); const c = worldToCss(h.x, h.y); spawn('dizzy', c.x + (Math.random() - 0.5) * 40, c.y, (Math.random() - 0.5) * 30, -15, 1); }
    if (R.mode === 'bath' && Math.random() < dt * 25) spawn('drop', Math.random() * SW, -10, 0, 260 + Math.random() * 80, 2.5);

    // texto
    sayCooldown -= dt;
    if (bubbleT > 0) {
      bubbleT -= dt;
      if (bubbleT <= 0) bubble.hidden = true;
      else { const h = headPoint(); const c = worldToCss(h.x, h.y);
        bubble.style.left = clamp(c.x, 90, SW - 90) + 'px'; bubble.style.top = clamp(c.y, 50, SH - 40) + 'px'; }
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.hidden = true; }

    // necessidades (tempo real) e falas espontâneas
    needT += dt;
    if (needT >= 1) {
      applyNeeds(needT / 3600); needT = 0; hud();
      if (!GAME && !S.sleeping && !S.fainted && S.energia <= 1) faint();
    }
    idleT -= dt;
    if (idleT <= 0) {
      idleT = 20 + Math.random() * 20;
      if (!S.sleeping && !GAME && !S.fainted) {
        if (S.fome < 30) say('hungry'); else if (S.higiene < 30) say('dirty'); else if (S.energia < 25) say('tired');
      }
    }
    saveT += dt; if (saveT > 10) { saveT = 0; save(); }

    writeVertices();
    draw();
    if (GAME) GAME.drawFront();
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
    // onload (e não img.decode) para funcionar em navegadores antigos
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
    setView(S.fainted ? 'fallen' : 'front');
    setRoom('room');
    if (tampered) toast('Save inválido — progresso reiniciado.');
    say(S.sleeping ? 'sleep' : S.fainted ? 'faint' : 'hello', true);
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
