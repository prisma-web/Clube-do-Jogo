# Animações de destaque: padrão de desempenho

Vale para o app (`apps/mobile`) e para a web (`apps/web`). Complementa [app-nativo.md](./app-nativo.md) (princípios 4 a 6)
e [themes-performance.md](./themes-performance.md) (custos de CSS nos temas da web).

## Resumo

Uma animação de destaque (a abertura do baralho da votação rápida, uma celebração, a cena de um tema) pode ser
tão rica quanto se queira, desde que cada quadro custe pouco. O custo não está no número de efeitos, e sim no que
o aparelho refaz a cada quadro. A regra que resume este documento:

> **Prepare tudo antes, rasterize o que é estático e, durante o voo, mova só `transform` e `opacity`, a partir de
> um único relógio, sem React, sem layout e sem redesenhar efeitos.**

A abertura do baralho seguia o oposto: montava doze cartas pesadas no mesmo quadro em que começava a animar e
redesenhava sombras, mesclas e filtros de cada carta a cada quadro. No emulador ela rodava a cerca de 3 quadros por
segundo, com travadas de meio segundo. Refeita com as regras abaixo, roda a 16 a 30 quadros por segundo no mesmo
emulador, cuja GPU é emulada na CPU, sem pular poses (seção "Exemplo resolvido").

## Dois tipos de movimento

| | Micro-interação e transição | Animação de destaque |
| --- | --- | --- |
| Exemplos | pressionar um botão, abrir um menu, trocar de aba, empurrar uma página, folha subindo | abertura do baralho, cartas voando, celebração de recompensa, cena animada do tema |
| Duração | 120 a 400 ms | 0,8 a 3 s |
| Quem anima | o sistema ou o kit (`Press`, `Sheet`, pilha nativa, tokens de movimento) | código da área, com um relógio próprio |
| Elementos | um ou poucos | muitos, em camadas, com efeitos |
| Começa | no toque, sem esperar nada | depois de tudo pronto, com uma etapa de preparo invisível |
| Regras | tokens de movimento (`apps/mobile/src/lib/motion.tsx`, CSS `--spring-*` na web) | este documento |

Uma micro-interação nunca espera: responde no mesmo quadro do toque. Uma animação de destaque pode esperar alguns
quadros para preparar o que vai mostrar, desde que a espera não pareça espera (o fundo da tela já aparece, a
transição da página cobre o preparo).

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
   grupo abrem passadas fora da tela. Se o conteúdo não está em textura, elas se repetem a cada quadro.

## Regras

### 1. Biblioteca consagrada antes de código próprio

Prefira uma biblioteca conhecida, robusta e mantida a construir do zero (princípio 5 de `app-nativo.md`). Ordem
de escolha para uma animação de destaque:

| Caso | Ferramenta |
| --- | --- |
| Views e cartões existentes que voam, giram e aparecem | Reanimated 4 (valores compartilhados e worklets); para movimentos que só dependem do estado, as animações CSS do Reanimated |
| Cena desenhada: partículas, shaders, brilho holográfico, dezenas de objetos, desfoque animado | React Native Skia (`@shopify/react-native-skia`), um único canvas dirigido pelo Reanimated |
| Ilustração animada feita por designer, com estados (vitória, desbloqueio) | Rive (`@rive-app/react-native`); Lottie quando a arte vem do After Effects e é só reprodução |
| Web | Web Animations API ou CSS em `transform` e `opacity`; View Transitions para troca de página inteira |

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

### 3. Preparar, armar, tocar

O que a animação mostra fica pronto antes do primeiro quadro do voo:

1. **Preparar**: dados e imagens carregados antes de navegar (`Image.loadAsync` no lançador, com limite de espera).
2. **Montar nos bastidores**: a tela monta tudo que vai voar, já com o conteúdo final, na pose do primeiro quadro e
   com opacidade 0,01. O sistema faz layout, decodifica imagens e rasteriza as texturas enquanto ninguém vê.
   Medido na abertura do baralho: com opacidade 0 durante o preparo, o primeiro quadro visível travou 2,3 s; com as
   cartas deslocadas para fora da tela, 350 a 500 ms; com opacidade 0,01, a primeira pose saiu 50 ms depois do
   primeiro quadro.
3. **Armar**: quando cada peça avisa que terminou o layout (`onReady`), ou depois de um teto (600 ms), espere dois
   quadros e só então dispare o relógio.
4. **Tocar**: durante o voo nada monta, desmonta nem renderiza de novo. O conteúdo das cartas é congelado na hora
   do preparo; capas que chegam depois esperam o fim.

### 4. Rasterizar o que voa

Conteúdo estático que se move (a carta inteira) vira uma textura na GPU durante o voo, e a animação só move a
textura:

- Android: `renderToHardwareTextureAndroid` na view que contém o conteúdo. iOS: `shouldRasterizeIOS`.
- A textura corta o que passa da borda: deixe margem para a sombra externa (a carta usa 32 pt de cada lado).
- A transformação animada fica numa view **acima** da textura; partes que mudam no voo (o escurecimento das
  cartas de trás) ficam **fora** dela, como irmãs. Uma mudança dentro da textura obriga a refazê-la.
- Custa memória de vídeo: largura × altura × 4 bytes por textura (uma carta de 355 × 495 pt em densidade 2,625
  com margem: cerca de 6,5 MB). Use só durante o voo e desmonte no fim.

### 5. Só `transform` e `opacity` por quadro

- Nunca anime `width`, `height`, `top`, `left`, `margin`, `padding`, sombras, `filter`, gradientes ou raio.
- Efeitos caros (sombra com desfoque, `mixBlendMode`, `filter`, `blurRadius`, contorno de texto em camadas) são
  desenhados uma vez, dentro da textura.
- 3D com `perspective` e `rotateY` é barato quando aplicado a uma textura.

### 6. Imagens decodificadas e no tamanho de exibição

- Carregue com `Image.loadAsync(url, { maxWidth, maxHeight })` e passe o `ImageRef` à `Image`: o bitmap já está
  decodificado e não pisca. `Image.prefetch` só aquece o cache em disco.
- O primeiro desenho de um bitmap envia a textura à GPU ("Slow bitmap uploads" no `gfxinfo`): faça isso no preparo.
- Imagem do tamanho da tela, não do original: uma capa de 2000 px decodificada para uma janela de 300 px gasta
  memória e envio sem ganho.

### 7. Poucas views animadas

- Uma animação de destaque mira em até cerca de 20 views animadas. O guia do Reanimated fala em até cerca de
  100 em Android de entrada; o custo cresce com cada uma.
- Agrupe: uma view animada por carta, não uma por camada da carta.
- Estilos animados que não dependem do relógio (camadas de brilho paradas) não devem existir durante o voo.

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
| Tempo até o primeiro quadro | do toque ao primeiro quadro em que o relógio passa de 0 |
| Desenho (render thread, GPU) | `adb shell dumpsys gfxinfo <pacote> reset` antes, `dumpsys gfxinfo <pacote>` depois: quadros com atraso, percentis, "Slow issue draw commands", "Slow bitmap uploads" |
| Renderizações do React | contador por componente durante o voo; o alvo é zero |
| Rastreamento completo | Perfetto (`FrameTimeline`) ou o perfil de renderização de GPU do Android; Flashlight (BAM) para nota de desempenho de um APK de release |
| Web | painel Performance do Chrome, CPU 4× mais lenta; aba Rendering com "Paint flashing" e "Layer borders" |

## Checklist

- [ ] A ferramenta é a mais simples que resolve (tabela da regra 1); dependência nova registrada.
- [ ] Um relógio, poses como funções puras do tempo, constantes no domínio.
- [ ] Nada monta, desmonta ou renderiza durante o voo; conteúdo congelado no preparo.
- [ ] Imagens carregadas com `loadAsync`, no tamanho de exibição, antes de armar.
- [ ] Conteúdo estático que voa está em textura, com margem para a sombra; partes dinâmicas fora dela.
- [ ] Por quadro, só `transform` e `opacity`; nenhum efeito recalculado.
- [ ] Até cerca de 20 views animadas.
- [ ] Movimento reduzido: fade curto. Toque pula a animação.
- [ ] Medido antes e depois em bundle de release; números no PR.

## Anti-padrões

| Anti-padrão | Por que trava | No lugar |
| --- | --- | --- |
| Montar a cena no mesmo quadro em que o relógio começa | Layout, decodificação e rasterização entram nos primeiros quadros; com tempo linear, o começo da animação é pulado | Montar nos bastidores e armar depois |
| Relógio que segue o tempo do sistema (`withTiming`) numa cena pesada | Um quadro atrasado faz a animação saltar poses inteiras | Relógio de passo limitado (regra 2) |
| Sombra, `filter` e `mixBlendMode` em algo que se move, sem textura | Uma passada fora da tela por efeito, a cada quadro | Textura durante o voo; efeito pronto em imagem quando possível |
| Uma view animada por camada de efeito | Commit e estilo calculados para cada uma, a cada quadro | Uma view animada por objeto que se move |
| `setTimeout` ou `withDelay` por elemento | Relógios independentes se desencontram quando um quadro atrasa | Um relógio e aritmética |
| Estado do React mudando no voo (capa que chega, contador) | Re-render e commit no meio da animação | Congelar no preparo, atualizar no fim |
| Elemento escondido com opacidade 0 que ainda será mostrado | Na primeira vez que aparece, o sistema rasteriza e envia texturas naquele quadro | Opacidade 0,01 durante o preparo |
| Medir só em desenvolvimento ou só no emulador | Números até dez vezes piores, por motivos que não existem no celular | Bundle de release e um celular |

## Exemplo resolvido: abertura do baralho da votação rápida

### Como funciona

A linha do tempo é a mesma nos dois apps (`QUICK_DECK_ENTRANCE` em `packages/domain/src/quick-voting-card.ts`):
até seis cartas caem de baixo, uma a cada 65 ms (340 ms cada); aos 720 ms o monte vira de costas para frente em
520 ms, com elevação e inclinação; aos 1150 ms as cartas se abrem nas posições do monte e as de trás escurecem;
cabeçalho e botões entram a partir de 1180 ms. Total: cerca de 1,5 s.

- **Lançador** (`apps/mobile/src/areas/voting/use-quick-voting.ts`): atualiza o ranking, carrega o verso e as capas
  das cartas da abertura com `Image.loadAsync` (espera até 4 s) e só então navega.
- **App** (`apps/mobile/src/areas/voting/deck/`): `QuickVotingDeck` guarda o relógio; `DeckEntrance` desenha cada
  carta em dois lados (verso e frente), cada um com um estilo animado que deriva a pose do relógio
  (`entrance.ts`). O monte de verdade fica montado por baixo, invisível, e assume no fim.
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

### O que mudou

- Cada lado da carta fica numa textura (`renderToHardwareTextureAndroid` / `shouldRasterizeIOS`) com 32 pt de margem
  para a sombra; a transformação fica na view de cima; o escurecimento é uma view irmã, fora da textura.
- Preparo nos bastidores: com o relógio em −1 as cartas ficam na pose inicial com opacidade 0,01; cada frente avisa
  quando terminou de medir a janela da capa (`CardFace` `onReady`); o relógio começa dois quadros depois da última
  (ou depois de 600 ms).
- Relógio de passo limitado (`advanceDealClock`, testado em `tests/mobile/deck-entrance.test.ts`) no lugar de
  `withTiming`.
- A arte de todas as cartas da abertura é congelada no preparo, então nada muda nas cartas durante o voo.
- Reanimated com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (em `apps/mobile/package.json`): `transform` e `opacity`
  vão direto às views nativas, sem commit por quadro. Opção estática: vale depois de recompilar o APK.

### Medidas

Emulador `Clube_A54` (Android 15, GPU SwiftShader), bundle de produção (`--no-dev --minify`), cinco cartas no modo
demonstração. A máquina estava carregada (load average de 20 a 180 em 32 núcleos) por outros trabalhos, então as
versões antiga e nova foram alternadas a cada abertura, sob a mesma carga (15 aberturas da antiga e 15 da nova,
3 delas já na versão final; as intermediárias diferem só no preparo).
Quadros da thread de UI medidos com `useFrameCallback`; desenho com `dumpsys gfxinfo`.

| Medida (mediana) | Antes | Depois |
| --- | --- | --- |
| Quadros da thread de UI durante a abertura | 3 por segundo (7 a 10 quadros no total) | 16 a 30 por segundo (40 a 51 quadros); 16 a 18 na versão final |
| Intervalo típico entre quadros (p50) | 330 ms | 33 a 50 ms |
| Maior travada no voo | 550 ms (até 1,1 s) | 100 a 250 ms |
| Poses puladas | a maior parte do voo | nenhuma (passo limitado) |
| Toque → primeiro movimento das cartas | 1,0 a 1,5 s, com a carta e os botões piscando antes e o começo do voo pulado | 2,0 a 3,8 s, tela parada até a primeira pose |
| Renderizações do React durante o voo | capas e janela da capa entravam no meio | nenhuma |

Leitura:

- O ganho é no que se refaz a cada quadro: cerca de sete vezes menos trabalho por quadro na mesma GPU emulada.
- O que sobra no emulador é compor seis texturas grandes com perspectiva numa GPU emulada na CPU. Num celular isso
  é trabalho trivial para a GPU, mas o número de um celular ainda precisa ser medido depois de recompilar o APK
  (com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`).
- O preparo ficou mais longo no emulador: rasterizar doze texturas grandes numa GPU emulada leva de 1 a 2 s. Num
  celular deve ser uma fração disso, mas é a primeira coisa a medir no aparelho. Se ainda se notar a espera, o
  próximo passo é desenhar o verso como uma imagem pronta (um WebP do verso inteiro, como a arte pronta dos temas
  da web): os seis versos deixam de precisar de textura e o preparo cai à metade.
- No emulador a abertura dura mais que a nominal (cerca de 2,4 s em vez de 1,6 s), porque o passo limitado prefere
  pausar a pular. Num aparelho a 60 Hz, a duração é a nominal.
- Vídeos e quadros: `outputs/app-polimento-2026-12-10/animacoes/` (fora do repositório).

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
- expo-image (`loadAsync`, `ImageRef`, `prefetch`): <https://docs.expo.dev/versions/latest/sdk/image/>
- Rive em React Native: <https://rive.app/docs/runtimes/react-native>; Rive e Lottie comparados:
  <https://callstack.com/blog/lottie-vs-rive-optimizing-mobile-app-animation>
- web.dev, animações de alto desempenho: <https://web.dev/articles/animations-guide>
- MDN, Web Animations API: <https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API/Using_the_Web_Animations_API>
- FLIP: <https://aerotwist.com/blog/flip-your-animations/>
- View Transitions: <https://developer.chrome.com/docs/web-platform/view-transitions>
- Chrome DevTools, painel Performance: <https://developer.chrome.com/docs/devtools/performance/reference>
