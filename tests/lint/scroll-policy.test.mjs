import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const WEB = new URL("../../apps/web/src/", import.meta.url);
const TABS = new URL("../../apps/mobile/app/(app)/(tabs)/", import.meta.url);
const POLICY = ["lib/scroll-restoration.ts", "lib/keyboard.ts", "hooks/use-keyboard-inset.ts"];

const sources = (root) => readdirSync(root, { recursive: true }).filter((name) => /\.tsx?$/.test(name));

export function movesPage(line) {
  return /\bwindow\.scroll(To|By)?\(|\.scrollIntoView\(|history\.scrollRestoration|scrollingElement\b.*\.scroll(To|By|Top =)/.test(line);
}

export function missesTabPress(source) {
  const ownList = /<Screen\b[^>]*scroll=\{false\}/.test(source);
  return ownList && !source.includes("useTabScrollToTop");
}

const FEATURES = new URL("../../apps/mobile/src/", import.meta.url);
const withFeatures = (screen) =>
  [...screen.matchAll(/from '@\/(features\/[^']+)'/g)]
    .map(([, path]) => new URL(`${path}.tsx`, FEATURES))
    .filter((file) => existsSync(file))
    .reduce((text, file) => text + readFileSync(file, "utf8"), screen);

test("only the shared scroll policy moves the page", () => {
  const found = sources(WEB)
    .filter((name) => !POLICY.includes(name))
    .flatMap((name) =>
      readFileSync(new URL(name.split("/").map(encodeURIComponent).join("/"), WEB), "utf8")
        .split("\n")
        .flatMap((line, index) => (movesPage(line) ? [`${name}:${index + 1}`] : [])),
    );
  assert.deepEqual(found, [], "Use the helpers of lib/scroll-restoration.ts (docs/design-system.md, Posição da rolagem)");
});

test("every app tab scrolls to the top when its icon is tapped again", () => {
  const found = sources(TABS).filter((name) => missesTabPress(withFeatures(readFileSync(new URL(name, TABS), "utf8"))));
  assert.deepEqual(found, [], "Give the tab's list the ref of useTabScrollToTop");
});

test("the guard catches the bypasses and lets the helpers through", () => {
  assert.equal(movesPage("window.scrollTo({ top: 0 });"), true);
  assert.equal(movesPage("node?.scrollIntoView();"), true);
  assert.equal(movesPage("scrollToPageTop();"), false);
  assert.equal(movesPage("scroller.scrollBy({ left: 10 });"), false);
  assert.equal(missesTabPress("<Screen scroll={false}><FlatList /></Screen>"), true);
  assert.equal(missesTabPress("<Screen><Text /></Screen>"), false);
});
