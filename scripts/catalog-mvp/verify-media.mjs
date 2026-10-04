// Read-only product smoke: login and catalog projection only; no votes or backlog mutations.
import assert from "node:assert/strict";
import { readFile, mkdir, statfs, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = "http://127.0.0.1:43122";
const directory = ".local/catalog-mvp";
const output = `${directory}/verification`;
const memory = /MemAvailable:\s+(\d+)/.exec(await readFile("/proc/meminfo", "utf8"));
const disk = await statfs(directory);
assert.ok(memory && Number(memory[1]) * 1024 >= 1_500_000_000, "need 1.5GB available RAM before one browser");
assert.ok(disk.bavail * disk.bsize >= 1_000_000_000, "need 1GB available disk before browser verification");
const catalog = JSON.parse(await readFile(`${directory}/catalog.json`, "utf8"));
const ready = catalog.games.filter(g => g.readiness === "ready" && g.screenshot_urls?.length === 5);
const samples = [
  ready.find(g => g.provenance.gallery?.[0]?.kind === "Screenshot Steam"),
  ready.find(g => g.provenance.gallery?.some(asset => /TheGamesDB|LaunchBox/.test(asset.kind))),
];
assert.ok(samples.every(Boolean), "need Steam and archive games with five accepted images");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 }, reducedMotion: "reduce" });
page.setDefaultTimeout(60000);
const errors = [], results = [];
page.on("pageerror", error => errors.push(error.message));
// This verifies local media; external players are outside this smoke and consume unnecessary resources.
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  return [base, "http://127.0.0.1:54381"].includes(url.origin) || !/^https?:$/.test(url.protocol)
    ? route.continue() : route.abort();
});
try {
  await page.goto(`${base}/entrar?next=%2Fjogos`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForLoadState("networkidle");
  console.log(JSON.stringify({ stage: "login-ready" }));
  await page.getByLabel("E-mail", { exact: true }).fill("catalogo@local.test");
  await page.getByLabel("Senha", { exact: true }).fill("Catalogo-local-2026!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(`${base}/jogos`, { timeout: 90000 });
  console.log(JSON.stringify({ stage: "logged-in" }));
  for (const [index, sample] of samples.entries()) {
    const response = await page.request.get(`${base}/api/games/${sample.id}`);
    assert.equal(response.status(), 200);
    const projected = await response.json();
    assert.equal(projected.id, sample.id);
    assert.equal(projected.screenshot_urls.length, 5);
    for (const imageUrl of projected.screenshot_urls) {
      assert.ok(imageUrl.startsWith(`/api/local-catalog/${sample.id}/screenshots/`));
      const image = await page.request.get(base + imageUrl);
      assert.equal(image.status(), 200);
      assert.match(image.headers()["content-type"], /^image\/webp/);
    }
    assert.equal((await page.request.get(`${base}/api/local-catalog/${sample.id}/screenshots/${"0".repeat(64)}`)).status(), 404);
    await page.goto(`${base}/jogos/${sample.id}`, { waitUntil: "domcontentloaded", timeout: 90000 });
    const gallery = page.locator(".game-detail-gallery");
    await gallery.getByRole("heading", { name: "Galeria" }).waitFor();
    await gallery.locator(".game-media-card img").first().evaluate(async image => { if (!image.complete) await image.decode(); });
    await page.screenshot({ path: `${output}/media-${index === 0 ? "steam" : "retro"}-detail-desktop.png`, fullPage: true });
    await gallery.locator(".game-media-card").nth(1).click();
    const dialog = page.getByRole("dialog", { name: `Galeria de ${sample.title}` });
    await dialog.waitFor();
    await dialog.locator(".gallery-viewport img").evaluate(async image => { if (!image.complete) await image.decode(); });
    assert.ok(await dialog.locator(".gallery-viewport img").evaluate(image => image.naturalWidth > 0));
    await page.waitForTimeout(500); // Existing motion overlays settle after image decode.
    await page.screenshot({ path: `${output}/media-${index === 0 ? "steam" : "retro"}-desktop.png` });
    await dialog.getByRole("button", { name: "Próxima imagem", exact: true }).click();
    await dialog.getByRole("button", { name: "Fechar galeria", exact: true }).click();
    results.push({ id: sample.id, title: sample.title, gallery: projected.screenshot_urls.length, dialog: true });
    console.log(JSON.stringify({ stage: "fullstack-gallery", ...results.at(-1) }));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".game-detail-gallery").scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "mobile page does not overflow horizontally");
  await page.screenshot({ path: `${output}/media-retro-mobile.png` });
  await page.locator(".game-detail-gallery .game-media-card").nth(1).click();
  const mobileDialog = page.getByRole("dialog");
  await mobileDialog.waitFor();
  await mobileDialog.locator(".gallery-viewport img").evaluate(async image => { if (!image.complete) await image.decode(); });
  assert.ok(await mobileDialog.locator(".gallery-viewport img").evaluate(image => image.naturalWidth > 0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${output}/media-retro-mobile-dialog.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${output}/media-retro-detail-mobile.png`, fullPage: true });
  const review = await page.goto(`${base}/mvp/review`, { waitUntil: "domcontentloaded", timeout: 90000 });
  assert.equal(review.status(), 200);
  await page.getByRole("heading", { name: "Refino LLM", exact: true }).waitFor();
  await page.getByRole("combobox", { name: "Etapa", exact: true }).waitFor();
  await page.locator("#review-content img").first().evaluate(async image => { if (!image.complete) await image.decode(); });
  assert.ok(await page.locator("#review-content img").first().evaluate(image => image.naturalWidth > 0), "review cover is visible");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "review page fits mobile");
  await page.screenshot({ path: `${output}/media-review-mobile.png` });
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.waitForFunction(() => [...document.querySelectorAll("#review-content img")].filter(image => image.getBoundingClientRect().top < innerHeight).every(image => image.complete && image.naturalWidth > 0));
  await page.screenshot({ path: `${output}/media-review-desktop.png` });
  assert.deepEqual(errors, [], "no client runtime errors");
  const report = { at: new Date().toISOString(), games: results, review: true, mobile: true, externalVideoPlaybackTested: false, errors };
  await writeFile(`${output}/media-smoke.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ stage: "media-smoke-complete", ...report }));
} catch (error) {
  await page.screenshot({ path: `${output}/media-smoke-failure.png` }).catch(() => {});
  console.error(JSON.stringify({ stage: "media-smoke-failed", url: page.url(), errors, error: error.message }));
  throw error;
} finally {
  await browser.close();
}
