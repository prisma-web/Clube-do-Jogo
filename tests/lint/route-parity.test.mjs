import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

const WEB_ONLY = {
  admin: "internal back office",
  "auth/auth-code-error": "OAuth error page of the browser flow",
  "c/[slug]/jogo-do-mes": "redirect kept for old links",
  "c/[slug]/jogos": "same page as /jogos, kept for old links",
  "c/[slug]/jogos/[id]": "redirect kept for old links",
  configuracoes: "same page as /conta, kept for old links",
  diario: "redirect kept for old links",
  "jogo-do-mes": "redirect kept for old links",
  "meus-jogos": "redirect kept for old links",
  "mvp/[[...path]]": "internal catalog pilot",
  "mvp/review": "internal catalog pilot",
  "prototipos/pacote": "internal prototype",
  ranking: "redirect kept for old links",
  "seus-jogos": "redirect kept for old links",
  sobre: "public presentation of the site",
};

const APP_ONLY = {
  "": "opens the first tab",
  "auth/callback": "deep link that ends the native sign-in",
  "biblioteca/anotacoes": "redirect kept for old links; the web does it in next.config.ts",
  "biblioteca/lista": "native page of a library list",
  "c/[slug]/votacao-rapida": "the web opens the deck as a layer of the club page",
  clube: "native tab",
  "dev/ui": "kit gallery for development",
  "jogos/[id]/galeria": "the web opens the gallery as a layer of the game page",
  novidades: "the web opens the updates as a dialog",
};

export function routeOf(file) {
  return file
    .replace(/\.tsx?$/, "")
    .split("/")
    .filter((part) => part && part !== "page" && part !== "index" && !/^\(.*\)$/.test(part))
    .join("/");
}

function routes(root, isPage) {
  return new Set(readdirSync(new URL(root, import.meta.url), { recursive: true }).filter(isPage).map(routeOf));
}

export function unexplained(from, to, exceptions) {
  return [...from].filter((route) => !to.has(route) && !(route in exceptions)).sort();
}

const web = routes("../../apps/web/src/app", (file) => /(^|\/)page\.tsx$/.test(file));
const app = routes("../../apps/mobile/src/app", (file) => /\.tsx?$/.test(file) && !/(^|\/)(_layout|\+[\w-]+)\.tsx?$/.test(file));

test("a page a member can open exists on the web and in the app", () => {
  assert.deepEqual(unexplained(web, app, WEB_ONLY), [], "Add the screen to apps/mobile/src/app, or add the route to WEB_ONLY with the reason it is missing there.");
  assert.deepEqual(unexplained(app, web, APP_ONLY), [], "Add the page to apps/web/src/app, or add the route to APP_ONLY with the reason it is missing there.");
});

test("no exception outlives the route it explains", () => {
  assert.deepEqual(Object.keys(WEB_ONLY).filter((route) => !web.has(route) || app.has(route)), []);
  assert.deepEqual(Object.keys(APP_ONLY).filter((route) => !app.has(route) || web.has(route)), []);
});

test("groups and file names do not count, and a new page on one side is reported", () => {
  assert.equal(routeOf("c/[slug]/encontros/(lista)/page.tsx"), "c/[slug]/encontros");
  assert.equal(routeOf("(tabs)/clube.tsx"), "clube");
  assert.equal(routeOf("perfil/index.tsx"), "perfil");
  assert.deepEqual(unexplained(new Set(["sorteio", "sobre"]), new Set(), { sobre: "" }), ["sorteio"]);
});
