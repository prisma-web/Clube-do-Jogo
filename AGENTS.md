# Clube do Jogo

Next.js in this repo is newer than most references: check `node_modules/next/dist/docs/` before
relying on an API, and heed deprecation notices.

## Production data safety

The Supabase project is a live production database with real data that must be preserved.

- Every schema change is an incremental migration from the current live schema; never recreate,
  reset, truncate, reseed or replace the production database.
- Before applying migrations, compare local and remote migration history and inspect every pending
  statement for destructive or irreversible operations.
- Prefer additive, idempotent, backwards-compatible changes. A genuinely destructive change is a
  staged migration with explicit backfill and verification before old structures are removed.
- Never run `supabase db reset`, destructive SQL or broad data cleanup against the linked project.
- Take a backup (or establish another recoverable path) before any migration with data risk.
- After applying migrations, verify migration history, critical table counts and affected flows.
- CI applies migrations, not people. On merge to `master`, `.github/workflows/db-migrations.yml`
  applies to the Neon `clube-app` each file in `supabase/migrations/` that `app_migrations.history`
  does not record, one transaction per file: the file rewritten by `infra/neon-app/rewrite.pl`, then
  `infra/neon-app/002`, `003` and `004`, then the history row. Write migrations as before (`auth.uid()`,
  `auth.users`); never apply one by hand. The frozen Supabase project receives none. The gate refuses a
  migration that changes an object those three files define, because CI would restore their version:
  change the file too and add `-- ci: neon-layer-updated <what changed>` to the migration.
- The Vercel deploy of the same merge runs at the same time as the migration, in no fixed order.
  Every migration must work with the code that is live before the merge, and the merged code must
  work before the migration lands.
- `scripts/migrations-gate.mjs` refuses to apply when production records no history, when a pending
  file is older than the newest recorded version (unless its version is in `LATE_MIGRATIONS`, for
  files that were merged but never applied), or when a pending file is destructive (the
  `DESTRUCTIVE_RULES` table: DROP of objects, columns or constraints not re-added, ALTER COLUMN
  TYPE, RENAME, TRUNCATE, DELETE, UPDATE without WHERE, dynamic `EXECUTE` in a DO block or
  routine, and more). For an intended destructive change, add a line
  `-- ci: destructive-approved <reason>` naming what the statement does and why it is safe on
  production data. Transaction control, psql meta-commands and unparsable files cannot be approved.
- CI takes no dump. Before merging a migration with data risk, take the backup in
  `docs/deploy-runbook.md`, "Backup e restauração".

## Deploying

Production changes (Supabase dashboard, Vercel settings, the backup before a migration merge) are
collected in `docs/deploy-runbook.md`. Follow its section when you do one of them, and add to it any new
step that only production needs.

## Lab

`npm run lab:verify` runs every layer on committed code against a local stack of synthetic data and writes an evidence
folder that `npm run lab:audit -- <folder>` re-checks offline. Read `docs/lab.md` before running it, and attach the
passing folder when asking for review. `npm run lab:down` stops what it started.

## Release notes

Every PR either adds a release note in `updates/notes/<slug>.json` for each change a member notices,
or carries the label `sem-novidade`. The `release-note` check enforces it. Write notes with the
`release-note` skill (`.agents/skills/release-note/SKILL.md`).

## Web and app parity

The web and the app are one product: the same rules, flows, copy and look in every theme, with each built the way
its platform does best. The app never ports a web imitation of something the phone does natively. Read
`docs/app-nativo.md` before changing anything a member sees, and change both apps in the same PR or record what waits.

## Repository map

One npm workspace. Write shared logic once in a package; do not copy it into the other app.
`npm run lint` (root `eslint.config.mjs`) enforces the boundaries below and, everywhere, the
rule that only tool directives may be comments.

- `apps/web` (`@clube/web`): the Next.js site. Pages and components in `src/app` and
  `src/components`; route handlers in `src/app/api/**/route.ts`; server and browser
  infrastructure in `src/lib` (Supabase clients in `src/lib/supabase/`, club scope, push, catalog,
  notes sync). `src/proxy.ts` authenticates every gated `/api` route once (`requestIdentity` +
  `api_gate`).
- `apps/mobile` (`@clube-do-jogo/mobile`): the Expo app. Routes in `src/app` (Expo Router, at the
  web's paths), screens in `src/areas/<area>`, the UI kit in `src/ui`, everything imported as `@/…`;
  layout and local builds in `apps/mobile/README.md`. It must not import `apps/web`.
- `packages/client` (`@clube-do-jogo/client`): session context, query keys and data hooks shared by
  both apps, without React Native.
- `packages/domain` (`@clube-do-jogo/domain`): types, rules and pure functions with no
  dependencies (ranking, progress, ratings, dates, GOTY, rewards, themes, labels, diary, club
  views). No Supabase, React, Next, Expo or Node built-ins outside `*.test.ts`.
- `packages/data` (`@clube-do-jogo/data`): club-scoped `DataClient` (`src/client.ts`) and its
  modules, API route contracts (`src/api-contracts.ts`), database types
  (`src/database.types.ts`). It may import only `@clube-do-jogo/domain`,
  `@supabase/supabase-js` and `@supabase/postgrest-js`.
  `src/port.ts` is the transport boundary: `DataPort` bundles `auth`, `realtime` and the PostgREST
  `database`, and `createSupabaseDataPort` is today's adapter (the web gets one from
  `createDataPort(clubId)`, the app from `getMobileDataPort(clubId)`). Screens, hooks and
  `packages/client` never call `.from(`, `.rpc(` or `.channel(` themselves; `npm run lint`
  enforces it (`eslint/data-boundary.mjs`). In Cloudflare mode Supabase is frozen, so
  `eslint/supabase-client.mjs` also lists the only files under `apps/web/src`, `apps/mobile/src` and
  `packages/client/src` that may import a value from `@supabase/*`, the browser's or the app's Supabase
  client, `createBearerClient` or the functions in `packages/data` that wrap a Supabase client; outside
  those files it also refuses `import *` and `import()` of those modules, a computed `import()` path included. Server code gets its database from
  `lib/supabase/server.ts` or `lib/supabase/admin.ts`, which return Neon in Cloudflare mode, so any
  file may import those two.
- `apps/catalog-*`, `apps/operations-worker`, `packages/catalog-*`, `packages/product-core`: the
  game catalog (CGDB) and its workers.

### Where to make a common change

- User-facing name of a domain concept (vote choice, vote reason, status, role…):
  `packages/domain/src/labels.ts`; `labels.test.ts` pins the wording.
- API route payload: its entry in `packages/data/src/api-contracts.ts` first, then the handler and
  every caller.
- Theme ids, names, scheme and availability: `packages/domain/src/themes.ts`. Every theme value (colours,
  radii, fonts, surfaces, component tokens) lives in `packages/domain/src/theme-tokens.ts`; derivation rules in
  `scripts/themes/tokens.mjs`. Run `npm run themes:generate` to rewrite the web's
  `apps/web/src/styles/themes.generated.css` and the app's `apps/mobile/src/theme/*.generated.*`; never edit
  those by hand (`npm run test:domain` fails when they are stale). Web-only theme art (scenes, keyframes) stays in
  `apps/web/src/styles/themes/<id>.css` and reads tokens.

- JavaScript a page downloads: `apps/web/js-budget.json` holds the limit in brotli KB, and CI fails above it.
  Load code the first screen does not need with `dynamic(keepLoading(…))` or a layer inside `WhenEngaged`. To raise
  a limit, build with the env of the `npm run build` step in `workspaces.yml`, run `npm run js-budget -- --update`
  and say why in the PR.

### Generated files

- `apps/web/src/styles/themes.generated.css` and `apps/mobile/src/theme/*.generated.*`:
  `npm run themes:generate` (`npm run themes:check` compares without writing).
- `apps/mobile/src/ui/icons.gen.ts`: `npm run icons --workspace @clube-do-jogo/mobile`.

- `packages/data/src/database.types.ts`: `scripts/generate-database-types.sh` (`--check` compares
  without writing). It reads the schema of the local Supabase stack (`npm run db:local` first) and
  never connects to production.
- `packages/domain/src/console-icon-paths.ts`: `node scripts/generate-console-icons.mjs` reads the
  SVGs in `packages/domain/assets/console-icons/` (`--check` compares without writing). Licences
  and the console → file table are in that folder's `README.md`.

### SQL

- The legacy base (`schema.sql`, `migration_*.sql`) lives in `infra/app-db/legacy/`; every later
  file is in `supabase/migrations/` as `YYYYMMDDHHMMSS_description.sql`. `SQL_STEPS` in
  `scripts/sql-steps.sh` is the full order used by the throwaway Postgres of the migration checks.
- Put new migrations in `supabase/migrations/` with a timestamp later than every existing one and
  regenerate `database.types.ts`. Editing a merged migration does not change production: CI applies
  each version once. A PR that deletes or renames a merged migration fails the `Database
  migrations` check, which also scans the new files and applies them to a throwaway Neon-shaped Postgres
  (`npm run test:migrations` and `npm run test:migrations:e2e` locally).
  `scripts/apply-migrations.sh plan|apply|baseline` is the script CI runs; `NEON_DB_URL` must point at
  the database.
