# Roteiro de deploy para produção

Passo a passo para levar esta branch (`refactor/technical-sweep`, com a fase 1, a fase 2, o catálogo e
a `master` de 02/12/2026) para produção. Foi escrito para quem chega sem contexto, pessoa ou agente.
**Feito em 03/12/2026:** passos 1, 2, 4 e 5, com 71 versões registradas em produção, 6.856 fichas no
catálogo, 295 jogos ligados e 10 avatares copiados. Ficam pendentes os itens do painel do Supabase e os de
SMTP (passo 3), e os testes com conta do passo 6.

**Produção hoje:**
- Web: Vercel, `https://clubedojogo.prismasoft.net` e `https://clube-do-jogo-coral.vercel.app` (o mesmo
  projeto). Ao trocar de domínio, repita os itens marcados com 🌐.
- Ninguém do time entra no painel da Vercel. As variáveis são lidas e gravadas pela API, com um token do projeto
  guardado no gerenciador de senhas. O resto está no repositório: `vercel.json` monta `apps/web` a partir da raiz, e
  até o corte do `N4b` os segredos que faltam lá vêm do Vault do Supabase (passo 4).
- Banco e auth: um projeto Supabase **com dados reais**. Leia `AGENTS.md` (Production data safety)
  antes de tudo.

## 0. Pré-requisitos

- [ ] Acesso ao painel do Supabase (dono ou admin) e um `SUPABASE_ACCESS_TOKEN` para o CLI.
- [ ] Acesso ao projeto na Vercel.
- [ ] A branch homologada localmente:
  - `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:api`,
    `npm run test:mobile`, `npm run build`;
  - os testes SQL de `tests/sql/` contra o stack local e o ensaio das migrações (passo 2).
- [ ] Um serviço de e-mail transacional escolhido. Recomendado: **Resend**. É preciso criar a conta,
  verificar o domínio de envio e gerar as credenciais SMTP.

## 1. Backup (obrigatório antes de qualquer migração)

- [ ] Confira no painel (**Database → Backups**) que existe um backup diário recente. Se o plano
      permitir, ligue o PITR.
- [ ] Faça um dump próprio e guarde-o fora do repositório (com permissão 600: tem os dados das
      pessoas). Não precisa da senha do banco: com `SUPABASE_ACCESS_TOKEN`, o CLI cria um papel de
      login temporário. Testado em 25/11/2026 (esquema, dados com `auth.users`, papéis; 4 MB):
      `supabase db dump --linked -f prod-schema.sql`,
      `supabase db dump --linked --data-only --use-copy -f prod-data.sql`,
      `supabase db dump --linked --role-only -f prod-roles.sql`.
      O repositório não fica vinculado ao projeto: use `--workdir` numa pasta que tenha só
      `supabase/.temp/project-ref`.
- [ ] Restaure o dump num banco **local isolado** e confira as contagens: `profiles`, `votes` (e quantos
      com `choice = 'neutral'`), `club_comments`, `game_progress`, `games`, `favorite_games`,
      `push_subscriptions`, `goty_bolao_votes`, `goty_bolao_submissions`, `goty_personal_picks`. Um backup
      que nunca foi restaurado não conta.
      Feito em 25/11/2026 com o dump do mesmo dia, num container descartável
      `public.ecr.aws/supabase/postgres:17.6.1.156` (porta só em 127.0.0.1, nunca o banco de
      desenvolvimento). Como restaurar:
  - os schemas `auth` e `storage` não vêm no dump de esquema (são do Supabase). Recrie-os antes com
    `pg_dump -s -n auth -n storage` de um stack Supabase recente: `drop schema auth cascade; drop
    schema storage cascade;`, depois esse dump, depois `roles.sql`, `schema.sql` e `data.sql`;
  - o gatilho `on_auth_user_created` (em `auth.users`, chama `public.handle_new_user()`) também fica de
    fora: recrie-o como em `infra/app-db/legacy/schema.sql` se a cópia for receber cadastros;
  - resultado: as 37 tabelas com dados batem linha a linha, exceto `auth.refresh_tokens` (692) e
    `auth.one_time_tokens` (1), cujas colunas mudaram entre a versão do Auth de produção e a local. São
    sessões: numa restauração real as pessoas só precisariam entrar de novo. Num projeto Supabase novo,
    com o Auth na mesma versão, elas entram também.
- [ ] Anote as contagens de produção, para comparar depois. Em 25/11/2026: 15 perfis, 1.839 votos (11
      neutros), 32 comentários de clube, 17 anotações, 3.374 jogos (297 referenciados), GOTY com 155
      indicados, 121 votos de bolão, 3 envios e 19 escolhas pessoais.

## 2. Migrações: o merge aplica

Ninguém roda `supabase db push` nem `migration repair`. No merge na `master`,
`.github/workflows/db-migrations.yml` (ambiente `Production`, segredo `NEON_DB_URL`) roda
`scripts/apply-migrations.sh apply` no Neon `clube-app`: cada arquivo de `supabase/migrations/` que
`app_migrations.history` não registra, em ordem de nome, um por transação. Na mesma transação entram a reescrita de
`infra/neon-app/rewrite.pl`, o `002`, o `003`, o `004` e a linha do histórico. No PR, o mesmo workflow roda o portão
(`scripts/migrations-gate.mjs`), aplica os arquivos novos num Postgres descartável com o formato do Neon e, com
`NEON_DB_READONLY_URL`, mostra o plano contra produção sem escrever.

### Ligar o workflow no Neon (uma vez)

O `clube-app` recebeu em 15/12/2026 o schema até `20261214050100`. As quatro migrações seguintes
(`20261215120000`, `20261221120000`, `20261221130000` e `20261222120000`) podem ou não ter sido aplicadas à mão. Elas
são idempotentes, então o workflow aplica as quatro de novo. O ensaio num Neon descartável, com e sem elas, terminou
com as mesmas funções e permissões.

- [ ] Este workflow já está na `master`. Antes disso não o ligue: a versão anterior aplica no Supabase.
- [ ] Apague o segredo `SUPABASE_DB_URL` do ambiente `Production`: nada mais o lê.
- [ ] Backup do dia: rode o workflow de backup e confirme o arquivo.
- [ ] Segredo `NEON_DB_URL` no ambiente `Production`: conexão do `neondb_owner` com o banco `neondb` do `clube-app`,
      host direto, sem `-pooler`: `gh secret set NEON_DB_URL --env Production` lê o valor sem mostrá-lo.
- [ ] Opcional: segredo `NEON_API_KEY` (chave restrita ao projeto) no ambiente `Production` e variables
      `NEON_PROJECT_ID` e `NEON_BRANCH_ID`. Com eles o workflow atualiza o cache de schema da Data API. Sem eles, ele
      avisa, e alguém clica em **Refresh schema cache** na página Data API do console do Neon.
- [ ] Opcional: segredo do repositório `NEON_DB_READONLY_URL`, de um papel só de leitura com `pg_read_all_data`, para o PR
      mostrar o plano contra produção.
- [ ] `gh workflow enable db-migrations.yml`.
- [ ] `gh workflow run db-migrations.yml -f baseline_through=20261214050100`. Só cria o histórico. O resumo deve dizer
      103 versões; se disser outro número, pare antes do passo seguinte. Ele também mostra
      o endpoint: confira que é o mesmo `ep-…` de `NEXT_PUBLIC_NEON_DATA_API_URL` antes de seguir.
- [ ] `gh workflow run db-migrations.yml`. Aplica as quatro acima. A tabela do resumo deve mostrar as mesmas contagens antes e depois.

### Histórico do Supabase, até o corte de 15/12/2026

**Histórico em 02/12/2026.** Produção registra dez versões: `20260801150000`, `20260829160000`,
`20260829164500`, `20260910143000`, `20261027090000`, `20261123120000`, `20261123180000`,
`20261123200000`, `20261128120000` e `20261129120000`. Esses arquivos são histórico: ficam idênticos aos
da `master`, nunca editados. Os arquivos legados aplicados à mão antes disso estão em
`infra/app-db/legacy/`.

**Pendentes desta branch: 60 arquivos**, todos posteriores a `20261123200000`. Os de nome anterior a
`20261129120000` (última versão registrada) estão em `LATE_MIGRATIONS` (`MULTI_CLUB_RELEASE` no portão):
sem isso o portão os recusaria por serem mais antigos que o histórico. 25 trazem
`-- ci: destructive-approved <motivo>`, revisados um a um: são `DROP`/recriação de funções, políticas,
chaves e restrições, `REVOKE`, publicação no realtime e o backfill do clube legado
(`UPDATE … WHERE club_id IS NULL`). Nenhum apaga dados de pessoas. O que cada grupo faz:

  - `20261124*`: base multi-clube, endurecimento, notificações e catálogo. O backfill de `cycle_id`
    (`20261124090000`) desliga, só durante os seus `UPDATE`, os gatilhos de membro
    (`enforce_club_vote`, `guard_club_comment`, `reaction_scope`); antes da correção ele falhava com
    "Membership required" em qualquer banco com votos;
  - `20261125*`: identidade de títulos e push por clube;
  - `20261126*`: desempenho de RLS, `api_gate`, limites de payload, privacidade de perfil, ranking em
    RPC e desbanimento;
  - `20261127*` (fase 2): convites com código, encontros, conversa, notificações in-app, diário,
    listas e seguidores.
  - `20261128*` (fase 3): notas por critério no registro (`game_logs.rating_details`), projeção do
    diário no progresso do clube (gatilhos) e `game_club_relations`.
  - `20261129010000_phase4_club_pictures.sql` (fase 4): `club_settings.art` e
    `picture_updated_at`, tabela `club_pictures` (foto do clube como data URL, escrita só por
    `set_club_picture`) e `my_club_cards()` para a tela Clubes. Aditiva, sem backfill. **Aplique antes
    de publicar o web desta fase:** a lista de clubes lê `club_settings(art, picture_updated_at)` e falha
    inteira sem essas colunas.
  - `20261129030000_phase4_profile_showcase.sql` (fase 4): até cinco favoritos de destaque (a faixa de
    `favorite_games.position` só se amplia para 1–5; `set_favorite_games` aceita cinco) e as colunas
    `profiles.backdrop_game_ids`, `backdrop_tone` e `backdrop_framing` (vitrine do perfil), com
    `GRANT SELECT/UPDATE` dessas colunas a `authenticated`. Aditiva, sem backfill. Sem ela o perfil
    abre normalmente com o fundo padrão (as colunas são lidas à parte), mas salvar a vitrine ou um
    quinto favorito falha: aplique antes de publicar o web.
  - `20261129040000_phase4_backdrop_intensity.sql` (fase 4): `profiles.backdrop_intensity` (0–100,
    nula = padrão do app) com `GRANT SELECT/UPDATE` a `authenticated`. Aditiva, sem backfill. Sem ela
    o perfil e a vitrine continuam funcionando (a leitura ignora a coluna), mas salvar a vitrine falha:
    aplique junto com a anterior.
  - `20261129050000_phase4_club_cards_cycle_start.sql` (fase 4): `my_club_cards()` e
    `game_club_relations()` passam a devolver também `started_at`/`ends_at` do ciclo, para nomeá-lo pela
    duração ("Jogo de novembro", "Jogo da semana", "Jogo da vez"). Só `CREATE OR REPLACE` das mesmas
    funções, com os mesmos grants. Sem ela os ciclos aparecem como mensais ("Jogo de <mês>").
  - `20261130030000_profile_audience.sql`: perfil visto pelos outros. Só funções novas, sem mudar
    política nem dados: `audience_sees_diary`, `profile_preview_access`, `profile_preview_logs`,
    `profile_preview_lists` e `profile_preview_stats` (o "Ver como os outros veem" pede ao servidor só
    as próprias linhas, filtradas pela regra do RLS para a audiência escolhida) e `profile_follows`
    (seguidores/seguindo de um perfil, nomeando só quem o leitor pode ver). Sem ela o perfil abre
    normalmente, mas a prévia de visitante e as páginas de seguidores mostram erro: aplique antes de
    publicar o web.
  - `20261130050000_club_custom_games.sql`: **jogos personalizados do clube**
    (`docs/custom-games.md`). Colunas anuláveis em `games` (`custom_club_id`, `created_by`,
    `merged_into`, `merged_at`), duas `CHECK` que todas as linhas atuais já cumprem (todas são do
    catálogo), índices parciais, gatilhos novos (`guard_custom_game_reference` em toda tabela com FK
    para `games`, `protect_custom_game` em `games`), políticas **restritivas** novas `custom_game_scope`
    (em `games` e nas tabelas pessoais: nada que era visível some, porque ainda não existe jogo
    personalizado) e as funções `create/update/delete_custom_game`, `custom_game_suggestions` e
    `merge_custom_game` (as duas últimas só para o service role). Nenhum dado alterado. **Aplique antes
    de publicar o web desta versão:** o diário lê `games.custom_club_id` e falha sem a coluna, e
    `20261130060000` depende dela. Confira depois: `select count(*) from games where custom_club_id is
    not null` é 0 e `select count(*) from pg_trigger where tgname = 'guard_custom_game_reference'` é o
    número de tabelas com FK para `games` (20 hoje, contando `goty_nominees` e `goty_personal_picks`).
  - `20261130060000_public_profiles.sql`: **perfis públicos** (decisão de produto de 24/11/2026). Só
    políticas e grants novos e funções substituídas; nenhum dado alterado. **O que passa a ficar visível
    em produção:**
    - `profiles`: nome, avatar, recorte do avatar, bio e data de criação de **toda conta**, para
      qualquer pessoa (logada ou não) que tenha o id da conta, via `public_profile(id)`. Hoje só
      membros de um clube em comum veem. A tabela continua fechada (sem política para `anon` nem
      leitura ampla), então as contas não podem ser listadas; e-mail e cargos continuam privados.
    - `games`: jogos do catálogo (`custom_club_id IS NULL`) legíveis sem login, só colunas de
      catálogo (não `winner_month`). Jogos personalizados de clube continuam só para membros.
    - `favorite_games`: só as linhas com `position` (destaques) ou escolhidas para o fundo. Posições e
      fundo são da fase 2/4 (ainda não em produção), então nenhum favorito existente fica visível;
      favoritos comuns seguem a regra da biblioteca.
    - `game_logs`, `game_lists`, `game_list_items`, `user_follows` e `profiles.backdrop_*` são novos
      (fase 2/4): registros e listas públicos (e os itens de listas públicas) ficam legíveis sem login;
      seguidores/seguindo são públicos (`profile_follows`).
    - Sem mudança: biblioteca (`backlogs`, `game_progress`, `completed_games`, `user_platforms`,
      `game_statuses`), todas as tabelas de clube, `user_roles`, `account_preferences`, e-mail.
    Também: `can_view_profile` vira "a conta existe" (qualquer um pode seguir quem não bloqueou),
    `profile_stats`/`follow_counts`/`profile_follows` aceitam chamada sem login, e a prévia de
    visitante perde a dimensão de clube (`profile_preview_*` com um argumento; as versões de dois
    argumentos de `20261130030000` são removidas, nunca foram usadas em produção). Confira depois:
    `select policyname from pg_policies where policyname in ('favorites_read_profile',
    'logs_read_anon', 'lists_read_anon', 'list_items_read_anon', 'games_read_catalog_anon')` devolve as
    cinco. Aplique antes de publicar o web desta versão.
  - `20261130070000_anonymous_catalog_limits.sql`: **limite do catálogo sem conta.** Tabela nova
    `anonymous_request_limits` (RLS ligado, sem política nem grant) e a função
    `consume_anonymous_request_limit(client_key, bucket_name)`, executável **só pelo service role**. O proxy
    do web a chama, com `SUPABASE_SERVICE_ROLE_KEY`, para cada leitura do catálogo sem conta (Explorar, busca,
    ficha do jogo): 60 por minuto por endereço (IPv4 ou rede /64 IPv6, guardado como HMAC-SHA256 com o
    service role key como chave, nunca o IP) e 1200 por minuto para todos sem conta juntos. Aditiva, nenhum
    dado alterado. Sem ela (ou sem `SUPABASE_SERVICE_ROLE_KEY` no ambiente), o catálogo sem conta responde
    503 e quem tem conta não é afetado: aplique antes de publicar o web. Confira depois:
    `select has_function_privilege('anon', 'public.consume_anonymous_request_limit(text, text)', 'execute')`
    é `false`, e um `GET /api/discover?source=popular` sem cookie responde 200. Rotacionar o service role
    key só zera os contadores. Os limites ficam no corpo da função (mudar = nova migração).
  - `20261130080000_goty_neutral_multi_club.sql`: **GOTY e Neutro com clubes** (`docs/goty.md`).
    `goty_events.club_id` (NOT NULL), preenchido com o clube legado: o GOTY 2026 passa a ser só dos
    membros ativos dele (hoje qualquer conta logada lê tudo). Políticas das sete tabelas `goty_*`
    trocadas (mesmos nomes), apuração por `is_admin` ou dono/admin do clube, grants explícitos,
    `session_assurance`, gatilho que barra jogo personalizado no GOTY. `club_ranking` devolve os
    neutros e `freeze_scoped_cycle` grava `neutral_count`/`neutral_user_ids` e o placar legado sem os
    neutros. Nenhum voto, palpite ou escolha alterado. Aplique antes de publicar o web desta versão
    (a tela do GOTY lê `goty_events.club_id`).
  - `20261130090000_club_picture_files.sql`: **foto do clube como arquivo** no bucket de mídia (R2).
    Coluna anulável `club_pictures.image_url`; `image_data_url` deixa de ser `NOT NULL`; duas `CHECK`
    que as linhas atuais já cumprem (`club_pictures_one_image`: exatamente uma das duas;
    `club_pictures_image_url_valid`: https e a chave `clubs/<id do clube>/<sha256>.<ext>` do próprio
    clube); função nova `set_club_picture_url` e `set_club_picture` substituída (mesma assinatura, também
    limpa `image_url`). Nenhum dado alterado. Aplique antes de publicar o web desta versão: a foto do
    clube é lida com `image_url` e, sem a coluna, os clubes mostram a arte no lugar da foto.
  - `20261202120000_align_api_privileges.sql`: alinha os privilégios da API de produção aos do
    esquema testado (`REVOKE EXECUTE` de `PUBLIC`/`anon` nas funções públicas, regrant a
    `authenticated` e `service_role`). Nenhum dado alterado.
  - `20261202130000_anonymous_profile_stats.sql`: `profile_stats` responde também sem login (perfil
    público). Só `CREATE OR REPLACE`; nenhum dado alterado.
  - `20261202140000_thread_spoilers.sql`: mensagens com spoiler nas conversas (`club_messages.spoiler`
    e `spoiler_hint`); recria `post_thread_message` e `edit_thread_message` com dois argumentos a mais
    (a versão antiga é removida na mesma transação).
  - `20261203020000_server_secret.sql`: função `server_secret(nome)`, executável só pelo service role, que
    lê `web_catalog_database_url` e `web_cron_secret` do Vault. Nenhum dado alterado.

Onde uma descrição acima diz "aplique antes de publicar o web", vale a janela do deploy (fim desta
seção): as duas coisas saem juntas no merge.

Passos:

- [ ] No PR, confira o job **Database migrations**: portão verde, aplicação no descartável verde e,
      se houver `SUPABASE_DB_READONLY_URL`, o plano lista os 60 arquivos e nenhum outro.
- [ ] Ensaie com o dump do passo 1: restaure-o num container descartável (porta só em 127.0.0.1),
      recrie `supabase_migrations.schema_migrations` com as versões de produção (o dump não traz esse
      schema) e rode `SUPABASE_DB_URL=<cópia> scripts/apply-migrations.sh apply`, depois os testes de
      `tests/sql/` com `LOCAL_DB_URL=<cópia>`. **Ensaiado em 02/12/2026** com o dump do mesmo dia: os 58
      aplicaram sem erro, a segunda execução respondeu "Nada pendente; produção registra 68 versões", as
      conferências abaixo bateram e os testes SQL passaram (120, 2 pulados por falta de dados de revisão).
      Nenhuma tabela existente perdeu linha (15 perfis, 1.882 votos com 15 neutros, 33 comentários,
      107 progressos, 3.446 jogos, 181 votos de bolão, 155 indicados); novas: 1 clube, 15 membros,
      5 ciclos, 210 status do diário.
- [ ] Faça o backup do passo 1 **no dia, logo antes do merge**. O CI não faz dump.
- [ ] Depois do merge, acompanhe o job `apply` e guarde o artefato `db-migrations-*` (plano e saída).
      Se ele falhar, o arquivo que falhou foi desfeito (transação) e os anteriores ficam registrados:
      corrija num PR novo; não aplique nada à mão.
- [ ] Verifique (SQL editor, só leitura):
  - `select count(*) from supabase_migrations.schema_migrations` é 70;
  - as contagens do passo 1 continuam iguais ou maiores;
  - `select count(*) from club_memberships where club_id = '00000000-0000-4000-8000-000000000001'`
    é igual ao número de perfis ativos.
  - O GOTY continua inteiro e é do clube legado: `select club_id from goty_events` é
    `00000000-0000-4000-8000-000000000001`; as contagens `goty_*` do passo 1 são as mesmas; e todo
    participante é membro: `select count(*) from (select user_id from goty_bolao_votes union select
    user_id from goty_bolao_submissions union select user_id from goty_personal_picks) p where not exists
    (select 1 from club_memberships m where m.user_id = p.user_id and m.club_id =
    '00000000-0000-4000-8000-000000000001' and m.status = 'active')` é 0. Se não for, entenda antes de
    abrir o app: essa pessoa perderia o acesso aos próprios palpites.
  - Os votos neutros continuam: a contagem de `choice = 'neutral'` do passo 1 é a mesma.
  - O backfill do diário bateu. `game_statuses` deve ter uma linha por par (pessoa, jogo) vindo de
    `backlogs` (`want`), `completed_games` e `game_progress`, exceto o progresso `not_started`, que não
    vira status (no ensaio de 02/12: 210 = 212 pares menos 2 `not_started`).
  - Existe um schema `private` (helpers internos como `blocked_pair_ids`). Ele **não** deve entrar
    em "Exposed schemas" da API (Project Settings → API).

**Janela do deploy.** O merge dispara ao mesmo tempo as migrações e o build da Vercel, sem ordem fixa;
por 1–3 minutos um lado roda sem o outro. Código antigo com esquema novo: votar, comentar e o push por
clube falham (as RPCs sem clube são removidas e `club_id` passa a ser obrigatório); o resto só lê.
Código novo com esquema antigo: as telas de clube não abrem (faltam `clubs`, `club_memberships`,
`club_settings`). Ambos se resolvem sozinhos quando o outro lado termina. Para encurtar, faça o merge
com pouca gente usando e avise antes no grupo.

### Versão 2.6: registros (`20261205010000_registros.sql`)

A migração cria um registro privado e sem data para cada status sem registro. Ela não apaga linhas, mas
altera `game_logs`.

- [ ] Antes do merge, faça o backup do passo 1 e guarde o resultado de
      `psql "$SUPABASE_DB_URL" -f infra/app-db/verify-registros.sql`.
- [ ] Depois que a migração terminar, rode o mesmo arquivo e compare. As linhas "same before and after"
      ficam iguais (salvo o que as pessoas fizeram nesse intervalo) e as linhas "0 after" ficam em zero. O
      valor de "registros created by the migration" é quantos foram criados.
- [ ] Este arquivo precisa chegar à `master` antes de qualquer migração de data posterior, ou junto com ela:
      o portão recusa um arquivo mais antigo que o histórico.

### Em alta diário (`20261210150000_trending_daily.sql`)

Só acrescenta: uma tabela em `private`, duas funções para o serviço e a leitura de "Em alta" passa a ser a lista
salva. Não altera dados, então não pede backup além do passo 1 de sempre.

- [ ] Até a primeira atualização a lista salva está vazia e o Explorar esconde "Em alta". Logo depois do deploy,
      rode o workflow **Em alta** (`.github/workflows/trending.yml`) à mão: GitHub → Actions → Em alta → Run
      workflow, na `master`. Ele deve terminar com `HTTP 200`. Depois ele roda sozinho todo dia às 07:00 UTC
      (04:00 de Brasília). "Em alta" só aparece com pelo menos 4 jogos que 3 ou mais pessoas mostram no perfil
      (registros públicos ou para seguidores, favoritos visíveis, listas não privadas, contas com 7 dias ou mais e
      perfil não trancado; nada privado conta); com a base pequena de hoje é normal a seção ficar escondida. Se o workflow parar, a lista some do Explorar
      depois de 3 dias e o workflow falha (sem `CRON_SECRET` ele também falha).

### Imagens de anotação em chaves (`20261214020000_note_image_keys.sql` e `20261214020100_validate_note_image_keys.sql`)

Só acrescenta: a coluna `image_key` em `game_notes` e `cycle_note_snapshots`, com regras de formato e dono; a
regra "texto ou imagem" passa a aceitar a chave; o fechamento de ciclo copia a chave e só copia a data URL das notas
antigas. Nenhuma linha muda. As regras entram `NOT VALID` (sem varrer a tabela sob o bloqueio exclusivo) e o
segundo arquivo as valida numa transação própria, com leituras e escritas seguindo durante a varredura. O código
de antes ignora a coluna e o novo funciona sem ela (só não envia para o R2).

- [ ] Backup do passo 1 de sempre antes do merge.
- [ ] Estes arquivos chegam à `master` depois de `20261213120000` e `20261213121000` (PRs #100 e #103), ou o
      portão recusa a data mais antiga.
- [ ] Ligue o bucket privado das anotações (passo 4, "R2 privado", parte B) **só depois** que a migração estiver
      registrada **e** os membros ativos tiverem atualizado o app para além da 3.8.1. O backup diário (parte A)
      não depende de nenhum dos dois.

### Contagens de votos e Explorar em cache (`20261214030000_vote_tallies_cast_vote.sql`, `20261214030100_explore_cache.sql`)

Só acrescentam: duas tabelas em `private` (contagens por jogo e cache do Explorar), um gatilho em `votes` e as
funções `cast_vote`, `club_ranking`, `explore_home` e `explore_friends` (mesmas assinaturas). A primeira preenche
as contagens a partir dos votos existentes na mesma transação. Não apagam nada; o passo 1 de sempre basta.

- [ ] Depois do merge, confira que as contagens batem com os votos (deve voltar zero linhas):
      `select t.club_id, t.vote_month, t.game_id from private.club_vote_tallies t full join (select club_id, vote_month, game_id, count(*) filter (where choice='would_play') y, count(*) filter (where choice='neutral') n, count(*) filter (where choice='would_not_play') x from votes group by 1,2,3) v using (club_id, vote_month, game_id) where coalesce(t.would_play,0) <> coalesce(v.y,0) or coalesce(t.neutral,0) <> coalesce(v.n,0) or coalesce(t.would_not_play,0) <> coalesce(v.x,0);`
- [ ] O Explorar (Início) e o feed de amigos passam a mudar no máximo a cada 5 minutos; é esperado.

### Desfazer guardado no servidor (`20261222120000_server_side_registro_undo.sql`)

Só acrescenta: a tabela `private.registro_undos` e novas versões de `private.game_answer` e `undo_registro` (mesmas
assinaturas). O botão Desfazer passa a receber um id e o banco restaura o retrato que ele mesmo guardou, em vez do
que o pedido manda. Um gatilho novo em `game_logs` também grava a hora do servidor em `created_at` quando o próprio
membro insere a linha. Nenhuma linha existente muda, e o app e o site não precisam de versão nova.

- [ ] O `db-migrations.yml` aplica o arquivo no Neon `clube-app` (seção 2).
- [ ] Logo depois, confira: `select to_regclass('private.registro_undos');` não volta nulo, e
      `select count(*) from private.registro_undos;` cresce quando alguém registra um jogo.
- [ ] Um Desfazer tocado nos segundos da aplicação responde "Este jogo mudou em outro lugar" (o aviso antigo não
      tem id). É esperado e só acontece uma vez.

### Ranking compacto (`20261222190000_club_ranking_compact.sql`)

Só acrescenta a função `club_ranking_compact`, que devolve o mesmo ranking com cada pessoa escrita uma vez. A
`club_ranking` fica como está para os apps já instalados. Sem a função, o site e o app novos recebem um erro de função
ausente uma vez por sessão e seguem na `club_ranking`; por isso a ordem entre a migração e o deploy não importa.

- [ ] O `db-migrations.yml` aplica o arquivo no Neon `clube-app` no merge e reaplica o `003` (seção 2). A função lê
      `auth.uid()`, e é o `003` que a faz recusar uma sessão encerrada.
- [ ] Confira que o `003` a alcançou: `select prosrc like '%assured_uid%' from pg_proc where proname = 'club_ranking_compact';`
      volta `t`.
- [ ] Se o job avisou que não atualizou o cache, recarregue-o na página Data API do painel do Neon. Sem isso o
      ranking segue na `club_ranking`. Confira na aba de votação: `club_ranking_compact` responde 200, não 404.

### Capas personalizadas em arquivo (`20261223150000_custom_game_cover_files.sql`)

Uma capa de jogo personalizado ia inteira, em base64, dentro de `games.image_url`, e viajava em toda leitura do jogo
(num ranking de 64 jogos, uma única capa era 70% da resposta). A migração só passa a aceitar também um link
`…/games/<id do jogo>/<sha256>.<ext>`, que apenas o serviço grava (`link_custom_game_cover`). Nenhuma linha muda na
migração. O site e os apps instalados seguem enviando a capa em base64; o workflow **Custom covers** a move para o R2
a cada 6 horas, com os mesmos bytes, e só troca o texto se ele não mudou nesse meio-tempo.

- [ ] Backup do passo 1 de sempre antes do merge: a primeira execução do workflow troca o texto das capas atuais.
- [ ] Depois do deploy e do `db-migrations.yml`, recarregue o cache da Data API e rode o workflow **Custom covers** à
      mão. Ele termina com `HTTP 200 {"moved":N,"skipped":0}`; `skipped` é capa que não é PNG, JPEG ou WebP válido, que
      fica como está, ou capa trocada durante o envio, que vai na execução seguinte. Rodado antes da migração, ele falha sem mudar nada.
- [ ] Confira: `select count(*) from games where custom_club_id is not null and image_url like 'data:%'` volta 0.
- [ ] O arquivo é público para quem tem o endereço (o hash do conteúdo), como a foto do clube; a lista de jogos do clube
      continua só para membros. Trocar ou remover a capa, ou excluir o jogo, não apaga o arquivo antigo do R2.

## 3. Painel do Supabase

**Authentication → URL Configuration**
- [ ] 🌐 Site URL: `https://clube-do-jogo-coral.vercel.app`.
- [ ] 🌐 Redirect URLs:
  - `https://clube-do-jogo-coral.vercel.app/auth/callback**`
  - `https://clube-do-jogo-coral.vercel.app/auth/confirm**`
  - para previews da Vercel, `https://*-<time>.vercel.app/auth/**`.
  - o app (OAuth volta para ele, não para o site): `clubedojogo://auth/callback**` e, para o build
    de teste do app novo, `clubedojogo-next://auth/callback**`. Sem elas o Supabase manda o retorno do
    OAuth para o Site URL e o app mostra "Link aberto em outro navegador".

**Authentication → Sign In / Providers → Email**
- [ ] "Confirm email" **ligado** só depois do SMTP próprio abaixo. Sem SMTP, o Supabase só entrega
      e-mail para a equipe do projeto e todo cadastro novo ficaria preso esperando a confirmação; no
      deploy de 2.0 (sem SMTP, decisão de 02/12/2026) ele fica **desligado**. Localmente ele também
      fica desligado.

**Authentication → SMTP Settings**
- [ ] SMTP próprio, por exemplo o Resend: `smtp.resend.com`, porta 465, usuário `resend`, senha = API
      key do Resend, remetente `no-reply@<domínio verificado>`. Sem isso o Supabase só entrega
      e-mails para membros da equipe do projeto. Era esse o "falso envio" no cadastro.
- [ ] Ajuste o rate limit de e-mails (Authentication → Rate Limits) para o volume esperado.

**Authentication → Email Templates**
- [ ] Copie os modelos de `infra/local-supabase/supabase/templates/`: confirmação, recuperação,
      convite, magic link, troca de e-mail e reautenticação. Eles usam
      `{{ .SiteURL }}/auth/confirm?token_hash=…`, o que permite abrir o link em outro aparelho.

**Authentication → Multi-Factor**
- [ ] TOTP **habilitado**: web e app já têm cadastro e verificação.

**Project Settings → JWT Keys**
- [ ] Migre para **chaves assimétricas** (ECC P-256). O proxy verifica o JWT localmente com
      `getClaims()`, o que levou o middleware de ~80 ms para ~16 ms. Com a chave simétrica antiga
      ainda funciona, mas cada requisição consulta o Auth.
- [ ] Depois de migrar, confirme que o login continua funcionando e que as sessões antigas são
      renovadas.

**Database → Publications**
- [ ] As migrações já adicionam as tabelas ao `supabase_realtime`. Confira se `votes`,
      `club_comments`, `comment_reactions` e as tabelas novas da fase 2 aparecem.

## 4. Vercel

**Variáveis de ambiente (Production):**
- [ ] 🌐 `NEXT_PUBLIC_SITE_URL=https://clubedojogo.prismasoft.net` (o endereço antigo
      `https://clube-do-jogo-coral.vercel.app` só se o domínio novo ainda não estiver ligado). É
      obrigatória: o build recusa origens locais.
- [ ] `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`
      (só servidor).
- [ ] Push web: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
      `VAPID_SUBJECT` (`mailto:` ou a URL do site).
- [ ] Push nativo (app Expo): `EXPO_ACCESS_TOKEN` e `EXPO_PROJECT_ID`.
- [ ] `CRON_SECRET`: um segredo forte. O worker de push (`/api/push/worker`) exige
      `Authorization: Bearer <segredo>` e aceita o desta variável ou o `web_cron_secret` do Vault.
- [ ] Captcha: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, com o segredo correspondente configurado no
      Supabase (Authentication → Attack Protection).
- [ ] Retratos de personagens: `IGDB_CLIENT_ID` e `IGDB_CLIENT_SECRET`.
- [ ] Catálogo (CGDB): a URL do login `catalog_web` pelo Transaction pooler, em `CATALOG_DATABASE_URL` ou,
      sem acesso à Vercel, no Vault. Valor e ordem no passo 5, **Carga do CGDB** (C2 e C5).
- [ ] Cobrança, se for ligada: `BILLING_ENABLED`, `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`.
- [ ] Imagens (Cloudflare R2): as variáveis `MEDIA_*` da subseção **R2** abaixo.
- [ ] **Não** definir `NEXT_PUBLIC_CF_API_URL` nem `NEXT_PUBLIC_NEON_DATA_API_URL` antes do corte do `N4b` (passo 8,
      **Login só com Google**). Com as duas preenchidas, o site entra só pelo Google no `cf-api` e lê os dados pela
      Neon Data API; com uma delas vazia ou inválida, tudo segue no Supabase.
- [ ] Opcional: `NEXT_PUBLIC_CATALOG_EDGE_URL`, a descoberta do Explorar dos visitantes pelo cache do `cf-api`.
      Só depois da subseção **Catálogo dos visitantes na borda** do passo 8.
- [ ] **Não** definir as variáveis que são só locais: `LOCAL_CATALOG_MVP`,
      `NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK`, `CATALOG_SOURCE=local-file`, `CATALOG_LOCAL_DIR`,
      `CATALOG_PILOT_DIR`, `CATALOG_SCRIPTS_DIR`, `LOCAL_LOW_MEMORY`, `LOCAL_PREVIEW_BUILD`,
      `NEXT_PUBLIC_LOCAL_PREVIEW_BUILD` (a prévia local recusa a Vercel de qualquer forma).

**Projeto:**
- [x] Nada a mudar no painel. O Root Directory continua `./` e o `vercel.json` da raiz define o build e a
      pasta de saída (`apps/web/.next`). Conferido em 03/12/2026: o preview do PR passou e a saída de
      `vercel build` é igual à de um projeto com Root Directory em `apps/web`.
- [ ] **Região das funções.** O `vercel.json` fixa `gru1` (São Paulo), ao lado dos dois bancos Neon em `aws-sa-east-1`, e
      vale mais que a região escolhida no painel. O plano Hobby aceita uma região só. Depois do deploy,
      `curl -sI https://clubedojogo.prismasoft.net/api/health | grep -i x-vercel-id` mostra `gru1::gru1::`; com `gru1::iad1::`
      a função ainda responde dos EUA. Para voltar, tire `regions` do `vercel.json` e publique. Se um banco mudar de
      região, mude esta junto.
- [ ] **O merge do PR na `master` é o deploy.** A integração da Vercel com o GitHub publica em
      produção cada commit da `master` (visto em 25/11/2026: o #28 foi ao ar um minuto depois do merge)
      e cria um Preview para cada PR. No mesmo merge o workflow **Database migrations** aplica as
      migrações (passo 2), em paralelo e sem ordem fixa com a Vercel; nenhum workflow toca no R2. Então:
      passos 1–3 e variáveis **antes**, backup logo antes, merge por último; e combine
      com quem mais faz merge na `master` que ninguém faz merge entre o último sincronismo da branch e
      o deploy.

**R2 (imagens).** Decisão de 24/11/2026: todas as imagens públicas (capas e galeria do catálogo,
avatares, fotos de clube) ficam num bucket do Cloudflare R2. Conta, bucket, domínio das imagens, CORS e
chave de acesso são passos do dono das contas: [r2-e-dominio.md](r2-e-dominio.md). Detalhes técnicos em
[media-r2.md](media-r2.md). Ordem:

- [ ] Variáveis na Vercel (Production; **antes do build**, porque o build decide se os editores enviam
      arquivos e quais origens entram no CSP):
  - `MEDIA_S3_ENDPOINT=https://<id-da-conta>.r2.cloudflarestorage.com` e `MEDIA_S3_REGION=auto`;
  - `MEDIA_S3_ACCESS_KEY_ID` e `MEDIA_S3_SECRET_ACCESS_KEY` (chave com escopo só no bucket; só
    servidor). Use um token R2 **só para a Vercel**, criado pelo dono da conta Cloudflare e colado
    direto na Vercel, separado do token da máquina que publica as imagens: cada um pode ser revogado
    sem derrubar o outro, e o segredo não passa por chat;
  - `MEDIA_PUBLIC_BUCKET=clubedojogo-public`;
  - `MEDIA_PUBLIC_URL=https://clubedojogo-img.<domínio>` (sem barra no fim);
  - `CATALOG_MEDIA_PUBLIC_URL`: **não defina**. Ela vale `MEDIA_PUBLIC_URL/catalog`, onde o publicador
    grava; defini-la com outro valor faz o publicador recusar o bucket.
- [ ] CORS do bucket com `GET` para a origem do app (passo 2.4 de r2-e-dominio.md). O fundo do perfil lê
      o brilho de cada capa num canvas (`apps/web/src/lib/cover-tone.ts`); sem CORS as capas ficam com
      brilho fixo. Os envios passam pelo servidor do app, então o `PUT` no CORS não é necessário.
- [ ] Publicar a mídia do CGDB **antes** dos dados do catálogo (nenhuma ficha aponta para arquivo que
      não existe). Nesta máquina, com as `MEDIA_*` no ambiente do shell (nunca num `.env` do app):
  - `npm run catalog:publish-media` (simulação: conta, soma bytes e consulta o bucket, sem enviar);
  - `npm run catalog:publish-media -- --execute`; rodar de novo deve dar `Enviados: 0`;
  - referência local de 24/11/2026: 7.513 arquivos (2.772 capas, 36 capas de edição, 4.705 screenshots),
    7.512 objetos distintos, 396,5 MB;
  - confira duas URLs do `.local/catalog-mvp/media-publish/manifest.json` com
    `curl -I https://clubedojogo-img.<domínio>/catalog/covers/<sha256>.webp`: 200, `image/webp`,
    `Cache-Control: public, max-age=31536000, immutable`.
- [ ] Publicar o web com as `MEDIA_*`. A partir daí, "Enviar foto" (perfil e clube) grava arquivos no
      bucket; avatares por link e fotos de clube antigas (data URL) continuam funcionando.
- [ ] **Avatares antigos (dia do deploy, depois do web):** hoje são links externos. Adiantado em
      25/11/2026: os 10 avatares de produção (lidos do backup, `--input`) já estão no bucket e o SQL está
      em `.local/avatar-migration/updates-2026-11-25.sql` nesta máquina. No dia, repita o comando com
      um backup novo: só quem trocou de foto desde então é copiado de novo, e cada `UPDATE` continua
      condicionado ao link antigo.
  - Simulação: `npm run media:migrate-avatars` com `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` de
    produção e as `MEDIA_*` no ambiente do shell. Ela baixa (https, endereços públicos, até 5 MB, 10 s),
    comprime para WebP de até 512 px e 200 KB e mostra quantos seriam copiados e as falhas por motivo
    (link quebrado, SVG, página HTML). Nada é enviado.
  - `npm run media:migrate-avatars -- --execute`: envia os arquivos e salva o SQL em
    `.local/avatar-migration/updates-<hora>.sql` (também impresso). Cada `UPDATE` só vale enquanto o
    perfil ainda tem o link copiado (`AND avatar_url = <antigo>`); `avatar_crop` é mantido.
  - Revise o SQL e aplique-o no SQL editor ou com `psql`; ele já vem em `BEGIN … COMMIT`.
  - Confira: `select count(*) from profiles where avatar_url like 'https://clubedojogo-img.<domínio>/avatars/%'`
    é o número de `UPDATE`s; os perfis com falha continuam com o link antigo. Pode rodar de novo.
- [ ] Verificação: no celular, capas e galeria de um jogo, um avatar copiado, "Enviar foto" no perfil
      (salvar e recarregar) e no clube, e o console sem erros de CSP. No painel do R2, o tamanho do
      bucket fica perto do relatório do publicador.

**R2 privado (backup diário e imagens de anotação):** duas partes independentes, nesta ordem.

O APK 3.8.1 já instalado não conhece `image_key`: uma nota guardada só como chave some dele se for só imagem e
aparece sem a imagem se tiver texto. Ligar `MEDIA_PRIVATE_BUCKET` na Vercel faz o web e os apps novos gravarem
notas assim, e `media:migrate-notes --execute` converte as antigas. Por isso a parte B espera os apps.

- [ ] Crie o bucket `clubedojogo-private` no R2, **sem** domínio público e sem acesso `r2.dev`. Crie um token
      de API R2 com leitura e escrita só nesse bucket.

*Parte A, backup diário: pode ligar já.* Só usa secrets do GitHub Actions; nada muda na Vercel nem para os membros.
- [ ] Em GitHub → Settings → Secrets and variables → Actions, crie os secrets `BACKUP_DB_URL`
      (URL do Postgres com um papel que lê tudo, `sslmode=require`), `BACKUP_ENCRYPTION_KEY` (gere com
      `openssl rand -base64 48`; guarde uma cópia no 1Password: sem ela nenhum backup abre),
      `MEDIA_S3_ENDPOINT`, `MEDIA_PRIVATE_ACCESS_KEY_ID`, `MEDIA_PRIVATE_SECRET_ACCESS_KEY` (ou as
      `MEDIA_S3_ACCESS_KEY_ID`/`MEDIA_S3_SECRET_ACCESS_KEY`), e as variables
      `MEDIA_PRIVATE_BUCKET=clubedojogo-private` e, se quiser outro prazo, `BACKUP_RETENTION_DAYS` (padrão 30).
      Faltando qualquer um, o workflow avisa quais faltam e sai sem erro. A variable `MEDIA_PRIVATE_BUCKET` do
      GitHub não liga nada na Vercel.
- [ ] Rode **Database backup** (`.github/workflows/db-backup.yml`) à mão uma vez: GitHub → Actions → Database
      backup → Run workflow. O log mostra a chave `backups/postgres/<dia>/clube-<hora>.dump.enc` e os tamanhos,
      nunca URL, chave ou senha. Depois ele roda todo dia às 04:00 UTC e apaga os backups com mais de
      `BACKUP_RETENTION_DAYS` dias (sempre fica o mais novo).
- [ ] Teste a restauração num Postgres descartável (nunca o de produção): com `BACKUP_ENCRYPTION_KEY` e as
      `MEDIA_*` no shell, `RESTORE_DB_URL=<banco vazio> npm run db:restore-backup -- --latest`. Para só baixar e
      decifrar, `npm run db:restore-backup -- --latest --out clube.dump` (permissão 600) e depois
      `pg_restore --no-owner --no-acl -d <banco> clube.dump`. `--list` mostra os backups; `--key <chave>` escolhe
      um. Um arquivo alterado ou a chave errada param antes do `pg_restore`, e um `--out` que já existe fica como
      estava. A senha do banco vai ao `pg_dump`/`pg_restore` por um `PGPASSFILE` temporário, nunca na linha de
      comando.

*Parte B, imagens de anotação: só depois que os apps atualizarem.*
- [ ] **Pré-requisito:** a migração `20261214020000_note_image_keys.sql` registrada, uma versão do app depois da
      3.8.1 (a primeira com este PR, que lê `image_key`) publicada, e os membros ativos já nela. Até lá, não
      defina `MEDIA_PRIVATE_BUCKET` na Vercel nem rode `--execute`.
- [ ] Na Vercel (Production), com as `MEDIA_S3_*` do passo anterior: `MEDIA_PRIVATE_BUCKET=clubedojogo-private`,
      `MEDIA_PRIVATE_ACCESS_KEY_ID` e `MEDIA_PRIVATE_SECRET_ACCESS_KEY` (as do token novo; sem elas o site usa as
      `MEDIA_S3_*`). Publique de novo: o build liga `NEXT_PUBLIC_NOTE_UPLOADS` e põe a origem do endpoint S3
      no `img-src` do CSP (as URLs assinadas apontam para ela).
- [ ] Verificação: no web e no app, anexe uma imagem a uma anotação, salve e recarregue. A imagem aparece; no
      banco, `select image_key, octet_length(image_data_url) from game_notes order by updated_at desc limit 1`
      mostra `notes/<id>/<sha256>.webp` e vazio. O console não mostra erro de CSP.
- [ ] Imagens antigas, logo depois: com as `MEDIA_*` de produção e `NOTE_IMAGES_DB_URL` (a URL do banco com
      senha, só no shell) rode `npm run media:migrate-notes` (simulação: conta e soma, sem enviar nada; repete o
      aviso da 3.8.1) e depois `npm run media:migrate-notes -- --execute --confirm-apps-updated` (sem a
      confirmação o `--execute` é recusado). Cada `UPDATE` só vale se a nota ainda tem a mesma data URL;
      `updated_at` não muda. Rodar de novo dá `updated: 0`. Confira
      `select count(*), sum(octet_length(image_data_url)) from game_notes where image_data_url is not null`:
      sobram só as ilegíveis do relatório (`reasons`). Quem ainda usa a 3.8.1 continua gravando data URL; rode o
      script de novo depois. Uma edição offline feita antes da conversão sincroniza sem conflito, porque a data URL
      e a chave dos mesmos bytes contam como a mesma imagem.

Fora deste deploy (próximos passos): imagens da conversa do clube (ainda data URL no banco), recusar
`image_data_url` novas depois que os apps antigos saírem de uso, e limpeza de avatares, fotos de clube e
imagens de anotação substituídos (os arquivos antigos ficam no bucket).

**Agendamentos:**
- [ ] Configure o worker de push (`/api/push/worker`) para rodar a cada 1–5 minutos com o header
      `Authorization: Bearer $CRON_SECRET`. Ele entrega a outbox, os pushes por pessoa e os lembretes
      de encontros. Agende-o **mesmo sem Expo configurado**: sem ele os lembretes não viram
      notificação in-app. O plano Hobby da Vercel só agenda uma vez por dia, então quem chama é o
      workflow **Push worker** (`.github/workflows/push-worker.yml`), a cada 5 minutos, a partir da
      `master`. Ele lê o secret `CRON_SECRET` do environment Production do GitHub, que precisa ter o
      mesmo valor da variável `CRON_SECRET` da Vercel ou do `web_cron_secret` do Vault; sem o secret, ele só avisa e não chama nada.
- [ ] "Em alta" (`/api/explore/trending`) é recalculado uma vez por dia pelo workflow **Em alta**
      (`.github/workflows/trending.yml`), às 07:00 UTC, com o mesmo secret `CRON_SECRET`. Não precisa de
      nada novo na Vercel nem no Supabase.

## 5. Catálogo em produção (versão B)

Localmente o catálogo vem de um arquivo (`CATALOG_SOURCE=local-file`, Estúdio em `/mvp`). Decidido em
24/11/2026:

- o CGDB fica **no mesmo projeto Supabase** do app (sem segundo banco);
- as imagens comprimidas ficam no **Cloudflare R2**, publicadas por hash antes dos dados
  (`npm run catalog:publish-media`, subseção R2 do passo 4), em `CATALOG_MEDIA_PUBLIC_URL` =
  `MEDIA_PUBLIC_URL/catalog`.

Licença das imagens, decidida por Paulo em 25/11/2026: copiamos capas e screenshots para o nosso R2
(prática de sites como Backloggd e HowLongToBeat), dizemos a origem nos Termos de uso ("Imagens dos
jogos") e tiramos a imagem se quem tem os direitos pedir. Revisar quando o app passar a ter receita.
A mídia do CGDB começou a ser publicada no bucket em 25/11/2026 (nada de produção aponta para ela
ainda); no dia, rode de novo `npm run catalog:publish-media -- --execute` para enviar só o que mudou.

A carga dos dados e a ligação com os jogos de produção estão na subseção **Carga do CGDB** abaixo.

**Reconciliar os jogos de produção logo antes da troca.** Todo jogo que produção referencia (meses,
votos, zerados, favoritos, backlogs, progresso, notas, GOTY) precisa existir no CGDB. Com a produção
congelada para a troca: exporte de novo, somente leitura, os jogos referenciados e os GOTY sem jogo
(mesmos campos da exportação de 24/11, ver `docs/catalog-enrichment.md`, seção "Reconciliação com
produção") para `.local/catalog-mvp/legacy/export/` e rode, nesta ordem:
`legacy-reconcile.mjs resolve`, `admit --execute`, o coletor (`CATALOG_SKIP_GALLERY=1 npm run
catalog:batch`), `legacy --execute` e `match`. A troca só segue com `summary.json` sem
`unresolved` e sem `targetsNotReady`; o `mapping.json` resultante é a tabela `id de produção →
id do CGDB` que `catalog:link-production` usa (subseção abaixo).

**Busca por relevância (sem migração).** A busca do banco de catálogo (`lib/catalog.ts`) ordena por
relevância (título exato, começo do título, começo de palavra, trecho, iniciais, erro de digitação) antes
da ordem escolhida; a regra está em `packages/domain/src/search.ts`. Ela usa `strict_word_similarity` do
`pg_trgm`, que a migração `20261203010000_cgdb_schema.sql` cria no schema `extensions`. O
`catalog:check-cgdb` do passo C4 abaixo confere isso com o papel do app.

### Cache das capas na borda da Cloudflare

As capas em `clubedojogo-img.prismasoft.net` já saem do R2 com `Cache-Control: public, max-age=31536000, immutable`
(conferido em 13/12/2026), mas a resposta vem com `cf-cache-status: DYNAMIC`: a Cloudflare não guarda as imagens
na borda e cada visitante novo vai ao R2.

- [ ] Cloudflare → prismasoft.net → Caching → Cache Rules → nova regra: hostname igual a
      `clubedojogo-img.prismasoft.net`, **Eligible for cache**, Edge TTL "Use cache-control header". Depois,
      `curl -sI <uma capa> | grep cf-cache-status` deve mostrar `HIT` na segunda chamada.

### Carga do CGDB (dia do deploy)

**Como fica.** O CGDB mora no schema `cgdb` do mesmo projeto, criado pela migração
`20261203010000_cgdb_schema.sql` (o CI a aplica no merge, junto com as outras). O schema não entra em
"Exposed schemas" da API e não tem grant para `anon`, `authenticated` nem `service_role`. O web lê pelo
login `catalog_web` (membro de `catalog_app`: lê fichas, registra pedidos e demanda; não escreve
fichas nem lê tabelas do app), que a migração cria **sem login e sem senha**. O pooler do Supabase
(Supavisor) descarta o `-c role=catalog_app` que `lib/catalog.ts` envia; por isso as permissões vêm
do próprio login e o `search_path` (`cgdb, extensions`) e o `statement_timeout` (5 s) ficam no papel.

**Jogos de produção não mudam de id.** Votos, ciclos, GOTY, favoritos, progresso e notas continuam
apontando para os mesmos `games.id`. `catalog:link-production` grava `catalog_game_links` (id do CGDB
→ id de produção) para os jogos do `mapping.json` e chama `project_catalog_game`, que regrava o
conteúdo da linha (título, capa no R2, sinopse, gêneros, plataformas, screenshots) com a ficha do CGDB.
Daí em diante, a busca e o Explorar devolvem o jogo de produção, não uma cópia. O conteúdo anterior de
cada linha fica em `cgdb.production_game_links`, para `--revert`. Quando dois jogos de produção
apontam para a mesma ficha (4 casos em 24/11: Habbo Islands, No Man's Sky: Voyagers, Saints Row IV:
Re-Elected e o pacote de Breath of the Wild), liga-se o de título igual ao da ficha; o outro fica como
está, com o nome e a capa de hoje (fundir as referências fica para uma decisão à parte). Os GOTY sem jogo
(só IGDB id) não mudam: mostram o título e a capa que já têm. As fichas `legacy` são carregadas fora da
busca e do Explorar (`published_games.listed = false`), mas abrem por id.

**A ordem importa.** Enquanto `catalog_web` não puder entrar, o catálogo responde 503 e nada é
projetado. Se ele entrar **antes** da ligação, a primeira busca por um jogo antigo cria uma segunda linha
em `games` com o id do CGDB, e a ligação daquele jogo passa a ser recusada (`duplicateGameRow`). O login
é a última coisa a ligar.

Antes do merge:
- [ ] **C0 (operador).** Mídia no R2 com o manifesto de produção: `npm run catalog:publish-media --
      --execute` com as `MEDIA_*` de produção no shell. O `publicBase` de
      `.local/catalog-mvp/media-publish/manifest.json` passa a ser `https://clubedojogo-img.<domínio>/catalog`;
      o carregador recusa `--execute` com outro manifesto.
- [ ] **C1 (operador).** Reconciliação com a produção congelada (parágrafo acima): `mapping.json` sem
      `unresolved` nem `targetsNotReady`.
- [ ] **C2 (operador).** Gere a senha do app nesta máquina (`openssl rand -hex 24`) e monte a URL:
      `postgresql://catalog_web.<ref>:<senha>@<host do pooler>:6543/postgres?uselibpqcompat=true&sslmode=require`.
  - Host e porta: painel do Supabase, botão **Connect** no topo do projeto → **Connection string** →
    **Transaction pooler** (Shared Pooler, IPv4; a conexão direta `db.<ref>.supabase.co` é só IPv6 no
    plano Free e a Vercel não fala IPv6). O host tem a forma `aws-<n>-ca-central-1.pooler.supabase.com`;
    copie o que o painel mostra. Porta 6543 (modo transação, o indicado para serverless).
  - Usuário: o painel mostra `postgres.<ref>`; troque `postgres` por `catalog_web` e mantenha `.<ref>`.
  - `uselibpqcompat=true&sslmode=require`: TLS ligado, como o `sslmode=require` do libpq. Sem
    `uselibpqcompat`, o driver `pg` trata `require` como `verify-full` e pode recusar a cadeia do
    certificado do pooler.
  - Onde guardar: no Vault do Supabase, em C5. Se um dia houver acesso à Vercel, a variável
    `CATALOG_DATABASE_URL` (Production, Sensitive) tem preferência sobre o Vault. Não defina
    `CATALOG_SOURCE`. Até C5 o catálogo responde 503 e o resto do app funciona.

Depois do merge (o CI aplicou `20261203010000_cgdb_schema.sql`). `CGDB_DATABASE_URL` é a conexão de
quem carrega: usuário `postgres.<ref>`, **Session pooler** do mesmo painel (porta 5432), senha do banco
(Project Settings → Database; redefina se ninguém a tiver). Exporte-a só no shell desta máquina
(`read -s` e `export`), nunca num `.env`.
- [ ] **C3 (operador).** Carga das fichas, de `.local/catalog-mvp` (no checkout principal, passe
      `--dir`):
  - `npm run catalog:load-cgdb -- --dir <.local/catalog-mvp>`: simulação. Monta a release (fichas
    `ready` e `legacy`; capas e screenshots trocadas pelas URLs do R2 do manifesto), escreve tudo
    numa transação como `catalog_publisher` e desfaz. Recusa qualquer problema (mídia fora do
    manifesto, id repetido, Wikidata id repetido) e qualquer schema que não seja `cgdb`. A URL da mídia
    vem de `MEDIA_PUBLIC_URL` no shell (ou `--media-url https://clubedojogo-img.<domínio>/catalog`).
  - Confira `plan.new` (ensaio de 02/12: 2.762 fichas, 2.754 listadas e 8 legadas, 4.680 screenshots,
    2.757 Wikidata ids; 32 fichas em revisão ficam de fora) e rode com `--execute`.
  - Rode `--execute` de novo: `written` deve ser zero em tudo. A carga é um upsert por revisão
    (`INSERT … ON CONFLICT … WHERE revisão nova > revisão gravada`), nunca apaga, e pode ser
    repetida a cada release do Estúdio.
- [ ] **C4 (operador).** Ligação com os jogos de produção:
  - `npm run catalog:link-production -- --mapping <.local/catalog-mvp/legacy/mapping.json>`:
    simulação completa numa transação, desfeita no fim. Ela recusa jogo inexistente, jogo personalizado,
    ficha que não está no `cgdb`, ligação diferente já existente e linha duplicada em `games`, e para se
    algum jogo referenciado em produção ficar sem ficha (`referencedUnlinked`): refaça C1 nesse caso.
    No ensaio de 02/12, com o mapeamento de 24/11, foram 293 ligações, 4 mantidos e 2 jogos
    referenciados depois da exportação (ArcheAge Chronicles e Forza Horizon 6): exatamente o que a
    nova exportação de C1 resolve.
  - Com `referencedUnlinked` vazio: `--execute`. Rodar de novo não muda nada.
  - O id dos jogos e as referências não mudam; confira que as contagens do passo 1 são as mesmas.
- [ ] **C5 (operador).** Ligue o login do app, com a senha de C2, num `psql "$CGDB_DATABASE_URL"`:
      `\password catalog_web` (digite a senha; o psql envia só o hash, nada fica em histórico) e depois
      `ALTER ROLE catalog_web LOGIN;`. Guarde então a URL no Vault, com o valor vindo de uma variável do psql:
      `select vault.create_secret(:'url', 'web_catalog_database_url');` (para trocar depois,
      `vault.update_secret`). O `web_cron_secret` é guardado do mesmo jeito.
- [ ] **C6 (operador).** Confira com a mesma URL da Vercel e a mesma configuração do app:
      `CATALOG_DATABASE_URL='<url de C2>' npm run catalog:check-cgdb -- --game <id do CGDB de um jogo
      votado>`. Ele confere o login (`catalog_web` agindo como `catalog_app`), o `search_path`, o
      `pg_trgm`, que o app não escreve fichas nem lê `public`, o Explorar (24 fichas com capa https), a
      busca com erro de digitação e a ficha pedida. Sai com erro se algo falhar. A leitura de
      `production_game_links` só passa no `clube-cgdb` (passo 4 de `infra/catalog-db/neon/README.md`): no `cgdb` do
      Supabase esse item falha, e o resto vale.
- [ ] **C7.** No site: `/api/discover?source=popular` e `/api/search?q=hades` respondem 200; a ficha de
      um jogo de um mês antigo mostra capa do R2 e os votos de sempre; o GOTY abre com os indicados.

### Datas de lançamento (2.2)

A migração `20261203200000_release_dates.sql` (o CI a aplica no merge) cria `games.release_date` e o índice do
Explorar. As datas vêm do `catalog.json` local (Wikidata, já coletadas) e entram com um comando, depois do merge:

- [ ] `npm run catalog:release-dates -- --dir <.local/catalog-mvp>`, com `CGDB_DATABASE_URL` como em C3: simulação,
      numa transação desfeita. Esperado: 6.803 fichas em `updated.catalog`, e em `updated.games` os jogos já ligados.
- [ ] O mesmo comando com `--execute`. Rodar de novo deve dar `updated` zero nos dois.
- [ ] No Explorar, Lançamentos começa pelo jogo mais recente e Futuros pelo mais próximo.

O comando só preenche `release_date` (`AAAA-MM-DD`, `AAAA-MM` ou `AAAA`, conforme a fonte), e só quando o ano
bate com o da ficha. Sem ele, o Explorar continua pelo ano. As próximas cargas (`catalog:load-cgdb`) já levam a data.
Nas 53 fichas sem data, e só nelas, `catalog:load-cgdb` passa a contar `sameRevisionChanged` sem gravar nada.

**Voltar atrás.** `ALTER ROLE catalog_web NOLOGIN;` desliga o catálogo (503, o resto do app segue).
`npm run catalog:link-production -- --revert` (simulação) e `--revert --execute` restauram o conteúdo
anterior das linhas de `games` e apagam as ligações gravadas por C4; as fichas do `cgdb` podem ficar.
Desligue o login antes de reverter, pelo mesmo motivo da ordem acima.

**Ensaio (02/12/2026).** Container descartável `supabase/postgres:17.6.1.156` em 127.0.0.1, dump de
02/12 restaurado (passo 1), as 57 migrações pendentes e a do CGDB aplicadas como `postgres`, sem erro.
Carga: 2.762 fichas em menos de 1 s; repetida, zero escritas. Ligação: 293 jogos com capa do R2; as
contagens de referências das 20 tabelas com FK para `games` e os 3.446 ids de `games` ficaram
idênticos. `--revert` restaurou as 293 linhas exatamente, e a ligação refeita deu o mesmo resultado.
`catalog:check-cgdb` passou com o login `catalog_web` (Explorar, "hades", "portla" → Portal, ficha de
jogo votado e de ficha legada), e uma busca projetada como `service_role` voltou para a linha de
produção, não para uma cópia. Não ensaiado: o pooler real (só no dia, em C6).

### Anúncios e Futuros (`20261215120000_cgdb_announcements.sql`)

Os novos dados viajam no payload das fichas (`announced_at`, `announced_source`, `awaiting_release`) e na coluna
`catalog_index.popularity`, que já existe; o site funciona antes e depois dos índices. A mudança de schema são dois
índices parciais: `published_games_announced` (Anúncios) e `published_games_upcoming` (Futuros, com os anunciados
sem data no fim).

- [ ] No `clube-app` o CI aplica a migração no merge (seção 2). No Neon `clube-cgdb`, com a conexão do dono (direta, sem
      `-pooler`): `psql "$TARGET_DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/catalog-db/neon/003_announcements.sql`.
      O arquivo é idempotente.
- [ ] Mídia das fichas novas: `npm run catalog:publish-media -- --execute` com as `MEDIA_*` de produção.
- [ ] `npm run catalog:load-cgdb -- --dir <.local/catalog-mvp>` com `CGDB_DATABASE_URL` do dono do `clube-cgdb`:
      simulação. Confira `announced`, `awaitingRelease` e `problems: 0`; depois `--execute`. As fichas que mudaram
      sobem de revisão, então a carga as regrava.
- [ ] No site: `/api/discover?source=announced` responde 200 com `items[].announcement`; Futuros termina pelos
      anunciados sem data.

## 6. Depois do deploy

- [ ] Cadastro com um e-mail novo e real: o e-mail chega, o link abre `https://<domínio>/auth/confirm…`
      e o usuário entra logado. Abra o link também em outro aparelho.
- [ ] Cadastro com um e-mail já existente: a tela orienta a entrar ou recuperar a senha.
- [ ] Recuperar a senha, entrar, ativar o TOTP e sair/entrar pedindo o código.
- [ ] Os membros antigos veem o clube legado com os meses passados, o ranking e os comentários.
- [ ] Votar (inclusive "Neutro", que tira o jogo da votação rápida), comentar, reagir, criar um convite
      com código e entrar com outro usuário.
- [ ] GOTY: um membro antigo abre `/goty-2026` e vê os próprios palpites e escolhas e o ranking dos seus
      clubes; `/c/<slug>/goty` leva para lá. Uma conta nova, sem clube, também abre e dá um palpite.
- [ ] Criar um encontro, sugerir datas, decidir e responder o RSVP. As notificações aparecem em
      Atividade e chegam por push.
- [ ] Clubes: a tela `/clubes` mostra cada clube num cartão com a arte; nos ajustes de um clube (admin),
      "Enviar foto" troca o banner e "Remover foto" volta para a arte. Com as `MEDIA_*` a foto vai para o
      R2 (`club_pictures.image_url`); fotos enviadas antes continuam no banco (`image_data_url`).
- [ ] Jogos personalizados: na votação de um clube de teste, buscar um nome que não existe, "Adicionar
      jogo personalizado ao clube" e votar nele; com uma conta fora do clube, `/jogos/<id>` mostra "Jogo
      não encontrado". Apague o jogo de teste (voto removido antes) pelo "⋯" da ficha.
- [ ] Catálogo sem conta: numa janela anônima, `/jogos` mostra jogos, uma ficha abre com "Entrar para
      registrar" (o link volta para a ficha depois de entrar) e `/clubes` mostra a tela de entrada. As capas
      (`image_url`, servidas por `CATALOG_MEDIA_PUBLIC_URL` ou pela IGDB) carregam sem sessão.
- [ ] Cache do catálogo sem conta. A Vercel tira `s-maxage` do `cache-control` que entrega ao navegador, então
      a prova é o `x-vercel-cache`:
      - `curl -sI '<domínio>/api/search?q=hades'` duas vezes seguidas, sem cookie: a primeira mostra
        `x-vercel-cache: MISS`, `STALE` ou `HIT` (se o cache já estiver aquecido) e a segunda `x-vercel-cache: HIT`.
      - A mesma chamada com o cookie de sessão de um membro (`-H 'cookie: <sb-…-auth-token>'`), com e sem
        `&anonymous=1` no fim do endereço, mostra `cache-control: private, no-store` e um `x-vercel-cache`
        diferente de `HIT` (`MISS` ou `BYPASS`), nas duas vezes.
      - Repita as três chamadas com `-H 'authorization: Bearer <token de um membro>'`: o resultado é o mesmo do
        cookie.
      Se o membro receber `HIT` ou `cache-control` com `public`, reverta o deploy: ele estaria lendo ou gravando
      a cópia de visitante.
- [ ] Cache do catálogo com conta. O site guarda as páginas de jogos sem texto de busca e as linhas de `games` delas no
      cache de dados da Vercel, com a etiqueta `catalog`, e o deploy não o limpa. Depois de `catalog:link-production` (com ou sem `--revert`), de
      `catalog:release-dates --execute` ou de restaurar o banco do clube ou o `clube-cgdb`, rode
      `npx vercel cache dangerously-delete --tag catalog` no projeto do site. Sem isso, um membro pode ver ali a linha antiga por
      até 7 dias, e o voto num jogo que não existe mais no banco falha.
- [ ] `/api/health` responde, e os logs da Vercel não mostram erros 5xx.
- [ ] Compare as contagens do passo 1.

## 7. App mobile (Expo)

- [ ] Configure o EAS com `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` de produção e
      o deep link do domínio. Veja `docs/mobile-release.md`.
- [ ] Se o captcha estiver ligado no Supabase (passo 4), configure também `EXPO_PUBLIC_TURNSTILE_SITE_KEY` com a
      mesma site key de `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Sem ela o app não mostra o captcha e o Supabase recusa
      entrar e criar conta pelo app. Inclua o domínio do site nos hostnames da chave no Turnstile: o app carrega o
      widget com o site como origem.
- [ ] Com o envio de mídia ligado no site (`MEDIA_*`, `NEXT_PUBLIC_MEDIA_UPLOADS`), crie a variable do repositório
      `EXPO_PUBLIC_MEDIA_UPLOADS=1` antes da próxima tag: sem ela o app publicado não envia avatar e guarda a foto
      do clube como data URL. A site key do captcha vai na variable `EXPO_PUBLIC_TURNSTILE_SITE_KEY`. Os
      workflows de release repassam as duas ao bundle.
- [ ] **Não** definir `EXPO_PUBLIC_CF_API_URL` nem `EXPO_PUBLIC_NEON_DATA_API_URL` antes do corte do `N4b` (passo 8,
      **Login só com Google**). Com as duas, o app entra só pelo Google no `cf-api` e guarda o refresh token no
      Keychain/Keystore (`clube-do-jogo:cf-refresh-token`); com uma vazia ou inválida, segue no Supabase (ou no modo demonstração sem
      Supabase). Build de desenvolvimento só aceita endereços desta máquina ou da rede local, como no Supabase.
- [ ] 🌐 Associated domains / App Links para o domínio definitivo, quando ele existir.
- [ ] Novidades da V2.0: as notas `updates/notes/clubes-para-cada-grupo`, `diario-na-sua-conta`,
      `explorar-catalogo-proprio` e `perfil-para-mostrar` só aparecem no site e no app quando sai um
      release. Depois do merge, publique a tag `vX.Y.Z` seguinte a `v1.2.0` (por exemplo `v2.0.0`):
      `.github/workflows/android-release.yml` gera o APK e anexa `product-update.json` ao release, e o
      site passa a mostrar as Novidades por `/api/product-update` (cache de uma hora na CDN). Sem release,
      o site não mostra o diálogo nem a linha "Novidades" em Conta. Veja `docs/mobile-release.md`.

## 8. Cloudflare Worker `apps/cf-api`: push, lembretes e crons

O Worker roda a fila de push e os agendamentos no D1 `ops`. Com `POSTGREST_URL`, ele também abre o Neon, mas só nestes
momentos: numa escrita que gera aviso, nos horários gravados em `neon_wakes` (os lembretes de encontro e as repetições do
que falhou), uma vez por dia, às 06:00 UTC, e às 22:00 UTC, para o aviso diário de votos pendentes. Um tick
sem nada vencido não toca no Postgres. Os passos de conta, domínio e segredos de login estão em `apps/cf-api/README.md` (Production).

**Token da Cloudflare.** Os comandos `npx wrangler` contra a produção usam um token de API próprio, só deste Worker:

- **Onde fica:** 1Password, cofre `Clube do Jogo`, item `Clube do Jogo - Cloudflare API Token (deploy cf-api)`, campo
  `credential`. Na Cloudflare ele se chama `clube-cf-api-deploy-2027-03`, no login do dono da conta
  (My Profile → API Tokens). Nenhum workflow do GitHub usa este token.
- **Vence em 23/03/2027.** Troque até 13/03/2027. O Worker publicado segue no ar depois do vencimento; só os comandos
  `wrangler` param.
- **Permissões:** na conta, Workers Scripts Edit (publicar, segredos, crons e rollback), D1 Edit (migrações e consultas) e
  Account Settings Read (o `wrangler` achar a conta); na zona `prismasoft.net`, e só nela, Workers Routes Edit (domínio
  próprio). Sem R2: as imagens e o backup têm chaves separadas (seção 4).
- **Uso:** leia o valor direto para o ambiente, sem imprimir nem gravar em arquivo, e rode `unset CLOUDFLARE_API_TOKEN` no
  fim. O `CLOUDFLARE_ACCOUNT_ID` sai de `npx wrangler whoami`.

  ```sh
  item=$(op item get "Clube do Jogo - Cloudflare API Token (deploy cf-api)" --vault "Clube do Jogo" --format json | jq -r .id)
  export CLOUDFLARE_API_TOKEN="$(op read "op://Clube do Jogo/$item/credential")"
  ```

- **Troca:** crie outro com as mesmas permissões e 90 dias de validade, salve no mesmo item do 1Password e teste só com
  leitura: `npx wrangler whoami`, `npx wrangler versions list --name clube-do-jogo-api` e
  `npx wrangler d1 migrations list OPS_DB --remote`. Só então revogue o antigo e atualize aqui o nome e a data.

- [ ] **Configuração de produção.** O `wrangler.jsonc` do repositório, que é público, não traz o domínio nem o id do D1.
      Publicado com ele, o Worker liga o endereço `workers.dev` e as prévias e não declara o domínio próprio. Em
      `apps/cf-api`, com `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN` no ambiente e `D1_ID` copiado de
      `npx wrangler d1 list`, gere o `wrangler.prod.jsonc`, que o git ignora:

      ```sh
      node -e 'const fs=require("fs"),c=JSON.parse(fs.readFileSync("wrangler.jsonc","utf8"));
      c.d1_databases[0].database_id=process.env.D1_ID;
      Object.assign(c,{workers_dev:false,preview_urls:false,routes:[{pattern:"clubedojogo-api.prismasoft.net",custom_domain:true,zone_name:"prismasoft.net"}]});
      fs.writeFileSync("wrangler.prod.jsonc",JSON.stringify(c,null,2))'
      ```

      Todo `npx wrangler deploy` leva `--config wrangler.prod.jsonc`. Os comandos `d1`, `secret` e `rollback` acham o
      Worker e o D1 pelo nome e funcionam com qualquer das duas configurações. Gere de novo depois de um merge que mude o
      `wrangler.jsonc`, e apague o arquivo no fim.
- [ ] Compare o histórico do D1 com `npx wrangler d1 migrations list OPS_DB --remote` (em `apps/cf-api`). A
      `0002_push_and_reminders.sql` e a `0003_email_codes.sql` só criam tabelas e índices novos. A `0004_neon_wakes.sql`
      cria `neon_wakes` e uma coluna com valor padrão em `push_outbox`. A `0005_expo_receipts.sql` só acrescenta três
      colunas anuláveis e um índice parcial em `push_outbox`. Aplique até a última com
      `npx wrangler d1 migrations apply OPS_DB --remote` antes de publicar o Worker, mesmo sem ligar o código por
      e-mail: sem a `0003`, a limpeza de hora em hora falha inteira, sem a `0004` nenhum tick funciona e nenhum push
      sai, e sem a `0005` todo tick que envia algo (web incluído) falha ao gravar o resultado e a mesma
      notificação sai cinco vezes no total. Aplique a `0005` antes do deploy, nunca depois.
- [ ] Cadastre os segredos com `npx wrangler secret put <NOME>`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e
      `VAPID_SUBJECT` de um par **novo**, guardado no gerenciador de senhas. A chave privada da Vercel é `Sensitive` e não
      se lê de volta. As assinaturas de hoje estão presas à chave pública antiga: no corte, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
      da Vercel passa a ser a pública nova (seção 11, **Trocar**), e cada navegador renova a própria assinatura na primeira
      vez que abre o site com login. Até lá, o push para ele falha. Cadastre também dois segredos aleatórios diferentes,
      `PUSH_ENQUEUE_SECRET` e `PUSH_WORKER_SECRET`. Guarde os dois no gerenciador de senhas: o primeiro vai também na
      Vercel, e o segundo é usado na janela do corte.
- [ ] `EXPO_PROJECT_ID`: o UUID do projeto no expo.dev, o mesmo da variable `EXPO_PROJECT_ID` do GitHub
      (`docs/mobile-release.md`, **Push nos celulares**). Sem ele, o Worker responde `503` ao registro do celular e o
      push nativo fica desligado. Cadastre-o antes de publicar a versão do app que o leva. `EXPO_ACCESS_TOKEN` só com a
      segurança reforçada do Expo ligada.
- [ ] Gere outro com `openssl rand -hex 32` e cadastre `VISITOR_LIMIT_SECRET`: com ele o Worker conta as buscas de quem não
      tem conta, sem abrir o Neon. Guarde o valor, que vai também na Vercel.
- [ ] Publique com `npx wrangler deploy --config wrangler.prod.jsonc`, em `apps/cf-api`. Anote a versão anterior
      (`npx wrangler deployments list --config wrangler.prod.jsonc`) para voltar com `npx wrangler rollback <versão>`. Confira
      depois que o JWKS e `/health` não mudaram. O cron `*/5 * * * *` começa na hora; com a
      fila vazia ele não faz nenhuma chamada externa. Confira em Workers → Logs que cada tick registra
      `{"cron":"*/5 * * * *","result":{"wakes":0,"claimed":0,...}}`.
- [ ] **Limite de tempo na renovação da sessão.** Publique o Worker antes do merge do site e antes da versão do app que
      leva o limite. O Worker novo atende o site e os apps antigos. O contrário não vale: o site novo desiste de esperar em
      8 s e repete o pedido, e o Worker antigo encerra a sessão de quem repete um token já trocado depois de 10 s. Pelo
      mesmo motivo, para voltar atrás, reverta o site antes do Worker. Depois que a versão do app com o limite sair, não
      volte o Worker para antes desta: corrija para a frente. Não há migração do D1.
- [ ] **Aviso diário de votos pendentes.** Publique o Worker depois que a migração
      `20261223120000_pending_vote_reminders.sql` estiver no Neon e o job **Database migrations** tiver atualizado o
      cache da Data API (se ele só avisou, clique em **Refresh schema cache** no console do Neon), e antes do release que
      leva a nota de novidade. Gere o `wrangler.prod.jsonc` de novo, porque o `wrangler.jsonc` ganhou o cron
      `0 22 * * *`. Sem a migração ou o cache, esse cron falha e ninguém é avisado; o resto do Worker segue igual. Depois
      das 22:00 UTC, confira em Workers → Logs `{"cron":"0 22 * * *","result":{"members":...,"queued":...}}`.
- [ ] Deixe `TRENDING_CRON_URL` sem valor enquanto o workflow **Em alta** estiver ligado, para o recálculo não rodar
      duas vezes por dia.

**Desligar os workflows do GitHub:** o **Push worker** é desligado na janela do corte (seção 11), e não antes: até lá é
ele quem entrega. O **Em alta** muda de lado depois que o Worker entregar sem erro por uma semana.

- [ ] `npx wrangler secret put TRENDING_CRON_SECRET` (o `CRON_SECRET` da Vercel). Sem a URL o cron segue pulando.
- [ ] Fora da janela entre 06:00 e 07:00 UTC, em sequência: `gh workflow disable trending.yml` e
      `npx wrangler secret put TRENDING_CRON_URL` (`https://clubedojogo.prismasoft.net/api/explore/trending`). O
      workflow roda às 07:00 UTC e o Worker às 06:00 UTC, então desligar um e ligar o outro no mesmo passo mantém
      um recálculo por dia. Confira `"result":"refreshed"` no log do Worker depois do próximo 06:00 UTC. Se falhar,
      `gh workflow enable trending.yml` e `npx wrangler secret delete TRENDING_CRON_URL`.
- [ ] Num PR, apague `.github/workflows/push-worker.yml` e `.github/workflows/trending.yml`.

**Tempo real em Durable Objects (`/v1/realtime/*`):** o deploy cria as classes `UserDO`, `ClubDO` e `GotyDO`
(migração `v2` do `wrangler.jsonc`, SQLite, plano Free). Nada usa estas rotas até o corte do `N4b`: o site e o app
seguem no Supabase Realtime, e a publicação `supabase_realtime` fica como está.

- [ ] Antes de `POSTGREST_URL`, confira na Neon que o `N4a` aplicou `001_neon_auth_compat.sql` (ali
      `session_assured()` valida o token ES256 do Worker, pelo JWKS do `cf-api`) e
      `infra/neon-app/003_neon_profile_lifecycle.sql` (`SELECT to_regprocedure('public.ensure_profile(uuid,text,text)')`
      não nulo), e que a Data API usa o JWKS do `cf-api` com audience `authenticated`. Só com a URL, todo login Google
      chama `ensure_profile` e recusa entrar se ela falhar, `POST /v1/auth/delete-account` passa a funcionar e as
      escritas avisam cada destinatário das notificações que o banco criou. Sem o `003`, todo login Google cai em
      `profile_unavailable`.
- [ ] `npx wrangler secret put POSTGREST_URL` com a URL da Neon Data API. O Supabase de produção confere `session_id`
      em `auth.sessions` e recusa os tokens do Worker, então não aponte para ele. Se a API pedir, `POSTGREST_APIKEY`.
      Sem a URL, os tickets de clube e as escritas respondem `503`. O Worker assina sozinho o próprio token de serviço
      com `JWT_SIGNING_KEY`; não há segredo de serviço para cadastrar nele.
- [ ] Se o Worker tiver `POSTGREST_SERVICE_ROLE_KEY` de uma versão anterior, apague: `npx wrangler secret delete
      POSTGREST_SERVICE_ROLE_KEY`. Ele não é mais lido e é um token que ignora RLS.
- [ ] Confira que há uma cópia da `JWT_SIGNING_KEY` no gerenciador de senhas: a Cloudflare não mostra o segredo
      depois, e o token de serviço da Vercel é assinado com ela (`apps/cf-api/README.md`).
- [ ] Um login de teste cria uma linha no D1, e a contagem da janela exige zero. Faça-o só no **Ensaio de login** da seção
      11, que termina apagando a linha.
- [ ] `npx wrangler secret put REALTIME_BROADCAST_SECRET` com um segredo aleatório próprio
      (`openssl rand -base64 32`). Sem ele, `/v1/realtime/internal/broadcast` responde `503`.
- [ ] Opcional: `REALTIME_TICKET_SECRET`. Sem ele, os tickets usam uma chave HKDF derivada de `JWT_SIGNING_KEY`, e
      trocar a chave de login invalida só os tickets de até 60 s em voo.

**Catálogo dos visitantes na borda (`/v1/catalog/discover`):** com `NEXT_PUBLIC_CATALOG_EDGE_URL`, quem abre o
Explorar no site sem conta e fora de clube lê a lista pública (`popular`, `recent`, `anticipated`, `rated`, com
busca, gênero, plataforma, ano e página) pelo Worker. Um acerto no cache evita consultar o banco do catálogo. Membros, clubes,
`friends`, `ranking`, o filtro de mês, a demonstração e a prévia local seguem em `/api/discover`. O pedido à borda
sai sem cookies, credenciais ou referência à página de origem e recusa redirecionamentos. O site pode manter o
login pelo Supabase. O app nativo não tem esse modo e não muda.

- [ ] No Worker, `CATALOG_ORIGIN` = `https://clubedojogo.prismasoft.net` (`apps/cf-api/README.md`, Catalog cache) e
      `WEB_ORIGIN` igual à origem exata do site, que o CORS exige. O cache só funciona no domínio próprio, não no
      `*.workers.dev`.
- [ ] A partir do commit integrado em `master`, publique o Worker antes de ativar a variável da Vercel.
      Para publicar só o catálogo, defina `CATALOG_WORKER_CONFIG` com o caminho absoluto da configuração
      atual do Worker (o `wrangler.prod.jsonc` da seção 8). Confira se `main` aponta para
      `apps/cf-api/src/index.ts` desse commit e preserve os vínculos do D1 e dos Durable Objects e os agendamentos
      atuais.
      Se os crons de push ainda estão desligados, mantenha a configuração sem crons. Na raiz, execute
      `npm run deploy --workspace @clube-do-jogo/cf-api -- --config "$CATALOG_WORKER_CONFIG"`.
      Confira no painel da Cloudflare se a versão publicada é a que está recebendo o tráfego.
- [ ] Em um `429` da origem, o Worker expõe `x-catalog-cache: BYPASS` ao navegador por CORS. Nesse caso o
      navegador consulta `/api/discover` uma vez e respeita o limite do site para o visitante. O `429` do próprio
      Worker e os demais `4xx` encerram o pedido sem nova tentativa.
- [ ] Antes de ativar o cache no site, confira se `curl -s -H 'Origin: https://clubedojogo.prismasoft.net' -D - -o /dev/null
      '<URL do Worker>/v1/catalog/discover?source=recent'` responde `200` com `access-control-allow-origin` igual à
      origem do site e, na segunda chamada, `x-catalog-cache: HIT`.
- [ ] Na Vercel (Production), defina `NEXT_PUBLIC_CATALOG_EDGE_URL` com a origem do Worker em `https://host` (porta
      opcional), sem caminho, credenciais, `?`, `#` nem IPv6 literal. Qualquer outro valor, ou a variável vazia, deixa tudo
      em `/api/discover`. O valor entra no bundle e no `connect-src` do CSP no build, então só vale após novo deploy.
- [ ] Abra o Explorar numa janela anônima e confira se a aba Rede mostra `/v1/catalog/discover` no domínio do
      Worker. Com a conta logada, a mesma consulta deve ir apenas a `/api/discover`.
- [ ] Buscas com mais de 120 caracteres vão direto ao site, sem corte do texto. Erro de rede, bloqueio por
      CORS ou `5xx` da borda geram uma única tentativa no site. Se o `5xx` veio da origem, ela pode receber
      duas chamadas no total. Cancelar o pedido impede a nova tentativa.
- [ ] Para desligar o cache de visitantes, remova a variável e faça novo deploy da web.

**Login só com Google (cliente do `N4a`, ligado no corte do `N4b`):** o site e o app já sabem entrar pelo
`cf-api`, mas só fazem isso com as duas variáveis de cada lado preenchidas. Siga os itens na ordem: os de identidade
vêm antes das variáveis que ligam o login.

- [ ] Pouco antes da janela, rode o `--dry-run` com `--email-map` da seção 10 contra a produção e resolva qualquer recusa.
- [ ] No relatório, `identities.withoutEmail` precisa ser `[]`. Esses membros não entram no seed, e o passo **Ligar um
      membro depois do corte** não os alcança. Inclua o e-mail Google de cada um no `email-map.json` pelo `user_id` e
      rode o `--dry-run` de novo. Não faça o corte com essa lista preenchida.
- [ ] Revise `identities.needsGoogleEmail`: cada membro dessa lista não consegue entrar na conta dele com o e-mail
      exportado (a seção 10 traz a exceção do Google Workspace). Inclua no mapa o Gmail de quem informar e anote os
      `user_id` que ficarem pendentes. A lista não pega um Gmail exportado com pontos diferentes dos da conta Google
      (cadastro `caio.lima@gmail.com`, conta `caiolima@gmail.com`): esse membro também cai numa conta vazia.
- [ ] Avise antes da janela cada membro que ficou pendente para não entrar com o Google até informar o Gmail e você
      gravá-lo. Um login antes disso cria uma conta vazia, que **Ligar um membro depois do corte** não conserta. Com o
      código por e-mail ligado, quem não tem Gmail entra com o próprio e-mail do cadastro e não precisa informar nada. No
      aviso a todos, peça para entrarem com o mesmo endereço do cadastro.
- [ ] Na janela, com a escrita no Supabase parada, gere o seed final com o `--execute` da seção 10 e confira as duas
      listas de novo. O seed usa `INSERT OR IGNORE`: depois de carregado, um seed novo não corrige o e-mail de quem já
      está no D1.
- [ ] Antes de carregar, conte as linhas do D1 de produção, em `apps/cf-api`: `npx wrangler d1 execute OPS_DB --remote
      --json --command "SELECT COUNT(*) AS total, COUNT(CASE WHEN google_sub IS NULL AND legacy_link_allowed = 1 THEN 1
      END) AS pending FROM auth_identities"`. `total` precisa ser 0. Rode a mesma contagem na véspera: se `total` não
      for 0 só por logins de teste feitos antes do seed, e com o login ainda desligado no site e no app, apague essas
      linhas com `npx wrangler d1 execute OPS_DB --remote --json --command "DELETE FROM auth_identities RETURNING
      user_id"` (as sessões e os códigos de troca caem junto) e conte de novo. Na janela, `total` diferente de 0 é motivo
      para parar: um seed já foi carregado ou houve um login, e o seed novo ignora em silêncio quem tem o mesmo
      `user_id` ou e-mail. O reparo é manual e não está neste roteiro.
- [ ] Carregue o seed no D1 de produção, em `apps/cf-api`: `npx wrangler d1 execute OPS_DB --remote --file
      ../../ops-identities.sql`. O `npm run` grava o arquivo na raiz do repositório. Sem `--remote`, o comando carrega só
      o D1 local do wrangler.
- [ ] Repita a contagem. `total` e `pending` precisam ser iguais a `identities.exported` do relatório. Se um deles for
      diferente, não ligue o login: alguém ficou fora do seed.
- [ ] No fim da seção 11, e não antes, apague `ops-identities.sql`, `email-map.json` e `report.json` da máquina: o
      go/no-go usa o relatório.
- [ ] No Worker, `WEB_ORIGIN` é a origem exata do site (`https://clubedojogo.prismasoft.net`) e `MOBILE_SCHEMES`
      lista os esquemas de cada variante do app (`clubedojogo`, `clubedojogo-next`): o `cf-api` só aceita
      `<esquema>://auth/callback` como retorno do app.
- [ ] O `cf-api` fica num subdomínio do mesmo site (`clubedojogo-api.prismasoft.net`): o cookie `__Host-refresh_token`
      é `SameSite=Lax` e o site o envia com `credentials: 'include'` em `/v1/auth/refresh`, `/logout` e
      `/delete-account`.
- [ ] Vercel, só no servidor (Production e Preview que forem testar), antes das duas variáveis públicas abaixo: no
      modo Cloudflare o site não lê o Vault do Supabase, então `CATALOG_DATABASE_URL` (o login `catalog_web` no pooler
      do `clube-cgdb`, passo 3 de `infra/catalog-db/neon/README.md`; uma URL do Supabase é recusada) e `CRON_SECRET` (o
      mesmo valor do secret `CRON_SECRET` do GitHub e do `TRENDING_CRON_SECRET` do Worker) precisam estar definidas
      direto na Vercel. Sem a primeira, o catálogo inteiro responde `503`. Sem a segunda, `/api/explore/trending` responde
      `401`, e para o "Em alta".
- [ ] Vercel, só no servidor, também antes das variáveis públicas: `PUSH_ENQUEUE_SECRET`, com o mesmo valor do Worker, como
      Sensitive. Sem ele param os avisos que o site cria (nova liderança, jogos novos na votação, jogo do mês, recompensa),
      e o único sinal é um `console.error` que cita a variável. Os de encontro, mensagem, convite e votos revelados não
      dependem dele.
- [ ] Vercel, só no servidor, também antes das variáveis públicas: `VISITOR_LIMIT_SECRET`, com o mesmo valor do Worker, como
      Sensitive. Sem ele, com outro valor ou com um Worker publicado antes desta rota, cada servidor do site conta os
      visitantes na própria memória, um limite mais frouxo. O log diz o motivo uma vez. Antes de gravar, teste o valor:

      ```sh
      curl -sS -X POST https://clubedojogo-api.prismasoft.net/v1/limits/visitor -H "authorization: Bearer $VISITOR_LIMIT_SECRET" \
        -H 'content-type: application/json' -d '{"key":"00000000000000000000000000000000"}'
      ```

      Responde `{"verdict":"ok","retryAfterSeconds":0}`.
- [ ] Vercel, só no servidor, também antes das variáveis públicas: `POSTGREST_SERVICE_ROLE_KEY` com o token estático
      gerado por `apps/cf-api/scripts/mint-service-token.mjs` (passo a passo e teste com `curl` em
      `apps/cf-api/README.md`), como Sensitive. O token é assinado pela chave própria do site (o Worker publica a metade
      pública em `JWT_WEB_SERVICE_PUBLIC_KEY`), vale no máximo 90 dias e não muda quando a `JWT_SIGNING_KEY` troca.
      Anote a validade e gere outro antes dela.
      Um token antigo, assinado com a `JWT_SIGNING_KEY`, para de valer quando a chave antiga sai do JWKS.
      No modo Cloudflare ele sustenta o catálogo, convites, exportação de dados, compras, o
      webhook de pagamento e o push. Sem ele, essas rotas respondem `503`, e o log cita a variável.
- [ ] Vercel (Production e Preview que forem testar): `NEXT_PUBLIC_CF_API_URL` (a URL do Worker, igual ao `JWT_ISSUER`
      dele, `https://clubedojogo-api.prismasoft.net`; com outra, como a de `*.workers.dev`, todo membro recebe `401` no
      `/api`) e `NEXT_PUBLIC_NEON_DATA_API_URL` (a mesma URL de `POSTGREST_URL`, com o caminho completo até `/rest/v1`).
      Novo deploy. Se o log mostrar `Could not read the cf-api JWKS`, o site não está lendo as chaves do Worker e os
      membros recebem `503` no `/api`.
- [ ] Ligue o código por e-mail, a entrada de quem não tem conta Google. Com o domínio `prismasoft.net` verificado no
      Resend e uma chave que só envia por ele, rode em `apps/cf-api` `npx wrangler secret put EMAIL_FROM` (`Clube do Jogo
      <login@prismasoft.net>`) e `npx wrangler secret put RESEND_API_KEY`. Confira que `GET /v1/auth/methods` lista
      `email_code`. O código só chega a um e-mail que está em `auth_identities.email_norm`: depois da carga do seed, peça
      um código para uma conta real sem Google, confira a caixa de entrada e o spam, e entre com ele. Para desligar,
      apague `RESEND_API_KEY`.
- [ ] App: as variables `EXPO_PUBLIC_CF_API_URL` e `EXPO_PUBLIC_NEON_DATA_API_URL` com os mesmos valores, repassadas
      pelos workflows de release ao bundle, e uma tag nova.
- [ ] Confira nos dois: a tela de entrada mostra "Continuar com Google" e "Entrar com código por e-mail", e nenhuma senha
      (sem os segredos do item do código, só o Google); o login volta para a página pedida;
      "Encerrar outras sessões" derruba o outro aparelho; uma conta dona de clube recebe o pedido de passar a
      posse ao tentar excluir a conta.

**Ligar um membro depois do corte:** siga os passos para cada `user_id` pendente de `needsGoogleEmail` que informar o
Gmail, em `apps/cf-api`. Use o endereço em minúsculas, sem o trecho `+...` e com os mesmos pontos que a conta Google
mostra, porque a comparação é exata.

- [ ] Antes de gravar, confirme que o pedido é da própria pessoa, pelo e-mail já cadastrado ou por outro canal conhecido.
      Quem controlar esse Gmail entra na conta dela.
- [ ] Confira se alguma linha já tem esse e-mail: `npx wrangler d1 execute OPS_DB --remote --json --command "SELECT
      user_id, google_sub IS NOT NULL AS linked FROM auth_identities WHERE email_norm = '<gmail normalizado>'"`. Com
      `"results": []`, siga para o próximo item. Se vier uma linha, compare o `user_id` dela com o do membro:
      - Mesmo `user_id` e `linked` 0: o Gmail já foi gravado. Pule o próximo item.
      - Mesmo `user_id` e `linked` 1: a conta já está ligada a esse Gmail. Não há nada a gravar.
      - Outro `user_id` e `linked` 0: o Gmail está no seed como de outro membro. Pare e confira com a pessoa se o
        endereço está certo ou se ela tem duas contas.
      - Outro `user_id` e `linked` 1: alguém já entrou com esse Gmail, em uma conta nova ou na de outro membro. Pare: o
        reparo é manual e não está neste roteiro.
- [ ] Grave o Gmail: `npx wrangler d1 execute OPS_DB --remote --json --command "UPDATE auth_identities SET email_norm =
      '<gmail normalizado>' WHERE user_id = '<id>' AND google_sub IS NULL AND legacy_link_allowed = 1 RETURNING user_id"`.
      Confirme que `results` traz exatamente uma linha, com o `user_id` esperado. Com `"results": []` nada mudou: o
      `user_id` está errado, não foi exportado ou já está ligado a uma conta Google.
- [ ] Peça para a pessoa entrar com "Continuar com Google" e confirme que ela vê os clubes e o diário de antes.

## 9. Variantes das imagens do catálogo (v4 desempenho)

Detalhes em `docs/media-r2.md` (Variantes das imagens do catálogo). Só cria objetos novos no R2; originais e
banco não mudam. O site e o app usam as variantes por padrão: nenhuma variável precisa ser criada.

- [ ] Antes do merge que liga o padrão, com as variáveis `MEDIA_*` de produção: `npm run media:catalog-variants`
      (simulação, não grava) e confira `pendingObjects` 0. Se faltar alguma, `npm run media:catalog-variants -- --execute`
      (opcional `--limit 200` primeiro) até `pendingObjects` e `failed` serem 0. Uma variante ausente não quebra a
      tela, mas custa um pedido 404 antes do original.
- [ ] Antes do merge que acrescenta `.w960` (capturas) e `.w160`/`.w320` (avatares), rode de novo no branch dele, com as
      `MEDIA_*` de produção: `npm run media:catalog-variants` (simulação), `-- --execute --limit 50`, confira algumas no
      navegador e depois `-- --execute` até `pendingObjects` e `failed` serem 0. Só cria objetos.
- [ ] Logo depois do deploy desse merge, rode `npm run media:catalog-variants -- --execute` mais uma vez: um avatar
      enviado entre a primeira gravação e o deploy ainda não tem as variantes.
- [ ] Na Vercel (Production), confira que `NEXT_PUBLIC_CATALOG_VARIANTS` não existe ou não vale `0`.
- [ ] Depois do deploy, abra `/jogos` e confira no navegador que as capas vêm de `.w200.webp` ou `.w400.webp`.
- [ ] Reverter: `NEXT_PUBLIC_CATALOG_VARIANTS=0` na Vercel e novo deploy; `EXPO_PUBLIC_CATALOG_VARIANTS=0` no
      próximo build do app. As variantes ficam no bucket sem custo de uso.
- [ ] Opcional: a mídia pública responde `cf-cache-status: DYNAMIC` (medido em 22/12/2026), ou seja, a Cloudflare
      busca no R2 a cada pedido. No painel da Cloudflare, zona do domínio de mídia, Caching, Cache Rules: hostname
      igual ao da mídia, "Eligible for cache", Edge TTL "Use cache-control header". Confira `cf-cache-status: HIT` no
      segundo pedido da mesma imagem.

## 10. Ensaio no Neon `clube-app` (N4a)

Nada aqui muda a produção do Supabase: o Supabase só é lido. O passo a passo e as decisões estão em
`infra/neon-app/README.md`.

- [ ] No Neon, crie o projeto `clube-app` em `aws-sa-east-1` (Postgres 17) e um branch de ensaio. Ligue a Data API
      com a JWKS do `apps/cf-api` (`https://clubedojogo-api.prismasoft.net/.well-known/jwks.json`).
- [ ] Num branch de ensaio vazio, rode `infra/neon-app/install.sh "$TARGET_DATABASE_URL"` com a URL do
      `neondb_owner`. Ele aplica `001`, o histórico adaptado para `auth_compat` e `CURRENT_USER`, depois
      `002`, `003` e `004`. O último preserva `games.rawg_id` e o índice único da origem e remove as duas
      políticas duplicadas de `completed_games` no Neon. O instalador recusa um banco já populado e para no primeiro erro.
      Os `WARNING` de `authenticated` não concedido a `authenticator` e a `neondb_owner` são esperados.
      Um branch em que uma tentativa anterior parou no meio volta ao estado vazio antes (recrie o branch).
- [ ] Rode `npm run db:supabase-to-neon -- --dry-run` com `SOURCE_DATABASE_URL` (Supabase, papel `postgres` ou outro
      com `BYPASSRLS`; o script recusa um papel sujeito a RLS) e `TARGET_DATABASE_URL` (branch de ensaio, URL do
      `neondb_owner`, a mesma do `install.sh`). Resolva qualquer `Schema mismatch` ou `Schema drift` antes de seguir.
- [ ] Crie `email-map.json` na raiz do repositório com `{}` (o script recusa um caminho que não existe) e rode
      `npm run db:supabase-to-neon -- --execute --truncate-target --identities-out ops-identities.sql
      --email-map email-map.json --report report.json`. Confira `committed: true` e `elapsedMs` abaixo de 60 000.
- [ ] Confira no relatório `identities.needsGoogleEmail` e `identities.withoutEmail`. Os membros de `needsGoogleEmail` não
      conseguem entrar na conta deles com o e-mail exportado: ele não é do Gmail ou tem um trecho `+...`, que o Google não
      devolve no login. A exceção é o e-mail, sem `+...`, de um Google Workspace do próprio domínio. Os de `withoutEmail`
      nem entram no seed.
- [ ] Inclua o e-mail Google de cada um no `email-map.json` pelo `user_id`. Use o endereço exato que a conta Google
      mostra, com os mesmos pontos: `ana.lima@gmail.com` e `analima@gmail.com` são a mesma caixa, mas o Worker compara o
      texto, e o script não detecta a diferença. Gere o seed de novo com `npm run db:supabase-to-neon -- --dry-run --identities-out
      ops-identities.sql --email-map email-map.json --report report.json`. `withoutEmail` precisa ficar `[]`. Anote os
      `user_id` que ficarem em `needsGoogleEmail`.
- [ ] Ensaie a carga no D1 local do wrangler, vazio, em `apps/cf-api`: `npx wrangler d1 migrations apply OPS_DB --local` e
      `npx wrangler d1 execute OPS_DB --local --file ../../ops-identities.sql`. Rode a contagem da seção 8 (**Login só com
      Google**) com `--local` no lugar de `--remote`: `total` e `pending` precisam ser iguais a `identities.exported`. A
      carga em produção, com `--remote`, está na seção 8.
- [ ] Pouco antes da janela do corte, rode `npm run db:supabase-to-neon -- --dry-run --email-map email-map.json --report
      report.json` com a produção como origem. Um mapa que estava certo passa a ser recusado com `Unmatched --email-map
      keys` quando um membro exclui a conta ou troca de e-mail. Remova a chave de quem excluiu a conta, corrija a de quem
      trocou de e-mail e rode de novo.
- [ ] Apague `ops-identities.sql`, `email-map.json` e `report.json` da máquina no fim do ensaio. Se o corte vier em
      seguida, apague só depois da carga em produção.

## 11. Corte do `N4b`: do Supabase para o Neon

A ordem do dia. Os detalhes de cada ferramenta ficam onde já estavam: login e D1 na seção 8, cópia na seção 10,
congelamento em `infra/app-db/cutover/README.md`. Faça com o dono presente: o go/no-go e a abertura são dele.

**Decidido pelo dono:** depois da troca o app antigo não lê nem grava, e não há volta depois que o release sai e os
membros são avisados.

**Comandos que se repetem.** Na Vercel, em bash, com `VERCEL_TOKEN` no ambiente e `V="npx --yes vercel@69.2.0 --token
$VERCEL_TOKEN --scope artursccs-projects"`. A versão é fixa de propósito: o `npx vercel` do repositório é a 58.4.4, que
recusa estas opções.

- gravar: `$V env add <NOME> --environment production --project clube-do-jogo --force --type config --value <valor>`. O
  `--type config` é obrigatório: sem ele a CLI para e pergunta em `NEXT_PUBLIC_NEON_DATA_API_URL`, e a opção já marcada
  troca o nome para `NEON_DATA_API_URL`, que o site não lê. Um segredo entra pela entrada padrão, com `--sensitive` no
  lugar de `--type config --value <valor>`;
- apagar: `$V env rm <NOME> --environment production --project clube-do-jogo --confirm-name <NOME>`;
- **publicar:** `$V redeploy https://clubedojogo.prismasoft.net --environment production`. Nenhuma variável vale antes
  disso. Use o domínio, nunca uma URL de deploy anotada antes: ela republica código antigo.

"Prova" é a requisição à API do Supabase descrita em `infra/app-db/cutover/README.md`.

### Dias antes (nada muda para os membros)

- [ ] O push e os lembretes rodam no Worker, com a fila e os horários no D1, e um tick sem nada vencido não abre o Neon. O
      código já é assim; prove no que está publicado, com `POSTGREST_URL` cadastrada: em Workers → Logs os ticks de 5 min
      mostram `"wakes":0`, e 10 min depois do último uso o compute do `clube-app` aparece suspenso no painel do Neon. Se ele
      não dormir, **não faça o corte**: acordado o mês todo ele gasta uns 180 CU-h, e o plano Free suspende o banco ao
      chegar a 100.
- [ ] No branch principal do `clube-app`: `install.sh` aplicado, Data API com o JWKS do `cf-api` e audience
      `authenticated`, zero perfis.
- [ ] **Migrações que entraram depois.** O `install.sh` rodou em 15/12/2026 com o `master` em `d77d806e`, e o CI ainda aplicava
      as novas só no Supabase. Depois do corte, quem leva é o workflow (seção 2). Antes dele, leve-as ao Neon na ordem, com o checkout em `origin/master`:

      ```sh
      set -o pipefail
      git fetch origin
      git diff --name-only --no-renames --diff-filter=A d77d806e origin/master -- supabase/migrations
      neon() { psql -X -q -v ON_ERROR_STOP=1 "$TARGET_DATABASE_URL" "$@"; }
      for f in <cada arquivo da lista, na ordem>; do
        perl -p infra/neon-app/rewrite.pl "$f" | sed 's/auth_compat\.users/public.profiles/g' | neon -1 -f - || break
      done
      for f in infra/neon-app/00[234]_*.sql; do neon < "$f" || break; done
      ```

      Leia cada arquivo antes: se ele usa de `auth.users` algo além do `id`, adapte à mão. Um erro desfaz o
      arquivo inteiro e para a primeira volta: corrija e retome dele. A segunda volta é obrigatória no fim: sem o `003`, uma
      função nova aceita o token ainda válido de uma conta excluída. Anote o commit até onde aplicou: é o novo ponto de
      partida no lugar de `d77d806e`. O `--dry-run` da cópia acusa tabela, coluna ou função que falte, mas não
      o corpo de uma função ou de uma policy que mudou, então ele não substitui este passo.
- [ ] Worker publicado **depois** das migrações do D1 até a `0004`, com `POSTGREST_URL` do branch principal e o código por
      e-mail ligado (seção 8), com o domínio verificado no Resend. Nenhum cliente o usa ainda.
- [ ] `npx wrangler secret list --config wrangler.prod.jsonc`, em `apps/cf-api`, mostra os segredos do login
      (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_SIGNING_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`), `POSTGREST_URL`, os do
      push (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_ENQUEUE_SECRET` e `PUSH_WORKER_SECRET`) e o
      `VISITOR_LIMIT_SECRET`. `EXPO_PROJECT_ID` só aparece se houver projeto EAS (seção 8).
- [ ] Vercel: as variáveis só de servidor da seção 8 (`CATALOG_DATABASE_URL`, `CRON_SECRET`, `POSTGREST_SERVICE_ROLE_KEY`,
      `PUSH_ENQUEUE_SECRET`, `VISITOR_LIMIT_SECRET`).
      Com zero perfis, o teste do token de serviço responde `200` com `[]`. `CATALOG_DATABASE_URL` já vale no modo Supabase,
      e o deploy seguinte muda o catálogo de todos. Ela aponta para o `clube-cgdb` desde 14/12/2026: se precisar regravá-la,
      confira antes os passos 1 e 2 de `infra/catalog-db/neon/README.md` e, depois do deploy, uma busca e o Explorar.
- [ ] **Catálogo sem conta.** No modo novo, quem não tem conta lê as ligações dos jogos antigos em
      `cgdb.production_game_links`, no `clube-cgdb`. Siga o passo 4 de `infra/catalog-db/neon/README.md`: o `GRANT` como dono,
      `npm run catalog:check-cgdb` passando, e as duas contagens das ligações (Supabase e `clube-cgdb`) iguais. Se
      diferirem, rode `apps/operations-worker/src/map-catalog.ts` para cada par que falta antes do corte: sem a ligação,
      a ficha sem conta mostra o jogo com o id do catálogo, e quem entra depois vê outro id.
- [ ] **Ensaio de login.** Com o app do Google **Em produção** na tela de consentimento, abra
      `https://clubedojogo-api.prismasoft.net/v1/auth/google/start?platform=web&next=/` e entre com uma conta que não esteja
      na lista de testadores. O site abre **sem login**, e é o esperado: ele ainda usa o Supabase. Confira uma linha em
      `auth_identities` e um perfil no Neon. Depois peça um código para esse mesmo e-mail e troque-o:

      ```sh
      api=https://clubedojogo-api.prismasoft.net/v1/auth/email
      curl -sS "$api/start" -H 'content-type: application/json' -d '{"email":"<e-mail>"}'
      curl -sS "$api/verify" -H 'content-type: application/json' -d '{"email":"<e-mail>","code":"<código>","platform":"mobile"}'
      ```

      O `start` responde `202` para qualquer endereço, mas o código só chega a quem está em `auth_identities`. Para provar a
      entrega num Hotmail, repita tudo com uma conta Google **cadastrada com um endereço Hotmail**, e olhe o lixo
      eletrônico: no ensaio de 15/12/2026 o código chegou ao Gmail na caixa de entrada e ao Hotmail no lixo eletrônico. Leia
      `profiles` na Data API com o `access_token` recebido, sem deixá-lo em log. No fim apague as linhas do D1 e conte 0. O
      perfil que sobra no Neon some no `--truncate-target`.
- [ ] **App Android:** `gh workflow disable ios-release.yml` **antes da tag**, porque a tag também envia o app ao
      TestFlight, que o entrega sozinho aos testadores: quem entrasse nele antes do seed ganharia uma conta vazia. Crie as
      duas variables da seção 8 e depois `gh release create vX.Y.Z --draft --title vX.Y.Z --notes "<novidades>"`. Confira
      com `gh variable list` que `EXPO_PUBLIC_API_BASE_URL` e `EXPO_PUBLIC_SITE_URL` são
      `https://clubedojogo.prismasoft.net`: o app recusa redirecionamento, e o domínio antigo passa a redirecionar no corte.
      Se estiverem só em secrets, que não dá para ler, crie as variables, que têm prioridade. Antes da tag,
      `gh release view vX.Y.Z --json isDraft` responde `true`, e o mesmo depois que o workflow anexar o APK. Se ele
      sair publicado, rode na hora `gh release edit vX.Y.Z --draft=true`. Até o corte, nenhuma outra tag `v*` sai: ela
      publicaria um app já ligado ao Neon.
- [ ] **App iOS:** `gh workflow enable ios-release.yml` e `gh workflow run ios-release.yml --ref vX.Y.Z -f
      validate_only=true`. Sem a opção, ele **envia** ao TestFlight. Confira no log "Nada foi enviado".
- [ ] `psql "$SUPABASE_DIRECT_URL" -c 'select 1'` da máquina que vai rodar o corte (a conexão direta é só IPv6).
- [ ] `check.sql` responde `open`. Guarde a lista de sessões de `supabase_admin`. Confira os schemas expostos pela API.
- [ ] No Supabase, confirme que não há `cron.job`, webhooks de banco, Edge Functions nem buckets de Storage em uso.
- [ ] O papel de `BACKUP_DB_URL` é `postgres` ou membro de `pg_read_all_data`. Outro papel perde o acesso a `public` com o
      congelamento, e o backup da janela falha.
- [ ] Veja se a cobrança está ligada (`BILLING_ENABLED` na Vercel). Se estiver, uma compra na janela só é entregue quando a
      Stripe repetir o aviso.
- [ ] Grave e apague uma variável `CUTOVER_TEST` com os comandos acima e publique o site uma vez, sem mudar mais nada. Anote
      quanto demora: a janela tem dois ou três.
- [ ] Backup do passo 1, com a restauração testada.
- [ ] Aviso aos membros, por fora do app, com o texto aprovado pelo dono. O app antigo pode abrir parecendo normal, com
      dados velhos e sem avisar, então o aviso precisa dizer: atualize o app ou recarregue o site; nada feito no app antigo
      depois da hora marcada é salvo; abra o app, e o site no navegador que costuma usar, antes da janela para enviar
      anotações pendentes; entre com o Google ou com o código por e-mail, usando o endereço do cadastro; o código pode cair
      no spam ou no lixo eletrônico (Hotmail e Outlook). No iPhone, o app novo chega algumas horas depois: até lá, o site.
- [ ] Um recado individual a cada membro do `email-map.json`, com o endereço exato que ele vai usar. Para ele o do cadastro
      não serve: o código responde que foi enviado e não chega, e um Google com esse endereço cria uma conta vazia.

### Congelar (evite 04:00 UTC, backup, 06:00 UTC, sincronização diária do Worker, e 07:00 UTC, "Em alta")

- [ ] `gh api rate_limit` tem folga. Sem cota, os comandos do GitHub falham no meio da janela.
- [ ] Pare os merges na `master`. `gh workflow disable` em `trending.yml` e `db-migrations.yml`, e espere as execuções em
      curso. O `push-worker.yml` ainda fica ligado.
- [ ] `EXPO_PROJECT_ID=<o do Worker, ou none> npm run db:supabase-to-neon -- --dry-run --truncate-target --identities-out
      ops-identities.sql --push-out ops-push.sql --email-map email-map.json --report report.json`, com a produção como
      origem e o **branch principal** do `clube-app` como destino. Com `--dry-run` ele abre o destino só para leitura, e as
      outras opções fazem todas as recusas aparecerem agora. Em `push.otherProjects` ficam os aparelhos de outro projeto
      Expo, que não vão: se não for 0, confira o `EXPO_PROJECT_ID`. Sem projeto EAS (seção 8), `--push-out` ainda pede a
      variável: use `none` aqui e na cópia, e `push.installations` e `push.otherProjects` dão 0 (em 15/12/2026 não havia
      nenhum celular cadastrado).
- [ ] No D1, `total` é 0, e as tabelas do push também estão vazias: `npx wrangler d1 execute OPS_DB --remote --json --command
      "SELECT (SELECT COUNT(*) FROM push_subscriptions) AS web, (SELECT COUNT(*) FROM native_push_installations) AS phones,
      (SELECT COUNT(*) FROM push_outbox) AS queued"`. Numa segunda tentativa, rode também `DELETE FROM neon_wakes`: a
      sincronização das 06:00 UTC recria os horários a partir da cópia que ficou no Neon, e um que vença antes do fim da
      janela enviaria ou perderia os avisos copiados.
- [ ] Se a cópia recusar, se `withoutEmail` não for `[]` ou se o D1 não estiver em 0, **não comece**: o site ainda está no
      ar. Religue os dois workflows com `gh workflow enable` e resolva com calma.
- [ ] **Esvazie a fila de push do Supabase e só então desligue quem a entrega.** Rode `gh workflow run push-worker.yml`,
      espere terminar e conte o que sobrou, repetindo até não vir nenhuma linha:

      ```sh
      psql "$SUPABASE_DIRECT_URL" -Atc "SELECT state, count(*) FROM notification_outbox WHERE recipient_user_id IS NOT NULL AND state IN ('user_pending', 'user_retry', 'user_sending') GROUP BY 1 UNION ALL SELECT 'expo ' || status, count(*) FROM native_push_deliveries WHERE status IN ('pending', 'sending', 'retry') GROUP BY 1"
      ```

      Depois `gh workflow disable push-worker.yml`, espere a execução em curso e siga na hora para a manutenção. O lado
      antigo não envia mais nada, e o Worker só envia depois da cópia, então nenhum aviso sai pelos dois. O que nascer nesses
      minutos como `user_pending` vai na cópia e sai pelo Worker. O que nascer em `native_push_deliveries` se perde: o Neon
      não lê essa fila. Não espere mais de 10 min pelo que não some: um `user_sending` ou `user_retry` pode chegar repetido, e um
      `expo retry` pode esperar até 2 h pela próxima tentativa. Seguir com ele na fila é perder esse push, porque o Neon não
      lê essa fila.
- [ ] Vercel: grave `MAINTENANCE_MODE` com `true` e publique. O site responde `503` com a página de manutenção, e
      `/api/health` responde `200`.
- [ ] `freeze.sql`, com saída 0. Se parar só em sessões de `supabase_admin`, compare com a lista guardada. Se for a mesma,
      repita com `-v allow_superuser_sessions=yes`, **e use a opção em todo `check.sql` daqui em diante**: sem ela ele
      responde `incomplete`.
- [ ] A prova responde `clube_frozen`. Repita de outra rede.
- [ ] Espere 15 s. `check.sql` responde `frozen`. Guarde os contadores, `server_started` e `counters_reset`.
- [ ] Rode o workflow **Database backup** e confirme o arquivo no R2 (sem os segredos ele só avisa e não copia nada). Se
      falhar: `umask 077` e `pg_dump -Fc --no-owner --no-acl -f clube.dump "$SUPABASE_DIRECT_URL"`.

### Copiar

- [ ] `EXPO_PROJECT_ID=<o do Worker, ou none> npm run db:supabase-to-neon -- --execute --truncate-target --identities-out
      ops-identities.sql --push-out ops-push.sql --email-map email-map.json --report report.json`, com a conexão direta do
      Supabase como origem e o branch principal do `clube-app` como destino. **Sem `--skip-push`:** ele também deixa para
      trás `meeting_reminders`, e os encontros já marcados ficariam sem lembrete.
- [ ] **Push no D1, logo depois da cópia** e antes das 06:00 UTC, em `apps/cf-api`: `npx wrangler d1 execute OPS_DB --remote
      --file ../../ops-push.sql`. Repita a contagem do push: `web` e `phones` são iguais a `push.subscriptions` e
      `push.installations` do relatório. Enquanto isto não estiver no D1, qualquer sincronização do Worker marca os avisos
      copiados como enviados sem ter para onde mandar, e quem tinha push no navegador precisa ligá-lo de novo. Conferiu,
      apague o `ops-push.sql`: ele tem as chaves dos navegadores e os tokens dos aparelhos.
- [ ] D1: carga do seed e segunda contagem (seção 8). `total` e `pending` são iguais a `identities.exported`.
- [ ] `check.sql` de novo: `frozen`, com os contadores, `server_started` e `counters_reset` iguais aos guardados.
- [ ] Com o site ainda em manutenção, o dono instala o APK do rascunho e entra com a conta dele. Confere clubes, votos,
      ranking do ciclo atual e diário contra os de antes, vota uma vez e escreve uma anotação. Uma segunda conta entra pelo
      código por e-mail. As telas que dependem do site mostram erro neste teste: **o Início, que é a primeira a abrir**,
      busca, Explorar, mídia da ficha e envio de imagem. Vá direto para a aba Clube. **Não escreva no chat, não mexa em
      encontro e não use convite neste teste:** essas escritas já enviam os avisos copiados, e numa volta o Supabase os
      enviaria de novo.

### Go/no-go (decisão do dono)

Siga só se tudo acima passou: `committed: true`, `identities.withoutEmail` igual a `[]`, as contagens do D1 iguais antes do
login do dono, os contadores do Supabase parados e o dono vendo os próprios dados no app novo.

**Se não passou,** nada se perde, porque só o teste do dono ficou no Neon:

1. `unfreeze.sql`, e a prova até voltar a lista de jogos.
2. Apague `MAINTENANCE_MODE` e publique.
3. Faça a **limpeza**, abaixo.

**Limpeza**, comum às duas voltas: no D1, primeiro `DELETE FROM push_outbox; DELETE FROM neon_wakes; DELETE FROM
push_subscriptions; DELETE FROM native_push_installations; DELETE FROM push_state;` e a contagem do push em 0, senão o Worker
segue entregando a fila dele e a próxima carga ignora em silêncio as linhas que já existem; depois
`DELETE FROM auth_identities RETURNING user_id` e contagem 0; `gh workflow enable` em `push-worker.yml` e `trending.yml`
(o `db-migrations.yml` aplica no Neon e fica desligado); apague `ops-push.sql`, se ainda existir; apague as duas variables `EXPO_PUBLIC_*` do corte e o
rascunho do release; desinstale o APK do rascunho dos aparelhos do teste e reinstale o release atual (entrar por ele de novo
criaria uma linha no D1); avise os membros de que o corte foi adiado e de que o app atual voltou a salvar. O Neon fica com as
linhas copiadas, e uma nova tentativa usa `--truncate-target` normalmente e a **próxima** versão: a tag já usada não dispara
o workflow de novo.

**O push numa volta:**

- **Avisos pendentes:** no go/no-go reprovado o Worker ainda não enviou nenhum. Eles seguem no Supabase, e o
  `push-worker.yml` religado os entrega. Na volta de emergência o Worker já enviou os copiados: cancele-os no Supabase (passo
  4 dela). Os criados no Neon se perdem com o resto. Um lembrete de encontro que venceu entre as duas trocas pode repetir.
- **Push ligado só no modo novo:** a assinatura existe só no D1 e some na limpeza. O navegador mostra "Ativar" em Conta, e a
  pessoa liga de novo.
- **Quem abriu o site com login no modo novo:** o navegador trocou a assinatura pela da chave nova, que só existe no D1 e
  some na limpeza. A antiga acabou, e o primeiro envio do Supabase a apaga. O navegador mostra "Ativar" em Conta, e a
  pessoa liga de novo. Diga isso no aviso de que o corte foi adiado.
- **Quem saiu da conta no modo novo:** o navegador cancelou a própria assinatura. A linha dela ainda está no Supabase, mas o
  serviço de push responde que ela acabou, e o primeiro envio a apaga. No celular, sair pelo app do rascunho não avisa o
  Supabase: por isso ele é desinstalado na limpeza.

### Trocar

- [ ] `moved.sql`, e a prova responde `clube_moved`. Rode **antes** de abrir o site: daqui em diante o `unfreeze.sql` pede
      uma confirmação explícita.
- [ ] Vercel: grave `NEXT_PUBLIC_CF_API_URL` e `NEXT_PUBLIC_NEON_DATA_API_URL`, troque `NEXT_PUBLIC_VAPID_PUBLIC_KEY` pela
      pública do Worker (seção 8; anote a antiga para a volta de emergência), apague `MAINTENANCE_MODE` e publique uma vez
      só. **O site está aberto a partir daqui.** Prova: `curl -sI https://clubedojogo.prismasoft.net | grep -c apirest`
      responde 1. É o endereço da Data API do Neon, que só entra no `content-security-policy` no modo novo: com uma
      URL inválida o site volta, sem avisar, para o Supabase congelado. Se o deploy falhar, o site segue em manutenção:
      corrija e publique de novo, ou siga a volta de emergência.
- [ ] Entregue o que veio pendente na cópia e grave no D1 os horários dos lembretes dos encontros marcados. Sem isto eles só
      entram às 06:00 UTC, e um lembrete que vencer antes atrasa. Só rode com o push já carregado no D1 (passo **Copiar**):

      ```sh
      curl -sS -X POST https://clubedojogo-api.prismasoft.net/v1/push/reconcile -H "authorization: Bearer $PUSH_WORKER_SECRET"
      ```

      Responde `{"reminders":…,"queued":…,"waiting":false}`. Com `"waiting":true` ainda há aviso preso, e o Worker tenta
      de novo sozinho em minutos. Os avisos copiados para navegadores não chegam: as assinaturas ainda são da chave antiga,
      o serviço de push recusa, e eles ficam só na central de notificações. `SELECT COUNT(*) FROM neon_wakes` no D1 é maior que 0 se há encontro marcado para a frente.
- [ ] O domínio antigo passa a redirecionar, porque o Worker recusa qualquer outra origem:

      ```sh
      curl -sS -X PATCH 'https://api.vercel.com/v9/projects/clube-do-jogo/domains/clube-do-jogo-coral.vercel.app?slug=artursccs-projects' \
        -H "authorization: Bearer $VERCEL_TOKEN" -H 'content-type: application/json' \
        -d '{"redirect":"clubedojogo.prismasoft.net","redirectStatusCode":308}'
      ```

      `curl -sI https://clube-do-jogo-coral.vercel.app` responde `308` com o domínio principal em `location`.
- [ ] O dono entra no site e confere os dados. No app do rascunho, abre o Início, a busca, o Explorar e envia uma imagem. No
      site, testa o mesmo, um convite, uma mensagem com dois aparelhos abertos e uma notificação. Uma conta Google nova cria
      um perfil. Numa janela anônima, uma busca sem conta traz resultados, e o log da Vercel não traz
      `counts visitors in memory`: se trouxer, o limite de visitantes não está passando pelo Worker, e a linha diz por quê.
- [ ] Feche os terminais que têm `TARGET_DATABASE_URL`. **Nunca mais rode `--truncate-target` contra o branch principal:**
      apagaria o que os membros gravaram.
- [ ] **Sem volta a partir daqui,** então só com todos os testes do dono aprovados: publique o release do Android
      (`gh release edit vX.Y.Z --draft=false`), rode `gh workflow run ios-release.yml --ref vX.Y.Z` e avise os membros.

**Volta de emergência,** só por falha grave logo depois de abrir e **antes de publicar o release do Android ou rodar o
`ios-release.yml`**. Depois disso, conserte no Neon: quem atualizou ficaria preso a um app sem banco, e o Android não instala
uma versão menor por cima. O que foi gravado no Neon não volta para o Supabase:

1. No Neon, como `neondb_owner`: `REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;`. Faça
   primeiro: a Data API passa a responder `403` a todos na hora, inclusive a abas abertas e ao app novo. Antes de uma nova
   tentativa, desfaça com `GRANT USAGE ON SCHEMA public TO PUBLIC, anon, authenticated, service_role;` (testado num branch
   descartável em 15/12/2026).
2. Grave `MAINTENANCE_MODE` com `true` e publique.
3. `umask 077` e `pg_dump -Fc --no-owner --no-acl -f neon-volta.dump "<URL direta do Neon>"`.
4. `psql -X -v allow_after_move=yes -f infra/app-db/cutover/unfreeze.sql "$SUPABASE_DIRECT_URL"`, e a prova até voltar a
   lista de jogos. Se o site novo chegou a abrir, feche no Supabase os avisos copiados, antes de reabrir o antigo: o
   `reconcile` ou qualquer mensagem de um membro já fez o Worker enviá-los:
   `psql "$SUPABASE_DIRECT_URL" -c "UPDATE notification_outbox SET state = 'cancelled', lease_until = NULL, last_error =
   'sent_by_cf_api' WHERE recipient_user_id IS NOT NULL AND state IN ('user_pending', 'user_retry', 'user_sending')"`.
5. Apague `NEXT_PUBLIC_CF_API_URL`, `NEXT_PUBLIC_NEON_DATA_API_URL` e `MAINTENANCE_MODE`, volte
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` para a chave antiga e publique uma vez só.
6. Faça a **limpeza**, acima.

### Depois

- [ ] **No mesmo dia, antes das 04:00 UTC:** `BACKUP_DB_URL` aponta para o `clube-app`, pelo host direto (sem `-pooler`). Rode
      o workflow e confirme o arquivo. Sem isso, a primeira noite copia o Supabase congelado e o Neon fica sem backup. Teste
      a restauração num banco **vazio** de um branch do Neon: a restauração para na primeira tabela que já existe, e o dump
      traz a extensão `pg_session_jwt`, que um Postgres comum não tem.
- [ ] O D1 não entra nesse backup. Em hora calma, porque o banco não atende durante a exportação: `npx wrangler d1 export
      OPS_DB --remote --output ops.sql`, guardado com permissão 600 (tem e-mails).
- [ ] Religue `trending.yml`. `push-worker.yml` fica desligado: o Worker assume.
- [ ] `db-migrations.yml` fica **desligado** até os passos de "Ligar o workflow no Neon", na seção 2. Antes deles, nenhum PR
      com migração entra.
- [ ] Apague `ops-identities.sql`, `ops-push.sql`, `email-map.json` e `report.json` da máquina.
- [ ] Por 72 h, veja no painel do Neon se o `clube-app` dorme de madrugada e se a projeção do mês fica abaixo de 75 CU-h e
      de 3,5 GB de saída. A prova tem dois lados: em Workers → Logs os ticks da madrugada mostram `"wakes":0`, e o painel
      mostra o compute suspenso nessas horas. Se ele não dormir com `"wakes":0`, quem consulta o banco não é o Worker. Se
      `wakes` passa de 0 em todo tick, leia o erro no mesmo log.
- [ ] Por 30 dias, repita a prova toda semana. `permission denied` quer dizer protegido, mas sem a mensagem: rode
      `freeze.sql`, que mantém a mensagem nova. Se o Supabase pausar o projeto, os dados seguem guardados.
- [ ] No dia 30: dump final com restauração testada. Pausar ou apagar o projeto Supabase pede uma aprovação separada do dono.
