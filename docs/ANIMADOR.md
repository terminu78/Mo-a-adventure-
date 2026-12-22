# 🎬 Moa Animador: manual

O Animador serve para criar **personagens desmontados em peças**, **animações** (as interações), **física**
(glúteos, peito, coxas e cabelo que balançam) e **cenas** com vários personagens. Ele já vem com todos os
personagens e cenários do jogo. Depois de pronta, a cena é exportada para o jogo, para vídeo, para GIF ou
para sprite sheet.

- **Arquivo:** `game/dist/animador.html` (no pacote do Windows: `Animador.html`, ao lado do `.exe`).
- **Como abrir:** dê dois cliques no arquivo e ele abre no navegador (Chrome, Edge ou Firefox). Funciona sem internet.
- **Privacidade:** nada sai do seu aparelho. O Animador não acessa a rede: ele só lê os arquivos que você escolhe.

---

## 1. A tela

| Lugar | O que tem |
|---|---|
| **Topo** | 📄 Novo · 📂 Abrir · 💾 Salvar · 📤 Exportar · ↶ ↷ desfazer/refazer · **📥 Importar PNG/JPG** · 🧸 Brinquedo · modos **🧩 Montar / 🎞️ Animar / 🍑 Física / ✨ Efeitos / 🦴 Simular / ▶ Testar** · ❓ Ajuda |
| **Esquerda (biblioteca)** | **Personagens** (todos os do jogo), **Cenários** (cenas prontas e fundos), **Imagens** (ícones, objetos e sprites do jogo + as suas) e **Meus** (seus personagens) |
| **Meio** | O palco (a área tracejada é o quadro da cena), as ferramentas à direita e a **linha do tempo** embaixo |
| **Direita (inspetor)** | Ajustes da cena, dos personagens, da peça selecionada e da chave |

No celular, a vista fica em cima e os painéis ficam embaixo (role a tela).

**Mover a vista:** arraste o fundo vazio para mover, use a roda do mouse ou a pinça para dar zoom, e ⟲ para caber na tela.

---

## 2. O que vem pronto

**Personagens (já em peças, com pivôs, pais e física):**
- **Nyx:** de frente (com piscar), sentada na Sala, engatinhando, de costas, tomando dano, comemorando, caída, dormindo (3) e deitada (Fuckable Ass).
- **Clarise:** em pé (em peças) e na pia.
- **Camila:** em pé (em peças), na mina e na cortina.
- **Robôs:** as 12 da Casa Mágica, com física nos glúteos.
- **Objetos:** brinquedo rosa, monstro, namorado, cilindro e parceiro (silhueta).

Cada um já vem com animações (Respirar, Piscar, Acenar, Pular, Rebolar, Quicar, Twerk, Pounding, Engatinhar, Esfregar louça...).

**Cenários do jogo:** Quarto, Quarto à noite, Banheiro, Sala (sofá), Corrida, Quarto escuro (monstro), Trincheira, Mapa,
Casa da Clarise, Mina (entrada), Mina, Cortina da Camila e Cozinha da Clarise.

**Imagens:** os ícones do jogo (mão, coração, explosão...), rubor, monstro, namorado, brinquedo, Nyx deitada e os cenários.
Em **📁 Adicionar imagens…** você guarda as suas (ficam neste navegador; botão direito apaga). Ao tocar numa imagem:
usar como fundo, **animar a imagem**, virar peça do personagem selecionado ou usar no efeito selecionado.

**Cenários → Cenas prontas:** Quarto: Nyx · Sala: Nyx no sofá · Fuckable Ass (Nyx + cilindro, sincronizados) ·
Cozinha: Clarise · Cortina: Camila · Mina: Camila · Casa Mágica: Lyra + parceiro.

Ao tocar num personagem da biblioteca, ele entra na cena atual. As animações dele se juntam às da cena **pelo nome**:
se a cena já tem "Pounding", as chaves do novo personagem entram nessa mesma animação. É assim que dois
personagens ficam sincronizados.

---

## 3. Criar o seu personagem desmontado (passo a passo)

### 3.1 Prepare as peças (no seu programa de desenho)
1. Desenhe o personagem inteiro e **separe cada parte num PNG com fundo transparente**:
   cabeça, cabelo de trás, tronco, braço de cima, antebraço, mão, coxa, canela, pé...
2. **Deixe uma sobra** onde as peças se encontram (por exemplo, o topo da coxa entra um pouco embaixo do quadril).
   Assim não aparece buraco quando a peça gira.
3. Peças que vão ter física (glúteo, peito) precisam ter **área sobrando** em volta, porque a imagem estica.
4. Para trocar de quadro (olho aberto/fechado, boca, mão aberta/fechada), faça **imagens do mesmo tamanho** para a mesma peça.
5. Tamanho máximo: 1024 px no lado maior (o Animador reduz se passar). Formatos: PNG, JPG ou WEBP.

### 3.2 Monte (modo 🧩 Montar)
1. **Meus → ➕ Personagem com minhas peças** e escolha todos os PNGs de uma vez. As peças aparecem lado a lado.
2. Toque numa peça e arraste com **✥** para encaixar. Os filhos vão juntos; segure **Alt** para mover só a peça.
3. Com **◎ Pivô**, arraste a cruz para a **junta**: o ombro do braço, o quadril da coxa, o pescoço da cabeça.
   É em volta desse ponto que a peça gira.
4. No inspetor, escolha o **pai** de cada peça: mão → antebraço → braço → tronco. O tronco (ou o quadril) fica sem pai: ele é a raiz.
5. Ajuste quem fica na frente com **⬆ Z / ⬇ Z**. Z maior fica na frente.
6. Para trocar de quadro, toque em **＋** em "Imagens da peça" e adicione as outras versões.
7. Para mover, escalar ou espelhar o personagem inteiro, use o botão **🧍 Nome** no topo da lista
   (aparece um quadrado no pé dele). Os campos x, y e escala também ficam ali.
8. Toque em **⭐** para guardar o personagem em **Meus** e reaproveitar em outras cenas.

> Dica: a origem do personagem (0,0) fica **entre os pés, no chão**. Monte o corpo com os pés perto dela.

---

## 4. Animar (modo 🎞️ Animar)

A animação funciona com **poses-chave (◆)**. Você faz algumas poses em tempos diferentes e o Animador cria o movimento entre elas.

1. Escolha ou crie a animação no seletor (**＋** cria, **✎** renomeia, **⧉** duplica, **🗑** apaga).
   **Cada animação vira um botão de interação no jogo.**
2. Defina a **duração** (⏱) e se ela **repete**.
3. Toque na **linha do tempo** para escolher o tempo (passos de 1/24 s).
4. Arraste a peça no palco:
   - **↻** gira em volta do pivô (segure **Shift** para passos de 15°);
   - **✥** move;
   - **⤢** estica (com **Shift**, só na altura: bom para "amassar" ao pular).
5. Com **chave automática** ligada, cada mexida grava uma ◆. Também existem **◆ Chave** (só a peça), **◆ Todas** (o personagem inteiro) e **🗑 Chave**.
6. **Suavização** (vale da chave atual até a próxima): suave, linear, acelera, freia ou **salto** (troca seca, boa para piscar e trocar de imagem).
7. No inspetor, a seção **◆ Chave** permite digitar giro, x, y, escala, opacidade e **imagem** (o número do quadro).
8. Arraste uma ◆ na linha do tempo para mudar o tempo dela.
9. **Sons:** escolha (tapa, batida, suspiro, beijo, pop, gemido) e toque em **🔊＋** no tempo desejado. **🔇** apaga o som mais perto do tempo atual.
10. **▶ / Espaço** toca e pausa.

**Receitas rápidas:**
- **Respirar:** tronco com escala y 1 → 1,015 → 1 em 2,4 s, repetindo.
- **Pular:** a linha 🧍 do personagem (raiz) com y 0 → -40 → 0 e escala y 0,9 na hora de agachar/cair. A física balança sozinha na queda.
- **Twerk/Pounding:** a raiz descendo e subindo rápido (0,4 a 0,6 s), com um som de tapa no impacto.
- **Piscar:** a imagem da cabeça muda de 0 para 1 e volta, com suavização "salto".

---

## 5. Física (modo 🍑 Física)

1. Selecione a peça (glúteo, peito, coxa) e toque em **➕ Área de física**.
2. Arraste as alças da área:
   - 🟡 **centro**;
   - 🔵 **largura**;
   - 🟢 **altura**.
3. Ajuste no inspetor:
   - **Firmeza:** 0 = muito mole, 1 = durinha;
   - **Peso (inércia):** quanto ela atrasa ao se mover;
   - **Ângulo:** gira a área.
4. **Balanço tipo cabelo:** a ponta de baixo da peça balança de lado (cabelo, rabo, saia).
5. **Malha:** quantos quadradinhos dobram a imagem. Mais quadradinhos deixam a dobra mais suave, mas pesam mais.
6. Toque na área para testar na hora: **toque** = tapa, **arrastar** = puxar, **segurar** = apertar.

Cada peça aceita até 6 áreas. A física reage sozinha a qualquer movimento da animação.

---

## 5a. 🎵 Sons

- **Prontos:** tapa, batida, suspiro, beijo, pop e gemido.
- **Meus sons:** importe **MP3, WAV, OGG ou M4A** (até 5 MB cada, até 40 por cena) no **🎵＋** da linha do tempo, no modo ✨ Efeitos (seção 🎵 Sons) ou arrastando para a janela. Dá para renomear, ajustar o volume (até 2×), ouvir e apagar.
- **Onde usar:**
  - na linha do tempo, com **🔊＋** no tempo atual;
  - nos **toques** (tapa, puxar, apertar), com som próprio para cada um;
  - nas **habilidades**.
- Os sons vão dentro do .moa e tocam no jogo.
- O **🎥 Vídeo WebM** sai **com som**.

## 5b. Limites da física (cena toda)

No modo **🍑 Física**, no alto do painel, ficam os limites que valem para todas as áreas:

| Ajuste | O que faz |
|---|---|
| **Dureza** | Desmarque "usar a firmeza de cada área" para controlar a cena toda: 0 = mole, **1 = parado** (não mexe nada) |
| **Deformação máxima** | 0 a 8×. Valores altos deixam a imagem deformar até o limite |
| **Força** | 0 a 5×. Multiplica tapas, puxões, habilidades e a inércia |
| **Velocidade da física** | 0,1 a 3×. Física em câmera lenta ou acelerada |

Atalhos prontos: 🪨 Parado · 💪 Durinha · 🍑 Normal · 🍮 Mole · 🌊 Máximo.

## 5c. Efeitos, toque e habilidades (modo ✨ Efeitos)

- **Efeitos (partículas):** em **➕ Novo efeito**, escolha um modelo (Corações, Brilhos, Gotas, Estrelas, Onda de impacto, Marca de mão, Emoji) e ajuste:
  - forma (coração, estrela, brilho, gota, bolinha, onda, emoji/texto ou imagem) e duas cores;
  - quantidade, tamanho, velocidade, abertura, direção, gravidade, duração, giro e crescer.

  Toque no palco para ver o resultado.
- **Efeitos de toque:** escolha qual efeito sai no **tapa**, no **puxar** e no **apertar**.
- **Na animação:** no 🎞️ Animar, escolha o efeito ao lado de **✨＋** e solte-o no tempo atual. Ele sai na peça selecionada.
- **Habilidades:** **➕ Nova habilidade** junta animação + efeito + som + **empurrão na física** (sacode as áreas do personagem/peça escolhido), com ícone, nome e **recarga** em segundos.
  Viram botões no ▶ Testar e no jogo (🎬 Minhas cenas), com a barrinha amarela da recarga.

## 5d. ⚙️ Gerar movimento (animação por física)

No 🎞️ Animar, selecione a peça (ou o 🧍 personagem) e toque em **⚙️ Gerar**. Escolha:
- **Balançar** (giro), **Quicar**, **Vai-e-vem**, **Pulsar** ou **Tremer/vibrar**;
- força, repetições e atraso (fase);
- **amortecido**: começa forte e vai parando, como uma mola.

As chaves são criadas sozinhas na animação atual e você pode editá-las depois.

## 5e. 🧸 Brinquedos

**🧸 Brinquedo** abre o editor:
- **Forma:** ponta (redonda, fina, cabeçuda ou reta), base (sem, ventosa, argola ou cabo), comprimento, grossura, curva, afinar na ponta e anéis;
- **Visual:** duas cores, transparência e brilho, com prévia ao vivo;
- **📁 Usar meu PNG como brinquedo:** troca a forma por uma imagem sua.

Detalhes:
- O brinquedo já vem com as animações **Vai-e-vem**, **Vibrar** e **Girar**.
- O **ponto de encaixe** é a base (pivô). Os movimentos andam na direção da ponta: no 🧩 Montar, selecione o 🧍 do brinquedo e gire com **↻** (ou use o campo giro°).
- Para mudar depois, selecione a peça do brinquedo e toque em **🧸 Editar**.

## 5f. 📥 Importar PNG/JPG para animar

O botão **📥 Importar PNG/JPG** fica no topo e no alto da aba Personagens. Você também pode **arrastar os arquivos para a janela**
(imagens, sons ou um .moa). Escolha como animar:

| Opção | O que faz |
|---|---|
| 🖼️ **Imagem inteira** | Física + animações prontas (abaixo) |
| ✂️ **Recortar em peças** | Toque em volta de cada parte (cabeça, braço, coxa...) para desenhar o contorno e dê um nome. Feche no ✔ ou tocando no primeiro ponto. **Sobra nas bordas** deixa uma margem para a junta não abrir ao girar. O que sobrar vira a peça "corpo" (atrás, como pai das outras). Depois, no 🧩 Montar, ponha o pivô ◎ em cada junta. |
| 🎞️ **Vários quadros / sprite sheet** | Escolha várias imagens (cada uma é um quadro) ou uma folha só (diga colunas e linhas). Escolha os quadros por segundo e se repete. Vira a animação "Quadros" (até 48 quadros), com física opcional nos glúteos. |
| 🧩 **Peças já separadas** | Um PNG por peça (seção 3) |
| 🌄 **Fundo da cena** | Usa a imagem como fundo |

Todas recortam o fundo de cor lisa com o controle **Recortar fundo**.

### Imagem inteira

Escolha uma imagem (ou toque numa imagem da biblioteca) e:
1. **Recortar fundo:** tira a cor da borda (0 = não recorta) e corta as sobras.
2. **Física:** 2 áreas nos glúteos e/ou 2 no peito (aparecem em amarelo na prévia).
3. **Animações prontas:** Respirar, Twerk, Pounding, Rebolar e Quicar.
4. **✨ Animar esta imagem:** ela entra na cena e o Animador abre o 🍑 Física para você ajustar as áreas.

## 5g. 🦴 Simulador (esqueleto, ragdoll e encaixe)

O esqueleto sai das peças: cada peça com **pai** é um osso que gira no seu **pivô ◎**. Por isso, monte bem no 🧩 Montar (pivô na junta, pai certo).
Os ossos aparecem por cima (amarelo = junta, rosa = raiz). Você pode esconder com **🦴 Mostrar ossos**.

**Mexer**
- **Arrastar mão, pé ou cabeça:** o membro segue pelas juntas até o tronco (IK, até 4 ossos).
- **Arrastar o tronco (peça sem pai):** move o corpo inteiro. Soltando em movimento, ele é jogado.
- **Toque rápido numa área 🍑:** tapa.
- A animação continua por baixo (▶/⏸ Animação), e o simulador soma por cima.

**Física**

| Controle | O que faz |
|---|---|
| 🪂 Ragdoll | Gravidade no corpo e nas juntas: os membros caem e balançam |
| 📌 Preso no lugar | Só os membros caem. Desligado, o corpo todo cai, quica no chão, tomba e bate nas bordas da cena |
| Gravidade, Quique, Atrito | Força da queda, quanto quica, quanto escorrega |
| Rigidez das juntas | 0 = boneco mole; 1 = volta rápido para a pose |
| Flexibilidade (°) | Quanto cada junta pode girar além da pose |
| Altura do chão / 🛋️ Sofá | Linha verde = chão. O sofá é uma plataforma rosa (posição, altura e largura) |

Use **↺ Resetar** para voltar à pose e **💥 Empurrão** para jogar o selecionado para cima.

**🔗 Encaixe (parceiro / brinquedo)**
- Precisa de 2 personagens (ex.: Cilindro, 🧸 Brinquedo ou Namorado + Nyx).
- Em **➕ Novo encaixe**, escolha *quem* encaixa e toque em **🎯 Escolher ponto** e depois no corpo da outra.
- Ajuste a direção (de onde vem), profundidade, velocidade e força, e um som opcional.
- A cada ida ao fundo ele empurra o corpo e sacode a física.

**📸 Poses**
- **Salvar pose** guarda a pose atual do personagem selecionado.
- **▶ Aplicar** coloca o personagem nela.
- **◆ Virar chave** grava a pose como chaves no tempo atual da animação.

**⏺ Gravar simulação** transforma tudo o que acontecer (arrastar, quedas, encaixe, tapas) numa animação editável, como o ⏺ do Testar.

**No jogo (🎬 Minhas cenas)**
- **🦴 Simular** liga o modo; aí dá para arrastar membros e corpo.
- **🪂 Ragdoll** solta o corpo, **💥** empurra e **↺** reseta.
- Cenas com encaixe já começam simulando.

## 6. Testar (modo ▶ Testar)

Ele funciona como no jogo:
- os botões embaixo tocam cada animação;
- **Velocidade** de 0,25× a 3×;
- **Firmeza** geral (ou **↺ do arquivo** para usar a firmeza de cada área);
- toque = tapa, arrastar = puxar, segurar = apertar;
- botões das **habilidades** (com recarga).

### ⏺ Gravar jogada
Toque em **⏺ Gravar jogada** e faça tudo: trocar de animação, tapas, puxões, apertos, habilidades e velocidade.
Ao tocar em **⏹ Parar e salvar**, tudo vira uma **animação nova e editável** ("Gravação 1"...).
- As poses viram chaves, simplificadas automaticamente.
- Tapas viram marcas ✋ na linha do tempo.
- Puxões e apertos viram trilhas das áreas de física.
- Efeitos viram ✨ e sons viram ♪.

Ela toca igual no jogo.

---

## 7. Salvar, abrir e exportar

- **💾 Salvar** baixa `nome-da-cena.moa`, com tudo dentro (peças, animações, física e cenário). **📂 Abrir** carrega esse arquivo de volta.
- **Salvamento automático:** a cada 5 s o Animador guarda uma cópia no navegador. Se fechar sem querer, ele continua de onde parou.
  Mesmo assim, **use 💾 Salvar**, porque limpar os dados do navegador apaga essa cópia.
- **📤 Exportar:**
  - **📦 Pacote para o jogo (.moa):** no jogo, abra **Mapa → 🎬 Minhas cenas → 📥 Importar cena**.
    Cada animação vira um botão, com tapa, puxar e apertar, velocidade e firmeza.
  - **🎥 Vídeo WebM:** grava cerca de 4 s da animação escolhida, com os sons.
  - **🌀 GIF animado:** até 512 px e 256 cores.
  - **🖼️ Sprite sheet PNG:** todos os quadros numa imagem só. O nome do arquivo informa o tamanho do quadro e quantos são.

Escolha a **animação**, o **tamanho** e os **quadros por segundo** na janela de exportação.

---

## 8. Atalhos

| Tecla | Ação |
|---|---|
| Espaço | tocar/pausar |
| Ctrl+Z / Ctrl+Y (ou Ctrl+Shift+Z) | desfazer / refazer |
| Ctrl+S | salvar .moa |
| K | gravar chave da peça selecionada |
| Delete | apagar a peça selecionada (modo Montar) |
| Roda / pinça | zoom |
| Arrastar o fundo, botão do meio ou direito | mover a vista |

---

## 9. Limites (para não travar o jogo nem o celular)

- 12 personagens por cena, 80 peças por personagem, 48 imagens (quadros) por peça e 6 áreas de física por peça.
- 40 animações por cena, de até 120 s cada, e 6000 chaves no total.
- 40 efeitos e 24 habilidades por cena; até 400 partículas na tela ao mesmo tempo.
- Até 8 MB por imagem e 80 MB por arquivo.

O Animador e o jogo **conferem todo arquivo aberto**:
- números fora do limite são cortados;
- nomes com `<` `>` são limpos;
- só são aceitas imagens PNG, JPG ou WEBP embutidas;
- o que não for reconhecido é ignorado.

Um arquivo .moa não executa nada: ele contém só dados.

---

## 10. Formato .moa (para quem quer editar à mão)

É um JSON:

```json
{
  "v": 1, "name": "Minha cena", "w": 400, "h": 600, "pixel": true,
  "bg": { "color": "#2a1f4a", "asset": null },
  "assets": { "i1": { "data": "data:image/png;base64,..." } },
  "chars": [{
    "id": "c1", "name": "Nyx", "x": 200, "y": 570, "s": 1.3, "flip": false,
    "parts": [{
      "id": "p1", "name": "tronco", "imgs": ["i1"], "x": -40, "y": -200, "w": 80, "h": 120,
      "px": 40, "py": 110, "parent": null, "z": 0, "vis": true, "grid": [6, 6], "sway": 0,
      "bumps": [{ "cx": 40, "cy": 80, "rx": 20, "ry": 18, "a": 0, "f": 0.35, "m": 1 }]
    }]
  }],
  "clips": [{
    "id": "a1", "name": "Twerk", "dur": 0.5, "loop": true,
    "tracks": { "c1/_root": [{ "t": 0, "y": 0 }, { "t": 0.25, "y": -6 }, { "t": 0.5, "y": 0 }],
                "c1/p1":    [{ "t": 0, "r": -3, "e": "ease" }, { "t": 0.25, "r": 3 }] },
    "ev": [{ "t": 0.25, "s": "slap" }]
  }],
  "sim": { "ragdoll": false, "anchor": true, "grav": 1, "stiff": 0.35, "flex": 120, "bounce": 0.25, "fric": 0.6, "floor": 0.97,
           "sofa": { "on": false, "x": 0.15, "y": 0.78, "w": 0.7 },
           "attach": [{ "who": "c2", "to": "c1/p1", "lx": 40, "ly": 90, "ang": 90, "depth": 0.3, "speed": 1.5, "force": 1, "on": true, "s": "slap" }] },
  "poses": [{ "id": "o1", "name": "Pose 1", "char": "c1", "r": { "p1": 15 }, "root": [0, 0, 0] }]
}
```

**Personagem e peças:**
- **x, y, w, h** da peça ficam no espaço do personagem (0,0 = entre os pés).
- **px, py** é o pivô, medido dentro da peça.
- **parent** é o `id` da peça pai.

**Chaves:**

| Campo | Significado |
|---|---|
| `t` | tempo (s) |
| `r` | giro (graus) |
| `x`, `y` | deslocamento |
| `sx`, `sy` | escala |
| `a` | opacidade 0..1 |
| `f` | número da imagem |
| `e` | `ease`, `linear`, `in`, `out` ou `step` |

**Física e sons:**
- **bumps:** `cx`, `cy` = centro; `rx`, `ry` = raios; `a` = ângulo; `f` = firmeza 0..1; `m` = peso.
- **sway:** 0..3.
- **Trilha `_root`:** move o personagem inteiro.
- **Trilha `"c1/p1#0"`:** área de física 0 da peça (gravada): `x`, `y` = puxão; `r` = aperto; `a` = 1 segurando, 0 solto.
- **Eventos (`ev`):** `{ "t", "s"?: som, "fx"?: id do efeito, "at"?: "c1/p1", "hit"?: { "b", "vx", "vy", "vs" } }`.
- **Personagem:** `r` = giro em graus.
- **Peça de brinquedo:** `toy` = `{ len, thick, curve, tip, base, ridges, taper, color, color2, alpha, gloss }`.
- **Cena:**
  - `phys` = `{ firm (null ou 0..1), soft 0..8, force 0..5, speed 0.1..3 }`;
  - `fx` = lista de efeitos;
  - `touch` = `{ slap, pull, squeeze }` (ids de efeito);
  - `skills` = `[{ id, name, icon, clip, fx, s, at, push, cd }]`.
- **Sons (`ev`):** `slap`, `thump`, `sigh`, `kiss`, `pop` ou `moan`.

---

## 11. Para desenvolvedores

| Arquivo | O que faz |
|---|---|
| `game/moa_anim.js` | Motor: leitura segura (`sanitize`), pose, física e WebGL. É o mesmo no jogo e no Animador. |
| `game/scenes.js` | 🎬 Minhas cenas no jogo (IndexedDB `moa-cenas`). |
| `editor/animador.html`, `.css`, `.js` | O Animador (para desenvolver: abra `editor/animador.html` direto). |
| `tools/capture_bgs.js` | Fotografa os cenários do jogo sem a personagem (art/bgs). Rode depois de `build_game.py`. |
| `tools/editor_assets.py` | Gera `editor/assets.js` com os personagens do jogo desmontados (rode de novo quando a arte mudar). |
| `tools/build_editor.py` | Gera `game/dist/animador.html`, um arquivo único com CSP por hash e sem rede. |
