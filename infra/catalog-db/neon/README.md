# Neon `clube-cgdb`

The catalog (`cgdb` schema, 25 tables) lives in its own Neon Free project, `clube-cgdb` in `aws-sa-east-1` on Postgres
17, apart from the club's database. The site reads it through `CATALOG_DATABASE_URL`. It was copied from Supabase once;
the copy still in Supabase is stale, so never load it over `clube-cgdb`.

| File | What it holds |
| --- | --- |
| `001_cgdb_schema.sql` | `supabase/migrations/20261203010000_cgdb_schema.sql` without the Supabase roles (`anon`, `authenticated`, `service_role`), with `pg_trgm` in schema `extensions`, `catalog_publisher` granted to the connecting owner instead of `postgres`, and a guard on `catalog_web` (below) |
| `002_search_and_sort_indexes.sql` | `published_games_release` (`20261203200000_release_dates.sql`) and the search and sort indexes of `20261213121000_cgdb_search_indexes.sql` |
| `003_announcements.sql` | The Anúncios and Futuros indexes of `20261215120000_cgdb_announcements.sql` (`published_games_announced`, `published_games_upcoming`) |

The files are idempotent and carry no transaction control, so apply them in one transaction, as the owner on the direct
host (not `-pooler`):

```sh
(cd infra/catalog-db/neon && psql "$TARGET_DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 \
  -f 001_cgdb_schema.sql -f 002_search_and_sort_indexes.sql -f 003_announcements.sql)
```

`tests/sql/cgdb-neon-schema.test.ts` applies them to a throwaway Postgres 17 and checks that they build the same
`cgdb` schema as `supabase/migrations` plus the visitors' `SELECT` on `production_game_links`, that searches use the
indexes and that `catalog_web` can do only what the site needs
(`bash tests/sql/run-throwaway.sh tests/sql/cgdb-neon-schema.test.ts`).

## Production

1. Create the Neon project `clube-cgdb` (`aws-sa-east-1`, Postgres 17, scale to zero after 5 minutes). Create the
   login role `catalog_web` with SQL on the owner connection, never in the Neon console or API: Neon makes every role
   created there a member of `neon_superuser`, which reads and writes every table regardless of the grants below.

   ```sql
   CREATE ROLE catalog_web LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT
     CONNECTION LIMIT 40 PASSWORD '<at least 60 bits of entropy>';
   ```

   If the files above ran first, `catalog_web` already exists as `NOLOGIN`: give it the login with
   `ALTER ROLE catalog_web LOGIN PASSWORD '<…>';` instead. If a role was already made in the Neon console, delete it in
   the console and recreate it with the SQL above on the owner connection (the console assigns `neon_superuser`,
   `BYPASSRLS` and `REPLICATION` under `cloud_admin`, which the owner role cannot alter or revoke). `001_cgdb_schema.sql`
   refuses while `catalog_web` is `SUPERUSER`, `REPLICATION` or `BYPASSRLS`, or belongs to any role
   but `catalog_app`; it resets `CREATEDB`, `CREATEROLE`, `NOINHERIT` and the connection limit, grants it `catalog_app`
   and sets its `search_path` (`cgdb, extensions`), `statement_timeout` (5 s) and `idle_in_transaction_session_timeout`
   (10 s).

   `catalog_web` then reads `catalog_index`, `published_games`, `external_game_ids`, `catalog_jobs` and
   `catalog_demand`, and writes only `INSERT (game_id)` on `catalog_jobs`, `INSERT` on `catalog_demand` and
   `UPDATE (demand)` on `catalog_index`. It also reads four columns of `production_game_links`, which give signed-out
   visitors the club's ids for the old games. Every other `cgdb` table, column and write answers `42501`.
2. Apply the files above, then copy the rows from the current `clube-cgdb`, both URLs as the owner on the direct host,
   with `pg_dump` 17 or newer. First stop catalog loads, `catalog:link-production`, `catalog:release-dates` and
   `map-catalog`. The site keeps writing requests for games (`catalog_jobs`, `catalog_demand`, `catalog_index.demand`)
   to the old database until step 3 is live, and those written after the dump are lost: do both in a quiet hour. Rows
   that already exist in the new database make the copy fail and roll back; nothing is ever emptied.

   ```sh
   DUMP="$(mktemp)"
   pg_dump "$CURRENT_CGDB_URL" --data-only --schema=cgdb -f "$DUMP" &&
     psql "$TARGET_DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 -f "$DUMP" &&
     psql "$TARGET_DATABASE_URL" -X -c 'ANALYZE'
   rm -f "$DUMP"
   ```

   The daily backup does not cover `clube-cgdb`. If it is gone, the only full recovery is Neon's own restore, within
   the project's history window. `npm run catalog:load-cgdb` alone rebuilds only `catalog_index`, `published_games` and
   `external_game_ids`, without the club's links.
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
