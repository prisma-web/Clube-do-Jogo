import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { BOUNDED_LISTS_BASELINE } from "../../eslint/bounded-lists-baseline.mjs";
import { boundedListsPlugin } from "../../eslint/bounded-lists.mjs";
import { BOUNDED_LISTS_FILES } from "../../eslint.config.mjs";

const RULE = "lists/bounded-lists";
const AREA_FILE = "apps/mobile/src/areas/sample/Sample.tsx";

function isolated(baseline = {}) {
  return new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.tsx"],
        languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: { lists: boundedListsPlugin },
        rules: { [RULE]: ["error", { baseline }] },
      },
    ],
  });
}

const project = new ESLint();

async function ruleMessages(eslint, code, filePath = AREA_FILE) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((message) => message.ruleId === RULE);
}

const component = (body) => `export function Sample({ items, limit }) {\n  return <View>{${body}}</View>;\n}\n`;

test("rendering a data array with .map() in an app area is an error", async () => {
  const unbounded = [
    "items.map((item) => <Row key={item.id} item={item} />)",
    "items.map((item) => { const label = item.title; return <Row key={item.id} label={label} />; })",
    "items.map((item) => (item.hidden ? null : <Row key={item.id} />))",
    "items.slice(0, limit).map((item) => <Row key={item.id} />)",
    "items.filter((item) => item.on).map((item) => <Row key={item.id} />)",
    "Array.from({ length: limit }).map((_, index) => <Row key={index} />)",
  ];
  for (const body of unbounded) {
    assert.equal((await ruleMessages(project, component(body))).length, 1, body);
  }
});

test("lists that are small by design pass, and so does .map() that renders nothing", async () => {
  const bounded = [
    "[0, 1, 2].map((index) => <Row key={index} />)",
    "TABS.map((tab) => <Row key={tab} />)",
    "labels.ORDER.map((tab) => <Row key={tab} />)",
    "bounded(items, 4).map((item) => <Row key={item.id} />)",
    "bounded(items, FEW_MAX).filter(Boolean).map((item) => <Row key={item.id} />)",
    "items.slice(0, 4).map((item) => <Row key={item.id} />)",
    "items.slice(0, PREVIEW).map((item) => <Row key={item.id} />)",
    "Array.from({ length: 3 }).map((_, index) => <Row key={index} />)",
    "Object.entries(LABELS).map(([key, label]) => <Row key={key} label={label} />)",
    "items.map((item) => item.id).join(', ')",
  ];
  for (const body of bounded) {
    assert.deepEqual(await ruleMessages(project, component(body)), [], body);
  }
});

test("the rule covers areas and components, not the UI kit or the routes", async () => {
  const code = component("items.map((item) => <Row key={item.id} />)");
  assert.equal((await ruleMessages(project, code, "apps/mobile/src/components/Sample.tsx")).length, 1);
  assert.deepEqual(await ruleMessages(project, code, "apps/mobile/src/ui/sample.tsx"), []);
  assert.deepEqual(await ruleMessages(project, code, "apps/mobile/src/app/sample.tsx"), []);
});

test("a file in the baseline may keep its count but not grow it", async () => {
  const eslint = isolated({ [AREA_FILE]: 1 });
  const one = component("items.map((item) => <Row key={item.id} />)");
  const two = component("[items.map((item) => <Row key={item.id} />), items.map((item) => <Other key={item.id} />)]");
  assert.deepEqual(await ruleMessages(eslint, one), []);
  const grown = await ruleMessages(eslint, two);
  assert.equal(grown.length, 2);
  assert.match(grown[0].message, /predates the rule with 1 .* now has 2/);
});

test("the baseline lists exactly the unbounded .map() calls still in the app", async () => {
  const eslint = isolated();
  const results = await eslint.lintFiles(BOUNDED_LISTS_FILES);
  const found = {};
  for (const result of results) {
    const count = result.messages.filter((message) => message.ruleId === RULE).length;
    if (count) found[result.filePath.slice(process.cwd().length + 1).split("\\").join("/")] = count;
  }
  assert.deepEqual(found, BOUNDED_LISTS_BASELINE, "Lower or remove the entry in eslint/bounded-lists-baseline.mjs when a file loses an unbounded .map(); never raise it.");
});
