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
throwaway repository. The runner starts itself again with only the variables in its `allowed` list, so a `BASH_ENV`,
an exported shell function or a `NODE_OPTIONS` of your shell reaches no step. It refuses uncommitted or untracked
changes before anything else and again before each step, writes `FAIL` to `verdict.txt`, records the revision and the
machine, and runs the steps in `lab/steps.sh`, cheapest first. Each log starts with `$ ` and the step's command. It
stops at the first failure and marks the rest `SKIP`. Then it writes the report, runs the audit, and writes `PASS`
only after the audit passes.

| Step | Does |
| --- | --- |
| quality | `npm run lab:quality` |
| dependencies | Proves every `package-lock.json` entry is installed at its version (the optional packages of this platform included), nothing sits in `node_modules` that the lock does not name, every workspace manifest equals its lock entry and the root `overrides` hold; runs `npm ci` only when that fails |
| test … test-media-cli | The ten fast suites, one log each |
| test-cf-api | The Worker's own suite (`npm run test --workspace @clube-do-jogo/cf-api`) |
| reset | Rebuilds the stack from zero |
| worker | Runs `apps/cf-api` in `workerd` through `wrangler dev --local` on 43187 with a signing key made for the run and D1 migrated on disk, requests five routes, checks the JWKS is that key's public half, and stops it |
| catalog | Against the lab's own catalog database: migrate, import the pilot snapshot, then the catalog worker's recovery and portability suites |
| contract | Requests against the stack for health and the invite routes; each body is type-checked by `tsc` against its entry in `packages/data/src/api-contracts.ts` |
| latency | 100 signed-in `GET /api/account/export` samples in 5 batches, each after its own cooldown and 5 warm-up, raw samples kept |
| clean | Rebuilds the stack again so the flow starts from known state |
| android-build | Generates the native project again when a tracked file of `apps/mobile` outside `src`, the lock file or a setting changed, or when the project on disk is no longer the one it generated, and builds the release APK (development application id, JavaScript embedded, x86_64) pointed at the lab stack |
| ios-build | Mirrors the tracked files to the Mac named by `LAB_IOS_HOST`, runs the dependency check there, generates the native project and installs pods again under the same rule as Android, and builds the app for the simulator (Release, JavaScript embedded, signed locally for the Keychain only) |
| android-up | Boots the `clube-a16` virtual device read-only and headless on port 5584, installs the APK, reads back the hash of the APK the device has installed and reverses the stack's ports into it |
| ios-up | Creates and boots this lab's own simulator on the Mac, installs the app, reads back the hashes of the app the simulator has installed, and opens an SSH tunnel so the Mac's 54381 and 43122 reach this stack |
| startup | 10 cold starts in 5 batches, each after its own cooldown and 1 warm-up, `TotalTime` from `am start -W`, raw samples kept, under the same thermal guard as latency: this machine's throttle counters, not the emulator's thermal status, which a virtual device always reports as 0 |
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
`~/Library/Caches/clube-lab/<project>/`, and a simulator named `<project>-ios`. `ios-up` writes the Mac's name to
`.local/lab/ios-host`, so `lab:down` closes the tunnel and deletes every simulator of that name there even when
`LAB_IOS_HOST` is no longer set; the cache stays for the next build. `lab:down` runs every stage even when one fails
and exits non-zero naming the ones that did; when the Mac is unreachable it stops everything local and says the
simulator may still be there. `lab:reset` goes on in that one case and stops for any other failure, a tunnel that
will not close included. Only what git tracks is mirrored to the Mac. The simulator build is signed locally
with the app's identifier and Keychain group and nothing else, because the app keeps its session in the Keychain and iOS refuses an
unsigned app there. The build step and the audit refuse any other entitlement, so the associated domain in the app's
config is never contacted.

Maestro starts its iOS driver as an `xcodebuild test-without-building` on the Mac, and a failed hop 4 can leave it
running with no parent. Hop 4 stops it when Maestro ends or runs out of time, and `lab:down` stops it before deleting the simulator. Both
stop only an `xcodebuild` of Maestro's driver whose destination is this lab's simulator, so other simulators and
projects on the Mac keep theirs. `.local/lab/ios-udid` records that simulator, so `lab:down` finds its driver even when
the simulator is already gone. When hop 4 fails, it also samples the Mac's own `testmanagerd` twice, 20 s apart. When the same
thread waits in `rc_sync_request` for ReportCrash in both, it says so: no XCTest driver can start until the Mac
restarts, and running again only adds a stuck thread.

The Worker step refuses to run while `apps/cf-api` holds a `.dev.vars*` or `.env*` file other than `.env.example`,
because `wrangler dev` would load it. It starts the Worker with the lab's own address as `JWT_ISSUER` and the lab's
web as `WEB_ORIGIN`, in place of the production values in `wrangler.jsonc`. A Worker left by an interrupted run is
recorded in `.local/lab/worker.pid` and stopped by `lab:down` or by the next run.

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
| steps | Any step is missing, failed, skipped, repeated or out of order, a step's log is missing, empty or does not start with the command `lab/steps.sh` has for it, or `timings.txt` skips a step |
| tests | A suite log (the lab's own suite included) has no single summary, any failure, cancellation or todo, counts below `lab/audit/floors.json`, or more skipped tests than its floors allow |
| measurements | The statistics in `latency.json` or `android/startup.json` do not recompute from their samples; unit, count, warm-up samples, load, the run's core count, a time inside the run or the caveat is missing; a batch's thermal throttle counters moved or are missing, its log disagrees with them, it did not wait with the lab's cooldown, or it discarded five attempts, one whose counters did not move or one without its samples; the latency is of another route or signed out, or either one's samples are not those of its five batches; or the cold start measured another APK than the one this run built and the emulator had installed |
| contract | `tsc`, run again by the audit on the recorded bodies, refuses one; a problem was recorded; the requests or statuses are not the expected eight; health is not ready; or the invite responses do not carry the created token, this run's club and one member |
| services | The Worker did not answer its five routes as expected, its JWKS is not this run's key, it ran with another issuer, origin or address than the lab's, its log is missing, it was left running, or the catalog commands are not the expected ones, failed, ran elsewhere, imported fewer than the pilot's 100 games or left databases behind |
| flow | Hop 1's token and code do not map to one invite of hop 1's club and exactly one new active membership of hop 2's account in `state.json` from this lab's container, the club name differs across hops, hop 2's body fails `tsc` or counts another number of members, a time is older than the run, hop 3 did not run on the Android app, or the APK built from this revision is not the one the emulator reported as installed when it was set up and when hop 3 ran, the APK was built against another stack, the emulator's ports are not this lab's, or hop 4 did not see the club in the iOS build of this revision: Maestro's log must show the lab's simulator, the launch of the lab's app, the club, the home tab and the screenshot, the simulator must report the built app as installed, and that build must hold its own Keychain group and no entitlement besides that and its application identifier |
| artifacts | A screenshot is missing, the same image as another, not a valid PNG, implausibly sized, has fewer than 64 colours or is more than 90% one colour |
| verdict | `PASS` without an audit that passed every gate, or a report that says otherwise or is not this run's |

The audit needs `node_modules` (it runs `tsc`) and no running service. Raise a floor in `floors.json` when a suite
grows. Never lower one to pass.

`node lab/quality/tamper.mjs <folder>` copies a passing folder once per case, changes one thing in each copy, and
checks the audit rejects it under the right gate. Its copies and table go to `evidence/tamper/<folder>/`.

## Before asking for review

1. Commit. `npm run lab:verify` refuses a dirty checkout.
2. Run `npm run lab:verify` until it passes. A red run stays on disk: add a one-line `note.txt` with its cause, fix,
   commit, and run again.
3. Attach the passing folder's `report.md`, `quality.json` and the three screenshots, and name the folder.
4. `npm run lab:down`, then `npm run lab:audit -- <folder>` to show the verdict holds with nothing running.

## Not covered

The catalog studio, sign-in through the Worker (it needs Google or a mail provider), the existing
`test:e2e` suite (it needs a catalog snapshot the repository does not carry), `test:web`, and the production build.
Latency measures `next dev` on a shared machine, so compare numbers only within one machine and load. Other
projects' bursts change how fast the CPU runs the same request without moving a throttle counter: on a 32-thread
machine at load 22 to 35, the median of 20 consecutive samples ranged from 49 to 166 ms within a few minutes on
unchanged code. The step therefore spreads its samples over five batches. Compare runs by `p25`, the fastest quarter:
contention only adds time, while slower code slows the fastest samples too. A slowdown that hits only some requests
shows in the median and p95 instead. In the same test, pools of five consecutive batches still gave a `p25` between 53
and 88 ms. So one run against another does not prove a small regression, and the audit sets no latency limit: to
compare two revisions, alternate several runs of each. Each batch of
latency and of cold starts waits up to three minutes for the CPU's thermal throttle counters to stay still for ten seconds,
reads them before and after its samples, and discards the attempt when they moved, up to five attempts a batch. The
batches are short because the work itself heats the CPU: on an idle machine about one cold start in five moved the
counters, so 15 in a row almost never stayed still. Discarding favours cool,
fast attempts, so code that heats the CPU more can look better than it is: the record keeps the samples of every
discarded attempt and the report shows their number and medians. Compare those between runs too. Each
latency attempt signs in a new account, because the route allows one account 60 requests a minute. The audit
refuses a run whose kept samples saw a counter move, whose step log disagrees with the counters or discarded attempts
it recorded, or that did not wait with the lab's cooldown. The counters exist only on Intel CPUs under Linux, so
elsewhere both steps fail on purpose. They count thermal events, not power-limit slowdowns, and a throttle that
lasts through a whole attempt moves them only when it starts or ends. The
screenshots show the flow ran; nothing compares them with a design.

The audit catches evidence that contradicts itself or the committed code. It does not catch a folder forged whole by
someone who rewrites every file consistently, and the dependency check does not read the files inside each installed
package, so a file edited by hand under `node_modules` goes unseen until the next `npm ci`.

The first `npm ci`, `pod install`, Gradle build or Docker pull of a machine downloads from the public registries.
The hashes of the iOS app are computed on the Mac. The emulator, the tunnel and the Worker are recognised by their
recorded process, its executable or arguments and this checkout as its working folder; the web process the same way.
