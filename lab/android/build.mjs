import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { supabaseKeys } from "../lib/accounts.mjs";
import { currentLab, webUrl } from "../lib/lab.mjs";
import { nativeTree, prebuildInputs } from "../lib/native.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { androidEnv, apkIdentity } from "./device.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const { project, prebuildStamp } = lab.android;
const keys = supabaseKeys(lab);
const settings = {
  APP_VARIANT: "development",
  EXPO_NO_DOTENV: "1",
  EXPO_LOCAL_HTTP: "1",
  EXPO_PUBLIC_SUPABASE_URL: keys.url,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.anon,
  EXPO_PUBLIC_API_BASE_URL: webUrl(lab),
  EXPO_PUBLIC_SITE_URL: webUrl(lab),
};
const env = { ...androidEnv(lab), ...settings, CI: "1" };

function run(command, args, cwd, timeout) {
  console.log(`$ ${[command, ...args].join(" ")}`);
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit", timeout });
  if (result.status !== 0) throw Error(`${command} ${args[0]} exited ${result.status ?? result.signal}`);
}

const started = Date.now();
const inputs = prebuildInputs(lab.root, settings);
const native = join(project, "android");
const recorded = existsSync(prebuildStamp) ? JSON.parse(readFileSync(prebuildStamp, "utf8")) : {};
const stale = !existsSync(join(native, "gradlew"))
  ? "there is no native project"
  : recorded.inputs !== inputs
    ? "a tracked file of apps/mobile outside src, the lock file or a setting changed"
    : recorded.tree !== nativeTree(native)
      ? "the native project is not the one expo prebuild generated"
      : null;
if (stale) {
  console.log(`expo prebuild runs: ${stale}.`);
  run(join(lab.root, "node_modules/.bin/expo"), ["prebuild", "--platform", "android", "--no-install", "--clean"], project, 10 * 60 * 1000);
  writeFileSync(prebuildStamp, JSON.stringify({ inputs, tree: nativeTree(native) }) + "\n");
} else console.log("expo prebuild skipped: the native project is the one generated from these tracked files, lock file and settings.");
run("flock", ["/tmp/clube-gradle.lock", "./gradlew", "assembleRelease", "-PreactNativeArchitectures=x86_64", "--console=plain"], join(project, "android"), 90 * 60 * 1000);

const record = {
  revision: execFileSync("git", ["-C", lab.root, "rev-parse", "--verify", "HEAD"], { encoding: "utf8" }).trim(),
  variant: "development application id, release build type with the JavaScript bundle embedded, x86_64",
  prebuild: stale ? "ran" : "skipped",
  prebuildInputs: inputs,
  nativeProject: nativeTree(native),
  seconds: Math.round((Date.now() - started) / 1000),
  apk: apkIdentity(lab),
  settings: { ...settings, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "[local key]" },
};
mkdirSync(join(evidence, "android"), { recursive: true });
writeFileSync(join(evidence, "android/build.json"), JSON.stringify(record, null, 2) + "\n");
console.log(`APK ${record.apk.sha256} (${record.apk.bytes} bytes) built from ${record.revision} in ${record.seconds}s`);
