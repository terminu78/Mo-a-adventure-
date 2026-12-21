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

  // Minigames: custo por partida, energia mínima e teto de afeição ganha
  games: { energyCost: 12, hungerCost: 6, minEnergy: 15, maxXp: 40 },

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
    back: ['Ei, o que tem nas minhas costas?', 'Tá olhando o quê, hein?', 'Hm? Que foi?'],
    backShy: ['N-não fica olhando assim...', 'Hmph... só porque é você.', 'Que ousadia!'],
    backAnnoyed: ['Ei! Por trás não vale!', 'Mão boba, é?!', 'Olha onde põe a mão!'],
    turnBack: ['Assim? Tá bom...', 'Gostou da vista?'],
    turnFront: ['Pronto, voltei!', 'Melhor de frente, né?'],
    faint: ['Tô... tonta...', 'Sem... energia...'],
    helping: ['Mais um pouco...', 'Me ajuda a levantar...'],
    helped: ['Ufa, obrigada!', 'Você me salvou!'],
    cheer: ['Isso aí!', 'Somos uma ótima dupla!', 'Uhuul!'],
    runStart: ['Vamos correr! Desliza pros lados e pra cima pra pular!'],
    runHit: ['Ai!', 'Ouch!', 'Essa doeu!'],
    gameOver: ['Ai ai... caí...'],
    gameOverTalk: ['Na próxima a gente vai melhor!', 'Foi divertido mesmo assim!'],
    starStart: ['Pega as estrelas pra mim! Cuidado com as bombas!'],
    tooTired: ['Tô cansada demais pra brincar...', 'Preciso descansar antes.'],
    levelUp: ['Acho que tô gostando de você...', 'A gente tá ficando mais próximos!'],
  },
});
