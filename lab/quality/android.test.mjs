import assert from "node:assert/strict";
import { test } from "node:test";
import { matching, parseHierarchy } from "../android/ui.mjs";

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
