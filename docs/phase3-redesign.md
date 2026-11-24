# Fase 3 — reimaginação: jogo é catálogo, clube é clube

Decidido em 24/11/2026 a partir da revisão do Paulo. Complementa `docs/product-direction.md` (fase 2) e
`docs/design-system.md`. Onde este documento contradiz a fase 2, vale este.

## Problemas que motivaram

1. **A ficha do jogo assumia um clube.** Votação do clube no topo, abas "Progresso" e "Anotações" do ciclo,
   tudo lido do clube ativo no seletor. Quem usa o app como catálogo (estilo Letterboxd) via ruído; quem tem
   vários clubes via só um.
2. **Dois sistemas de progresso e nota.** O antigo, por ciclo (`game_progress`: Não iniciado / Comecei /
   Finalizado, nota 0–10 em slider, "Nota detalhada" por critério), e o novo, pessoal (`game_statuses` +
   `game_logs`: status, registro com estrelas, ♥, resenha). A mesma pessoa preenchia duas vezes.
3. **Aninhamento demais no clube.** Clube → abas Início / Ciclo / Ranking → o Ciclo com abas Conversa /
   Progresso / Anotações. Três níveis para chegar a uma conversa; navegar exigia intenção o tempo todo.
4. **O ciclo perdeu o sabor.** O herói antigo do "Jogo do mês" (capa desfocada de fundo, selo dourado com
   coroa, capa grande, título enorme, tratamento próprio por tema) virou um cabeçalho discreto.
5. **Anotações como aba** perdem importância e ficam difíceis de usar.
6. **Voltar não devolve ao ponto exato** (rolagem, conteúdo carregado, diálogo aberto).
7. **Trailer preto** quando o player não abre (vídeo removido, rede bloqueada), sem saída.

## Princípios

- **O clube ativo só existe dentro da aba Clube.** Explorar, ficha do jogo, Diário, Anotações e Perfil nunca
  leem o clube selecionado. Relações com clubes aparecem como resumo de *todos* os clubes da pessoa, com
  link para a tela do clube.
- **O diário é a única entrada pessoal.** Status, nota, ♥, resenha e notas por critério se registram uma
  vez; o progresso de cada clube é uma projeção disso (gatilho no banco), não um segundo formulário.
- **Uma tela por intenção, sem abas dentro de abas.** Telas de clube são uma página rolável com seções;
  o que precisa de espaço vira página própria (push), não aba.
- **Voltar é contextual e exato:** mesma rolagem, mesmo conteúdo carregado, mesmo diálogo aberto.

## 1. Ficha do jogo (catálogo primeiro)

Ordem: pano de fundo → capa + título + fatos → ações pessoais → seu resumo → sinopse → galeria →
informações → personagens → nos seus clubes.

- **Pano de fundo** (nome da faixa larga do topo; "capa" continua sendo só a arte vertical):
  - com trailer: a miniatura do vídeo (`i.ytimg.com/vi/<id>/hqdefault.jpg`, que não depende do player)
    com o botão "▶ Trailer"; tocar abre o player no lugar;
  - sem trailer (ou miniatura que falhou): a capa **só desfocada**, cobrindo a faixa inteira. Nada de capa
    nítida repetida: a capa nítida já está logo abaixo;
  - o player tem saída: botão "Fechar trailer" e, se o YouTube não responder em ~6 s (nenhuma mensagem do
    iframe) ou avisar erro (`onError`), a faixa mostra "Não foi possível abrir o trailer" com "Abrir no
    YouTube ↗" e volta ao pano de fundo;
  - futuro (não agora): uma "arte de fundo" horizontal própria buscada pelo catálogo.
- **Ações pessoais:** Registrar (sheet do diário), Status (menu), ♥, Adicionar a uma lista.
- **Seu resumo** (só se houver algo): suas estrelas e a data do último registro ("Jogou em 12 nov ·
  ★★★★½" → abre o registro), status, e a linha "Anotações · 3" → página de anotações.
- **Sai da ficha:** o cartão "Na votação do clube", a aba "Progresso" (o slider 0–10, "Meu progresso",
  "Nota detalhada") e a aba "Anotações". Sem abas na ficha.
- **Nos seus clubes** (fim da página, some se vazio): uma linha por relação, com chevron, levando à tela
  do clube:
  - "Jogo do ciclo · <Clube> · nov 2026" → página daquele ciclo;
  - "Na votação · <Clube> · 3 jogariam" → votação do clube;
  - "Jogo de um ciclo passado · <Clube> · ago 2026" → página daquele ciclo.
  Votar continua sendo coisa da tela do clube.
- `/c/<slug>/jogos/<id>` passa a redirecionar para `/jogos/<id>`.

## 2. Registro e nota (substitui "Meu progresso")

- A nota pessoal é em estrelas com meia estrela (0,5–5; no banco 1–10, como `game_logs.rating`).
- **Notas por critério** (Gráficos, Gameplay, História, Música, Diversão) viram uma seção opcional e
  recolhida dentro do sheet "Registrar": cinco linhas de estrelas compactas, cada uma pode ficar vazia.
  A nota geral continua sendo a principal; o app pode sugerir a média dos critérios, sem impor.
  Guardadas em `game_logs.rating_details` (jsonb, coluna nova, migração aditiva).
- **Projeção para os clubes (gatilho):** ao mudar `game_statuses` ou inserir/editar um `game_logs` com
  nota, o banco atualiza `game_progress` das linhas de ciclos **ativos** em que aquele jogo é o jogo do
  ciclo de um clube da pessoa: `playing`/`paused` → `started`, `finished`/`completed` → `finished`,
  nota → `rating` (+ `rating_details`). Usa a mesma guarda `clube.sync_origin` dos gatilhos da fase 2,
  para não entrar em ciclo com `sync_status_from_library`. Assim snapshots, "1 finalizou · 5 jogando" e a lista
  de progresso do clube continuam funcionando sem mudança.

## 3. Anotações (página própria do jogo)

- Rota `/jogos/<id>/anotacoes`: diário de bordo pessoal daquele jogo (texto e imagens, como hoje), em tela
  cheia, com campo fixo embaixo. Entradas: "Anotações · N" na ficha, no herói do ciclo do clube e no
  registro do diário.
- **Marcadores de período:** quando uma anotação foi escrita enquanto o jogo era o jogo do ciclo de um
  clube da pessoa, a linha do tempo mostra um divisor "Durante o ciclo de <Clube> · nov 2026" (como as
  chamadas no CRM). Só sabor; anotação não pertence a clube.
- As anotações compartilhadas no fechamento do ciclo (`cycle_note_snapshots`) aparecem na página do ciclo
  passado do clube, não aqui.

## 4. Clube (uma página, sem abas)

A aba Clube vira **uma página rolável** do clube ativo. Sem o segmented Início / Ciclo / Ranking.

1. **Herói do ciclo** (o destaque do app, com o sabor antigo de volta): capa desfocada ocupando o cartão,
   selo com coroa "Jogo do ciclo · Novembro", capa grande, título grande, "faltam 6 dias", faixa de
   avatares dos membros com o estado de cada um (anel por status), e o seu botão de progresso (status +
   Registrar). Cada tema dá o seu acabamento ao herói (como o antigo `.game-month-*`).
2. **Próximo encontro** (como hoje).
3. **Conversa:** últimas mensagens e um campo "Escrever…" que abre a página da conversa.
4. **Votação do próximo jogo:** seus votos restantes, top 3, "Votar" → página Votação (ex-Ranking).
5. **Progresso do clube:** cada membro com status e nota, só leitura (vem do diário de cada um).
6. **Mais:** Ciclos anteriores, Membros, Convites, Ajustes do clube (lista com chevrons).

Páginas próprias (push, com URL): Conversa, Votação, Encontros, **Ciclos anteriores** (lista) e a página de
um ciclo (herói daquele ciclo, progresso final do clube, conversa arquivada, anotações compartilhadas).
`/c/<slug>/jogo-do-mes` deixa de ser a tela com abas: sem mês, vai para a página do clube; com mês, para a
página daquele ciclo.

## 5. Navegação

- **Rolagem restaurada** ao voltar/avançar em qualquer tela: posição salva por entrada do histórico
  (sessionStorage), restaurada quando o conteúdo tiver altura suficiente (para de tentar se a pessoa rolar).
- Listas paginadas (Explorar, diário) mantêm em cache as páginas já carregadas, para a restauração achar o
  conteúdo.
- Diálogos e sheets que vivem na URL (`?modal=`) reabrem ao voltar.
- O Voltar do celular fecha primeiro a camada do topo (menu, sheet, alerta, roda, galeria) e só depois navega;
  trocar de imagem ou de passo dentro de uma camada não cria passos de Voltar (design-system.md › Shell e
  navegação).
- O seletor de clube fica só no topo da aba Clube.

## 6. Perfil de outras pessoas (estilo Letterboxd)

- `/perfil/<id>`: fundo e vitrine exatamente como a pessoa montou (mesmo tom, intensidade, enquadramento e
  jogos), favoritos, números (seguidores e seguindo levam às listas de pessoas), **Jogando agora** (status da
  biblioteca quando o leitor pode vê-la; senão, o último registro visível de cada jogo), **Resenhas
  recentes**, diário recente, listas, notas e a biblioteca. Subpáginas: `/diario`, `/listas`,
  `/seguidores`, `/seguindo` (cada pessoa com Seguir). Tudo vem filtrado pelo banco.
- Seguidores/seguindo (`profile_follows`) nomeiam só quem o leitor já pode ver; os demais aparecem como
  "E mais N pessoas cujos perfis você não vê".
- **Ver como os outros veem**: o seu perfil no formato do perfil de outra pessoa, sem nada extra. A barra
  escolhe o visitante entre os quatro casos que as regras distinguem: Qualquer pessoa (padrão), Alguém do
  clube, Um seguidor, Seguidor do clube. Os números da prévia são os que esse visitante recebe.

## Fora deste passo

Explorar, Perfil e a barra superior ficam para depois desta rodada, com o mesmo princípio (catálogo
primeiro, menos aninhamento).
