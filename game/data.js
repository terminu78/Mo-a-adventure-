/* Dados do jogo: configurações e falas (pré-escritas, sem IA). */
'use strict';

window.MOA_DATA = Object.freeze({
  name: 'Nyx', // nome provisório — troque aqui

  // Velocidade das necessidades (pontos por hora real)
  decayPerHour: { fome: 8, higiene: 5, energia: 6 },
  sleepEnergyPerHour: 40,
  offlineCapHours: 48,

  foods: [
    { id: 'maca', icon: '🍎', fome: 12, humor: 2 },
    { id: 'onigiri', icon: '🍙', fome: 22, humor: 3 },
    { id: 'bolo', icon: '🍰', fome: 15, humor: 8 },
  ],

  // Afeição necessária por nível
  levelXp: 100,
  // A partir deste nível ela fica tímida (e não brava) com toques no corpo
  shyLevel: 3,

  lines: {
    hello: ['Oi! Senti sua falta.', 'Você voltou!', 'Pronto pra outra aventura?'],
    pat: ['Hehe~ gosto disso.', 'Continua...', 'Que carinho bom!', 'Hmm~'],
    wave: ['Oi oi!', 'Tô aqui!', 'E aí?'],
    shy: ['E-ei... assim eu fico sem graça.', 'Você é ousado, hein?', 'Hmph... só um pouquinho.'],
    annoyed: ['Ei! Mãos quietas!', 'A gente mal se conhece!', 'Calma aí!'],
    spam: ['Já chega, tá?!', 'Para com isso!'],
    tickle: ['Hihi! Cócegas não!', 'Para, hahaha!'],
    leg: ['Ei, cuidado com o pé!', 'Quer dançar?'],
    eat: ['Nhom nhom!', 'Delícia!', 'Valeu!'],
    full: ['Tô cheia...', 'Não cabe mais nada!'],
    bathStart: ['Hora do banho? Tá bom~'],
    bathDone: ['Que fresquinho!', 'Cheirosa de novo!'],
    sleep: ['Boa noite...', 'Zzz...'],
    wakeTired: ['Nããão... mais cinco minutos...'],
    wake: ['Bom dia! Dormi bem.'],
    hungry: ['Tô com fome...', 'Meu estômago tá roncando.'],
    dirty: ['Preciso de um banho...'],
    tired: ['Tô com sono...'],
    adventure: ['A aventura chega na próxima versão!'],
    levelUp: ['Acho que tô gostando de você...', 'A gente tá ficando mais próximos!'],
  },
});
