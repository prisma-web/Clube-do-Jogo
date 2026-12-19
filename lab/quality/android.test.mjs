import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { matching, parseHierarchy } from "../android/ui.mjs";
import { isPrebuildInput, nativeTree } from "../lib/native.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-android-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" class="android.widget.RadioButton" content-desc="Entrar" enabled="true" bounds="[56,777][540,896]">
<node index="0" text="Entrar" class="android.widget.TextView" content-desc="" enabled="true" bounds="[239,807][363,867]" /></node>
<node index="1" text="voce@exemplo.com" class="android.widget.EditText" content-desc="E-mail" enabled="true" bounds="[56,1052][1024,1185]" />
<node index="2" text="" class="android.widget.Button" content-desc="Entrar" enabled="true" bounds="[56,1596][1024,1752]" />
<node index="3" text="Voc&#234; entrou em Clube &amp; Cia" class="android.widget.TextView" content-desc="" enabled="true" bounds="[10,10][20,20]" />
<node index="4" text="Fora da tela" class="android.widget.TextView" content-desc="" enabled="true" bounds="[0,2400][1080,2400]" />
</hierarchy>UI hierchary dumped to: /dev/tty`;

test("the hierarchy is read with its labels, texts, classes and bounds", () => {
  const nodes = parseHierarchy(xml);
  assert.equal(nodes.length, 6);
  assert.deepEqual(nodes[2], { text: "voce@exemplo.com", label: "E-mail", type: "android.widget.EditText", enabled: true, left: 56, top: 1052, right: 1024, bottom: 1185 });
  assert.equal(nodes[4].text, "Você entrou em Clube & Cia");
});

test("an element is found by exact text or label, narrowed by kind, and never when it has no area", () => {
  const nodes = parseHierarchy(xml);
  assert.equal(matching(nodes, "Entrar").length, 3);
  assert.deepEqual(matching(nodes, "Entrar", "Button").map((node) => node.top), [1596]);
  assert.equal(matching(nodes, "E-mail", "EditText").length, 1);
  assert.equal(matching(nodes, "Entra").length, 0);
  assert.equal(matching(nodes, /^Você entrou em /).length, 1);
  assert.equal(matching(nodes, "Fora da tela").length, 0);
});

test("everything expo prebuild reads is an input: config, assets, plugins, the lock and the JSON the config imports", () => {
  for (const path of [
    "package-lock.json",
    "apps/mobile/app.config.ts",
    "apps/mobile/package.json",
    "apps/mobile/plugins/withQuickSlide.js",
    "apps/mobile/assets/fonts/Inter-400.ttf",
    "apps/mobile/assets/brand/adaptive-foreground.png",
    "apps/mobile/src/theme/theme-fonts.generated.json",
  ])
    assert.ok(isPrebuildInput(path), path);
  for (const path of ["apps/mobile/src/app/index.tsx", "apps/web/package.json", "packages/domain/src/themes.ts"]) assert.ok(!isPrebuildInput(path), path);
});

test("the native project's identity changes with any source file and ignores what the build writes", () => {
  const dir = join(scratch, "android");
  const write = (path, content) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  };
  write("gradlew", "#!/bin/sh\n");
  write("app/src/main/AndroidManifest.xml", "<manifest/>");
  const generated = nativeTree(dir);
  write("app/build/outputs/apk/release/app-release.apk", "apk");
  write(".gradle/9.0/file.lock", "lock");
  write("app/.cxx/cmake.txt", "x");
  write("local.properties", "sdk.dir=/x");
  assert.equal(nativeTree(dir), generated);
  write("app/src/main/AndroidManifest.xml", "<manifest android:debuggable=\"true\"/>");
  const edited = nativeTree(dir);
  assert.notEqual(edited, generated);
  write("app/src/main/java/Extra.kt", "class Extra");
  assert.notEqual(nativeTree(dir), edited);
});
