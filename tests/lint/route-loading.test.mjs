import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";

const APP = new URL("../../apps/web/src/app/", import.meta.url);
const WITHOUT_LOADING = {
  "c/[slug]/jogo-do-mes": "redirect",
  "c/[slug]/jogos": "same page as /jogos",
  "c/[slug]/jogos/[id]": "redirect",
  "legal/[page]": "static text",
  "mvp/[[...path]]": "internal catalog pilot",
  "retrospectiva/[year]": "had none when this check started",
};

export function problems(files, exceptions) {
  const folders = (name) => files.filter((file) => file === name || file.endsWith(`/${name}`)).map((file) => dirname(file));
  const pages = folders("page.tsx");
  const loadings = new Set(folders("loading.tsx"));
  return [
    ...pages.filter((page) => page.includes("[") && !loadings.has(page) && !(page in exceptions)).map((page) => `${page} has no loading.tsx`),
    ...[...loadings].flatMap((folder) => pages.filter((page) => page.startsWith(`${folder}/`)).map((page) => `${folder}/loading.tsx also covers ${page}`)),
    ...Object.keys(exceptions).filter((page) => !pages.includes(page) || loadings.has(page)).map((page) => `${page} no longer needs its exception`),
  ].sort();
}

test("a page with a parameter answers the tap with its own skeleton", () => {
  assert.deepEqual(problems(readdirSync(APP, { recursive: true }), WITHOUT_LOADING), [], "Add a loading.tsx beside the page, and put a page that has child routes in a (group) folder.");
});

test("a missing skeleton and one that leaks into child routes are reported", () => {
  assert.deepEqual(problems(["listas/[id]/page.tsx"], {}), ["listas/[id] has no loading.tsx"]);
  assert.deepEqual(problems(["perfil/page.tsx", "perfil/loading.tsx", "perfil/diario/page.tsx"], {}), ["perfil/loading.tsx also covers perfil/diario"]);
  assert.deepEqual(problems(["perfil/(perfil)/page.tsx", "perfil/(perfil)/loading.tsx", "perfil/diario/page.tsx"], {}), []);
});
