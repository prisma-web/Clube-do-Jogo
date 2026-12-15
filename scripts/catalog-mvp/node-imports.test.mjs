import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const NODE_PIPELINES = ["scripts/catalog-mvp", "scripts/catalog-pilot", "scripts/catalog-priority", "scripts/cgdb"];
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

async function scripts(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const path = resolve(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : scripts(path);
    return entry.name.endsWith(".mjs") && !entry.name.endsWith(".test.mjs") ? [path] : [];
  }));
  return files.flat();
}

async function typescriptImports(file) {
  const source = await readFile(file, "utf8");
  return [...source.matchAll(SPECIFIER)]
    .map((match) => match[1])
    .filter((specifier) => /^@clube-do-jogo\/domain\/[a-z0-9-]+$/.test(specifier) || (specifier.startsWith(".") && specifier.endsWith(".ts")))
    .map((specifier) => (specifier.startsWith(".") ? pathToFileURL(resolve(dirname(file), specifier)).href : specifier));
}

test("every TypeScript module a catalog pipeline imports loads under plain node", async () => {
  const targets = new Map();
  for (const folder of NODE_PIPELINES)
    for (const file of await scripts(resolve(root, folder)))
      for (const target of await typescriptImports(file)) targets.set(target, relative(root, file));
  assert.ok([...targets.keys()].some((target) => target.endsWith("apps/web/src/lib/file-catalog.ts")), "scripts/cgdb/release.mjs reaches file-catalog.ts");
  assert.ok(targets.has("@clube-do-jogo/domain/catalog-popularity"));
  const failures = [];
  for (const [target, importer] of targets) {
    try {
      await import(target);
    } catch (error) {
      failures.push(`${importer} → ${target.replace(pathToFileURL(root).href, "")}: ${error.code || error.message}`);
    }
  }
  assert.deepEqual(failures, []);
});
