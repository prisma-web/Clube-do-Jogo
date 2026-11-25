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

## Deploying

Production changes (Supabase dashboard, migrations on the linked project, Vercel settings) are
collected in `docs/deploy-runbook.md`. Follow it in order when deploying, and add to it any new
step that only production needs.

## Release notes

Every PR either adds a release note in `updates/notes/<slug>.json` for each change a member notices,
or carries the label `sem-novidade`. The `release-note` check enforces it. Write notes with the
`release-note` skill (`.agents/skills/release-note/SKILL.md`).

## Repository map

One npm workspace. Write shared logic once in a package; do not copy it into the other app.
`npm run lint` (root `eslint.config.mjs`) enforces the boundaries below and, everywhere, the
rule that only tool directives may be comments.

- `apps/web` (`@clube/web`): the Next.js site. Pages and components in `src/app` and
  `src/components`; route handlers in `src/app/api/**/route.ts`; server and browser
  infrastructure in `src/lib` (Supabase clients in `src/lib/supabase/`, club scope, push, catalog,
  notes sync). `src/proxy.ts` authenticates every gated `/api` route once (`getClaims` +
  `api_gate`).
- `apps/mobile` (`@clube-do-jogo/mobile`): the Expo app. Screens in `app/`, everything else in
  `src/` (imported as `@/…`). It must not import `apps/web`.
- `packages/domain` (`@clube-do-jogo/domain`): types, rules and pure functions with no
  dependencies (ranking, progress, ratings, dates, GOTY, rewards, themes, labels, diary, club
  views). No Supabase, React, Next, Expo or Node built-ins outside `*.test.ts`.
- `packages/data` (`@clube-do-jogo/data`): club-scoped `DataClient` (`src/client.ts`) and its
  modules, API route contracts (`src/api-contracts.ts`), database types
  (`src/database.types.ts`). It may import only `@clube-do-jogo/domain` and
  `@supabase/supabase-js`.
- `apps/catalog-*`, `apps/operations-worker`, `packages/catalog-*`, `packages/product-core`: the
  game catalog (CGDB) and its workers.

### Where to make a common change

- User-facing name of a domain concept (vote choice, vote reason, status, role…):
  `packages/domain/src/labels.ts`; `labels.test.ts` pins the wording.
- API route payload: its entry in `packages/data/src/api-contracts.ts` first, then the handler and
  every caller.
- Theme ids, names, scheme and availability: `packages/domain/src/themes.ts`. Web colours live in
  `apps/web/src/styles/themes/`, app colours in `apps/mobile/src/theme/palette.ts`.

### Generated files

- `packages/data/src/database.types.ts`: `scripts/generate-database-types.sh` (`--check` compares
  without writing). It reads the schema of the local Supabase stack (`npm run db:local` first) and
  never connects to production.
