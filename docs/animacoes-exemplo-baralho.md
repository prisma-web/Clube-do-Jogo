# Exemplo resolvido: baralho da votação rápida (rodadas 1 a 3, dez. 2026)

Histórico das três rodadas que levaram o baralho a um canvas Skia, com as medidas no emulador. O padrão em vigor está em
[animacoes.md](./animacoes.md); a frente do baralho da v4 substitui a captura por cartas compostas no próprio Skia
(ver `outputs/pesquisa-performance-animacoes-2026-12-13/D-animations-audit.md`, fora do repositório). Este arquivo
guarda o raciocínio e os números para não repetir experimentos já feitos.


## Como funciona

A linha do tempo é a mesma nos dois apps (`QUICK_DECK_ENTRANCE` em `packages/domain/src/quick-voting-card.ts` e
`DECK_BUILD` em `deck-opening.ts`). Desde a v4.4.0 ela é: quatro correntes de energia, uma por cor, acendem os quatro
botões da logo (250 a 660 ms) enquanto o balão se fecha; os quatro afundam juntos e batem no fundo aos 670 ms; a carta
nasce de costas em volta da logo (700 a 890 ms) e as outras cinco encaixam atrás; o monte vira aos 1040 ms, bate aos
1450 ms e se abre aos 1500 ms; cabeçalho e botões entram a partir de 1560 ms. Total: 2 s. Até a v4.3 as cartas caíam de
baixo, sem ligação com as partículas, e o impacto saía aos 1810 ms no app.

A matemática é uma só, em `packages/domain/src`: poses e tempos em `deck-opening.ts`, partículas em
`deck-particles.ts` e sons em `deck-sound.ts` (receitas que `sound.ts` transforma em amostras: o site as gera na
hora, o app toca os WAV de `npm run sounds:generate`). O final, depois do último voto, usa os mesmos arquivos. Com
movimento reduzido não há abertura, final nem esses sons; o ajuste "Sons" também os desliga.

- **Aba Votação** (`VotingTab.tsx`): com cartas pendentes, já carrega o verso e as capas das cartas da abertura
  (`warmQuickDeck`), captura o verso e as frentes em imagem e as envia à GPU (`CardStudio`), antes de qualquer
  toque.
- **Lançador** (`apps/mobile/src/areas/voting/use-quick-voting.ts`): navega no toque e atualiza o ranking em
  paralelo, sem esperar imagens nem capturas. A abertura começa com o que já estiver pronto; uma frente ainda sem
  captura aparece de costas.
- **App** (`apps/mobile/src/areas/voting/deck/`): `QuickVotingDeck` guarda o relógio e os valores de movimento de
  cada carta (Reanimated), e as views transparentes que recebem o arrasto e o toque. `DeckCanvas` é um único canvas
  Skia: a cada mudança desses valores, grava na thread de UI uma `Picture` com a abertura (pose de cada carta
  derivada do relógio, `entrance.ts`) ou com o monte (pose derivada do dedo). Cada carta são duas imagens e o
  brilho entre elas (`card-ink.ts`: shaders montados uma vez a partir do mesmo plano de brilho, `foil.ts`).
- **Web** (`apps/web/src/components/quick-card/`): um relógio em `requestAnimationFrame` move as cartas do DOM
  (`preserve-3d` e `backface-visibility`, estáticas durante o voo) e a logo viva, e dois canvas 2D do tamanho do
  efeito (DPR até 2) desenham as partículas atrás e na frente do monte (`deck-effects.ts`). Visto de costas, o monte
  mostra a última carta, então é ela que nasce primeiro. Cabeçalho e botões seguem na Web Animations API.

## O que travava no app

| Causa | Efeito |
| --- | --- |
| Doze árvores de carta (seis frentes, seis versos) e as cartas do monte montadas no mesmo commit em que o relógio começava | O primeiro quadro do voo esperava todo o layout, a decodificação e a rasterização |
| Cada frente desenhada direto a cada quadro: sombras com desfoque, camadas de brilho com `mixBlendMode`, `filter` na capa desfocada, sombra no ícone, texto com oito cópias de contorno | Centenas de operações de desenho e várias passadas fora da tela por carta, por quadro |
| Medida da janela da capa (`onLayout` → segundo render) e capas que chegavam durante o voo | Renders do React e commits no meio da animação |
| Relógio em `withTiming` | Com quadros de 300 a 1100 ms, a animação saltava poses: o voo de 1,6 s aparecia em 7 a 10 quadros |

A gravação também mostrou defeitos visíveis além da lentidão: no primeiro quadro a carta de cima e os botões
apareciam antes da abertura; os versos saíam pretos por alguns quadros (imagem ainda não desenhada); e na troca da
abertura pelo monte de verdade a tela ficava sem cartas por alguns quadros.

## O que mudou na rodada 1 (fluidez do voo)

- Cada lado da carta fica numa textura (`renderToHardwareTextureAndroid` / `shouldRasterizeIOS`) com 32 pt de margem
  para a sombra; a transformação fica na view de cima; o escurecimento é uma view irmã, fora da textura. A rodada 3
  trocou as texturas por imagens num canvas.
- Preparo nos bastidores: com o relógio em −1 as cartas ficavam na pose inicial com opacidade 0,01, cada frente
  avisava quando terminava de medir a janela da capa, e o relógio começava dois quadros depois da última (ou depois
  de 600 ms). A rodada 2 removeu esse preparo.
- Relógio de passo limitado (`advanceDeckClock`, testado em `packages/domain/src/deck-opening.test.ts`) no lugar de
  `withTiming`.
- A arte de todas as cartas da abertura é congelada no preparo, então nada muda nas cartas durante o voo.
- Reanimated com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (em `apps/mobile/package.json`): `transform` e `opacity`
  vão direto às views nativas, sem commit por quadro. Opção estática: vale depois de recompilar o APK.

## O que mudou na rodada 2 (espera depois do toque)

A rodada 1 deixou o voo fluido, mas o primeiro movimento passou a sair 2,0 a 3,8 s depois do toque. Uma linha do
tempo de cada abertura (marcas no lançador, na rota e na montagem; cada quadro da thread de UI com o valor do
relógio) mostrou onde estava a espera: dados ~80 ms, imagens 0 a 150 ms (já em cache), rota ~170 ms, montagem
~120 ms e, depois do "pronto", dois a três quadros de 300 a 650 ms rasterizando doze texturas antes do primeiro
movimento. Cada hipótese foi medida alternando a variante a cada abertura:

| Variante | Toque → primeiro movimento |
| --- | --- |
| Versão antiga (referência, 12 aberturas) | 0,78 a 1,72 s, mediana 0,92 s |
| Rodada 1 | 1,9 a 2,5 s |
| Rodada 1 sem o monte real por baixo durante a abertura | 1,7 a 2,0 s |
| Rodada 1 sem os brilhos da frente de cima | 1,4 a 1,8 s |
| Rodada 1 com os versos como imagem simples | 1,4 a 1,5 s |
| Verso capturado em imagem, relógio dois quadros depois do "pronto" | 1,24 a 1,50 s |
| Verso capturado, relógio logo no "pronto" | 1,29 a 1,74 s |
| Verso capturado, relógio desde a montagem | 1,02 a 1,60 s, mediana 1,1 s |
| Idem, frentes montadas todas no quadro seguinte | 0,76 a 0,92 s, com travadas de 270 a 410 ms logo no começo do voo |
| Idem, frentes montadas uma por quadro (versão final) | 0,68 a 0,71 s, travadas de 120 a 310 ms no começo do voo |

O que entrou:

- Verso capturado uma vez em imagem, montado escondido na aba Votação (`captureRef` do `react-native-view-shot`).
  Os seis versos são a mesma imagem decodificada, sem textura. A rodada 3 estendeu a captura às frentes
  (`CardStudio`).
- Aquecimento na chegada à aba (`warmQuickDeck`): verso e capas carregam antes do toque. O lançador reaproveita a
  busca do ranking que já estiver em andamento.
- Relógio desde a montagem, sem sinal de "pronto" nem teto de espera. O passo limitado segue impedindo saltos.
- Frentes montadas uma por quadro, a de cima primeiro, e aquecidas com opacidade 0,01 até a virada. A rodada 3
  trocou isso por frentes já capturadas e enviadas à GPU uma vez, antes do toque.
- O monte real aparece pelo relógio, na thread de UI, por baixo da abertura. A gravação mostrou que a versão antiga
  e uma variante com a troca da rodada 1 (decidida pela flag do JS) deixavam um a três quadros sem cartas; a
  versão final não deixa nenhum.

O que foi avaliado e ficou de fora:

- **Skia**: não adotado nesta rodada. Depois da captura do verso, a espera restante era rota e montagem da tela,
  não desenho. A rodada 3 o adotou por outro motivo: o arrasto.
- **Aquecer ao pressionar** (`onPressIn`): o botão do kit (`apps/mobile/src/ui/button.tsx`) não expõe esse evento.
  O aquecimento na chegada à aba começa antes e cobre o mesmo ganho.
- **Margem menor para a sombra** e **frente mais leve no voo**: não testados; depois das mudanças acima, o
  desenho deixou de ser o gargalo da espera.

## O que mudou na rodada 3 (arrasto e cartas em imagem)

Depois da rodada 2, a abertura estava aceitável, mas arrastar e votar seguiam travados. Diagnóstico, pelo código da
versão anterior e por medida no emulador:

| Causa | Efeito |
| --- | --- |
| O brilho da carta de cima eram cinco views de 2 × a largura por 2 × a altura, cada uma com `mixBlendMode`, e as que somam de duas a quatro formas tinham ainda um grupo isolado com filhos mesclados (5 a 11 formas por carta), dentro de uma face também isolada | A cada quadro do arrasto, de 6 a 12 passadas fora da tela só para a carta de cima. A textura da carta não ajuda: o brilho se desloca e muda de opacidade com o dedo, então tudo se refaz |
| Gradientes das faixas de prisma expandidos em cerca de 300 paradas sobre a camada inteira | Desenho caro por pixel; a GPU os amostra por uma tabela de 256 cores, e as linhas finas saíam esmaecidas |
| Árvore de cada carta pesada: título com contorno em dez `Text`, janela da capa com sete imagens, sombras e `filter` | Montar a próxima carta durante o voo custava layout e rasterização no meio do movimento |
| Ao votar, o React trocava a carta de cima (que montava o brilho) e montava uma nova carta no fundo (com `onLayout` e um segundo render) durante o voo | Renders e commits no meio do voo |

Medido no emulador (detalhes em "Medidas"): no arrasto, quadro mediano de 950 ms na render thread e 3 quadros por
segundo na thread de UI; no voto por gesto, 900 ms.

O que entrou:

- **Cada carta são duas imagens capturadas uma vez** (`CardStudio`): a base (moldura, capa e sombra, com 32 pt de
  margem) e o que fica acima do brilho (vidro, janela da capa, título e selos). A captura é `captureRef` em pixels
  crus gravados num arquivo temporário, lidos fora da thread do JS e convertidos em `SkImage` sem PNG (`capture.ts`,
  `Skia.Image.MakeImage`). A aba Votação captura o verso e as frentes da abertura antes do toque, uma imagem por vez,
  em tempo ocioso do JS e só com a rolagem parada; o lançador não espera nenhuma captura.
- **Um único canvas para abertura e monte** (`DeckCanvas`): uma `Picture` gravada na thread de UI a cada mudança do
  relógio ou dos valores de movimento das cartas. A troca da abertura pelo monte acontece no mesmo desenho.
- **Brilho em shaders prontos** (`card-ink.ts`): o mesmo plano de brilho das views (`foil.ts`, testado em
  `tests/mobile/deck-cards.test.ts`) vira, uma vez por carta, um shader por camada com o modo de mescla na pintura.
  As faixas são um período só com repetição, em vez de 300 paradas. Por quadro muda só o deslocamento e a opacidade,
  e cada camada é desenhada na própria forma (`drawRRect` na face, `drawDRRect` na borda e na faixa da moldura), sem
  recorte e sem camada fora da tela.
- **Texturas enviadas uma vez, antes** (`Warmer`): um canvas de 1 pixel desenha cada imagem e cada brilho assim
  que a captura existe.
- **Gestos e regras sem mudança**: as views transparentes de cada carta recebem o arrasto e o toque e carregam os
  carimbos de voto; o canvas lê os mesmos valores de movimento. Nenhum render do React durante o arrasto.

O que foi avaliado e ficou de fora:

- **Texturas de view** (`renderToHardwareTextureAndroid`) para a carta de cima no arrasto: a textura é refeita a
  cada quadro, porque o brilho dentro dela muda.
- **`makeImageFromView` do Skia** para capturar: ignora `filter` e `mixBlendMode` das views, então o fundo das
  cartas com moldura e a borda do verso saíam diferentes (ver "Custo da captura").
- **Aquecer desenhando a peça escondida a cada quadro**, como na rodada 2: na primeira versão desta rodada, isso e
  o brilho limitado por recortes deixavam a abertura a 5 ou 6 quadros por segundo no emulador (sob carga maior, não
  comparável com a tabela abaixo). Trocados pelo `Warmer` e pelo desenho da forma.

Diferença visível: as linhas finas do brilho (a trama diagonal) ficaram mais nítidas, porque o período único não
passa pela tabela de 256 cores. É o desenho do site, que pinta o mesmo `repeating-linear-gradient`.

## Medidas

Emulador `Clube_A54` (Android 15, GPU SwiftShader), bundle de produção (`--no-dev --minify`), cinco cartas no modo
demonstração. A máquina estava carregada (load average de 20 a 180 em 32 núcleos) por outros trabalhos, então as
versões foram alternadas a cada abertura, sob a mesma carga: na rodada 1, 15 aberturas da antiga e 15 da nova; na
rodada 2, 12 da antiga e 30 das variantes da tabela acima, 3 delas na versão final. "Antes" é a versão anterior a
este trabalho; "Depois", a versão final da rodada 2, salvo indicação.
Quadros da thread de UI medidos com `useFrameCallback`; desenho com `dumpsys gfxinfo`.

| Medida | Antes | Depois |
| --- | --- | --- |
| Quadros da thread de UI durante a abertura | 3 por segundo (7 a 10 quadros no total) | 16 a 30 por segundo (40 a 57 quadros); 18 a 20 na versão final |
| Intervalo típico entre quadros (p50) | 330 ms | 33 a 50 ms |
| Maior travada no voo | 550 ms (até 1,1 s) | 100 a 310 ms, as maiores no começo, enquanto as frentes montam |
| Poses puladas | a maior parte do voo | nenhuma (passo limitado) |
| Toque → primeiro movimento das cartas | 0,78 a 1,72 s (mediana 0,92 s), com a carta e os botões piscando antes e o começo do voo pulado | 0,68 a 0,71 s (rodada 1: 2,0 a 3,8 s) |
| Idem, gravando a tela (gravação deixa os dois mais lentos) | 1,23 e 1,60 s | 0,85 e 1,01 s |
| Quadros sem cartas na troca pelo monte real | 1 a 3 | nenhum |
| Renderizações do React durante o voo | capas e janela da capa entravam no meio | nenhuma |

Leitura:

- O ganho é no que se refaz a cada quadro: cerca de sete vezes menos trabalho por quadro na mesma GPU emulada.
- O que sobra no emulador é compor seis texturas grandes com perspectiva numa GPU emulada na CPU. Num celular isso
  é trabalho trivial para a GPU, mas o número de um celular ainda precisa ser medido depois de recompilar o APK
  (com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`).
- A espera depois do toque agora é a atualização do ranking (~80 ms), a rota (~170 ms) e a montagem da tela
  (~300 ms no emulador). Os 600 ms do alvo ficaram perto no emulador; num celular, com GPU de verdade, montagem e
  rasterização são uma fração disso, mas o número ainda precisa ser medido num aparelho.
- No emulador a abertura dura mais que a nominal (cerca de 2,4 s em vez de 1,6 s), porque o passo limitado prefere
  pausar a pular. Num aparelho a 60 Hz, a duração é a nominal.
- Vídeos e quadros: `outputs/app-polimento-2026-12-10/animacoes/` (fora do repositório).

### Rodada 3

Mesmo emulador, APK de release com o bundle de produção e um contador de quadros temporário (`useFrameCallback` na
thread de UI, `requestAnimationFrame` no JS) e `dumpsys gfxinfo` por fase. Cada medida: abertura; três arrastos
lentos de ida e volta sem votar; quatro votos Neutro por gesto. Versões alternadas sob a mesma carga (load average
de 10 a 17 em 32 núcleos), duas medidas de cada.

| Medida | Antes | Depois |
| --- | --- | --- |
| Arrasto: quadro mediano da render thread (`gfxinfo` p50 / p90) | 950 ms / 1000 a 1050 ms | 150 ms / 200 ms |
| Arrasto: quadros da thread de UI | 3 por segundo (p50 333 ms, máximo 650 ms) | 7 por segundo (p50 133 ms, máximo 250 a 320 ms) |
| Voto por gesto: quadro mediano da render thread (p50 / p90) | 900 ms / 1100 ms | 150 ms / 250 a 300 ms |
| Abertura: quadro mediano da render thread (p50 / p99) | 81 a 85 ms / 550 ms | 69 a 85 ms / 250 a 350 ms |
| Abertura: quadros da thread de UI (mediana das janelas de 1 s) | 24 a 25 por segundo | 18 a 19 por segundo |
| Renderizações do React durante o arrasto | nenhuma | nenhuma |

Leitura:

- No arrasto e no voto, o quadro ficou seis vezes mais barato no mesmo emulador. O que sobra lá é pintar pixels numa
  GPU emulada na CPU: de três a quatro cartas de cerca de 1,7 milhão de pixels cada, com cinco camadas de brilho na
  de cima.
- Na abertura, o canvas desenha na thread de UI, então o custo de desenho que antes ficava na render thread aparece
  na thread de UI (de 24 para 18 quadros por segundo nela). O que chega à tela ficou igual ou melhor: mediana de 69 a
  85 ms contra 81 a 85 ms, e o pior quadro caiu de 550 ms para 250 a 350 ms.
- Num celular, a diferença decisiva é outra: cada passada fora da tela da versão anterior é uma troca de alvo de
  desenho, que numa GPU de celular por blocos (a Mali-G68 do Galaxy A54) grava a camada na memória e a lê de volta. A
  versão anterior fazia de 6 a 12 por quadro de arrasto; a nova não faz nenhuma, e os cerca de 20 milhões de pixels
  por quadro, sem trocas de alvo, ficam dentro do orçamento de uma GPU dessa faixa. É uma estimativa: o número de um
  celular ainda precisa ser medido com este APK.
- Web: `apps/web/src/components/quick-card/quick-card.tsx` tem a mesma estrutura, uma camada `motion.div` com
  `mix-blend-mode` por camada de brilho, que se desloca com o ponteiro. Não foi medida nesta rodada. Proposta: medir o
  arrasto no painel Performance do Chrome com CPU 4× mais lenta e, se travar, levar o brilho da carta de cima para um
  único `<canvas>` (ou WebGL) com os mesmos gradientes.
- Dados, vídeos e quadros: `outputs/app-polimento-2026-12-10/animacoes/rodada3/` (fora do repositório).

### Rodada 3: custo da captura e espera depois do toque

Mesmo emulador e APK de release, com marcas temporárias no JS (tempos, estatísticas do coletor do Hermes) e um
`atrace` de escalonamento que dá, por captura, os trechos contínuos em que a thread do JS e a thread principal
ficaram ocupadas. Por imagem capturada (cada carta são duas; o verso, uma):

| Captura | Maior trecho no JS | JS total | Coletas de lixo | Thread principal, imagem de base (maior trecho) | Aparência |
| --- | --- | --- | --- | --- | --- |
| `captureRef` em base64 (versão revisada) | 14 a 57 ms | 32 a 76 ms | 4 a 5 | 30 a 39 ms | referência |
| `captureRef` em arquivo temporário (adotada) | 7 a 33 ms | 21 a 69 ms | 3 a 4 (2 a 17 ms) | 34 a 88 ms | idêntica (diferença 0) |
| `makeImageFromView` do Skia | 1 a 9 ms | 2 a 10 ms | 1 | 52 a 63 ms | cartas inteiras: diferença ≤ 3/255; cartas com moldura: 19 a 37% dos pixels mudam mais de 16/255 (fundo mais claro e lavado, sem o `filter`); verso: 0,4% |

Leitura:

- O arquivo temporário tira do JS a decodificação de 8,6 MB de base64 por imagem; o JS só copia os bytes lidos
  fora da thread para o Skia. A alocação no heap do JS cai para 10 a 40 KB por imagem; as coletas restantes vêm da
  memória externa (os bytes da imagem), não de objetos.
- O trecho caro de qualquer captura fica na thread principal: `view.draw` em software, de 34 a 88 ms no emulador,
  da mesma ordem nas três formas (a variação acompanha a carga do emulador). Por isso a captura espera a rolagem da aba parar por 400 ms (`useScrollOffset` da tela) e
  roda uma imagem por vez, em tempo ocioso do JS (`requestIdleCallback`). Durante a abertura do baralho ela pausa.
- Densidade menor não compensa: a carta é desenhada 1:1 na densidade da tela (escala até 1,05 na de cima). Capturar a
  2/3 amolece o título e o selo de forma visível (`rodada3/captura3/densidade.png`), e o `view.draw` na thread
  principal acontece na resolução cheia de qualquer jeito (a biblioteca reduz a imagem depois).

Espera depois do toque, medida do toque no botão "Votar rápido" ao primeiro quadro em que o relógio passa de 0:

| Versão | Toque → primeiro movimento |
| --- | --- |
| Rodada 2 (medida a partir da marca no lançador) | 0,68 a 0,71 s |
| Rodada 3 revisada, do toque | 1,28 a 1,43 s: cerca de 1 s antes do lançador (a vez na fila de janelas automáticas exige duas checagens de 400 ms de calma) e 0,29 a 0,40 s do lançador ao movimento |
| Rodada 3 final, do toque | 0,26 a 0,42 s (uma abertura em 0,73 s) |

- O toque abre o baralho na hora. A fila de janelas automáticas (`useGateTurn`) continua valendo para a abertura
  automática na chegada à aba, que não é um toque.
- O lançador navega antes de atualizar o ranking (regra "Respond at the tap" de `docs/app-nativo.md`); o baralho
  já tem o ranking em cache, e a atualização chega por baixo; quando nada mudou, o React Query mantém a mesma
  referência dos dados.
- Do lançador ao movimento: rota e primeiro render cerca de 130 a 150 ms, montagem cerca de 30 ms, e o restante até o
  primeiro quadro desenhado.
- Dados: `outputs/app-polimento-2026-12-10/animacoes/rodada3/captura`, `captura2` e `captura3` (fora do repositório).

## v4: só o Skia desenha as cartas

A rodada v4 trocou a captura de views por faces pintadas direto no Skia; as seções acima ficam como histórico.

### App

- **Só o Skia desenha cartas.** Nenhuma view RN fica acima do canvas com arte de carta. Sobre o canvas há apenas as
  views transparentes da carta do topo e das que voam (alvo do gesto e carimbos JOGARIA/NÃO/TANTO FAZ).
- **Faces pintadas no Skia, sem captura de view** (`deck/card-paint.ts`): base (sombra, aro, capa ou fundo do gênero,
  véu) e camada de cima (janela da capa com reflexo, título em `Paragraph` com Geist 800/900, gema do ano, etiquetas de
  gênero, consoles, horas, aro de vidro) vão para superfícies raster (`Skia.Surface.Make`) **no thread JS**, a até
  2,5× de densidade. O fundo desfocado das capas largas é desenhado a 1/8 e ampliado. Nada roda no thread principal.
- **Fila** (`deck/card-store.ts`): prioridade pela profundidade (topo primeiro, alternando baralho e aba Votação);
  pausa com o dedo na carta, com carta em voo e com a folha de motivo aberta; capa que falha tenta 3 vezes, depois a
  face sai sem capa e a capa continua sendo tentada; erro de pintura tenta de novo com espera 1 s, 3 s, 9 s… até 30 s, nunca desiste. Cache de 8
  faces que nunca descarta uma carta pedida (pilha, voo, abertura, próximas 6); as descartadas recebem `dispose()`
  3 s depois. A capa vive só enquanto a face é pintada.
- **Canvas** (`deck/DeckCanvas.tsx`): 8 slots fixos de shared values; a cena (ordem, sprite por slot, topo, pilha da
  abertura, verso) é um shared value escrito pelo JS só quando a pilha muda ou uma face fica pronta. O worklet é criado
  uma vez (dependências primitivas) e reaproveita um `PictureRecorder`; o canvas começa 48 pt acima do palco. Carta sem
  face é desenhada como verso dentro do canvas. Foil (camadas de blend) só na carta do topo.
- **Aquecimento**: um canvas 1×1 desenha cada face pronta uma vez, para o upload de textura acontecer fora do voo.
- **Voto que falha**: a carta volta voando do ponto de saída para o topo (mola de 360 ms) e o aviso diz qual jogo não
  foi salvo (`quickVoteFailedMessage`).
- **Aba Votação sob o modal**: com o baralho aberto, o ledger mostrado fica congelado e a lista não reconcilia (`Hold`);
  retoma ao fechar. Foco por `useFocusEffect` num ref, sem `useIsFocused`.

### Orçamento (120 Hz, 8,3 ms)

| Onde | Por quadro durante o arrasto | Por voto |
| --- | --- | --- |
| Thread de UI | 1 `SkPicture` gravada; por carta visível: 1 matriz 3D, 2 imagens, véu; foil (até 5 camadas) só no topo | nada além das molas |
| Thread JS | nada | ~3-4 renders do deck (estado da máquina, ledger, fim do voo), 1-2 escritas da cena; nenhuma reconstrução do worklet |

### Plano B registrado

Se o foil do topo não couber no A54: carta parada sem foil durante o arrasto (só no repouso).
