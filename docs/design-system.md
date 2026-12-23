# Design system

Base: Apple Human Interface Guidelines, adaptado para PWA (Next.js + Tailwind v4 + Radix). Direção de
produto em [product-direction.md](product-direction.md) §1, §2 e §7. Código: tokens em
`apps/web/src/styles/`, primitives em `apps/web/src/components/ui/`, curvas em `apps/web/src/lib/motion.ts`.

## Princípios

- **Conteúdo primeiro.** Capas, nomes e pessoas dominam. Vidro (`.glass`) só na camada de navegação que
  flutua: tab bar, sidebar, toasts, alertas. Conteúdo usa cartões opacos inset grouped (`.card`, `ListSection`).
  Sheets são opacas (fundo agrupado).
- **Hierarquia por cor de texto**: `label` → `label-2` → `label-3` → `label-4`. Semibold só em valores primários.
- **Alvos de toque ≥ 44 pt.** Controles compactos usam `.hit` (amplia a área no toque). Com `pointer: coarse`,
  a fonte base sobe para 17 px. Botões e campos com o mesmo contorno (cápsula no padrão), raios concêntricos.
- **Cor nunca é o único sinal**: estados e permissões têm texto. Nada de cores literais em código novo; use
  tokens.

## Tokens (fonte: `packages/domain/src/theme-tokens.ts`)

Os seis temas são dados, numa fonte só para a web e o app: `packages/domain/src/theme-tokens.ts`. Cada tema
define as sementes e o que muda; o resto deriva pelas regras de `scripts/themes/tokens.mjs` (rótulos e fills por
`color-mix` da tinta, `accent-soft`, `bubble-mine`, vidro, estrela). Cores de sistema usam `light-dark()` e seguem
o `color-scheme` do tema. `npm run themes:generate` escreve:

- `apps/web/src/styles/themes.generated.css`: o `@theme inline` das cores e raios, o `:root` padrão, um bloco
  `:root[data-theme='<id>']` por tema e as regras de componente só dos temas que mudam aquele componente;
- `apps/mobile/src/theme/themes.generated.css`: um `@variant <id>` do Uniwind por tema, mais `light` (o
  primeiro tema claro, Retro Tech) e `dark` (Clube Neon), que o Uniwind sempre registra e exige com as mesmas
  variáveis. Toda cor vem resolvida, com os mesmos nomes `--color-*` da web; `--color-surface-card` e
  `--color-button-fill` são a cor de base dessas superfícies, e `--button-fill` é o degradê linear do corpo do
  botão (`none` quando não há), que `useGradient` reembrulha;
- `apps/mobile/src/theme/theme-shapes.generated.ts`: o que não é cor (raios, fontes, sombras, padrão de
  fundo, cena, cores por seção), a lista de arquivos de fonte e `paints`: cada valor com degradê (superfícies,
  botões, medalhas, indicador de aba) como dados — cor de base e camadas `linear`/`radial` com ângulo ou forma,
  tamanho e centro, paradas de cor e posição — para o app desenhar com `react-native-svg` o que o Uniwind
  descarta (radial, repetido, várias camadas);
- `apps/mobile/src/theme/theme-ids.generated.json`: os ids, para o `extraThemes` do Metro.

Nunca edite um `*.generated.*`: mude a fonte e rode o gerador. `npm run test:domain` (e o CI) falha se a saída
estiver velha (`npm run themes:check`). `styles/tokens.css` guarda só o que não é de tema: tipo, curvas e
medidas do shell.

| Grupo | Tokens CSS | Utilitários Tailwind |
|---|---|---|
| Fundos | `--bg` (agrupado), `--bg-2` (cartão), `--bg-3` (campo/realce), `--bg-raised` | `bg-bg`, `bg-bg-2`, `bg-bg-3`, `bg-raised` |
| Rótulos | `--label`, `--label-2` (70%), `--label-3` (56%), `--label-4` (42%) | `text-label` … `text-label-4` |
| Fills | `--fill` … `--fill-4` (17/13/9/6% da tinta) | `bg-fill` … `bg-fill-4` |
| Separador | `--separator` | `border-separator`, `divide-separator`, `.hairline-t/-b` |
| Sistema | `--red-solid` (fundo com texto branco em AA), `--red --orange --yellow --green --mint --teal --blue --indigo --purple --pink --gray` | `text-sys-red`, `bg-sys-green`, … |
| Acento | `--accent`, `--accent-fg` (texto sobre acento), `--accent-text` (acento legível sobre cartão), `--accent-soft` (18%), `--accent-solid` (fundo de controle preenchido, AA com `--accent-fg`), `--accent-hover` | `bg-accent`, `bg-accent-solid`, `text-accent-text`, `bg-accent-soft`, … |
| Vidro | `--glass-bg`, `--glass-bg-strong`, `--glass-edge`, `--glass-highlight`, `--glass-shadow(-lg)`, `--glass-blur`, `--scrim` | `.glass`, `.glass-strong` |
| Tipo | `large-title` 32 · `title1` 26 · `title2` 21 · `title3` 18 · `headline` 16 semibold · `body` 16 · `callout` 15 · `subhead` 14 · `footnote` 13 · `caption` 12 · `caption2` 11 | `text-title1`, `text-subhead`, …; `font-display` |
| Fontes | `--font-body`, `--theme-font-display`, `--display-tracking` (chaves de família em `themeFontFamilies`: Geist, Geist Mono, Nunito, Fredoka, Gelasio, Domitian) | `font-sans`, `font-display` |
| Raios | `--r-control`, `--r-card`, `--r-sheet` (por tema; os nomes padrão do Tailwind ficam intactos) | `rounded-control`, `rounded-card`, `rounded-sheet` |
| Forma dos controles | `--r-button` (botões, chips, segmented, switch, tab bar) e `--r-field` (campos; igual a `--r-button`). Cápsula por padrão; Deluxe 8 px, Retro Tech 2 px. Peça interna = raio externo − espaçamento; texto de várias linhas usa `min(var(--r-field), 1.25rem)` | `rounded-button`, `rounded-field` |
| Curvas | `--ease-out-expo` (abrir, indicador), `--ease-out-soft` (fechar), `--ease-sheet` (folhas, push) | `ease-smooth` |
| Título de seção | 14 px semibold, caixa normal; nunca maiúsculas espaçadas | `.list-title` |
| Shell | `--tabbar-h` (64 px), `--sidebar-w` (248 px) | |

Não há mais ponte legada (paleta Tailwind remapeada, `--surface`, `--hairline`): cor literal do Tailwind
(`zinc-*`, `violet-*`, `white/10`) não é tematizada e não deve entrar em código novo. `--theme-pattern`,
`--theme-ambient` e `--theme-shadow` são o material do fundo de cada tema.

**Contraste (AA), em todo tema e toda superfície** (cartão, aviso, notificação, chip, selo, campo, capa sem
imagem, texto sobre foto):

| O quê | Mínimo | Como garantir |
|---|---|---|
| Texto e placeholder | 4,5:1 | `label`, `label-2` ou `label-3`; nunca `opacity-*` sobre texto ativo |
| Texto grande, ícone, estrela vazia, controle desativado | 3:1 | `label-4` é a tinta mais fraca que pode levar informação; `fill` é só fundo |
| Cartão contra o fundo do tema | 1,1:1 | `--bg-2` claro o bastante, com `--card-shadow` de apoio |
| Texto branco sobre foto ou arte | 4,5:1 | véu preto de 55% ou mais atrás do texto |
| Botão desativado | 3:1 | a variante cinza, nunca o acento apagado |

Conferir: `tests/api/theme-contrast.test.ts` mede os tokens de cada tema lidos da fonte, valendo para a web e o
app (`npm run test:api`), e
`scripts/themes/contrast-audit.mts` mede as telas abertas ([themes-performance.md](themes-performance.md)).

Temas de papel claro sobem `--label-2`/`--label-3` nas cores do próprio tema (um número é a porcentagem da
regra; uma cor substitui a regra); um tema
cujo acento não segura 4,5:1 com `--accent-fg` aprofunda só `--accent-solid` (Ilha Pacífica). Um
tema escuro de fundo muito saturado também pode subir rótulos, fills e separador (Bosque Luminoso: campos,
chips e trilhos sumiam no azul-marinho). Vermelho em texto
usa `tone-negative tone-text`, nunca `text-sys-red` sobre papel claro; branco sobre vermelho usa
`bg-sys-red-solid`.

## Temas (`packages/domain/src/theme-tokens.ts`)

Ids e o modelo de disponibilidade (`public` / `reward`) não mudam: estão no banco
(`packages/domain/src/themes.ts`, onde `background` = `--bg`, usado no boot e no `theme-color`).
Cada tema em `themeTokens` tem: `fonts` (chaves de família), `colors` (sementes, ajustes de contraste e cores
derivadas que ele sobrescreve), `radii`, `surfaces` (botão, medalhas, cartão, vidro, sombra e ambiente),
`components` (tokens que componentes leem: título de lista, painel, logo, topo, tab bar, indicador da aba, caixa
dos controles, foco, botões listrados, estrela, folha), `palette` (cores próprias que os outros tokens citam),
`pattern`, `sections` (Ilha Pacífica: cor de cada seção) e `scene`. Um componente que muda por tema lê um token
(`--list-title-color`, `--panel-fill`, `--tab-indicator`…); a regra do gerador (`hooks` em
`scripts/themes/generate.mjs`) diz qual propriedade de qual seletor lê cada token, e só sai para o tema que o
define. O que é só da web (cenas animadas, imagens de fundo, quadros-chave, o recorte do topo da Ilha) fica em
`styles/themes/<id>.css` e lê tokens.

Fontes iguais nos dois apps: Georgia virou Gelasio (métricas da Georgia) no Deluxe, e Palatino virou Domitian
(Palatino aberto, derivado do URW Palladio) no Bosque Luminoso, na web também, porque Android não tem nenhuma das
duas. Os TTF de todas as famílias, com licença, ficam em `apps/mobile/assets/fonts/` (todas SIL OFL 1.1;
Domitian é OFL/AGPL/LPPL à escolha, usado como OFL); a web carrega Domitian de `apps/web/src/fonts/`.

| Tema | Esquema | Identidade |
|---|---|---|
| Clube Neon (`original`, padrão) | escuro | preto profundo, verde-limão de sinal chapado (a cor da marca), grade neutra sutil, vidro limpo. Sementes em `:root`. |
| Deluxe | escuro | preto de colecionador, ouro, serifa Gelasio (desenho da Georgia) nos títulos, raios contidos, treliça art déco contínua (losangos com estrela) no fundo. |
| Retro Tech | claro | papel técnico, Geist Mono, raios de 2 px, sombras duras, caixa alta no conteúdo. |
| Ilha Pacífica | claro | vida tranquila numa ilha: fundo verde claro com ondas abstratas, gavetas creme, cadernetas creme com "degrau" chapado embaixo (sem vidro nem brilho), tinta marrom, verde-água e sol, Fredoka nos títulos, títulos e aba ativa na cor de cada seção, tab bar e sidebar como placas creme com bolha de sol na aba ativa. Original: nenhum nome, logo, personagem ou asset de franquia. |
| Bosque Luminoso | escuro | noite azul, floresta pintada, vaga-lumes, luz ciano, títulos em Domitian (Palatino). |
| Fogueira Cósmica | escuro | observatório de campo: fogueira laranja contra o cosmos, ciano de sinal, Nunito nos títulos, cenas animadas (`cosmic-*`). Ver [theme-cosmic-campfire.md](theme-cosmic-campfire.md). |

Tema novo = uma entrada em `themeTokens` (e o id em `themes.ts`) e `npm run themes:generate`; efeitos são opcionais.

**Efeitos que não pesam** (temas animados, sobretudo no PWA): animar só `transform` e `opacity` de poucas camadas
pequenas, com quadros-chave de valores fixos (`var()` nos quadros tira a animação do compositor); nada de
`filter: blur`/`drop-shadow`, `mix-blend-mode` ou `backdrop-filter` em camada que se move ou que fica sobre algo
que se move (o desfoque é refeito a cada quadro). Ajuste de cor de uma imagem fixa vai gravado no arquivo, não
num `filter`. Sobre cena animada, navegação e cartões são quase opacos, sem desfoque de fundo (Fogueira
Cósmica, Bosque Luminoso). A cena da Fogueira só é montada nesse tema; Reduzir movimento para tudo.

**Herói do ciclo:** um `.card` comum. A arte é a de verdade, nítida: a primeira imagem do jogo
(`screenshot_urls`) encostada no topo no celular (a capa sobe sobre a borda de baixo dela) e à direita no
desktop; sem imagem, ou se ela falhar, ficam só a capa e o texto. "Jogo de novembro" e o prazo são texto, não
pílulas. Abaixo deles, do ponto de vista da pessoa: um botão com o próximo passo dela (`cycleNextStep`), duas
metades com o status e as anotações, e o clube numa fila de até 7 rostos (✓ terminou, ▶ jogando, sem selo não
começou; o toque abre a aba Membros). A metade de baixo do cartão recebe de leve a cor da capa, sobre a superfície
do tema; atrás do título não há capa desfocada, halo ou sombra de texto.

**Evento (GOTY):** uma cerimônia da conta, fora dos clubes, num `.card` comum: o título grande, a cerimônia e o
prazo em texto. Embaixo, os seis indicados a Jogo do Ano como uma fila de capas reais do catálogo (✓ no palpite, coroa no
vencedor, os outros apagados depois do resultado) e os rostos de quem palpitou. Palpitar é **uma categoria por
vez** numa sheet (`?modal=palpite&item=<slug>`; andar entre categorias substitui a entrada, o Voltar fecha):
indicados em três colunas de capas, para caber inteira num 360×740; responder pela primeira vez passa sozinho à
próxima categoria sem palpite; "Pular"/"Próxima" e "‹" no pé, com a contagem. A visão geral é uma lista agrupada
por seção (capa do palpite, ou um quadro tracejado vazio; "Vencedor: …" e Acertou/Errou depois do resultado), com
o progresso, "Continuar" e "Confirmar" no topo. Seu GOTY é uma estante (Meu GOTY grande, uma vaga por categoria;
vaga vazia = quadro tracejado com o ícone da categoria) e o mural fica logo abaixo dela, na mesma página.
Na página do clube, o cartão do evento mostra a mesma fila de capas e vem primeiro no celular enquanto os
palpites estão abertos.

**Página do jogo, ações:** "Registrar" é a única ação cheia, na mesma linha do ♥ e do "adicionar a lista"
(redondos; no desktop, duas metades com rótulo embaixo dele). Logo abaixo, um cartão de resumo com ícones
alinhados: Status (linha de pop-up `GameStatusMenu row`: "Status ··· Pausado ⇅", ou "Definir"), o último
registro (data, "Último registro", estrelas e ♥) e Anotações · N. O status não se repete em outro lugar.

### Logo

Balão de fala escuro com quatro bolas como os botões de um controle: roxo em cima, verde-azulado à direita,
vermelho embaixo, amarelo à esquerda. `scripts/brand-icons.mjs` guarda o desenho e gera todos os arquivos
(`node scripts/brand-icons.mjs`); nenhum é editado à mão.

- Fundo transparente e contorno branco em tudo que aceita transparência: site, favicon, PWA no computador, entrada do app.
  O contorno faz o balão aparecer no escuro e some no claro.
- Ícone de celular (Android, iPhone, PWA instalado) é sempre um quadro cheio: ciano da marca com um padrão discreto
  de botões.
- O favicon e o ícone de notificação usam bolas um pouco maiores, para lerem a 16 px.

### Cor da marca

O acento do Clube Neon, e a cor da marca (fundo dos ícones do app, cor das notificações no
Android), é um **ciano elétrico**, `#18e0ff`, usado chapado: HUD de jogo, fliperama, fósforo de CRT.

- Escolhido em duas rodadas, comparando nas telas reais. Rodada 1: vermelhão, âmbar e limão (o limão ganhou,
  mas leu como app de academia). Rodada 2: ciano, magenta de fliperama (`#ff2e88`), azul de controle
  (`#2f7bff`) e vermelho-laranja de sinal (`#ff5a1f`). O magenta encosta no rosa do ♥ e na família roxa que a
  troca quis deixar; o azul é o azul genérico de SaaS; o vermelho-laranja se confunde com excluir e com o badge
  de não lidos. O ciano é o que mais lê como videogame e tecnologia, e cabe no nome "Neon".
- Para o ciano não se confundir com estado, "Jogando" e o tom `info` passaram de `--teal` para `--blue`. O
  Bosque Luminoso também é ciano, mas mais fechado e menos saturado (`#40c9e3`), sobre azul-noite, serifa e
  floresta; o Neon é o ciano puro sobre preto neutro.
- Tokens: `--accent` `#18e0ff`; `--accent-fg` `#0a0a0e` (12,4:1); `--accent-text` `#18e0ff` no escuro
  (10–11:1 nos fundos) e `#006b85` em fundo claro (6,1:1 sobre branco), via `light-dark()`; `--accent-solid` =
  o próprio acento; `--accent-soft` 18%. Não existe `--accent-2`: a marca tem uma cor só.
- App Expo: lê os mesmos tokens, gerados em `apps/mobile/src/theme/themes.generated.css`; conteúdo sobre o
  acento usa `accent-fg`, nunca branco.

### Degradês

Degradê só quando faz um trabalho, como a Apple usa:

- **Pode:** véu sobre imagem para o texto ler (capa, banner, arte do clube); máscara que esmaece borda de
  rolagem ou de imagem; o "pano de fundo" da página do jogo dissolvendo na página; sombreado tonal sutil de um
  matiz só num material (o ouro do selo Deluxe, os cartões do Bosque); brilho tirado da própria arte (a faixa
  de capas desfocadas dos favoritos); ilustração de cena (fogo, planetas, céu da Fogueira) e texturas
  (scanlines do Retro Tech).
- **Não pode:** faixa colorida na borda de um cartão arredondado (a lombada do Retro Tech, de cantos retos, é a
  exceção); bolha de luz radial decorativa atrás de conteúdo; preenchimento de dois matizes
  (acento → secundário) em botão, selo, ladrilho ou trilho; texto em degradê; fundo "aurora" de várias
  paradas; halo colorido (`box-shadow` com o acento) em botão, cartão ou capa.

## Primitives (`components/ui`)

| Primitive | Uso |
|---|---|
| `Button`, `ButtonLink`, `buttonClass()` | `variant`: filled · tinted · gray · plain · destructive · glass; `size`: sm · md (44 pt) · lg; `block`, `loading`. |
| `IconButton` | só ícone, `label` obrigatório; `size` sm/md (alvo sempre ≥ 44 pt). |
| `Segmented` | controle que define um **valor** (ordem, filtro, tema, campo): `value`, `onChange`, `options`, `label`; `radiogroup`, pílula deslizante, setas escolhem. Não desliza. |
| `TabBar` + `TabPanel` (`ui/segmented.tsx`, `ui/tab-swipe.tsx`) | controle que troca **vistas**: a mesma cara do `Segmented`, `tablist`/`tab` com `aria-controls`, setas/Home/End movem o foco e Enter/Espaço trocam. O conteúdo vai num `TabPanel` com o mesmo `id` e as mesmas `tabs`, como função da aba (`{(aba) => …}`), para que a vizinha apareça durante o arraste; deslizar o dedo para os lados troca de aba (ver Movimento). Algo que vive fora do painel (um dock em portal) lê `useTabSlideActive()` e só aparece no painel ativo. |
| `SlidingIndicator` | indicador de barras (tab bar, sidebar, segmented): `find(root)`, `watch`. |
| `ListSection`, `ListRow` | inset grouped. Linha: `leading`, `title`, `subtitle`, `trailing`, `href` ou `onClick`, `chevron`, `destructive`, `selected`. |
| `Sheet` | `open`, `onOpenChange`, `title`, `description`, `trailing`; bottom sheet < 640 px, diálogo centralizado acima. |
| `Confirm` | alerta HIG: `title`, `message`, `confirmLabel`, `destructive`, `onConfirm`. |
| `ToastProvider` / `useToast()` | `toast.show({ message, undo })` mostra "Desfazer"; ou `action: { label, onAction }`; `tone: "error"`; `busy` (operação em andamento, fecha com `dismiss(id)`). Fica acima do `AppProvider`: `showError`, `notify` e o "Salvando…" saem por ele. |
| `EmptyState` | `icon`, `title`, `message`, `action`, `compact`. |
| `Skeleton`, `ListSkeleton`, `DelayedSkeleton` | ver Anti-piscada. |
| `QueryState` | renderiza loading / empty / error / pronto a partir de uma consulta do TanStack Query (`data`, `error`, `refetch`; `isEmpty` decide o vazio). |
| `TitleMenu` | título com chevron que abre um seletor (`title`, `eyebrow`, `badge`, `large`). |
| `Badge` | `count` (some com 0, "99+"), `dot`, `tone`: alert (vermelho sólido, AA) · accent · neutral. |
| `Avatar`, `AvatarStack` | `AvatarStack people max size`. |
| `TextField` | `label` persistente, `hint`, `error`, `trailing`; 44 pt. Anel de foco por dentro (2 px no acento): numa área que rola, como uma sheet, um anel por fora seria cortado. |
| `Switch` | `checked`, `onCheckedChange`, `label`. |
| `Page`, `PageHeader`, `SectionHeader`, `BackLink` | moldura da tela: `Page width` sm · md · lg · full; cabeçalho com `title`, `subtitle`, ação; título de seção com ação à direita; `BackLink fallbackHref` volta no histórico ou cai no destino. |
| `Select`, `RowSelect` (`ui/select.tsx`) | seletor próprio (nunca `<select>` nativo): `value`, `onValueChange`, `options` (`{ value, label, disabled? }`), `label`. `Select` tem a cara de campo (rótulo persistente, `hint`); `RowSelect` é o valor + setas à direita de um `ListRow`. A lista abre ancorada ao controle no celular e no desktop (pop-up button do iOS), ✓ na opção escolhida. Combobox "select-only" da APG: o foco fica no gatilho (`aria-activedescendant`); ↑ ↓ Home End PageUp PageDown, Enter/Espaço escolhem, digitar pula para a opção (sem acento: "nao" acha "Não alterar"), Esc/Voltar/toque fora fecham. |
| `DatePicker`, `DateTimeField`, `Calendar` (`ui/date-picker.tsx`) | data própria em pt-BR (nunca `<input type="date">`/`datetime-local`, que abre o calendário do navegador em inglês). `DatePicker`: `value`/`onChange` em `YYYY-MM-DD`, `label`, `min`, `max`, `variant` row (pílula de `ListRow`) · field; mostra "24 de nov. de 2026" e abre um calendário ancorado (como o do Time Tracker): semana começa na segunda, hoje no acento, o dia escolhido preenchido, dias fora de `min`/`max` apagados, atalhos Hoje/Ontem (ou Hoje/Amanhã). Teclado: ← → dia, ↑ ↓ semana, Home/End, PageUp/PageDown mês (Shift: ano). `DateTimeField`: data + hora digitável ("1930", "19h" → 19:30), valor `YYYY-MM-DDTHH:mm`, `min` e `required` validados no campo de hora. |
| `Popover`, `PopoverTrigger`, `PopoverAnchor`, `PopoverContent` (`ui/popover.tsx`) | popover de vidro ancorado, acima de sheets; fecha com Voltar/Esc/toque fora; nunca sai da tela (ver Celulares pequenos). Base do `Select` e do `DatePicker`. |
| `Disclosure` (`ui/disclosure.tsx`) | acordeão: `summary`, `meta`, `open`/`onOpenChange` ou `defaultOpen`, classes do gatilho e do conteúdo. A seção cresce em altura com esmaecimento e o chevron gira (`motionTokens.disclose`, ease-out expo de 300 ms), como o `DisclosureGroup` do SwiftUI; reduzido: instantâneo. Fechada, sai do DOM. Todo trecho que abre e fecha usa este (nada de `<details>` cru; a exceção é o Estúdio interno `/mvp`, só local, com CSS próprio, que mantém `<details>` e `<select>` nativos no formulário GET de filtros). |
| `LikeButton`, `LikeHeart`, `useLikeBurst`, `heartColor` (`ui/like.tsx`) | todo ♥ que liga e desliga (curtir, favoritar). Ligar dá a recompensa: o coração cresce até o tamanho final, com um anel e seis faíscas que se espalham e somem (só transform/opacity, sem mexer no layout) e `navigator.vibrate(10)`. Desligar é discreto. Reduzido: só a cor. Um ♥ que chega já ligado (dados carregando, desfazer) não comemora. |
| `RowNumber`, `Stepper`, `TextArea` | formulário: `RowNumber` é o número à direita de um `ListRow`; `Stepper` − / + com `min`, `max`; `TextArea` com `label`, `hint`, `error`. |
| `Notice` | aviso em linha: `tone`, `title` e `action` opcionais; o ícone leva a cor, o texto fica em rótulo (AA). Erros de formulário ficam aqui, não em toast. |
| `Chip`, `ChipRow` | filtro ou etiqueta em cápsula (`selected`, `onClick`); `ChipRow` rola na horizontal sem quebrar (é um `HorizontalScroller`). Chips filtram dentro de uma vista; trocar de vista é `TabBar`. |
| `HorizontalScroller` (`ui/horizontal-scroller.tsx`) | toda fila que rola na horizontal: `label` (vira região focável), `scrollerClassName` (gap, padding, snap), `arrowSize` sm · md, `fade`, `step`, `previousLabel`/`nextLabel`; `useFinePointer()` e `FINE_POINTER_QUERY`. Ver Rolagem horizontal. |
| `Menu`, `MenuTrigger`, `MenuContent`, `MenuItem`, `MenuLabel`, `MenuSeparator` | menu pull-down de vidro, itens de 44 pt. `MenuItem`: `icon`, `destructive`, `onSelect` ou `href` (link). |
| `SearchField` | campo de busca com lupa e limpar; `value`, `onValueChange`, `label`; anel de foco por dentro, como o `TextField`. |
| `Poster` | capa 3:4 com espaço reservado. |
| `GameCollection` (`components/game/game-card.tsx`) | toda página que mostra jogos. Desenha a grade (o cartão de Buscar: duas colunas até 640 px) ou a lista (linhas de 68 px), conforme a preferência única `useGameView`, com o menu rápido nos três pontos e no toque longo. Cada `GameEntry` traz `meta`, `note`, `rank` e `actions` próprias. `GameCollectionSkeleton` reserva o espaço e `GameRowBody` é a mesma linha dentro de seletores e listas editáveis. Só a vitrine de favoritos do perfil tem capa própria. |
| `GameDisplayMenu`, `GameViewSwitch` (`components/game/game-display.tsx`) | grade ou lista, e a ordem quando houver: o menu para as telas sem filtros, o seletor dentro de "Filtros e exibição". |
| `useGradualList` | listas longas: a primeira tela aparece na hora e o resto entra aos poucos, sem travar a troca de aba. Nada de `glass` (desfoque) em itens que rolam. |
| `QuickMenu`, `useHoldPress` (`ui/hold-press.ts`), `useQuickMenu` (`ui/quick-menu.ts`) | menu rápido por segurar: o formato comum (`title`, `items` com `label`, `short`, `hint`, `icon`, `active`; `onPick(key, next)`, em que `next(menu)` abre um segundo passo no mesmo lugar) e o gesto (segurar, deslizar, soltar; botão direito; tecla de menu ou ↑). `useQuickMenu(spec, { hold: "list" \| "wheel", anchor, key })` dá os props do gatilho (+ `holdTriggerClass`): o segurar abre o tipo pedido; botão direito e teclado sempre abrem a lista. Ver Shell › Menus por segurar. |
| `HoldList` (`ui/hold-list.tsx`) | **Lista de atalhos**, o padrão: lista curta de vidro ao lado do dedo; só a altura do dedo conta. `useHoldList(spec)`, `holdList.openFrom(spec, botão)` (o "…"), `<HoldListLayer />` no shell. |
| `HoldWheel` (`ui/hold-wheel.tsx`) | **Roda**, o menu radial (cara de videogame): só onde há espaço em volta do dedo. `useHoldWheel(spec, { anchor, key })`, `holdWheel.openAt(spec, x, y)`, `<HoldWheelLayer />` no shell; `shape` half · full, `hub`. |
| `AuthFrame`, `BrandMark` | moldura das telas sem shell (entrar, verificar, convite): marca, título, conteúdo e rodapé. |

**Voltar e Esc** fecham a camada do topo antes de navegar: `useBackDismiss(open, onClose)`
(`hooks/use-back-dismiss.ts`, CloseWatcher + Esc; `useCloseRequest` é o nome antigo). `Menu`, `Sheet`,
`Confirm`, o visualizador de imagens e a roda já usam; toda camada nova (popover, menu próprio, diálogo Radix
direto) registra o seu. Diálogos próprios antigos (`role="dialog"` + `aria-modal`, sem Radix) são cobertos
pelo `useModalCloseFallback` do shell, que aciona o botão "Fechar…" deles (ex.: votação rápida). Regras
completas em "Shell e navegação › Voltar fecha a camada do topo".

`ImageViewer` (`components/image-viewer.tsx`; `ImageGalleryDialog` em `game-gallery.tsx` é o mesmo): a
imagem em tela cheia de galeria, personagens e anotações, sobre `yet-another-react-lightbox` (plugin Zoom)
montado dentro de um `Dialog` Radix (empilha sobre folhas, prende o foco, devolve o foco a quem abriu).
Abre esmaecendo; deslizar troca de imagem; pinça, toque duplo, roda do mouse e os botões de zoom (só com
hover) ampliam e arrastar move a imagem ampliada; arrastar para baixo ou tocar fora fecha. Teclado: ← →,
+ −, Esc. Contador "3 / 8", legenda, ação da imagem e botão de fechar sempre presentes; setas só com hover,
faixa de miniaturas a partir de 640 px. Movimento reduzido (sistema ou preferência do app): sem animação. Na ficha do jogo a
capa nítida é o botão "Ampliar capa" (abre só ela); a Galeria mostra só capturas e some sem elas.

### Comportamento

- `useQuietOptimistic()` (`ui/optimistic.ts`): `optimistic(apply, rollback, request)` aplica na hora, desfaz só
  aquela mudança se o servidor recusar e avisa por toast. Para ações rápidas e reversíveis; formulários esperam.
- **Foco por dentro:** todo anel de foco ou seleção fica dentro da borda do elemento (`outline-offset`
  negativo, sombra `inset`, `ring-inset`), para nenhum contêiner com `overflow` cortá-lo.
  `tests/lint/focus-rings.test.mjs` (`npm run test:lint`) falha num anel por fora.
- `useTabParam(key, values, fallback)`: a aba de um `TabBar` mora na URL (`?list=…`), sem empilhar histórico.
- Tons de estado (`styles/components.css`): `tone-positive | negative | warning | info | accent | neutral` escolhem a
  cor; `tone-text` dá o texto AA sobre cartão em qualquer tema e `tone-soft` o fundo suave. Sempre com texto.

### Padrões de toda tela

Valem no site e no app. Uma tela nova segue todos; um defeito corrigido numa tela é corrigido onde quer que o
mesmo padrão apareça, de preferência no componente compartilhado.

1. **Ordem dos botões:** o negativo à esquerda, o positivo à direita ("Não vou · Talvez · Vou";
   "Cancelar · Salvar"). Vale para votos, confirmações, rodapés de sheet e escolhas em fila.
2. **Números não são frase:** contagens ficam junto do que contam (no botão, na aba, numa coluna com número em
   cima e rótulo embaixo: `ui/counts.tsx` no site). Nunca "3 vão · 0 talvez · 1 não", que quebra em telas
   pequenas. Zero não aparece.
3. **Tudo aparece, esconde-se o que não se quer:** listas pessoais (favoritos, capa) começam completas e com um
   resultado automático bom. Nada fica vazio à espera de configuração. Um padrão automático pode ser restaurado.
4. **Escolher é uma ação:** grades de opções (imagens, artes, temas, cores, ícones) não ficam abertas na tela de
   ajustes. A tela mostra o que está em uso e um botão "Trocar…" que abre a escolha numa sheet.
5. **Imagem escolhida pode ser enquadrada:** toda foto enviada passa por `ImageCropEditor` (site) ou o editor do
   app, com arrastar, zoom e a prévia do lugar onde vai aparecer. O enquadramento é guardado separado da
   imagem, para poder ser refeito.
6. **Cada mensagem tem o seu contêiner:** mensagens, comentários, respostas e prévias deles têm balão ou cartão
   próprio (`ui/bubble.tsx` no site; em conversas, `conversation/message-row.tsx`), com cor diferente do fundo onde estão. Um cartão em volta da conversa com a cor dos balões os apaga.
7. **Só opções que valem:** listas de escolha trazem apenas o que se aplica ao item (os consoles em que o jogo
   existe), mais "Outro" quando a pessoa pode saber mais que o catálogo.
8. **Modo de exibição mora nos filtros:** grade ou lista, ordem e densidade ficam em "Filtros e exibição", não
   numa fila própria da tela.
9. **Abas só para ângulos da mesma coisa** (`TabBar` + `TabPanel`), e reabrem na primeira; o que dá identidade
   à página (capa, herói) fica acima delas.
10. **O tema é da pessoa:** nenhuma tela, clube ou jogo troca o tema do app.
11. **Sem enfeite genérico:** nada de faixa colorida na borda seguindo o arredondamento, título de seção em
    maiúsculas espaçadas, brilho atrás de cartão ou emoji como ícone.
12. **Editar é direto:** arrastar o próprio item na prévia, alça para ordenar, pinça para o zoom. Sem botão
    "reposicionar" antes.
13. **Um cabeçalho por tela:** tela principal com título, sino e foto; página interna com voltar, título e até
    duas ações.
14. **Cada coisa mora em um lugar só;** os outros têm um link para lá. Tela principal com seções → página
    completa com filtros → o item.
15. **Entradas em cima, conteúdo embaixo:** nenhuma página termina numa pilha de links ou opções. A ação
    principal fica perto do título; as raras, em "…".
16. **A tab bar do celular some nas páginas internas,** menos na de um jogo, de uma lista e no perfil de outra
    pessoa.
17. **Ajustes abrem pela foto.**

### Famílias de componentes

| Pasta | O que tem |
|---|---|
| `components/diary` | diário pessoal: `LogGameSheet` (registrar), `GameStatusMenu` (status do jogo), `FollowButton`, `ProfileHero` (vitrine, inteira no topo), `ProfileSections` (o que vem abaixo dela), páginas do perfil (`profile-pages`: diário, resenhas, listas, seguidores e seguindo de alguém), audiência da prévia de visitante (`profile-audience`), listas, favoritos e atividade de amigos. Tudo dentro de `PersonalScope` (cache da conta, não do clube); escritas em `useDiaryActions()`. |
| `components/club` | `ClubMark` (ladrilho com a foto ou a arte do clube e as iniciais; só nome → monograma no acento), `ClubCover` / `ClubArtwork` / `useClubPicture` (imagem do clube, ver abaixo), `ClubShowcaseCard` (cartão grande da tela Clubes), `ClubPictureSettings` (imagem em uso, "Ajustar foto" e "Trocar imagem" nos ajustes), `JoinClubSheet`, `CreateClubSheet`, `useOpenNewClub`, convite (`InviteSheet`, `InvitePreview`). |
| `components/meetings` | encontros: `useMeetings`, folhas de criar/editar e as peças (`DateTile`, `RsvpButtons`, `RsvpMenu` para trocar a resposta no lugar, `MeetingFacts`, pílulas de estado). |
| `components/conversation` | conversa do clube, do ciclo e do encontro: `Conversation`, `MessageBubble`, `MessageRow` + `MessageFrame` (o balão e o ritmo, também na prévia do clube), `Composer`, `useThread`. Agrupamento: `groupThreadMessages`. |
| `components/notifications` | central de notificações (o sino). |
| `components/goty` | GOTY da conta (docs/goty.md): `GotyScreen` (herói, Bolão e Seu GOTY), `GotyHero`, `GotyGuessSheet` (uma categoria por vez), `GotyClubCard` (cartão do Início), `GotyAudienceFilter` (Meus clubes / Quem eu sigo), `GotyPickerSheet` e `NomineeArt` (capa do indicado ou, sem capa, ícone do tipo e nome sobre o fill; `compact` só o ícone). Só tokens do tema, sem dourado próprio. |

### Imagem do clube

- Cada clube tem uma **foto** (enviada por admin nos ajustes; `club_pictures`, data URL reencodada como
  as imagens das anotações, até 1280 px) ou, sem foto, uma das **10 artes** originais de
  `components/club/club-art.tsx` (SVG inline, sem filtros nem imagens, motivo no centro para recortes
  quadrados; campos de cor chapados e formas gráficas, no máximo uma faixa tonal do mesmo matiz, sem roxo
  nem dependência do acento do tema). A arte é a escolhida por um admin (`club_settings.art`) ou, sem escolha, sorteada pelo id do
  clube: a mesma para todos os membros. `clubArt(club)` e `hasClubPicture(club)` (`lib/club-art.ts`) dizem
  qual mostrar; o `Club` do `useClub()` já traz `art` e `pictureVersion`. O enquadramento da foto fica em
  `club_pictures.crop` (o mesmo formato do avatar) e some quando a foto é trocada.
- A foto é baixada uma vez por clube e versão (`useClubPicture`, cache do módulo); a arte aparece enquanto
  ela carrega.
- As artes e as fotos têm cores próprias, como uma imagem: **texto sobre elas é branco sobre véu escuro em
  todos os temas** (gradiente preto embaixo, pílulas `bg-black/45`). Fora disso, nada de cor literal.
- Tela Clubes: um cartão grande por clube (banner com papel, nome, membros e avatares; jogo do ciclo com
  "faltam N dias" e quantos finalizaram e quantos estão jogando; engrenagem no canto para os ajustes), dados de
  `my_club_cards()` num pedido só. A tela continua existindo com um clube só: é onde ficam "Entrar com
  código" e "Criar clube" (o "+" da sidebar leva para lá) e é o destino depois de entrar.
- Em outras superfícies a imagem é discreta: `ClubMark` (seletor de clubes, sidebar).

### Pessoas

- Onde um nome ou um rosto aparece, ele leva ao perfil: `PersonLink` (nome) e `PersonAvatar` (avatar), em
  `components/person-link.tsx`. O próprio id vai para `/perfil`; o nome acessível é "Perfil de <nome>".
  Avatar ao lado do nome com o mesmo destino: `PersonAvatar decorative` (um só ponto no Tab e no leitor).
  Pilhas de rostos fora de outro link: `PersonAvatarStack`. Os links param o clique (a bolha da conversa não
  abre o menu), mas não os eventos de ponteiro (segurar e deslizar continuam). Nunca dentro de outro link ou
  botão: aí só o destino da linha (ex.: a pilha do herói do ciclo leva ao progresso, onde cada linha leva ao
  perfil).
- O perfil é público e é o mesmo para todos, com ou sem conta, sem depender de clube (docs/public-profiles.md).
  Registros e listas seguem a própria visibilidade (pública, seguidores, privada); a biblioteca (jogos, status,
  consoles) segue a própria regra. "Ver como os outros veem" (`?visao=visitante&como=publico|seguidor`) é o
  próprio perfil desenhado como o de outra pessoa, com os dados pedidos ao servidor para a audiência escolhida
  (`profile_preview_*`), nunca filtrados no cliente.
- O perfil é uma vitrine: capa, foto, nome, frase e favoritos. Abaixo, seguidores e seguindo (sem zeros) e as
  seções Últimos jogos, Resenhas e Listas, sem abas; seção vazia não aparece. No próprio, o lápis "Editar
  vitrine" e compartilhar; no de outra pessoa, Seguir e "…".
- Todo favorito aparece no perfil, sem configurar nada: até cinco em leque, mais que isso numa mão de cartas
  que rola de lado. "Editar favoritos" lista todos, com um olho para esconder e a alça para ordenar.
- Todo perfil tem capa. Sem edição ela é automática (`automaticCover`: os cinco primeiros favoritos visíveis,
  depois jogos do diário e da biblioteca, depois uma faixa só com a cor) e acompanha as mudanças. Salvar
  qualquer mudança em "Editar capa" a deixa fixa; "Restaurar capa automática" apaga jogos e enquadramento e
  mantém a cor.
- Sem conta, ações levam à entrada e voltam à página: `signInHref(path)` / `useSignInHref()`
  (`components/public-chrome.tsx`), ex.: o "Seguir" vira um link para `/entrar?next=<página>`. Páginas
  públicas sem conta (`isPublicBrowsePath`) abrem em `PublicChrome` (marca, Início, Buscar, Entrar), sem tab bar.

### Palavras

- O grupo é o **clube**; as pessoas são **membros** ou **jogadores**. Não usar "turma" (infantiliza).
  Ex.: "Progresso do clube", âncora `#progresso`.

## Shell e navegação

- **Quatro lugares:** Início, Clube, Buscar, Biblioteca. O app abre no Início. Sem conta, o site mostra Início
  e Buscar.
  - **Início** (`/inicio`): Todos | Amigos (`?ver=amigos`). Todos: faixa do meu clube, GOTY, texto da equipe,
    Lançamentos, Em alta, Resenhas, Listas, Vêm aí, Pessoas para seguir.
  - **Clube** (`/c/[slug]`, sem clube `/clubes`): o grupo.
  - **Buscar** (`/jogos`): Jogos (padrão), Tudo, Listas, Pessoas (`?em=`). Sem texto, navega com filtros;
    digitando, filtra a mesma tela.
  - **Biblioteca** (`/biblioteca`): o que é meu, privado. Abas Jogos (padrão), Diário (com os números do ano e a
    retrospectiva) e Listas (`?aba=`). O "+" da barra superior faz o que a aba pede: adicionar jogo, registrar um
    jogo, criar lista. `/biblioteca/<página>` redireciona para a aba (`libraryHrefForPath`).
    - Jogos é uma prateleira de capas por situação, que rola de lado como as do Início: Jogando, Quero jogar,
      Pausado, Abandonado, Favoritos, Finalizado, 100% (`libraryShelves`). Prateleira vazia não aparece; sem
      nenhuma, o vazio com "Adicionar jogo". Cada uma mostra até 20 capas, com o cabeçalho "Jogando · 3" e
      "Ver tudo". Acima delas, o botão discreto "Todos · N".
    - Cabeçalho, "Ver tudo" e "Todos" abrem a lista inteira como uma página da Biblioteca (`?lista=jogando`,
      `libraryListHref`; no app, uma tela empilhada), com Voltar, busca, Filtros e o menu de ordem e exibição.
      Voltar devolve as prateleiras na mesma rolagem. Links antigos com `?status=` e `?favoritos=1` abrem a lista.
- **Celular (< 900 px):** nas telas principais, barra superior com o título, o sino (badge; `/atividade`,
  Notificações) e a foto (`/conta`, Ajustes); na página do clube, também a engrenagem "Ajustes do clube". Tab bar
  flutuante de vidro com os quatro lugares. Na aba Clube o título é um `TitleMenu` que abre a sheet de clubes
  (monograma, papel e badge; "Criar clube" e "Entrar com código" abrem folhas).
- **Perfil e ajustes:** a foto abre Ajustes, cujo primeiro item é o cartão do perfil (`/perfil`); depois
  Aparência, Notificações, Meus consoles, Privacidade e conta.
- **Página do clube (`/c/[slug]`):** quatro abas (`TabBar`, `?aba=`, nomes em `clubTabLabels`). **Agora**: jogo do
  ciclo, próximo encontro e conversa. **Votação**: a votação inteira. **Membros**: quem é do clube, como
  está no jogo do ciclo, convidar e administrar. **Estante**: meses fechados e selos. Só a aba aberta busca
  dados. Trocar de clube mantém a aba. Encontros, conversa, convites, ajustes e um ciclo passado são
  páginas próprias.
- **Desktop (≥ 900 px):** sidebar flutuante de vidro: sino no topo, Início, "Clubes" (badges e "+"), Buscar,
  Biblioteca; menu da conta no rodapé.
- **Rotas:** abas do clube com `clubTabHref`, ciclo passado em `/c/[slug]/ciclos/<AAAA-MM>`. Seções em
  `lib/sections.ts` (`/listas/*` conta como Biblioteca; GOTY e novidades como Início). `/diario`, `/meus-jogos` e
  `/seus-jogos` redirecionam para a Biblioteca; `/ranking`, `/jogo-do-mes` e `/admin`, no cliente, para o último
  clube; `/c/[slug]/ranking`, `/membros`, `/estante` e `/ciclos`, para a aba (`next.config.ts`). No app, as abas
  estão em `lib/main-tabs.ts`.
- **O clube selecionado só vale na aba Clube.** Ele vem da URL (`/c/[slug]`); Buscar, ficha do jogo, Biblioteca e
  perfil não o leem, links para `/jogos/<id>` nunca ganham o prefixo do clube (`AppLink`).
- **O tema é sempre o da pessoa.** Clube não tem tema: entrar, sair ou trocar de clube não muda cor nenhuma.
- **Voto e colocação, em qualquer tela** (votação, votação rápida, aba Agora, GOTY, retrospectiva): da esquerda para a
  direita, do pior para o melhor (`voteChoices`, `voteChoicesByEra`); botões de voto sempre iguais entre si
  (`VoteButtons` na web, `PreferenceButtons` no app); empatados juntos, com a colocação mostrada uma vez
  (`PlacementMedal`, `rankingGroups`, `startsPlacement`).
- **Lista da votação** (web e app): jogos com os mesmos pontos ficam num cartão só, sob uma colocação (medalha +
  pontos, uma vez por grupo). A regra vive em `packages/domain/src/ranking-view.ts`. Cada jogo tem três botões
  iguais de 36 px (alvo de 44), Não · Neutro · Jogaria, com a contagem dentro; os rostos abrem quem votou. Num ciclo encerrado,
  os três botões também abrem quem votou.
- A votação rápida (baralho) só abre na aba Votação, nunca por cima das outras.
- **Votar é responder:** "Não · Neutro · Jogaria" (`components/vote-choice-options.ts`). Neutro vale zero e não tem cor própria: fala a mesma língua das outras respostas no cinza do sistema (`tone-neutral`; marcado, `tone-soft tone-text`; no baralho, o mesmo botão tingido). Ele também é guardado, então o jogo sai do baralho rápido em qualquer aparelho. Só "Não" pede motivo.
- **Rolagem:** uma política só, em "Posição da rolagem".
- **Links para uma seção da mesma página** usam `SectionLink` (`components/section-link.tsx`) ou
  `scrollToSection(id)`: rolam suavemente (pulo direto com Reduzir movimento), funcionam de novo depois de a
  pessoa rolar para longe (o hash não mudar não impede), trocam o hash sem empilhar histórico e param abaixo
  da barra do topo pelo `scroll-padding` do `html` (não some um `scroll-mt-*` na seção). Pelo teclado o foco vai para a seção.
- **Tocar de novo na aba em que se está** (tab bar e sidebar, `useTabRetap` em `components/tab-menus.tsx`),
  como no iOS: na página raiz da aba, rola suavemente até o topo (para a pessoa ver que é a mesma página;
  pulo direto com Reduzir movimento); mais fundo na aba, volta para a raiz, onde ela estava.
- **Menus por segurar** (adaptados da roda do Time Tracker): atalho, nunca o único caminho; o toque continua
  fazendo o que sempre fez. Segurar 350 ms abre (vibração curta onde há `navigator.vibrate`); deslizar e soltar
  escolhe; soltar sem deslizar deixa aberto como menu; soltar longe das opções cancela. Rolar nunca abre: dedo
  que se move antes do tempo, toque com a página ainda rolando ou dedo já em movimento quando ele abre cancelam.
  No mouse, botão direito; no teclado, a tecla de menu ou Shift+F10 num cartão e ↑ numa aba. Voltar e Esc fecham
  (`useBackDismiss`). Reduzir movimento: só dissolve. Dois formatos, o mesmo `QuickMenu`:
  - **Lista (`HoldList`), o padrão.** Abre para cima, centrada onde se segurou ou clicou (o dedo, o clique, a aba,
    o botão); só se não couber ela se ajusta: anda para o lado o necessário para ficar na tela, ou abre para baixo
    quando falta espaço em cima. A opção acesa é a da altura do dedo (a posição na horizontal não importa; um pouco acima ou
    abaixo da lista acende a ponta mais próxima), então funciona igual na borda da tela. Linhas de 44 pt, no
    máximo 6 visíveis (o dedo nunca anda muito); mais que isso rola, e segurar o dedo na borda de cima ou de baixo
    rola durante o arraste. A linha acesa fica no acento e cresce um pouco. Um segundo passo troca as linhas no
    lugar e ganha "Voltar" no topo (← ou Backspace no teclado). Teclas: ↑ ↓, Home, End, Enter, 1–9, Esc.
  - **Roda (`HoldWheel`), só onde cabe.** Evoca videogame, mas precisa de espaço em volta do dedo. É sempre
    desenhada inteira na tela: perto da borda o centro vai para dentro, e a fatia acesa é a mais próxima do dedo
    (pelo ângulo a partir do centro, não pela direção do primeiro movimento), então toda opção é alcançável.
    Nada acende antes de o dedo deslizar; voltar ao centro não escolhe nada. Teclas: ← → (↑ ↓ na roda inteira).
  - **Abas (lista; site, `components/tab-menus.tsx`):** segurar a aba no celular, ou botão direito / tecla de
    menu no item da sidebar. Início → Todos, Amigos, Notificações (com as novas); Clube → os clubes da pessoa
    (com um clube só, as abas e páginas dele; na sidebar os clubes já estão listados, então lá não há menu);
    Buscar → Buscar e Filtros (`/jogos?buscar=1`, `?filtros=1`, aplicados uma vez e tirados da URL); Biblioteca →
    Registrar um jogo, Jogos, Diário, Listas, Anotações. A roda não serve aqui: nas abas da ponta não há para
    onde deslizar.
  - **Capas de jogo (Buscar, Início e prateleiras da Biblioteca):** Registrar · Status (→ os seis status, + Remover) ·
    Favorito · Lista · Votação ("Jogaria" no ciclo aberto; com mais de um clube com votação aberta, um segundo
    passo escolhe o clube). Segurar no toque abre a roda inteira (numa grade a capa raramente está colada na
    borda, e o centro se ajusta quando está); botão direito, teclado e o "…" abrem a lista. `useGameWheel(game)`
    e `GameMarksProvider` em `components/game/game-wheel.tsx`; as sheets de Registrar e Lista ficam no
    `GameSheetsLayer` do shell. Em Buscar a capa mostra o status da pessoa no canto e o "…" discreto no fim da
    linha de apoio (no mouse ele só aparece no hover ou com foco).
- **Voltar fecha a camada do topo** (Android: botão ou gesto; Esc no teclado), como o Time Tracker:
  - menus, sheets, alertas, a roda e a lista de atalhos, o visualizador de imagens e diálogos fecham um por Voltar, o mais novo
    primeiro (camadas aninhadas empilham); só sem nada aberto o Voltar navega;
  - camadas efêmeras (menus, sheets e alertas sem URL) não criam entrada no histórico: fechar pelo X, por
    fora ou por um item não "gasta" um Voltar, e Avançar nunca reabre um menu;
  - diálogos com URL (`useUrlDialog`, `?modal=`) criam uma entrada ao abrir; fechar de qualquer jeito
    (Voltar, X, por fora, arrastar) consome essa entrada, e voltar para a página depois de navegar a partir
    deles reabre o diálogo;
  - andar dentro de uma camada (próxima imagem, passo ou aba de um diálogo) substitui a entrada
    (`setParam`), nunca empilha: o Voltar fecha a galeria, não volta à imagem anterior;
  - feito com CloseWatcher (Chrome e PWA no Android, Chrome/Edge no desktop): a camada com URL também
    registra o seu, porque o Chrome entrega o Voltar ao CloseWatcher mais novo antes do histórico. Sem
    CloseWatcher (Safari, Firefox antes da 149) o Esc continua valendo e o Voltar só fecha os diálogos com URL.
- O último clube usado é lembrado (`useLastClub`). Trocar de clube é navegação no cliente; o `ClubProvider`
  continua montado. Badges: `useNotificationBadges` (RPC `unread_notification_count()` + `user_notifications`;
  falha em silêncio se não existirem).

## Celulares pequenos

Largura mínima suportada: **360 px** (Android pequeno, 360×740). Referência do dia a dia: Galaxy A54,
384×832, que com a barra de endereço do Chrome visível fica 384×760. Toda tela é conferida nessas três
medidas (Playwright com toque e `isMobile`); abaixo de 360 px nada quebra (`min-width: 280px` no `html`),
mas não é otimizado.

- **Nada rola de lado.** A página nunca tem rolagem horizontal; filas que passam da largura são
  `HorizontalScroller`.
- **Texto antes de enfeite.** Numa linha, o nome é o que identifica: palavras no fim da linha ("Adicionar",
  "Na lista") viram marca (+, ✓) e pílulas de estado descem para baixo do texto abaixo de 440 px (lista de
  encontros); "nome + verbo" quebra como uma frase em vez de cortar o nome. Placeholders cabem inteiros em
  360 px (o campo de busca vazio não reserva o espaço do botão de limpar).
- **Grades de capas.** Cartões com título e linha de apoio (Buscar) ficam em 2 colunas no celular; com 3, o
  título tinha ~70 px e quase todo nome saía cortado. Prateleiras (capa identifica, título de uma linha)
  continuam com 3. Buscar também tem a **vista em lista** (botão ao lado do campo; capa de 48 px,
  título em duas linhas, a mesma roda e o "…"), preferência do aparelho em localStorage
  (`hooks/use-game-view.ts`); a grade é o padrão. As linhas têm altura fixa, então o Voltar devolve a posição
  exata nas duas vistas.
- **Camadas flutuantes ficam na tela.** `Menu`, `Popover` (e com eles `Select` e `DatePicker`) usam a colisão
  do Radix: viram de lado, andam para dentro até 12 px da borda e, se nenhum lado tem altura para tudo, param
  na altura disponível (`--radix-*-content-available-height`) e rolam por dentro. O calendário perde o
  respiro entre semanas em telas com menos de 820 px de altura, para abrir inteiro numa sheet. A lista de
  atalhos e a roda calculam a própria posição (ver Menus por segurar).
- **Teclado na tela** (o mesmo modelo do Time Tracker). O viewport pede `interactive-widget=resizes-content`
  (`app/layout.tsx`): no Android o teclado encolhe a página inteira, então camadas `fixed; bottom: 0`, `dvh` e
  a própria página terminam logo acima dele, e o Chrome traz o campo focado à vista. O iOS ignora a opção e só
  encolhe a *visual viewport*; para ele, `KeyboardState` (no layout raiz, `hooks/use-keyboard-inset.ts`; a
  lógica pura em `lib/keyboard.ts`) publica `--keyboard-inset` e `--visible-height` (a `Sheet` sobe e cabe
  neles) e `useKeyboardInset()` (o compositor sobe por ele). Regras:
  - **A tab bar sai enquanto se digita.** `html[data-typing]` esconde a tab bar, a borda dela e o botão de ver
    o fundo (Cosmic). Liga com o foco num campo de texto numa tela de toque, antes de o teclado terminar de
    subir, e desliga quando o foco sai ou quando o teclado some com o foco mantido (o Voltar do Android);
    tocar no campo de novo traz o teclado e esconde a barra outra vez. Data, hora nativa, checkbox e afins não
    contam. Nada de `:has(:focus)` (refazia o estilo da página a cada mudança do DOM).
  - **Compositores** (conversa, anotações: `ComposerDock`) descem para 8 px acima do teclado e o espaçador do
    fim da página devolve o espaço da tab bar: a última mensagem ou anotação fica logo acima do campo.
    `useBottomAnchor` mantém a borda de baixo quando a altura muda (teclado, rotação, começar ou parar de
    digitar): quem está no fim continua no fim; quem rolou para cima continua vendo a mesma última linha.
  - **Sheets** terminam acima do teclado e encolhem para `92dvh` do que sobra; a ação principal fica no
    cabeçalho (`trailing`), sempre à vista, e o campo focado volta à vista dentro da área que rola, com 12 px
    de folga (`scroll-margin-block` dos campos). Ação principal nunca só no pé de uma sheet com campo.
  - **Nada reescala atrás.** Com `resizes-content` todas as unidades de viewport (`svh`, `lvh`, `dvh`)
    encolhem com o teclado. Fundos fixos de tela cheia estendem-se por baixo dele (`--keyboard-shrink`) e
    mídia medida pela tela no fluxo usa `--svh`, o 1svh que o teclado não encolhe (mídia da ficha do jogo,
    vitrine de favoritos): `max-h-[calc(44*var(--svh))]`. Alturas mínimas de página continuam em `svh`.
  - **Rotação e troca de app.** Girar com o teclado aberto mantém o estado (a barra continua fora); voltar de
    outro app relê a viewport (`pageshow`, `visibilitychange`), e o campo focado volta à vista depois de girar.
  - Campos têm fonte ≥ 16 px (`text-body`), então focar nunca dá zoom.
- **Unidades de viewport.** No fluxo da página (alturas mínimas) usa-se `svh`: a barra de endereço que some ao
  rolar não muda a altura de nada e o conteúdo não pula; mídia e vitrines medidas pela tela usam `var(--svh)`
  (acima). Camadas fixas (sheets, diálogos, popovers) usam `dvh`, que acompanha a área visível.
- **Toque não mexe no layout.** Não há encolhimento global no `:active`: no Android ele entra quando o dedo
  encosta, inclusive para rolar, e linhas e cartões largos pareciam pular. Só controles compactos encolhem
  (`press:`, com transição e o atraso de 100 ms do `:active`); linhas só realçam.
- **Fundo travado.** Sheets e diálogos Radix travam a rolagem do fundo sem mudar a posição (conferido: abrir
  e fechar não move a página).

## Posição da rolagem

Uma política para toda rota, aba, folha e lista, nos dois apps. Nenhuma tela decide sozinha.

| Situação | Regra |
| --- | --- |
| Abrir uma página | começa no topo desde o primeiro quadro, mesmo com dados que chegam depois. `scroll={false}` não muda isso. |
| Voltar e avançar | a posição exata da entrada do histórico, sem salto; a altura fica reservada enquanto os dados chegam (até 3 s) e um toque da pessoa encerra a espera. |
| Seções da tab bar | site: tocar em outra abre a raiz dela, sem filtros nem aba da URL, na posição em que ficou (no topo, se saiu com filtros ou outra aba). App: cada uma guarda a posição; as abas internas reabrem na primeira. Tocar na ativa sobe com animação. |
| Abas de uma página (`TabBar` + `TabPanel`) | com a barra à vista, nada se move. Passada a barra, a aba nova começa no começo dela e a conhecida volta para onde estava. Trocar de aba não empilha histórico. |
| Filtro, ordem ou lista trocada | começa no começo da lista. |
| `#seção` | a página espera a seção existir e para abaixo da barra do topo (`scroll-padding`). |
| Menu, folha, visualizador de imagem, teclado | não mexem na rolagem da página. |
| Conversa e anotações | abrem no fim; ao voltar, ficam onde estavam. |

- **Web:** `lib/scroll-restoration.ts`. Para mover a página use `scrollToPageTop`, `scrollToPageEnd`,
  `revealElement` ou `moveWithinPage`; nunca `window.scrollTo`, `window.scrollBy` ou `scrollIntoView` na tela.
  Para Voltar achar o mesmo conteúdo, listas paginadas guardam as páginas carregadas (`useInfiniteQuery`),
  busca e filtros moram na URL ou em estado persistente, e diálogos que reabrem ao voltar usam
  `useUrlDialog`. O "‹ Voltar" do app (`useAppBack`) só volta no histórico em entradas alcançadas dentro do app.
- **App:** a pilha e as abas do Expo Router guardam a posição. `Screen` já sobe ao tocar na aba ativa; lista
  própria de uma aba recebe a ref de `useTabScrollToTop`. Lista reaproveitada para outro conteúdo leva `key`.
- `tests/lint/scroll-policy.test.mjs` recusa tela que fuja disso; `tests/web/scroll-positions.spec.ts` mede as
  rotas quadro a quadro.

## Rolagem horizontal

Toda fila que rola de lado (chips, carrossel de imagens, faixas) usa `HorizontalScroller`; nada de
`overflow-x-auto` solto em tela nova. A regra segue o modo de apontar, não o tipo de aparelho:

| Entrada | Media feature | Comportamento |
|---|---|---|
| Toque | `(pointer: coarse)`, sem mouse | só o gesto de deslizar (momento e snap nativos). Sem setas, sem barra de rolagem. |
| Mouse ou trackpad | `(any-hover: hover) and (any-pointer: fine)` | o mesmo gesto/trackpad e Shift + roda, mais setas anterior/próximo que avançam ~85 % da largura visível e somem nas pontas. |
| Ambos | — | esmaecimento na borda só do lado que tem mais conteúdo, crescendo com a distância rolada; com setas, a faixa sob o botão fica limpa antes do esmaecimento. Barra de rolagem sempre oculta. |

- **Por que media features e não user agent.** O que decide se a seta ajuda é haver um ponteiro preciso, não
  "ser celular": notebook com tela de toque tem trackpad (setas), tablet com mouse conectado passa a ter setas
  na hora, celular nunca. `any-pointer`/`any-hover` olham todos os dispositivos de entrada; `pointer` só o
  principal, que num notebook com toque pode ser o dedo. User agent não informa nada disso e mente com
  frequência.
- **CSS primeiro.** As setas aparecem por variante de media query
  (`[@media(any-hover:hover)_and_(any-pointer:fine)]:grid`), então o HTML do servidor já sai certo: sem
  diferença de hidratação, sem salto de layout. O JS só mede a posição (quais setas e esmaecimentos valem).
  `useFinePointer()` existe para quando o JS precisa saber; no servidor devolve `false` (toque primeiro).
- **Barra oculta.** No toque ninguém usa a barra; com mouse, as setas, o esmaecimento e o item cortado já
  indicam que há mais, e uma barra sob uma fila de chips é ruído.
- **Setas.** Vidro, contorno `rounded-button` (segue o tema), `sm` 32 px para chips e `md` 40 px para mídia;
  distância da borda por `[--hs-arrow-inset:…]` no `className`. Somem (opacidade 0, sem clique) na ponta
  correspondente. Rolagem suave, instantânea com movimento reduzido (sistema ou `html[data-reduce-motion]`).
- **Teclado e leitores de tela.** Com `label`, a fila vira `region` focável e o navegador a rola com ← →; use
  quando os itens não são focáveis ou para nomear um carrossel. Com itens focáveis (chips), Tab percorre e
  o foco traz o item para a vista. As setas são atalho de mouse (`tabIndex=-1`). O anel de foco é desenhado
  no contorno da fila, porque a máscara de esmaecimento o cortaria.
- **Gestos do sistema.** `overscroll-behavior-x: contain` impede que chegar à ponta dispare o "voltar" do
  trackpad. RTL funciona (lados lógicos, ícones espelhados).
- **Fora do padrão:** o visualizador de imagens em tela cheia (paginação própria) e tabelas de dados largas
  (a barra fica, é conteúdo bidimensional). O app nativo (`apps/mobile`) já usa `ScrollView horizontal` com
  `showsHorizontalScrollIndicator={false}`: só gesto, nada a mudar.

Usos: `ChipRow` (Buscar, Biblioteca › Jogos, convite, sugestões de plataforma em Registrar) e a galeria do jogo.

Para levar a outro projeto React + Tailwind v4: copie `ui/horizontal-scroller.tsx` (depende só de React,
lucide-react e `cn`) e troque o que o comentário do topo lista (import do `cn`, aparência das setas, rótulos
padrão, preferência de movimento reduzido).

## Movimento

Tudo que responde a um toque usa curva de saída rápida, sem passar do ponto: tokens em `styles/tokens.css`,
`motionTokens` em `lib/motion.ts` e, no app, as curvas de `apps/mobile/src/theme/motion.ts`. Mola só para continuar o movimento
de um dedo que soltou (`motionTokens.release`, `RELEASE_SPRING`), sempre sem quique.

| Cenário | Comportamento |
|---|---|
| Troca de aba/seção | conteúdo troca na hora; só o indicador desliza (borda da frente lidera, a de trás segue). |
| Deslizar entre abas | todo `TabBar` aceita o gesto (só toque), com Embla: o dedo arrasta o painel e a aba vizinha de verdade, o indicador do `TabBar` acompanha, e ao soltar o painel assenta na aba mais próxima ou na do flick. Começo vertical é da rolagem. Ficam de fora: `data-no-tab-swipe`, áreas que rolam para o lado, `touch-action: none` (alças, sliders), campos de texto, 20 px das bordas e outro `TabPanel` dentro. Toque numa aba vizinha desliza; mais longe, ou com Reduce Motion, troca na hora. |
| Ícone da tab bar | a aba escolhida dá um pulinho (1 → 0,86 → 1, 240 ms) no `span` em volta do ícone, nunca no SVG; só na troca, nunca no primeiro paint; nada com Reduce Motion. |
| Menus, popovers, listas | abrem com `--ease-out-expo` (160 ms no mouse, 240 ms no toque, a partir do gatilho) e fecham mais rápido com `--ease-out-soft`. |
| Drill-down (lista → detalhe) | push lateral no celular (`.ui-push`, via `PageTransition`); instantâneo no desktop. |
| Sheet | sobe em 400 ms com `--ease-sheet`; sai em 260 ms (mais rápido depois de um arraste forte). Arrastar para baixo (alça, cabeçalho ou conteúdo já no topo) segue o dedo e fecha com distância ou flick (Base UI Drawer). Desktop: fade + escala 0,96 → 1 em 260 ms, sai em 150 ms, sem arraste. |
| Alerta | zoom de 1,05 → 1 em 240 ms, sem quique; sai com fade. |
| Galeria de imagens | cada imagem volta para a própria miniatura, com o recorte e o raio dela; a faixa rola sem animação por trás do visor e a miniatura fica escondida enquanto a imagem está fora. Toque: `motionTokens.zoomOut`; arrastar para baixo: segue o dedo e continua com a velocidade dele, sem quique. Sem miniatura na tela (e no app): encolhe para 0,92 e some onde está. Reduce Motion: só o fade. |
| Toast | entra em 300 ms, sai em 180 ms. |
| Pressão | só no toque, e só controles compactos encolhem (`press:`); linhas e cartões largos só realçam; com mouse muda só o realce. O realce de `:active` espera 100 ms (um toque para rolar não pisca), exceto em escolhas (`aria-pressed/checked/selected`, `data-on`), alças de arrastar, `.touch-none` e campos de digitação, que respondem na hora. |
| Disclosure | altura + esmaecimento e chevron girando com `motionTokens.disclose` (ease-out expo, 300 ms); fecha com `discloseOut` (200 ms). |
| ♥ ligado | o coração cresce até o tamanho final, sem passar dele, com anel e faíscas em ~500 ms. |
| Reduce Motion | sistema ou preferência do app (`html[data-reduce-motion]`): tudo vira dissolve. |
| Reduce Transparency | vidro vira `--bg-raised` opaco. |

## Anti-piscada

0. **Estado do clube em cache:** a lista de clubes (`club-provider`) e os ciclos de cada clube (`app-provider`)
   ficam em memória e em localStorage, por conta e por até 3 dias (`lib/account-cache.ts`); voltar de outra seção
   ao clube, ou abri-lo em outra aba, renderiza na hora enquanto a leitura nova chega. Sair da conta apaga os dois.
1. **SWR entre navegações:** os hooks de `packages/client` usam o TanStack Query (o cache sobrevive à
   navegação e vai para o sessionStorage por conta, conforme `PERSISTED_HEADS`); `placeholderData` mantém os
   dados da chave anterior enquanto a nova carrega.
2. **Estado explícito:** com dados, a tela os mostra (vazio via `isEmpty`, só após resposta); sem dados, erro
   com "Tentar de novo" ou esqueleto. `QueryState` aplica o padrão; vazio nunca aparece carregando.
3. **Skeleton com atraso:** nenhum loader nos primeiros 400 ms de uma espera, e o que aparece fica ≥ 300 ms
   (`LOADER_DELAY_MS`/`LOADER_MIN_MS` em `hooks/use-delayed-flag.ts`, padrões de `DelayedSkeleton` e
   `useDelayedFlag`); todo `.ui-skeleton` solto fica invisível nos primeiros 400 ms (espaço reservado).
   Nunca pintar um valor padrão, um vazio ou um "Nenhum…" antes de saber: segure o espaço do layout final.
   O toque nunca espera esses dados: a navegação, a aba ou o sheet mudam na hora e a espera acontece no
   destino (regra "Respond at the tap" em `docs/app-nativo.md`; no site, o `loading.tsx` de cada rota
   dinâmica é a própria página).
   Imagens já decodificadas aparecem no primeiro quadro; só as que chegam depois esmaecem
   (`lib/image-arrival.ts`, usado por `GameCover` e `Avatar`).
4. **Espaço reservado:** capas com `aspect-ratio`, listas com altura mínima, imagens com dimensões;
   `next/font` gera fallbacks com `size-adjust`; `scrollbar-gutter: stable`.
5. **Verificação:** screenshots 390×844 e 1440×900 (Clube Neon, Fogueira Cósmica, um tema claro), vídeo
   (`recordVideo`) com frames a 30 fps nas navegações e CLS por `PerformanceObserver` (meta < 0,02).

<details><summary>Superfície local do catálogo MVP</summary>

O ambiente `clube-do-jogo/mvp` usa somente o tema original e uma composição editorial: grade de
pôsteres, ficha com capa/sinopse/plataformas antes das ações e fontes/datas sob disclosure. Biblioteca
pessoal e escolha do clube possuem contextos e armazenamento independentes. Artes horizontais
preservam conteúdo e logo, com fundo desfocado; não são recortadas para simular uma capa vertical.
O player externo só é montado após ação explícita. Não há notas, membros ou estatísticas fictícias.

A referência visual consultada foi a
[ficha do Letterboxd](https://mobbin.com/screens/64fa6acf-3fc9-4593-a011-1fd3d5f33996).
Os limites deste modo local e sua relação com os fluxos normais estão em
[Catálogo local — MVP](catalog-local-mvp.md). Ele não redefine o shell de produção.

</details>

<details><summary>Convenções compartilhadas</summary>

- `GameCover` preserva a geometria do card e mostra artes horizontais inteiras
  (`contain`), com uma cópia decorativa ampliada, desfocada e escurecida atrás e
  vinheta discreta; o logo da arte principal nunca é recortado. Entradas com 2–5
  edições usam capas lado a lado, cortadas em diagonais e separadas por filetes.
  Retratos mantêm o enquadramento existente; imagens são lazy/async por padrão.
  Na ficha, ausência de trailer usa a capa inteira. Para retratos, uma duplicata decorativa
  ampliada com blur leve de 6 px e camada preta a 55% preenche as laterais, sem cortar a capa principal.
  O destaque reserva a proporção do vídeo e respeita a altura mobile; uma única capa não simula
  galeria. Artes horizontais continuam inteiras, sem substituição automática por screenshots.
- Formulários de conta/configuração usam largura máxima legível, labels persistentes e feedback
  de erro/sucesso. Ações pendentes bloqueiam envio duplicado.
- Cores de tema são decorativas; estados e permissões possuem texto explícito.
- Elementos originais substituem símbolos de franquias. IDs legados são aliases de migração.
- Referências locais: shell, telas de biblioteca e diálogos anteriores preservados no baseline
  `ac07edf`; inspeção no navegador da rota `/clubes`. A verificação visual ainda não equivale a
  uma auditoria completa de todos os temas e tamanhos.

</details>

<details><summary>Catalog Studio interno</summary>

- Interface operacional independente dos temas dos clubes: fundo neutro escuro, densidade de dados
  alta, acento verde-água e estados sempre acompanhados por texto.
- Sidebar fixa com scroll próprio; em telas estreitas vira cabeçalho de fluxo normal. Tabelas podem
  rolar horizontalmente sem alargar a página e controles preservam alvo mínimo de 38 px.
- A visão geral começa por cobertura/fila; detalhes mostram ficha e proveniência antes das ações.
  Aprovar/rejeitar só aparece depois de abrir a ficha, para reduzir decisões sem inspeção.
- A ficha editorial dá prioridade ao conteúdo do jogo: capa e descrição no início, dados agrupados por
  assunto e abas para ficha, mídia, fontes e JSON avançado. Mídia candidata usa geometria reservada,
  preview remoto autenticado e sempre mantém estado de direitos e link para a origem visíveis.
- Em desktop, conteúdo e decisão formam um workspace com inspector lateral; em telas estreitas, o
  contexto da decisão antecede a ficha e a mídia passa a uma coluna. A fila continua densa para
  comparação, sem transportar a composição de cards da ficha para tabelas operacionais.
- Labels persistentes, foco visível, skip link, `aria-live`, `aria-busy`, contraste e redução responsiva
  são requisitos. Cor nunca é o único indicador de estado.
- HTML/CSS/JS são servidos pelo aplicativo Node interno, sem dependência runtime nova e sem imagens,
  fontes remotas ou layout influenciado por conteúdo do catálogo.

</details>

<details><summary>Referências da revisão editorial</summary>

- [Circle — moderação](https://mobbin.com/screens/431f986a-ed6a-4356-b35c-feb4c02b5883):
  decisão aparece junto ao conteúdo inspecionado, não na listagem abstrata.
- [ClassDojo — revisão de mídia](https://mobbin.com/screens/8767e826-c7af-478c-a797-8a02b71f4006):
  mídia ocupa a área principal enquanto contexto e aprovação permanecem num inspector adjacente.
- [Reddit — fila de moderação](https://mobbin.com/screens/c20fd251-fbfe-471b-b3a4-c0175cf1ada4):
  a fila usa densidade e ações diretas, distinta da tela de detalhe.

As referências sustentam hierarquia e composição observadas nas imagens; não comprovam
responsividade, acessibilidade ou eficácia do fluxo do Clube do Jogo.

</details>
