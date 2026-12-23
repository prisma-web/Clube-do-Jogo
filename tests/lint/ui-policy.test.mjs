import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("../../", import.meta.url);
const WEB = "apps/web/src/";
const APP = "apps/mobile/src/";
const STUDIO = `${WEB}components/catalog-mvp/`;
const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";

export const POLICIES = [
  {
    name: "colours come from the theme, not from the Tailwind palette",
    roots: [WEB, APP],
    pattern: new RegExp(`\\b(bg|text|border|ring|from|to|via|fill|stroke)-(${PALETTE})-\\d{2,3}\\b`),
    fix: "Use a theme token (packages/domain/src/theme-tokens.ts).",
  },
  {
    name: "pickers and expanding sections use the kit",
    roots: [WEB],
    ignore: [STUDIO],
    pattern: /<(select|details)\b|<input\b[^>]*\btype="(date|time|month|datetime-local)"/,
    fix: "Use Select, DatePicker or Disclosure from components/ui.",
  },
  {
    name: "layers come from components/ui, so Back and Esc close the top one",
    roots: [WEB],
    ignore: [`${WEB}components/ui/`],
    allow: [`${WEB}components/image-viewer.tsx`, `${WEB}components/quick-voting-deck.tsx`, `${WEB}components/conversation/message-bubble.tsx`],
    pattern: /from ["'](@radix-ui\/react-(dialog|popover|dropdown-menu)|@base-ui\/react[^"']*)["']/,
    fix: "Use Sheet, Confirm, Menu or Popover from components/ui, or call useBackDismiss and add the file to allow.",
  },
  {
    name: "sideways rows use HorizontalScroller",
    roots: [WEB],
    ignore: [`${WEB}components/ui/horizontal-scroller.tsx`, `${WEB}styles/base.css`],
    allow: [`${WEB}components/conversation/emoji-picker.tsx`, `${WEB}components/image-viewer.tsx`],
    pattern: /\boverflow-x-(auto|scroll)\b/,
    fix: "Use HorizontalScroller (components/ui/horizontal-scroller.tsx).",
  },
  {
    name: "page heights use svh or dvh, never vh",
    roots: [WEB],
    ignore: [STUDIO, `${WEB}styles/themes/`, `${WEB}components/theme-scene`, `${WEB}lib/maintenance.ts`],
    pattern: /\b(min-|max-)?h-screen\b|(?<![\w.])\d+vh\b/,
    fix: "The phone's browser bar changes vh: use svh in the page and dvh in fixed layers.",
  },
];

function sources(root) {
  return readdirSync(new URL(root, ROOT), { recursive: true })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => `${root}${file}`);
}

const read = (file) => readFileSync(new URL(file.split("/").map(encodeURIComponent).join("/"), ROOT), "utf8");

export function offences(policy, files) {
  return files
    .filter(({ name }) => ![...(policy.ignore ?? []), ...(policy.allow ?? [])].some((prefix) => name.startsWith(prefix)))
    .flatMap(({ name, text }) => text.split("\n").flatMap((line, index) => (policy.pattern.test(line) ? [`${name}:${index + 1}`] : [])));
}

const files = [WEB, APP].flatMap(sources).map((name) => ({ name, text: read(name) }));
const under = (roots) => files.filter(({ name }) => roots.some((root) => name.startsWith(root)));

for (const policy of POLICIES) {
  test(policy.name, () => {
    assert.deepEqual(offences(policy, under(policy.roots)), [], policy.fix);
    const stale = (policy.allow ?? []).filter((name) => !files.some((file) => file.name === name && policy.pattern.test(file.text)));
    assert.deepEqual(stale, [], "Remove the files that no longer need the exception from allow.");
  });
}

export function animatedProperties(css) {
  return [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)].flatMap(([, name, body]) =>
    [...body.matchAll(/\{([^{}]*)\}/g)].flatMap(([, block]) =>
      [...block.matchAll(/(?:^|;)\s*(--)?([\w-]+)\s*:/g)].map((match) => ({ name, property: `${match[1] ?? ""}${match[2]}` })),
    ),
  );
}

test("keyframes move only transform and opacity, which the compositor animates without layout or paint", () => {
  const allowed = new Set(["transform", "opacity", "translate", "scale", "rotate", "animation-timing-function"]);
  const found = files
    .filter(({ name }) => name.endsWith(".css") && !name.startsWith(STUDIO))
    .flatMap(({ name, text }) => animatedProperties(text).filter(({ property }) => !allowed.has(property)).map((item) => `${name} @keyframes ${item.name}: ${item.property}`));
  assert.deepEqual(found, []);
});

test("text-sys-red does not spread: red text on light paper needs the tone classes", () => {
  const count = (root) => under([root]).reduce((total, { text }) => total + (text.match(/\btext-sys-red\b/g)?.length ?? 0), 0);
  const today = { web: count(WEB), app: count(APP) };
  assert.ok(today.web <= 3 && today.app <= 21, `Use "tone-negative tone-text" instead. Now ${JSON.stringify(today)}; the limit is web 3, app 21.`);
});

test("each policy catches its case", () => {
  const cases = {
    "colours come from the theme, not from the Tailwind palette": ['className="bg-violet-500"', 'className="bg-white/10 text-label"'],
    "pickers and expanding sections use the kit": ['<input type="date" />', "<Select options={options} />"],
    "layers come from components/ui, so Back and Esc close the top one": ['import * as D from "@radix-ui/react-dialog";', 'import { Sheet } from "@/components/ui/sheet";'],
    "sideways rows use HorizontalScroller": ['className="flex overflow-x-auto"', 'className="overflow-x-clip"'],
    "page heights use svh or dvh, never vh": ['className="h-[80vh]"', 'className="h-[80svh] min-h-dvh"'],
  };
  for (const policy of POLICIES) {
    const [bad, good] = cases[policy.name];
    assert.equal(offences(policy, [{ name: `${WEB}components/x.tsx`, text: bad }]).length, 1, policy.name);
    assert.equal(offences(policy, [{ name: `${WEB}components/x.tsx`, text: good }]).length, 0, policy.name);
  }
  assert.deepEqual(animatedProperties("@keyframes grow { from { width: 0; opacity: 0 } to { width: 9px } }").map(({ property }) => property), ["width", "opacity", "width"]);
});
