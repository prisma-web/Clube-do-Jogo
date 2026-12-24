# Clube do Jogo

- Next.js here is newer than your training data: read `node_modules/next/dist/docs/` before you rely on an API.
- The web (`apps/web`) and the app (`apps/mobile`, Expo) are one product. A change a member notices ships in both, in the
  same PR, with the same rules and copy. In the app use its kit (`@/ui`), the system or a maintained native library;
  never port the web's imitation of a phone.
- Each shared thing has one home: rules, member-facing text (`labels.ts`) and themes (`theme-tokens.ts`) in
  `packages/domain`; data access and API contracts in `packages/data`; hooks in `packages/client`.
- The database is live production. A schema change is an additive file in `supabase/migrations/`. CI applies it on merge
  while Vercel deploys, in no fixed order: the live code must work with the new schema, and the new code with the old
  one. Never run SQL against production. Check with `node scripts/migrations-gate.mjs check <file>`, and run the
  Database backup workflow before you merge a migration with data risk.
- A PR a member notices adds `updates/notes/<slug>.json`: `{ "minor": ["One short sentence in Portuguese."] }`. Only a new
  screen or feature is a highlight (copy a note that has `title`). Any other PR gets the label `sem-novidade`.
- This repository is public: no member's e-mail, name, message or id in code, issues or PRs.
- Before you finish: `npm run lint`, the `typecheck` of each workspace you touched, and `npm run test:<lint | domain |
  data | api | mobile | migrations>` for what you changed. Their failures say how to fix each rule.
