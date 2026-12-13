# Neon `clube-app`: camada de compatibilidade SQL (PR N4a)

Estes arquivos preparam um Postgres 17 do Neon para rodar o schema atual do app (o mesmo de
`supabase/migrations/`) sem nenhuma tabela de `auth.*` do Supabase, autenticado pelos JWTs ES256 do
`apps/cf-api` via Neon Data API (`pg_session_jwt`). Nada aqui roda em produção do Supabase: o
`db-migrations.yml` só aplica `supabase/migrations/`.

## Ordem de aplicação

Cada arquivo é idempotente e pode ser reaplicado. Rode cada um numa conexão nova de `psql`, porque o
`001` muda o `search_path` do banco.

1. Ligue a Data API no projeto (instala `pg_session_jwt`) e registre a JWKS do `apps/cf-api`.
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
   `trending_signals` para ler `public.profiles`, troca `session_assured()` e `list_own_sessions()`,
   falha se sobrar função, view ou policy lendo `auth.users`, `auth.sessions` ou `auth.mfa_factors`
   e por fim remove essas três tabelas.
5. `003_neon_profile_lifecycle.sql`: `profiles.deleted_at`, `ensure_profile` e
   `delete_user_account_data`.

Depois rode `npm run db:supabase-to-neon` (veja abaixo).

## Decisões

- **`auth.jwt()` e `auth.uid()`**: se o `pg_session_jwt` já traz essas funções (versões recentes),
  ficam as dele. Se não traz, o `001` cria versões que leem `auth.session()`, nunca o GUC
  `request.jwt.claims`, que qualquer sessão pode alterar. Sem a extensão (teste local, PostgREST
  puro) o `001` lê `request.jwt.claims`. A escolha acontece na aplicação do arquivo: reaplique o
  `001` depois de ligar a Data API.
- **`auth.role()`**: `service_role` quando o papel da requisição é `service_role`, ou quando quem
  chama não é `anon`/`authenticated` e o JWT diz `service_role`. Um `authenticated` com claim
  `service_role` continua `authenticated`. Fora disso, `authenticated` quando há `auth.uid()`, senão
  `anon`.
- **`session_assured()`**: com login só Google não há TOTP próprio nem `auth.sessions`. Basta um
  `sub` UUID válido e um `sid` (ou `session_id`) no JWT verificado. A revogação mora no D1 `ops`:
  o access token dura 15 minutos.
- **`list_own_sessions()`**: devolve só a sessão atual, montada do JWT (`sid`, `iat`), até o app
  listar sessões pelo `apps/cf-api`.
- **FKs**: reancorar em `profiles` mantém a integridade e o efeito cascata que a exclusão de
  `auth.users` tinha. `profiles_id_fkey` só é removida.
- **`ensure_profile(p_user_id, p_display_name, p_avatar_url)`**: chamada pelo `service_role` no
  primeiro login Google, ou pela própria pessoa com sessão válida. Cria o perfil como o antigo
  gatilho `handle_new_user` (nome padrão `Membro`, avatar validado, e-mail do JWT quando é a própria
  pessoa) e nunca altera um perfil existente. Recusa um perfil anonimizado.
- **`delete_user_account_data(p_user_id)`**: só `service_role` ou o dono do banco. Recusa quem ainda
  é dono ativo de clube com outros membros ativos. Referências `NO ACTION` viram `NULL` quando a
  coluna aceita, senão a linha sai (convites enviados, denúncias feitas, pedido de exclusão). Sem
  histórico de auditoria `RESTRICT` (`role_events.changed_by`, `club_cycle_events.performed_by`),
  apaga o perfil e o cascata leva o resto. Com histórico, apaga todos os dados da pessoa, mantém o
  perfil como `Conta excluída` com `deleted_at` e confere que nada mais aponta para ela.
- **`trending_signals`**: elegíveis são perfis com `created_at` anterior ao corte, sem
  `deleted_at` e sem perfil trancado. Perfis anteriores a `migration_monthly_club.sql` têm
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

- Lê a origem numa transação `REPEATABLE READ READ ONLY` e escreve o destino numa transação só, com
  `session_replication_role = replica` (gatilhos e FKs desligados durante a carga; tabelas derivadas
  como `private.club_vote_tallies` vêm prontas da origem).
- Copia todas as tabelas de `public` e `private`, menos `request_limits`,
  `anonymous_request_limits` e `private.explore_cache`. `--skip-push` deixa para trás também a fila
  e as inscrições de push do Postgres; `--skip schema.tabela` deixa qualquer outra.
- Recusa: destino igual à origem, destino com cara de Supabase (host `*.supabase.co`, schema
  `supabase_migrations` ou `storage.objects`), destino sem o `002`/`003` aplicados, schema com
  colunas diferentes, diferença de funções, policies, gatilhos ou grants (aceite com
  `--allow-schema-drift`) e destino com linhas sem `--truncate-target`. Um Neon recém-provisionado
  já tem as linhas de referência das migrações, então o ensaio usa `--truncate-target`.
- Antes do `COMMIT` confere contagem e checksum (`md5` de cada linha em `jsonb`) de todas as tabelas
  copiadas, o valor de cada sequência e linhas órfãs em toda FK. Qualquer diferença desfaz a
  transação e sai com código 1. Recusas saem com código 2.
- `--identities-out` gera o seed do D1 `ops` (`INSERT OR IGNORE INTO auth_identities`, `.sql`, ou
  `.json`) com `legacy_link_allowed = 1` e o e-mail normalizado como em `apps/cf-api`
  (`trim().toLowerCase()`). Ficam de fora contas apagadas, anônimas e sem e-mail (estas listadas por
  id no relatório). `--email-map` aceita um JSON `{ "<user_id ou e-mail atual>": "<e-mail Google>" }`.
  E-mails só aparecem na saída com `--show-emails`; o arquivo é gravado com modo `600`.

## Testes

`npm run test:parity` sobe um Postgres 17 descartável, prepara uma origem no formato do Supabase e
dois bancos Neon (`pg_session_jwt` simulado em `tests/parity/pg_session_jwt/`, com o contrato de
`auth.session()`, `auth.user_id()`, `auth.uid()` e `auth.jwt()` em modo JWK), aplica `001..003` (e
de novo, para provar a idempotência) e roda `tests/parity/*.test.ts` com tokens emitidos pelo próprio
`apps/cf-api/src/auth/tokens.ts`.
