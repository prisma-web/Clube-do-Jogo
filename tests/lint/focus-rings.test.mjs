import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = new URL("../../apps/web/src/", import.meta.url).pathname;

const TEMPORARY_ALLOWLIST_OTHER_STREAMS = new Set([
  "components/diary/showcase-editor.tsx",
  "components/notes/note-composer.tsx",
  "components/notes/note-entry.tsx",
  "styles/themes/cosmic-campfire.css",
]);

function sources(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(path);
  }
  return out;
}

export function problems(line) {
  const out = [];
  const tokens = line.split(/[\s'"`]+/);
  const ringInset = tokens.some((token) => /(^|:)ring-inset$/.test(token));
  for (const token of tokens) {
    const isFocus = /(^|:)(group-|peer-)?focus(-visible|-within)?(\/\w+)?:/.test(token);
    const offset = /(^|:)outline-offset-(\[?)(\d+(?:\.\d+)?)(px)?\]?$/.exec(token);
    if (offset && Number(offset[3]) > 0 && !/(^|:)-outline-offset/.test(token)) out.push(`outward outline offset: ${token}`);
    if (!isFocus) continue;
    const shadow = /:shadow-\[(.+)\]$/.exec(token);
    if (shadow) {
      const layers = shadow[1].split(/,(?![^(]*\))/);
      if (layers.some((layer) => !layer.startsWith("inset_") && layer !== "none")) out.push(`outer focus shadow: ${token}`);
    }
    if (/:ring(-\d+|-\[[^\]]+\])?$/.test(token) && !ringInset) out.push(`outer focus ring: ${token}`);
    if (/:ring-offset-(\d+|\[[^\]]+\])$/.test(token) && !/:ring-offset-0$/.test(token)) out.push(`outer focus ring offset: ${token}`);
  }
  const css = /outline-offset:\s*(\d+(?:\.\d+)?)px/.exec(line);
  if (css && Number(css[1]) > 0) out.push(`outward outline offset in CSS: ${css[0]}`);
  return out;
}

test("focus and selection indicators are drawn inside, never clipped by a container", () => {
  const found = [];
  const pendingSeen = new Set();
  for (const file of sources(ROOT)) {
    const name = relative(ROOT, file);
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        for (const problem of problems(line)) {
          if (TEMPORARY_ALLOWLIST_OTHER_STREAMS.has(name)) pendingSeen.add(name);
          else found.push(`${name}:${index + 1}  ${problem}`);
        }
      });
  }
  assert.deepEqual(found, [], `Draw focus inside: outline with a negative offset, or an inset shadow / ring-inset.\n${found.join("\n")}`);
  const stale = [...TEMPORARY_ALLOWLIST_OTHER_STREAMS].filter((name) => !pendingSeen.has(name));
  assert.deepEqual(stale, [], `These files no longer draw focus outside: remove them from TEMPORARY_ALLOWLIST_OTHER_STREAMS.\n${stale.join("\n")}`);
});

test("the guard catches the outward cases and lets the inside ones through", () => {
  assert.equal(problems(`className="focus:shadow-[0_0_0_3px_var(--accent-soft)]"`).length, 1);
  assert.equal(problems(`className="focus-within:shadow-[inset_0_0_0_1px_var(--accent),0_0_0_3px_red]"`).length, 1);
  assert.equal(problems(`className="focus-visible:ring-2"`).length, 1);
  assert.equal(problems(`className="focus-visible:ring-2 focus-visible:ring-inset"`).length, 0);
  assert.equal(problems(`className="focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-offset-2"`).length, 1);
  assert.equal(problems(`className="outline-offset-4"`).length, 1);
  assert.equal(problems(`className="focus-visible:outline-offset-[3px]"`).length, 1);
  assert.equal(problems(`  outline-offset: 2px;`).length, 1);
  assert.equal(problems(`className="focus:shadow-[inset_0_0_0_1px_var(--accent),inset_0_0_0_3px_var(--accent-soft)]"`).length, 0);
  assert.equal(problems(`className="-outline-offset-[3px] focus-visible:outline-offset-[-3px]"`).length, 0);
  assert.equal(problems(`  outline-offset: -2px;`).length, 0);
});
