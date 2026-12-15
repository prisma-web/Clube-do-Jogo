# Neon `clube-cgdb`

The catalog (`cgdb` schema, 25 tables) leaves the Supabase project for its own Neon Free project, `clube-cgdb` in
`aws-sa-east-1` on Postgres 17, so catalog searches stop competing with the app on the Supabase Nano and the catalog
compute can sleep on its own. The site keeps reading it through `CATALOG_DATABASE_URL` with the same queries: the
schema, its roles and `search_path` are the ones in Supabase.

| File | What it holds |
| --- | --- |
| `001_cgdb_schema.sql` | `supabase/migrations/20261203010000_cgdb_schema.sql` without the Supabase roles (`anon`, `authenticated`, `service_role`), with `pg_trgm` in schema `extensions`, `catalog_publisher` granted to the connecting owner instead of `postgres`, and a guard on `catalog_web` (below) |
| `002_search_and_sort_indexes.sql` | `published_games_release` (`20261203200000_release_dates.sql`) and the search and sort indexes of `20261213121000_cgdb_search_indexes.sql` |
| `003_announcements.sql` | The Anúncios and Futuros indexes of `20261215120000_cgdb_announcements.sql` (`published_games_announced`, `published_games_upcoming`) |

The files are idempotent and carry no transaction control; `scripts/migration/cgdb-to-neon.mjs --apply-schema` runs
them inside its own transaction. A change to the Supabase `cgdb` schema needs the same change here until Supabase no
longer holds the catalog.

## `npm run db:cgdb-to-neon`

`SOURCE_DATABASE_URL` is the Supabase session pooler as `postgres`; `TARGET_DATABASE_URL` is the `clube-cgdb` owner
(the direct host, not `-pooler`).

```sh
SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... npm run db:cgdb-to-neon -- --apply-schema
SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... npm run db:cgdb-to-neon -- --execute --apply-schema --report cgdb.json
```

| Option | Effect |
| --- | --- |
| `--dry-run` (default) | Plans only. With `--apply-schema` the schema is applied and rolled back |
| `--execute` | Copies every `cgdb` table in one target transaction, verifies, commits, then runs `ANALYZE` (`published_games` and `catalog_index` first) |
| `--apply-schema` | Applies the files above in the same target transaction first |
| `--truncate-target` | Lets `--execute` replace a target that already holds rows |
| `--report <file>` | Writes the full JSON report |

Before it writes anything the script refuses (exit `2`):

- a target on a Supabase host (`*.supabase.co`, `*.pooler.supabase.com`), a target that is the source, a target
  holding Supabase schemas (`supabase_migrations`, `storage`, `auth.users`) or the app schema (`public.profiles`);
- a source role without `SUPERUSER` or `BYPASSRLS`. The source reads in one `REPEATABLE READ READ ONLY` snapshot
  with `row_security = off`, so a policy can never hide rows silently;
- any difference between source and target in a `cgdb` column (type, nullability, default, generated, identity), a
  constraint, an index or a `catalog_*` grant the source has, and any missing search index;
- a target with rows, unless `--truncate-target` is passed. Truncation is one `TRUNCATE ONLY a, ONLY b, …` of the
  catalog tables without `CASCADE`, refused while a table outside `cgdb` holds a foreign key to them or inherits
  from them.

Rows are copied in foreign key order, 1,000 at a time, each column as its Postgres text form, so array bounds
(`[0:1]={…}` aliases), `numeric` and `jsonb` arrive unchanged. Owned sequences restart with `ALTER SEQUENCE … RESTART
WITH GREATEST(source next value, MAX(column) + 1)`, which rolls back with the transaction. Before `COMMIT` every table's
row count and checksum (md5 over each row's columns as text) must equal the source's; any difference rolls the whole
copy back, truncation included, and exits `1`.

## Production

1. Create the Neon project `clube-cgdb` (`aws-sa-east-1`, Postgres 17, scale to zero after 5 minutes). Create the
   login role `catalog_web` with SQL on the owner connection, never in the Neon console or API: Neon makes every role
   created there a member of `neon_superuser`, which reads and writes every table regardless of the grants below.

   ```sql
   CREATE ROLE catalog_web LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT
     CONNECTION LIMIT 40 PASSWORD '<at least 60 bits of entropy>';
   ```

   If `--apply-schema` ran first, `catalog_web` already exists as `NOLOGIN`: give it the login with
   `ALTER ROLE catalog_web LOGIN PASSWORD '<…>';` instead. If a role was already made in the Neon console, delete it in
   the console and recreate it with the SQL above on the owner connection (the console assigns `neon_superuser`,
   `BYPASSRLS` and `REPLICATION` under `cloud_admin`, which the owner role cannot alter or revoke). `--apply-schema`
   refuses (and rolls back) while `catalog_web` is `SUPERUSER`, `REPLICATION` or `BYPASSRLS`, or belongs to any role
   but `catalog_app`; it resets `CREATEDB`, `CREATEROLE`, `NOINHERIT` and the connection limit, grants it `catalog_app`
   and sets its `search_path` (`cgdb, extensions`), `statement_timeout` (5 s) and `idle_in_transaction_session_timeout`
   (10 s).

   `catalog_web` then reads `catalog_index`, `published_games`, `external_game_ids`, `catalog_jobs` and
   `catalog_demand`, and writes only `INSERT (game_id)` on `catalog_jobs`, `INSERT` on `catalog_demand` and
   `UPDATE (demand)` on `catalog_index`. It also reads four columns of `production_game_links`, which give signed-out
   visitors the club's ids for the old games. Every other `cgdb` table, column and write answers `42501`.
2. Dry run, then `--execute --apply-schema` as above, during a quiet hour (the copy is a snapshot: catalog writes
   after it starts stay in Supabase).
3. Point `CATALOG_DATABASE_URL` in Vercel at `catalog_web` on the `clube-cgdb` pooler host
   (`ep-…-pooler.<region>.aws.neon.tech`, `sslmode=verify-full`) and redeploy.

   The Neon pooler rejects the `-c role=catalog_app` startup option that `apps/web/src/lib/catalog-pool.ts` sends
   elsewhere (`08P01 unsupported startup parameter in options: role`). On that host the site sends no `options` and
   keeps the session as `catalog_web`: its grants come from `INHERIT` membership in `catalog_app`, and its
   `search_path` and `statement_timeout` from the role settings above. `statement_timeout` (5 s) still travels in
   the startup packet, which the pooler accepts. The site refuses any other login on the pooler host before
   connecting, so the owner never serves the catalog there. The host is the one `pg` resolves from the URL, a
   `?host=` parameter included; Supabase, local and direct Neon hosts keep the role option.

   After the redeploy, a catalog search answers, and `SELECT current_user, session_user, current_setting('search_path')`
   through the pooler as `catalog_web` returns `catalog_web`, `catalog_web`, `cgdb, extensions`.
4. Before Cloudflare mode goes on, a target created before that grant existed needs it once, as the owner:

   ```sql
   GRANT SELECT (catalog_id, game_id, previous_game, reverted_at) ON cgdb.production_game_links TO catalog_app;
   ```

   Without it signed-out catalog pages answer `503`, and `npm run catalog:check-cgdb` fails until it is granted.
   The links must also be the ones members use. Both queries return the same row, the first on the club's database and
   the second on `clube-cgdb`:

   ```sql
   SELECT count(*), md5(string_agg(catalog_id || '>' || game_id, ',' ORDER BY catalog_id))
   FROM public.catalog_game_links WHERE catalog_id <> game_id;

   SELECT count(*), md5(string_agg(catalog_id || '>' || game_id, ',' ORDER BY catalog_id))
   FROM cgdb.production_game_links WHERE reverted_at IS NULL AND catalog_id <> game_id;
   ```

   `apps/operations-worker/src/map-catalog.ts` writes both sides of a new link: the club's first, then, once that is
   committed, `clube-cgdb`'s. It refuses a pair that either side already maps elsewhere and, run again, completes a
   missing half.
5. After seven days without catalog errors, a later migration drops `cgdb` from Supabase.

`tests/sql/cgdb-to-neon.test.ts` runs the script between two databases of a throwaway Postgres 17
(`bash tests/sql/run-throwaway.sh tests/sql/cgdb-to-neon.test.ts`).
