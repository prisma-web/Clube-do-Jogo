import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { supabaseKeys } from "../lib/accounts.mjs";
import { currentLab, webUrl } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { quote, remote } from "./remote.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const mac = remote(lab);
const keys = supabaseKeys(lab);
const settings = {
  APP_VARIANT: "development",
  EXPO_NO_DOTENV: "1",
  EXPO_PUBLIC_SUPABASE_URL: keys.url,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.anon,
  EXPO_PUBLIC_API_BASE_URL: webUrl(lab),
  EXPO_PUBLIC_SITE_URL: webUrl(lab),
};
const exports = Object.entries({ ...settings, CI: "1" })
  .map(([name, value]) => `export ${name}=${quote(value)}`)
  .join("\n");
const started = Date.now();

mac.run(`mkdir -p ${mac.dir}/src`);
const ignored = execFileSync("git", ["-C", lab.root, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter(Boolean)
  .map((path) => `/${path}`)
  .join("\0");
mac.copyTo(`${lab.root}/`, `${mac.dir}/src/`, ["--delete", "--from0", "--exclude-from=-", "--filter=:- .gitignore", "--exclude", ".git"], ignored);
console.log(`Tracked files mirrored to ${mac.host}:${mac.dir}/src; nothing git ignores here was sent`);

mac.run(
  `
cd ${mac.dir}/src
${exports}
lock=$(shasum -a 256 package-lock.json | cut -d' ' -f1)
if [[ ! -d node_modules || "$(cat ../npm-ci.stamp 2>/dev/null)" != "$lock" ]]; then
  npm ci --no-audit --no-fund
  echo "$lock" > ../npm-ci.stamp
else
  echo "npm ci skipped: node_modules was installed from this package-lock.json."
fi
cd apps/mobile
inputs=$( (cat app.config.ts package.json ../../package-lock.json plugins/*; echo ${quote(JSON.stringify(settings))}) | shasum -a 256 | cut -d' ' -f1)
if [[ ! -d ios/Pods || "$(cat ../../../prebuild.stamp 2>/dev/null)" != "$inputs" ]]; then
  ../../node_modules/.bin/expo prebuild --platform ios --no-install --clean
  (cd ios && pod install)
  echo "$inputs" > ../../../prebuild.stamp
else
  echo "expo prebuild and pod install skipped: the native project was generated from the same config, plugins, lock file and settings."
fi
cd ios
workspace=$(ls -d *.xcworkspace | head -1)
xcodebuild -workspace "$workspace" -scheme "\${workspace%.xcworkspace}" -configuration Release -sdk iphonesimulator \\
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ../../../../build ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build | tail -30
`,
  { timeout: 120 * 60 * 1000 },
);

const identity = JSON.parse(
  mac.read(`
cd ${mac.dir}/build/Build/Products/Release-iphonesimulator
app=$(ls -d *.app | head -1)
binary=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Info.plist")
printf '{"app":"%s","bundleId":"%s","binarySha256":"%s","bundleSha256":"%s","xcode":"%s"}' "$app" \\
  "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" \\
  "$(shasum -a 256 "$app/$binary" | cut -d' ' -f1)" "$(shasum -a 256 "$app/main.jsbundle" | cut -d' ' -f1)" "$(xcodebuild -version | head -1)"
`),
);
const record = {
  revision: execFileSync("git", ["-C", lab.root, "rev-parse", "--verify", "HEAD"], { encoding: "utf8" }).trim(),
  host: mac.host,
  variant: "development bundle id, Release configuration for the simulator with the JavaScript bundle embedded, arm64",
  seconds: Math.round((Date.now() - started) / 1000),
  ...identity,
  settings: { ...settings, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "[local key]" },
};
mkdirSync(join(evidence, "ios"), { recursive: true });
writeFileSync(join(evidence, "ios/build.json"), JSON.stringify(record, null, 2) + "\n");
console.log(`${record.app} (${record.bundleId}), JavaScript ${record.bundleSha256.slice(0, 12)}, built on ${mac.host} from ${record.revision} in ${record.seconds}s`);
