// Browser smoke test for "Catálogo · Estúdio local" (Harbor env clube-do-jogo/mvp, port 43125).
// Read-only: one short-lived browser, no remote requests allowed except images it already serves.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const base = process.env.CATALOG_STUDIO_URL || "http://127.0.0.1:43125";
const out = new URL("../../.local/catalog-mvp/verification/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [], remote = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!r.url().startsWith(base) && !r.url().startsWith("data:")) remote.push(r.url()); });

  // API: compact status only, localhost-only, read-only.
  const status = await (await page.request.get(`${base}/api/local-catalog`)).json();
  assert.ok(Number.isInteger(status.games) && status.games > 0, "status reports a game count");
  assert.ok(status.stats?.total >= status.stats?.ready, "status carries catalog stats");
  assert.equal((await page.request.get(`${base}/api/local-catalog`, { headers: { Host: "attacker.example" } })).status(), 404);
  assert.equal((await page.request.post(`${base}/api/local-catalog`)).status(), 405);
  assert.equal((await page.request.get(`${base}/api/local-catalog/not-an-id`)).status(), 404);
  assert.equal((await page.request.get(`${base}/api/local-catalog/review-sheet/..%2F..%2Fcatalog.json`)).status(), 404);

  // Overview.
  let started = Date.now();
  await page.goto(`${base}/mvp/catalog`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Visão geral" }).waitFor();
  for (const name of ["Estado das fichas", "Refino automático de mídia", "Refino LLM — última decisão", "Cobertura dos campos"])
    await page.getByRole("heading", { name }).waitFor();
  const timings = { overviewMs: Date.now() - started };
  await page.screenshot({ path: `${out}studio-overview.png`, fullPage: true });

  // Filtered list → first game.
  started = Date.now();
  await page.goto(`${base}/mvp/games?llm=reviewed`, { waitUntil: "networkidle" });
  timings.listMs = Date.now() - started;
  await page.getByRole("heading", { name: /Jogos|Refino LLM/ }).waitFor();
  const first = page.locator('main a[href^="/mvp/game/"]:not([aria-hidden])').first();
  const title = (await first.textContent())?.trim();
  assert.ok(title, "reviewed filter lists at least one game");
  started = Date.now();
  await first.click();
  await page.getByRole("heading", { name: title, exact: true }).waitFor();
  await page.getByRole("heading", { name: "Refino LLM" }).waitFor();
  timings.gameMs = Date.now() - started;
  await page.screenshot({ path: `${out}studio-game.png`, fullPage: true });

  // Retired routes redirect instead of 404.
  await page.goto(`${base}/mvp/review`, { waitUntil: "networkidle" });
  assert.match(page.url(), /\/mvp\/games/);

  for (const width of [900, 390]) {
    await page.setViewportSize({ width, height: 850 });
    for (const path of ["/mvp/catalog", "/mvp/games"]) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${path} @${width}`);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, [], "the studio must not load remote resources by default");
  console.log(JSON.stringify({ ok: true, games: status.games, timings, screenshots: out }));
} finally {
  await browser.close();
}
