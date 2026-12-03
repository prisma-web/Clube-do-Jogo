# Direção de produto — Fase 2

Documento de referência para a reconstrução de UX/UI. Ele define as decisões de produto, o modelo de
dados novo e as regras de qualidade que todas as telas seguem. A base visual é o Apple Human Interface
Guidelines (HIG), na mesma linha dos PWAs do ecossistema PPM (Time Tracker: `design-system.md` e
`motion.md`). Para a parte pessoal, a referência é o Letterboxd, filtrado pelas diretrizes da Apple.

## 1. Princípios

- **Conteúdo primeiro.** Capas, nomes e pessoas dominam a tela. Os controles ficam numa camada de
  navegação translúcida (tab bar, barras de título, sheets). Os cards de conteúdo são opacos, no estilo
  *inset grouped* do iOS.
- **Hierarquia por cor de texto**, não por peso: `label` → `label-2` → `label-3`. O semibold fica só para
  valores primários.
- **Alvos de toque ≥ 44 pt**, formas concêntricas e botões em cápsula.
- **Movimento por molas**, sem bounce por padrão; o dispensar é mais rápido que o apresentar. Na troca de
  aba o conteúdo muda **instantaneamente** e só o indicador se move. Com Reduce Motion, tudo vira
  dissolve.
- **Nada pisca, nada pula** (seção 7). É requisito, não refinamento.
- **Cada tema mantém sua identidade.** Os temas viram mapeamentos sobre os mesmos tokens semânticos: cor
  de acento, fundos, tinta dos rótulos, fonte de display e efeitos próprios. Clube Neon (o padrão) e
  Fogueira Cósmica podem mudar mais; os outros mudam só para caber nos tokens.

## 2. Navegação e multi-clube

O problema central: a pessoa pode estar em vários clubes e ainda ter uma vida pessoal de jogos.
Decisão: separar **"meu clube agora"** de **"eu"**.

| Aba (celular) | Conteúdo |
|---|---|
| **Clube** | Hub do clube atual: ciclo, votação, ranking, encontros, conversa e membros. O título é um *title menu*: o nome do clube com uma seta abre a lista de clubes. |
| **Explorar** | Catálogo e busca. Daqui o jogo vai para a biblioteca ou é sugerido ao clube. |
| **Diário** | Biblioteca pessoal estilo Letterboxd: registros, status, listas e favoritos. |
| **Atividade** | Central de notificações (do clube e menções) e atividade de quem você segue. Tem badge. |
| **Perfil** | Perfil público, conta, temas e configurações. |

- **Desktop (≥ 900 px):** barra lateral flutuante. No topo fica a seção "Clubes", com os clubes, badges
  de não lidos e "+". Abaixo vêm Explorar, Diário, Atividade e Perfil.
- **Trocar de clube não recarrega a página.** O seletor é uma sheet com os clubes (avatar, nome, badge,
  próximo encontro), "Criar clube" e "Entrar com código". O último clube usado é lembrado.
- **Rotas:** `/c/[slug]` passa a ser o hub (visão geral). As sub-rotas existentes continuam e ganham
  `/c/[slug]/encontros`, `/c/[slug]/encontros/[id]` e `/c/[slug]/conversa`. As rotas de topo antigas
  (`/ranking`, `/jogo-do-mes`) redirecionam para o clube atual.
- **O hub do clube** é uma pilha de cards:
  - jogo do ciclo, com o progresso dos membros;
  - próximo encontro, com RSVP em um toque;
  - votação aberta, mostrando quantos votos restam;
  - top 3 do ranking;
  - últimas mensagens da conversa.
  Cada card leva à tela completa.

## 3. Clubes e convites (estilo Discord)

- **Criar clube:** nome, avatar (letra e cor por padrão). Quem cria é o dono.
- **Gerenciar:** sheet de configurações com nome, limite de votos, duração do ciclo, fuso, se membros
  podem convidar. O tema é sempre o da pessoa, nunca do clube.
- **Convite** é um **link** (`/convite/<token>`) e/ou um **código** curto (8 caracteres sem
  ambiguidade, exibido como `K7QX-M2PA`).
  - Validade: 30 min, 1 h, 6 h, 12 h, 1 dia, 7 dias ou **nunca** (padrão: 7 dias).
  - Usos: 1, 5, 10, 25, 50, 100 ou **ilimitado**.
  - Os admins veem os convites ativos (quem criou, usos, validade) e podem revogá-los.
- **Página do convite:** prévia com nome e avatar do clube, número de membros, avatares de alguns
  membros e quem convidou, mais o botão "Entrar no clube". Sem conta, a pessoa se cadastra e volta para
  o convite.
- **"Entrar com código"** fica no seletor de clubes e em `/clubes`.
- **Banimento e desbanimento:** desbanir libera a pessoa, mas ela volta por um novo convite. É o mesmo
  modelo do Discord e evita uma volta silenciosa.

## 4. Encontros

O encontro tem duas fases: **planejamento** (sugestões) e **marcado** (decisão do admin).

1. **Criar.** Um admin cria o encontro. Membros podem criar uma *proposta*, que o admin aprova. Campos:
   título opcional ("Encontro de <jogo do ciclo>"), presencial ou online, observações.
2. **Sugestões.** Qualquer membro sugere **datas e horários** e **lugares** (nome e link de mapa
   opcional, ou link de chamada). Os outros marcam "posso" nas sugestões, como numa enquete.
3. **Decisão.** O admin escolhe a data e hora e o lugar, ou digita direto. O encontro vira **marcado**
   e todos são notificados. Mudanças posteriores de data, hora ou lugar notificam e mostram "alterado".
4. **RSVP:** Vou / Talvez / Não vou. Justificativa opcional para Vou, sugerida para Talvez e Não vou
   (até 280 caracteres). A lista de presença mostra cada pessoa e sua justificativa.
5. **Comentários** do encontro usam o mesmo componente de conversa da seção 5.
6. **Lembretes que escalam:**
   - Quem não respondeu é lembrado 7 dias, 3 dias e 1 dia antes.
   - Quem respondeu "Talvez" é lembrado 2 dias antes.
   - Quem vai é lembrado 3 horas antes.
   - Encontros cancelados avisam todos que responderam.
7. **Estados:** planejando, marcado, cancelado, realizado. Os realizados ficam no histórico do clube,
   ligados ao ciclo.

## 5. Conversa e notificações

- **Conversa no estilo WhatsApp/Instagram:**
  - mensagens com avatar, nome e horário relativo;
  - resposta citada ("respondendo a…") e reações;
  - campo de texto fixo embaixo, com chip de resposta;
  - mensagens novas aparecem sem pular a rolagem, e "Novas mensagens ↓" aparece quando a pessoa está
    lendo acima;
  - agrupamento de mensagens seguidas da mesma pessoa.
- **@menções:** digitar `@` abre o seletor de membros do clube. O servidor guarda `mentioned_user_ids`
  e valida que são membros ativos. A menção aparece destacada.
- **Preferência por conversa** (a do jogo do ciclo e a de cada encontro):
  - **Todas** as mensagens;
  - **Respostas e menções** (padrão);
  - **Só menções**;
  - **Silenciada**.
  Fica no menu "…" da conversa; o padrão do clube fica nas configurações do clube.
- **Canais:** in-app (central em Atividade, com badge) e push. **Sem e-mail.**
- **Tipos de notificação:**
  - encontro criado, marcado, alterado ou cancelado;
  - lembrete de RSVP e lembrete do encontro;
  - resposta, menção e mensagem nova (conforme a preferência);
  - novo ciclo iniciado;
  - convite aceito (para quem convidou);
  - os avisos já existentes (líder do ranking, "três jogos novos").
- Cada notificação in-app tem destino (deep link), fica marcada como lida ao abrir e há "Marcar todas
  como lidas". O push respeita as preferências e o silenciamento.

## 6. Diário pessoal (Letterboxd de jogos)

O que se aproveita do Letterboxd, filtrado pelo HIG (navegação simples, ações em sheets, nada escondido
em gestos):

- **Registrar** (o botão "+" do Diário e a ação na ficha do jogo):
  - data em que jogou (hoje por padrão);
  - status depois da sessão;
  - nota em meias estrelas (0,5–5);
  - curti (♥);
  - resenha opcional com marcação de spoiler;
  - plataforma;
  - "rejogando".
  Cada registro vira uma entrada no diário.
- **Status por jogo:** Quero jogar, Jogando, Pausado, Finalizado, 100%, Abandonado. O backlog atual vira
  "Quero jogar" e os concluídos viram "Finalizado". O progresso do jogo do ciclo continua existindo e
  alimenta o status.
- **Favoritos:** os quatro jogos de destaque no perfil, com ordem escolhida pela pessoa.
- **Listas:** título, descrição, ranqueada ou não, e visibilidade (pública, seguidores ou privada).
  Itens com nota curta. Listas públicas têm link compartilhável.
- **Seguir pessoas:** seguir é unilateral, como no Letterboxd. A atividade de quem você segue
  (registros, notas, resenhas, listas novas) aparece em Atividade → Amigos. Há sugestões de quem seguir
  a partir dos clubes em comum.
- **Perfil:** cabeçalho (avatar, nome, bio), 4 favoritos, estatísticas (jogos no ano, finalizados, nota
  média), diário recente, listas e um gráfico de distribuição de notas.
- **Privacidade:** visibilidade por registro e por lista. O perfil mostra a quem não é seguidor só o que
  é público.

## 7. Qualidade: estados de carregamento, piscadas e saltos

1. **Stale-while-revalidate entre navegações.** Voltar a uma tela já vista mostra os dados em cache na
   hora e atualiza em silêncio. Trocar de aba nunca volta para o skeleton.
2. **Skeleton só depois de 300 ms**; uma vez visível, fica pelo menos 400 ms. Respostas rápidas nunca
   mostram skeleton.
3. **O estado vazio só aparece com resposta confirmada.** "Carregando" e "vazio" são estados
   diferentes, e o vazio nunca aparece enquanto se carrega.
4. **Espaço reservado:** capas com proporção fixa, listas com altura mínima, imagens com
   `width/height`, fontes com fallback ajustado (`size-adjust`). O CLS de cada tela fica abaixo de 0,02.
5. **Hidratação sem salto:** o estado que só existe no cliente (tema, preferências locais) renderiza
   com um placeholder do mesmo tamanho.
6. **Atualizações otimistas** com reversão e toast "Desfazer" para ações reversíveis. Nunca recarregar
   a lista inteira por causa de uma mudança.
7. **Sem transição de página na troca de aba.** Na navegação em profundidade (lista → detalhe) há push
   lateral no celular e troca instantânea no desktop.

**Verificação visual obrigatória** para cada tela entregue:

- screenshots em 390×844 e 1440×900, nos temas Clube Neon e Fogueira Cósmica e em pelo menos um tema
  claro (Retro Tech ou Ilha Pacífica);
- **gravação em vídeo** (Playwright `recordVideo`) dos fluxos principais, com frames extraídos
  (`ffmpeg -vf fps=30`) em torno de cada navegação para achar piscadas;
- medição de CLS com `PerformanceObserver('layout-shift')`;
- conferência de contraste (WCAG AA no texto) e de tokens: nada de cores literais fora dos temas.

## 8. Pontos e regras

O sistema de pontos continua: Jogaria +1, Não jogaria −1, limite de "Jogaria" por ciclo. Meses
passados ficam navegáveis no ranking e no histórico do clube.

Sugestões de regra (opcionais por clube, desligadas por padrão):

- **Desempate** pelo jogo que atingiu a pontuação primeiro.
- **Carência:** o jogo vencedor fica fora da votação por 3 ciclos.
- **Bônus de presença:** quem foi ao encontro ganha +1 "Jogaria" extra no ciclo seguinte.

## 9. Modelo de dados novo (migrações aditivas `20261127*`)

| Tabela / mudança | Campos principais |
|---|---|
| `club_invites` (alterar) | `code_hash` único e opcional (código normalizado), `expires_at` aceita nulo (nunca), `max_uses` aceita nulo (ilimitado). RPCs `create_club_invite(club, expires_in, max_uses, with_code)` e `redeem_club_invite(token_or_code)`; `preview_club_invite`. |
| `club_meetings` | `club_id`, `cycle_id?`, `title`, `status` (`planning`, `scheduled`, `cancelled`, `done`), `mode` (`in_person`, `online`), `starts_at?`, `location_name?`, `location_url?`, `notes?`, `created_by`, `decided_by?`, `decided_at?`, `changed_at?` |
| `club_meeting_options` | `meeting_id`, `kind` (`time`, `place`), `starts_at?`, `location_name?`, `location_url?`, `proposed_by` |
| `club_meeting_option_votes` | (`option_id`, `user_id`) |
| `club_meeting_rsvps` | (`meeting_id`, `user_id`), `status` (`going`, `maybe`, `not_going`), `reason` ≤ 280, `updated_at` |
| `club_messages` | Conversa genérica: `club_id`, `thread_kind` (`cycle`, `meeting`), `thread_id`, `parent_id?`, `body` ≤ 4000, `mentioned_user_ids uuid[]`, `edited_at?`, `deleted_at?`. As mensagens de `club_comments` passam por backfill ou por uma view de compatibilidade. |
| `thread_notification_prefs` | (`user_id`, `club_id`, `thread_kind`, `thread_id`), `level` (`all`, `replies`, `mentions`, `muted`) |
| `user_notifications` | `user_id`, `club_id?`, `kind`, `payload jsonb`, `href`, `read_at?`, `created_at`. A criação vai por triggers e RPCs `SECURITY DEFINER`; o envio de push sai do `notification_outbox` existente. |
| `meeting_reminders` | Agenda dos lembretes, consumida pelo worker de push. |
| `game_logs` | `user_id`, `game_id`, `played_on`, `status_after?`, `rating` (1–10 = meias estrelas), `liked`, `review` ≤ 5000, `spoiler`, `platform?`, `replay`, `visibility` |
| `game_statuses` | (`user_id`, `game_id`), `status` (`want`, `playing`, `paused`, `finished`, `completed`, `abandoned`), `updated_at`. Backfill de `backlogs` e `completed_games`. |
| `favorite_games` (alterar) | `position` 1–4 |
| `game_lists`, `game_list_items` | lista: `owner`, `title`, `description`, `ranked`, `visibility`; item: `list_id`, `game_id`, `position`, `note` |
| `user_follows` | (`follower_id`, `followee_id`) |
| RPC `friend_activity(before, limit)` | feed paginado de registros e listas públicos ou para seguidores |

O RLS usa os helpers de nível de statement da fase 1 (`my_club_ids`, `readable_library_user_ids`). Os
erros seguem o padrão de código estável (P0001, `message` = chave, `hint` = texto em português).

## 10. Ordem de implementação

1. **Fundação visual:** tokens, primitivas de UI, movimento, temas, shell com tab bar e sidebar, seletor
   de clubes e o kit anti-piscada (cache e skeleton com atraso).
2. **Backend:** migrações, RLS, RPCs, testes SQL e tipos de domínio das seções 3–6 e 9.
3. **Telas de clube:** hub, convites, encontros, conversa e notificações.
4. **Diário:** registros, status, favoritos, listas, seguir, atividade e perfil.
5. **Revisão visual completa** por vídeo e screenshots, polimento e relatório.
