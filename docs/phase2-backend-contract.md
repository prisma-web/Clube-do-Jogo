# Contrato do backend — Fase 2

O que a UI chama para convites, encontros, conversa, notificações e diário. Migrações:
`supabase/migrations/20261127*`. Tipos e helpers puros: `@clube-do-jogo/domain` (`invites`,
`meetings`, `mentions`, `notifications`, `diary`, `stable-errors`). Testes: `tests/sql/phase2-*.test.ts`.

## Convenções

- **RPC:** `supabase.rpc(nome, { parâmetros nomeados })`. Os nomes abaixo são os reais.
- **Erros de regra:** `error.code === "P0001"`, `error.message` = chave estável, `error.hint` = texto em
  português pronto para exibir. `stableError(error)` (domain) devolve `{ key, text, kind }`.
- **Limites de texto:** CHECK nomeado (`code "23514"`, nome da constraint em `message`).
  `stableError` já traduz os da fase 2 (`LIMIT_MESSAGES`).
- **Permissão:** `code "42501"` — `Authentication required`, `Membership required` (não é membro
  ativo **ou** o item não existe) e `Action not permitted` (membro tentando ação de admin).
- **`rate_limited`** (P0001) existe em toda RPC de escrita. Baldes por conta e por minuto:
  `invite` 10, `meeting` 60, `message` 30, `diary` 60, `social` 30.
- **"Não encontrado" é `null`**, não erro: `preview_club_invite`, `redeem_club_invite`,
  `club_meeting_detail`.
- Leituras diretas de tabela passam por RLS: quem não pode ler recebe lista vazia.
- Pessoa em JSON ("card"): `{ id, name, avatar_url, avatar_crop }`.

## 1. Convites

Link (`/convite/<token>`, 43 caracteres) e/ou código de 8 caracteres Crockford (`K7QX-M2PA`). O token
e o código só existem na resposta de `create_club_invite`; o banco guarda os hashes.
Helpers: `parseInviteInput` (aceita link, token ou código colado), `maskInviteCodeInput`,
`formatInviteCode`, `INVITE_EXPIRY_OPTIONS`, `INVITE_USE_OPTIONS`.

| RPC | Parâmetros | Retorno |
|---|---|---|
| `create_club_invite` | `target_club`, `expires_in` (segundos; padrão 604800; `null` = nunca; 1800–2592000), `max_uses` (1–100; `null` = ilimitado, padrão), `with_code` (padrão `true`) | `{ id, token, path, code, code_display, expires_at, max_uses, uses, created_at }` |
| `preview_club_invite` | `token_or_code` | `{ club: { name, slug }, member_count, members: [{ name, avatar_url, avatar_crop }] (até 5), inviter, expires_at, membership, requires_email }` ou `null` |
| `redeem_club_invite` | `token_or_code` | `{ club_id, slug, name, joined, already_member }` ou `null` |
| `list_club_invites` | `target_club`, `include_inactive` (padrão `false`) | `[{ id, created_at, expires_at, max_uses, uses, has_code, email, revoked_at, status, invited_by: card }]` |
| `revoke_club_invite` | `target_invite` | `void` (admin/dono ou quem criou) |

- `preview_club_invite` funciona **sem sessão quando recebe um token** (página do convite antes do
  login). Com código exige sessão (`42501` sem ela) e conta no balde `invite`.
- `membership` na prévia: status de quem está logado no clube (`active`, `left`, `removed`, `banned` ou
  `null`). Com `active`, mostre "Abrir clube".
- `redeem_club_invite` é idempotente para quem já é membro (não consome uso). Quem saiu ou foi
  removido volta como `member`.
- Admin/dono lista todos os convites; membro comum lista só os que criou. `status`:
  `active | expired | exhausted | revoked`.
- Erros: `invite_revoked`, `invite_expired`, `invite_exhausted`, `invite_banned`,
  `invite_email_mismatch`, `invite_not_allowed` (clube com `member_invites = false`),
  `invite_invalid_options`, `invite_limit_reached` (50 ativos), `member_limit_reached` (`details` = limite).
- **Rotas antigas continuam funcionando** (`GET/POST /api/invites/[token]`, `accept_club_invite`,
  `POST /api/clubs/[id]/invites`), inclusive para convites novos, mas só entendem token e não
  devolvem avatares. A UI nova deve usar as RPCs acima.

## 2. Encontros

Estados: `proposed → planning → scheduled → done`; `cancelled` a partir dos três primeiros.
`proposed` é a proposta de um membro esperando um admin. Helpers: `meetingActions(meeting, actor)`
(ações aceitas agora), `meetingReminderSchedule`, `leadingMeetingOption`, `MEETING_STATUS_LABELS`,
`RSVP_LABELS`.

Leitura em uma chamada:

| RPC | Retorno |
|---|---|
| `club_meetings_overview(target_club, include_history = false)` | `[meeting + { label, counts: { going, maybe, not_going }, my_rsvp, option_count, my_vote_count }]`. Abertos primeiro (marcados por data, depois planejamento e propostas); com histórico, os 50 últimos realizados/cancelados. |
| `club_meeting_detail(target_meeting)` | `{ meeting (+label), my_role, options: [{ id, kind, starts_at, location_name, location_url, proposed_by, created_at, votes, voter_ids, mine }], rsvps: [{ user_id, status, reason, updated_at }], my_rsvp, counts: { going, maybe, not_going, pending, members }, members: [card + role] }` ou `null` |

`meeting` = linha de `club_meetings`: `id, club_id, cycle_id, title, status, mode (in_person|online),
starts_at, location_name, location_url, notes, created_by, decided_by, decided_at, changed_at,
cancelled_at, cancel_reason, completed_at, created_at, updated_at`. `label` = título ou
"Encontro de <jogo do ciclo>" (também disponível como coluna calculada: `select=*,label:meeting_label`).
"Alterado" = `status = scheduled` e `changed_at` preenchido.

Escrita (todas devolvem o encontro com `label`, salvo indicação):

| RPC | Quem | Notas |
|---|---|---|
| `create_club_meeting(target_club, meeting_title?, meeting_mode = 'in_person', meeting_notes?, meeting_starts_at?, place_name?, place_url?, target_cycle?)` | membro | Admin/dono: `planning`, ou `scheduled` se `meeting_starts_at` vier. Membro: `proposed`; data e lugar informados viram as primeiras sugestões. |
| `approve_club_meeting(target_meeting)` | admin | `proposed → planning` |
| `add_meeting_option(target_meeting, option_kind ('time'\|'place'), option_starts_at?, place_name?, place_url?)` | membro | Devolve a sugestão. Quem sugere já conta como "posso". Data repetida devolve a existente. |
| `remove_meeting_option(target_option)` | quem sugeriu ou admin | `void` |
| `set_meeting_option_vote(target_option, available = true)` | membro | Devolve `boolean` (estado novo). |
| `decide_club_meeting(target_meeting, time_option?, place_option?, meeting_starts_at?, place_name?, place_url?)` | admin | Escolhe sugestões e/ou digita direto. Vira `scheduled`. |
| `update_club_meeting(target_meeting, changes)` | admin (autor da proposta: `title/mode/notes` enquanto `proposed`) | `changes` = objeto com qualquer de `title, mode, notes, starts_at, location_name, location_url` (`null` limpa). Mudar data, lugar ou modo de um encontro marcado grava `changed_at` e notifica. |
| `cancel_club_meeting(target_meeting, reason?)` | admin (autor retira proposta pendente) | |
| `complete_club_meeting(target_meeting)` | admin | Só depois da data. |
| `set_meeting_rsvp(target_meeting, rsvp_status ('going'\|'maybe'\|'not_going'\|null), rsvp_reason?)` | membro | Só em `scheduled`. `null` limpa. Devolve a resposta ou `null`. |

- Erros: `meeting_invalid`, `meeting_invalid_state`, `meeting_time_required`, `meeting_time_past`,
  `meeting_not_scheduled`, `meeting_not_started`, `meeting_limit_reached` (20 abertos),
  `meeting_proposal_limit` (3 propostas pendentes), `meeting_option_limit` (20 por tipo).
- Limites nomeados: título 120, observações 2000, lugar 160, link `https://` até 500, motivo do
  cancelamento 280, justificativa do RSVP 280.
- Lembretes (automáticos): sem resposta 7, 3 e 1 dia antes; "talvez" 2 dias antes; "vou" 3 horas
  antes. Mudar a data recomeça a rodada. Cancelar avisa todo o clube na central e manda push só a
  quem tinha respondido ou participado da enquete.
- Toda ação de admin entra em `club_audit_events` (`meeting.create|approve|decide|update|cancel|done`).

## 3. Conversa

Um contrato para os dois tipos de conversa:

| `thread_kind` | `thread_id` | Onde fica |
|---|---|---|
| `cycle` | `club_cycles.id` | `club_comments` + `comment_reactions` (tabelas atuais, usadas pelo web e pelo app publicados) |
| `meeting` | `club_meetings.id` | `club_messages` + `club_message_reactions` |

| RPC | Retorno |
|---|---|
| `thread_messages(thread_kind, thread_id, before?, page_size = 50)` | `{ items: [mensagem] (mais novas primeiro), next_before, club_id, notification_level, notification_level_custom, club_default_level }` |
| `thread_message_items(target_kind, target_thread, target_ids, before?, page_size = 50)` | `mensagem[]` só com os ids pedidos (até 200); quem não aparece foi apagado ou é de alguém bloqueado. É o que o cliente lê quando um evento chega |
| `post_thread_message(thread_kind, thread_id, message_body, reply_to?, mentions = [])` | mensagem |
| `edit_thread_message(thread_kind, message_id, message_body, mentions = [])` | mensagem (só o autor) |
| `delete_thread_message(thread_kind, message_id)` | `void` (autor ou admin) |
| `set_thread_reaction(thread_kind, message_id, reaction, enabled = true)` | `boolean` |
| `set_thread_notification_level(thread_kind, thread_id, level)` | nível em vigor (`level = null` volta ao padrão do clube) |

Mensagem: `{ id, thread_kind, thread_id, club_id, user_id, parent_id, body, mentioned_user_ids,
created_at, edited_at, deleted_at, author: card, parent: { id, user_id, name, preview, deleted } | null,
reactions: [{ emoji, count, mine, user_ids }] }`.

- **Menções:** no corpo, `@[Nome](uuid)` (`mentionMarkup`, `insertMention`, `parseMentions`). O servidor
  mantém em `mentioned_user_ids` só membros ativos do clube (sem o autor, até 20), vindos do markup e
  de `mentions`. Destaque apenas ids presentes nessa lista (`parseMentions(body, mentioned_user_ids)`).
- **Diferença entre os tipos:** apagar em `cycle` remove a linha e as respostas (como hoje); em
  `meeting` é soft delete (`deleted_at`, `body` vazio, placeholder). Ciclo encerrado é só leitura
  (`cycle_closed`).
- **Nível de notificação:** `all | replies | mentions | muted`; padrão do clube em
  `club_settings.default_thread_level` (admin atualiza a tabela direto; padrão `replies`). O nível da
  conversa do ciclo é copiado para o ciclo seguinte.
- **Não chame mais `/api/push/comment`** na UI nova: o gatilho do banco já cria notificação e push
  conforme o nível de cada pessoa.
- Autores bloqueados (`user_blocks`) somem da leitura, como em `club_comments`.
- Erros: `message_invalid`, `message_parent_invalid`, `message_not_found`, `cycle_closed`,
  `reaction_limit_reached` (10 emojis diferentes por mensagem).
- Agrupamento de bolhas: `groupThreadMessages` (mesmo autor em até 5 minutos).

## 4. Notificações

Tabela `user_notifications` (RLS: só as próprias linhas; `UPDATE` permitido apenas em `read_at`):
`id, user_id, club_id, kind, actor_id, payload, href, read_at, created_at`.

- Lista: `from("user_notifications").select("*").order("created_at", { ascending: false })`.
- Marcar ao abrir: `update({ read_at }).eq("id", id)` ou `mark_notifications_read(ids)`;
  `mark_notifications_read()` sem argumento marca todas. Devolve quantas mudaram.
- Badges: `unread_notification_count()` → inteiro; `unread_notification_summary()` →
  `{ total, clubs: { <club_id>: n } }`.
- `href` é o destino dentro do app (`/c/<slug>/encontros/<id>`, `/c/<slug>/conversa`,
  `/c/<slug>/jogo-do-mes`, `/c/<slug>/membros`).
- Texto da linha: `notificationText(notification)`; agrupamento: `notificationGroup(kind)`.

| `kind` | Quem recebe | `payload` além de `club_name, club_slug, actor_name` |
|---|---|---|
| `meeting_proposed` | admins | `meeting_id, title, status, starts_at, mode, location_name` |
| `meeting_created`, `meeting_scheduled` | clube | idem |
| `meeting_changed` | clube | idem + `changed: ['time'\|'place'\|'mode'], previous_starts_at, previous_location_name` |
| `meeting_cancelled` | clube (proposta: só envolvidos) | idem + `reason, previous_status` |
| `meeting_rsvp_reminder`, `meeting_reminder` | a pessoa | idem + `reminder` |
| `message_mention`, `message_reply`, `message_new` | conforme o nível | `thread_kind, thread_id, message_id, parent_id, preview, title` (+ `meeting_id`) |
| `cycle_started` | clube | `cycle_id, month, game_id, game_title` |
| `invite_accepted` | quem convidou | `invite_id` |

Nunca notifica quem fez a ação nem quem bloqueou o autor. `ranking_leader` e `vote_threshold` estão
reservados para os avisos que hoje só existem como push.

## 5. Diário

Escrita direta nas tabelas (RLS garante "só as minhas"); `user_id`/`owner_id` têm `auth.uid()` como
padrão.

| Tabela | Colunas | Observações |
|---|---|---|
| `game_logs` | `id, user_id, game_id, played_on, status_after, rating (1–10 = meias estrelas), liked, review, spoiler, platform, replay, visibility, created_at, updated_at` | `visibility` padrão `private`: envie sempre a escolha (pré-seleção em `account_preferences.diary_visibility`, padrão `followers`). `status_after` da sessão mais recente atualiza `game_statuses`. |
| `game_statuses` | `user_id, game_id, status, created_at, updated_at` | Upsert com `onConflict: "user_id,game_id"`. `want` ⇄ backlog antigo; progresso do ciclo alimenta `playing`/`finished`. Leitura: dono e, se ele liberou a biblioteca, colegas de clube. |
| `game_lists` | `id, owner_id, title, description, ranked, visibility, created_at, updated_at` | |
| `game_list_items` | `list_id, game_id, position, note, added_at` | Insert sem `position` vai para o fim. Em upsert use `onConflict: "list_id,game_id"`. Ordem: `reorder_game_list`. |
| `favorite_games.position` | 1–500 ou `null` | Ordem no perfil; sem lugar, vem depois, do mais novo ao mais antigo. |
| `favorite_games.hidden` | `boolean` | Fora do perfil quando `true` e sem `position` (`isFavoriteHidden`). |
| `user_follows` | `follower_id, followee_id, created_at` | Leitura só das próprias relações. Escrita por RPC. |

Status: `want, playing, paused, finished, completed, abandoned` (`GAME_STATUS_LABELS`).
Visibilidade: `public` (qualquer pessoa logada), `followers`, `private`. Nota: `ratingToStars`,
`starsToRating`, `starParts`, `ratingDistribution`.

| RPC | Retorno |
|---|---|
| `arrange_favorite_games(shown_ids, hidden_ids)` | nada; grava a ordem e os escondidos de todos os favoritos |
| `set_favorite_games(game_ids)` (só clientes antigos) | `[{ game_id, position }]` (até 4, na ordem enviada; `[]` limpa) |
| `reorder_game_list(target_list, game_ids)` | `void` (todos os jogos da lista, na nova ordem) |
| `follow_user(target_user)` / `unfollow_user(target_user)` / `remove_follower(target_user)` | `boolean` |
| `friend_activity(before?, page_size = 20)` | `{ items, following_count, next_before }`; item `{ kind: 'log', id, created_at, user: card, game: { id, title, image_url, release_year }, log: {…} }` ou `{ kind: 'list', id, created_at, user: card, list: { id, title, description, ranked, visibility, item_count, covers: [{ game_id, title, image_url }] } }` |
| `follow_suggestions(max_results = 12)` | `[{ ...card, bio, shared_clubs, club_names, follows_me }]` |
| `profile_stats(target_user)` | `{ user_id, visible: false }` ou `{ visible: true, is_self, is_following, follows_me, followers, following, logs, games_logged, games_this_year, reviews, likes, average_rating (escala 1–10), rating_distribution: { "1".."10": n }, finished, lists }` |

- **Perfil visível** (`profiles`: `name, avatar_url, avatar_crop, bio`): colegas de clube (como antes),
  quem você segue, seus seguidores e autores com pelo menos um registro ou lista públicos.
  `profile_stats` conta só o que quem olha pode ver.
- Só dá para seguir um perfil já visível; bloquear (`user_blocks`) desfaz o seguir nos dois sentidos e
  esconde registros e listas entre as duas pessoas.
- Erros: `log_date_future`, `favorites_limit`, `game_not_found`, `list_limit_reached` (100),
  `list_item_limit_reached` (500), `list_reorder_mismatch`, `follow_invalid`, `follow_not_allowed`,
  `follow_limit_reached` (1000).
- Limites nomeados: resenha 5000, plataforma 80, título da lista 120, descrição 2000, nota do item 500.

## 6. Realtime

Publicadas em `supabase_realtime` (RLS aplicado a INSERT/UPDATE):

| Tela | Canal (`postgres_changes`) |
|---|---|
| Badge / Atividade | `user_notifications`, filtro `user_id=eq.<eu>` |
| Encontros do clube | `club_meetings`, filtro `club_id=eq.<clube>`. Toda RPC de sugestão, voto e RSVP atualiza `updated_at` do encontro: um UPDATE aqui = recarregar `club_meeting_detail` / `club_meetings_overview`. |
| Conversa do encontro | `club_messages` e `club_message_reactions`, filtro `club_id=eq.<clube>` (mensagens também por `thread_id=eq.<id>`) |
| Conversa do ciclo | `club_comments` e `comment_reactions`, como hoje |

`club_meeting_options`, `club_meeting_option_votes` e `club_meeting_rsvps` também estão publicadas,
mas o canal de `club_meetings` basta. Eventos DELETE trazem só a chave primária (id) e não passam por
filtro: trate como "recarregar". O diário não tem realtime.

## 7. Worker e push

`/api/push/worker` (cron, `Authorization: Bearer $CRON_SECRET`) agora, em ordem: transforma lembretes
vencidos em notificações (`claim_due_meeting_reminders`), envia os pushes por pessoa da outbox
(`claim_user_push_jobs` → web push + fila nativa → `complete_user_push_job`) e processa a fila nativa.
Sem VAPID nem Expo configurados, os lembretes ainda aparecem na central. O texto do push nunca traz
o conteúdo da mensagem.

## 8. Dados de revisão

`node infra/app-db/seed-review-data.mjs` (idempotente) cria no clube `catalogo-local`: encontros em
todos os estados com enquete, RSVPs e conversa; notificações lidas e não lidas; convites com código
(`K7QX-M2PA`, `D4T3-R0NN`) e um sem validade; e, para as oito contas, registros, status, favoritos
ordenados, listas e quem segue quem.
