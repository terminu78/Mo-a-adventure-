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

  // Interações por bondade (karma +) e maldade (karma -). cooldown em segundos (recompensa cheia)
  love: {
    kiss: { level: 2, karma: 10, cooldown: 60 },
    dance: { level: 3, karma: 25, cooldown: 120 },
    love: { level: 4, karma: 45, humor: 60, cooldown: 300 },
    prank: { level: 1, karma: -100, cooldown: 20 },
    steal: { karma: -30 },
  },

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
    slapLike: ['Ai! Seu bobo...', 'Hmph... de novo e eu me viro!', 'Ei! ...não foi tão ruim.'],
    slapHard: ['AI! Essa doeu!', 'Nossa, que força!', 'Vai ficar marca, sabia?!'],
    slapAnnoyed: ['Ei! Não somos tão íntimos!', 'Quem te deu essa liberdade?!', 'Mais um e você apanha!'],
    squeezeHard: ['Ah! Devagar...', 'C-calma aí!', 'Assim aperta demais!'],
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
    kiss: ['Mwah~'],
    afterKiss: ['Hehe... de novo?', 'Meu coração tá disparado!', 'Isso foi... bom.'],
    danceStart: ['Senta aí e só olha~', 'Essa é só pra você.'],
    danceEnd: ['Gostou do show?', 'Fiquei até com calor...'],
    loveStart: ['Vem... fecha a cortina.', 'Só nós dois agora...'],
    afterLove: ['Isso foi perfeito...', 'Fica comigo mais um pouco?', 'Eu te amo, sabia?'],
    scared: ['AAAH!', 'Que susto!!'],
    prankAngry: ['Muito engraçado, hein?! Hmph!', 'Faz isso de novo e você vai ver!'],
    stolen: ['Ei! Esse lanche era meu!', 'Devolve!! Que maldade!'],
    rhythmStart: ['Dança comigo! Toca na pista quando a nota chegar no círculo!'],
    trenchStart: ['Segura pra eu rastejar... e solta quando vierem os tiros!'],
    trenchHit: ['Ai! Me abaixa!', 'Essa passou perto!'],
    trenchWin: ['Conseguimos atravessar!', 'Ufa! Que trincheira!'],
    hideStart: ['Tem um monstro aqui... me ajuda a pegar as chaves sem ele me ver!'],
    hideCaught: ['Ele me viu!', 'Aaah! Corre!'],
    hideDoor: ['Achei todas! A porta, rápido!'],
    hideWin: ['Escapamos! Meu coração tá a mil!'],
    tooTired: ['Tô cansada demais pra brincar...', 'Preciso descansar antes.'],
    levelUp: ['Acho que tô gostando de você...', 'A gente tá ficando mais próximos!'],
  },
});
