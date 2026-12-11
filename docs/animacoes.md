# Animações de destaque: padrão de desempenho

Vale para o app (`apps/mobile`) e para a web (`apps/web`). Complementa [app-nativo.md](./app-nativo.md) (princípios 4 a 6)
e [themes-performance.md](./themes-performance.md) (custos de CSS nos temas da web).

## Resumo

Uma animação de destaque (a abertura do baralho da votação rápida, uma celebração, a cena de um tema) pode ser
tão rica quanto se queira, desde que cada quadro custe pouco. O custo não está no número de efeitos, e sim no que
o aparelho refaz a cada quadro. A regra que resume este documento:

> **Prepare antes do toque, comece no primeiro quadro, transforme em imagem tudo o que é estático e, durante o
> movimento, mude só posição, giro e opacidade, a partir de um único relógio de passo limitado ou do dedo, sem
> React, sem layout e sem camadas fora da tela. O que muda a cada quadro (o brilho que segue a inclinação) é um
> shader pronto, desenhado direto sobre a imagem.**

O baralho da votação rápida seguia o oposto: montava doze cartas pesadas no mesmo quadro em que começava a animar
e redesenhava sombras, mesclas e filtros de cada carta a cada quadro. No emulador a abertura rodava a cerca de 3
quadros por segundo. Foi refeito em três rodadas (seção "Exemplo resolvido"). A primeira levou o voo da abertura a
16 a 30 quadros por segundo no mesmo emulador, cuja GPU é emulada na CPU, mas alongou a espera depois do toque. A
segunda tirou o preparo do caminho crítico: o primeiro movimento sai 0,68 a 0,71 s depois do toque. A terceira
atacou o arrasto, que seguia travado: cada carta virou duas imagens capturadas uma vez, e o baralho inteiro, abertura
e monte, virou um único canvas Skia com o brilho em shaders. No emulador, o quadro mediano do arrasto caiu de 950 ms
para 150 ms, e o do voto por gesto, de 900 ms para 150 ms.

## Dois tipos de movimento

| | Micro-interação e transição | Animação de destaque |
| --- | --- | --- |
| Exemplos | pressionar um botão, abrir um menu, trocar de aba, empurrar uma página, folha subindo | abertura do baralho, cartas voando, celebração de recompensa, cena animada do tema |
| Duração | 120 a 400 ms | 0,8 a 3 s, ou enquanto o dedo arrasta |
| Quem anima | o sistema ou o kit (`Press`, `Sheet`, pilha nativa, tokens de movimento) | código da área, com um relógio próprio |
| Elementos | um ou poucos | muitos, em camadas, com efeitos |
| Começa | no toque, sem esperar nada | no primeiro quadro depois de montar; o preparo caro acontece antes do toque ou escalonado no começo do voo |
| Regras | tokens de movimento (`apps/mobile/src/lib/motion.tsx`, CSS `--spring-*` na web) | este documento |

Uma micro-interação nunca espera: responde no mesmo quadro do toque. Uma animação de destaque também não deve
esperar: o tempo entre o toque e o primeiro movimento faz parte dela. O que é caro se prepara antes do toque (quando
aparece a tela que oferece o botão) ou entra escalonado nos primeiros quadros, enquanto a coreografia ainda mostra
pouco.

## Orçamento por quadro

| Tela | Quadro | Para a animação |
| --- | --- | --- |
| 60 Hz | 16,7 ms | cerca de 10 ms, o resto é do sistema |
| 90 Hz | 11,1 ms | cerca de 6 ms |
| 120 Hz | 8,3 ms | cerca de 4 ms |

Cada quadro passa por três trabalhadores, e qualquer um deles pode estourar o orçamento:

1. **JS** (React): deveria estar parado durante o voo. Render, efeito ou `setState` no meio do voo atrasam
   gestos e o fim da animação.
2. **Thread de UI** (Reanimated, worklets, layout nativo): calcula os estilos animados e os aplica. O custo cresce
   com o número de views animadas. Na Nova Arquitetura, sem a opção síncrona descrita abaixo, cada quadro faz um
   commit na árvore de sombra com todas as views animadas.
3. **Render thread e GPU**: desenham. Sombra com desfoque, `filter`, `mixBlendMode`, `blurRadius` e opacidade de
   grupo abrem passadas fora da tela. Se o conteúdo não está em imagem ou textura, elas se repetem a cada quadro.
   No Android, um canvas do React Native Skia desenha na thread de UI (item 2), não na render thread: o custo de
   desenho dele atrasa também os gestos.

## Regras

### 1. Biblioteca consagrada antes de código próprio

Prefira uma biblioteca conhecida, robusta e mantida a construir do zero (princípio 5 de `app-nativo.md`). Ordem
de escolha para uma animação de destaque:

| Caso | Ferramenta |
| --- | --- |
| Views e cartões existentes que voam, giram e aparecem | Reanimated 4 (valores compartilhados e worklets); para movimentos que só dependem do estado, as animações CSS do Reanimated |
| Cena desenhada: partículas, shaders, brilho holográfico, cartas cujo brilho segue o dedo, dezenas de objetos, desfoque animado | React Native Skia (`@shopify/react-native-skia`), um único canvas dirigido pelo Reanimated |
| Ilustração animada feita por designer, com estados (vitória, desbloqueio) | Rive (`@rive-app/react-native`); Lottie quando a arte vem do After Effects e é só reprodução |
| Web | Web Animations API ou CSS em `transform` e `opacity`; View Transitions para troca de página inteira |

Arte estática e complexa (o verso e a frente de cada carta do baralho) é capturada uma vez em imagem com
`react-native-view-shot` (`captureRef`) e desenhada como imagem. Quando sobre a imagem há um efeito que muda a cada
quadro (o brilho que acompanha a inclinação), imagem e efeito vão para um canvas Skia: a captura sai em pixels crus
(`format: 'raw'`) e vira `SkImage` sem passar por PNG (`Skia.Image.MakeImage`), e o efeito é um shader com o modo de
mescla na própria pintura (regra 5). O `makeImageFromView` do Skia não serve para capturar essas cartas: ele ignora
`mixBlendMode` e as pinturas de camada.

Uma dependência nativa nova exige recompilar o APK e uma linha na tabela de decisões de `app-nativo.md`.

### 2. Um relógio, tudo derivado

- Um único valor compartilhado (`clock`) vai de 0 à duração total, avançado na thread de UI por
  `useFrameCallback`.
- **Passo limitado**: cada quadro avança o relógio pelo tempo real do quadro, até no máximo 50 ms
  (`advanceDealClock` em `apps/mobile/src/areas/voting/deck/entrance.ts`). Um quadro atrasado pausa a animação em vez
  de pular poses; com `withTiming`, que segue o relógio do sistema, um quadro de 400 ms fazia as cartas surgirem já
  no meio do voo. Num celular a 60 Hz o passo nunca chega ao teto e a duração é a nominal.
- Cada pose é uma função pura do tempo (`'worklet'`): `pose = f(t, índice)`. Escalonamento é aritmética
  (`início + índice × intervalo`), não `setTimeout`, `withDelay` por elemento nem cadeia de callbacks.
- As constantes ficam no domínio (`QUICK_DECK_ENTRANCE` em `packages/domain`), as mesmas para a web e o app.
- Pular a abertura (toque) leva o relógio ao fim. Com movimento reduzido, a mesma linha do tempo vira um fade curto.

### 3. Preparar antes do toque, começar já, escalonar o caro

O tempo entre o toque e o primeiro movimento é parte da animação. A primeira versão deste padrão (montar tudo nos
bastidores, esperar cada peça avisar que ficou pronta, armar o relógio dois quadros depois) deixou o voo fluido, mas
a espera ficou maior que a da versão antiga. O padrão:

1. **Preparar antes da intenção.** Dados e imagens carregam quando aparece a tela que oferece a animação, não no
   toque (`warmQuickDeck` quando a aba Votação tem cartas pendentes). O lançador não espera nada: navega no toque e
   atualiza o ranking em paralelo, reaproveitando uma busca já em andamento (`refetchQueries` com
   `cancelRefetch: false`).
2. **Arte estática complexa vira imagem, uma vez.** As peças são montadas uma vez, fora da vista, e capturadas
   (`CardStudio` em `apps/mobile/src/areas/voting/deck/`: o verso e, uma carta por vez, cada frente em duas imagens,
   a base e o que fica acima do brilho). Na animação, cada peça é uma imagem: nada a montar nem a rasterizar. Se a
   captura de uma frente ainda não existe, a carta aparece de costas.
3. **Começar no primeiro quadro.** O relógio começa quando a cena monta, sem esperar sinal de "pronto". O passo
   limitado (regra 2) absorve os primeiros quadros lentos sem pular poses, e a coreografia começa com pouco na tela
   (as cartas entram de fora da tela). Esperar "pronto" custa duas vezes: o sinal do JS chega antes do desenho
   nativo, e o `setState` que arma o relógio provoca mais um render da tela inteira, que no emulador custou mais um
   quadro de 250 a 300 ms.
4. **Enviar à GPU uma vez, antes.** O primeiro desenho de uma imagem a envia à GPU, e o primeiro uso de um shader o
   compila. No baralho, um canvas de 1 pixel com opacidade 0,01 (`Warmer` em `CardStudio.tsx`) desenha cada imagem
   e cada brilho uma vez, assim que a captura existe, ainda na aba Votação. Todos os canvas Skia da thread de UI
   usam o mesmo contexto de GPU, então a textura fica pronta para o baralho. Aquecer desenhando a peça escondida a
   cada quadro também funciona, mas paga o desenho inteiro em todo quadro. Opacidade 0 não serve para aquecer: o
   sistema não desenha, e o envio cai no quadro em que a peça aparece (medido: travada de 2,3 s).
5. **Passar a vez no mesmo desenho.** A troca da animação pelo conteúdo real é decidida pelo relógio, na thread de
   UI. No baralho, abertura e monte são o mesmo canvas: o quadro em que o relógio chega ao fim já desenha o monte.
   Com a troca decidida por uma flag do JS, alguns quadros ficavam sem nenhuma carta.
6. **Durante o movimento, só o previsto.** Nada monta nem renderiza. O conteúdo das cartas é congelado no preparo;
   capas que chegam depois esperam o fim.

### 4. Desenhar imagens, não árvores de views

Conteúdo estático que se move não é redesenhado a cada quadro. Duas formas, nesta ordem:

- **Imagem capturada uma vez e desenhada num canvas** (regra 3, item 2): o quadro custa desenhar a imagem com a
  transformação. É a forma do baralho, e a única que serve quando um efeito sobre a peça muda a cada quadro.
- **Textura de view** (`renderToHardwareTextureAndroid` no Android, `shouldRasterizeIOS` no iOS) quando a peça é
  uma view comum que nada muda durante o movimento. A transformação animada fica numa view acima da textura, e o
  que muda (um escurecimento) fica fora dela, como irmã: qualquer mudança dentro da textura obriga a refazê-la.

Nas duas, a imagem corta o que passa da borda: deixe margem para a sombra externa (a carta usa 32 pt de cada lado).
Memória: largura × altura × 4 bytes por imagem, e o mesmo de novo na GPU depois do envio. Uma carta de 360 × 503 pt
em densidade 2,625 ocupa cerca de 6,6 MB na base (com a margem) e 5 MB na camada de cima; o baralho guarda as
imagens de até 8 cartas (as 6 seguintes e as últimas votadas), cerca de 90 MB.

### 5. Só `transform` e `opacity` por quadro

- Nunca anime `width`, `height`, `top`, `left`, `margin`, `padding`, sombras, `filter`, gradientes ou raio.
- Efeitos caros (sombra com desfoque, `mixBlendMode`, `filter`, `blurRadius`, contorno de texto em camadas) são
  desenhados uma vez, dentro da imagem.
- Um efeito que muda a cada quadro é um shader pronto (gradiente ou `RuntimeEffect`), criado uma vez, com o modo
  de mescla na própria pintura (`paint.setBlendMode`) e desenhado direto na forma que cobre (`drawRRect`,
  `drawDRRect`). Por quadro muda só o deslocamento e a opacidade. Nada de `saveLayer`, de recorte com
  antisserrilhado (`clipRRect`, `clipPath`) para limitar o efeito, nem de retângulo maior que a forma.
- 3D com `perspective` e `rotateY` é barato quando aplicado a uma imagem.

### 6. Imagens decodificadas e no tamanho de exibição

- Carregue com `Image.loadAsync(url, { maxWidth, maxHeight })` e passe o `ImageRef` à `Image`: o bitmap já está
  decodificado e não pisca. `Image.prefetch` só aquece o cache em disco.
- O primeiro desenho de um bitmap envia a textura à GPU ("Slow bitmap uploads" no `gfxinfo`): faça isso no preparo.
- Imagem do tamanho da tela, não do original: uma capa de 2000 px decodificada para uma janela de 300 px gasta
  memória e envio sem ganho.

### 7. Poucas views animadas

- Uma animação de destaque mira em até cerca de 20 views animadas. O guia do Reanimated fala em até cerca de
  100 em Android de entrada; o custo cresce com cada uma.
- Agrupe: uma view animada por carta, não uma por camada da carta. Num canvas, a medida equivalente são os
  desenhos por quadro: o baralho desenha de três a seis cartas, cada uma com duas imagens e até cinco formas com
  shader.
- Views transparentes que só recebem o toque (uma por carta no baralho) podem seguir animadas: não desenham nada.

### 8. Medir em release, num aparelho

O modo de desenvolvimento distorce: o JS fica várias vezes mais lento e os avisos de desenvolvimento entram nos
quadros. Meça com o bundle de produção (`npx expo start --dev-client --no-dev --minify`) e, antes de concluir, num
celular. O emulador desta máquina desenha com SwiftShader (GPU emulada na CPU): ele exagera o custo de desenho e
serve para comparar antes e depois, não para dar o número de um celular.

### 9. Web

- Web Animations API ou CSS, só em `transform` e `opacity`: o compositor continua a animação mesmo com a thread
  principal ocupada.
- Conteúdo estático durante o voo: o navegador rasteriza cada camada uma vez. `will-change` só no elemento que vai
  se mover e só enquanto se move.
- Sem `filter`, `backdrop-filter` ou `mix-blend-mode` animados; desfoque pronto em imagem.
- FLIP para levar um elemento de um lugar a outro; View Transitions para troca de página inteira.
- Meça no painel Performance do Chrome com CPU 4× mais lenta.

## Como medir

| O quê | Como |
| --- | --- |
| Quadros da thread de UI no voo | `useFrameCallback` do Reanimated guardando `info.timestamp` e o valor do relógio; mostre intervalo médio, p90, máximo e em que ponto da linha do tempo caiu cada travada |
| Quadros do JS | laço de `requestAnimationFrame` no mesmo período |
| Toque → primeiro movimento | do toque (marca no lançador) ao primeiro quadro da thread de UI em que o relógio passa de 0; marque as etapas (dados, imagens, rota, montagem) para ver onde está a espera |
| Comparar variantes | alternar as versões a cada abertura (A, B, A, B…) sob a mesma carga, com várias aberturas de cada |
| Desenho (render thread, GPU) | `adb shell dumpsys gfxinfo <pacote> reset` antes, `dumpsys gfxinfo <pacote>` depois: quadros com atraso, percentis, "Slow issue draw commands", "Slow bitmap uploads" |
| Renderizações do React | contador por componente durante o voo; o alvo é zero |
| Rastreamento completo | Perfetto (`FrameTimeline`) ou o perfil de renderização de GPU do Android; Flashlight (BAM) para nota de desempenho de um APK de release |
| Web | painel Performance do Chrome, CPU 4× mais lenta; aba Rendering com "Paint flashing" e "Layer borders" |

## Checklist

- [ ] A ferramenta é a mais simples que resolve (tabela da regra 1); dependência nova registrada.
- [ ] Um relógio, poses como funções puras do tempo, constantes no domínio.
- [ ] Nada monta, desmonta ou renderiza durante o voo; conteúdo congelado no preparo.
- [ ] Imagens carregadas com `loadAsync`, no tamanho de exibição, antes do toque.
- [ ] Toque → primeiro movimento medido. Nada espera sinal de "pronto"; peças caras capturadas em imagem antes do
      toque e enviadas à GPU uma vez.
- [ ] A troca para o conteúdo real é decidida pelo relógio, na thread de UI, de preferência no mesmo canvas.
- [ ] Conteúdo estático que se move está em imagem (ou textura), com margem para a sombra.
- [ ] Por quadro, só transformação e opacidade; efeito que muda é shader pronto desenhado na forma, sem camada
      fora da tela.
- [ ] Até cerca de 20 views animadas.
- [ ] Movimento reduzido: fade curto. Toque pula a animação.
- [ ] Medido antes e depois em bundle de release; números no PR.

## Anti-padrões

| Anti-padrão | Por que trava | No lugar |
| --- | --- | --- |
| Montar a cena inteira no mesmo quadro em que o relógio começa, com tempo do sistema | Layout, decodificação e rasterização entram nos primeiros quadros; com tempo linear, o começo da animação é pulado | Peças caras em imagem ou escalonadas; relógio de passo limitado |
| Esperar a cena inteira ficar pronta antes de começar | A espera depois do toque soma o preparo de tudo; o "pronto" do JS chega antes do desenho, e armar custa mais um render | Preparar antes do toque e começar no primeiro quadro (regra 3) |
| Desenhar várias cópias de uma arte complexa | Uma textura a rasterizar por cópia, para a mesma imagem | Capturar uma vez em imagem e reutilizar |
| Trocar a animação pelo conteúdo real por uma flag do JS | O estilo animado muda um ou mais quadros depois do commit que desmonta a animação: quadros vazios | Decidir a troca pelo relógio, na thread de UI |
| Relógio que segue o tempo do sistema (`withTiming`) numa cena pesada | Um quadro atrasado faz a animação saltar poses inteiras | Relógio de passo limitado (regra 2) |
| Sombra, `filter` e `mixBlendMode` em algo que se move, sem textura | Uma passada fora da tela por efeito, a cada quadro | Imagem capturada; efeito pronto dentro dela |
| Brilho em views com `mixBlendMode` que se movem com o dedo | Uma camada fora da tela por view mesclada, a cada quadro; uma textura não ajuda, porque o brilho muda | Imagem capturada e shader com o modo de mescla na pintura, num canvas |
| Recorte com antisserrilhado para limitar um efeito, ou efeito pintado num retângulo maior que a forma | Máscara de cobertura e pixels pintados à toa a cada quadro, piores sob perspectiva | Desenhar a própria forma (`drawRRect`, `drawDRRect`) com o shader |
| Aquecer desenhando a peça escondida a cada quadro | O desenho inteiro é pago em todo quadro | Desenhar uma vez, antes, num canvas de 1 pixel |
| Uma view animada por camada de efeito | Commit e estilo calculados para cada uma, a cada quadro | Uma view animada por objeto que se move |
| `setTimeout` ou `withDelay` por elemento | Relógios independentes se desencontram quando um quadro atrasa | Um relógio e aritmética |
| Estado do React mudando no voo (capa que chega, contador) | Re-render e commit no meio da animação | Congelar no preparo, atualizar no fim |
| Elemento escondido com opacidade 0 que ainda será mostrado | Na primeira vez que aparece, o sistema rasteriza e envia texturas naquele quadro | Opacidade 0,01 alguns quadros antes de aparecer |
| Medir só em desenvolvimento ou só no emulador | Números até dez vezes piores, por motivos que não existem no celular | Bundle de release e um celular |

## Exemplo resolvido: baralho da votação rápida

### Como funciona

A linha do tempo é a mesma nos dois apps (`QUICK_DECK_ENTRANCE` em `packages/domain/src/quick-voting-card.ts`):
até seis cartas caem de baixo, uma a cada 65 ms (340 ms cada); aos 720 ms o monte vira de costas para frente em
520 ms, com elevação e inclinação; aos 1150 ms as cartas se abrem nas posições do monte e as de trás escurecem;
cabeçalho e botões entram a partir de 1180 ms. Total: cerca de 1,5 s.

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
- **Web** (`apps/web/src/components/quick-card/quick-deck-opening.tsx`): Web Animations API em `transform` e
  `opacity`, um monte com `preserve-3d` e `backface-visibility`, cartas estáticas durante o voo. Já seguia estas
  regras: o compositor anima sem depender da thread principal, e a animação só ganha horário de início quando o
  primeiro quadro fica pronto, então nada é pulado. Não foi medida nesta rodada.

### O que travava no app

| Causa | Efeito |
| --- | --- |
| Doze árvores de carta (seis frentes, seis versos) e as cartas do monte montadas no mesmo commit em que o relógio começava | O primeiro quadro do voo esperava todo o layout, a decodificação e a rasterização |
| Cada frente desenhada direto a cada quadro: sombras com desfoque, camadas de brilho com `mixBlendMode`, `filter` na capa desfocada, sombra no ícone, texto com oito cópias de contorno | Centenas de operações de desenho e várias passadas fora da tela por carta, por quadro |
| Medida da janela da capa (`onLayout` → segundo render) e capas que chegavam durante o voo | Renders do React e commits no meio da animação |
| Relógio em `withTiming` | Com quadros de 300 a 1100 ms, a animação saltava poses: o voo de 1,6 s aparecia em 7 a 10 quadros |

A gravação também mostrou defeitos visíveis além da lentidão: no primeiro quadro a carta de cima e os botões
apareciam antes da abertura; os versos saíam pretos por alguns quadros (imagem ainda não desenhada); e na troca da
abertura pelo monte de verdade a tela ficava sem cartas por alguns quadros.

### O que mudou na rodada 1 (fluidez do voo)

- Cada lado da carta fica numa textura (`renderToHardwareTextureAndroid` / `shouldRasterizeIOS`) com 32 pt de margem
  para a sombra; a transformação fica na view de cima; o escurecimento é uma view irmã, fora da textura. A rodada 3
  trocou as texturas por imagens num canvas.
- Preparo nos bastidores: com o relógio em −1 as cartas ficavam na pose inicial com opacidade 0,01, cada frente
  avisava quando terminava de medir a janela da capa, e o relógio começava dois quadros depois da última (ou depois
  de 600 ms). A rodada 2 removeu esse preparo.
- Relógio de passo limitado (`advanceDealClock`, testado em `tests/mobile/deck-entrance.test.ts`) no lugar de
  `withTiming`.
- A arte de todas as cartas da abertura é congelada no preparo, então nada muda nas cartas durante o voo.
- Reanimated com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (em `apps/mobile/package.json`): `transform` e `opacity`
  vão direto às views nativas, sem commit por quadro. Opção estática: vale depois de recompilar o APK.

### O que mudou na rodada 2 (espera depois do toque)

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

### O que mudou na rodada 3 (arrasto e cartas em imagem)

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

### Medidas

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

#### Rodada 3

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

#### Rodada 3: custo da captura e espera depois do toque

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

## Fontes

- Reanimated, guia de desempenho: <https://docs.swmansion.com/react-native-reanimated/docs/guides/performance>
- Reanimated, opções estáticas (`ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` e outras):
  <https://docs.swmansion.com/react-native-reanimated/docs/guides/feature-flags/>
- Reanimated, animações CSS: <https://docs.swmansion.com/react-native-reanimated/docs/css-animations/overview>
- Margelo, desempenho de animações na Nova Arquitetura (Discord):
  <https://margelo.com/blog/margelo-discord-react-native-performance>
- Expo, custo real das animações em React Native (comparativo em celular de entrada):
  <https://expo.dev/blog/the-real-cost-of-react-native-animations-benchmarking-every-approach>
- React Native, props de View (`renderToHardwareTextureAndroid`, `shouldRasterizeIOS`,
  `needsOffscreenAlphaCompositing`): <https://reactnative.dev/docs/view>
- React Native, estilos de View (`boxShadow`, `filter`, `mixBlendMode`): <https://reactnative.dev/docs/view-style-props>
- React Native, desempenho e builds de release: <https://reactnative.dev/docs/performance>
- Android, renderização lenta, orçamento por quadro e envio de bitmaps:
  <https://developer.android.com/topic/performance/issues/render>
- Android, perfil de renderização de GPU: <https://developer.android.com/topic/performance/rendering/inspect-gpu-rendering>
- Perfetto, FrameTimeline: <https://perfetto.dev/docs/data-sources/frametimeline>
- Flashlight (BAM): <https://github.com/bamlab/flashlight>
- react-native-view-shot (`captureRef`): <https://github.com/gre/react-native-view-shot>
- React Native Skia, captura de views (`makeImageFromView`): <https://shopify.github.io/react-native-skia/docs/snapshotviews>
- React Native Skia, `Picture` e gravação de desenho: <https://shopify.github.io/react-native-skia/docs/shapes/pictures>
- React Native Skia, animações com Reanimated: <https://shopify.github.io/react-native-skia/docs/animations/animations>
- React Native Skia, shaders e gradientes: <https://shopify.github.io/react-native-skia/docs/shaders/gradients>
- React Native Skia, imagens a partir de pixels (`MakeImage`): <https://shopify.github.io/react-native-skia/docs/images>
- Skia, modos de mescla: <https://skia.org/docs/user/api/skblendmode_overview/>
- Arm, boas práticas para GPUs Mali (passadas de render e largura de banda):
  <https://developer.arm.com/documentation/101897/latest/>
- TanStack Query, `refetchQueries` e `cancelRefetch`: <https://tanstack.com/query/latest/docs/reference/QueryClient>
- expo-image (`loadAsync`, `ImageRef`, `prefetch`): <https://docs.expo.dev/versions/latest/sdk/image/>
- Rive em React Native: <https://rive.app/docs/runtimes/react-native>; Rive e Lottie comparados:
  <https://callstack.com/blog/lottie-vs-rive-optimizing-mobile-app-animation>
- web.dev, animações de alto desempenho: <https://web.dev/articles/animations-guide>
- MDN, Web Animations API: <https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API/Using_the_Web_Animations_API>
- FLIP: <https://aerotwist.com/blog/flip-your-animations/>
- View Transitions: <https://developer.chrome.com/docs/web-platform/view-transitions>
- Chrome DevTools, painel Performance: <https://developer.chrome.com/docs/devtools/performance/reference>
