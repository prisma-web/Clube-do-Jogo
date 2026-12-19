import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { emulatorDown } from "./android/device.mjs";
import { simulatorDown } from "./ios/device.mjs";
import { workerDown } from "./worker/process.mjs";
import { EXCLUDED_SERVICES, ambientEnvFiles, currentLab, labEnv, runEvery, webUrl } from "./lib/lab.mjs";
import { capture, checkPortsFree, describe, dockerHolders, listening, names, processGroup, recordedWeb, webListener } from "./lib/ownership.mjs";

const lab = currentLab();
const cli = join(lab.root, "node_modules/.bin/supabase");
const READY_TIMEOUT_MS = 15 * 60 * 1000;
const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);

const projectLabel = `label=com.supabase.cli.project=${lab.projectId}`;

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: lab.root, env: labEnv(lab), stdio: ["ignore", "pipe", "pipe"], ...options });
    for (const stream of [child.stdout, child.stderr])
      createInterface({ input: stream }).on("line", (line) =>
        console.log(
          line
            .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "[local key redacted]")
            .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[JWT redacted]"),
        ),
      );
    child.once("error", reject);
    child.once("exit", (code) => (code === 0 ? resolve() : reject(Error(`${command} ${args.join(" ")} exited ${code}`))));
  });
}

function prepareWorkdir() {
  const target = join(lab.workdir, "supabase");
  mkdirSync(target, { recursive: true });
  const source = join(lab.root, "infra/local-supabase/supabase");
  cpSync(join(source, "templates"), join(target, "templates"), { recursive: true });
  cpSync(join(source, ".gitignore"), join(target, ".gitignore"));
  const config = readFileSync(join(source, "config.toml"), "utf8");
  if (!/^project_id = ".*"$/m.test(config)) throw Error("config.toml has no project_id line");
  writeFileSync(join(target, "config.toml"), config.replace(/^project_id = ".*"$/m, `project_id = "${lab.projectId}"`));
  mkdirSync(lab.catalogDir, { recursive: true });
  writeFileSync(join(lab.catalogDir, "catalog.json"), JSON.stringify({ schema: 1, games: [], stats: {} }));
}

function runningContainers() {
  const running = new Set(names(capture("docker", ["ps", "--format", "{{.Names}}"])));
  return lab.containers.filter((name) => running.has(name));
}

async function startSupabase() {
  if (runningContainers().length === lab.containers.length) {
    say(`Supabase ${lab.projectId} is already running`);
    return;
  }
  say(`Starting Supabase ${lab.projectId}`);
  await run(cli, ["start", "--workdir", lab.workdir, "--exclude", EXCLUDED_SERVICES]);
  const missing = lab.containers.filter((name) => !runningContainers().includes(name));
  if (missing.length) throw Error(`Supabase started without ${missing.join(", ")}`);
}

async function seed() {
  say("Applying the legacy schema and every migration");
  await run(process.execPath, ["--experimental-strip-types", "infra/app-db/bootstrap-local.ts"]);
  say("Seeding the catalog preview account");
  await run(process.execPath, ["infra/app-db/seed-catalog-preview.mjs"]);
}

function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
}

function tail(path, count = 30) {
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").slice(-count).join("\n") : "";
}

async function startWeb() {
  let pid = recordedWeb(lab);
  if (pid) say(`Web already running as process group ${pid}`);
  else {
    const log = openSync(lab.webLog, "w");
    const child = spawn(process.execPath, ["infra/fullstack-local.mjs"], {
      cwd: lab.root,
      env: labEnv(lab),
      detached: true,
      stdio: ["ignore", log, log],
    });
    child.unref();
    pid = child.pid;
    writeFileSync(lab.pidFile, `${pid}\n`);
    say(`Started web as process group ${pid}, log in ${lab.webLog}`);
  }
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let ready = false;
  while (!ready && Date.now() < deadline) {
    if (!groupAlive(pid)) throw Error(`Web process group ${pid} exited before it was ready:\n${tail(lab.webLog)}`);
    try {
      const response = await fetch(`${webUrl(lab)}/api/health?ready=1`, { signal: AbortSignal.timeout(30000) });
      const body = await response.json();
      ready = response.ok && body.status === "ready";
    } catch {
      ready = false;
    }
    if (!ready) await sleep(2000);
  }
  if (!ready) throw Error(`Web was not ready after ${READY_TIMEOUT_MS / 1000}s:\n${tail(lab.webLog)}`);
  const listener = webListener(lab);
  if (recordedWeb(lab) !== pid || !listener || processGroup(listener) !== pid)
    throw Error(`Web answered ready but port ${lab.ports.web} is held by ${listener ? describe(listener) : "nobody"}, not group ${pid}`);
  say(`Web ready at ${webUrl(lab)} (process group ${pid})`);
}

async function stopWeb() {
  const pid = recordedWeb(lab);
  if (!pid) {
    if (existsSync(lab.pidFile)) say("Recorded web process is gone or is not this lab's; nothing to stop");
    rmSync(lab.pidFile, { force: true });
    return;
  }
  say(`Stopping web process group ${pid}`);
  process.kill(-pid, "SIGTERM");
  for (let waited = 0; groupAlive(pid) && waited < 20000; waited += 250) await sleep(250);
  if (groupAlive(pid)) {
    say(`Process group ${pid} ignored SIGTERM; sending SIGKILL`);
    process.kill(-pid, "SIGKILL");
    for (let waited = 0; groupAlive(pid) && waited < 5000; waited += 250) await sleep(250);
  }
  if (groupAlive(pid)) throw Error(`Web process group ${pid} is still alive`);
  rmSync(lab.pidFile, { force: true });
}

const catalogLabel = `label=com.docker.compose.project=${lab.catalog.composeProject}`;
const compose = (...args) => run("docker", ["compose", "-p", lab.catalog.composeProject, "-f", join(lab.root, "compose.yaml"), ...args]);

async function startCatalog() {
  const holders = dockerHolders(lab.catalog.port);
  if (holders.length === 1 && holders[0] === lab.catalog.container) return say(`Catalog database ${lab.catalog.container} is already running`);
  if (holders.length) throw Error(`Port ${lab.catalog.port} (catalog database) is held by container ${holders.join(", ")}, not this lab.`);
  if (await listening(lab.catalog.port)) throw Error(`Port ${lab.catalog.port} (catalog database) is held by a process outside Docker.`);
  say(`Starting the catalog database as ${lab.catalog.composeProject}`);
  await compose("up", "-d", "--wait", "database");
}

function leftovers() {
  return [
    ...names(capture("docker", ["ps", "-a", "--filter", catalogLabel, "--format", "{{.Names}}"])).map((name) => `container ${name}`),
    ...names(capture("docker", ["volume", "ls", "--filter", catalogLabel, "--format", "{{.Name}}"])).map((name) => `volume ${name}`),
    ...names(capture("docker", ["ps", "-a", "--filter", projectLabel, "--format", "{{.Names}}"])).map((name) => `container ${name}`),
    ...names(capture("docker", ["volume", "ls", "--filter", projectLabel, "--format", "{{.Name}}"])).map((name) => `volume ${name}`),
  ];
}

async function stopCatalog() {
  if (!leftovers().some((item) => item.includes(lab.catalog.composeProject))) return;
  say(`Stopping the catalog database ${lab.catalog.composeProject} and removing its volume`);
  await compose("down", "-v");
}

async function stopSupabase() {
  if (!leftovers().length) return;
  say(`Stopping Supabase ${lab.projectId} and removing its volumes`);
  await run(cli, ["stop", "--no-backup", "--workdir", lab.workdir]);
}

async function teardown() {
  const failures = await runEvery([
    { name: "emulator", run: () => emulatorDown(lab) },
    { name: "simulator", run: () => simulatorDown(lab) },
    { name: "worker", run: () => workerDown(lab) },
    { name: "web", run: stopWeb },
    { name: "catalog", run: stopCatalog },
    { name: "supabase", run: stopSupabase },
    {
      name: "leftovers",
      run: () => {
        const left = leftovers();
        if (left.length) throw Error(`Left behind: ${left.join(", ")}`);
      },
    },
  ]);
  for (const { name, message } of failures) console.error(`[lab] stopping ${name} failed: ${message}`);
  if (failures.some(({ name }) => name === "simulator"))
    console.error(`[lab] The simulator ${lab.ios.simulator} may still exist on the Mac. Run npm run lab:down again when it is reachable.`);
  return failures;
}

async function down() {
  const failures = await teardown();
  if (failures.length) throw Error(`${failures.map(({ name }) => name).join(", ")} did not stop cleanly`);
  say(`Nothing of ${lab.projectId} is running`);
}

async function reset() {
  const blocking = (await teardown()).filter(({ name }) => name !== "simulator");
  if (blocking.length) throw Error(`${blocking.map(({ name }) => name).join(", ")} did not stop cleanly`);
  await up();
}

async function up() {
  const ambient = ambientEnvFiles(lab.root);
  if (ambient.length)
    throw Error(`next dev would load ${ambient.join(", ")}. The lab runs only on its own local environment: move those files away, or run it from a checkout without them.`);
  await checkPortsFree(lab);
  prepareWorkdir();
  await startSupabase();
  await checkPortsFree(lab);
  await startCatalog();
  await seed();
  await startWeb();
}

const commands = { up, down, reset };
const command = commands[process.argv[2]];
if (!command) {
  console.error(`Usage: node lab/stack.mjs ${Object.keys(commands).join("|")}`);
  process.exit(2);
}
say(`${process.argv[2]} ${lab.projectId} in ${lab.root}`);
try {
  await command();
} catch (error) {
  console.error(`[lab] ${process.argv[2]} failed: ${error.message}`);
  process.exitCode = 1;
}
