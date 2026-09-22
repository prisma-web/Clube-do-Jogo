// One short-lived browser, no remote runtime or containers.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = "http://127.0.0.1:43125";
const out = new URL("../../.local/catalog-mvp/verification/", import.meta.url)
  .pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [],
  remote = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(base) && !r.url().startsWith("data:"))
      remote.push(r.url());
  });
  const data = await (
    await page.request.get(base + "/api/local-catalog")
  ).json();
  assert.equal(data.games.length, 100);
  assert.ok(data.games.every(g => g.image_url && g.title && g.description?.trim() && g.platforms?.length),'Every seed has the four MVP fields');
  assert.equal(
    (
      await page.request.get(base + "/api/local-catalog", {
        headers: { Host: "attacker.example" },
      })
    ).status(),
    404,
  );
  assert.equal(
    (await page.request.post(base + "/api/local-catalog/a.json")).status(),
    405,
  );
  const game = data.games.find((g) => g.title === "Hades");
  assert.ok(game);
  assert.equal(
    (await page.request.post(base + "/api/local-catalog")).status(),
    405,
  );
  assert.equal((await page.request.get(base + "/api/games")).status(), 404);
  assert.equal(
    (await page.request.get(base + "/api/local-catalog/not-an-id")).status(),
    404,
  );
  await page.goto(base + "/jogos", { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Explore o catálogo" }).waitFor();
  await page.getByRole("searchbox").fill("hades");
  await page.getByRole("heading", { name: "Hades", exact: true }).waitFor();
  assert.equal(
    await page.locator("html").getAttribute("data-theme"),
    "original",
  );
  await page.getByRole("searchbox").fill("");
  await page.getByRole('searchbox').fill('definitivamente-inexistente');
  await page.getByRole('heading',{name:'Nenhum jogo encontrado'}).waitFor();
  await page.getByRole('button',{name:'Limpar filtros'}).click();
  while(await page.getByRole('button',{name:'Mostrar mais jogos'}).count())await page.getByRole('button',{name:'Mostrar mais jogos'}).click();
  assert.equal(await page.locator('main li a[href^="/jogos/"]').count(),100);
  await page.getByRole('searchbox').fill('hades');
  await page.getByRole('searchbox').fill('');
  await page.screenshot({ path: out + "catalog-desktop.png" });
  await page.goto(base + "/jogos/" + game.id, { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "+ Quero jogar", exact: true })
    .click();
  await page.getByLabel("Seu progresso").selectOption("playing");
  await page
    .getByRole("button", { name: "Escolher para o clube", exact: true })
    .click();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.getByLabel("Seu progresso").inputValue(), "playing");
  await page.screenshot({ path: out + "game-desktop.png" });
  await page.goto(base + "/seus-jogos", { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Hades", exact: true }).waitFor();
  await page.goto(base + "/c/clube-do-jogo/jogo-do-mes", {
    waitUntil: "networkidle",
  });
  await page.getByRole("button", { name: "Remover escolha do clube" }).click();
  await page.goto(base + "/seus-jogos", { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Hades", exact: true }).waitFor();
  for (const width of [900, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(base + "/jogos", { waitUntil: "networkidle" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `catalog overflow ${width}`,
    );
    await page.goto(base + "/jogos/" + game.id, { waitUntil: "networkidle" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `game overflow ${width}`,
    );
    if (width === 375)
      await page.screenshot({ path: out + "game-mobile.png", fullPage: true });
  }
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const axe = await page.evaluate(
    async () =>
      await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
      }),
  );
  const violations = axe.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.length,
  }));
  assert.deepEqual(violations, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
  console.log(
    JSON.stringify({
      games: data.games.length,
      backlogPersistence: true,
      clubSeparate: true,
      theme: "original",
      responsive: [1440, 900, 375, 320],
      axe: violations,
      errors,
      remote,
      screenshots: out,
    }),
  );
} finally {
  await browser.close();
}
