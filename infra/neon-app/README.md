# Neon `clube-app`: camada de compatibilidade SQL (PR N4a)

Estes arquivos preparam um Postgres 17 do Neon para rodar o schema atual do app (o mesmo de
`supabase/migrations/`) sem nenhuma tabela de `auth.*` do Supabase, autenticado pelos JWTs ES256 do
`apps/cf-api` via Neon Data API (`pg_session_jwt`). Nada aqui roda em produção do Supabase: o
`db-migrations.yml` só aplica `supabase/migrations/`.

## Ordem de aplicação

Cada arquivo é idempotente e pode ser reaplicado. Rode cada um numa conexão nova de `psql`, porque o
`001` muda o `search_path` do banco.

1. Ligue a Data API no projeto (instala `pg_session_jwt`) e registre a JWKS do `apps/cf-api`. A Data API
   hospedada do Neon valida o JWT ES256 externo contra essa JWKS no proxy, antes do Postgres, e entrega as claims
   verificadas ao `pg_session_jwt` por dentro: o proxy abre a conexão com a sua própria `pg_session_jwt.jwk`
   (GUC de contexto `backend`, que a sessão não altera) e chama `auth.jwt_session_init` com um token que ele
   mesmo assina. Por isso a chave EC do `cf-api` não aparece em `pg_session_jwt.jwk`.
2. `001_neon_auth_compat.sql`: papéis `anon`, `authenticated`, `service_role` (e concessão a
   `authenticator`, `pgrst_authenticator`, `anonymous` e ao dono quando existem), schema `extensions`
   com `uuid-ossp` e `pgcrypto`, privilégios padrão iguais aos do Supabase, publicação
   `supabase_realtime`, `auth.jwt()`, `auth.uid()` e `auth.role()`. Num banco ainda sem
   `public.profiles`, cria `auth.users`, `auth.sessions` e `auth.mfa_factors` vazias só para as
   migrações históricas aplicarem.
3. O schema do app: `source scripts/sql-steps.sh && apply_sql_steps . psql -X -q -v ON_ERROR_STOP=1 "$URL"`.
   Os seeds de ciclo são necessários para as migrações antigas aplicarem; o `--truncate-target` da
   cópia apaga essas linhas.
4. `002_detach_auth_users_fks.sql`: reancora em `public.profiles(id)` toda FK que apontava para
   `auth.users` (mesmas ações `ON DELETE`/`ON UPDATE`), reescreve `apply_log`, `log_from_status` e
   `trending_signals` para ler `public.profiles`, cria `profiles.deleted_at` e `private.deleted_accounts`,
   troca `session_assured()` e `list_own_sessions()`,
   falha se sobrar função, view ou policy lendo `auth.users`, `auth.sessions` ou `auth.mfa_factors`
   e por fim remove essas três tabelas.
5. `003_neon_profile_lifecycle.sql`: `ensure_profile`, `delete_user_account_data`, `private.deleted_account_ids()`,
   a policy restritiva `hide_deleted_accounts`, os gatilhos `neon_guard_deleted_profile` e `neon_live_actor` e o
   filtro de contas excluídas nas funções `SECURITY DEFINER` que listam pessoas (lista em "Contas excluídas na
   leitura"). O filtro é um ajuste textual na definição atual de cada função, e a policy e o gatilho de ator são
   criados para cada tabela com FK para `profiles`: reaplique o `003` depois de qualquer migração que recrie uma
   dessas funções ou crie uma tabela com FK para `profiles`. Se a definição mudar a ponto de o trecho esperado não
   aparecer uma vez só, ou se uma tabela com FK `CASCADE` para `profiles` estiver sem RLS, o `003` falha em vez de
   seguir sem o filtro.

Depois rode `npm run db:supabase-to-neon` (veja abaixo).

## Decisões

- **`auth.jwt()` e `auth.uid()`**: se o `pg_session_jwt` já traz essas funções (versões recentes),
  ficam as dele. Se não traz, o `001` cria versões que leem `auth.session()`. Com a extensão instalada
  (`pg_extension`), nada do `001` lê o GUC `request.jwt.claims`, que qualquer sessão pode alterar: sem
  `pg_session_jwt.jwk` configurada, `auth.jwt()` devolve `{}`, `auth.role()` devolve `anon` e
  `session_assured()` devolve `false`, mesmo que o `auth.session()` da extensão caia no GUC. Só sem a extensão
  (teste local, PostgREST puro) o `001` lê `request.jwt.claims`. A escolha acontece na aplicação do arquivo:
  reaplique o `001` depois de ligar a Data API.
- **`auth.role()`**: `service_role` quando o papel da requisição é `service_role`, ou quando quem
  chama não é `anon`/`authenticated` e o JWT diz `service_role`. Um `authenticated` com claim
  `service_role` continua `authenticated`. Fora disso, `authenticated` quando há `auth.uid()`, senão
  `anon`.
- **`session_assured()`**: com login só Google não há TOTP próprio nem `auth.sessions`. Exige um
  `sub` UUID válido e um `sid` (ou `session_id`) no JWT verificado, a JWK configurada quando o
  `pg_session_jwt` está instalado, e que a conta não esteja em `private.deleted_accounts` nem tenha
  `profiles.deleted_at`. A revogação mora no D1 `ops` e o access token dura 15 minutos, mas um token emitido
  antes da exclusão perde o acesso no mesmo instante: a policy restritiva `session_assurance` de cada tabela
  e as RPCs param de aceitá-lo.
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
  enfileiram), depois trava, em ordem de id, os clubes em que a pessoa é dona ativa (o mesmo `clubs FOR UPDATE` de `redeem_club_invite` e
  `accept_club_invite`), e só então confere os membros: recusa quem ainda é dono ativo de clube com outros
  membros ativos. Um resgate de convite em andamento termina antes e faz a exclusão recusar; um resgate que
  chega depois encontra o clube arquivado, porque a exclusão arquiva os clubes que ficariam sem dono. Grava o id
  em `private.deleted_accounts` (em todo resultado, inclusive `absent`) e esvazia `private.explore_cache`. Referências `NO ACTION` viram `NULL` quando a
  coluna aceita, senão a linha sai (convites enviados, denúncias feitas, pedido de exclusão). Sem
  histórico de auditoria `RESTRICT` (`role_events.changed_by`, `club_cycle_events.performed_by`),
  apaga o perfil e o cascata leva o resto. Com histórico, apaga todos os dados da pessoa, mantém o
  perfil como `Conta excluída` com `deleted_at` e confere que nada mais aponta para ela.
- **Contas excluídas na leitura**: vale para as anonimizadas pela exclusão e para as que a cópia traz com
  `auth.users.deleted_at` (estas mantêm os dados, só marcados). `private.deleted_account_ids()` (`SECURITY DEFINER`)
  junta `private.deleted_accounts` e `profiles.deleted_at`. A policy `RESTRICTIVE` `hide_deleted_accounts`
  (`SELECT`, `anon` e `authenticated`) esconde a linha de `profiles` e, em toda tabela com FK `ON DELETE CASCADE`
  para `profiles` (`game_logs`, `game_lists`, `club_memberships`, `user_follows`, `votes`, `club_messages`…), toda
  linha em que alguma dessas colunas é uma conta excluída. Isso cobre as funções `SECURITY INVOKER`
  (`club_member_list`, `my_club_cards`, `follow_suggestions`, `friend_activity`, `explore_friends`). As
  `SECURITY DEFINER` não passam por RLS e recebem o filtro: `hidden_profile_ids` (e com ela as policies
  `profile_access`, `goty_circle_ids` e `suggested_people`), `my_followee_ids`, `friend_ids`, `social_profile_ids`,
  `visible_profile_ids`, `readable_library_user_ids` (e `can_read_library`), `listed_people`, `suggested_people`,
  `follow_counts` (devolve `NULL` para a conta excluída e não a conta nos números dos outros), `profile_follows`,
  `my_follow_requests`, `club_vote_participation`, `preview_club_invite`, `explore_home` (também para `anon`) e
  `explore_home_shared`. `public_profile` devolve `NULL`, `can_view_profile` devolve `false` e `follow_user` recusa
  um perfil com `deleted_at`. O histórico de clube que uma conta copiada como excluída deixou (votos já contados no
  ranking, mensagens, presenças) continua nas funções `SECURITY DEFINER` desse histórico; nas `SECURITY INVOKER` o
  autor aparece sem perfil. `profiles.email` segue sem `SELECT` para `anon` e `authenticated`.
- **Escritas durante uma exclusão**: `neon_guard_deleted_profile` (`BEFORE INSERT OR UPDATE` em `profiles`) recusa
  criar um perfil cujo id está em `private.deleted_accounts` sem `deleted_at`, limpar `deleted_at` e qualquer
  `UPDATE` de `anon`/`authenticated` num perfil com `deleted_at`. Um `UPDATE profiles` que esperava a trava da
  exclusão reavalia a linha nova e cai nesse gatilho em vez de sobrescrever `Conta excluída`.
  `neon_live_actor` (`BEFORE INSERT OR UPDATE` em toda tabela com FK para `profiles`) roda só quando quem chama é
  `anon`/`authenticated`, também dentro de funções `SECURITY DEFINER`: trava o perfil de `auth.uid()` com
  `FOR KEY SHARE` (a trava que a FK já toma, na mesma ordem) e recusa (`42501`, `Account deleted`) se ele tem
  `deleted_at` ou está em `private.deleted_accounts`. Uma escrita que começa com a exclusão aberta espera o `COMMIT`
  dela e falha; uma que começou antes faz a exclusão esperar e é apagada por ela. `accept_club_invite` e
  `accept_club_invite_outcome` esperam o `clubs FOR UPDATE` da exclusão e encontram o clube arquivado
  (`Unavailable club`). Escritas que só apontam para outra pessoa (avisos, snapshots de ciclo) não são barradas.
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
  papel sujeito a RLS falharia em vez de copiar só as linhas que enxerga. Escreve o destino numa transação só, com
  `session_replication_role = replica` (gatilhos e FKs desligados durante a carga; tabelas derivadas
  como `private.club_vote_tallies` vêm prontas da origem).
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
  (`trim().toLowerCase()`). Ficam de fora contas apagadas, anônimas e sem e-mail (estas listadas por
  id no relatório). `--email-map` aceita um JSON `{ "<user_id ou e-mail atual>": "<e-mail Google>" }`.
  E-mails só aparecem na saída com `--show-emails`. O arquivo só é gravado depois de todas as recusas (no
  `--execute`, depois do `COMMIT`) e fica com modo `600`, mesmo que já existisse com outro modo.

## Testes

`npm run test:parity` sobe um Postgres 17 descartável, prepara uma origem no formato do Supabase e
dois bancos Neon (`pg_session_jwt` simulado em `tests/parity/pg_session_jwt/`, com o contrato de
`auth.session()`, `auth.user_id()`, `auth.uid()` e `auth.jwt()` em modo JWK), aplica `001..003` (e
de novo, para provar a idempotência) e roda `tests/parity/*.test.ts` com tokens emitidos pelo próprio
`apps/cf-api/src/auth/tokens.ts`. `neon-data-api.test.ts` roda numa transação desfeita no fim;
`neon-lifecycle.test.ts` confirma cada passo em conexões separadas (sessão anterior à exclusão, corrida entre
exclusão do dono e resgate ou aceite de convite, contas excluídas fora de busca, explorar, clubes e seguidores,
`ensure_profile`, `UPDATE profiles` e diário que começam com a exclusão aberta) e roda depois dele.
