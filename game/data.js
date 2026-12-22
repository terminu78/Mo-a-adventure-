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
    couple: { level: 4, karma: 45 }, // minigame "Pedidos dela" (casal)
    prank: { level: 1, karma: -100, cooldown: 20 },
    steal: { karma: -30 },
  },

  // Sala: modos em que ela senta sozinha, liberados pelo nível de amor
  // period = segundos entre quicadas, height = altura (0..1), sway = rebolado
  sala: {
    modes: [
      { id: 'soft', name: 'Sentadinha', level: 3, period: 1.5, height: 0.3, sway: 0 },
      { id: 'sway', name: 'Rebolado', level: 4, period: 1.1, height: 0.35, sway: 1 },
      { id: 'bounce', name: 'Quicada', level: 5, period: 0.75, height: 0.7, sway: 0.5 },
    ],
  },

  // Moedas: ganhas nos minigames (proporcional à afeição ganha) e no bônus diário
  coins: { start: 50, perXp: 1.5, perGame: 5, maxPerGame: 60, daily: 25 },

  // Robôs compráveis: poses = vistas do atlas (tools/robots.py)
  robots: [
    { id: 'ametista', name: 'Ametista', price: 120, poses: ['rb_ametista'] },
    { id: 'prata', name: 'Prata', price: 180, poses: ['rb_prata'] },
    { id: 'neon', name: 'Neon', price: 240, poses: ['rb_neon'] },
    { id: 'uva', name: 'Uva', price: 260, poses: ['rb_uva'] },
    { id: 'onix', name: 'Ônix', price: 280, poses: ['rb_onix'] },
    { id: 'lilas', name: 'Lilás', price: 300, poses: ['rb_lilas'] },
    { id: 'ametrina', name: 'Ametrina', price: 320, poses: ['rb_ametrina'] },
    { id: 'porcelana', name: 'Porcelana', price: 340, poses: ['rb_porcelana'] },
    { id: 'jade', name: 'Jade', price: 360, poses: ['rb_jade'] },
    { id: 'cristal', name: 'Cristal', price: 380, poses: ['rb_cristal'] },
    { id: 'rubi', name: 'Rubi', price: 400, poses: ['rb_rubi'] },
    { id: 'iris', name: 'Íris', price: 420, poses: ['rb_iris'] },
    { id: 'coral', name: 'Coral', price: 440, poses: ['rb_coral'] },
    { id: 'noturna', name: 'Noturna', price: 450, poses: ['rb_noturna'] },
    { id: 'lavanda', name: 'Lavanda', price: 500, poses: ['rb_lavanda'] },
    { id: 'esmeralda', name: 'Esmeralda', price: 600, poses: ['rb_esm1', 'rb_esm2', 'rb_esm3', 'rb_esm4', 'rb_esm5', 'rb_esm6', 'rb_esm7', 'rb_esm8'] },
  ],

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
    coupleStart: ['Vamos brincar só nós dois? Eu peço, você faz~', 'Hoje eu escolho... e você obedece, tá?'],
    req_kiss: ['Me dá um beijo?', 'Beijo. Agora!'],
    req_slapSoft: ['Um tapinha... de leve.', 'Bem de leve, hein?'],
    req_slapHard: ['Pode bater com vontade!', 'Mais forte dessa vez~'],
    req_grind: ['Dança coladinho comigo...', 'Vem por trás e acompanha meu ritmo.'],
    req_dance: ['Senta aí que eu danço pra você~', 'Lapdance! Toca no ritmo!'],
    grindSlow: ['Devagar...', 'Calma, bem devagar...'],
    grindMid: ['Assim... isso...', 'Nesse ritmo...'],
    grindHard: ['Mais forte!', 'Não para!'],
    grindDone: ['Hmm... você me conhece bem.', 'Uau... que dança.'],
    coupleGood: ['Isso~', 'Perfeito!'],
    coupleMiss: ['Não foi bem isso...', 'Presta atenção em mim!'],
    coupleSlow: ['Demorou! Esqueceu de mim?', 'Eu tô esperando...'],
    coupleTooHard: ['Ai! Mais devagar!', 'Ei, eu pedi de leve!'],
    coupleTooSoft: ['Só isso? Mais forte!', 'Tá fraquinho~'],
    coupleWin: ['Você é o melhor parceiro!', 'Amei brincar com você ♥'],
    coupleTired: ['Ufa... chega por hoje.', 'Vamos descansar um pouco...'],
    salaStart: ['Ahh, meu sofá favorito~', 'Senta aqui do meu lado?'],
    salaLift: ['Ei! Pra onde você tá me levando?', 'Hihi, me solta!', 'Opa!'],
    salaDrop: ['Ai! Que tombo gostoso~', 'Hehe, de novo!', 'Esse sofá é macio, né?'],
    salaAnnoyed: ['Ei! Me põe no chão!', 'Não me carrega assim!'],
    sala_soft: ['Vou só ficar sentadinha~', 'Hmm, confortável...'],
    sala_sway: ['Olha só esse rebolado~', 'Gosta quando eu faço assim?'],
    sala_bounce: ['Segura o sofá!', 'Quica, quica~'],
    robotHello: ['Unidade ativada. Olá, dono~', 'BIP BOP! Pronta para interagir.', 'Sistemas online. Senti sua falta?'],
    robotPat: ['Carinho detectado. Felicidade +10.', 'Bip~ isso é bom.', 'Processando... gostei.'],
    robotSlap: ['Impacto registrado~', 'BIP! Sensor traseiro ativado!', 'Hehe, cócegas no chassi.'],
    robotSlapHard: ['ALERTA: impacto forte! ...faz de novo.', 'Amortecedores no limite!', 'Uau, que potência!'],
    robotSqueeze: ['Pressão detectada no módulo frontal~', 'Bip... calma aí.'],
    robotSpam: ['Superaquecendo! Pausa, por favor.', 'Sobrecarga! Me dá um tempinho.'],
    robotTap: ['Bip?', 'Comando não reconhecido~', 'Sim, dono?'],
    robotPose: ['Nova pose carregada.', 'Que tal essa?', 'Modo exibição~'],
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
