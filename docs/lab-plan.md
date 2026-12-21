# Self-verifying lab: plan

The lab lets an agent change code, run one command and hand a reviewer evidence a program can re-check.
This file is the survey and the plan. `docs/lab.md` will describe the finished lab.

## Survey (2026-12-19, commit `2e480ce1`)

- **Stack, from `package-lock.json`.** One npm workspace on Node 24 in CI. Next.js 16.5 (`apps/web`), Expo SDK 58 with
  React Native 0.88 (`apps/mobile`), a Cloudflare Worker on Hono (`apps/cf-api`), Node workers for the catalog and
  notifications, Supabase CLI 2.111 for the local stack, Playwright 1.63.
- **How it runs today.** Harbor (`harbor.yaml`) starts `fullstack`: `infra/local-supabase/service.mjs` (Supabase CLI,
  legacy schema plus every migration, catalog preview and review accounts) and `infra/fullstack-local.mjs` (`next dev`
  on 43122). The catalog database is `compose.yaml` on 55482.
- **Tests.** Ten suites need nothing running: `test`, `test:domain`, `test:data`, `test:api`, `test:mobile`,
  `test:lint`, `test:release-notes`, `test:migrations`, `test:backup`, `test:media-cli` (2,369 tests, 9 skipped, all
  passing on this commit). `test:web` starts its own demo server. `test:e2e`, `test:api:local`, `test:sql` and the
  catalog suites need a local stack.
- **CI.** `workspaces.yml` runs lint, type checks, the fast suites, `test:web`, the build and an Expo export on every
  pull request. `ci.yml` runs the catalog integration against the compose database. Nothing runs `test:e2e`.
- **Data and secrets.** Local keys come from `supabase status`. Billing, Turnstile, push and the Worker are off in
  `fullstack`. Production identifiers live in `apps/cf-api/wrangler.jsonc`, `apps/mobile/app.config.ts`, the release
  workflows and the docs; the lab reads none of them.
- **What reaches production.** A merge to `master` deploys to Vercel and applies pending migrations
  (`db-migrations.yml`). The lab never links a Supabase project, never runs `wrangler deploy`, never pushes.

### Surfaces

| Surface | Running it for real |
| --- | --- |
| Web (`apps/web`) | Headless Chromium against `next dev` on the lab stack |
| HTTP API (`/api/**`, PostgREST, Auth) | Requests against the started stack, checked against `api-contracts.ts` |
| Database (`supabase/migrations`) | Legacy schema and every migration applied from zero to the lab's Postgres |
| Android app (`apps/mobile`) | Debug build on an emulator, driven through its interface |
| iOS app (`apps/mobile`) | Built and driven on a borrowed Mac that reaches the lab over a tunnel |
| Worker (`apps/cf-api`) | `workerd` locally with D1 in a lab folder and a fake Google and mail provider |
| Catalog worker and studio | The worker over the fixture snapshot on the lab's catalog database |

### Found during the survey

- The local Supabase project is named `clube-public-auth-local` in every checkout, so all checkouts share one data
  volume and one set of ports. A reset in one checkout deletes another's data. The lab uses its own project name,
  derived from the checkout path.
- `npm ci` leaves five install scripts unapproved (`esbuild`, `workerd`, `unrs-resolver`). The suites pass without
  them; the Worker step will need `workerd`.

### Needs an account or a third party

Nothing in stages 1 and 2. Google sign-in, Resend, Stripe, FCM and APNs are faked or off. Stage 3 borrows one of
the owner's Macs over the tailnet and creates no account.

## The contract

| Entry point | Command | Does |
| --- | --- | --- |
| up | `npm run lab:up` | Starts the lab's Supabase and the web. Safe to repeat. |
| reset | `npm run lab:reset` | Recreates the lab's database and removes only this checkout's containers and volumes. |
| quality | `npm run lab:quality` | Tests the gates and the verifier's control flow with bad evidence. Needs nothing running. |
| verify | `npm run lab:verify` | quality, the steps in order, the report, the audit. New folder under `evidence/`. |
| audit | `npm run lab:audit -- <folder>` | Re-derives the verdict from a folder. Starts nothing. |

The stack keeps the ports the repository hard-codes in 39 files (54381, 54382, 54384, 43122), so there is one lab
per machine. `up` refuses to start when a port is held by anything that is not this checkout's lab, and every step
that writes confirms the running stack by its container name first.

## The flow

1. **Web.** A new owner signs up, creates a club and opens its invites. The invite code is read from the page and
   saved with a screenshot.
2. **API.** A second account, created through Auth, previews the invite with the code read from hop 1's artifact.
   The response is saved and checked against the contract.
3. **App.** The second account signs in on the emulator, types the code read from hop 2's artifact and joins.
   A screenshot is saved.
4. **Final state.** The lab's database holds exactly one new membership for the second account in the club hop 1
   created.

Until stage 2 lands, hop 3 runs in a second browser context and the report says so.

## Stages

1. Web, API and database: the five entry points, the audit, the quality suite, a CI job for quality, measurements
   (API latency from raw samples, suite counts, build size), the tampered-copy proof.
2. Android: debug build, emulator, hop 3 on the app.
3. iOS on a borrowed Mac, the Worker and the catalog worker as their own steps.

Each stage is its own change request. Nothing is merged or deployed by the lab's author.
