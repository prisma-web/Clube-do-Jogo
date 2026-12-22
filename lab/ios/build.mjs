import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { entitlementProblem } from "../audit/gates.mjs";
import { supabaseKeys } from "../lib/accounts.mjs";
import { currentLab, webUrl } from "../lib/lab.mjs";
import { prebuildInputs } from "../lib/native.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { builtApp } from "./device.mjs";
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
const inputs = prebuildInputs(lab.root, settings);
const GENERATED_ON_THE_MAC = ["/apps/mobile/ios/"];
const started = Date.now();

mac.run(`mkdir -p ${mac.dir}/src`);
const ignored = execFileSync("git", ["-C", lab.root, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter(Boolean)
  .map((path) => `/${path}`)
  .concat(GENERATED_ON_THE_MAC)
  .join("\0");
mac.copyTo(`${lab.root}/`, `${mac.dir}/src/`, ["--delete", "--from0", "--exclude-from=-", "--filter=:- .gitignore", "--exclude", ".git"], ignored);
console.log(`Tracked files mirrored to ${mac.host}:${mac.dir}/src; nothing git ignores here was sent`);

mac.run(
  `
cd ${mac.dir}/src
${exports}
if [[ -d node_modules ]]; then
  node lab/dependencies.mjs
else
  npm ci --no-audit --no-fund
fi
tree() { node -e 'import("./lab/lib/native.mjs").then((native) => console.log(native.nativeTree("apps/mobile/ios")))'; }
stamp=../prebuild.stamp
recorded=($(cat $stamp 2>/dev/null || true))
stale=""
if [[ ! -d apps/mobile/ios/Pods ]]; then stale="there is no native project"
elif [[ "\${recorded[1]:-}" != ${inputs} ]]; then stale="a tracked file of apps/mobile outside src, the lock file or a setting changed"
elif [[ "\${recorded[2]:-}" != "$(tree)" ]]; then stale="the native project is not the one expo prebuild generated"
fi
if [[ -n $stale ]]; then
  echo "expo prebuild and pod install run: $stale."
  (cd apps/mobile && ../../node_modules/.bin/expo prebuild --platform ios --no-install --clean && cd ios && pod install)
  echo "${inputs} $(tree)" > $stamp
else
  echo "expo prebuild and pod install skipped: the native project is the one generated from these tracked files, lock file and settings."
fi
echo "native project $(tree)"
cat > ../lab.entitlements <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>keychain-access-groups</key><array><string>$(AppIdentifierPrefix)${lab.ios.appId}</string></array></dict></plist>
PLIST
entitlements=$(cd .. && pwd)/lab.entitlements
cd apps/mobile/ios
workspace=$(ls -d *.xcworkspace | head -1)
xcodebuild -workspace "$workspace" -scheme "\${workspace%.xcworkspace}" -configuration Release -sdk iphonesimulator \\
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ../../../../build ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \\
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGN_ENTITLEMENTS="$entitlements" build | tail -30
`,
  { timeout: 120 * 60 * 1000 },
);

const identity = { ...builtApp(lab, mac), xcode: mac.read("xcodebuild -version | head -1") };
const refused = entitlementProblem(identity.entitlements, lab.ios.appId);
if (refused) throw Error(`${identity.app} ${refused}`);
const record = {
  revision: execFileSync("git", ["-C", lab.root, "rev-parse", "--verify", "HEAD"], { encoding: "utf8" }).trim(),
  host: mac.host,
  variant: "development bundle id, Release configuration for the simulator with the JavaScript bundle embedded, arm64",
  seconds: Math.round((Date.now() - started) / 1000),
  prebuildInputs: inputs,
  ...identity,
  settings: { ...settings, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "[local key]" },
};
mkdirSync(join(evidence, "ios"), { recursive: true });
writeFileSync(join(evidence, "ios/build.json"), JSON.stringify(record, null, 2) + "\n");
console.log(`${record.app} (${record.bundleId}), JavaScript ${record.bundleSha256.slice(0, 12)}, built on ${mac.host} from ${record.revision} in ${record.seconds}s`);
