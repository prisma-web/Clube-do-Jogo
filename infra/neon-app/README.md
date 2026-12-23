# Neon `clube-app`: camada de compatibilidade SQL (PR N4a)

Estes arquivos preparam um Postgres 17 do Neon para rodar o schema atual do app (o mesmo de
`supabase/migrations/`) sem nenhuma tabela de `auth.*` do Supabase, autenticado pelos JWTs ES256 do
`apps/cf-api` via Neon Data API (`pg_session_jwt`). Nada aqui roda no Supabase. O
`db-migrations.yml` aplica `supabase/migrations/` no `clube-app` passando por estes arquivos.

## Ordem de aplicação

1. Ligue a Data API no projeto (instala `pg_session_jwt`) e registre a JWKS do `apps/cf-api`. A Data API
   hospedada do Neon valida o JWT ES256 externo contra essa JWKS no gateway, antes do Postgres, e repassa as claims
   verificadas no modo PostgREST. No ensaio com `pg_session_jwt` 0.5 e um token do `cf-api`, a
   conexão chegou com `session_user` igual a `authenticator` (login gerenciado do gateway), `SET ROLE authenticated`
   (GUC `role` e `current_user` iguais a `authenticated`), as claims em `request.jwt.claims` e
   `pg_session_jwt.jwk` vazia. Nesse caminho a primeira carga da biblioteca da extensão dentro de uma função
   `SECURITY DEFINER SET search_path` (como `session_assured()`) esvazia `request.jwt.claims`. Por isso
   `auth_compat` lê essas claims direto do GUC, sem carregar a extensão, e a confiança nelas passa por
   `auth_compat.claims_trusted()` (veja "Decisões").
2. Em Linux com GNU Findutils, rode `infra/neon-app/install.sh "$TARGET_DATABASE_URL"` como `neondb_owner`.
   O histórico em `scripts/sql-steps.sh` usa `find -printf`. Num banco vazio, o instalador aplica `001`,
   o schema do app (`SQL_STEPS` de `scripts/sql-steps.sh`, com os seeds de ciclo que as migrações antigas precisam e
   que o `--truncate-target` da cópia apaga), `002`, `003` e `004`, cada um numa conexão nova de `psql` com
   `ON_ERROR_STOP`, porque o `001` muda o `search_path` do banco. O schema do app passa por uma reescrita só no
   caminho até o `psql` (os arquivos de `supabase/migrations/` não mudam): `auth.users`, `auth.sessions`,
   `auth.mfa_factors`, `auth.role()`, `auth.uid()` e `auth.jwt()` viram `auth_compat.<nome>`, e `FOR ROLE postgres` e
   `TO postgres` viram `CURRENT_USER`, porque o Neon não tem o papel `postgres`.

Migrações novas não se aplicam à mão. No merge, `scripts/apply-migrations.sh apply` junta numa transação só o arquivo
reescrito pelo `rewrite.pl` (com `auth_compat.users` trocado por `public.profiles`, porque o `002` já apagou aquela
tabela), o `002`, o `003`, o `004` e a linha em `app_migrations.history`. Se o `003` recusar a função nova, a migração
inteira volta atrás. Uma mudança só no `002`, `003` ou `004` chega à produção junto com a próxima migração. Para ver o SQL reescrito, rode `perl -p infra/neon-app/rewrite.pl < "$MIGRATION_SQL"`.

O `install.sh` exige a extensão e um banco vazio. Os arquivos `001` a `004` são idempotentes e podem ser reaplicados
sozinhos, cada um numa conexão nova de `psql -v ON_ERROR_STOP=1`:

- `001_neon_auth_compat.sql`: papéis `anon`, `authenticated`, `service_role` (e concessão, papel a papel, a
  `authenticator`, `pgrst_authenticator`, `anonymous` e ao dono quando existem; um papel que quem aplica não
  pode conceder, como o `authenticated` que a Data API criou sem `ADMIN OPTION` para o `neondb_owner`, vira
  `WARNING` em vez de erro), schema `extensions` com `uuid-ossp` e `pgcrypto`, publicação `supabase_realtime` e o
  schema `auth_compat` com `auth_compat.jwt()`, `auth_compat.uid()` e `auth_compat.role()`. Só configura os privilégios
  padrão iniciais antes de existir `public.profiles`, preservando as restrições das migrações nas reaplicações.
  Nessa mesma etapa cria `auth_compat.users`, `auth_compat.sessions` e
  `auth_compat.mfa_factors` vazias só para as migrações históricas aplicarem. Não cria nem concede nada em `auth`
  quando o `pg_session_jwt` está instalado.
- `002_detach_auth_users_fks.sql`: reancora em `public.profiles(id)` toda FK que apontava para
  `auth_compat.users` (mesmas ações `ON DELETE`/`ON UPDATE`), reescreve `apply_log`, `log_from_status` e
  `trending_signals` para ler `public.profiles`, cria `profiles.deleted_at` e `private.deleted_accounts`,
  troca `session_assured()` e `list_own_sessions()`,
  falha se sobrar função, view ou policy lendo `users`, `sessions` ou `mfa_factors` de `auth` ou `auth_compat`
  e por fim remove essas três tabelas de `auth_compat`.
- `003_neon_profile_lifecycle.sql`: `ensure_profile`, `delete_user_account_data`, `private.deleted_account_ids()`,
  `private.assured_uid()`, a policy restritiva `hide_deleted_accounts`, os gatilhos `neon_guard_deleted_profile` e
  `neon_live_actor`, a troca de `auth_compat.uid()` por `private.assured_uid()` em toda função de `public` e `private`
  que não é de gatilho (veja "Sessão não garantida") e o filtro de contas excluídas nas funções `SECURITY DEFINER` que
  listam pessoas (lista em "Contas excluídas na leitura"). A troca e o filtro são ajustes textuais na definição
  atual de cada função, e o gatilho de ator é criado em toda tabela de `public` com RLS ou com FK para `profiles`:
  reaplique o `003` depois de qualquer migração que crie ou recrie uma função que lê `auth_compat.uid()` ou uma
  dessas funções, ou crie uma tabela. Se a definição mudar a ponto de o trecho esperado não aparecer uma vez só, se
  sobrar `auth_compat.uid()` fora de gatilho, de `session_assured()` e de `ensure_profile`, se uma tabela com FK
  `CASCADE` para `profiles` estiver sem RLS, ou se o corpo de alguma função fora de `auth` e `auth_compat` citar o
  schema `auth`, o `003` falha em vez de seguir.
- `004_live_schema.sql` alinha o destino ao Supabase verificado em 13/12/2026. Preserva a coluna opcional
  `games.rawg_id` e seu índice único. Em `completed_games`, o histórico recria dois pares de políticas de
  inserção e exclusão para o próprio usuário. A origem tem só o par com “jogo zerado”, que fica no Neon.
  O ajuste roda somente no destino preparado.

Depois rode `npm run db:supabase-to-neon` (veja abaixo).

## Decisões

- **Schema `auth` gerenciado**: no Neon hospedado, `auth` e as funções do `pg_session_jwt` pertencem a `cloud_admin`.
  O `neondb_owner` tem `USAGE` em `auth` mas não `CREATE` nem `GRANT OPTION`, e `anon`, `anonymous`, `authenticated`,
  `service_role` e `authenticator` não têm `USAGE` ali. O papel `authenticated` pode executar `auth.session()`,
  mas resolver esse nome durante a requisição falha com `permission denied for schema auth`.
  Só `auth_compat.verified_session()` chama a extensão. O Postgres analisa seu corpo `BEGIN ATOMIC` na criação,
  com os privilégios do dono, e guarda o OID de `auth.session()`. A execução continua com os privilégios de
  quem chama, como em todas as funções de `auth_compat` (`SECURITY INVOKER`).
- **`auth_compat.jwt()` e `auth_compat.uid()`**. São a única leitura de claims do app, e `uid()` é o `sub` de
  `jwt()`. Com `pg_session_jwt.jwk` configurada, `jwt()` devolve a sessão verificada pela extensão, via
  `auth_compat.verified_session()`. Sem JWK, devolve as claims de `request.jwt.claims` só quando
  `auth_compat.claims_trusted()` aceita a sessão do gateway, senão `{}`. Qualquer plano que cite uma função C da
  extensão carrega a biblioteca ao preparar a expressão, mesmo num ramo de `CASE` que não roda, e o inlining
  copia o corpo de uma função SQL simples para dentro do plano de quem chama. Por isso só `verified_session()`
  chama `auth.session()`. O `SET search_path TO pg_catalog` impede o inlining e o Postgres só prepara o plano
  quando o ramo com JWK roda.
  No PostgreSQL 17, o resumo de notificações chegou a chamar `request_claims()`, `jwt()` e `uid()` mais de cem
  vezes numa única consulta. O Postgres replanejava os corpos SQL a cada chamada. Com PL/pgSQL, a conexão
  reutiliza os planos e cada chamada lê as configurações da requisição atual. As três funções fixam o
  `search_path` em `pg_catalog, pg_temp` para que os tipos do sistema tenham precedência sobre os temporários.
  O `001` preserva `auth.jwt()` e `auth.uid()` da extensão. Se a extensão não as fornecer, o `001` as cria
  delegando para `auth_compat`. Sem a extensão, `jwt()` lê `request.jwt.claims` e
  `uid()` aceita também `request.jwt.claim.sub`, como o modo local de PostgREST.
- **`auth_compat.claims_trusted()`**. Com a extensão, aceita a sessão com `pg_session_jwt.jwk` configurada.
  Sem JWK, exige as três condições do gateway ao mesmo tempo. O login da conexão (`session_user`) precisa ser
  `authenticator`, o papel selecionado (`current_setting('role')`) precisa ser `authenticated` e a claim
  `role` em `request.jwt.claims` também precisa ser `authenticated`. As duas primeiras verificações continuam
  válidas dentro de funções `SECURITY DEFINER`, onde `current_user` muda. Um login direto como `neondb_owner`
  que seleciona o mesmo papel e define as mesmas claims continua sem sessão. Reserve o login `authenticator`
  para o gateway, que verifica a assinatura e a validade do token.
  Sem a extensão, o modo local de PostgREST aceita as claims diretamente. Reaplique o `001` antes do `002`
  depois de ligar a Data API.
- **`auth_compat.role()`**: `service_role` quando o papel da requisição é `service_role`, ou quando quem
  chama não é `anon`/`authenticated` e o JWT diz `service_role`. Um `authenticated` com claim
  `service_role` mantém o papel `authenticated` com JWK e recebe `anon` no gateway sem JWK. Fora
  disso, `authenticated` quando há `auth_compat.uid()`, senão `anon`. Como `jwt()` só devolve claims confiáveis,
  um login direto sem JWK recebe `anon`, `uid()` `NULL` e `jwt()` `{}`, mesmo com claims de `service_role`.
- **`session_assured()`**: com login só Google não há TOTP próprio nem `auth.sessions`. Exige um
  `sub` UUID válido e um `sid` (ou `session_id`) no JWT verificado, `auth_compat.claims_trusted()`, e que a conta
  não esteja em `private.deleted_accounts` nem tenha `profiles.deleted_at`. A revogação mora no D1 `ops` e o access token dura 15 minutos, mas um token emitido
  antes da exclusão perde o acesso no mesmo instante: a policy restritiva `session_assurance` de cada tabela
  e as RPCs param de aceitá-lo.
- **Sessão não garantida**: `private.assured_uid()` devolve `auth.uid()` só quando `session_assured()` é verdadeiro,
  senão `NULL`. O `003` troca `auth_compat.uid()` por ela (`(SELECT private.assured_uid())` no corpo, para o planejador
  avaliar uma vez por consulta, e `private.assured_uid()` em valores padrão de parâmetro, como o de `is_admin`) em
  toda função de `public` e `private`, `SECURITY DEFINER` ou não, menos funções de gatilho, `session_assured()`,
  `ensure_profile` e as quatro funções que distinguem visitante (`auth.uid() IS NULL`) de sessão inválida ou excluída
  (`private.assure_reader()`, `public.profile_stats(uuid)`, `public.profile_follows(uuid,text,integer)` e
  `public.api_gate(text)` — estas continuam devolvendo `42501` ou `'unassured'` antes de ler dados). Nas demais, um
  `sub` forjado sem JWK ou o token de uma conta excluída é tratado como anônimo: `visible_profile_ids()` e
  `readable_library_user_ids()` devolvem `{}`, `public_profile`, `can_view_profile` e `can_read_library` respondem
  como para um visitante, `preview_club_invite` não devolve `membership`, `consume_request_limit` devolve `false` sem
  gastar a cota da pessoa nomeada, `is_admin()` devolve `false` e `cast_vote`, `create_club` e as outras RPCs de
  escrita recusam com `Authentication required`. As funções de gatilho continuam lendo `auth_compat.uid()`, porque lá `NULL`
  quer dizer escrita do sistema; a escrita de uma sessão não garantida não chega a elas, porque `neon_live_actor` a
  recusa.
- **`list_own_sessions()`**: devolve só a sessão atual, montada do JWT (`sid`, `iat`), até o app
  listar sessões pelo `apps/cf-api`.
- **FKs**: reancorar em `profiles` mantém a integridade e o efeito cascata que a exclusão de
  `auth.users` tinha. `profiles_id_fkey` só é removida.
- **`ensure_profile(p_user_id, p_display_name, p_avatar_url)`**: chamada pelo `service_role` no
  primeiro login Google, ou pela própria pessoa com sessão válida. Cria o perfil como o antigo
  gatilho `handle_new_user` (nome padrão `Membro`, avatar validado, e-mail do JWT quando é a própria
  pessoa) e nunca altera um perfil existente. Recusa (`Account deleted`) um id de `private.deleted_accounts`
  ou um perfil anonimizado, para qualquer chamador. Um primeiro login Google traz um id novo e passa. Antes de ler
  `private.deleted_accounts` toma `pg_advisory_xact_lock_shared` na chave `neon_account_lifecycle:<id>`, a mesma
  que a exclusão toma em modo exclusivo: um `ensure_profile` que começa durante uma exclusão aberta (inclusive a de
  resultado `absent`) espera o `COMMIT` dela e recusa.
- **`delete_user_account_data(p_user_id)`**: só `service_role` ou o dono do banco. Toma o
  `pg_advisory_xact_lock` exclusivo de `neon_account_lifecycle:<id>` (duas exclusões da mesma conta se
  enfileiram), depois trava, em ordem de id, os clubes não arquivados em que a pessoa é dona ativa (o mesmo
  `clubs FOR UPDATE` de `redeem_club_invite` e `accept_club_invite`), e só então confere os membros: recusa quem
  ainda é dono ativo de clube não arquivado com outros membros ativos que não são contas excluídas. Um clube já
  arquivado não pode passar a dona nem tirar membros, e uma conta excluída não pode receber a posse, então nenhum dos
  dois segura a exclusão. Um resgate de convite em andamento termina antes e faz a exclusão recusar; um resgate que
  chega depois encontra o clube arquivado, porque a exclusão arquiva os clubes que ficariam sem dono. Grava o id
  em `private.deleted_accounts` (em todo resultado, inclusive `absent`) e esvazia `private.explore_cache`. Referências `NO ACTION` viram `NULL` quando a
  coluna aceita, senão a linha sai (convites enviados, denúncias feitas, pedido de exclusão). Sem
  histórico de auditoria `RESTRICT` (`role_events.changed_by`, `club_cycle_events.performed_by`),
  apaga o perfil e o cascata leva o resto. Com histórico, apaga todos os dados da pessoa, mantém o
  perfil como `Conta excluída` com `deleted_at` e confere que nada mais aponta para ela. Durante a limpeza liga o GUC
  `clube.account_deletion`, que deixa o gatilho `protect_custom_game` aceitar uma única mudança: `games.created_by`
  de uma pessoa para `NULL`, com o resto da linha igual, quando quem chama não é `anon`/`authenticated` (um
  `authenticated` que liga o GUC continua recebendo `custom_game_scope`). Os jogos próprios que a pessoa criou ficam
  no clube, sem autor.
- **Contas excluídas na leitura**: vale para as anonimizadas pela exclusão e para as que a cópia traz com
  `auth.users.deleted_at` (estas mantêm os dados, só marcados). `private.deleted_account_ids()` (`SECURITY DEFINER`)
  junta `private.deleted_accounts` e `profiles.deleted_at`. A policy `RESTRICTIVE` `hide_deleted_accounts`
  (`SELECT`, `anon` e `authenticated`) esconde a linha de `profiles` e, em toda tabela com FK `ON DELETE CASCADE`
  para `profiles` (`game_logs`, `game_lists`, `club_memberships`, `user_follows`, `votes`, `club_comments`,
  `club_messages`, `club_meeting_rsvps`…), toda linha em que alguma dessas colunas é uma conta excluída. Isso cobre
  as leituras diretas e as funções `SECURITY INVOKER` (`club_member_list`, `my_club_cards`, `follow_suggestions`,
  `friend_activity`, `explore_friends`): comentários, mensagens e presenças de uma conta excluída somem delas. As
  `SECURITY DEFINER` não passam por RLS e recebem o filtro: `hidden_profile_ids` (e com ela as policies
  `profile_access`, `goty_circle_ids` e `suggested_people`), `my_followee_ids`, `friend_ids`, `social_profile_ids`,
  `visible_profile_ids`, `readable_library_user_ids` (e `can_read_library`), `listed_people`, `suggested_people`,
  `follow_counts` (devolve `NULL` para a conta excluída e não a conta nos números dos outros), `profile_follows`,
  `my_follow_requests`, `club_vote_participation`, `preview_club_invite` (membros e quem convidou),
  `list_club_invites` (quem convidou vira `Membro` sem foto), `private.person_card` (`Conta excluída` sem foto),
  `explore_home` (também para `anon`) e `explore_home_shared`. `public_profile` devolve `NULL`, `can_view_profile`
  devolve `false` e `follow_user` recusa um perfil com `deleted_at`. As funções `SECURITY DEFINER` de ranking e
  histórico do clube (`club_ranking`, `club_ranking_compact`, as contagens de `private.club_vote_tallies`, o histórico
  de ciclos) não passam por essa policy e mantêm o que uma conta copiada como excluída deixou: os votos continuam contados e as mensagens e
  presenças seguem no histórico, com o autor sem perfil.
  `profiles.email` segue sem `SELECT` para `anon` e `authenticated`.
- **Escritas durante uma exclusão**: `neon_guard_deleted_profile` (`BEFORE INSERT OR UPDATE` em `profiles`) recusa
  criar um perfil cujo id está em `private.deleted_accounts` sem `deleted_at`, limpar `deleted_at` e qualquer
  `UPDATE` de `anon`/`authenticated` num perfil com `deleted_at`. Um `UPDATE profiles` que esperava a trava da
  exclusão reavalia a linha nova e cai nesse gatilho em vez de sobrescrever `Conta excluída`.
  `neon_live_actor` (`BEFORE INSERT OR UPDATE OR DELETE` em toda tabela de `public` com RLS ou com FK para
  `profiles`, inclusive `club_settings` e `goty_events`) roda só quando quem chama é `anon`/`authenticated`, também
  dentro de funções `SECURITY DEFINER`, e só quando há `auth.uid()`. Tenta `pg_try_advisory_xact_lock_shared` na
  chave `neon_account_lifecycle:<auth.uid()>`, a que a exclusão toma em modo exclusivo antes de qualquer outra
  trava, e recusa (`42501`, `Account deletion in progress`) se não consegue; depois recusa (`42501`,
  `Account deleted`) quando `session_assured()` é falso. A tentativa nunca espera, então não há ciclo de espera com a
  exclusão (`40P01`): uma escrita que começa com a exclusão aberta falha na hora, mesmo que a sessão já segure com
  `FOR UPDATE` uma linha que a exclusão quer apagar, e solta essa linha ao desfazer. Uma escrita que começou antes
  segura a trava compartilhada até o `COMMIT`; a exclusão espera na primeira linha, sem trava de linha nenhuma, e
  depois apaga o que ela gravou. Escritas de pessoas diferentes compartilham a trava sem disputa.
  `accept_club_invite` e `accept_club_invite_outcome` de outra pessoa esperam o `clubs FOR UPDATE` da exclusão e
  encontram o clube arquivado (`Unavailable club`). Escritas que só apontam para outra pessoa (avisos, snapshots de
  ciclo) não são barradas.
- **`trending_signals`**: elegíveis são perfis com `created_at` anterior ao corte, sem
  `deleted_at`, fora de `private.deleted_accounts` e sem perfil trancado. Perfis anteriores a `migration_monthly_club.sql` têm
  `created_at` igual à data daquela migração, não à do cadastro, o que só os torna mais novos.

## Funções com prefixo `is_`

A Data API expõe RPCs em `/rpc/<nome>`; prefixo `is_` não é reservado. As funções e assinaturas
conferidas pela suíte de paridade:

| Função | Assinatura | Retorno | Volatilidade | `SECURITY DEFINER` | EXECUTE |
|---|---|---|---|---|---|
| `is_goty_bolao_open` | `check_edition_year integer` | `boolean` | `STABLE` | sim | `authenticated`, `service_role` |
| `is_goty_personal_open` | `check_edition_year integer` | `boolean` | `STABLE` | sim | `authenticated`, `service_role` |

Os outros dois com o prefixo são `is_admin(check_user_id uuid)` (só `authenticated`) e
`is_catalog_game(target_game uuid)` (também `anon`). Nenhuma função de `public` tem o nome de uma
tabela ou view de `public`.

## Cópia dos dados: `scripts/migration/supabase-to-neon.mjs`

```bash
SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... npm run db:supabase-to-neon -- --dry-run
SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... npm run db:supabase-to-neon -- --execute --truncate-target \
  --identities-out ops-identities.sql --email-map email-map.json --report report.json
```

- Antes de abrir o destino, exige que o papel da origem seja superusuário ou tenha `BYPASSRLS` (o `postgres`
  do Supabase tem) e lê a origem numa transação `REPEATABLE READ READ ONLY` com `row_security = off`: um
  papel sujeito a RLS falharia em vez de copiar só as linhas que enxerga. Escreve o destino numa transação só,
  como `neondb_owner`, o dono das tabelas, sem superusuário e sem `session_replication_role` (que o Neon recusa a
  ele). Só nas tabelas que escreve (as copiadas e `private.deleted_accounts`), desliga os gatilhos habilitados no modo
  padrão (`O`) e torna `DEFERRABLE INITIALLY DEFERRED` as FKs que partem delas. Assim os gatilhos da aplicação não
  repetem efeitos na carga (tabelas derivadas como `private.club_vote_tallies` vêm prontas da origem) e os ciclos de
  FK carregam em qualquer ordem. Gatilhos internos, `ALWAYS`, `REPLICA` e desligados ficam como estão; os `ALWAYS`
  disparam na carga. Os comandos saem do catálogo com cada nome citado por `format('%I')`. Depois das conferências,
  `SET CONSTRAINTS ALL IMMEDIATE` checa todas as FKs adiadas, cada gatilho e FK volta ao estado original, e o script
  compara o catálogo com o de antes: qualquer diferença desfaz a transação. Uma falha antes do `COMMIT` desfaz
  também essas mudanças. O relatório traz quantos gatilhos e FKs foram suspensos em `suspended`.
- Copia todas as tabelas de `public` e `private`, menos `request_limits`,
  `anonymous_request_limits` e `private.explore_cache`. `--skip-push` deixa para trás também a fila
  e as inscrições de push do Postgres; `--skip schema.tabela` deixa qualquer outra.
- Contas com `auth.users.deleted_at` na origem chegam com `profiles.deleted_at` igual e em
  `private.deleted_accounts`, conferidos pelo id antes do `COMMIT`.
- `--truncate-target` esvazia as tabelas copiadas e `private.deleted_accounts` com `TRUNCATE ONLY` em cada uma, sem
  `CASCADE`. Recusa antes de gravar quando uma tabela fora dessa lista (outro schema, ou uma tabela de `--skip`) tem
  FK para alguma delas ou herda de alguma (`pg_inherits`).
- Recusa: destino igual à origem, destino com cara de Supabase (host `*.supabase.co`, schema
  `supabase_migrations` ou `storage.objects`), destino sem o `002`/`003` aplicados, schema com
  colunas diferentes, diferença de funções, policies, gatilhos ou grants (aceite com
  `--allow-schema-drift`; os objetos que só o `003` cria não contam) e destino com linhas sem `--truncate-target`. Um Neon recém-provisionado
  já tem as linhas de referência das migrações, então o ensaio usa `--truncate-target`.
- Reinicia cada sequência copiada com `ALTER SEQUENCE ... RESTART WITH`, dentro da transação: o próximo valor é o
  da origem ou o maior id copiado mais um, o que for maior. Sequências de tabelas puladas ficam como estão.
- Antes do `COMMIT` confere contagem e checksum (`md5` de cada linha em `jsonb`) de todas as tabelas
  copiadas, o próximo valor de cada sequência e linhas órfãs em toda FK. Qualquer diferença desfaz a
  transação e sai com código 1. Recusas saem com código 2.
- `--identities-out` gera o seed do D1 `ops` (`INSERT OR IGNORE INTO auth_identities`, `.sql`, ou
  `.json`) com `legacy_link_allowed = 1` e o e-mail normalizado como em `apps/cf-api`
  (`trim().toLowerCase()`). Ficam de fora contas apagadas, anônimas e sem e-mail, inclusive e-mail só com espaços na
  origem. As sem e-mail aparecem por id em `identities.withoutEmail`, que precisa ficar vazio antes do corte: informe o
  e-mail Google de cada uma no `--email-map` pelo `user_id`.
  `--email-map` aceita um JSON `{ "<user_id ou e-mail atual>": "<e-mail Google>" }`.
  Cada chave precisa corresponder a exatamente uma conta exportada. O script recusa (código 2), antes de gravar no
  destino ou no arquivo de identidades, uma chave sem conta, uma chave de conta apagada, anônima ou sem perfil, duas
  chaves para a mesma conta, uma chave repetida no texto do arquivo, um valor que não seja um e-mail (em branco
  inclusive, para não tirar do seed quem tinha e-mail), um arquivo que não seja um objeto JSON de textos e um caminho
  vazio. A recusa lista as chaves no formato de `user_id` e só conta as outras. Com
  `--email-map`, o `--dry-run` confere as chaves mesmo sem `--identities-out`.
- `identities.needsGoogleEmail`, no resumo e no relatório, lista os `user_id` que não se ligam com o e-mail exportado. Um
  e-mail entra na lista quando não é `gmail.com` nem `googlemail.com` (a mesma lista de `GOOGLE_MAIL_DOMAINS` em
  `apps/cf-api/src/auth/store.ts`, conferida por teste) ou quando tem um trecho `+...` antes do `@`. O Google devolve o
  endereço da conta sem esse trecho (inferido, não testado com uma conta real), e o Worker compara o texto exato. Um
  e-mail de outro domínio só se liga se o Google mandar o `hd` do Workspace igual ao domínio. Sem isso, o login com o
  e-mail exportado falha com `identity_conflict`, e o login com um endereço que não está no seed cria uma conta vazia.
  Informe no `--email-map` o endereço exato que a conta Google mostra, com os mesmos pontos: o script não detecta um
  ponto a mais ou a menos.
- E-mails só aparecem na saída com `--show-emails`. O arquivo de `--identities-out` só é gravado depois de todas as
  recusas (no `--execute`, depois do `COMMIT`) e fica com modo `600`, mesmo que já existisse com outro modo.

## Testes

`npm run test:parity` sobe dois Postgres 17 descartáveis. O primeiro tem a origem no formato do Supabase. O
segundo imita o Neon hospedado: o superusuário é `cloud_admin` e não existe papel `postgres`, `auth` e o
`pg_session_jwt` simulado (`tests/parity/pg_session_jwt/`, com o contrato de `auth.session()`, `auth.user_id()`,
`auth.uid()` e `auth.jwt()` em modo JWK, corpos analisados na criação como as funções nativas da extensão) pertencem a
`cloud_admin`, só `neondb_owner` tem `USAGE` em `auth`, e `anonymous`, `authenticated` e `authenticator` existem antes
do `001`, sem `ADMIN OPTION` para o dono, com `authenticator` membro de `authenticated` como no gateway.
O `install.sh` prepara dois bancos como `neondb_owner` (sem superusuário), reaplica `001..004` para provar a idempotência, e a suíte roda `tests/parity/*.test.ts` com tokens
emitidos pelo próprio `apps/cf-api/src/auth/tokens.ts`. `neon-data-api.test.ts` roda numa transação desfeita no fim e
abre também a sessão do gateway sem JWK (login `authenticator`, `SET LOCAL ROLE authenticated`, claims verificadas em
`request.jwt.claims`), com os casos negativos de papel, claim e conta excluída. Outro teste, numa transação desfeita,
troca no catálogo `auth.session()` por uma função C de biblioteca inexistente. Sem JWK, a sessão do gateway e um
login direto precisam responder sem carregá-la, e as claims seguem intactas. Com JWK, `auth_compat.uid()` precisa
chegar à extensão;
`neon-lifecycle.test.ts` confirma cada passo em conexões separadas (sessão anterior à exclusão, corrida entre
exclusão do dono e resgate ou aceite de convite, contas excluídas fora de busca, explorar, clubes, seguidores e
convites, `ensure_profile`, `UPDATE profiles`, diário, `club_settings`, `club_comments` e GOTY com a exclusão aberta,
escrita que segura `FOR UPDATE` sem `40P01`, dono de clube arquivado ou só com conta excluída, criador de jogo próprio,
`sub` forjado sem JWK e token anterior à exclusão) e roda depois dele. Um teste aplica o `001` como um dono sem
superusuário, com os papéis da API criados sem `ADMIN OPTION` para ele.
`supabase-to-neon.test.ts` executa a cópia como `neondb_owner`. O teste usa `cloud_admin` para preparar
cenários que exigem superusuário, consultar o destino, conferir os resultados e remover objetos de teste.
