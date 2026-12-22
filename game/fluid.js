/* Fluidos de cenário (chuva, lama): gotas com gravidade + poça em colunas que escorre e nivela.
   Custo fixo: arrays tipados criados uma vez, sem alocação por quadro. Só interage com o chão. */
'use strict';
(() => {
  // flow = velocidade com que nivela, dry = px/s que seca, vol = altura que cada gota soma, thick = tamanho
  const KINDS = [
    { name: 'water', color: '#8fc7e8', g: 900, flow: 14, dry: 1.6, vol: 0.5, thick: 1.4 },
    { name: 'mud', color: '#6b4a35', g: 700, flow: 1.6, dry: 0.12, vol: 1.6, thick: 3 },
  ];
  const ID = { water: 0, mud: 1 };

  function create({ drops = 140, cols = 48, maxH = 14 } = {}) {
    const x = new Float32Array(drops), y = new Float32Array(drops), vx = new Float32Array(drops), vy = new Float32Array(drops);
    const kind = new Uint8Array(drops);
    let n = 0; // vivas ficam sempre em [0, n): remover = trocar com a última
    const pool = KINDS.map(() => new Float32Array(cols));
    const flux = new Float32Array(cols + 1);
    return {
      get count() { return n; },
      volume(k) { let s = 0; for (const h of pool[ID[k]]) s += h; return s; },
      emit(k, px, py, pvx, pvy) {
        if (n >= drops) return false; // teto: ignora, nunca cresce
        x[n] = px; y[n] = py; vx[n] = pvx; vy[n] = pvy; kind[n] = ID[k]; n++; return true;
      },
      // w = largura da tela, floor = y do chão, scroll = px/s do cenário
      step(dt, w, floor, scroll = 0) {
        for (let i = n - 1; i >= 0; i--) {
          const K = KINDS[kind[i]];
          vy[i] += K.g * dt; x[i] += (vx[i] - scroll) * dt; y[i] += vy[i] * dt;
          const inside = x[i] >= 0 && x[i] < w;
          if (y[i] < floor && x[i] > -40 && x[i] < w + 40) continue;
          if (inside) { const c = (x[i] / w * cols) | 0, h = pool[kind[i]]; h[c] = Math.min(maxH, h[c] + K.vol); }
          n--; x[i] = x[n]; y[i] = y[n]; vx[i] = vx[n]; vy[i] = vy[n]; kind[i] = kind[n];
        }
        for (let k = 0; k < KINDS.length; k++) {
          const K = KINDS[k], h = pool[k], r = Math.min(0.25, K.flow * dt); // <= 0.25 mantém estável
          for (let c = 1; c < cols; c++) flux[c] = (h[c - 1] - h[c]) * r;
          for (let c = 0; c < cols; c++) h[c] = Math.max(0, h[c] + flux[c] - flux[c + 1] - K.dry * dt);
        }
      },
      draw(c, d, w, floor) { // um único path por tipo (poucas chamadas de desenho)
        for (let k = 0; k < KINDS.length; k++) {
          const K = KINDS[k], h = pool[k], cw = w / cols;
          c.fillStyle = K.color; c.globalAlpha = k === ID.water ? 0.55 : 1;
          c.beginPath(); c.moveTo(0, (floor + 3) * d);
          for (let i = 0; i < cols; i++) c.lineTo((i + 0.5) * cw * d, (floor + 3 - (h[i] > 0.05 ? h[i] + 3 : 0)) * d);
          c.lineTo(w * d, (floor + 3) * d);
          for (let i = 0; i < n; i++) if (kind[i] === k) {
            const len = K.thick + Math.min(9, Math.abs(vy[i]) * 0.014); // gota estica com a queda
            c.rect(x[i] * d, y[i] * d, K.thick * d, len * d);
          }
          c.fill();
        }
        c.globalAlpha = 1;
      },
    };
  }
  window.MoaFluid = Object.freeze({ create });
})();
