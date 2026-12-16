# Animações: padrão de desempenho e ferramentas

Vale para o app (`apps/mobile`, Expo com Reanimated 4, Gesture Handler e React Native Skia) e para a web
(`apps/web`, Next.js com CSS e Motion). Público: agentes de IA e pessoas que escrevem ou revisam qualquer coisa que se
mexa na tela. Complementa [app-nativo.md](./app-nativo.md) (paridade web e app) e
[themes-performance.md](./themes-performance.md) (custos de CSS dos temas na web). O histórico do baralho da votação
rápida, com as medidas de cada rodada, está em [animacoes-exemplo-baralho.md](./animacoes-exemplo-baralho.md).

## Resumo executivo

1. **O custo de uma animação é o trabalho novo por quadro, não o tamanho ou a quantidade de efeitos.** Mover, girar,
   escalar ou esmaecer algo que já está desenhado é quase de graça. Decidir de novo a cada quadro (render do React,
   layout, rasterizar caminho, sombra, desfoque ou texto, alocar, atravessar threads) é o que trava.
2. **Uma ferramenta por trabalho, o mesmo modelo nos dois apps.** Elementos com CSS/Motion (web) e Reanimated (app);
   desenho por código com Canvas 2D/WebGL (web) e Skia (app); animação de autor em dotLottie; 3D real raro; feedback
   físico com haptics e som.
3. **Cada efeito tem um nível (0 a 3) e um orçamento.** No máximo um ou dois efeitos persistentes por tela, pausados
   fora da vista, sob folhas e menus e com movimento reduzido; momentos pré-carregados e desmontados depois.
4. **Partes que se intercalam em profundidade ou no tempo vivem numa superfície só.** Camadas estritamente empilhadas e
   independentes podem misturar ferramentas.
5. **Antes de codar, o agente declara:** efeito → nível → ferramenta → orçamento → plano B sem animação. Depois,
   verifica em build de release, no aparelho de referência (Galaxy A54 a 120 Hz).

A regra em uma frase:

> **Prepare antes do toque, comece no primeiro quadro, transforme em imagem o que é estático e, durante o movimento,
> mude só posição, giro, escala e opacidade (ou os parâmetros de um shader pronto), a partir de um relógio ou do
> dedo, na thread que desenha, sem React, sem layout e sem camadas fora da tela.**

## 1. Modelo mental

### 1.1 Orçamento por quadro

| Tela | Quadro | Sobra para o app |
| --- | --- | --- |
| 60 Hz | 16,7 ms | cerca de 10 ms |
| 90 Hz | 11,1 ms | cerca de 6 ms |
| 120 Hz (Galaxy A54) | 8,3 ms | cerca de 4 a 5 ms |

O A54 roda a 120 Hz e o app não pede taxa menor: todo quadro precisa caber em 8,3 ms. Um quadro de 10 ms, que passava
despercebido a 60 Hz, aparece como tranco. Código que "cabia" a 60 Hz perde um quadro a cada dois a 120 Hz.

### 1.2 O que custa e o que é quase grátis

| Quase grátis (GPU recompondo o que já existe) | Caro (CPU decidindo de novo, ou GPU sobrecarregada) |
| --- | --- |
| `transform` (mover, girar, escalar) e `opacity` de uma camada já desenhada | Render do React por quadro (`setState`, contexto, props novas) |
| Shader sobre um quadrilátero, alimentado por poucos uniforms (tempo, inclinação) | Layout por quadro: `width`, `height`, `top`, `left`, `margin`, `padding`, `flex` |
| Centenas de sprites de um atlas numa chamada de desenho | Rasterizar conteúdo novo: caminho SVG, `d`, `strokeDasharray`, sombra, texto, gradiente |
| Imagem já decodificada e enviada à GPU | Desfoque e filtros (`blur`, `filter`, `boxShadow` com desfoque, máscaras) — o custo cresce com raio e área |
| | Envio de textura e decodificação de imagem no meio do movimento |
| | Alocação por quadro (arrays, objetos, `Path` novos em worklet ou laço de `requestAnimationFrame`) → coleta de lixo |
| | Atravessar threads por quadro (`runOnJS`/`scheduleOnRN` em `onUpdate`, ler valor compartilhado no JS) |
| | Sobreposição de camadas grandes translúcidas: cada uma custa a área inteira; no Mali do A54 a mescla desliga a remoção de sobreposição do hardware |

Por isso um "simples" botão com sombra animada pode custar mais que um brilho holográfico elaborado: o primeiro
rasteriza um desfoque grande a cada quadro; o segundo é uma passada de shader sobre uma imagem pronta.

### 1.3 Onde o trabalho roda

**Web.** Pipeline: JavaScript → estilo → layout → pintura → composição. A thread principal faz os quatro primeiros; o
**compositor** (outra thread, com a GPU) faz o último. Animações CSS e Web Animations API (WAAPI) de `transform`,
`opacity` (e, com cuidado, `filter` e `clip-path`) rodam inteiras no compositor e seguem lisas com a thread principal
ocupada. Animações movidas por `requestAnimationFrame` (Motion em valores não aceleráveis, GSAP, canvas, WebGL) rodam
na thread principal e travam junto com ela. Variável CSS mudando por quadro sempre repinta; variável herdada é a pior.

**App (Nova Arquitetura).**

| Thread | O que faz | Regra |
| --- | --- | --- |
| JS | React (render, commit), handlers, dados | Parada durante qualquer movimento. Nada de `setState` por quadro. |
| UI (principal) | Toques, worklets do Reanimated e do Gesture Handler, aplica props nativas; no Android, o canvas Skia desenha aqui | Só aritmética barata por quadro. Com `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (ligada), `transform` e `opacity` vão direto à view sem commit da árvore de sombra; props de layout continuam fazendo commit a cada quadro. |
| RenderThread + GPU | Transforma as listas de desenho das views em comandos de GPU | Paga sombras, desfoques, opacidade de grupo (camada fora da tela) e sobreposição. |
| Skia | Uma superfície própria, desenhada pela GPU a partir de uma `Picture` gravada na thread de UI | Ótimo para muitos objetos e shaders; o custo de desenho cai na thread de UI no Android, então ele também atrasa toques. |

Consequência: no app, um efeito com dezenas de `Animated.View` custa por view (o guia do Reanimated fala em até
cerca de 100 em Android de entrada; nosso alvo é bem menos). Duzentas partículas num canvas Skia são uma view.

## 2. As três formas de pintar

| Forma | O que é | Vence quando | Perde quando |
| --- | --- | --- | --- |
| **Elementos** | DOM/views reais, movidos por `transform`/`opacity` | Interface com texto, toque, acessibilidade, poucos objetos que se movem (cartões, folhas, menus, botões) | Dezenas de objetos animados, efeitos por pixel, brilhos e desfoques que mudam |
| **Canvas desenhado por código** | Canvas 2D (web) ou Skia (app): uma superfície, um laço de desenho | Partículas, faíscas, atlas de sprites, gráficos e anéis animados, composição de imagens com recorte e mescla | Conteúdo com texto que precisa de acessibilidade e seleção; quando o canvas fica em tela cheia e translúcido sem necessidade |
| **Shaders** | Programa por pixel na GPU (WebGL na web, `RuntimeEffect` no Skia), com uniforms | Brilho holográfico, fogo estilizado, dissolução, ondas; qualquer efeito que segue o dedo sobre uma imagem pronta | Lógica com muitos objetos discretos; quando o shader é recompilado ou o uniform é um objeto novo por quadro |

Na prática: elementos para a interface, canvas para muitos objetos, shader para o efeito por pixel. Um canvas pode
conter shaders; um shader nunca deve forçar layout.

## 3. Cinto de ferramentas

Uma ferramenta por trabalho, o mesmo modelo nos dois apps. Não adicione uma ferramenta fora desta lista sem uma linha
na tabela de decisões de `app-nativo.md` com o motivo.

| # | Trabalho | Web | App |
| --- | --- | --- | --- |
| 1 | **Elementos**: micro-interações, transições, gestos | CSS (transições, `@keyframes`) e Motion (`motion/react`) — que envia `transform` ao WAAPI | Reanimated 4 (valores compartilhados, worklets, animações CSS do Reanimated) + Gesture Handler (hooks) |
| 2 | **Desenho por código**: partículas, anéis, gráficos, atlas, shaders | Canvas 2D e shaders WebGL através de um helper pequeno e único (um canvas, DPR limitado a 2, pausa fora da vista) | React Native Skia: `Picture` gravada em `useDerivedValue`, `Atlas` para muitos sprites, `RuntimeEffect` para shaders |
| 3 | **Animação de autor**: ilustração com estados feita por designer | **dotLottie** (`@lottiefiles/dotlottie-web`) | **dotLottie** (`@lottiefiles/dotlottie-react-native`) |
| 4 | **3D real** (raro): objeto que gira livre, ilumina, reage | three.js | `react-native-filament`; o mesmo `.glb` |
| 5 | **Feedback físico** | Som curto (WebAudio); vibração só no Chrome Android (`navigator.vibrate`) | `expo-haptics` pelo helper `feedback()` (seção 9) e som curto |

Ferramentas 3 e 4 ainda não estão instaladas. A primeira peça que precisar de uma delas instala a biblioteca, registra a
decisão em `app-nativo.md` e segue este documento.

### 3.1 dotLottie, e Rive como alternativa

**Escolhido: dotLottie.** Formato aberto e gratuito (JSON do Lottie empacotado com imagens, temas e máquinas de
estado), em texto que um agente consegue ler e editar; o mesmo runtime (núcleo em Rust com o renderizador ThorVG) na
web e no React Native; máquinas de estado para entradas (hover, toque, progresso); vasto acervo pronto (LottieFiles,
conferindo a licença); exportação do After Effects (Bodymovin) e de ferramentas como o Lottie Creator.

Cuidados: máscaras e mattes grandes são o maior custo do Lottie no Android — simplifique a arte; arquivo pequeno
(alvo < 150 KB por animação); renderize no tamanho de exibição.

**Alternativa documentada: Rive.** Runtime e renderizador próprios mais rápidos em cenas complexas, máquinas de estado
melhores (entradas, eventos, ligação de dados, texto em tempo de execução), arquivos menores. Contra: arquivos
binários `.riv` editáveis só no editor da Rive (um agente não lê nem altera), e o plano gratuito exporta com tela de
abertura da marca.

**Critérios para trocar para Rive:** (a) um personagem ou mascote com muitos estados interligados que o dotLottie não
expressa sem duplicar arte; (b) medição no A54 mostrando o runtime do dotLottie acima de 2 ms por quadro numa peça
que a Rive desenha abaixo disso; (c) um designer que trabalhe no editor da Rive e assuma os arquivos, com plano pago.
Sem pelo menos dois desses, fica dotLottie.

### 3.2 Fora do cinto

| Ferramenta | Por que não |
| --- | --- |
| GSAP | Sobrepõe Motion (linhas do tempo, interpolação); roda na thread principal; duas bibliotecas para o mesmo trabalho |
| PixiJS | Para até algumas centenas de sprites o Canvas 2D com atlas basta; Pixi traz centenas de KB e um segundo modelo de cena |
| Spline | Runtime pesado e cenas fechadas ao editor; para 3D real usamos three.js/filament com `.glb` |
| Skia na web (CanvasKit, cerca de 2,9 MB) | Peso de download; só aceitável carregado sob demanda para um momento de nível 3 que reuse um desenho do app |
| `react-native-svg` animado no app | Cada mudança de prop (`d`, `strokeDasharray`, `x`, filtros) re-rasteriza o SVG inteiro na CPU. SVG estático é aceitável; para animar, mova a view que o contém ou desenhe no Skia |
| Vídeo com transparência | Só como exceção na web, em "stacked alpha" (cor em cima, alfa embaixo, combinados num shader); no app prefira sprite sheet ou dotLottie |
| three.js no RN via `react-native-webgpu` | Observar, não adotar: ainda imaturo; para 3D no app use `react-native-filament` |
| `Animated` e `PanResponder` do RN, Moti, bibliotecas de skeleton com shimmer | Já substituídos por Reanimated, Gesture Handler e o kit (`app-nativo.md`) |

## 4. Níveis e orçamentos

| Nível | O que é | Exemplos | Ferramenta típica | Orçamento |
| --- | --- | --- | --- | --- |
| **0 — micro** | Resposta a cada toque | pressionar, alternar, marcar, trocar de aba, abrir menu | 1 (+5) | 120–300 ms; responde no mesmo quadro do toque; nunca espera dado; só `transform`/`opacity`; tokens de movimento |
| **1 — flair frequente** | Enfeite de ações comuns | coração com faíscas, carimbo de voto, check que pula, barra que enche | 1 ou 2 (+5) | até ~500 ms; até ~20 views animadas ou um canvas pequeno do tamanho do efeito; desmonta ao terminar |
| **2 — ambiente persistente** | Fica rodando enquanto a tela está aberta | cena do tema (vaga-lumes, brasas), olhos do mascote, brilho de fundo | 2 ou 3 | no máximo 1–2 por tela; um relógio só; pausa fora da vista, em segundo plano, sob folha/menu e durante rolagem rápida; ≤ 30 fps quando o movimento é lento; DPR ≤ 2 |
| **3 — momento** | Evento raro e marcante | abrir pacote, baú de recompensa, "votou em tudo", primeira entrada | 2, 3 ou 4 (+5) | pré-carregar antes (dados, imagens, arquivo, shader); uma camada de efeitos por tela, montada só enquanto o efeito roda; desmontar e liberar memória depois; pulável com um toque |

Regras de todos os níveis:

- **Uma camada de efeitos compartilhada por tela.** Faíscas, confete e brilhos de várias origens vão para a mesma
  superfície (um canvas acima do conteúdo), montada só enquanto há efeito rodando.
- **Pausar quando ninguém vê:** fora da tela (`IntersectionObserver` na web; foco da página no app), aba ou app em
  segundo plano, sob folha, menu ou alerta (`useAnyLayerOpen()` em `apps/mobile/src/ui/presence.ts`), movimento
  reduzido.
- **Movimento reduzido** (sistema ou preferência do app): a mesma informação sem deslocamento — um fade curto
  (`MOTION_REDUCED_MS`) ou o estado final direto. Ambiente persistente fica parado.
- **Densidade de pixels limitada a 2** em canvas e texturas de efeito (`EFFECT_BUDGET.dprCap`).
- **Pré-carregar antes do momento, descarregar depois.** Nada decodifica, compila ou envia textura no primeiro quadro.

## 5. Regra de mistura

**Partes que se intercalam em profundidade ou no tempo vivem numa superfície só.** Se uma carta passa ora na frente,
ora atrás de outra, ou se a vez de desenhar muda durante a animação, todas essas partes são desenhadas pela mesma
ferramenta, na mesma lista ordenada. Lição do baralho (v3.8.1): cartas sem imagem pronta eram views React Native
acima do canvas Skia; como a ordem entre as duas superfícies é fixa, uma carta de trás aparecia na frente por alguns
quadros. Duas superfícies também não trocam de estado no mesmo quadro (um commit do Fabric e um desenho do canvas
chegam em momentos diferentes).

**Camadas estritamente empilhadas e independentes podem misturar.** Texto e botões reais acima de um canvas de
partículas, uma cena de tema abaixo da página, um dotLottie dentro de um cartão: a ordem nunca muda, então cada
camada usa a melhor ferramenta.

## 6. Pré-renderizado ou em tempo de execução

**Prefira pré-renderizado quando o resultado pode ser igual.** Uma imagem pronta custa só compor; nada a decidir por
quadro, e o resultado é idêntico em todo aparelho.

- Sprite sheets desenhadas pela ferramenta 2 (um script Node com canvas, ou Skia) e gravadas como webp.
- 3D renderizado no Blender sem interface (`blender -b cena.blend -P render.py`), quadro a quadro para uma sprite sheet —
  o caminho do Donkey Kong Country. É amigável a agentes: a cena e o script são texto, o render é reproduzível.
- Animação de autor em dotLottie.
- Arte de tema já sai assim: `scripts/themes/bake-theme-art.mjs`.

**Use tempo de execução quando o resultado depende de algo que não se pode assar:** interação contínua (segue o dedo,
inclinação), ângulo livre, iluminação ou física, ou um espaço de estados combinatório grande demais (capas de jogos ×
temas × estados).

**Orçamento de memória das sprite sheets:** largura × altura × 4 bytes na CPU e de novo na GPU. Uma folha de 2048 ×
2048 ocupa 16 MB; mantenha cada efeito abaixo de 4 MB decodificados (por exemplo 1024 × 1024), quadros no tamanho de
exibição × DPR 2, e no máximo ~24 quadros por segundo de animação desenhada. Descarregue a folha quando o momento
termina.

## 7. Mapa de efeitos

| Efeito | Nível | Ferramenta | Como |
| --- | --- | --- | --- |
| Check que marca (marcar como jogado, item de lista) | 0–1 | 1 + 5 | Escala com mola curta no ícone, `feedback('checkOff')`; sem partícula no caso comum |
| Explosão ao marcar (faíscas) | 1 | 1 (≤ 8 views) ou 2 | Até 8 pontos em `transform`/`opacity` desmontados ao fim (`LikeHeart`); acima disso, a camada de efeitos em canvas |
| Puxar para atualizar (app) | 0–1 | 1 + 2 + 5 | Logo do clube segue o puxão; os 4 botões acendem um a um com um pulinho, o logo respira quando armado; ao soltar, o clique da logo (afunda, achata, plim, pulso em faixas no Skia), o loop “jogando” enquanto carrega e o clique final que recolhe (`pull-mark.tsx`, `brand-live.tsx`, `brand-motion.ts`) |
| Clique da logo nos botões principais | 1 | 1 + 2 + 5 | Botão `filled` carrega ao segurar (150 ms → 1 s): brilho por opacidade, prévia do contorno em 4 cores, tick a cada ¼; ao soltar, plim, vibração e pulso em faixas proporcionais à carga, num canvas Skia (app) ou SVG (web) montado só durante o efeito. Sem tremor (recusado pelo dono). Sem carga quando segurar já abre menu |
| Abertura do app | 3 | 1 + 2 | Sobreposição com a logo do splash nativo jogando até o app ficar pronto; ao ficar pronto, clique final e recolher, sem tempo mínimo (`shell/BrandSplash.tsx`) |
| “Comecei a jogar” | 1 | 1 | Ícone de salvar e barra cheia por `translateX` no próprio botão, por `SAVE_POINT_MS`; a ação sai no toque |
| Conquista (“Já joguei”, jogo do mês) | 1 | 1 + 5 | Aviso existente com capa e troféu; duas batidas (`ACHIEVEMENT_BEATS`) |
| Faíscas do tema no botão primário | 1 | 1 (app) / 2 (web) | Só Fogueira (faíscas) e Bosque (vaga-lumes), orçamento fixo em `sparks.ts`; uma camada montada, parada até o toque |
| Não lidas no sino | 0 | 1 | “!” que pula uma vez quando o número aumenta |
| Contadores | 0–1 | 1 | `RollingNumber` nos dois apps: só o dígito que mudou rola, e só quando o valor do mesmo item muda |
| "Votou em tudo" | 3 | 2 ou 3 + 5 | Confete num canvas (atlas de 3–4 formas) ou um dotLottie; `feedback('complete')`; pulável |
| Abrir um pacote (booster) | 3 | 2 (Skia/Canvas) + shader + 5 | Pacote e cartas como imagens prontas; rasgo e brilho em shader; partículas no mesmo canvas; um relógio só |
| Baú com letras rítmicas e partículas | 3 | 3 (dotLottie com máquina de estados) ou 2; 4 só se precisar girar livre | Letras e baú na mesma superfície (regra de mistura); partículas na camada de efeitos; som e haptic no ritmo |
| Botão de fogo/onda/bolha que estoura | 1–2 | 2 com sprites pré-renderizados | Chamas como sprites de gradiente radial com mescla aditiva (como o qoop), sem `shadowBlur`/filtro; estouro com 8–16 partículas |
| Seletor de esforço com intensidade crescente | 2 | 1 (valor com mola) + 2 | Um valor com mola dirige tudo: brilho por opacidade de uma camada pronta, partículas proporcionais ao valor, tremor por `transform`; haptic a cada degrau |
| Olhos do mascote | 2 | 3 (dotLottie com estados) ou 2 (grade de pontos em canvas) | Pose como função do tempo e de um estado; piscar a cada 2,6–5,8 s; seguir o dedo por `tanh`; pausa fora da vista |
| Celular ilustrado com estados (ou 3D) | 2–3 | 3; 4 se o ângulo é livre; senão sprites do Blender | Estados como máquina do dotLottie; 3D só quando a pessoa gira o objeto |
| Transição de página e carregamento | 0 | sistema / 1 | Pilha nativa no app, View Transitions ou troca imediata na web; esqueleto no primeiro quadro (seção 10) |

## 8. Tokens de movimento

Durações, curvas e molas ficam uma vez em `packages/domain/src/motion.ts` (testado em `motion.test.ts`, que também
confere que `apps/web/src/styles/tokens.css` usa as mesmas curvas):

| Token | Duração | Curva | Uso |
| --- | --- | --- | --- |
| `quick` | 120 ms | outQuad | saída de itens, troca de passo |
| `push` | 160 ms | outExpo | realce que empurra (cunha da roda) |
| `fade` | 200 ms | outQuad | esmaecer |
| `discloseOut` | 200 ms | outSoft | fechar seção |
| `open` | 240 ms | outExpo | abrir menu, popover, barra que enche |
| `disclose` | 300 ms | outExpo | abrir seção |
| `zoomOut` / `zoom` | 300 / 340 ms | outSoft / sheet | visualizador de imagem |
| `glide` | 460 ms | outExpo | anéis e progresso |
| molas `release` / `snappy` / `bouncy` | 320 / 300 / 500 ms | razão de amortecimento 1 / 0,85 / 0,7 | soltar arrasto, alternâncias, celebrações |

Também ali: `MOTION_STAGGER_MS` e `motionStagger(i)` (escalonamento de 50 ms, até 12 itens), `MOTION_REDUCED_MS`,
`MOTION_GRID_MS` (grade de 50 ms das cenas da web), `EFFECT_BUDGET` e os helpers de relógio usados em worklets:
`advanceMotionClock` (passo limitado a 50 ms), `loopPhase` e `pingPongPhase`.

Consumo:

- **App:** `apps/mobile/src/theme/motion.ts` deriva `timing`, `spring` e `easing` do domínio. Use `timing.open`,
  `spring.snappy` etc.; nunca escreva `{ duration: 240, easing: Easing.bezier(...) }` à mão.
- **Web:** `apps/web/src/lib/motion.ts` deriva `motionTokens` (Motion) do domínio; em CSS, `--ease-out-expo`,
  `--ease-out-soft`, `--ease-sheet` (`styles/tokens.css`).

Ainda com valores à mão (migrar quando tocar no arquivo): no app, `ui/feedback.tsx`, `ui/like.tsx` (320/500 ms),
`ui/hold-list.tsx` e `ui/hold-wheel.tsx` (fades de 70–160 ms), `areas/goty/bolao.tsx` e `bolao-sheets.tsx`,
`areas/games/notes/NotesPage.tsx`, `areas/gates/Confetti.tsx` e `RewardCelebration.tsx`, além do baralho e do shell
(outras frentes); na web, cerca de 47 componentes com `duration-*`/`duration:` próprios e as durações de
`styles/base.css`.

## 9. Feedback físico

A política fica em `packages/domain/src/motion-feedback.ts`: cada evento do produto tem um tipo de vibração.

| Evento | Haptic | Quando |
| --- | --- | --- |
| `select`, `step` | tick | mudar seleção (segmentado, seletor, roda, degrau de slider ou nota) |
| `toggle`, `checkOff`, `voteCast`, `commit` | light | ação concluída com um toque: favoritar, marcar, votar, escolher no menu |
| `hold` | lift | menu de segurar abriu |
| `complete`, `reward` | done | fim de algo raro: votou em tudo, recompensa, salvar uma configuração |
| `refuse` | warn | ação recusada (limite atingido, erro) |

No app, chame `feedback('voteCast')` (de `@/ui/base`); `haptic.*` continua disponível para os componentes do kit.
`feedback()` ignora chamadas a menos de 40 ms da anterior, para não empilhar vibrações. Não vibre em rolagem, em
carregamento nem em eventos que a pessoa não causou. Na web, `WEB_VIBRATION_MS` dá a duração equivalente para
`navigator.vibrate`, que só funciona no Chrome Android; nenhuma tela da web vibra hoje.

## 10. Carregamento

Regra aprovada na v4 (implementação da frente de navegação, `packages/domain/src/loading.ts` e o kit de carregamento):
**esqueleto no primeiro quadro, sem atraso, sem tempo mínimo e sem fade de entrada do conteúdo.** Conteúdo em cache
aparece instantâneo. Consequências para animação: não anime a chegada do conteúdo real; não ponha um efeito de nível
2 ou 3 esperando dado — ele só começa com o que precisa já carregado; o pulso do esqueleto é o único movimento
enquanto se espera.

## 11. Regras técnicas

1. **Um relógio, tudo derivado.** Um valor compartilhado avança na thread de UI (`useFrameCallback` +
   `advanceMotionClock`, passo limitado a 50 ms: um quadro atrasado pausa a animação em vez de saltar poses). Cada pose
   é uma função pura do tempo (`loopPhase`, `pingPongPhase`, `pose = f(t, i)`). Escalonamento é aritmética, não
   `withDelay` por elemento nem `setTimeout`. Pausar é parar o relógio: tudo congela onde está e retoma sem salto. As
   cenas dos temas seguem esse padrão (`apps/mobile/src/shell/scenes.tsx`).
2. **Preparar antes do toque, começar no primeiro quadro.** Dados, imagens e shaders carregam quando aparece a tela
   que oferece o efeito, não no toque. O relógio começa ao montar, sem esperar sinal de "pronto". A troca da animação
   pelo conteúdo real é decidida pelo relógio, na mesma superfície.
3. **Desenhar imagens, não árvores.** Conteúdo complexo que se move vira imagem uma vez (captura, composição no
   Skia, textura de view com `renderToHardwareTextureAndroid` enquanto se move). O primeiro desenho de uma imagem a
   envia à GPU: faça-o antes (um canvas de 1 px com opacidade 0,01; opacidade 0 não desenha).
4. **Por quadro, só `transform` e `opacity`, ou uniforms de shader.** Barras e preenchimentos: um preenchimento de
   largura total deslocado por `translateX` dentro de uma trilha com `overflow: hidden` (`TrackFill` em
   `apps/mobile/src/ui/track-fill.tsx`; na web, `translateX(p − 100 %)`), que preserva as pontas arredondadas, ao
   contrário de `scaleX`. Seções que abrem: a altura muda uma vez, o conteúdo entra por opacidade e `translateY`
   (`Disclosure`). Anéis de progresso: duas metades de arco desenhadas uma vez e giradas dentro de recortes
   (`ProgressRing` em `areas/retrospective/shared.tsx`). Desfoque e sombra ficam prontos dentro de imagem ou
   gradiente (as brasas da Fogueira são um gradiente radial estático, não um `boxShadow` com desfoque).
5. **Nada de React no caminho do quadro.** Gestos em worklets; o realce que muda com o dedo é um valor compartilhado
   lido por estilos animados (roda de segurar: `lit` em `ui/hold-wheel.tsx`, cada cunha com uma face normal e uma
   acesa, a acesa por opacidade). Atravessar para o JS só quando algo discreto muda (um haptic por troca de cunha),
   nunca por quadro. Rolagem automática com `useFrameCallback` + `scrollTo` do Reanimated, por tempo, não
   `setInterval` de 16 ms (`ui/hold-list.tsx`).
6. **Imagens decodificadas e no tamanho de exibição.** `Image.loadAsync(url, { maxWidth, maxHeight })` no app; na
   web, a menor variante que serve. Um brilho de fundo não precisa da capa inteira: o brilho do herói da web é a capa
   reduzida a 32 px num canvas, desfocada nessa escala e esticada pelo compositor (`cycle-hero.tsx`).
7. **Poucas views animadas.** Até ~20 por efeito de nível 1; acima disso, canvas. Views transparentes que só recebem
   toque podem continuar animadas.
8. **SVG é para arte estática.** No app, animar prop de SVG (`useAnimatedProps` em `d`, `x`, `strokeDasharray`,
   filtros) re-rasteriza o SVG inteiro na CPU a cada quadro. Mova a view que contém o SVG ou desenhe no Skia (o fundo
   do perfil é um canvas Skia; no editor de capa, o arrasto só regrava a `Picture` na thread de UI).
9. **Canvas do tamanho do efeito.** Um canvas não opaco no Android é uma `TextureView` composta a cada quadro: não o
   faça de tela cheia se o efeito ocupa um canto, e desmonte-o quando o efeito termina.
10. **Web.** CSS/WAAPI para tudo que é `transform`/`opacity`; Motion para gestos e física, com valores fora do estado
    do React (`useMotionValue`); `will-change` só no elemento que vai se mover e só enquanto se move; nada de
    `filter`, `backdrop-filter`, `mix-blend-mode` ou `mask-image` animados; variáveis CSS escritas só quando mudam
    (`horizontal-scroller.tsx`); canvas com DPR ≤ 2 e pausado por `IntersectionObserver`.

## 12. Protocolo do agente

Antes de escrever qualquer efeito, escreva no PR ou na conversa uma linha:

> **efeito → nível → ferramenta → orçamento → plano B sem animação**
>
> Exemplo: "faíscas ao favoritar → nível 1 → elementos (6 pontos Reanimated) → ≤ 500 ms, 7 views, desmontadas ao fim →
> plano B: coração muda de cor e `feedback('toggle')`".

Depois:

1. Use os tokens de movimento e os padrões da seção 11; procure um componente do kit antes de escrever outro.
2. Respeite movimento reduzido e as pausas do nível.
3. Verifique (a seguir) e registre os números no PR.

### Verificação

- **Sempre em build de release** (app: APK de release ou `npx expo start --dev-client --no-dev --minify`; web:
  `next build && next start`). Nunca julgue em build de desenvolvimento nem em emulador por software: o emulador desta
  máquina usa SwiftShader (GPU na CPU) e serve só para comparar antes e depois.
- **Aparelho de referência:** Galaxy A54 a 120 Hz.
- **App:** Perfetto (`FrameTimeline`: quadros atrasados, thread de UI e RenderThread), Flashlight (nota e CPU por
  thread num APK de release), `adb shell dumpsys gfxinfo <pacote>` antes e depois, contador de renders do React durante
  o movimento (alvo: zero).
- **Web:** painel Performance do Chrome com CPU 4–6× mais lenta; aba Rendering com "Paint flashing" e "Layer
  borders"; painel Layers para contar camadas e memória.

### Erros comuns de agentes

| Erro | No lugar |
| --- | --- |
| `setState` ou `useState` mudando por quadro; `runOnJS`/`scheduleOnRN` em `onUpdate` | Valor compartilhado; atravessar só quando algo discreto muda |
| Animar `width`, `height`, `top`, `margin`, `boxShadow`, raio de desfoque, `strokeDasharray` | `transform`/`opacity`; imagem ou gradiente pronto; peças giradas dentro de recortes |
| Uma `Animated.View` por partícula, dezenas delas | Canvas (Skia/Canvas 2D) com atlas |
| Laço de `requestAnimationFrame` ou `setInterval` sem limpeza e sem pausa | `useFrameCallback` com `setActive`; `IntersectionObserver` na web |
| Vários relógios (`withRepeat`/`withDelay` por elemento) | Um relógio, fases derivadas |
| Gestos, objetos ou `Path` criados a cada render ou a cada quadro | Criar uma vez; reutilizar |
| Esquecer movimento reduzido | Fade curto ou estado final |
| Várias camadas translúcidas de tela cheia | Uma camada, do tamanho do efeito |
| Canvas sem limite de DPR | `Math.min(2, devicePixelRatio)` |
| Recriar em código o que um designer faria num dotLottie | Ferramenta 3 |
| Julgar fluidez em build de desenvolvimento ou no emulador | Release, A54 |
| Duas superfícies para partes que trocam de ordem | Uma superfície (seção 5) |

## Como medir

| O quê | Como |
| --- | --- |
| Quadros da thread de UI | `useFrameCallback` guardando `info.timestamp`: intervalo médio, p90, máximo |
| Quadros do JS | laço de `requestAnimationFrame` no mesmo período |
| Toque → primeiro movimento | marca no toque e no primeiro quadro em que o relógio passa de 0 |
| Desenho (RenderThread, GPU) | `dumpsys gfxinfo <pacote> reset` antes e `dumpsys gfxinfo <pacote>` depois |
| Rastreamento completo | Perfetto (`FrameTimeline`); Flashlight para APK de release |
| Renders do React | contador por componente durante o movimento; alvo zero |
| Comparar variantes | alternar A, B, A, B sob a mesma carga |
| Web | Performance com CPU 4–6×; Rendering e Layers |

## Checklist

- [ ] Linha "efeito → nível → ferramenta → orçamento → plano B" escrita.
- [ ] Ferramenta do cinto; dependência nova registrada em `app-nativo.md`.
- [ ] Tokens de movimento do domínio; nenhum número de duração ou curva à mão.
- [ ] Por quadro, só `transform`, `opacity` ou uniforms; nada de layout, SVG animado, sombra ou desfoque animado.
- [ ] Nenhum render do React e nenhuma travessia de thread por quadro.
- [ ] Um relógio; pausa fora da vista, sob camadas, em segundo plano; movimento reduzido.
- [ ] Partes que trocam de ordem numa superfície só.
- [ ] Imagens no tamanho de exibição, carregadas e enviadas à GPU antes; momento descarregado depois.
- [ ] Web e app juntos, ou a pendência registrada em `app-nativo.md`.
- [ ] Medido em release no A54 (ou anotado que falta medir); números no PR.

## Fontes

- Reanimated, guia de desempenho e opções estáticas: <https://docs.swmansion.com/react-native-reanimated/docs/guides/performance>,
  <https://docs.swmansion.com/react-native-reanimated/docs/guides/feature-flags/>
- Expo, custo real das animações em React Native: <https://expo.dev/blog/the-real-cost-of-react-native-animations-benchmarking-every-approach>
- React Native Skia (Atlas, Picture, shaders): <https://shopify.github.io/react-native-skia/docs/shapes/atlas>,
  <https://shopify.github.io/react-native-skia/docs/canvas/rendering-modes>, <https://shopify.github.io/react-native-skia/docs/shaders/overview>
- web.dev, pipeline de renderização e propriedades do compositor: <https://web.dev/articles/rendering-performance>,
  <https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count>
- Motion, níveis de desempenho de animação na web: <https://motion.dev/blog/web-animation-performance-tier-list>
- Chrome, desfoque animado: <https://developer.chrome.com/blog/animated-blur>
- Android, aceleração por hardware e sobreposição: <https://developer.android.com/topic/performance/hardware-accel>
- Arm, boas práticas para GPUs Mali: <https://developer.arm.com/documentation/101897/latest/>
- Lottie no Android (máscaras e mattes): <https://airbnb.gitbook.io/lottie/android/performance>; dotLottie:
  <https://lottiefiles.com/blog/dotlottie/how-dotlottie-runtimes-solve-lottie>
- Rive, renderizador e React Native: <https://rive.app/renderer>, <https://rive.app/docs/runtimes/react-native>
- Jake Archibald, vídeo com transparência: <https://jakearchibald.com/2024/video-with-transparency/>
- Perfetto FrameTimeline: <https://perfetto.dev/docs/data-sources/frametimeline>; Flashlight: <https://github.com/bamlab/flashlight>
- "Juice it or lose it" (GDC 2012): <https://gdcvault.com/play/1016487/Juice-It-or-Lose>
- Estudos internos (fora do repositório): `outputs/pesquisa-performance-animacoes-2026-12-13/` (E1 qoop, E2 pesquisa, D auditoria)
