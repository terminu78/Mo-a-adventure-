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

  // Clarise (casa no Mapa): minigame da louça. Números de balanceamento aqui.
  // goal = pratos; washRate = pratos/s; energyDrain = cansaço dela por s; stamina = seu fôlego
  clarise: {
    goal: 30, washRate: 0.4, energyDrain: 2.2, distract: 0.3,
    slapCost: [5, 14], staminaRegen: 6, slapPts: [4, 22],
    crit: { chance: 0.06, fullChance: 0.25, perLevel: 0.05, mult: 3 },
    calm: { slaps: 6, window: 2, pause: 1.6 }, // tapas demais em pouco tempo: ela pede calma e você espera
    upgrades: [
      { id: 'sponge', icon: '🧽', name: 'Esponja turbo', desc: '+25% velocidade de lavar', base: 40, max: 5 },
      { id: 'gloves', icon: '🧤', name: 'Luvas macias', desc: '-12% cansaço dela', base: 50, max: 5 },
      { id: 'hand', icon: '✋', name: 'Mão firme', desc: '+5% crítico, +20% fôlego', base: 60, max: 5 },
    ],
    coffee: { cost: 30, energy: 35 },
    skills: {
      bounce: { icon: '🍑', name: 'Bouncing ass', cd: 12, dur: 2.6, stamina: 45 },  // recupera seu fôlego
      grind: { icon: '🫂', name: 'Encoxada', cd: 16, dur: 4, mult: 2.5 },          // ela lava mais rápido
      hump: { icon: '💞', name: 'Humping', cd: 22, dur: 3, energy: 40 },           // recupera a energia dela
    },
  },

  // Camila: (1) resgate na mina, sem nada sexual; (2) em casa, livre, ela convida (atrás da cortina)
  camila: {
    rescue: {
      pullBeat: 1.1,          // período do anel de ritmo (s)
      pullGood: [4, 9],       // progresso por puxão no ritmo (carga mínima..cheia)
      pullBad: 1.2,           // fora do ritmo
      pullCost: [8, 20],      // força gasta (carga mínima..cheia)
      heatPerPull: [5, 12],   // a pedra esquenta com o atrito
      heatCool: 3,            // esfria sozinha por segundo
      water: { charges: 3, refill: 5, cool: 35 },
      oxyDrain: 4.5, oxyTurn: 18, // cada volta completa do giro devolve oxigênio
      forceRegen: 5, cheer: { cd: 9, force: 40 },
    },
    home: {
      slapPts: [3, 16], touchPts: 2, kissPts: 4,
      skillGain: { slap: 8, touch: 4, kiss: 18 },   // tapas, toques e beijo recarregam a habilidade
      grind: { cost: 35, dur: 3.5, climax: 9 },      // encoxada / dry humping: enche o clímax
      climax: { slap: 3, touch: 1.5, auto: 2.2 },
      heat: { slap: 6, grind: 7, auto: 1.5, oil: 22, max: 100 },
      calm: { slaps: 6, window: 2, pause: 1.6 },
      goal: 1,                                     // clímax para ela virar amiga
    },
  },

  // Modo "Fuckable Ass" (Interagir, Nv 6): Nyx deitada de costas, só bunda e pernas animadas, infinito.
  // periods = segundos entre estocadas nas 4 velocidades; deep = ciclo do empurrão fundo; climax = duração
  fam: { level: 6, periods: [0.95, 0.62, 0.4, 0.24], deep: 1.8, invis: 0.75, climax: 4, climaxCd: 6 },

  // Casa Mágica Midiática (mapa → 🔮): laboratório onde se testam as robôs do amor.
  // Moeda própria 💠 (créditos). Preços, bateria e física aqui.
  lab: {
    startCredits: 120,
    dailyBonus: 60,          // 1ª visita de cada dia
    earnGap: 0.8,            // s mínimos entre créditos ganhos por interação
    earnCap: 400,            // créditos por dia ganhos testando
    perDay: 3,               // robôs novas no catálogo por dia
    trialBattery: 30,        // % da bateria de teste (catálogo)
    battery: { cost: 40, charge: 100 },
    drain: { slap: 0.6, kiss: 0.3, squeeze: 0.5, hump: 0.25, grind: 1, twerk: 1.2 }, // % por ação ou por segundo
    humpPeriod: [1.1, 0.85, 0.65, 0.48, 0.36], // nível 1 (fraco) .. 5 (forte), segundos por estocada
    maxImports: 12, maxFileMB: 10, importSize: 512,
    robots: [
      { id: 'r01', name: 'Lyra', price: 180, line: 'Modelo de quatro apoios. Cuidado: muito sensível.' },
      { id: 'r02', name: 'Vexa', price: 220, line: 'Pele de porcelana, quadril reforçado.' },
      { id: 'r03', name: 'Nova', price: 260, line: 'Sorriso de fábrica, juntas com luz.' },
      { id: 'r04', name: 'Iris', price: 300, line: 'Pisca para todo mundo. Vem com fone.' },
      { id: 'r05', name: 'Kira', price: 200, line: 'Compacta, fofa e bem acolchoada.' },
      { id: 'r06', name: 'Ruby', price: 240, line: 'Cabelo de cobre, risada fácil.' },
      { id: 'r07', name: 'Selene', price: 420, line: 'Edição de luxo. Volume máximo.' },
      { id: 'r08', name: 'Echo', price: 320, line: 'Responde a cada toque com um eco.' },
      { id: 'r09', name: 'Pixie', price: 280, line: 'Fone neon e energia de sobra.' },
      { id: 'r10', name: 'Onyx', price: 360, line: 'Saiu do poço de testes sorrindo.' },
      { id: 'r11', name: 'Zeta', price: 340, line: 'Faixas de luz nas pernas.' },
      { id: 'r12', name: 'Aurora', price: 380, line: 'Clássica, elegante, sempre pronta.' },
    ],
  },

  lines: {
    fam_start: ['Assim, por trás... do jeitinho que você gosta~', 'Vem... tô te esperando.'],
    fam_pound: ['Mais forte!', 'Não para!', 'Isso... assim!', 'Aaah~'],
    fam_deep: ['Tão fundo...', 'Hmm... devagar assim~'],
    fam_invis: ['Quem tá aí?! Hihi~', 'Não vejo nada... mas sinto tudo!'],
    fam_climax: ['Aaaah~! ♥', 'Eu... não aguento mais~ ♥'],
    fam_after: ['Uau... você me deixou tremendo~', 'De novo? Hihi~'],
    lab_hello: ['Bem-vindo à Casa Mágica! Escolha uma robô no catálogo~', 'O laboratório está ligado. Quem vamos testar hoje?'],
    lab_on: ['Sistema ligado~ ♥', 'Bateria cheia. Pronta para o teste!', 'Olá, testador~'],
    lab_slap: ['Ai~ registrado!', 'Impacto detectado~', 'Hehe, de novo?'],
    lab_kiss: ['Mwah~ ♥', 'Beijo salvo na memória~'],
    lab_low: ['Bateria fraca...', 'Preciso de carga...'],
    lab_off: ['Desligando...'],
    lab_trialEnd: ['Fim do teste! Gostou? Me leva pra casa~'],
    lab_bought: ['Agora sou sua~ ♥', 'Instalação concluída. Sou toda sua!'],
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
    salaToyOn: ['Hmm... o que você colocou aí embaixo? Hihi~', 'Ah... vou sentar com cuidado~'],
    salaToy: ['Aah~ ♥', 'Tá bem aí embaixo...', 'Mais uma vez~ ♥'],
    salaDrop: ['Ai! Que tombo gostoso~', 'Hehe, de novo!', 'Esse sofá é macio, né?'],
    salaAnnoyed: ['Ei! Me põe no chão!', 'Não me carrega assim!'],
    sala_soft: ['Vou só ficar sentadinha~', 'Hmm, confortável...'],
    sala_sway: ['Olha só esse rebolado~', 'Gosta quando eu faço assim?'],
    sala_bounce: ['Segura o sofá!', 'Quica, quica~'],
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
    // Clarise
    k_hello: ['Oi, vizinho! Entra, a casa é sua~', 'Ah, você! Chegou na hora certa.', 'Hehe, sentiu saudade?'],
    k_touch: ['Ei, ei! Aqui não, mocinho~', 'Guarda isso pra pia, hein?', 'Hihi, apressadinho.'],
    k_dare: ['Tô com uma pilha de louça... aposto que você não me distrai!'],
    k_start: ['Vai, tenta me distrair~', 'Valendo! Não vou parar de lavar, hein?'],
    k_slap: ['Ai! Hehe~', 'Ei! Assim eu derrubo o prato!', 'Hmm, gostei dessa.', 'Atrevido~'],
    k_crit: ['AI! Essa foi forte!', 'Uau!! Quase quebro um copo!', 'Nossa... de novo!'],
    k_calm: ['Calma, calma! Deixa eu respirar~', 'Ei, devagar! Uma de cada vez.'],
    k_bounce: ['Olha isso aqui~', 'Gostou do rebolado?', 'Recarrega aí, vai~'],
    k_grind: ['Hmm, assim eu lavo rapidinho~', 'Fica aí atrás... isso~'],
    k_hump: ['Ai, assim me anima!', 'Hehe... energia renovada~'],
    k_tired: ['Ufa... tô ficando cansada...'],
    k_coffee: ['Café! Você é um anjo~'],
    k_lose: ['Cansei... termino amanhã, tá?', 'Ai ai, essa louça ganhou de mim.'],
    k_win: ['Terminei! Tudo brilhando~', 'Pronto! Louça limpinha!'],
    k_ask: ['Terminei... e sabe o que eu queria agora? Vem cá e me encoxa um pouquinho, vai~'],
    k_after: ['Hmm... isso foi bom. Volta amanhã?', 'Agora sim, mereci~'],
    k_bye: ['Volta logo, hein?', 'Tchauzinho~'],
    m_help: ['Ei! Aqui! Tô presa nessa fenda... me ajuda a sair?', 'Socorro! Puxa minhas pernas, mas no ritmo, tá?'],
    m_pull: ['Isso! Mais um pouco!', 'Tô sentindo a pedra soltar!', 'Força!'],
    m_bad: ['Ai, fora do ritmo!', 'Espera, junto comigo!'],
    m_hot: ['A pedra tá esquentando!', 'Tá quente, joga água!'],
    m_water: ['Ahh, bem melhor!', 'Valeu, esfriou!'],
    m_air: ['Tá faltando ar... me ajuda a girar o quadril pra passar!', 'Gira comigo, devagar!'],
    m_spin: ['Isso, consegui respirar!', 'Ufa, passou um pouco de ar!'],
    m_cheer: ['Você consegue! Eu confio em você!', 'Tamo junto!'],
    m_fail: ['Ai... preciso descansar um pouco. Tenta de novo?', 'Quase! Respira e volta.'],
    m_free: ['LIVRE! Você me salvou! Passa lá em casa depois, quero te agradecer direito~'],
    m_hello: ['Meu herói chegou~', 'Oi, salvador!', 'Entra, entra!'],
    m_invite: ['Você me salvou... quero te agradecer do meu jeito. Topa brincar comigo aqui? A cortina esconde o resto~'],
    m_start: ['Vem, fica atrás de mim~', 'Pronta!'],
    m_slap: ['Ai! Hehe~', 'Mais forte~', 'Hmm!'],
    m_touch: ['Hihi~', 'Gosto assim.', 'Hmm~'],
    m_kiss: ['Mwah~', 'Mais um?'],
    m_grind: ['Isso... encosta~', 'Assim mesmo~'],
    m_calm: ['Calma, calma~ deixa eu respirar.', 'Devagar~'],
    m_hot2: ['Tô pegando fogo~ passa o óleo!', 'Quentinha demais~'],
    m_oil: ['Ahh, geladinho~', 'Que alívio~'],
    m_climax: ['Ahhh~! ♥', 'Nossa... ♥♥'],
    m_auto: ['Deixa comigo~', 'Olha só esse ritmo~'],
    m_friend: ['Agora a gente é amiga de verdade. Aparece sempre, tá?'],
    m_bye: ['Volta logo, herói~', 'Tchau tchau!'],
    levelUp: ['Acho que tô gostando de você...', 'A gente tá ficando mais próximos!'],
  },
});
