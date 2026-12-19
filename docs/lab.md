# The lab

The lab lets an agent change code, run one command and hand a reviewer an evidence folder that a program re-checks
offline. Stage 1 covers the web, the HTTP API and the database. The plan and the later stages are in
`docs/lab-plan.md`.

Everything lives in `lab/`. It runs on this machine's Docker and Node, reads nothing from production and links no
Supabase project.

## Entry points

| Command | Does |
| --- | --- |
| `npm run lab:up` | Starts the lab's Supabase and `next dev` on 43122. Safe to repeat. |
| `npm run lab:reset` | `lab:down`, then `lab:up`: a database rebuilt from zero. |
| `npm run lab:down` | Stops the web by its recorded process group and removes this checkout's containers and volumes. |
| `npm run lab:quality` | Tests the audit and the verifier with bad evidence. Needs nothing running. Runs in CI. |
| `npm run lab:verify` | Every step in order on committed code. Writes a new folder under `evidence/`. |
| `npm run lab:audit -- <folder>` | Re-derives the verdict from a folder. Starts nothing. |

The Supabase project is named `clube-lab-<8 hex of the checkout path>` and its working directory is
`.local/lab/supabase`, so no two checkouts share a volume. The ports are the ones the repository hard-codes (54381
API, 54382 database, 54384 mail, 43122 web), so there is one lab per machine. `lab:up` refuses to start when any of
them is held by something that is not this checkout's lab, and names the holder. Every step that writes confirms the
running stack by container name and process group first. `lab/lib/lab.mjs` is the only place that knows these names.

The data is synthetic: the legacy schema and every migration applied to an empty database, the catalog preview
account, an empty catalog, and accounts created per run with the run id in the email. Billing, Turnstile, push and
the Worker are off. The stack starts with a short list of machine variables (`PATH`, `HOME`, Docker and Playwright
paths) and nothing else from your shell, and `lab:up` refuses to start while `apps/web` holds an env file that
`next dev` would load (`.env`, `.env.local`, `.env.development`, `.env.development.local`).

## What verify runs

`lab/verify.sh` takes no arguments and reads no override from the environment: it hands this checkout, the committed
`lab/steps.sh` and `evidence/` to `lab/runner.sh`. Only `lab:quality` calls the runner with a stub table, in a
throwaway repository. The runner refuses uncommitted or untracked changes before anything else, writes `FAIL` to `verdict.txt`,
records the revision and the machine, and runs the steps in `lab/steps.sh`, cheapest first. It stops at the first
failure and marks the rest `SKIP`. Then it writes the report, runs the audit, and writes `PASS` only after the audit
passes.

| Step | Does |
| --- | --- |
| quality | `npm run lab:quality` |
| dependencies | Proves every `package-lock.json` entry is installed at its version and every workspace manifest equals its lock entry; runs `npm ci` only when that fails |
| test … test-media-cli | The ten fast suites, one log each |
| test-cf-api | The Worker's own suite (`npm run test --workspace @clube-do-jogo/cf-api`) |
| reset | Rebuilds the stack from zero |
| worker | Runs `apps/cf-api` in `workerd` through `wrangler dev --local` on 43187 with a signing key made for the run and D1 migrated on disk, requests five routes, checks the JWKS is that key's public half, and stops it |
| catalog | Against the lab's own catalog database: migrate, import the pilot snapshot, then the catalog worker's recovery and portability suites |
| contract | Requests against the stack for health and the invite routes; each body is type-checked by `tsc` against its entry in `packages/data/src/api-contracts.ts` |
| latency | 20 signed-in `GET /api/account/export` samples after 5 warm-up, raw samples kept |
| clean | Rebuilds the stack again so the flow starts from known state |
| android-build | Generates the native project when its inputs changed and builds the release APK (development application id, JavaScript embedded, x86_64) pointed at the lab stack |
| ios-build | Mirrors the tracked files to the Mac named by `LAB_IOS_HOST`, installs dependencies and pods when their inputs changed, and builds the app for the simulator (Release, JavaScript embedded) |
| android-up | Boots the `clube-a16` virtual device read-only and headless on port 5584, installs the APK and reverses the stack's ports into it |
| ios-up | Creates and boots this lab's own simulator on the Mac, installs the app, and opens an SSH tunnel so the Mac's 54381 and 43122 reach this stack |
| startup | 10 cold starts after 5 warm-up, `TotalTime` from `am start -W`, raw samples kept, with the device's thermal status read before and after |
| flow | Hops 1 and 2 in Playwright (`lab/playwright.config.mjs`, headless, one worker, no retries), hop 3 in the Android app through `adb`, hop 4 in the iOS app through Maestro (`lab/ios/hop4.yaml`) |
| state | Reads the club's invites and memberships through `docker exec` in this lab's database container |

The flow: (1) on the web a new owner creates a club and an invite, and the link and short code are read from the
page; (2) a second account previews that token through `GET /api/invites/<token>`; (3) in the Android app
that account signs in, types hop 1's code, expects the club name hop 2 returned, and joins; (4) in the iOS app the same account signs in and the home screen lists the club it joined on Android.
Each hop reads its input from the previous hop's file.

The Android steps need the Android SDK with its emulator (`ANDROID_HOME`, default `~/Android/Sdk`), a JDK, KVM and
a virtual device named `clube-a16`. A machine without them fails at `android-build` or `android-up` with a message
that names what is missing. The emulator runs with `-read-only`, so it never writes to the shared device image, and
`lab:down` stops it by its recorded process group. The first build compiles every native module and takes about
15 minutes; later builds reuse Gradle's outputs. `lab/android/ui.mjs` drives the app by reading the accessibility
tree with `uiautomator` and tapping by label.

The iOS steps need `LAB_IOS_HOST`: a Mac reachable as `ssh $LAB_IOS_HOST` without a password, with Xcode, CocoaPods,
Node, rsync and Maestro on its SSH `PATH`, and ports 54381 and 43122 free. Without the variable `ios-build` fails
and says so. On the Mac the lab keeps a mirror of the tracked files, `node_modules` and the build under
`~/Library/Caches/clube-lab/<project>/`, and a simulator named `<project>-ios`. `lab:down` closes the tunnel and
deletes the simulator when `LAB_IOS_HOST` is set; the cache stays for the next build. `lab:down` runs every stage
even when one fails and exits non-zero naming the ones that did; when the Mac is unreachable it stops everything
local and says the simulator may still be there. Only what git tracks is mirrored to the Mac.

The Worker step refuses to run while `apps/cf-api` holds a `.dev.vars*` or `.env*` file other than `.env.example`,
because `wrangler dev` would load it. A Worker left by an interrupted run is recorded in `.local/lab/worker.pid`
and stopped by `lab:down` or by the next run.

`lab:up` also starts the catalog database (`compose.yaml` under the project name `<project>-catalog`, port 55482),
and `lab:down` removes it with its volume.

Before Android, a full run took 155 to 216 s on a 32-core machine at load 6 to 22, half of it the two resets.

## Evidence

One folder per run, `evidence/<UTC time>-<run id>/`, git-ignored:

- `verdict.txt`, `revisions.txt`, `machine.json`, `steps.txt`, `timings.txt`, `<step>.log`
- `contract/` (each request and response, the generated `check.ts`), `latency.json`
- `flow/hop1.json`, `hop1.png`, `hop2.json`, `hop3.json`, `hop3.png`, `state.json`
- `report.md` (a summary for people) and `quality.json` (the audit's output)

The audit's gates are pure functions in `lab/audit/gates.mjs`, and each recomputes from raw files, never from
`report.md`:

| Gate | Fails when |
| --- | --- |
| revisions | The recorded revision is not the checkout's `HEAD`, or the checkout has changes |
| steps | Any step is missing, failed, skipped, repeated or out of order |
| tests | A suite log has no single summary, any failure or cancellation, or counts below `lab/audit/floors.json` |
| measurements | The statistics in `latency.json` or `android/startup.json` do not recompute from their samples, unit, count, warm-up, load, cores or the caveat is missing, or the cold start measured another APK |
| contract | The type check failed, a problem was recorded, the requests or statuses are not the expected eight, or a response file is not the one `tsc` checked |
| services | The Worker did not answer its five routes as expected, its JWKS is not the run's key, it was left running, or the catalog commands failed, ran elsewhere, imported nothing or left databases behind |
| flow | Hop 1's token and code do not map to one invite of hop 1's club and exactly one new active membership of hop 2's account in `state.json` from this lab's container, the club name differs across hops, hop 3 did not run on the Android app, the APK built from this revision is not the one installed and used, or hop 4 did not see the club in the iOS build of this revision on the prepared simulator |
| artifacts | A screenshot is missing, duplicated, not a valid PNG, implausibly sized or one colour |
| verdict | `PASS` without an audit that passed every gate, or a report that says otherwise |

Raise a floor in `floors.json` when a suite grows. Never lower one to pass.

`node lab/quality/tamper.mjs <folder>` copies a passing folder once per gate, changes one thing in each copy, and
checks the audit rejects it under the right gate. Its copies and table go to `evidence/tamper/<folder>/`.

## Before asking for review

1. Commit. `npm run lab:verify` refuses a dirty checkout.
2. Run `npm run lab:verify` until it passes. A red run stays on disk: add a one-line `note.txt` with its cause, fix,
   commit, and run again.
3. Attach the passing folder's `report.md`, `quality.json` and the two screenshots, and name the folder.
4. `npm run lab:down`, then `npm run lab:audit -- <folder>` to show the verdict holds with nothing running.

## Not covered

The catalog studio, sign-in through the Worker (it needs Google or a mail provider), the existing
`test:e2e` suite (it needs a catalog snapshot the repository does not carry), `test:web`, and the production build.
Latency measures `next dev` on a shared machine, so compare numbers only within one machine and load. The
screenshots show the flow ran; nothing compares them with a design.
