/* Parceiro opcional nos minigames e na Casa Mágica (escolha no botão 👤):
 *   1 = silhueta masculina translúcida que encosta e encoxa (desenhada NA FRENTE dela)
 *   2 = cilindro translúcido (desenhado ATRÁS dela: a ponta some no corpo, sem nada explícito)
 * Só desenho em canvas 2D; quem chama informa o ponto do quadril, o tamanho e a fase (0 longe .. 1 encostado).
 */
'use strict';
window.MoaPartner = (() => {
  const NAMES = ['Desligado', 'Silhueta', 'Cilindro'];
  // cilindro: entra pela direita, na diagonal; d = 0 fora, 1 dentro (parte escondida atrás dela)
  function cylinder(c, hx, hy, size, d) {
    const r = size * 0.045, ang = -0.35, ux = Math.cos(ang), uy = Math.sin(ang);
    const out = size * 0.32, inside = size * 0.14;
    const tip = out * (1 - d) - inside * d; // distância da ponta até o quadril, ao longo do eixo
    const tx = hx + ux * tip, ty = hy + uy * tip, len = size * 1.6;
    c.save(); c.translate(tx, ty); c.rotate(ang);
    const g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, 'rgba(200,240,255,0.55)'); g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.6, 'rgba(160,210,255,0.4)'); g.addColorStop(1, 'rgba(120,170,255,0.55)');
    c.fillStyle = g; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = Math.max(1, size * 0.004);
    c.beginPath(); c.moveTo(len, -r); c.lineTo(0, -r); c.ellipse(0, 0, r * 0.45, r, 0, -Math.PI / 2, Math.PI / 2, true);
    c.lineTo(len, r); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(r * 0.6, -r * 0.55, len, r * 0.18); // brilho
    c.restore();
  }
  // silhueta: quadril dele no quadril dela; d aproxima (cresce e encosta), bob = balanço
  function man(c, hx, hy, size, d, flip, alpha) {
    const k = size * (1 + 0.06 * d), push = (1 - d) * size * 0.08;
    c.save(); c.translate(hx + (flip ? -push : push), hy + push * 0.3); c.scale(flip ? -k : k, k);
    c.globalAlpha = alpha || 0.6;
    c.fillStyle = '#0b0614'; c.strokeStyle = '#ff7ad0'; c.lineWidth = 0.006;
    c.beginPath(); // tronco (ombros largos) -> cintura -> quadril -> coxas
    c.moveTo(-0.27, -0.62); c.quadraticCurveTo(0, -0.7, 0.27, -0.62);
    c.lineTo(0.2, -0.3); c.quadraticCurveTo(0.17, -0.12, 0.2, 0.02);
    c.quadraticCurveTo(0.22, 0.25, 0.15, 0.5); c.lineTo(0.04, 0.5); c.lineTo(0.02, 0.16);
    c.lineTo(-0.02, 0.16); c.lineTo(-0.04, 0.5); c.lineTo(-0.15, 0.5);
    c.quadraticCurveTo(-0.22, 0.25, -0.2, 0.02); c.quadraticCurveTo(-0.17, -0.12, -0.2, -0.3); c.closePath();
    c.fill(); c.stroke();
    c.restore();
  }
  // vista de trás (modo Fuckable Ass): o cilindro vem da frente (do jogador) até o ponto (tx,ty);
  // a ponta some ao entrar: só se desenha da base até o ponto de entrada
  function cylinderFront(c, tx, ty, bx, by, size, d) {
    const ang = Math.atan2(ty - by, tx - bx), L = Math.hypot(tx - bx, ty - by);
    const out = size * 0.18 * (1 - d); // quanto falta para encostar
    const r0 = size * 0.075, r1 = size * 0.05; // base perto do jogador (maior) -> ponta
    c.save(); c.translate(bx, by); c.rotate(ang);
    const len = L - out;
    const g = c.createLinearGradient(0, -r0, 0, r0);
    g.addColorStop(0, 'rgba(200,240,255,0.5)'); g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.65, 'rgba(160,210,255,0.35)'); g.addColorStop(1, 'rgba(120,170,255,0.5)');
    c.fillStyle = g; c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = Math.max(1, size * 0.004);
    c.beginPath(); c.moveTo(0, -r0); c.lineTo(len, -r1);
    if (out > 1) c.ellipse(len, 0, r1 * 0.5, r1, 0, -Math.PI / 2, Math.PI / 2); else c.lineTo(len, r1);
    c.lineTo(0, r0); c.closePath(); c.fill(); c.stroke();
    if (out <= 1) { c.fillStyle = 'rgba(255,200,240,0.35)'; c.beginPath(); c.ellipse(len, 0, r1 * 0.45, r1 * 1.05, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
  // vista de trás: quadril e coxas dele, perto da câmera, subindo até ela
  function manFront(c, tx, ty, size, d, alpha) {
    const k = size * (1.05 + 0.1 * d), y = ty + size * (0.22 - 0.16 * d);
    c.save(); c.translate(tx, y); c.scale(k, k); c.globalAlpha = alpha;
    c.fillStyle = '#0b0614'; c.strokeStyle = '#ff7ad0'; c.lineWidth = 0.005;
    c.beginPath(); // barriga/quadril (em cima) e as duas coxas abrindo para baixo
    c.moveTo(-0.3, -0.05); c.quadraticCurveTo(0, -0.16, 0.3, -0.05);
    c.quadraticCurveTo(0.42, 0.2, 0.5, 0.7); c.lineTo(0.2, 0.7); c.quadraticCurveTo(0.08, 0.32, 0, 0.22);
    c.quadraticCurveTo(-0.08, 0.32, -0.2, 0.7); c.lineTo(-0.5, 0.7); c.quadraticCurveTo(-0.42, 0.2, -0.3, -0.05);
    c.closePath(); c.fill(); c.stroke();
    c.restore();
  }
  // brinquedo (imagem, ponta para cima) vindo da frente até a entrada; a parte que "entrou" não aparece
  function toyFront(c, img, tx, ty, bx, by, size, d) {
    const ang = Math.atan2(ty - by, tx - bx), Lb = Math.hypot(tx - bx, ty - by);
    const len = size * 0.62, wd = len * img.naturalWidth / img.naturalHeight;
    const tip = Lb - size * 0.2 * (1 - d) + len * 0.38 * d; // distância da base da tela até a ponta
    c.save(); c.translate(bx, by); c.rotate(ang + Math.PI / 2); // eixo "para cima" = rumo à entrada
    c.beginPath(); c.rect(-wd, -Lb, wd * 2, Lb + size); c.clip(); // nada além da entrada
    c.imageSmoothingEnabled = true; c.globalAlpha = 0.95;
    c.drawImage(img, -wd / 2, -tip, wd, len);
    c.restore();
  }
  return { NAMES, cylinder, man, cylinderFront, manFront, toyFront };
})();
