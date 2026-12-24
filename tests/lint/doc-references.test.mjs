import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const REPO_PATH = /`((?:apps|packages|docs|scripts|infra|tests|supabase|lab|eslint|updates|data|\.github|\.agents|\.claude)\/[\w./()[\]@-]+)(?::\d[\d-]*)?`/g;
const LINK = /\]\((?!https?:|mailto:|#)([^)\s#]+)(?:#[^)]*)?\)/g;
const SCRIPT = /\bnpm run (?:-s |--silent )?([\w:.-]*\w)/g;

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);

function ignored(paths) {
  if (paths.length === 0) return new Set();
  const { stdout } = spawnSync("git", ["check-ignore", "-z", "--no-index", "--stdin"], { cwd: ROOT, encoding: "utf8", input: paths.join("\0") });
  return new Set(stdout.split("\0").filter(Boolean));
}

export function references(file, text) {
  const paths = [...text.matchAll(REPO_PATH)].map(([, path]) => path.replace(/[./]+$/, ""));
  const links = [...text.replace(/`[^`\n]*`/g, "").matchAll(LINK)].map(([, path]) => normalize(join(dirname(file), decodeURIComponent(path))).replace(/\/$/, ""));
  return { paths: [...new Set([...paths, ...links])], scripts: [...new Set([...text.matchAll(SCRIPT)].map(([, name]) => name))] };
}

export function dead({ paths, scripts }, files, known) {
  return [
    ...paths.filter((path) => !files.some((file) => file === path || file.startsWith(`${path}/`) || (/\/\d{3}$/.test(path) && file.startsWith(`${path}_`)))),
    ...scripts.filter((name) => !known.has(name)).map((name) => `npm run ${name}`),
  ];
}

test("every path, link and npm script a document names exists", () => {
  const files = [...new Set(git("ls-files", "-z", "--cached", "--others", "--exclude-standard"))];
  const scripts = new Set(files.filter((file) => /(^|\/)package\.json$/.test(file)).flatMap((file) => Object.keys(JSON.parse(readFileSync(join(ROOT, file), "utf8")).scripts ?? {})));
  const found = files.filter((file) => file.endsWith(".md")).flatMap((file) => dead(references(file, readFileSync(join(ROOT, file), "utf8")), files, scripts).map((name) => ({ file, name })));
  const local = ignored([...new Set(found.map(({ name }) => name).filter((name) => !name.startsWith("npm run ")))]);
  assert.deepEqual(found.filter(({ name }) => !local.has(name)).map(({ file, name }) => `${file}: ${name}`), [], "Point the document at the file that exists now, or delete the sentence.");
});

test("a dead path, link or script is reported, and a prefix, a line number or a web link is not", () => {
  const files = ["docs/a.md", "infra/neon-app/002_detach.sql", "apps/web/src/lib/x.ts"];
  const check = (text) => dead(references("docs/a.md", text), files, new Set(["lint"]));
  assert.deepEqual(check("`apps/web/src/lib/gone.ts`, `apps/web/src/lib/x`, [b](b.md) and npm run gone."), ["apps/web/src/lib/gone.ts", "apps/web/src/lib/x", "docs/b.md", "npm run gone"]);
  assert.deepEqual(check("`infra/neon-app/002`, `apps/web/src/lib/x.ts:12`, `docs/`, [web](https://x.test/y) [top](#top) `@[Nome](uuid)` npm run -s lint."), []);
});
