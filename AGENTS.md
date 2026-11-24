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
