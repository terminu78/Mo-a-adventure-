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
    sleeping: false, fainted: false, bestRun: 0, bestStars: 0, bestRhythm: 0, bestTrench: 0, bestHide: 0, bestCouple: 0, karma: 0, sound: true, t: 0,
    clarPts: 0, clarBest: 0, clarWon: false, clarUp: { sponge: 0, gloves: 0, hand: 0 },
    camRescued: false, camFriend: false, camBest: 0,
    lab: { cr: 0, own: [], bat: {}, cells: 0, day: '', earned: 0, trial: {} }, partner: 0, famP: 0, salaToy: false };

  function hash(str) { // FNV-1a 32 bits
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  const num = (v, a, b, def) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : def);
  // Casa Mágica: créditos, robôs compradas, bateria de cada uma, estoque de baterias
  function sanitizeLab(l) {
    const ids = new Set(D.lab.robots.map((r) => r.id));
    const o = { cr: D.lab.startCredits, own: [], bat: {}, cells: 0, day: '', earned: 0, trial: {} };
    if (!l || typeof l !== 'object') return o;
    o.cr = Math.floor(num(l.cr, 0, 1e7, D.lab.startCredits));
    o.own = Array.isArray(l.own) ? [...new Set(l.own.filter((id) => ids.has(id)))] : [];
    for (const id of o.own) o.bat[id] = num(l.bat && l.bat[id], 0, 100, 100);
    o.cells = Math.floor(num(l.cells, 0, 999, 0));
    o.day = typeof l.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.day) ? l.day : '';
    o.earned = Math.floor(num(l.earned, 0, 1e6, 0));
    if (l.trial && typeof l.trial === 'object') for (const id of ids) if (typeof l.trial[id] === 'string' && l.trial[id].length === 10) o.trial[id] = l.trial[id];
    return o;
  }
  function sanitize(d) {
    const s = Object.assign({}, DEFAULT, { t: Date.now() });
    s.clarUp = Object.assign({}, DEFAULT.clarUp); // cópia: compras não mexem no padrão
    s.lab = sanitizeLab(null);
    if (!d || typeof d !== 'object') return s;
    for (const k of NEEDS) s[k] = num(d[k], 0, 100, DEFAULT[k]);
    s.xp = num(d.xp, 0, 1e6, 0);
    s.level = Math.floor(num(d.level, 1, 99, 1));
    s.bestRun = Math.floor(num(d.bestRun, 0, 1e7, 0));
    s.bestStars = Math.floor(num(d.bestStars, 0, 1e7, 0));
    s.bestRhythm = Math.floor(num(d.bestRhythm, 0, 1e7, 0));
    s.bestTrench = Math.floor(num(d.bestTrench, 0, 1e7, 0));
    s.bestHide = Math.floor(num(d.bestHide, 0, 1e7, 0));
    s.bestCouple = Math.floor(num(d.bestCouple, 0, 1e7, 0));
    s.karma = num(d.karma, -100, 100, 0);
    s.clarPts = Math.floor(num(d.clarPts, 0, 1e7, 0));
    s.clarBest = Math.floor(num(d.clarBest, 0, 1e7, 0));
    s.clarWon = d.clarWon === true;
    s.camRescued = d.camRescued === true;
    s.camFriend = s.camRescued && d.camFriend === true; // amiga só depois do resgate
    s.camBest = Math.floor(num(d.camBest, 0, 1e7, 0));
    s.lab = sanitizeLab(d.lab);
    s.partner = Math.floor(num(d.partner, 0, 2, 0));
    s.famP = Math.floor(num(d.famP, 0, 2, 0)); // Fuckable Ass: 0 cilindro, 1 corpo, 2 brinquedo
    s.salaToy = d.salaToy === true;
    const up = d.clarUp && typeof d.clarUp === 'object' ? d.clarUp : {};
    s.clarUp = { sponge: Math.floor(num(up.sponge, 0, 5, 0)), gloves: Math.floor(num(up.gloves, 0, 5, 0)), hand: Math.floor(num(up.hand, 0, 5, 0)) };
    s.sound = d.sound !== false;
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
  // Bondade (+) / maldade (-): ações carinhosas sobem, grosserias descem
  function karma(delta) { S.karma = clamp(S.karma + delta, -100, 100); hud(); }

  /* ===================== HUD / TEXTO ===================== */
  const bars = {};
  const karmaBar = $('#karma span');
  document.querySelectorAll('.bar').forEach((el) => { bars[el.dataset.need] = el.querySelector('span'); });
  function hud() {
    for (const k of NEEDS) {
      const v = S[k], el = bars[k];
      el.style.width = v.toFixed(0) + '%';
      el.className = v < 25 ? 'low' : v < 55 ? 'mid' : '';
    }
    $('#level').textContent = '❤ Nv ' + S.level;
    $('#xp span').style.width = clamp((S.xp / (D.levelXp * S.level)) * 100, 0, 100) + '%';
    const k = karmaBar.style, v = S.karma / 2; // barra cresce a partir do centro
    k.left = (v >= 0 ? 50 : 50 + v) + '%'; k.width = Math.abs(v) + '%';
    karmaBar.className = v >= 0 ? 'good' : 'evil';
  }
  $('#name').textContent = D.name;

  const bubble = $('#bubble');
  let bubbleT = 0, sayCooldown = 0, bubbleHalf = 0, bubbleTall = 0;
  function say(key, force) {
    if (!force && sayCooldown > 0) return;
    const list = D.lines[key];
    if (!list) return;
    bubble.textContent = pick(list); // textContent: nunca interpreta HTML
    bubbleHalf = 0;
    bubble.hidden = false;
    bubbleT = 2.8; sayCooldown = 1.2;
  }
  const toastEl = $('#toast');
  let toastT = 0;
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; toastT = 2.5; }

  /* ===================== SOM (sintetizado com WebAudio: zero arquivos, zero rede) ===================== */
  const SFX = (() => {
    let ac = null, master = null, noise = null, voices = 0;
    const MAX_VOICES = 28; // limite de vozes simultâneas (desempenho)
    function init() { // precisa de um toque do usuário (regra do iOS/Safari)
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ac = new AC();
        master = ac.createGain(); master.gain.value = S.sound ? 0.7 : 0; master.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ac = null; }
    }
    function done() { voices--; }
    function env(g, t, a, peak, dec) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    }
    function tone(type, f0, f1, t, a, dec, vol) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + a + dec);
      env(g, t, a, vol, dec); o.connect(g); g.connect(master);
      voices++; o.onended = done; o.start(t); o.stop(t + a + dec + 0.03);
    }
    function hiss(t, a, dec, vol, ftype, f0, f1, q) {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noise; f.type = ftype; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + a + dec);
      env(g, t, a, vol, dec); s.connect(f); f.connect(g); g.connect(master);
      voices++; s.onended = done; s.start(t, Math.random() * 0.5); s.stop(t + a + dec + 0.03);
    }
    const SOUNDS = {
      tap: (t) => tone('sine', 700, 950, t, 0.005, 0.08, 0.25),
      ui: (t) => tone('triangle', 520, 560, t, 0.005, 0.07, 0.2),
      pat: (t) => { tone('triangle', 660, 660, t, 0.01, 0.15, 0.15); tone('triangle', 880, 880, t + 0.08, 0.01, 0.2, 0.15); },
      coin: (t) => { tone('square', 988, 988, t, 0.005, 0.07, 0.08); tone('square', 1319, 1319, t + 0.07, 0.005, 0.2, 0.08); },
      hit: (t) => { hiss(t, 0.005, 0.25, 0.45, 'lowpass', 1400, 200, 1); tone('sine', 180, 60, t, 0.005, 0.25, 0.45); },
      jump: (t) => tone('square', 300, 720, t, 0.005, 0.16, 0.08),
      eat: (t) => { for (let k = 0; k < 3; k++) hiss(t + k * 0.13, 0.005, 0.05, 0.3, 'bandpass', 2000, 1500, 2); },
      kiss: (t) => { hiss(t, 0.002, 0.07, 0.6, 'highpass', 2500, 3500, 1); tone('sine', 900, 1600, t + 0.02, 0.005, 0.12, 0.12); },
      // suspiro: ruído soprado com "formante" descendo + zumbido baixo (voz sem palavras)
      sigh: (t) => { const p = 0.85 + Math.random() * 0.3;
        hiss(t, 0.22, 0.75, 0.32, 'bandpass', 950 * p, 420 * p, 3); tone('sine', 240 * p, 185 * p, t + 0.05, 0.25, 0.65, 0.05); },
      huh: (t) => { hiss(t, 0.01, 0.16, 0.22, 'bandpass', 650, 1150, 4); tone('triangle', 250, 390, t, 0.01, 0.15, 0.06); },
      boo: (t) => { tone('sawtooth', 160, 90, t, 0.02, 0.5, 0.12); hiss(t, 0.01, 0.4, 0.25, 'lowpass', 800, 300, 1); },
      shot: (t) => hiss(t, 0.001, 0.08, 0.45, 'lowpass', 3200, 700, 1),
      warn: (t) => { tone('square', 440, 440, t, 0.005, 0.1, 0.07); tone('square', 440, 440, t + 0.2, 0.005, 0.1, 0.07); },
      miss: (t) => tone('sawtooth', 200, 120, t, 0.005, 0.14, 0.06),
      slap: (t) => { hiss(t, 0.001, 0.06, 0.7, 'highpass', 1800, 1200, 0.8); hiss(t, 0.001, 0.12, 0.35, 'bandpass', 900, 500, 1.5); tone('sine', 140, 70, t, 0.002, 0.1, 0.35); },
      squeeze: (t) => { tone('sine', 300, 220, t, 0.02, 0.18, 0.12); hiss(t, 0.01, 0.12, 0.12, 'bandpass', 1200, 800, 2); },
      // almofada: baque grave + ar saindo do estofado
      thump: (t) => { tone('sine', 120, 50, t, 0.003, 0.2, 0.55); hiss(t + 0.01, 0.01, 0.22, 0.2, 'lowpass', 900, 300, 1); },
      kick: (t) => tone('sine', 150, 45, t, 0.002, 0.22, 0.7),
      snare: (t) => { hiss(t, 0.002, 0.14, 0.3, 'highpass', 1500, 1500, 0.7); tone('triangle', 220, 180, t, 0.002, 0.08, 0.15); },
      hat: (t) => hiss(t, 0.001, 0.035, 0.14, 'highpass', 7000, 7000, 0.7),
    };
    function play(name, when) {
      if (!running() || !S.sound || voices > MAX_VOICES || !SOUNDS[name]) return;
      SOUNDS[name](when || ac.currentTime);
    }
    function note(freq, t, dur, vol, type) { if (running() && S.sound && voices <= MAX_VOICES) tone(type || 'triangle', freq, freq, t, 0.01, dur, vol); }
    // relógio: o do áudio (preciso para ritmo); sem áudio, o do navegador
    function running() { return !!ac && ac.state === 'running'; }
    function now() { return running() ? ac.currentTime : performance.now() / 1000; }
    // relógio fixo para uma música inteira (não pula se o áudio destravar no meio)
    function clock() { return running() ? () => ac.currentTime : () => performance.now() / 1000; }
    function setOn(v) { if (master) master.gain.value = v ? 0.7 : 0; }
    return { init, play, note, now, setOn, clock, running };
  })();
  // primeiro toque em qualquer lugar destrava o áudio
  document.addEventListener('pointerdown', () => SFX.init(), { passive: true });
  const muteBtn = $('#mute');
  function muteLabel() { muteBtn.textContent = S.sound ? '🔊' : '🔇'; }
  muteBtn.addEventListener('click', () => { S.sound = !S.sound; SFX.setOn(S.sound); muteLabel(); save(); });
  muteLabel();
  // tela cheia (botão no topo); some se o navegador/iframe não permitir
  const fsBtn = $('#fullscreen'), docEl = document.documentElement;
  const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  if (!(docEl.requestFullscreen || docEl.webkitRequestFullscreen) || document.fullscreenEnabled === false) fsBtn.hidden = true;
  fsBtn.addEventListener('click', () => {
    try {
      if (fsOn()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { const r = (docEl.requestFullscreen || docEl.webkitRequestFullscreen).call(docEl); if (r && r.catch) r.catch(() => toast('Tela cheia bloqueada pelo navegador.')); }
    } catch (e) { toast('Tela cheia bloqueada pelo navegador.'); }
  });
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { fsBtn.textContent = fsOn() ? '🗗' : '⛶'; });

  /* ---- música em loop agendada com antecedência (batida exata) + callbacks visuais por batida ---- */
  const CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]]; // Am F C G
  const SONGS = {
    rhythm: { bpm: 112, step(i, t, sd) { // colcheias
      const b = i % 8, ch = CHORDS[(i >> 4) % 4];
      if (b === 0 || b === 4 || b === 5) SFX.play('kick', t);
      if (b === 2 || b === 6) SFX.play('snare', t);
      SFX.play('hat', t);
      if (b % 2 === 0) SFX.note(ch[0] / 2, t, sd * 1.6, 0.12, 'triangle');
      if (b === 0 || b === 3 || b === 6) SFX.note(ch[(i >> 1) % 3] * 2, t, sd * 1.2, 0.05, 'square');
    } },
    lounge: { bpm: 84, step(i, t, sd) {
      const b = i % 8, ch = CHORDS[(i >> 4) % 4];
      if (b === 0 || b === 5) SFX.play('kick', t);
      if (b === 4) SFX.play('snare', t);
      if (b % 2 === 1) SFX.play('hat', t);
      if (b === 0 || b === 3) SFX.note(ch[0] / 2, t, sd * 2.5, 0.13, 'triangle');
      if (b === 0) for (const f of ch) SFX.note(f, t, sd * 7, 0.035, 'sine');
      if (b === 6) SFX.note(ch[2] * 2, t, sd * 1.5, 0.04, 'triangle');
    } },
    soft: { bpm: 60, step(i, t, sd) {
      const ch = CHORDS[(i >> 3) % 4];
      if (i % 8 === 0) for (const f of ch) SFX.note(f / 2, t, sd * 7.5, 0.05, 'sine');
      if (i % 2 === 0) SFX.note(ch[(i >> 1) % 3] * 2, t, sd * 1.8, 0.025, 'sine');
    } },
  };
  function music(name, onStep) {
    const song = SONGS[name], sd = 60 / song.bpm / 2; // duração de uma colcheia
    const audible = SFX.running(), clk = SFX.clock(), t0 = clk() + 0.15, pend = [];
    let i = 0;
    return {
      t0, sd,
      time() { return clk() - t0; },
      tick() {
        const now = clk();
        while (t0 + i * sd < now + 0.2) { const t = t0 + i * sd; if (audible) song.step(i, t, sd); pend.push([t, i]); i++; }
        while (pend.length && pend[0][0] <= now) { const [, k] = pend.shift(); if (onStep) onStep(k); }
      },
    };
  }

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
    constructor(k, c, max) { this.k = k; this.c = c; this.max = max; this.base = max; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.tx = null; this.ty = 0; }
    step(dt, ax, ay) {
      let fx = -this.k * this.x - this.c * this.vx + ax;
      let fy = -this.k * this.y - this.c * this.vy + ay;
      if (this.tx !== null) { fx += 3 * this.k * (this.tx - this.x); fy += 3 * this.k * (this.ty - this.y); } // segurando
      this.vx += fx * dt; this.vy += fy * dt;
      if (this.max > this.base) this.max = Math.max(this.base, this.max - this.base * 1.6 * dt); // folga extra volta aos poucos
      this.x = clamp(this.x + this.vx * dt, -this.max, this.max);
      this.y = clamp(this.y + this.vy * dt, -this.max, this.max);
    }
    kick(vx, vy) { this.vx += vx; this.vy += vy; }
    boost(f) { this.max = Math.max(this.max, this.base * f); }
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
    cam: { s: 1, x: 0, y: 0, lean: 0, fx: 1 }, mouth: 0, crawlPh: 0, crawlAmt: 0, help: 0, viewT: 0, viewBack: null,
    // Sala (sentada no sofá): lift 0 = sentada, 1 = levantada; hip/lean/sx = rebolado
    sala: { lift: 0, vy: 0, held: false, auto: -1, autoT: 0, hip: 0, lean: 0, sx: 0, squash: 0, legT: 0 },
    // Clarise: scrub = esfregar (fase), sx/dy = deslocamento, squash = apertada (encoxada), wave = aceno
    ck: { scrub: 0, wash: 0, sx: 0, dy: 0, squash: 0, wave: 1 },
    cm: { pull: 0, ang: 0, circ: 0, push: 0, sx: 0, dy: 0, squash: 0, shake: 0, out: 0 },
  };
  function bounce(v) { SP.body.kick(0, v * 25); }

  let ATLAS_IMG = null, RIG, VIEWS, byName, verts, vbuf, alphaMap, atlasW, atlasH, extra;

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
    const root = local(cx, feetY, cam.lean, cam.s * (1 - squash * 0.4) * cam.fx, cam.s * (1 + squash), cam.x, cam.y);
    const ph = R.crawlPh, amt = R.crawlAmt, sw = Math.sin(ph); // marcha ao rastejar
    const SA = R.sala, K = R.ck, M = R.cm;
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
        case 'sleep_b1': case 'sleep_b2': case 'sleep_b3': L = local(px, py, 0, 1 + breath * 0.004, 1 + Math.sin(R.t * 1.2) * 0.012, 0, 0); break;
        case 'celebrate': L = local(px, py, 0, 1, 1, 0, -Math.abs(Math.sin(R.t * 6)) * 6); break;
        // rastejando (articulada): braço da frente com perna de trás, e vice-versa
        case 'c_torso': L = local(px, py, Math.sin(ph * 2) * 0.02 * amt, 1, 1 + breath * 0.01, 0, -Math.abs(sw) * 2.5 * amt); break;
        case 'c_armF': L = local(px, py, sw * 0.2 * amt, 1, 1, 0, 0); break;
        case 'c_armB': L = local(px, py, -sw * 0.2 * amt, 1, 1, 0, 0); break;
        case 'c_legF': L = local(px, py, -sw * 0.12 * amt, 1, 1, 0, 0); break;
        case 'c_legB': L = local(px, py, sw * 0.12 * amt, 1, 1, 0, 0); break;
        // sentada (Sala): o tronco sobe ao levantar; coxas giram para baixo e canelas ficam na vertical
        case 's_torso': L = local(px, py, SA.lean, 1, 1 + breath * 0.01, SA.sx, -SA.lift * 34); break;
        case 's_thighF': L = local(px, py, SA.lift * 0.6 + SA.hip, 1, 1, 0, 0); break;
        // perna esquerda dela (de trás): ao subir, fecha para perto da outra (sem vão entre as pernas)
        case 's_thighB': L = local(px, py, SA.lift * 0.95 + SA.hip, 1, 1, -SA.lift * 20, -SA.lift * 3); break;
        case 's_legF': L = local(px, py, -SA.lift * 0.6 - SA.hip - SA.lean + Math.sin(SA.legT) * 0.08, 1, 1, 0, 0); break;
        case 's_legB': L = local(px, py, -SA.lift * 0.95 - SA.hip - SA.lean - Math.sin(SA.legT + 1) * 0.06, 1, 1, 0, 0); break;
        case 's_head': L = local(px, py, SP.head.x - SA.lean * 0.6 + Math.sin(R.t * 0.9) * 0.02, 1, 1, 0, 0); break;
        case 's_armF': L = local(px, py, Math.sin(R.t * 1.1) * 0.02 - SA.lift * 0.25, 1, 1, 0, 0); break;
        case 's_armB': L = local(px, py, -Math.sin(R.t * 1.1) * 0.02 - SA.lift * 0.2, 1, 1, 0, 0); break;
        case 'c_head': L = local(px, py, SP.head.x + Math.sin(ph * 2 + 1) * 0.04 * amt + Math.sin(R.t * 0.9) * 0.02, 1, 1, 0, 0); break;
        // Clarise na pia (desenho inteiro): só o quadril mexe (esfregando, empurrada, quicando)
        case 'clarise': L = local(px, py, Math.sin(K.scrub) * 0.006 * K.wash, 1 + K.squash * 0.025, 1 - K.squash * 0.035 + breath * 0.004, K.sx, K.dy); break;
        // Clarise em pé (peças): acena, rebola de leve
        case 'k_hip': L = local(px, py, Math.sin(R.t * 1.3) * 0.02, 1, 1 + breath * 0.006, Math.sin(R.t * 1.3) * 1.5, 0); break;
        case 'k_torso': L = local(px, py, -Math.sin(R.t * 1.3) * 0.02, 1, 1 + breath * 0.01, 0, 0); break;
        case 'k_head': L = local(px, py, SP.head.x + Math.sin(R.t * 0.9) * 0.03, 1, 1, 0, 0); break;
        case 'k_armL': L = local(px, py, Math.sin(R.t * 7) * 0.12 * K.wave, 1, 1, 0, 0); break;
        case 'k_armR': L = local(px, py, Math.sin(R.t * 1.3) * 0.03, 1, 1, 0, 0); break;
        // Camila (mina/cortina): giro do quadril, puxão para fora, encoxada (achata) e tremor
        case 'camila_mina': case 'camila_cortina': {
          const cx2 = Math.cos(M.ang) * 4 * M.circ, cy2 = Math.sin(M.ang) * 3 * M.circ;
          const sh = M.shake > 0 ? Math.sin(R.t * 40) * 1.2 * Math.min(1, M.shake) : 0;
          L = local(px, py, Math.sin(M.ang) * 0.02 * M.circ, 1 + M.squash * 0.03, 1 - M.squash * 0.04 + breath * 0.004,
            M.sx + cx2 + sh + M.pull * 3 + M.out * 40, M.dy + cy2 + M.pull * 5 + M.out * 30); break;
        }
        case 'm_hip': L = local(px, py, Math.sin(R.t * 1.2) * 0.02, 1, 1 + breath * 0.006, Math.sin(R.t * 1.2) * 1.2, 0); break;
        case 'm_torso': L = local(px, py, -Math.sin(R.t * 1.2) * 0.015, 1, 1 + breath * 0.01, 0, 0); break;
        case 'm_head': L = local(px, py, SP.head.x + Math.sin(R.t * 0.8) * 0.03, 1, 1, 0, 0); break;
        case 'm_armL': L = local(px, py, Math.sin(R.t * 1.2 + 1) * 0.04, 1, 1, 0, 0); break;
        case 'm_armR': L = local(px, py, -Math.sin(R.t * 1.2) * 0.04, 1, 1, 0, 0); break;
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
    const sl = RIG.sprites.sleep, W = RIG.world, sleepBack = R.view.startsWith('sleep_b');
    const sy = 1 + Math.sin(R.t * 1.2) * 0.015, x0 = (W[0] - sl.w) / 2, y1 = W[1] - 14;
    quadAt(extra.sleep, local(W[0] / 2, y1, 0, 1, sy, 0, 0), x0, y1 - sl.h, sl.w, sl.h, sl.u, sl.v, S.sleeping && !sleepBack ? 1 : 0);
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
    if (!S.sleeping || R.view.startsWith('sleep_b')) gl.drawElements(gl.TRIANGLES, view.count, gl.UNSIGNED_SHORT, view.i0 * 2);
    gl.drawElements(gl.TRIANGLES, extra.count, gl.UNSIGNED_SHORT, extra.i0 * 2);
  }

  /* ===================== FÍSICA (passo fixo) ===================== */
  const anchors = {}; // posição/velocidade de cada região para inércia
  function physics(dt) {
    R.t += dt;
    chargeStep();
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
  const pback = $('#pback'), pctx = pback.getContext('2d'); // atrás dela: cilindro do parceiro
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
  const GLYPH = { plate: '🍽️', coin: '🪙', bubble: '🫧', steam: '💨', kiss: '💋', ghost: '👻', note: '🎵', heart: '❤️', anger: '💢', sparkle: '✨', z: '💤', dizzy: '💫', hand: '✋', pow: '💥', crumb: '' };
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
    for (const c of [fx, bg, pback]) {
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

  /* ---- boca aberta (comer): desenhada por cima do sorriso, presa à cabeça ---- */
  function drawMouth() {
    if (R.mouth < 0.04 || R.view !== 'front' || S.sleeping) return;
    const m = RIG.anchors.mouth, H = byName.head.M;
    apply(H, m[0] + 2.5, m[1] - 1, tmp, 0); const cx = tmp[0], cy = tmp[1];
    apply(H, m[0] + 8, m[1] + 1.3, tmp, 0); const ang = Math.atan2(tmp[1] - cy, tmp[0] - cx); // inclinação do sorriso
    const c = worldToCss(cx, cy), k = (cssRect.w / RIG.world[0]) * fxScale, o = R.mouth;
    ctx.save(); ctx.translate(c.x * fxScale, c.y * fxScale); ctx.rotate(ang); ctx.scale(k, k);
    ctx.fillStyle = '#fec3cb'; ctx.fillRect(-8, -2.2, 16, 4.4); // cobre o sorriso fechado
    ctx.rotate(-ang * 0.6);
    const rx = 4.2 + 1.2 * o, ry = 0.8 + 3.6 * o;
    ctx.fillStyle = '#1a0612'; ctx.beginPath(); ctx.ellipse(0, ry * 0.25, rx + 0.7, ry + 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b0f2c'; ctx.beginPath(); ctx.ellipse(0, ry * 0.25, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    if (o > 0.35) { ctx.fillStyle = '#ff7f9e'; ctx.beginPath(); ctx.ellipse(0, ry * 0.75, rx * 0.65, ry * 0.45, 0, 0, Math.PI * 2); ctx.fill(); }
    if (o > 0.5) { ctx.fillStyle = '#fff'; ctx.fillRect(-rx * 0.55, -ry * 0.62, rx * 1.1, 0.9); }
    ctx.restore();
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
    if (/^[cs]_(head|hair)/.test(n)) return 'head';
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

  /* ---- zoom da tela principal: roda do mouse, pinça (2 dedos) e botões ＋ － ⟲ ---- */
  const HZ = { k: 1, x: 0, y: 0 }, zoombox = $('#zoombox');
  function zoomAt(k, px, py) { // px,py: ponto da tela em unidades do mundo (sem câmera); fica parado
    const W = RIG.world, cx = W[0] / 2, fy = W[1] - 12, nk = clamp(k, 1, 3);
    const wx = cx + (px - cx - HZ.x) / HZ.k, wy = fy + (py - fy - HZ.y) / HZ.k;
    HZ.x = px - cx - (wx - cx) * nk; HZ.y = py - fy - (wy - fy) * nk; HZ.k = nk;
    if (nk === 1) { HZ.x = 0; HZ.y = 0; }
    const mx = W[0] * (nk - 1) * 0.7, my = W[1] * (nk - 1); // não deixa ela sumir da tela
    HZ.x = clamp(HZ.x, -mx, mx); HZ.y = clamp(HZ.y, -my * 0.2, my);
  }
  const homeZoomOn = () => !GAME && !(LAB && LAB.active) && RIG;
  zoombox.addEventListener('pointerdown', (e) => e.stopPropagation());
  zoombox.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !homeZoomOn()) return;
    const h = headPoint(); // já com a câmera: aproxima entre o rosto e o peito
    const sx = h.x, sy = h.y + 45 * R.cam.s;
    if (b.dataset.z === 'in') zoomAt(HZ.k * 1.35, sx, sy);
    else if (b.dataset.z === 'out') zoomAt(HZ.k / 1.35, sx, sy);
    else zoomAt(1, 0, 0);
    SFX.play('ui');
  });
  stage.addEventListener('wheel', (e) => {
    if (!homeZoomOn() || !$('#panel').hidden || !$('#map').hidden) return;
    e.preventDefault(); const w = clientToWorld(e.clientX, e.clientY);
    zoomAt(HZ.k * Math.exp(-e.deltaY * 0.0015), w.x, w.y);
  }, { passive: false });
  const ztouch = new Map(); let zpinch = null;
  function zpInfo() { const [a, b] = [...ztouch.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !homeZoomOn()) return;
    ztouch.set(e.pointerId, clientToWorld(e.clientX, e.clientY));
    if (ztouch.size === 2) { drag = null; zpinch = Object.assign(zpInfo(), { k: HZ.k }); }
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!ztouch.has(e.pointerId)) return;
    ztouch.set(e.pointerId, clientToWorld(e.clientX, e.clientY));
    if (zpinch && ztouch.size === 2) {
      const p = zpInfo(); HZ.x += p.x - zpinch.x; HZ.y += p.y - zpinch.y; zpinch.x = p.x; zpinch.y = p.y;
      zoomAt(zpinch.k * (p.d / zpinch.d), p.x, p.y); e.stopImmediatePropagation();
    }
  }, true);
  const zEnd = (e) => { ztouch.delete(e.pointerId); if (ztouch.size < 2) zpinch = null; };
  stage.addEventListener('pointerup', zEnd, true); stage.addEventListener('pointercancel', zEnd, true);

  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (!RIG || !$('#gate').hidden || !$('#panel').hidden || !$('#map').hidden) return;
    if (GAME) return GAME.down(e);
    if (zpinch) return;
    const w = clientToWorld(e.clientX, e.clientY);
    const hit = hitTest(w.x, w.y);
    if (S.sleeping) { if (hit) { say('sleep'); burst('z', 1); } return; }
    if (!hit) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, zone: zoneOf(hit), sx: w.x, sy: w.y, lx: w.x, ly: w.y, dist: 0, moved: false, t0: performance.now(), cx: e.clientX, cy: e.clientY };
  });
  stage.addEventListener('pointermove', (e) => {
    if (GAME) return GAME.move && GAME.move(e);
    if (!drag || e.pointerId !== drag.id) return;
    const w = clientToWorld(e.clientX, e.clientY);
    const dx = w.x - drag.lx, dy = w.y - drag.ly, d = Math.hypot(dx, dy);
    drag.lx = w.x; drag.ly = w.y; drag.dist += d;
    if (drag.dist > 3 && !drag.moved) { drag.moved = true; if (JIGGLE[drag.zone]) SP[drag.zone].max = SP[drag.zone].base; }
    const z = drag.zone;
    if (R.mode === 'sala' && R.view === 'sit' && drag.moved) { // arrastar para cima = levantar ela do sofá
      const SA = R.sala;
      if (!SA.held) { SA.held = true; SA.auto = -1; salaLabel(); say(S.level >= D.shyLevel ? 'salaLift' : 'salaAnnoyed'); }
      const nl = clamp((drag.sy - w.y) / 40, 0, 1), tNow = performance.now();
      const vDown = (SA.lift - nl) / Math.max(0.008, (tNow - (SA.heldT || tNow)) / 1000); // descendo rápido = quica no sofá
      if (nl <= 0.02 && SA.lift > 0.02 && vDown > 0.8) {
        salaImpact(Math.min(vDown * 0.8, 5));
        if (Math.random() < 0.3) { if (S.level >= D.shyLevel) say('salaDrop'); else say('salaAnnoyed'); }
      }
      SA.heldT = tNow; SA.lift = nl; SA.vy = 0;
      return;
    }
    if (R.mode === 'bath') { // esfregar = espuma + higiene
      S.higiene = clamp(S.higiene + d * 0.08, 0, 100);
      if (Math.random() < 0.5) { const c = worldToCss(w.x, w.y); spawn('bubble', c.x, c.y, (Math.random() - 0.5) * 30, -20, 0.9); }
      if (JIGGLE[z]) SP[z].kick(dx * 4, dy * 4);
      if (S.higiene >= 100 && !R.bathDone) { R.bathDone = true; say('bathDone', true); addXp(5); karma(2); SFX.play('coin'); burst('sparkle', 5); }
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
      if (drag.dist > 40) { drag.dist = 0; R.happyEyes = 0.8; R.blush = Math.min(1, R.blush + 0.15); mood(1); addXp(1); karma(0.5); say('pat'); burst('heart', 1); SFX.play('pat'); }
    }
  });
  function endDrag(e) {
    if (GAME) return GAME.up(e);
    if (!drag || e.pointerId !== drag.id) return;
    const z = drag.zone;
    if (JIGGLE[z]) SP[z].tx = null;
    if (R.sala.held) { R.sala.held = false; R.sala.vy = 0; } // solta: ela cai sentada
    if (!drag.moved && R.mode !== 'bath') {
      if (JIGGLE[z]) slap(z, holdPower());
      else tap(z, drag.sx);
    }
    drag = null;
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', (e) => { if (!GAME) endDrag(e); else if (GAME.cancel) GAME.cancel(e); });

  function tap(zone, wx) {
    if (zone === 'fallen') { // ajudar a levantar
      R.help++; burst('heart', 1); SP.body.kick(0, -30); SFX.play('tap');
      if (R.help >= 4) standUp(); else say('helping');
      return;
    }
    if (zone === 'head') {
      const front = R.view === 'front';
      R.headTarget = front ? (wx < byName.head.pivot[0] ? 0.07 : -0.07) : 0; R.headHold = 1.2;
      R.happyEyes = 0.6; R.blush = Math.min(1, R.blush + 0.2); SP.hair.kick(60, 0);
      mood(1); addXp(2); karma(0.5); say('pat'); burst('heart', 2); bounce(-2); SFX.play('pat');
    } else if (zone === 'arm_l' || zone === 'arm_r') {
      (zone === 'arm_l' ? SP.armL : SP.armR).kick(zone === 'arm_l' ? 1.2 : -1.2, 0);
      say('wave'); addXp(1); bounce(-3); SFX.play('tap');
    } else if (zone === 'belly') {
      say('tickle'); bounce(-4); R.happyEyes = 0.8; mood(1); SFX.play('huh');
    } else if (zone === 'back') {
      say('back'); bounce(-2);
    } else if (zone === 'leg') {
      say('leg'); SP.body.kick(0, -40);
    } else if (JIGGLE[zone]) {
      SP[zone].kick((Math.random() - 0.5) * 40, 60);
      bodyTouch(zone);
    }
  }
  // segurar parado = carregar força (0.15 toque rápido ... 1 depois de ~0.9 s)
  const HOLD_FULL = 0.9;
  function holdPower() { return drag ? clamp((performance.now() - drag.t0) / 1000 / HOLD_FULL, 0.15, 1) : 0.15; }
  function charging() { return drag && !drag.moved && JIGGLE[drag.zone] && R.mode !== 'bath' && !GAME; }
  // enquanto carrega: a região afunda sob o dedo (deformação cresce com o tempo)
  function chargeStep() {
    if (!charging()) return;
    const f = holdPower(), sp = SP[drag.zone];
    sp.boost(1 + f * 1.4); sp.tx = 0; sp.ty = f * sp.max * 0.55;
  }
  function drawCharge() {
    if (!charging()) return;
    const f = holdPower(); if (f <= 0.2) return;
    const c = clientToCss(drag.cx, drag.cy), d = fxScale;
    ctx.globalAlpha = 0.85; ctx.lineWidth = 4 * d; ctx.strokeStyle = f >= 1 ? '#ff4d6d' : '#ffd0e6';
    ctx.beginPath(); ctx.arc(c.x * d, c.y * d, 26 * d, -Math.PI / 2, -Math.PI / 2 + f * 6.283); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // tapa (glúteos, de costas) / apertão (seios, de frente): mais tempo segurando = mais forte
  function slapFx(zone, f, wx, wy) {
    const sp = SP[zone], isSlap = zone.startsWith('glute') || zone.startsWith('thigh');
    sp.tx = null; sp.boost(1 + f * 2.2);
    sp.kick((Math.random() - 0.5) * 80 * f, (isSlap ? 120 : 80) + 320 * f);
    if (zone === 'glute_l' && SP.glute_r) SP.glute_r.kick(0, 90 * f); // a outra banda balança junto
    if (zone === 'glute_r') SP.glute_l.kick(0, 90 * f);
    bounce(-2 - 4 * f);
    const c = worldToCss(wx, wy);
    if (isSlap) { SFX.play('slap'); spawn('hand', c.x, c.y, 0, -40, 0.6); if (f > 0.7) spawn('pow', c.x + 14, c.y - 10, 30, -50, 0.7); }
    else SFX.play('squeeze');
    return isSlap;
  }
  function slap(zone, f) {
    const isSlap = slapFx(zone, f, drag ? drag.sx : RIG.world[0] / 2, drag ? drag.sy : RIG.world[1] / 2);
    R.spam += f; // tapa forte conta mais como insistência
    R.blush = Math.min(1, R.blush + 0.3 + f * 0.4);
    if (R.spam > 5) return bodyTouch(zone);
    if (S.level >= D.shyLevel) {
      say(isSlap ? (f > 0.7 ? 'slapHard' : 'slapLike') : (f > 0.7 ? 'squeezeHard' : 'shy'), true);
      mood(1); addXp(1); R.happyEyes = 0.5; SFX.play(f > 0.7 ? 'huh' : 'sigh');
    } else {
      say(isSlap ? 'slapAnnoyed' : 'annoyed', true); mood(-2 - f * 2); karma(-2); SFX.play('huh'); burst('anger', 1);
      R.headTarget = 0.08; R.headHold = 1.2;
    }
  }
  // Toque no corpo: reação depende da afeição e de insistência (spam)
  function bodyTouch(zone) {
    R.spam += 1;
    R.blush = Math.min(1, R.blush + 0.35);
    const backView = R.view === 'back';
    if (R.spam > 5) {
      say('spam', true); mood(-5); karma(-3); SFX.play('huh'); burst('anger', 1); R.headTarget = 0.08; R.headHold = 2; bounce(4);
    } else if (S.level >= D.shyLevel) {
      say(backView ? 'backShy' : 'shy'); mood(1); addXp(1); R.happyEyes = 0.5; SFX.play('sigh');
    } else {
      say(backView ? 'backAnnoyed' : 'annoyed'); mood(-2); karma(-1); SFX.play('huh'); burst('anger', 1); R.headTarget = 0.08; R.headHold = 1.2;
    }
  }

  /* ===================== SALA (sentada no sofá) ===================== */
  // modos automáticos liberados pelo nível de amor (D.sala)
  const salaBar = $('#salabar'), salaBtn = $('#salaAuto');
  function salaModes() { return D.sala.modes.filter((m) => S.level >= m.level); }
  function salaLabel() {
    const m = D.sala.modes[R.sala.auto];
    salaBtn.textContent = m ? `⏸ ${m.name}` : '▶ Automático';
    salaBtn.classList.toggle('on', !!m);
  }
  salaBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  salaBtn.addEventListener('click', () => {
    const open = salaModes();
    if (!open.length) return toast(`Nv ${D.sala.modes[0].level}: ela senta sozinha`);
    const idx = open.indexOf(D.sala.modes[R.sala.auto]);
    const nx = open[idx + 1]; // percorre os modos liberados e depois desliga
    R.sala.auto = nx ? D.sala.modes.indexOf(nx) : -1; R.sala.autoT = 0.3;
    if (nx) say('sala_' + nx.id, true);
    salaLabel(); SFX.play('ui');
  });
  const salaToyBtn = $('#salaToy');
  function salaToyLabel() { salaToyBtn.textContent = S.salaToy ? '🩷 Brinquedo ✓' : '🩷 Brinquedo'; salaToyBtn.classList.toggle('on', S.salaToy); }
  salaToyLabel();
  salaToyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  salaToyBtn.addEventListener('click', () => {
    if (S.level < D.fam.level) return toast(`Nv ${D.fam.level}: brinquedo no sofá`);
    S.salaToy = !S.salaToy; salaToyLabel(); SFX.play('ui'); save();
    if (S.salaToy) say('salaToyOn', true);
  });
  function enterSala() {
    tray.hidden = true; R.sala.lift = 0; R.sala.vy = 0; R.sala.auto = -1; salaLabel();
    setView('sit'); setRoom('sala'); say('salaStart', true);
  }
  function exitSala() {
    if (R.mode !== 'sala') return;
    R.sala.auto = -1; R.sala.held = false; R.sala.lift = 0; R.sala.hip = R.sala.lean = R.sala.sx = 0;
    setView('front'); setRoom('room'); bctx.clearRect(0, 0, bg.width, bg.height);
  }
  // impacto no sofá: força pela velocidade da queda
  function salaImpact(v) {
    const f = clamp(v / 4, 0.1, 1), SA = R.sala;
    SP.glute_l.boost(1 + f * 2.4); SP.glute_l.kick((Math.random() - 0.5) * 60 * f, 180 + 340 * f);
    SP.chest.kick(0, 60 + 160 * f); SP.hair.kick((Math.random() - 0.5) * 160 * f, 0);
    SA.squash = f; bounce(1 + f * 3); SFX.play('thump');
    if (S.salaToy && S.level >= D.fam.level) { // sentou no brinquedo: reage mais
      R.blush = Math.min(1, R.blush + 0.25); R.happyEyes = 0.5;
      if (Math.random() < 0.5) SFX.play('sigh');
      if (Math.random() < 0.25) say('salaToy', true);
    }
    if (f > 0.55 && Math.random() < 0.5) SFX.play('sigh');
    R.blush = Math.min(1, R.blush + 0.1 + f * 0.2);
  }
  function salaStep(dt) {
    const SA = R.sala;
    SA.squash = Math.max(0, SA.squash - dt * 3);
    SA.legT += dt * 2.2;
    const m = D.sala.modes[SA.auto];
    if (m && S.level < m.level) SA.auto = -1; // segurança: modo bloqueado não roda
    let hipT = 0, leanT = 0, sxT = 0;
    if (m && !SA.held) {
      SA.autoT -= dt;
      if (SA.autoT <= 0 && SA.lift <= 0) { SA.autoT = m.period; SA.vy = Math.sqrt(2 * 9 * m.height); } // sobe e cai
      if (m.sway) { const k = Math.sin(R.t * Math.PI * 2 / m.period); hipT = k * 0.07 * m.sway; leanT = k * 0.05 * m.sway; sxT = k * 4 * m.sway; }
      R.blush = Math.max(R.blush, 0.3 + m.level * 0.08);
    }
    SA.hip += (hipT - SA.hip) * Math.min(1, dt * 8); SA.lean += (leanT - SA.lean) * Math.min(1, dt * 8); SA.sx += (sxT - SA.sx) * Math.min(1, dt * 8);
    if (!SA.held) {
      SA.vy -= 9 * dt; SA.lift += SA.vy * dt;
      if (SA.lift <= 0) {
        SA.lift = 0;
        if (SA.vy < -0.6) {
          salaImpact(-SA.vy);
          if (!m) { // queda feita por você: ela reage
            if (S.level >= D.shyLevel) { say('salaDrop'); mood(1); addXp(1); }
            else { say('salaAnnoyed'); mood(-1); if (Math.random() < 0.4) karma(-1); }
          }
        }
        SA.vy = 0;
      }
    }
  }
  // ponto do mundo -> tela, levando em conta zoom/posição da câmera
  function camPt(wx, wy) {
    const W = RIG.world, cx = W[0] / 2, fy = W[1] - 12, c = R.cam;
    return worldToCss(cx + (wx - cx) * c.s * c.fx + c.x, fy + (wy - fy) * c.s + c.y);
  }
  // sofá desenhado em pixel (atrás da personagem); seatY = altura do assento no mundo
  function drawSofa(x0, x1, seatY, squash) {
    const c = bctx, d = fxScale, k = (cssRect.w / RIG.world[0]) * R.cam.s;
    const a = camPt(x0, seatY), b = camPt(x1, seatY), sq = squash * 5 * k;
    const R_ = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x * d), Math.round(y * d), Math.round(w * d), Math.round(h * d)); };
    const w = b.x - a.x, y = a.y;
    R_(a.x - 6 * k, y - 78 * k, w + 12 * k, 82 * k, '#000');           // contorno
    R_(a.x - 3 * k, y - 75 * k, w + 6 * k, 70 * k, '#7a2f5c');           // encosto
    R_(a.x, y - 70 * k, w, 6 * k, '#94407a');                              // brilho do encosto
    R_(a.x - 20 * k, y - 40 * k, 22 * k, 70 * k, '#000'); R_(b.x - 2 * k, y - 40 * k, 22 * k, 70 * k, '#000'); // braços
    R_(a.x - 17 * k, y - 37 * k, 16 * k, 64 * k, '#6a2850'); R_(b.x + 1 * k, y - 37 * k, 16 * k, 64 * k, '#6a2850');
    R_(a.x - 3 * k, y - 4 * k + sq, w + 6 * k, 34 * k - sq, '#000');      // assento (afunda no impacto)
    R_(a.x, y - 1 * k + sq, w, 18 * k - sq, '#a3477f');
    R_(a.x, y + 17 * k, w, 10 * k, '#5a2244');
    R_(a.x + 8 * k, y + 27 * k, 8 * k, 8 * k, '#2a1020'); R_(b.x - 16 * k, y + 27 * k, 8 * k, 8 * k, '#2a1020'); // pés
  }
  let salaSeat = 0;
  function drawSala() {
    bctx.clearRect(0, 0, bg.width, bg.height);
    if (!salaSeat) { // assento na base do glúteo (centro da deformação + raio)
      const t = curView().parts.find((p) => p.name === 's_thighF'), w = t && t.warps.find((x) => x.key === 'glute_l');
      salaSeat = w ? w.cy + w.ry * 0.75 : RIG.world[1] * 0.75;
    }
    drawSofa(10, RIG.world[0] - 10, salaSeat, R.sala.squash);
    if (S.salaToy && S.level >= D.fam.level && TOY.complete && TOY.naturalWidth) { // em pé no assento, embaixo dela (atrás do corpo)
      const t = curView().parts.find((p) => p.name === 's_thighF'), w = t && t.warps.find((x) => x.key === 'glute_l');
      let hx = RIG.world[0] * 0.45;
      if (t && w) { apply(t.M, w.cx - w.rx * 0.1, w.cy, tmp, 0); hx = tmp[0] - R.cam.x; } // sob o glúteo (some quando ela senta)
      const h = 54, wd = h * TOY.naturalWidth / TOY.naturalHeight, sq = R.sala.squash * 3;
      const p0 = camPt(hx - wd / 2, salaSeat - h + sq + 2), p1 = camPt(hx + wd / 2, salaSeat + 2), d = fxScale;
      bctx.imageSmoothingEnabled = false;
      bctx.drawImage(TOY, p0.x * d, p0.y * d, (p1.x - p0.x) * d, (p1.y - p0.y) * d);
    }
  }
  // ele sentado no sofá (lapdance): fica atrás dela
  function drawBoyfriendSeated() {
    if (!ATLAS_IMG) return;
    const W = RIG.world, b = RIG.sprites.boyfriend_sit, wk = 230 / b.h, feet = W[1] - 12;
    const seat = feet - b.h * wk * 0.36;
    drawSofa(18, W[0] - 18, seat, 0);
    const cx = W[0] * 0.58; // um pouco para o lado: aparece atrás dela
    const p0 = camPt(cx - b.w * wk * 0.5, feet - b.h * wk), p1 = camPt(cx + b.w * wk * 0.5, feet), d = fxScale;
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(ATLAS_IMG, b.u, b.v, b.w, b.h, p0.x * d, p0.y * d, (p1.x - p0.x) * d, (p1.y - p0.y) * d);
  }

  /* ===================== DESMAIO (vista caída) ===================== */
  function faint() {
    S.fainted = true; R.help = 0; tray.hidden = true; setRoom('room'); setView('fallen');
    say('faint', true); save();
  }
  function standUp() {
    S.fainted = false; R.help = 0; S.energia = Math.max(S.energia, 15);
    setView('front'); bounce(-8); say('helped', true); addXp(5); karma(4); SFX.play('coin'); save();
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
  function moveFood(e) {
    if (!foodDrag) return;
    foodDrag.el.style.left = e.clientX + 'px'; foodDrag.el.style.top = e.clientY + 'px';
    if (R.view !== 'front' || !RIG) return;
    const w = clientToWorld(e.clientX, e.clientY), m = RIG.anchors.mouth; apply(byName.head.M, m[0], m[1], tmp, 0);
    const near = Math.hypot(w.x - tmp[0], w.y - tmp[1]) < 45;
    if (near && !foodDrag.near) SFX.play('ui');
    foodDrag.near = near;
  }
  tray.addEventListener('pointermove', moveFood);
  function dropFood(e) {
    if (!foodDrag || e.pointerId !== foodDrag.id) return;
    const { food, el } = foodDrag; foodDrag = null; el.remove();
    const w = clientToWorld(e.clientX, e.clientY);
    const m = RIG.anchors.mouth; apply(byName.head.M, m[0], m[1], tmp, 0);
    if (Math.hypot(w.x - tmp[0], w.y - tmp[1]) > 22) { toast('Arraste até a boca dela'); return; }
    if (S.fome >= 95) { say('full', true); mood(-1); return; }
    S.fome = clamp(S.fome + food.fome, 0, 100); mood(food.humor); addXp(3);
    say('eat', true); R.chewT = 1.6; R.happyEyes = 0.9; SFX.play('eat'); if (S.fome < 70) karma(1);
    const c = worldToCss(tmp[0], tmp[1]);
    for (let i = 0; i < 6; i++) spawn('crumb', c.x, c.y, (Math.random() - 0.5) * 80, -40 - Math.random() * 40, 0.7);
    hud(); save();
  }
  tray.addEventListener('pointerup', dropFood);
  tray.addEventListener('pointercancel', (e) => { if (foodDrag && e.pointerId === foodDrag.id) { foodDrag.el.remove(); foodDrag = null; } });

  function setRoom(m) {
    R.mode = m;
    stage.className = ['bath', 'run', 'sala', 'kitchen', 'sink', 'mine', 'camhouse', 'curtain'].includes(m) ? m : 'room';
    salaBar.hidden = m !== 'sala';
    if (S.sleeping) stage.classList.add('night');
    document.querySelectorAll('#actions button').forEach((b) => b.classList.toggle('on',
      (b.dataset.act === 'bath' && m === 'bath') || (b.dataset.act === 'feed' && !tray.hidden) ||
      (b.dataset.act === 'sleep' && S.sleeping) || (b.dataset.act === 'turn' && R.view === 'back') || (b.dataset.act === 'sala' && m === 'sala')));
  }
  $('#actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (!GAME) { panel.hidden = true; mapEl.hidden = true; } // um menu de cada vez: o anterior fecha
    if (S.fainted && act !== 'sleep') return toast('Ela desmaiou! Toque nela para ajudar.');
    if (act === 'map') return openMap();
    if (act === 'sala') {
      if (S.sleeping) return toast('Ela está dormindo');
      return R.mode === 'sala' ? exitSala() : enterSala();
    }
    exitSala(); // qualquer outra ação tira ela do sofá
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
      if (!S.sleeping) { S.sleeping = true; S.fainted = false; setView('front'); say('sleep', true); setRoom('room'); }
      else { S.sleeping = false; setView('front'); say(S.energia < 40 ? 'wakeTired' : 'wake', true); if (S.energia < 40) mood(-3); setRoom('room'); }
      save();
    } else if (act === 'turn') {
      tray.hidden = true;
      if (S.sleeping) { // dormindo: alterna de lado / de bruços, sem acordar
        const seq = ['front', 'sleep_b1', 'sleep_b2', 'sleep_b3'];
        setView(seq[(seq.indexOf(R.view) + 1) % seq.length]); SFX.play('ui'); return;
      }
      setView(R.view === 'back' ? 'front' : 'back'); say(R.view === 'back' ? 'turnBack' : 'turnFront'); bounce(-3);
      setRoom(R.mode);
    } else if (act === 'love') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true; openInteract();
    } else if (act === 'games') {
      if (S.sleeping) return toast('Ela está dormindo');
      tray.hidden = true; openGamesMenu();
    }
  });

  /* ===================== PAINEL (menu de jogos / resultado) ===================== */
  const panel = $('#panel');
  function showPanel(title, lines, buttons) {
    mapEl.hidden = true; tray.hidden = true;
    panel.replaceChildren();
    const box = document.createElement('div');
    const h = document.createElement('h2'); h.textContent = title; box.appendChild(h);
    for (const l of lines) { const p = document.createElement('p'); p.textContent = l; box.appendChild(p); }
    for (const [label, fn, cls, locked] of buttons) {
      const b = document.createElement('button'); if (cls) b.className = cls;
      const m = /^#(\w+) (.*)$/.exec(label); // '#sword Texto' = ícone desenhado + texto
      if (m && ICONS.img) b.append(iconEl(m[1]), document.createTextNode(' ' + m[2])); else b.textContent = m ? m[2] : label;
      if (locked) { b.disabled = true; box.appendChild(b); continue; }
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
      [`🎵 Ritmo  —  recorde ${S.bestRhythm}`, () => startGame('rhythm')],
      [`#sword Trincheira  —  recorde ${S.bestTrench}`, () => startGame('trench')],
      [`👹 Esconde-esconde  —  recorde ${S.bestHide}`, () => startGame('hide')],
      coupleOpen() ? [`💞 Pedidos dela  —  recorde ${S.bestCouple}`, () => startGame('couple'), 'good']
        : [`🔒 Pedidos dela — Nv ${D.love.couple.level} · bondade ${D.love.couple.karma}`, () => {}, 'good', true],
      ['Voltar', () => {}, 'ghost'],
    ]);
  }

  /* ===================== MINIGAMES ===================== */
  let GAME = null;
  const ghud = $('#gamehud'), gscore = $('#gscore'), glives = $('#glives');
  const gquit = $('#gquit');
  gquit.addEventListener('pointerdown', (e) => e.stopPropagation()); // não conta como toque no jogo
  gquit.addEventListener('click', () => GAME && GAME.finish(true));
  /* ---- parceiro opcional (game/partner.js): 👤 alterna desligado / silhueta / cilindro ---- */
  const gpartner = $('#gpartner'), PT = window.MoaPartner;
  gpartner.addEventListener('pointerdown', (e) => e.stopPropagation());
  gpartner.addEventListener('click', () => { S.partner = (S.partner + 1) % 3; partnerLabel(); toast('Parceiro: ' + PT.NAMES[S.partner]); save(); });
  function partnerLabel() { gpartner.classList.toggle('on', S.partner > 0); gpartner.textContent = ['👤', '🕺', '🧪'][S.partner]; }
  partnerLabel();
  const PTS = { ph: 0, d: 0, peak: false, drawn: false };
  function hipPoint() { // centro dos glúteos na vista atual (tela); sem glúteo, topo das coxas
    const v = curView(); let n = 0, x = 0, y = 0;
    for (const want of [['glute_l', 'glute_r'], ['thigh_l', 'thigh_r']]) {
      for (const p of v.parts) for (const w of p.warps) {
        if (!want.includes(w.key) || !w.cx) continue;
        apply(p.M, w.cx, w.cy - (want[0] === 'thigh_l' ? w.ry * 0.7 : 0), tmp, 0); x += tmp[0]; y += tmp[1]; n++;
      }
      if (n) break;
    }
    if (!n) { x = RIG.world[0] / 2; y = RIG.world[1] * 0.55; n = 1; }
    return camPt(x / n, y / n);
  }
  function partnerStep(dt) { // ritmo próprio; no encosto, os glúteos dela reagem
    if (!PT || !S.partner || !GAME) { if (PTS.drawn) { pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.clearRect(0, 0, pback.width, pback.height); PTS.drawn = false; } return; }
    PTS.ph += dt * Math.PI * 2 * 1.3;
    PTS.d = Math.pow((1 - Math.cos(PTS.ph)) / 2, 1.5);
    if (PTS.d > 0.92 && !PTS.peak) {
      PTS.peak = true;
      for (const k of ['glute_l', 'glute_r']) SP[k].kick((Math.random() - 0.5) * 30, 70);
      bounce(0.6);
    } else if (PTS.d < 0.5) PTS.peak = false;
  }
  function partnerDraw(front) {
    if (!PT || !S.partner || !GAME) return;
    const h = hipPoint(), size = cssRect.h * R.cam.s * 0.62, d = fxScale;
    // vista de costas: ele fica entre ela e a câmera (na frente); de frente/lado: atrás dela
    const seenFromBack = /^(back|clarise|camila_mina|camila_cortina)/.test(R.view);
    if (!front) { pctx.setTransform(d, 0, 0, d, 0, 0); pctx.clearRect(0, 0, SW, SH); PTS.drawn = true; }
    if (!front && S.partner === 2) PT.cylinder(pctx, h.x, h.y, size * 1.4, PTS.d);
    if (S.partner === 1 && front === seenFromBack) {
      const c = front ? ctx : pctx; c.setTransform(d, 0, 0, d, 0, 0);
      PT.man(c, h.x, h.y, size, PTS.d, false, front ? 0.38 : 0.75); ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  function startGame(kind) {
    if (S.energia < D.games.minEnergy) { say('tooTired', true); return; }
    if (S.fainted || S.sleeping) return;
    exitSala();
    if (kind === 'couple' && !coupleOpen()) return; // só com amor suficiente
    $('#actions').hidden = true; ghud.hidden = false; bubble.hidden = true; camReset();
    GAME = GAMES[kind].make();
  }
  function endGame(kind, score) {
    const best = GAMES[kind].best;
    const record = score > S[best];
    if (record) S[best] = score;
    const xp = Math.min(D.games.maxXp, Math.floor(score * GAMES[kind].xpK));
    S.energia = clamp(S.energia - D.games.energyCost, 0, 100);
    S.fome = clamp(S.fome - D.games.hungerCost, 0, 100);
    mood(score > 0 ? 6 : -2); addXp(xp); save();
    GAME = null; ghud.hidden = true; $('#actions').hidden = false;
    R.cam.s = 1; R.cam.x = 0; R.cam.y = 0; R.cam.lean = 0; R.cam.fx = 1; R.crawlAmt = 0; bctx.clearRect(0, 0, bg.width, bg.height);
    if (R.view !== 'fallen') setView('front');
    stage.classList.remove('trench');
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
    function jump() { if (!G.over && G.jumpT <= 0) { G.jumpT = JUMP; bounce(4); SFX.play('jump'); } }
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
                G.lives--; G.hitT = 0.45; flashView('back_hit', 0.45); say('runHit', true); SFX.play('hit');
                SP.glute_l.kick(0, -80); SP.glute_r.kick(0, -80); bounce(6);
                if (G.lives <= 0) { G.over = true; G.overT = 1.6; R.viewBack = null; setView('fallen'); R.cam.x = 0; R.cam.s = 0.75; say('gameOver', true); }
              }
            } else { it.gone = true; G.dist += it.type === 'gem' ? 0.25 : 0; if (it.type === 'life') G.lives = Math.min(3, G.lives + 1);
              const c = { x: SW / 2 + G.lane * laneOff(), y: SH - 80 }; spawn(it.type === 'gem' ? 'sparkle' : 'heart', c.x, c.y, 0, -80, 0.8); SFX.play('coin'); }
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
    const G = { items: [], booms: [], score: 0, misses: 0, maxMiss: 5, combo: 0, spawnT: 0.5, t: 0 };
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
        for (const b of G.booms) b.t += dt; G.booms = G.booms.filter((b) => b.t < 0.5);
        setGameHud(G.score, G.maxMiss - G.misses, G.maxMiss);
        if (G.misses >= G.maxMiss) this.finish();
      },
      drawBack() {},
      drawFront() {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${36 * fxScale}px system-ui, sans-serif`;
        for (const it of G.items) {
          ctx.save(); ctx.translate(it.x * fxScale, it.y * fxScale); ctx.rotate(Math.sin(it.rot) * 0.3);
          if (!(it.bomb && drawIcon(ctx, 'bomb', 0, 0, 44 * fxScale))) ctx.fillText(it.icon, 0, 0);
          ctx.restore();
        }
        for (const b of G.booms) { // explosão da bomba tocada
          ctx.globalAlpha = clamp(1 - b.t / 0.5, 0, 1);
          drawIcon(ctx, 'boom', b.x * fxScale, b.y * fxScale, (50 + b.t * 120) * fxScale);
        }
        ctx.globalAlpha = 1;
      },
      down(e) {
        const c = clientToCss(e.clientX, e.clientY);
        let best = null, bd = 40;
        for (const it of G.items) { const d = Math.hypot(it.x - c.x, it.y - c.y); if (d < bd) { bd = d; best = it; } }
        if (!best) return;
        best.gone = true;
        if (best.bomb) {
          G.booms.push({ x: best.x, y: best.y, t: 0 });
          G.misses += 2; G.combo = 0; say('annoyed', true); SFX.play('hit'); burst('anger', 1); R.headTarget = 0.08; R.headHold = 0.8; bounce(5);
          for (let i = 0; i < 6; i++) spawn('anger', best.x, best.y, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200, 0.5);
        } else {
          G.score++; G.combo++; R.happyEyes = 0.4; SP.chest.kick(0, -25); SFX.play('coin');
          for (let i = 0; i < 4; i++) spawn('sparkle', best.x, best.y, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 0.6);
          if (G.combo % 5 === 0) { flashView('celebrate', 0.8); say('cheer', true); bounce(-8); }
        }
      },
      up() {},
      finish() { endGame('stars', G.score); },
    };
  }

  /* ---- Ritmo: vista de frente; toque na pista certa quando a nota chega na linha ---- */
  function rhythmGame() {
    setView('front'); setRoom('room'); say('rhythmStart', true);
    const BEATS = 96;
    const G = { score: 0, combo: 0, miss: 0, maxMiss: 8, notes: [], fb: [], flash: [0, 0, 0], beat: 0 };
    const mus = music('rhythm', (k) => { // ela dança em cada batida
      if (k % 2) return;
      G.beat++;
      const s = G.beat % 2 ? 1 : -1;
      R.swayTarget = s * 1.5; bounce(G.beat % 4 === 1 ? 4 : 2);
      SP.chest.kick(s * 12, 35); SP.hair.kick(s * 60, 0);
    });
    const sd = mus.sd;
    let last = -1;
    for (let i = 16; i < BEATS * 2; i++) { // fase gerada: começa simples e fica mais densa
      const prog = i / (BEATS * 2), b = i % 8;
      const pr = b % 2 === 0 ? (b === 0 || b === 4 ? 0.95 : 0.5 + prog * 0.35) : prog * 0.4;
      if (Math.random() < pr) {
        let lane = (Math.random() * 3) | 0;
        if (lane === last && Math.random() < 0.5) lane = (lane + 1) % 3;
        last = lane; G.notes.push({ t: i * sd, lane, hit: false, missed: false });
      }
    }
    const END = BEATS * 2 * sd + 1;
    const COLORS = ['#ff8fc8', '#9fe3ff', '#ffd35c'];
    const laneX = (l) => SW * (0.22 + l * 0.28), hitY = () => SH * 0.84, speed = () => SH * 0.6;
    function fb(text, lane, color) { G.fb.push({ text, x: laneX(lane), y: hitY() - 40, t: 0.6, color }); }
    function judge(lane) {
      G.flash[lane] = 0.12;
      const now = mus.time();
      let best = null, bd = 0.17;
      for (const n of G.notes) {
        if (n.t - now > 0.2) break; // notas em ordem de tempo
        if (n.hit || n.missed || n.lane !== lane) continue;
        const d = Math.abs(n.t - now); if (d < bd) { bd = d; best = n; }
      }
      if (!best) { G.combo = 0; SFX.play('miss'); return; } // toque no vazio só quebra o combo
      best.hit = true;
      const perfect = bd < 0.07;
      G.combo++;
      G.score += Math.round((perfect ? 100 : 50) * (1 + Math.min(G.combo, 50) / 25));
      fb(perfect ? 'Perfeito!' : 'Bom', lane, perfect ? '#ffd35c' : '#7cf29a');
      SFX.play('tap');
      for (let i = 0; i < 3; i++) spawn('sparkle', laneX(lane), hitY(), (Math.random() - 0.5) * 120, -60 - Math.random() * 60, 0.6);
      if (G.combo % 16 === 0) { flashView('celebrate', 0.7); say('cheer', true); burst('heart', 4); }
    }
    return {
      update(dt) {
        mus.tick();
        const now = mus.time();
        for (const n of G.notes) {
          if (n.t - now > 0) break;
          if (!n.hit && !n.missed && now - n.t > 0.17) {
            n.missed = true; G.miss++; G.combo = 0; SFX.play('miss'); fb('Errou', n.lane, '#ff5c7a');
          }
        }
        for (let l = 0; l < 3; l++) G.flash[l] = Math.max(0, G.flash[l] - dt);
        for (const f of G.fb) { f.t -= dt; f.y -= 40 * dt; }
        G.fb = G.fb.filter((f) => f.t > 0);
        gscore.textContent = String(G.score);
        glives.textContent = 'x' + G.combo + '  ' + '❤'.repeat(Math.max(0, G.maxMiss - G.miss));
        if (now > END || G.miss >= G.maxMiss) this.finish();
      },
      drawBack() {},
      drawFront() {
        const d = fxScale, now = mus.time(), hy = hitY(), sp = speed();
        for (let l = 0; l < 3; l++) {
          const x = laneX(l);
          ctx.fillStyle = G.flash[l] > 0 ? '#ffffff30' : '#ffffff12';
          ctx.fillRect((x - 26) * d, SH * 0.12 * d, 52 * d, (hy - SH * 0.12 + 30) * d);
          ctx.strokeStyle = COLORS[l]; ctx.lineWidth = 3 * d;
          ctx.beginPath(); ctx.arc(x * d, hy * d, 24 * d, 0, 6.283); ctx.stroke();
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${20 * d}px system-ui, sans-serif`;
        for (const n of G.notes) {
          if (n.hit || n.missed) continue;
          const y = hy - (n.t - now) * sp;
          if (y < -30) break;
          const x = laneX(n.lane);
          ctx.fillStyle = COLORS[n.lane];
          ctx.beginPath(); ctx.arc(x * d, y * d, 19 * d, 0, 6.283); ctx.fill();
          ctx.fillStyle = '#241b47'; ctx.fillText('♥', x * d, y * d);
        }
        ctx.font = `bold ${18 * d}px system-ui, sans-serif`;
        for (const f of G.fb) { ctx.globalAlpha = Math.min(1, f.t * 3); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x * d, f.y * d); }
        ctx.globalAlpha = 1;
      },
      down(e) { const c = clientToCss(e.clientX, e.clientY); judge(c.x < SW / 3 ? 0 : c.x < (SW * 2) / 3 ? 1 : 2); },
      up() {},
      finish() { endGame('rhythm', G.score); },
    };
  }

  /* ---- Trincheira: ela rasteja; segure para avançar, solte para se abaixar quando vierem os tiros ---- */
  function trenchGame() {
    setView('crawl_c'); setRoom('run'); stage.classList.add('trench'); say('trenchStart', true);
    const G = { dist: 0, goal: 100, lives: 3, hold: false, phase: 'calm', pt: 2.5, inv: 0, ph: 0, prevS: 0,
      over: false, overT: 0, won: false, flash: 0, tracers: [], low: 1, tip: 3 };
    const gp = curView().parts.find((p) => p.warps.some((w) => w.key === 'glute_l'));
    const glute = gp.warps.find((w) => w.key === 'glute_l');
    function backY() { apply(gp.M, glute.cx, glute.cy - glute.ry * 0.9, tmp, 0); return worldToCss(tmp[0], tmp[1]).y; }
    const score = () => Math.floor(G.dist * 10) + (G.won ? 500 + G.lives * 200 : 0);
    return {
      update(dt) {
        if (G.over) { G.overT -= dt; if (G.overT <= 0) this.finish(); return; }
        G.pt -= dt; // fogo inimigo: calmo -> aviso -> rajada
        if (G.pt <= 0) {
          if (G.phase === 'calm') { G.phase = 'warn'; G.pt = 0.9; SFX.play('warn'); }
          else if (G.phase === 'warn') { G.phase = 'fire'; G.pt = 1.1 + Math.random() * 0.9; }
          else { G.phase = 'calm'; G.pt = Math.max(0.9, 3 - G.dist / 50) + Math.random() * 1.5; }
        }
        if (G.phase === 'fire' && Math.random() < dt * 14) {
          G.tracers.push({ x: SW + 30, y: backY() - 14 + (Math.random() - 0.5) * 26, v: 900 + Math.random() * 300 });
          SFX.play('shot');
        }
        for (const tr of G.tracers) tr.x -= tr.v * dt;
        G.tracers = G.tracers.filter((tr) => tr.x > -60);
        const moving = G.hold;
        G.low += ((moving ? 0 : 1) - G.low) * Math.min(1, dt * 10);
        if (moving) {
          G.dist += dt * 6; G.ph += dt * 7;
          const s = Math.sign(Math.sin(G.ph));
          if (s !== G.prevS) { G.prevS = s; SP.glute_l.kick(s * 35, 45); SP.chest.kick(0, 30); SP.hair.kick(s * 40, 0); }
        }
        G.inv -= dt;
        if (G.phase === 'fire' && moving && G.inv <= 0) { // levantou durante a rajada = levou tiro
          G.lives--; G.inv = 1.2; G.flash = 0.35; G.hold = false;
          SFX.play('hit'); say('trenchHit', true); SP.glute_l.kick(0, -90); bounce(6);
          if (G.lives <= 0) { G.over = true; G.overT = 1.5; say('gameOver', true); }
        }
        if (!G.over && G.dist >= G.goal) { G.won = true; G.over = true; G.overT = 1.6; say('trenchWin', true); burst('heart', 6); SFX.play('coin'); }
        R.cam.s = 0.85;
        R.cam.x = -40 + (moving ? Math.sin(G.ph) * 2 : 0);
        R.cam.y = 10 * G.low - (moving ? Math.abs(Math.sin(G.ph)) * 4 : 0);
        R.cam.lean = moving ? Math.sin(G.ph) * 0.02 : 0;
        R.crawlPh = G.ph; R.crawlAmt += ((moving ? 1 : 0) - R.crawlAmt) * Math.min(1, dt * 8);
        G.flash = Math.max(0, G.flash - dt);
        G.tip = Math.max(0, G.tip - dt);
        gscore.textContent = Math.floor(G.dist) + ' / ' + G.goal + ' m';
        glives.textContent = '❤'.repeat(Math.max(0, G.lives)) + '🖤'.repeat(Math.max(0, 3 - G.lives));
      },
      drawBack() { // céu noturno, luzes de sinalizador, arame farpado e parede de trás
        const c = bctx, d = fxScale, hz = SH * 0.86; // céu atrás dela: silhueta bem visível
        const g = c.createLinearGradient(0, 0, 0, hz);
        g.addColorStop(0, '#140d2b'); g.addColorStop(1, G.phase === 'fire' ? '#8a3d55' : '#5a3566');
        c.fillStyle = g; c.fillRect(0, 0, bg.width, hz * d);
        c.fillStyle = '#ffe9a8';
        for (let i = 0; i < 3; i++) { // sinalizadores descendo
          const x = (((i * 173 + G.dist * 4) % (SW + 60)) + SW + 60) % (SW + 60) - 30, y = 30 + ((R.t * 12 + i * 40) % 80);
          c.globalAlpha = 0.25; c.beginPath(); c.arc(x * d, y * d, 16 * d, 0, 6.283); c.fill();
          c.globalAlpha = 1; c.beginPath(); c.arc(x * d, y * d, 3 * d, 0, 6.283); c.fill();
        }
        c.strokeStyle = '#1a1020'; c.lineWidth = 2 * d; // arame farpado (paralaxe)
        const off = (G.dist * 14) % 90;
        c.beginPath();
        for (let x = -off; x < SW + 90; x += 90) {
          c.moveTo(x * d, (hz - 34) * d); c.lineTo(x * d, hz * d);
          c.moveTo(x * d, (hz - 28) * d); c.lineTo((x + 90) * d, (hz - 22) * d);
          c.moveTo(x * d, (hz - 16) * d); c.lineTo((x + 90) * d, (hz - 12) * d);
        }
        c.stroke();
        c.fillStyle = '#2b2030'; c.fillRect(0, hz * d, bg.width, bg.height - hz * d);
        c.fillStyle = '#1f1724'; c.fillRect(0, (hz + 30) * d, bg.width, bg.height);
      },
      drawFront() { // balas traçantes, sacos de areia na frente e alertas
        const d = fxScale;
        ctx.strokeStyle = '#ffd35c'; ctx.lineWidth = 3 * d;
        ctx.beginPath();
        for (const tr of G.tracers) { ctx.moveTo(tr.x * d, tr.y * d); ctx.lineTo((tr.x + 44) * d, tr.y * d); }
        ctx.stroke();
        const top = SH - 34, off = (G.dist * 20) % 56;
        ctx.fillStyle = '#4a3a33'; ctx.strokeStyle = '#1a120e'; ctx.lineWidth = 2 * d;
        for (let row = 0; row < 2; row++) for (let x = -off - row * 28; x < SW + 56; x += 56) {
          ctx.beginPath(); ctx.ellipse((x + 28) * d, (top + row * 16 + 8) * d, 28 * d, 10 * d, 0, 0, 6.283); ctx.fill(); ctx.stroke();
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (G.phase !== 'calm' && !G.over) {
          ctx.font = `bold ${22 * d}px system-ui, sans-serif`; ctx.fillStyle = G.phase === 'warn' ? '#ffd35c' : '#ff5c7a';
          ctx.fillText(G.phase === 'warn' ? '⚠️ Solte! Abaixe!' : '🔥 Tiros!', (SW / 2) * d, (SH * 0.2) * d);
        } else if (G.tip > 0) {
          ctx.font = `bold ${16 * d}px system-ui, sans-serif`; ctx.fillStyle = '#ffffff';
          ctx.fillText('Segure a tela para rastejar', (SW / 2) * d, (SH * 0.2) * d);
        }
        if (G.flash > 0) { ctx.fillStyle = `rgba(255,40,60,${G.flash})`; ctx.fillRect(0, 0, fx.width, fx.height); }
      },
      down(e) { G.hold = true; stage.setPointerCapture(e.pointerId); },
      up() { G.hold = false; },
      cancel() { G.hold = false; },
      finish() { endGame('trench', score()); },
    };
  }


  /* ---- Esconde-esconde: ela (silhueta) rasteja pegando chaves; a luz do monstro não pode pegá-la fora dos esconderijos ---- */
  function hideGame() {
    setView('crawl'); setRoom('run'); stage.classList.add('trench'); say('hideStart', true);
    const W = RIG.world;
    const minX = () => cssRect.x + cssRect.w * 0.1, maxX = () => cssRect.x + cssRect.w * 0.9;
    const G = { x: 0, dir: 0, face: 1, ph: 0, prevS: 0, lives: 3, keys: 0, goal: 5, key: null, door: false,
      phase: 'idle', pt: 2.2, beamX: -999, beamV: 0, inv: 0, flash: 0, over: false, overT: 0, won: false, tip: 3 };
    G.x = minX();
    const crates = [0.22, 0.5, 0.78].map((f) => ({ f, w: Math.min(80, cssRect.w * 0.2) })); // esconderijos (frações da largura)
    const crateX = (c) => cssRect.x + cssRect.w * c.f;
    function newKey() {
      let x;
      do { x = minX() + Math.random() * (maxX() - minX()); } while (Math.abs(x - G.x) < 90);
      G.key = x;
    }
    newKey();
    const hidden = () => crates.some((c) => Math.abs(G.x - crateX(c)) < c.w / 2 - 8);
    const floorY = () => SH - 20;
    const score = () => G.keys * 150 + (G.won ? 500 + G.lives * 200 : 0);
    return {
      update(dt) {
        if (G.over) { G.overT -= dt; if (G.overT <= 0) this.finish(); return; }
        // monstro: parado -> olhos acendem -> varre o chão com a luz
        G.pt -= dt;
        if (G.phase === 'idle' && G.pt <= 0) { G.phase = 'warn'; G.pt = 0.8; SFX.play('boo'); }
        else if (G.phase === 'warn' && G.pt <= 0) {
          G.phase = 'sweep'; const fromLeft = Math.random() < 0.5;
          G.beamX = fromLeft ? cssRect.x - 40 : cssRect.x + cssRect.w + 40;
          G.beamV = (fromLeft ? 1 : -1) * (150 + G.keys * 25 + Math.random() * 60);
        } else if (G.phase === 'sweep') {
          G.beamX += G.beamV * dt;
          if (G.beamX < cssRect.x - 60 || G.beamX > cssRect.x + cssRect.w + 60) { G.phase = 'idle'; G.pt = 1.2 + Math.random() * 2; G.beamX = -999; }
        }
        // movimento: segurar lado esquerdo/direito da tela
        const moving = G.dir !== 0;
        if (moving) {
          G.face = G.dir; G.x = clamp(G.x + G.dir * 75 * dt, minX(), maxX()); G.ph += dt * 8;
          const s = Math.sign(Math.sin(G.ph));
          if (s !== G.prevS) { G.prevS = s; SP.glute_l.kick(s * 30, 40); SP.chest.kick(0, 25); SP.hair.kick(s * 40, 0); }
        }
        // pega chave / porta
        if (G.key !== null && Math.abs(G.x - G.key) < 26) {
          G.keys++; SFX.play('coin'); spawn('sparkle', G.key, floorY() - 20, 0, -80, 0.8);
          if (G.keys >= G.goal) { G.key = null; G.door = true; say('hideDoor', true); } else newKey();
        }
        if (G.door && G.x >= maxX() - 4) { G.won = true; G.over = true; G.overT = 1.6; say('hideWin', true); burst('heart', 6); SFX.play('coin'); }
        // luz pegou ela fora do esconderijo
        G.inv -= dt;
        if (G.phase === 'sweep' && G.inv <= 0 && Math.abs(G.beamX - G.x) < 40 && !hidden()) {
          G.lives--; G.inv = 1.5; G.flash = 0.4; SFX.play('hit'); say('hideCaught', true); bounce(6); SP.glute_l.kick(0, -80);
          G.x = clamp(G.x - G.face * 60, minX(), maxX());
          if (G.lives <= 0) { G.over = true; G.overT = 1.5; say('gameOver', true); }
        }
        // posição/pose da silhueta
        R.cam.s = 0.36; R.cam.fx = G.face;
        R.cam.x = ((G.x - (cssRect.x + cssRect.w / 2)) / cssRect.w) * W[0];
        R.cam.y = moving ? -Math.abs(Math.sin(G.ph)) * 3 : 0;
        R.cam.lean = moving ? Math.sin(G.ph) * 0.03 : 0;
        G.flash = Math.max(0, G.flash - dt); G.tip = Math.max(0, G.tip - dt);
        gscore.textContent = '🗝️ ' + G.keys + ' / ' + G.goal;
        glives.textContent = '❤'.repeat(Math.max(0, G.lives)) + '🖤'.repeat(Math.max(0, 3 - G.lives));
      },
      drawBack() { // quarto escuro com luar e o monstro no alto
        const c = bctx, d = fxScale;
        const g = c.createLinearGradient(0, 0, 0, SH * d);
        g.addColorStop(0, '#1a1430'); g.addColorStop(0.45, '#5d57a0'); g.addColorStop(0.85, '#7a74bf'); g.addColorStop(1, '#3a3366'); // luar: silhueta aparece
        c.fillStyle = g; c.fillRect(0, 0, bg.width, bg.height);
        c.fillStyle = '#5b5a9a55'; c.fillRect(SW * 0.62 * d, SH * 0.12 * d, SW * 0.2 * d, SH * 0.25 * d); // janela
        // monstro (sprite do atlas, cortado na cintura): some no escuro quando está parado
        const ms = RIG.sprites.monster, k = (Math.min(SW * 0.62, 250) / ms.w) * (G.flash > 0 ? 1.12 : 1);
        const mw = ms.w * k, mh = ms.h * k;
        const mx = SW / 2 + Math.sin(R.t * 0.5) * SW * 0.12 - mw / 2, my = SH * 0.05;
        c.imageSmoothingEnabled = false;
        c.globalAlpha = G.phase === 'idle' ? 0.45 : 1;
        c.drawImage(ATLAS_IMG, ms.u, ms.v, ms.w, ms.h, mx * d, my * d, mw * d, mh * d);
        c.globalAlpha = 1;
        const glow = G.phase === 'idle' ? 0.3 : 0.95;
        c.fillStyle = `rgba(255,40,60,${glow})`;
        c.beginPath();
        for (const e of ms.eyes) { c.moveTo((mx + e[0] * k + 4) * d, (my + e[1] * k) * d); c.arc((mx + e[0] * k) * d, (my + e[1] * k) * d, 4 * d, 0, 6.283); }
        c.fill();
        G.mx = mx + ((ms.eyes[0][0] + ms.eyes[1][0]) / 2) * k; G.my = my + ((ms.eyes[0][1] + ms.eyes[1][1]) / 2) * k;
      },
      drawFront() { // luz, esconderijos (na frente dela), chave/porta e alertas
        const d = fxScale, fy = floorY();
        if (G.phase === 'sweep') {
          ctx.fillStyle = 'rgba(255,240,170,0.28)'; ctx.beginPath();
          ctx.moveTo((G.mx - 14) * d, G.my * d); ctx.lineTo((G.mx + 14) * d, G.my * d);
          ctx.lineTo((G.beamX + 45) * d, fy * d); ctx.lineTo((G.beamX - 45) * d, fy * d); ctx.fill();
        }
        for (const cr of crates) { // caixas
          const x = crateX(cr), h = 66;
          ctx.fillStyle = '#4a3a2a'; ctx.strokeStyle = '#140c06'; ctx.lineWidth = 3 * d;
          ctx.fillRect((x - cr.w / 2) * d, (fy - h) * d, cr.w * d, h * d); ctx.strokeRect((x - cr.w / 2) * d, (fy - h) * d, cr.w * d, h * d);
          ctx.beginPath(); ctx.moveTo((x - cr.w / 2) * d, (fy - h) * d); ctx.lineTo((x + cr.w / 2) * d, fy * d); ctx.stroke();
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${28 * d}px system-ui, sans-serif`;
        if (G.key !== null) ctx.fillText('🗝️', G.key * d, (fy - 14) * d);
        if (G.door) ctx.fillText('🚪', (maxX() + 6) * d, (fy - 30) * d);
        if (G.phase === 'warn') { ctx.font = `bold ${20 * d}px system-ui, sans-serif`; ctx.fillStyle = '#ff5c7a'; ctx.fillText('👀 Esconda-se atrás das caixas!', (SW / 2) * d, SH * 0.34 * d); }
        else if (G.tip > 0) { ctx.font = `bold ${15 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText('Segure à esquerda ou à direita para rastejar', (SW / 2) * d, SH * 0.34 * d, SW * 0.94 * d); }
        if (G.flash > 0) { ctx.fillStyle = `rgba(255,40,60,${G.flash})`; ctx.fillRect(0, 0, fx.width, fx.height); }
      },
      down(e) { const c = clientToCss(e.clientX, e.clientY); G.dir = c.x < SW / 2 ? -1 : 1; stage.setPointerCapture(e.pointerId); },
      up() { G.dir = 0; },
      cancel() { G.dir = 0; },
      finish() { endGame('hide', score()); },
    };
  }

  /* ---- Pedidos dela (casal, só com amor alto): ela pede um carinho e você atende do jeito certo ---- */
  function coupleOpen() { const r = D.love.couple; return S.level >= r.level && S.karma >= r.karma; }
  function coupleGame() {
    setView('front'); setRoom('room'); say('coupleStart', true);
    const W = RIG.world, ROUNDS = 10;
    const G = { score: 0, lives: 3, round: 0, phase: 'intro', pt: 1.8, req: null, prev: null, fb: [],
      hold: null, force: 0, band: [0.3, 0.6], bandT: 0, inT: 0, overT: 0, ph: 0, mus: null, hits: {}, bfX: 0 };
    const NAMES = { kiss: '💋 Beijo', slapSoft: '✋ Tapinha leve', slapHard: '✋ Tapa forte', grind: '🍑 Dança colada', dance: '💃 Lapdance' };
    setGameHud(0, 3, 3);
    function fb(text, color) { G.fb.push({ text, t: 1, color }); }
    function next() {
      if (G.lives <= 0 || G.round >= ROUNDS) return G.phase = 'end', G.pt = 1.2, say(G.lives > 0 ? 'coupleWin' : 'coupleTired', true);
      G.round++;
      let r; do r = ['kiss', 'slapSoft', 'slapHard', 'grind', 'dance'][(Math.random() * 5) | 0]; while (r === G.prev);
      G.req = G.prev = r; G.phase = 'ask'; G.pt = 1.1; G.hold = null; G.force = 0; G.inT = 0; G.overT = 0; G.hits = {};
      setView(r === 'kiss' || r === 'dance' ? 'front' : 'back');
      say('req_' + r, true); SFX.play('ui');
    }
    function done(ok, line) {
      if (G.phase !== 'act') return;
      G.phase = 'result'; G.pt = 1.1; G.hold = null;
      if (G.mus) G.mus = null;
      if (ok) { G.score += 100 + G.round * 10; fb('Isso! +' + (100 + G.round * 10), '#7cf29a'); say(line || 'coupleGood', true); burst('heart', 4); SFX.play('coin'); R.happyEyes = 0.8; }
      else { G.lives--; fb('Errou', '#ff5c7a'); say(line || 'coupleMiss', true); SFX.play('miss'); }
      setGameHud(G.score, G.lives, 3);
    }
    function start() {
      G.phase = 'act';
      G.pt = { kiss: 3.2, slapSoft: 4, slapHard: 4, grind: 6, dance: 0 }[G.req];
      if (G.req === 'grind') { G.band = [0.25, 0.5]; G.bandT = 2; }
      if (G.req === 'dance') {
        G.mus = music('lounge', (k) => { if (k % 2) return; const s = (k / 2) % 2 ? 1 : -1;
          R.swayTarget = s * 2; bounce(3); SP.chest.kick(s * 20, 40); SP.hair.kick(s * 80, 0); });
        G.pt = 16 * G.mus.sd + 0.4; // 8 batidas
      }
    }
    const beatLen = () => G.mus.sd * 2;
    return {
      update(dt) {
        G.pt -= dt;
        for (const f of G.fb) f.t -= dt; G.fb = G.fb.filter((f) => f.t > 0);
        const front = R.view === 'front';
        // ele chega perto no beijo e fica olhando no lapdance
        G.bfX += (((G.req === 'kiss' && G.phase !== 'ask') ? 1 : 0) - G.bfX) * Math.min(1, dt * 4);
        if (G.phase === 'intro' && G.pt <= 0) next();
        else if (G.phase === 'ask' && G.pt <= 0) start();
        else if (G.phase === 'result' && G.pt <= 0) { R.cam.s = 1; R.cam.x = 0; R.cam.y = 0; R.cam.lean = 0; next(); }
        else if (G.phase === 'end' && G.pt <= 0) return this.finish();
        if (G.phase !== 'act') { camEase(CAM0, Math.min(1, dt * 4)); return; }
        if (G.req === 'grind') {
          // segurar = mais força; soltar = alivia. Ela pede o ritmo (faixa) e muda de ideia
          G.force = clamp(G.force + (G.hold ? 0.55 : -0.8) * dt, 0, 1);
          G.bandT -= dt;
          if (G.bandT <= 0) {
            G.bandT = 2;
            const c = [0.3, 0.55, 0.8][(Math.random() * 3) | 0], b = [c - 0.13, c + 0.13];
            say(c < 0.4 ? 'grindSlow' : c > 0.7 ? 'grindHard' : 'grindMid', true); G.band = b;
          }
          const inb = G.force >= G.band[0] && G.force <= G.band[1];
          if (inb) { G.inT += dt; G.score += Math.round(dt * 60); setGameHud(G.score, G.lives, 3); }
          G.overT = G.force > G.band[1] + 0.12 ? G.overT + dt : Math.max(0, G.overT - dt);
          if (G.overT > 0.8) { G.force = 0.1; return done(false, 'coupleTooHard'); } // ela pede para ir devagar: respeite
          const prevPh = G.ph; G.ph += dt * (2 + G.force * 6);
          if (Math.floor(prevPh / Math.PI) !== Math.floor(G.ph / Math.PI) && G.force > 0.05) {
            SP.glute_l.boost(1 + G.force * 2); SP.glute_r.boost(1 + G.force * 2);
            SP.glute_l.kick(0, -60 - 260 * G.force); SP.glute_r.kick(0, -60 - 260 * G.force); SP.hair.kick(40 * G.force, 0);
            bounce(1 + G.force * 3); if (G.force > 0.5 && Math.random() < 0.35) SFX.play('sigh');
            if (inb && Math.random() < 0.5) burst('heart', 1, W[0] / 2, W[1] * 0.5);
          }
          const push = Math.sin(G.ph) * G.force;
          camEase(camFocus(W[0] / 2, W[1] * 0.58, 1.35 + push * 0.04, W[0] / 2, W[1] * 0.55), Math.min(1, dt * 5));
          R.cam.lean = push * 0.015;
          if (G.pt <= 0) done(G.inT >= 2.6, G.inT >= 2.6 ? 'grindDone' : 'coupleMiss');
        } else if (G.req === 'dance') {
          G.mus.tick();
          const now = G.mus.time(), bt = beatLen(), k = Math.round(now / bt);
          if (now - k * bt > 0.2 && k >= 0 && !G.hits[k]) G.hits[k] = -1; // passou sem tocar
          R.cam.lean = Math.sin(now * Math.PI / bt) * 0.05; R.blush = Math.max(R.blush, 0.6);
          camEase(camFocus(W[0] / 2, W[1] * 0.55, 1.3, W[0] / 2, W[1] * 0.5), Math.min(1, dt * 3));
          if (G.pt <= 0) { const n = Object.values(G.hits).filter((v) => v > 0).length; done(n >= 5, n >= 5 ? 'danceEnd' : 'coupleMiss'); }
        } else {
          if (front) camEase(CAM0, Math.min(1, dt * 4));
          if (G.pt <= 0) done(false, 'coupleSlow');
        }
      },
      drawBack() {
        const c = bctx, d = fxScale;
        c.clearRect(0, 0, bg.width, bg.height);
        if (R.view !== 'front' || !ATLAS_IMG) return; // de costas a câmera é você (primeira pessoa)
        if (G.req === 'dance' && G.phase !== 'result') return drawBoyfriendSeated();
        const b = RIG.sprites.boyfriend, k = (cssRect.h * 0.9) / b.h;
        const feet = worldToCss(0, W[1] - 12);
        const x = cssRect.x + cssRect.w * (0.02 + G.bfX * 0.2) - b.w * k * 0.2;
        c.imageSmoothingEnabled = false;
        c.drawImage(ATLAS_IMG, b.u, b.v, b.w, b.h, x * d, (feet.y - b.h * k) * d, b.w * k * d, b.h * k * d);
      },
      drawFront() {
        const d = fxScale;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (G.req && (G.phase === 'ask' || G.phase === 'act')) { // pedido atual
          ctx.font = `bold ${20 * d}px system-ui, sans-serif`; ctx.fillStyle = '#ffd0e6';
          ctx.fillText(`${G.round}/${ROUNDS}  ${NAMES[G.req]}`, SW / 2 * d, SH * 0.2 * d);
          if (G.phase === 'act' && G.req !== 'dance' && G.req !== 'grind') { // tempo restante
            const max = G.req === 'kiss' ? 3.2 : 4;
            ctx.fillStyle = '#ffffff30'; ctx.fillRect(SW * 0.25 * d, SH * 0.24 * d, SW * 0.5 * d, 6 * d);
            ctx.fillStyle = '#ff8fc8'; ctx.fillRect(SW * 0.25 * d, SH * 0.24 * d, SW * 0.5 * clamp(G.pt / max, 0, 1) * d, 6 * d);
          }
        }
        if (G.phase === 'act' && (G.req === 'slapSoft' || G.req === 'slapHard')) { // anel com a faixa pedida
          const band = G.req === 'slapSoft' ? [0.15, 0.5] : [0.75, 1];
          const p = G.hold ? clientToCss(G.hold.cx, G.hold.cy) : { x: SW / 2, y: SH * 0.62 };
          const a0 = -Math.PI / 2;
          ctx.lineWidth = 8 * d; ctx.strokeStyle = '#7cf29a66';
          ctx.beginPath(); ctx.arc(p.x * d, p.y * d, 30 * d, a0 + band[0] * 6.283, a0 + band[1] * 6.283); ctx.stroke();
          if (G.hold) {
            const f = clamp((performance.now() - G.hold.t0) / 1000 / HOLD_FULL, 0.15, 1);
            ctx.lineWidth = 4 * d; ctx.strokeStyle = f >= band[0] && f <= band[1] ? '#7cf29a' : '#ffd0e6';
            ctx.beginPath(); ctx.arc(p.x * d, p.y * d, 30 * d, a0, a0 + f * 6.283); ctx.stroke();
          }
        }
        if (G.phase === 'act' && G.req === 'grind') { // medidor vertical: força x faixa pedida
          const x = SW - 34, y0 = SH * 0.3, h = SH * 0.4;
          ctx.fillStyle = '#00000055'; ctx.fillRect(x * d, y0 * d, 18 * d, h * d);
          ctx.fillStyle = '#7cf29a88'; ctx.fillRect(x * d, (y0 + h * (1 - G.band[1])) * d, 18 * d, h * (G.band[1] - G.band[0]) * d);
          ctx.fillStyle = G.overT > 0 ? '#ff5c7a' : '#ff8fc8'; ctx.fillRect((x - 4) * d, (y0 + h * (1 - G.force) - 3) * d, 26 * d, 6 * d);
          ctx.font = `${12 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff';
          ctx.fillText('força', (x + 9) * d, (y0 - 12) * d);
          ctx.fillText('segure', SW / 2 * d, SH * 0.88 * d);
        }
        if (G.phase === 'act' && G.req === 'dance' && G.mus) { // anel no ritmo
          const now = G.mus.time(), bt = beatLen(), ph = ((now % bt) + bt) % bt / bt;
          const r = 22 + (1 - ph) * 24;
          ctx.lineWidth = 3 * d; ctx.strokeStyle = '#ffd35c';
          ctx.beginPath(); ctx.arc(SW / 2 * d, SH * 0.86 * d, r * d, 0, 6.283); ctx.stroke();
          ctx.beginPath(); ctx.arc(SW / 2 * d, SH * 0.86 * d, 22 * d, 0, 6.283); ctx.stroke();
          const n = Object.values(G.hits).filter((v) => v > 0).length;
          ctx.font = `${13 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff';
          ctx.fillText(`toque no ritmo  ${n}/5`, SW / 2 * d, SH * 0.94 * d);
        }
        ctx.font = `bold ${22 * d}px system-ui, sans-serif`;
        for (const f of G.fb) { ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.fillText(f.text, SW / 2 * d, (SH * 0.32 - (1 - f.t) * 30) * d); }
        ctx.globalAlpha = 1;
      },
      down(e) {
        if (G.phase !== 'act') return;
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y), z = hit ? zoneOf(hit) : null;
        if (G.req === 'kiss') {
          if (z === 'head') { SFX.play('kiss'); burst('kiss', 1); R.blush = 1; R.headTarget = -0.05; R.headHold = 0.8; SP.chest.kick(0, -30); done(true, 'afterKiss'); }
        } else if (G.req === 'slapSoft' || G.req === 'slapHard') {
          if (z === 'glute_l' || z === 'glute_r') { G.hold = { zone: z, t0: performance.now(), cx: e.clientX, cy: e.clientY, wx: w.x, wy: w.y }; stage.setPointerCapture(e.pointerId); }
        } else if (G.req === 'grind') {
          G.hold = { id: e.pointerId }; stage.setPointerCapture(e.pointerId);
        } else if (G.req === 'dance' && G.mus) {
          const now = G.mus.time(), bt = beatLen(), k = Math.round(now / bt);
          if (Math.abs(now - k * bt) < 0.16 && !G.hits[k]) { G.hits[k] = 1; SFX.play('tap'); const c = clientToCss(e.clientX, e.clientY); spawn('heart', c.x, c.y, 0, -90, 1); }
          else SFX.play('miss');
        }
      },
      move() {},
      up() {
        const h = G.hold; G.hold = null;
        if (!h || G.phase !== 'act' || !h.zone) return;
        const f = clamp((performance.now() - h.t0) / 1000 / HOLD_FULL, 0.15, 1);
        slapFx(h.zone, f, h.wx, h.wy);
        R.blush = Math.min(1, R.blush + 0.3 + f * 0.4);
        if (G.req === 'slapSoft') done(f <= 0.5, f <= 0.5 ? 'slapLike' : 'coupleTooHard');
        else done(f >= 0.75, f >= 0.75 ? 'slapHard' : 'coupleTooSoft');
      },
      cancel() { G.hold = null; },
      finish() { bctx.clearRect(0, 0, bg.width, bg.height); endGame('couple', G.score); },
    };
  }

  const GAMES = {
    run: { best: 'bestRun', xpK: 0.08, make: runGame },
    stars: { best: 'bestStars', xpK: 1, make: starsGame },
    rhythm: { best: 'bestRhythm', xpK: 0.004, make: rhythmGame },
    trench: { best: 'bestTrench', xpK: 0.03, make: trenchGame },
    hide: { best: 'bestHide', xpK: 0.03, make: hideGame },
    couple: { best: 'bestCouple', xpK: 0.02, make: coupleGame },
  };

  /* ===================== INTERAÇÕES (bondade / maldade) ===================== */
  const fade = $('#fade'), curtain = $('#curtain');
  const cdUntil = {}; // recompensa cheia só depois do tempo de recarga (evita farm)
  function reward(key, r) {
    const now = Date.now();
    if ((cdUntil[key] || 0) > now) { if (r.karma < 0) karma(r.karma); addXp(1); return; }
    cdUntil[key] = now + D.love[key].cooldown * 1000;
    karma(r.karma); mood(r.mood); addXp(r.xp);
  }
  function camFocus(wx, wy, s, sx, sy) { // leva o ponto (wx,wy) do mundo para (sx,sy) com zoom s
    const cx = RIG.world[0] / 2, fy = RIG.world[1] - 12;
    return { s, x: sx - (cx + (wx - cx) * s), y: sy - (fy + (wy - fy) * s) };
  }
  const CAM0 = { s: 1, x: 0, y: 0 };
  function camEase(goal, k) { R.cam.s += (goal.s - R.cam.s) * k; R.cam.x += (goal.x - R.cam.x) * k; R.cam.y += (goal.y - R.cam.y) * k; }
  function startScene(make) {
    if (S.sleeping || S.fainted) return;
    exitSala(); tray.hidden = true; setRoom('room'); camReset();
    $('#actions').hidden = true; ghud.hidden = false; gscore.textContent = ''; glives.textContent = '';
    GAME = make();
  }
  function endScene() {
    GAME = null; ghud.hidden = true; $('#actions').hidden = false;
    R.cam.s = 1; R.cam.x = 0; R.cam.y = 0; R.cam.lean = 0; R.cam.fx = 1; R.crawlAmt = 0;
    setView('front'); curtain.hidden = true; fade.className = ''; fade.textContent = '';
    bctx.clearRect(0, 0, bg.width, bg.height);
    save();
  }
  const sceneBase = { drawBack() {}, drawFront() {}, down() {}, up() {} };

  function kissScene() {
    setView('front');
    const h = byName.head, W = RIG.world, hx = h.x + h.w / 2, hy = h.y + h.h * 0.6;
    let t = 0, kissed = false;
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt;
        camEase(t < 2.6 ? camFocus(hx, hy, 2.3, W[0] / 2, W[1] * 0.42) : CAM0, Math.min(1, dt * 4));
        R.blush = 1; R.headTarget = -0.04; R.headHold = 0.2;
        if (t > 0.6 && t < 2.4) R.happyEyes = 0.2; // olhos fechados
        if (!kissed && t > 1.2) { kissed = true; SFX.play('kiss'); burst('kiss', 1); burst('heart', 8); SP.chest.kick(0, -30); }
        if (t >= 3.4) this.finish();
      },
      finish() { reward('kiss', { karma: 2, mood: 8, xp: 6 }); endScene(); R.blush = 1; say('afterKiss', true); },
    });
  }

  function danceScene() {
    setView('front'); say('danceStart', true);
    const W = RIG.world, DUR = 18;
    let t = 0, beat = 0;
    const mus = music('lounge', (k) => {
      if (k % 2) return; // semínimas
      beat++;
      const s = beat % 2 ? 1 : -1;
      R.swayTarget = s * 2; bounce(beat % 4 === 1 ? 5 : 2);
      SP.chest.kick(s * 20, 40); SP.glute_l.kick(s * 40, 50); SP.glute_r.kick(s * 40, 50); SP.hair.kick(s * 80, 0);
      if (beat % 8 === 0) setView(R.view === 'front' ? 'back' : 'front'); // vira de costas e volta
      if (beat % 4 === 0) burst('note', 1);
    });
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt; mus.tick();
        camEase(t < DUR - 1.2 ? camFocus(W[0] / 2, W[1] * 0.55, 1.35, W[0] / 2, W[1] * 0.5) : CAM0, Math.min(1, dt * 3));
        R.cam.lean = Math.sin(mus.time() * Math.PI * 84 / 60) * 0.05;
        R.blush = Math.max(R.blush, 0.6);
        if (t >= DUR) this.finish();
      },
      drawBack() { bctx.clearRect(0, 0, bg.width, bg.height); drawBoyfriendSeated(); },
      down(e) { const c = clientToCss(e.clientX, e.clientY); spawn('heart', c.x, c.y, 0, -90, 1); SFX.play('pat'); },
      finish() { reward('dance', { karma: 1, mood: 12, xp: 10 }); endScene(); say('danceEnd', true); },
    });
  }

  function loveScene() { // atrás da cortina: só a silhueta aparece
    setView('crawl'); say('loveStart', true);
    curtain.hidden = false; curtain.className = '';
    const mus = music('soft', null), W = RIG.world, DUR = 11;
    let t = 0, sighT = 1.6;
    requestAnimationFrame(() => { curtain.className = 'closed'; }); // anima a cortina fechando
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt; mus.tick();
        R.cam.x = Math.sin(t * 2.2) * 3; R.cam.lean = Math.sin(t * 2.2) * 0.01;
        if (Math.random() < dt * 2) { const c = worldToCss(W[0] * (0.3 + Math.random() * 0.4), W[1] * 0.6); spawn('heart', c.x, c.y, (Math.random() - 0.5) * 30, -50, 1.6); }
        sighT -= dt; if (sighT <= 0) { sighT = 2 + Math.random() * 1.5; SFX.play('sigh'); }
        if (t > DUR - 2.5 && !fade.className) { fade.className = 'on'; fade.textContent = 'Mais tarde...'; }
        if (t >= DUR) this.finish();
      },
      drawBack() { // luz quente atrás da cortina: a silhueta aparece recortada
        const d = fxScale, g = bctx.createRadialGradient(SW / 2 * d, SH * 0.7 * d, 10 * d, SW / 2 * d, SH * 0.7 * d, SW * 0.9 * d);
        g.addColorStop(0, '#ffd9a8'); g.addColorStop(1, '#a0405a');
        bctx.fillStyle = g; bctx.fillRect(0, 0, bg.width, bg.height);
      },
      finish() {
        reward('love', { karma: 3, mood: 25, xp: 15 }); S.energia = clamp(S.energia - 8, 0, 100);
        endScene(); R.blush = 1; R.happyEyes = 1.5; say('afterLove', true); burst('heart', 10);
      },
    });
  }

  function prankScene() { // maldade: susto (sem conteúdo sexual)
    setView('front');
    SFX.play('boo'); burst('ghost', 3); bounce(-12); SP.chest.kick(0, -80); SP.hair.kick(200, 0);
    say('scared', true); R.headTarget = 0.08; R.headHold = 1.5;
    let t = 0, angry = false;
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt;
        if (!angry && t > 1.6) { angry = true; say('prankAngry', true); burst('anger', 2); SFX.play('huh'); }
        if (t >= 3) this.finish();
      },
      finish() { reward('prank', { karma: -4, mood: -6, xp: 1 }); endScene(); },
    });
  }
  function stealSnack() {
    if (S.sleeping || S.fainted) return;
    S.fome = clamp(S.fome - 8, 0, 100); karma(-6); mood(-8); addXp(1);
    say('stolen', true); burst('anger', 2); SFX.play('huh'); bounce(5); save();
  }

  function openInteract() {
    const L = D.love;
    const ok = (r) => S.level >= r.level && S.karma >= r.karma && (!r.humor || S.humor >= r.humor);
    const btns = [['😘', 'Beijo', 'kiss', kissScene], ['💃', 'Dança no colo', 'dance', danceScene], ['🌙', 'Atrás da cortina', 'love', loveScene]]
      .map(([icon, name, key, fn]) => {
        const r = L[key], open = ok(r);
        const req = `Nv ${r.level} · bondade ${r.karma}` + (r.humor ? ` · humor ${r.humor}` : '');
        return [open ? `${icon} ${name}` : `🔒 ${name} — ${req}`, () => startScene(fn), 'good', !open];
      });
    const famOk = S.level >= D.fam.level;
    btns.push([famOk ? '🍑 Fuckable Ass (por trás)' : `🔒 Fuckable Ass — Nv ${D.fam.level} (quando ela te amar)`, enterFam, 'good', !famOk]);
    btns.push(['😜 Pegadinha (susto)', () => startScene(prankScene), 'evil']);
    const st = S.karma <= L.steal.karma;
    btns.push([st ? '🍩 Roubar o lanche dela' : `🔒 Roubar lanche — maldade ${-L.steal.karma}`, stealSnack, 'evil', !st]);
    btns.push(['Voltar', () => {}, 'ghost']);
    showPanel('Interagir', [`Bondade: ${Math.round(S.karma)}  ·  Nível ${S.level}  ·  Humor ${Math.round(S.humor)}`], btns);
  }

  /* ===================== MAPA E CASA DA CLARISE ===================== */
  // Clarise é uma personagem adulta nova (vizinha). Ela mesma propõe o desafio da louça, pode pedir
  // calma (você espera) e, depois da primeira vitória, ela pede a encoxada: só então Encoxada e
  // Humping viram habilidades do minigame.
  const mapEl = $('#map'), clarbar = $('#clarbar'), KC = D.clarise;
  mapEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  clarbar.addEventListener('pointerdown', (e) => e.stopPropagation()); // botão não conta como tapa
  function openMap() {
    if (S.sleeping) return toast('Ela está dormindo');
    if (S.fainted) return;
    exitSala(); tray.hidden = true; panel.hidden = true; SFX.play('ui');
    const mine = mapEl.querySelector('.place.mine'), cam = mapEl.querySelector('.place.cam');
    cam.hidden = !S.camRescued; // a casa dela aparece depois do resgate
    mine.disabled = S.camRescued; // a mina fica para outra personagem (em breve)
    mine.lastChild.textContent = S.camRescued ? 'Mina · em breve' : 'Mina';
    mapEl.hidden = false;
  }
  mapEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    mapEl.hidden = true; SFX.play('ui');
    if (b.dataset.place === 'clarise') enterClarise();
    else if (b.dataset.place === 'mine') { if (!S.camRescued) enterPlace(mineScene); }
    else if (b.dataset.place === 'camila') { if (S.camRescued) enterPlace(() => camHouse(false)); }
    else if (b.dataset.place === 'lab') enterLab();
    else if (b.dataset.place === 'scenes') enterScenes();
  });
  /* ---- 🎬 Minhas cenas: cenas do Animador (game/scenes.js) ---- */
  let SCN = null;
  function enterScenes() {
    if (!window.MoaScenes || !window.MoaAnim) return toast('Cenas indisponíveis.');
    if (!SCN) SCN = window.MoaScenes({ toast, onExit: () => { document.body.classList.remove('inlab'); $('#actions').hidden = false; openMap(); } });
    exitSala(); tray.hidden = true; bubble.hidden = true; $('#actions').hidden = true;
    document.body.classList.add('inlab'); SCN.open();
  }
  /* ---- Casa Mágica Midiática (game/lab.js) ---- */
  let LAB = null;
  function makeLab() {
    if (LAB) return true;
    if (!window.MoaLab || !ASSETS.robos) { toast('Casa Mágica indisponível.'); return false; }
    LAB = window.MoaLab({ S, D, save, SFX, toast, clamp, assets: ASSETS.robos, icons: { el: iconEl, draw: drawIcon }, nyx: ASSETS.nyxBack, toyImg: TOY,
      onExit: (kind) => {
        document.body.classList.remove('inlab');
        if (kind === 'friend') { const back = friendBack; friendBack = null; if (back) back(); return; } // volta à casa dela
        $('#actions').hidden = false;
        if (kind === 'nyx') { setRoom('room'); setView('front'); say('cheer', true); } else openMap();
      } });
    return true;
  }
  function enterLab() {
    if (!makeLab()) return;
    exitSala(); tray.hidden = true; bubble.hidden = true; $('#actions').hidden = true;
    document.body.classList.add('inlab'); LAB.open();
  }
  /* ---- amigas no Fuckable Ass: foto da vista de costas (o próprio modelo delas) vira a imagem do modo ---- */
  let friendBack = null;
  function snapFriend(viewName) {
    const keep = R.view;
    setView(viewName); camReset(); poseMatrices(); writeVertices(); draw();
    const W = canvas.width, H = canvas.height, k = W / RIG.world[0];
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const g = full.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0);
    const a = g.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (a[(y * W + x) * 4 + 3] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const bumps = [];
    for (const p of curView().parts) for (const w of p.warps) {
      if (!w.cx || (w.key !== 'glute_l' && w.key !== 'glute_r')) continue;
      apply(p.M, w.cx, w.cy, tmp, 0);
      bumps.push({ x: tmp[0] * k, y: tmp[1] * k, rx: w.rx * k * 1.1, ry: w.ry * k * 1.1 });
    }
    const h = headPoint(); const head = [h.x * k, (h.y + 14) * k];
    setView(keep);
    if (!bumps.length || x1 <= x0) return null;
    x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(W - 1, x1 + 4); y1 = Math.min(H - 1, y1 + 4);
    const iw = x1 - x0, ih = y1 - y0, img = document.createElement('canvas'); img.width = iw; img.height = ih;
    img.getContext('2d').drawImage(full, x0, y0, iw, ih, 0, 0, iw, ih);
    const nx = (x) => (x - x0) / iw, ny = (y) => (y - y0) / ih;
    const bx0 = Math.min(...bumps.map((b) => b.x - b.rx)), bx1 = Math.max(...bumps.map((b) => b.x + b.rx));
    const by0 = Math.min(...bumps.map((b) => b.y - b.ry));
    const midX = bumps.reduce((s, b) => s + b.x, 0) / bumps.length, lowY = Math.max(...bumps.map((b) => b.y + b.ry * 0.55));
    const m = (bx1 - bx0) * 0.25; // a área visível pega bunda e pernas; tronco, braços e cabeça ficam de fora
    const cfg = {
      poly: [[nx(bx0 - m), ny(by0 - 4)], [nx(bx1 + m), ny(by0 - 4)], [nx(bx1 + m), 1], [nx(bx0 - m), 1]].map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)]),
      bumps: bumps.map((b) => ({ x: nx(b.x), y: ny(b.y), rx: b.rx / iw, ry: b.ry / ih, a: 0 })),
      head: [clamp(nx(head[0]), 0, 1), clamp(ny(head[1]), 0, 1)], slot: [nx(midX), ny(lowY)],
    };
    return { img, cfg };
  }
  function friendFam(viewName, id, name, back) {
    if (S.level < D.fam.level || !makeLab()) return;
    const snap = snapFriend(viewName);
    if (!snap) return toast('Não deu para montar a cena dela.');
    friendBack = back; panel.hidden = true; bubble.hidden = true;
    document.body.classList.add('inlab'); LAB.openFam({ id, name, img: snap.img, cfg: snap.cfg });
  }
  const famBtn = (ok, label, fn) => (S.level < D.fam.level ? [`🔒 Fuckable Ass — Nv ${D.fam.level}`, () => {}, 'good', true]
    : !ok ? [`🔒 Fuckable Ass — ${label}`, () => {}, 'good', true] : ['🍑 Fuckable Ass', fn, 'good']);

  // modo Fuckable Ass (Interagir, Nv 6): roda no motor de física da Casa Mágica, sem limite
  function enterFam() {
    if (S.level < D.fam.level || !makeLab()) return;
    exitSala(); tray.hidden = true; bubble.hidden = true; $('#actions').hidden = true;
    document.body.classList.add('inlab'); LAB.openFam();
    addXp(2); mood(2);
  }
  function clarHud(text) { gscore.textContent = text; glives.textContent = ''; }
  function camReset() { R.cam.s = 1; R.cam.x = 0; R.cam.y = 0; R.cam.lean = 0; R.cam.fx = 1; }
  function enterClarise() {
    exitSala(); tray.hidden = true; $('#actions').hidden = true; ghud.hidden = false;
    GAME = houseScene(false);
  }
  function leaveClarise() {
    GAME = null; ghud.hidden = true; clarbar.hidden = true; panel.hidden = true; $('#actions').hidden = false;
    camReset(); bctx.clearRect(0, 0, bg.width, bg.height);
    setView('front'); setRoom('room'); save(); say('hello', true);
  }
  // parede com a janela da cozinha (fundo parado, acompanha a câmera)
  function drawWall() {
    const c = bctx, d = fxScale, sp = RIG.sprites.clarise_wall;
    c.clearRect(0, 0, bg.width, bg.height);
    if (!ATLAS_IMG) return;
    const p0 = camPt(sp.x, sp.y), p1 = camPt(sp.x + sp.w, sp.y + sp.h);
    c.imageSmoothingEnabled = false;
    c.drawImage(ATLAS_IMG, sp.u, sp.v, sp.w, sp.h, p0.x * d, p0.y * d, (p1.x - p0.x) * d, (p1.y - p0.y) * d);
  }
  function houseScene(quiet) {
    setView('clarise_pe'); setRoom('kitchen'); camReset(); bctx.clearRect(0, 0, bg.width, bg.height);
    R.ck.wave = 1; R.ck.wash = 0; R.ck.squash = 0; clarHud('🪙 ' + S.clarPts);
    if (!quiet) say('k_hello', true);
    let t = 0, menuT = quiet ? 0 : 1.4;
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt; R.ck.wave = Math.max(0, 1 - t / 2.5);
        if (menuT > 0 && (menuT -= dt) <= 0) houseMenu();
      },
      down(e) { // toque nela em casa: só reação brincalhona
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y); if (!hit) return;
        const z = zoneOf(hit);
        if (JIGGLE[z]) { SP[z].boost(3); SP[z].kick((Math.random() - 0.5) * 60, 160); say('k_touch'); SFX.play('huh'); }
        else { SP.head.kick(0.6, 0); R.ck.wave = 1; t = 0; say('k_hello'); SFX.play('pat'); }
      },
      finish() { say('k_bye', true); leaveClarise(); },
    });
  }
  function houseMenu() {
    clarHud('🪙 ' + S.clarPts);
    showPanel('Casa da Clarise', [`🪙 ${S.clarPts} pontos · recorde ${S.clarBest}`], [
      ['🍽️ Louça (minigame)', dareMenu, 'good'],
      ['🛒 Loja de upgrades', () => shopMenu(houseMenu)],
      famBtn(S.clarWon, 'vença a louça 1x', () => friendFam('clarise_pe', 'clarise', 'Clarise', houseMenu)),
      ['🗺️ Voltar ao mapa', () => { leaveClarise(); openMap(); }, 'ghost'],
    ]);
  }
  function dareMenu() {
    say('k_dare', true);
    showPanel('Desafio da Clarise', ['"Tô com uma pilha de louça... aposto que você não me distrai!"',
      'Toque e segure na bunda dela: quanto mais tempo, mais forte o tapa (e mais chance de crítico).',
      'Se ela pedir calma, espere. Se ela cansar antes da louça acabar, você perde.'],
    [['Topo! 😏', () => { GAME = sinkGame(); }, 'good'], ['Agora não', houseMenu, 'ghost']]);
  }
  const upCost = (u) => Math.round(u.base * Math.pow(S.clarUp[u.id] + 1, 1.6));
  function buy(u) {
    const c = upCost(u);
    if (S.clarPts < c || S.clarUp[u.id] >= u.max) return;
    S.clarPts -= c; S.clarUp[u.id]++; SFX.play('coin'); save(); clarHud('🪙 ' + S.clarPts);
  }
  function shopMenu(back) {
    const btns = KC.upgrades.map((u) => {
      const lv = S.clarUp[u.id], max = lv >= u.max, c = upCost(u);
      return [max ? `${u.icon} ${u.name} — máximo` : `${u.icon} ${u.name} nv ${lv} → ${lv + 1} · ${c} 🪙`,
        () => { buy(u); shopMenu(back); }, 'good', max || S.clarPts < c];
    });
    btns.push(['Voltar', back, 'ghost']);
    showPanel('Loja', [`🪙 ${S.clarPts}`, ...KC.upgrades.map((u) => `${u.icon} ${u.desc}`)], btns);
  }

  // efeitos das habilidades no quadril (compartilhado com a cena do pedido)
  function skillBeat(kind, side) {
    const K = R.ck;
    if (kind === 'bounce') { // rebolado: as bandas sobem alternadas
      SP.glute_l.boost(5); SP.glute_r.boost(5);
      SP.glute_l.kick(side * 90, -330); SP.glute_r.kick(-side * 90, -260);
      SP.thigh_l.kick(0, -110); SP.thigh_r.kick(0, -110); K.dy = -4; K.sx = side * 2; SFX.play('tap');
    } else if (kind === 'grind') { // encoxada: ela fica apertada e o quadril balança devagar
      SP.glute_l.boost(3); SP.glute_r.boost(3); SP.glute_l.kick(0, -150); SP.glute_r.kick(0, -150);
      if (Math.random() < 0.3) SFX.play('sigh');
    } else { // humping: impulso forte e ritmado
      SP.glute_l.boost(4.5); SP.glute_r.boost(4.5); SP.glute_l.kick(0, -320); SP.glute_r.kick(0, -300);
      SP.thigh_l.kick(0, -90); SP.thigh_r.kick(0, -90); K.dy = 3; K.squash = Math.max(K.squash, 0.8);
      if (Math.random() < 0.3) SFX.play('sigh');
    }
    if (Math.random() < 0.5) { const c = worldToCss(RIG.world[0] * (0.45 + Math.random() * 0.3), RIG.world[1] * 0.55); spawn('heart', c.x, c.y, 0, -70, 1); }
  }
  function decayHip(dt, keepSquash) {
    const K = R.ck, k = Math.min(1, dt * 8);
    K.dy -= K.dy * k; K.sx -= K.sx * Math.min(1, dt * 3);
    if (!keepSquash) K.squash = Math.max(0, K.squash - dt * 2);
  }
  const lerp2 = (ab, f) => ab[0] + (ab[1] - ab[0]) * f;

  function sinkGame() {
    setView('clarise'); setRoom('sink'); camReset();
    const V = VIEWS.clarise, W = RIG.world, up = S.clarUp, SK = KC.skills, K = R.ck;
    const rate = KC.washRate * (1 + 0.25 * up.sponge), drain = KC.energyDrain * (1 - 0.12 * up.gloves);
    const regen = KC.staminaRegen * (1 + 0.2 * up.hand);
    const camGoal = camFocus(W[0] * 0.5, W[1] * 0.6, 1.02, W[0] / 2, W[1] * 0.6);
    const G = { dishes: 0, wash: 0, energy: 100, stamina: 100, pts: 0, hold: null, pause: 0, calmT: 0, recent: [],
      skill: null, skillT: 0, beat: 0, side: 1, cd: { bounce: 0, grind: 0, hump: 0 }, over: false, overT: 0, won: false,
      fb: [], tired: false, uiT: 0, labels: {} };
    const fb = (text, color) => G.fb.push({ text, t: 1, color });
    // barra de habilidades (DOM: botões acessíveis; texto só muda quando o número muda)
    const skills = ['bounce'].concat(S.clarWon ? ['grind', 'hump'] : []);
    clarbar.replaceChildren();
    const btn = {};
    for (const k of skills.concat(['coffee'])) { const b = document.createElement('button'); b.dataset.sk = k; clarbar.appendChild(b); btn[k] = b; }
    if (!S.clarWon) { const b = document.createElement('button'); b.disabled = true; b.textContent = '🔒 vença 1x'; clarbar.appendChild(b); }
    clarbar.hidden = false;
    clarbar.onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) use(b.dataset.sk); };
    function refreshBar() {
      for (const k of skills) {
        const cd = Math.ceil(G.cd[k]), txt = `${SK[k].icon} ${SK[k].name}${cd > 0 ? ' ' + cd + 's' : ''}`;
        if (G.labels[k] !== txt) { G.labels[k] = txt; btn[k].textContent = txt; }
        btn[k].disabled = cd > 0 || !!G.skill || G.over;
      }
      const ct = `☕ Café ${KC.coffee.cost}🪙`;
      if (G.labels.coffee !== ct) { G.labels.coffee = ct; btn.coffee.textContent = ct; }
      btn.coffee.disabled = S.clarPts < KC.coffee.cost || G.over || G.energy >= 100;
      clarHud(`⭐ ${G.pts}  🪙 ${S.clarPts}`);
    }
    function use(k) {
      if (G.over || G.skill) return;
      if (k === 'coffee') {
        if (S.clarPts < KC.coffee.cost) return;
        S.clarPts -= KC.coffee.cost; G.energy = Math.min(100, G.energy + KC.coffee.energy); G.tired = false;
        say('k_coffee', true); SFX.play('coin'); return refreshBar();
      }
      if (!SK[k] || G.cd[k] > 0 || ((k === 'grind' || k === 'hump') && !S.clarWon)) return;
      G.skill = k; G.skillT = SK[k].dur; G.cd[k] = SK[k].cd; G.beat = 0; say('k_' + k, true); refreshBar();
    }
    function end(win) {
      G.over = true; G.won = win; G.overT = 1.8; G.hold = null;
      say(win ? 'k_win' : 'k_lose', true);
      if (win) { SFX.play('coin'); burst('sparkle', 6); } else SFX.play('miss');
      refreshBar();
    }
    say('k_start', true); refreshBar();
    return {
      update(dt) {
        for (const f of G.fb) f.t -= dt; G.fb = G.fb.filter((f) => f.t > 0);
        for (const k in G.cd) G.cd[k] = Math.max(0, G.cd[k] - dt);
        camEase(camGoal, Math.min(1, dt * 3));
        G.uiT -= dt; if (G.uiT <= 0) { G.uiT = 0.25; refreshBar(); }
        if (G.over) { K.wash -= K.wash * Math.min(1, dt * 4); decayHip(dt); if ((G.overT -= dt) <= 0) this.finish(); return; }
        G.calmT = Math.max(0, G.calmT - dt); G.pause = Math.max(0, G.pause - dt);
        G.stamina = Math.min(100, G.stamina + regen * dt);
        let mult = 1, washing = G.pause <= 0, squash = false;
        if (G.skill) {
          const sk = SK[G.skill]; G.skillT -= dt; G.beat -= dt;
          if (G.skill === 'bounce') {
            washing = false; G.stamina = Math.min(100, G.stamina + sk.stamina / sk.dur * dt);
            if (G.beat <= 0) { G.beat = 0.2; G.side = -G.side; skillBeat('bounce', G.side); }
          } else if (G.skill === 'grind') {
            mult = sk.mult; squash = true; K.squash += (1 - K.squash) * Math.min(1, dt * 6); K.sx = Math.sin(R.t * 4) * 1.5;
            if (G.beat <= 0) { G.beat = 0.6; skillBeat('grind'); }
          } else {
            washing = false; G.energy = Math.min(100, G.energy + sk.energy / sk.dur * dt);
            if (G.beat <= 0) { G.beat = 0.34; skillBeat('hump'); }
          }
          if (G.skillT <= 0) { G.skill = null; refreshBar(); }
        }
        decayHip(dt, squash);
        K.wash += ((washing ? 1 : 0) - K.wash) * Math.min(1, dt * 6);
        if (washing) {
          K.scrub += dt * 9 * mult;
          G.wash += rate * mult * dt;
          G.energy -= drain * dt * (mult > 1 ? 0.6 : 1);
          if (Math.random() < dt * 5 * mult) { const c = worldToCss(V.sink[0] + (Math.random() - 0.5) * 30, V.sink[1]); spawn('bubble', c.x, c.y, (Math.random() - 0.5) * 30, -30, 1.2); }
          if (G.wash >= 1) {
            G.wash -= 1; G.dishes++;
            const c = worldToCss(V.sink[0], V.sink[1] - 10); spawn('plate', c.x, c.y, 40, -70, 1);
            SP.glute_l.kick(0, -40); SP.glute_r.kick(0, -40);
          }
        }
        if (G.energy < 25 && !G.tired) { G.tired = true; say('k_tired', true); }
        if (G.dishes >= KC.goal) end(true);
        else if (G.energy <= 0) { G.energy = 0; end(false); }
      },
      drawBack: drawWall,
      drawFront() {
        const d = fxScale;
        ctx.textBaseline = 'middle';
        const bar = (y, label, v, col) => {
          const x0 = SW * 0.3, w = SW * 0.6;
          ctx.fillStyle = '#000a'; ctx.fillRect((x0 - 2) * d, (y - 2) * d, (w + 4) * d, 12 * d);
          ctx.fillStyle = col; ctx.fillRect(x0 * d, y * d, w * clamp(v, 0, 1) * d, 8 * d);
          ctx.font = `${11 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
          ctx.fillText(label, (x0 - 6) * d, (y + 4) * d);
        };
        bar(52, `🍽️ ${G.dishes}/${KC.goal}`, (G.dishes + G.wash) / KC.goal, '#7ce0f2');
        bar(68, '💪 Clarise', G.energy / 100, G.energy < 25 ? '#ff5c7a' : '#7cf29a');
        bar(84, '✋ Fôlego', G.stamina / 100, '#ffd35c');
        ctx.textAlign = 'center';
        if (G.calmT > 0) { ctx.font = `bold ${16 * d}px system-ui, sans-serif`; ctx.fillStyle = '#ffd35c'; ctx.fillText(`Calma... ${Math.ceil(G.calmT)}`, SW / 2 * d, SH * 0.25 * d); }
        if (G.skill) { ctx.font = `bold ${18 * d}px system-ui, sans-serif`; ctx.fillStyle = '#ff8fc8'; ctx.fillText(`${SK[G.skill].icon} ${SK[G.skill].name}!`, SW / 2 * d, SH * 0.2 * d); }
        if (G.hold) { // anel de carga: verde = carga cheia (mais chance de crítico)
          const f = clamp((performance.now() - G.hold.t0) / 1000 / HOLD_FULL, 0.15, 1), p = clientToCss(G.hold.cx, G.hold.cy);
          ctx.lineWidth = 4 * d; ctx.strokeStyle = f >= 1 ? '#ff4d6d' : '#ffd0e6';
          ctx.beginPath(); ctx.arc(p.x * d, p.y * d, 28 * d, -Math.PI / 2, -Math.PI / 2 + f * 6.283); ctx.stroke();
        }
        ctx.font = `bold ${20 * d}px system-ui, sans-serif`;
        for (const f of G.fb) { ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.fillText(f.text, SW / 2 * d, (SH * 0.3 - (1 - f.t) * 30) * d); }
        ctx.globalAlpha = 1;
      },
      down(e) {
        if (G.over || G.hold) return;
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y), z = hit ? zoneOf(hit) : null;
        if (!JIGGLE[z] || z === 'chest') return; // só quadril, bunda e coxas
        if (G.calmT > 0) return say('k_calm');
        G.hold = { zone: z, t0: performance.now(), cx: e.clientX, cy: e.clientY, wx: w.x, wy: w.y };
        stage.setPointerCapture(e.pointerId);
        SP[z].boost(2); SP[z].ty = 0;
      },
      move(e) { if (G.hold) { G.hold.cx = e.clientX; G.hold.cy = e.clientY; } },
      up() {
        const h = G.hold; G.hold = null;
        if (!h || G.over) return;
        const f = clamp((performance.now() - h.t0) / 1000 / HOLD_FULL, 0.15, 1), cost = lerp2(KC.slapCost, f);
        if (G.stamina < cost) { fb('Sem fôlego!', '#ffd35c'); SFX.play('miss'); return; }
        G.stamina -= cost;
        const cr = KC.crit, crit = Math.random() < (f >= 1 ? cr.fullChance : cr.chance) + cr.perLevel * up.hand;
        slapFx(h.zone, crit ? 1 : f, h.wx, h.wy);
        if (crit) { // crítico: bunda inteira balança forte
          SP.glute_l.boost(7); SP.glute_r.boost(7); SP[h.zone].kick(0, 380);
          SP.glute_l.kick(0, 220); SP.glute_r.kick(0, 220); SP.thigh_l.kick(0, 120); SP.thigh_r.kick(0, 120);
          const c = worldToCss(h.wx, h.wy); spawn('pow', c.x, c.y - 16, 0, -60, 0.8);
        } else { SP.glute_l.boost(2 + f * 3); SP.glute_r.boost(2 + f * 3); }
        K.dy = 2 + 3 * f + (crit ? 3 : 0);
        const pts = Math.round(lerp2(KC.slapPts, f) * (crit ? cr.mult : 1));
        G.pts += pts; S.clarPts += pts;
        fb((crit ? 'CRÍTICO! +' : '+') + pts, crit ? '#ff4d6d' : '#ffd0e6');
        G.pause = Math.max(G.pause, KC.distract);
        say(crit ? 'k_crit' : 'k_slap', crit);
        // muitos tapas em pouco tempo: ela pede calma e o jogo espera (respeite o pedido)
        G.recent = G.recent.filter((t) => R.t - t < KC.calm.window); G.recent.push(R.t);
        if (G.recent.length >= KC.calm.slaps) { G.calmT = KC.calm.pause; G.recent = []; say('k_calm', true); }
        refreshBar();
      },
      cancel() { G.hold = null; },
      finish(quit) {
        const left = quit && !G.over;
        clarbar.hidden = true; clarbar.onclick = null;
        const score = G.pts, record = score > S.clarBest;
        if (record) S.clarBest = score;
        const firstWin = G.won && !S.clarWon;
        if (G.won) S.clarWon = true;
        S.clarPts = Math.min(S.clarPts, 1e7); save();
        GAME = houseScene(true);
        if (firstWin) return askScene();
        showPanel(G.won ? 'Louça limpa! ✨' : left ? 'Pausa na louça' : 'Ela cansou 😮‍💨', [`Pontos: ${score}`, `Recorde: ${S.clarBest}`, `🪙 ${S.clarPts}`], [
          ['Jogar de novo', dareMenu, 'good'], ['🛒 Loja', () => shopMenu(houseMenu)], ['Voltar', houseMenu, 'ghost']]);
      },
    };
  }
  // primeira vitória: ela pede a encoxada (consentimento explícito dela) e libera as habilidades
  function askScene() {
    say('k_ask', true);
    showPanel('Clarise', [`"${D.lines.k_ask[0]}"`, 'Encoxada e Humping foram liberados no minigame da louça.'], [
      ['🫂 Encoxar ela', () => { GAME = grindScene(); }, 'good'],
      ['Fica pra próxima', () => { say('k_bye', true); houseMenu(); }, 'ghost'],
    ]);
  }
  function grindScene() {
    setView('clarise'); setRoom('sink'); camReset();
    const W = RIG.world, K = R.ck, goal = camFocus(W[0] * 0.58, W[1] * 0.6, 1.3, W[0] / 2, W[1] * 0.58);
    let t = 0, beat = 0; K.wash = 0; say('k_grind', true);
    return Object.assign({}, sceneBase, {
      update(dt) {
        t += dt; beat -= dt;
        camEase(t < 3.4 ? goal : CAM0, Math.min(1, dt * 3));
        K.squash += ((t < 3.4 ? 1 : 0) - K.squash) * Math.min(1, dt * 5); K.sx = Math.sin(t * 4) * 1.5 * K.squash;
        if (beat <= 0 && t < 3.4) { beat = 0.6; skillBeat('grind'); }
        decayHip(dt, true);
        if (t >= 4.2) this.finish();
      },
      drawBack: drawWall,
      finish() { K.squash = 0; GAME = houseScene(true); say('k_after', true); houseMenu(); },
    });
  }

  /* ===================== CAMILA: MINA (RESGATE) E CASA (CORTINA) ===================== */
  // Resgate: nada sexual. Puxar pelas pernas no ritmo, girar o quadril para passar ar, água na pedra
  // quente e incentivo. Em casa, livre, ela mesma convida (atrás da cortina): tapas, toques, beijo,
  // encoxada, automático, clímax (sugestivo) e óleo. Depois do primeiro clímax ela vira amiga.
  const KM = D.camila, CM = R.cm;
  function drawSpr(c, key) { // sprite do atlas em coordenadas do mundo (acompanha a câmera)
    const sp = RIG.sprites[key], d = fxScale;
    if (!sp || !ATLAS_IMG) return;
    const p0 = camPt(sp.x, sp.y), p1 = camPt(sp.x + sp.w, sp.y + sp.h);
    c.imageSmoothingEnabled = false;
    c.drawImage(ATLAS_IMG, sp.u, sp.v, sp.w, sp.h, p0.x * d, p0.y * d, (p1.x - p0.x) * d, (p1.y - p0.y) * d);
  }
  function drawBg(key) { bctx.clearRect(0, 0, bg.width, bg.height); drawSpr(bctx, key); }
  function cmReset() { CM.pull = 0; CM.ang = 0; CM.circ = 0; CM.push = 0; CM.sx = 0; CM.dy = 0; CM.squash = 0; CM.shake = 0; CM.out = 0; }
  function cmDecay(dt, keepSquash) {
    const k = Math.min(1, dt * 7);
    CM.dy -= CM.dy * k; CM.sx -= CM.sx * Math.min(1, dt * 3); CM.pull -= CM.pull * Math.min(1, dt * 4);
    CM.circ = Math.max(0, CM.circ - dt * 0.8); CM.shake = Math.max(0, CM.shake - dt);
    if (!keepSquash) CM.squash = Math.max(0, CM.squash - dt * 2);
  }
  function enterPlace(make) {
    exitSala(); tray.hidden = true; $('#actions').hidden = true; ghud.hidden = false; GAME = make();
  }
  function leavePlace() {
    GAME = null; ghud.hidden = true; clarbar.hidden = true; clarbar.onclick = null; panel.hidden = true;
    $('#actions').hidden = false; camReset(); cmReset(); bctx.clearRect(0, 0, bg.width, bg.height);
    setView('front'); setRoom('room'); save(); say('hello', true);
  }
  function hudBars(rows) { // barras simples no canvas de efeitos
    const d = fxScale, x0 = SW * 0.3, w = SW * 0.6;
    ctx.textBaseline = 'middle';
    rows.forEach(([label, v, col], i) => {
      const y = 52 + i * 16;
      ctx.fillStyle = '#000a'; ctx.fillRect((x0 - 2) * d, (y - 2) * d, (w + 4) * d, 12 * d);
      ctx.fillStyle = col; ctx.fillRect(x0 * d, y * d, w * clamp(v, 0, 1) * d, 8 * d);
      ctx.font = `${11 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
      ctx.fillText(label, (x0 - 6) * d, (y + 4) * d);
    });
    ctx.textAlign = 'center';
  }
  function bigText(text, color, y) {
    const d = fxScale; ctx.font = `bold ${17 * d}px system-ui, sans-serif`; ctx.fillStyle = color; ctx.textAlign = 'center';
    ctx.fillText(text, SW / 2 * d, y * d);
  }
  function makeBar(defs) { // botões DOM (acessíveis); o texto só muda quando muda de verdade
    clarbar.replaceChildren();
    const btn = {}, labels = {};
    for (const k of Object.keys(defs)) { const b = document.createElement('button'); b.dataset.sk = k; clarbar.appendChild(b); btn[k] = b; }
    clarbar.hidden = false;
    return (state) => {
      for (const k in state) {
        const [txt, dis, on] = state[k];
        if (labels[k] !== txt) { labels[k] = txt; btn[k].textContent = txt; }
        btn[k].disabled = !!dis; btn[k].classList.toggle('on', !!on);
      }
    };
  }

  /* ---- mina: resgate ---- */
  function mineScene() {
    setView('camila_mina'); setRoom('mine'); camReset(); cmReset();
    const RS = KM.rescue, V = curView(), W = RIG.world;
    const hip = { x: W[0] * 0.55, y: W[1] * 0.62 };
    const G = { prog: 0, force: 100, heat: 0, oxy: 100, water: RS.water.charges, wT: 0, cheer: 0, hold: null, spin: null,
      over: false, win: false, overT: 0, fb: [], uiT: 0, airSaid: false, hotSaid: false };
    const pad = () => ({ x: SW - 50, y: 160, r: 34 }); // controle de giro (anel)
    const fb = (t, c) => G.fb.push({ text: t, t: 1, color: c });
    const bar = makeBar({ water: 1, cheer: 1 });
    const refresh = () => bar({
      water: [`💧 Água ×${G.water}`, G.water <= 0 || G.over],
      cheer: [`💪 Incentivar${G.cheer > 0 ? ' ' + Math.ceil(G.cheer) + 's' : ''}`, G.cheer > 0 || G.over],
    });
    clarbar.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled || G.over) return;
      if (b.dataset.sk === 'water' && G.water > 0) { // joga água na pedra quente em volta da cintura
        G.water--; G.heat = Math.max(0, G.heat - RS.water.cool); G.hotSaid = false; say('m_water', true); SFX.play('eat');
        for (let i = 0; i < 8; i++) { const c = worldToCss(W[0] * (0.2 + Math.random() * 0.3), W[1] * (0.45 + Math.random() * 0.12)); spawn('drop', c.x, c.y, (Math.random() - 0.5) * 60, -60, 0.8); spawn('steam', c.x, c.y - 10, 0, -40, 1.2); }
      } else if (b.dataset.sk === 'cheer' && G.cheer <= 0) {
        G.cheer = RS.cheer.cd; G.force = Math.min(100, G.force + RS.cheer.force); say('m_cheer', true); SFX.play('pat');
        const c = worldToCss(hip.x, hip.y - 40); spawn('heart', c.x, c.y, 0, -60, 1);
      }
      refresh();
    };
    function end(win) {
      G.over = true; G.win = win; G.overT = win ? 2.4 : 1.6; G.hold = G.spin = null;
      say(win ? 'm_free' : 'm_fail', true); SFX.play(win ? 'coin' : 'miss'); refresh();
    }
    say('m_help', true); refresh(); gscore.textContent = '⛏️'; glives.textContent = '';
    return {
      update(dt) {
        for (const f of G.fb) f.t -= dt; G.fb = G.fb.filter((f) => f.t > 0);
        camEase(CAM0, Math.min(1, dt * 3));
        G.uiT -= dt; if (G.uiT <= 0) { G.uiT = 0.25; refresh(); }
        if (G.over) {
          if (G.win) { CM.out = Math.min(1, CM.out + dt * 0.8); } // ela desliza para fora da fenda
          cmDecay(dt); if ((G.overT -= dt) <= 0) this.finish(); return;
        }
        G.cheer = Math.max(0, G.cheer - dt);
        G.force = Math.min(100, G.force + RS.forceRegen * dt);
        G.heat = Math.max(0, G.heat - RS.heatCool * dt);
        G.wT += dt; if (G.wT >= RS.water.refill && G.water < RS.water.charges) { G.wT = 0; G.water++; }
        G.oxy -= RS.oxyDrain * dt;
        if (G.oxy < 45 && !G.airSaid) { G.airSaid = true; say('m_air', true); }
        if (G.heat >= 80 && !G.hotSaid) { G.hotSaid = true; say('m_hot', true); SFX.play('warn'); }
        if (G.heat >= 100) { G.heat = 70; G.prog = Math.max(0, G.prog - 10); fb('A pedra travou! −10', '#ff8a5c'); SP.thigh_l.kick(0, -120); }
        cmDecay(dt);
        if (G.prog >= 100) end(true); else if (G.oxy <= 0) { G.oxy = 0; end(false); }
      },
      drawBack() { drawBg('m_mine_bg'); },
      drawFront() {
        drawSpr(ctx, 'm_mine_rim'); // a borda da rocha fica na frente da cintura
        const d = fxScale;
        hudBars([[`🧗 ${Math.floor(G.prog)}%`, G.prog / 100, '#7cf29a'], ['🫁 Ar', G.oxy / 100, G.oxy < 30 ? '#ff5c7a' : '#7ce0f2'],
          ['🔥 Pedra', G.heat / 100, '#ff8a5c'], ['💪 Força', G.force / 100, '#ffd35c']]);
        // anel de ritmo nas pernas: puxe quando ele fechar (verde)
        const ph = (R.t % KM.rescue.pullBeat) / KM.rescue.pullBeat, good = ph > 0.72;
        const c = worldToCss(hip.x, W[1] * 0.78);
        ctx.lineWidth = 3 * d; ctx.strokeStyle = good ? '#7cf29a' : '#ffffff88';
        ctx.beginPath(); ctx.arc(c.x * d, c.y * d, (14 + 46 * (1 - ph)) * d, 0, 6.283); ctx.stroke();
        ctx.strokeStyle = '#7cf29a55'; ctx.beginPath(); ctx.arc(c.x * d, c.y * d, 20 * d, 0, 6.283); ctx.stroke();
        // controle de giro
        const P = pad();
        ctx.lineWidth = 6 * d; ctx.strokeStyle = G.oxy < 45 ? '#7ce0f2' : '#7ce0f266';
        ctx.beginPath(); ctx.arc(P.x * d, P.y * d, P.r * d, 0, 6.283); ctx.stroke();
        ctx.font = `${18 * d}px system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('🔄', P.x * d, P.y * d);
        if (G.spin) { const a = G.spin.a; ctx.fillStyle = '#7ce0f2'; ctx.beginPath(); ctx.arc((P.x + Math.cos(a) * P.r) * d, (P.y + Math.sin(a) * P.r) * d, 8 * d, 0, 6.283); ctx.fill(); }
        if (G.hold) {
          const f = clamp((performance.now() - G.hold.t0) / 1000 / HOLD_FULL, 0.15, 1), p = clientToCss(G.hold.cx, G.hold.cy);
          ctx.lineWidth = 4 * d; ctx.strokeStyle = f >= 1 ? '#ffd35c' : '#ffffffaa';
          ctx.beginPath(); ctx.arc(p.x * d, p.y * d, 26 * d, -1.571, -1.571 + f * 6.283); ctx.stroke();
        }
        ctx.font = `bold ${18 * d}px system-ui, sans-serif`;
        for (const f of G.fb) { ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.fillText(f.text, SW / 2 * d, (SH * 0.3 - (1 - f.t) * 30) * d); }
        ctx.globalAlpha = 1;
      },
      down(e) {
        if (G.over) return;
        const p = clientToCss(e.clientX, e.clientY), P = pad();
        if (Math.hypot(p.x - P.x, p.y - P.y) < P.r + 26) { // girar: arraste em volta do anel
          G.spin = { a: Math.atan2(p.y - P.y, p.x - P.x), acc: 0 }; stage.setPointerCapture(e.pointerId); return;
        }
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y), z = hit ? zoneOf(hit) : null;
        if (!hit) return;
        if (z === 'glute_l' || z === 'glute_r') { fb('Puxe pelas pernas!', '#ffd0e6'); return; }
        G.hold = { zone: w.x < RIG.world[0] * 0.55 ? 'thigh_l' : 'thigh_r', t0: performance.now(), cx: e.clientX, cy: e.clientY };
        stage.setPointerCapture(e.pointerId);
      },
      move(e) {
        if (G.hold) { G.hold.cx = e.clientX; G.hold.cy = e.clientY; }
        if (!G.spin) return;
        const p = clientToCss(e.clientX, e.clientY), P = pad(), a = Math.atan2(p.y - P.y, p.x - P.x);
        let da = a - G.spin.a; if (da > Math.PI) da -= 6.283; if (da < -Math.PI) da += 6.283;
        G.spin.a = a; G.spin.acc += Math.abs(da);
        CM.ang += da; CM.circ = Math.min(1, CM.circ + Math.abs(da) * 0.3); // ela gira o quadril junto
        if (G.spin.acc >= 6.283) {
          G.spin.acc -= 6.283; G.oxy = Math.min(100, G.oxy + KM.rescue.oxyTurn); G.airSaid = false;
          G.prog = Math.min(100, G.prog + 1.5); say('m_spin'); SFX.play('tap');
        }
      },
      up() {
        if (G.spin) { G.spin = null; return; }
        const h = G.hold; G.hold = null;
        if (!h || G.over) return;
        const RS = KM.rescue, f = clamp((performance.now() - h.t0) / 1000 / HOLD_FULL, 0.15, 1);
        const cost = RS.pullCost[0] + (RS.pullCost[1] - RS.pullCost[0]) * f;
        if (G.force < cost) { fb('Sem força! Incentive', '#ffd35c'); SFX.play('miss'); return; }
        G.force -= cost;
        const good = (R.t % RS.pullBeat) / RS.pullBeat > 0.72;
        const gain = good ? RS.pullGood[0] + (RS.pullGood[1] - RS.pullGood[0]) * f : RS.pullBad;
        G.prog = Math.min(100, G.prog + gain);
        G.heat += RS.heatPerPull[0] + (RS.heatPerPull[1] - RS.heatPerPull[0]) * f;
        CM.pull = 0.4 + f; SP[h.zone].kick(0, -140 - 160 * f); SP.glute_l.kick(0, 90 * f); SP.glute_r.kick(0, 90 * f);
        SFX.play(good ? 'thump' : 'miss');
        fb(good ? `Puxão! +${gain.toFixed(0)}%` : 'Fora do ritmo', good ? '#7cf29a' : '#ffd0e6');
        say(good ? 'm_pull' : 'm_bad');
      },
      cancel() { G.hold = G.spin = null; },
      finish() {
        clarbar.hidden = true; clarbar.onclick = null;
        if (G.win && !S.camRescued) { S.camRescued = true; save(); }
        cmReset();
        GAME = Object.assign({}, sceneBase, { update() {}, drawBack() { drawBg('m_mine_bg'); }, drawFront() { drawSpr(ctx, 'm_mine_rim'); }, finish() { leavePlace(); } });
        if (G.win) return showPanel('Camila está livre! 🎉', ['"Passa lá em casa depois, quero te agradecer direito~"', 'Nova casa no mapa: 🏘️ Camila.'],
          [['🏘️ Ir para a casa dela', () => enterPlace(() => camHouse(false)), 'good'], ['🗺️ Mapa', () => { leavePlace(); openMap(); }, 'ghost']]);
        showPanel('Ela precisa descansar', ['Puxe pelas pernas quando o anel fechar (verde), gire o 🔄 para dar ar a ela e jogue água quando a pedra esquentar.'],
          [['Tentar de novo', () => enterPlace(mineScene), 'good'], ['🗺️ Mapa', () => { leavePlace(); openMap(); }, 'ghost']]);
      },
    };
  }

  /* ---- casa da Camila ---- */
  function camHouse(quiet) {
    setView('camila_pe'); setRoom('camhouse'); camReset(); cmReset(); bctx.clearRect(0, 0, bg.width, bg.height);
    gscore.textContent = S.camBest ? '⭐ ' + S.camBest : ''; glives.textContent = '';
    if (!quiet) say(S.camFriend ? 'm_hello' : 'm_invite', true);
    let menuT = quiet ? 0 : 1.6;
    return Object.assign({}, sceneBase, {
      update(dt) { if (menuT > 0 && (menuT -= dt) <= 0) camMenu(); },
      down(e) {
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y); if (!hit) return;
        const z = zoneOf(hit);
        if (JIGGLE[z]) { SP[z].boost(3); SP[z].kick((Math.random() - 0.5) * 60, 160); say('m_touch'); SFX.play('huh'); }
        else { SP.head.kick(0.6, 0); say('m_hello'); SFX.play('pat'); }
      },
      finish() { say('m_bye', true); leavePlace(); },
    });
  }
  function camMenu() {
    showPanel('Casa da Camila', [S.camFriend ? '💜 Amiga · recorde ' + S.camBest : '"Quero te agradecer... do meu jeito~"'], [
      ['🎭 Atrás da cortina', () => showPanel('Camila', [D.lines.m_invite[0], 'Ela pode pedir calma ou óleo a qualquer momento: respeite o pedido dela.'],
        [['Quero! 😊', () => { GAME = curtainGame(); }, 'good'], ['Agora não', camMenu, 'ghost']]), 'good'],
      famBtn(S.camFriend, 'fique amigo dela', () => friendFam('camila_cortina', 'camila', 'Camila', () => { setView('camila_pe'); camMenu(); })),
      ['🗺️ Voltar ao mapa', () => { leavePlace(); openMap(); }, 'ghost'],
    ]);
  }

  /* ---- atrás da cortina: ela convida ---- */
  function curtainGame() {
    setView('camila_cortina'); setRoom('curtain'); camReset(); cmReset();
    const H = KM.home, W = RIG.world, V = curView();
    const G = { pts: 0, climax: 0, heat: 0, skill: 40, hold: null, oil: false, rub: null, auto: false, grindT: 0, beat: 0, side: 1,
      kissCd: 0, calmT: 0, hotLock: false, recent: [], count: 0, fb: [], uiT: 0, flash: 0 };
    const fb = (t, c) => G.fb.push({ text: t, t: 1, color: c });
    const bar = makeBar({ kiss: 1, grind: 1, auto: 1, oil: 1 });
    const refresh = () => {
      bar({
        kiss: [`😘 Beijo${G.kissCd > 0 ? ' ' + Math.ceil(G.kissCd) + 's' : ''}`, G.kissCd > 0],
        grind: [`🫂 Encoxar ${H.grind.cost}⚡`, G.grindT > 0 || G.skill < H.grind.cost || G.hotLock, G.grindT > 0],
        auto: [G.auto ? '⏸️ Automático' : '🔁 Automático', false, G.auto],
        oil: ['🧴 Óleo', false, G.oil],
      });
      gscore.textContent = `⭐ ${G.pts}  ♥ ${G.count}`;
    };
    clarbar.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const k = b.dataset.sk;
      if (k === 'kiss') { // ela inclina a cabeça para fora da cortina
        G.kissCd = 4; G.skill = Math.min(100, G.skill + H.skillGain.kiss); G.climax += 2; G.pts += H.kissPts;
        say('m_kiss', true); SFX.play('kiss'); const c = worldToCss(V.head[0], V.head[1]); for (let i = 0; i < 3; i++) spawn('kiss', c.x, c.y, (Math.random() - 0.5) * 40, -60, 1);
      } else if (k === 'grind' && G.skill >= H.grind.cost && !G.hotLock) {
        G.skill -= H.grind.cost; G.grindT = H.grind.dur; G.beat = 0; say('m_grind', true);
      } else if (k === 'auto') { G.auto = !G.auto; if (G.auto) say('m_auto', true); }
      else if (k === 'oil') G.oil = !G.oil;
      refresh();
    };
    function climax() {
      G.count++; G.climax = 0; G.heat = H.heat.max; G.hotLock = true; G.pts += 50; G.flash = 1;
      CM.shake = 2.2; G.grindT = 0; G.auto = false;
      say('m_climax', true); SFX.play('sigh'); burst('heart', 10, W[0] * 0.55, W[1] * 0.5);
      fb('CLÍMAX! ♥ +50', '#ff8fc8'); fb('Passe 🧴 óleo para esfriar', '#ffd35c'); G.oil = true;
    }
    say('m_start', true); refresh();
    return {
      update(dt) {
        for (const f of G.fb) f.t -= dt * 0.8; G.fb = G.fb.filter((f) => f.t > 0);
        camEase(CAM0, Math.min(1, dt * 3));
        G.kissCd = Math.max(0, G.kissCd - dt); G.calmT = Math.max(0, G.calmT - dt); G.flash = Math.max(0, G.flash - dt * 1.5);
        G.uiT -= dt; if (G.uiT <= 0) { G.uiT = 0.25; refresh(); }
        let keep = false;
        if (CM.shake > 0) { // clímax: tremor forte nos glúteos e coxas
          if (Math.random() < dt * 14) { SP.glute_l.kick((Math.random() - 0.5) * 120, -200); SP.glute_r.kick((Math.random() - 0.5) * 120, -200); SP.thigh_l.kick(0, -80); SP.thigh_r.kick(0, -80); }
        } else if (G.grindT > 0) { // encoxada / dry humping: empurrões ritmados (ela no controle do ritmo)
          G.grindT -= dt; G.beat -= dt; keep = true;
          CM.squash += (1 - CM.squash) * Math.min(1, dt * 6);
          G.climax += H.grind.climax * dt; G.heat += H.heat.grind * dt;
          if (G.beat <= 0) { G.beat = 0.42; CM.dy = 4; SP.glute_l.boost(4); SP.glute_r.boost(4); SP.glute_l.kick(0, -300); SP.glute_r.kick(0, -280); SP.thigh_l.kick(0, -80); SP.thigh_r.kick(0, -80);
            if (Math.random() < 0.35) SFX.play('sigh'); if (Math.random() < 0.5) { const c = worldToCss(W[0] * (0.45 + Math.random() * 0.3), W[1] * 0.45); spawn('heart', c.x, c.y, 0, -70, 1); } }
        } else if (G.auto && !G.hotLock) { // rebolado automático
          G.beat -= dt; G.climax += H.climax.auto * dt; G.heat += H.heat.auto * dt;
          if (G.beat <= 0) { G.beat = 0.24; G.side = -G.side; SP.glute_l.boost(4); SP.glute_r.boost(4);
            SP.glute_l.kick(G.side * 80, -300); SP.glute_r.kick(-G.side * 80, -240); CM.sx = G.side * 2.5; CM.dy = -3; }
        }
        cmDecay(dt, keep);
        if (G.oil && G.rub) { // óleo: esfregar nos glúteos esfria
          G.heat = Math.max(0, G.heat - H.heat.oil * dt * Math.min(1, G.rub.v / 200)); G.rub.v *= Math.max(0, 1 - dt * 4);
          if (Math.random() < dt * 10) { const c = clientToCss(G.rub.cx, G.rub.cy); spawn('sparkle', c.x, c.y, (Math.random() - 0.5) * 40, -30, 0.7); }
        }
        if (G.hotLock && G.heat < 40) { G.hotLock = false; say('m_oil', true); SFX.play('coin'); }
        if (!G.hotLock && G.heat >= H.heat.max) { G.hotLock = true; G.auto = false; G.grindT = 0; say('m_hot2', true); SFX.play('warn'); G.oil = true; }
        G.heat = clamp(G.heat, 0, H.heat.max);
        if (G.climax >= 100 && !G.hotLock) climax();
        G.climax = Math.min(100, G.climax);
      },
      drawBack() { drawBg('m_curtain_bg'); },
      drawFront() {
        const d = fxScale;
        if (G.flash > 0) { ctx.fillStyle = `rgba(255,120,190,${G.flash * 0.35})`; ctx.fillRect(0, 0, SW * d, SH * d); }
        hudBars([['♥ Clímax', G.climax / 100, '#ff8fc8'], ['🔥 Calor', G.heat / H.heat.max, G.hotLock ? '#ff5c7a' : '#ff8a5c'], ['⚡ Habilidade', G.skill / 100, '#ffd35c']]);
        if (G.hotLock) bigText('🧴 Passe óleo nos glúteos', '#ffd35c', SH * 0.22);
        else if (G.calmT > 0) bigText(`Calma... ${Math.ceil(G.calmT)}`, '#ffd35c', SH * 0.22);
        else if (G.grindT > 0) bigText('🫂 Encoxada!', '#ff8fc8', SH * 0.22);
        else if (G.oil) bigText('🧴 modo óleo: esfregue', '#ffe08a', SH * 0.22);
        if (G.hold) {
          const f = clamp((performance.now() - G.hold.t0) / 1000 / HOLD_FULL, 0.15, 1), p = clientToCss(G.hold.cx, G.hold.cy);
          ctx.lineWidth = 4 * d; ctx.strokeStyle = f >= 1 ? '#ff4d6d' : '#ffd0e6';
          ctx.beginPath(); ctx.arc(p.x * d, p.y * d, 26 * d, -1.571, -1.571 + f * 6.283); ctx.stroke();
        }
        ctx.font = `bold ${18 * d}px system-ui, sans-serif`;
        G.fb.forEach((f, i) => { ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.fillText(f.text, SW / 2 * d, (SH * 0.3 + i * 22 - (1 - f.t) * 20) * d); });
        ctx.globalAlpha = 1;
      },
      down(e) {
        const w = clientToWorld(e.clientX, e.clientY), hit = hitTest(w.x, w.y), z = hit ? zoneOf(hit) : null;
        if (!JIGGLE[z] || z === 'chest') return;
        stage.setPointerCapture(e.pointerId);
        if (G.oil) { G.rub = { cx: e.clientX, cy: e.clientY, v: 0, zone: z }; return; }
        if (G.hotLock) return say('m_hot2');
        if (G.calmT > 0) return say('m_calm');
        G.hold = { zone: z, t0: performance.now(), cx: e.clientX, cy: e.clientY, wx: w.x, wy: w.y };
      },
      move(e) {
        if (G.hold) { G.hold.cx = e.clientX; G.hold.cy = e.clientY; }
        if (G.rub) {
          const v = Math.hypot(e.clientX - G.rub.cx, e.clientY - G.rub.cy);
          G.rub.v = Math.min(600, G.rub.v + v * 6); G.rub.cx = e.clientX; G.rub.cy = e.clientY;
          if (v > 3) { SP[G.rub.zone].tx = null; SP[G.rub.zone].kick((Math.random() - 0.5) * 30, 40); }
        }
      },
      up() {
        if (G.rub) { G.rub = null; return; }
        const h = G.hold; G.hold = null;
        if (!h) return;
        const t = (performance.now() - h.t0) / 1000;
        if (t < 0.18) { // toque leve (carinho)
          SP[h.zone].boost(2); SP[h.zone].kick((Math.random() - 0.5) * 50, 110);
          G.skill = Math.min(100, G.skill + H.skillGain.touch); G.climax += H.climax.touch; G.pts += H.touchPts;
          const c = worldToCss(h.wx, h.wy); spawn('heart', c.x, c.y, 0, -50, 0.8); say('m_touch'); SFX.play('squeeze');
        } else { // tapa carregado
          const f = clamp(t / HOLD_FULL, 0.15, 1);
          slapFx(h.zone, f, h.wx, h.wy); SP.glute_l.boost(2 + f * 3); SP.glute_r.boost(2 + f * 3); CM.dy = 2 + 3 * f;
          const pts = Math.round(H.slapPts[0] + (H.slapPts[1] - H.slapPts[0]) * f);
          G.pts += pts; fb('+' + pts, '#ffd0e6');
          G.skill = Math.min(100, G.skill + H.skillGain.slap * f); G.climax += H.climax.slap * (0.5 + f); G.heat += H.heat.slap * f;
          say('m_slap');
        }
        G.recent = G.recent.filter((x) => R.t - x < H.calm.window); G.recent.push(R.t);
        if (G.recent.length >= H.calm.slaps) { G.calmT = H.calm.pause; G.recent = []; say('m_calm', true); }
        refresh();
      },
      cancel() { G.hold = G.rub = null; },
      finish() {
        clarbar.hidden = true; clarbar.onclick = null;
        if (G.pts > S.camBest) S.camBest = G.pts;
        const friendNow = G.count >= H.goal && !S.camFriend;
        if (friendNow) S.camFriend = true;
        save(); cmReset();
        GAME = camHouse(true);
        if (friendNow) { say('m_friend', true); return showPanel('Camila agora é sua amiga 💜', [D.lines.m_friend[0]], [['Oba!', camMenu, 'good']]); }
        showPanel('Atrás da cortina', [`Pontos: ${G.pts} · recorde ${S.camBest}`, `♥ ${G.count}`], [['De novo', () => { GAME = curtainGame(); }, 'good'], ['Voltar', camMenu, 'ghost']]);
      },
    };
  }

  /* ===================== LOOP ===================== */
  let last = 0, acc = 0, needT = 0, saveT = 0, idleT = 12, gameBox = false;
  const STEP = 1 / 120;
  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (!!GAME !== gameBox) { // minigames foram feitos em pé: na tela deitada usam uma área em pé no centro
      gameBox = !!GAME; document.body.classList.toggle('gamebox', gameBox); layout();
    }
    if (LAB && LAB.active) { // laboratório na tela: só ele desenha (o resto pausa, menos as necessidades)
      LAB.frame(dt);
      needT += dt; if (needT >= 1) { applyNeeds(needT / 3600); needT = 0; hud(); }
      saveT += dt; if (saveT > 10) { saveT = 0; save(); }
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.hidden = true; }
      raf = requestAnimationFrame(frame); return;
    }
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
    // boca: abre quando a comida chega perto, depois mastiga (abre/fecha) e fecha
    let mouthT = 0;
    if (foodDrag && foodDrag.near) mouthT = 1;
    else if (R.chewT > 0) mouthT = R.chewT > 1.35 ? 1 : 0.15 + 0.55 * Math.abs(Math.sin(R.chewT * 11));
    R.mouth += (mouthT - R.mouth) * Math.min(1, dt * 18);
    // troca o peso de perna de vez em quando (gera balanço natural pela inércia)
    R.shiftT -= dt;
    if (R.shiftT <= 0 && !S.sleeping && !GAME && R.view !== 'fallen') { R.shiftT = 5 + Math.random() * 6; bounce(2 + Math.random() * 2); R.swayTarget = (Math.random() - 0.5) * 2; }
    R.sway += (R.swayTarget - R.sway) * Math.min(1, dt * 1.5);

    ctx.clearRect(0, 0, fx.width, fx.height);
    zoombox.hidden = !homeZoomOn();
    if (homeZoomOn()) { const k = Math.min(1, dt * 12); R.cam.s += (HZ.k - R.cam.s) * k; R.cam.x += (HZ.x - R.cam.x) * k; R.cam.y += (HZ.y - R.cam.y) * k; }
    if (GAME) { GAME.update(dt); if (GAME) GAME.drawBack(); }
    else if (R.mode === 'sala' && R.view === 'sit') { salaStep(dt); drawSala(); }
    if (S.sleeping && Math.random() < dt * 0.8) { const c = worldToCss(RIG.world[0] * 0.3, RIG.world[1] - 80); spawn('z', c.x, c.y, 10, -30, 2); }
    if (R.view === 'fallen' && Math.random() < dt * 2) { const h = headPoint(); const c = worldToCss(h.x, h.y); spawn('dizzy', c.x + (Math.random() - 0.5) * 40, c.y, (Math.random() - 0.5) * 30, -15, 1); }
    if (R.mode === 'bath' && Math.random() < dt * 25) spawn('drop', Math.random() * SW, -10, 0, 260 + Math.random() * 80, 2.5);

    // texto
    sayCooldown -= dt;
    if (bubbleT > 0) {
      bubbleT -= dt;
      if (bubbleT <= 0) bubble.hidden = true;
      else { const h = headPoint(); const c = worldToCss(h.x, h.y);
        // ao lado do rosto (não cobre a cara): direita se couber, senão esquerda
        if (!bubbleHalf) { bubble.style.left = '0px'; bubble.className = 'side-r'; bubbleHalf = Math.min(SW * 0.7, bubble.offsetWidth + 4); bubbleTall = bubble.offsetHeight; }
        const off = (46 / RIG.world[0]) * cssRect.w * R.cam.s, cy = c.y + (28 / RIG.world[1]) * cssRect.h * R.cam.s;
        const fitR = c.x + off + bubbleHalf <= SW, fitL = c.x - off - bubbleHalf >= 0;
        if (!fitR && !fitL) { // tela estreita: acima da cabeça, como antes
          bubble.className = ''; const hw = Math.min(SW / 2, bubbleHalf / 2 + 2);
          bubble.style.left = clamp(c.x, hw, SW - hw) + 'px'; bubble.style.top = clamp(c.y, (GAME ? 56 : 8) + bubbleTall, SH - 40) + 'px';
        } else {
          bubble.className = fitR ? 'side-r' : 'side-l';
          bubble.style.left = (fitR ? c.x + off : c.x - off) + 'px';
          bubble.style.top = clamp(cy, 40, SH - 30) + 'px';
        } }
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
    drawCharge();
    drawMouth();
    if (GAME) GAME.drawFront();
    partnerStep(dt); partnerDraw(false); partnerDraw(true);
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
  /* ---- ícones desenhados (sprite assets/icons.png, 64px cada; ordem = tools/icons.py) ---- */
  const ICON_NAMES = ['feed', 'bath', 'sleep', 'turn', 'love', 'sala', 'games', 'map', 'hand', 'sword', 'boom', 'bomb', 'gem'];
  const ICONS = { img: null, names: ICON_NAMES };
  function iconEl(name) { // <span class="ico"> com a posição do ícone no sprite
    const e = document.createElement('span'); e.className = 'ico';
    e.style.setProperty('--i', String(Math.max(0, ICON_NAMES.indexOf(name)))); return e;
  }
  function drawIcon(c, name, x, y, size) { // canvas 2D, centrado; false se o sprite não carregou
    const i = ICON_NAMES.indexOf(name); if (!ICONS.img || i < 0) return false;
    c.drawImage(ICONS.img, i * 64, 0, 64, 64, x - size / 2, y - size / 2, size, size); return true;
  }
  const TOY = new Image(); TOY.src = ASSETS.toyUrl || 'assets/toy.png'; // brinquedo rosa (Sala e Fuckable Ass)
  function loadIcons() {
    const url = ASSETS.iconsUrl || 'assets/icons.png', img = new Image();
    img.onload = () => {
      ICONS.img = img;
      document.documentElement.style.setProperty('--icons', `url("${url}")`);
      const map = { feed: 'feed', bath: 'bath', sleep: 'sleep', turn: 'turn', love: 'love', sala: 'sala', games: 'games', map: 'map' };
      for (const b of document.querySelectorAll('#actions button')) {
        const sp = b.querySelector('span'), k = map[b.dataset.act]; if (sp && k) sp.replaceWith(iconEl(k));
      }
    };
    img.src = url;
  }
  async function loadAssets() {
    const rig = ASSETS.rig || await (await fetch(ASSETS.rigUrl)).json();
    if (!ASSETS.nyxBack) {
      try { ASSETS.nyxBack = { cfg: await (await fetch('assets/nyx_back.json')).json(), url: 'assets/nyx_back.png' }; } catch (e) { /* sem o modo */ }
    }
    if (!ASSETS.robos) { // modo de desenvolvimento (game/index.html sem empacotar)
      try {
        const cfg = await (await fetch('assets/robos.json')).json(), urls = {};
        for (const id of Object.keys(cfg)) urls[id] = 'assets/robos/robo' + id.slice(1) + '.png';
        ASSETS.robos = { cfg, urls };
      } catch (e) { /* sem robôs: a Casa Mágica avisa */ }
    }
    const img = new Image();
    // onload (e não img.decode) para funcionar em navegadores antigos
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = ASSETS.atlasUrl; });
    return { rig, img };
  }
  function start({ rig, img }) {
    RIG = rig; ATLAS_IMG = img; atlasW = img.width; atlasH = img.height;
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

  loadIcons();
  loadAssets().then((a) => gate(() => start(a))).catch(() => toast('Erro ao carregar os arquivos do jogo.'));
})();
