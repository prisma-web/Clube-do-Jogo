// Visual check of GameCover in the Estúdio cover lab (/mvp/covers, Harbor env clube-do-jogo/mvp).
// Read-only. Screenshots every group (portrait, landscape, square, edition packs, the 3–5
// edition geometry test, fallbacks) and asserts the layout each one must use.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const base = process.env.CATALOG_STUDIO_URL || "http://127.0.0.1:43125";
const out = new URL("../../.local/catalog-mvp/verification/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1.5 });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/mvp/covers`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Capas no app" }).waitFor();
  // Every image settled (loaded or failed) before measuring.
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  // `complete` precedes decoding: a screenshot taken now can show empty slices.
  // Lazy images below the fold have not started loading: decode() would wait on them forever.
  const settle = () => page.evaluate(() => Promise.all([...document.images]
    .filter((image) => image.complete && image.naturalWidth)
    .map((image) => Promise.race([image.decode().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]))));
  await settle();
  await page.waitForTimeout(400);
  const groups = await page.locator("[data-cover-group]").evaluateAll((sections) => sections.map((section) => ({
    id: section.getAttribute("data-cover-group"),
    specimens: section.querySelectorAll("[data-cover-specimen]").length,
    packs: section.querySelectorAll('[data-cover="pack"]').length,
    contained: section.querySelectorAll('[data-cover="contained"]').length,
    // Slices per pack, to tell 2-, 3-, 4- and 5-edition packs apart.
    slices: [...section.querySelectorAll('[data-cover="pack"]')].map((pack) => pack.querySelectorAll("img").length),
    broken: [...section.querySelectorAll("img")].filter((image) => !image.naturalWidth).length,
  })));
  const by = Object.fromEntries(groups.map((group) => [group.id, group]));
  const report = { base, groups, errors };
  for (const id of ["lab-vertical", "lab-horizontal", "lab-square"]) assert.ok(by[id].specimens > 0, `${id} has samples`);
  assert.equal(by["lab-vertical"].contained + by["lab-vertical"].packs, 0, "portrait art is a plain image");
  assert.equal(by["lab-horizontal"].contained, by["lab-horizontal"].specimens * 3, "landscape art is contained in all three frames");
  assert.equal(by["lab-square"].contained, by["lab-square"].specimens * 3, "square art is contained in all three frames");
  if (by["lab-bundles"].specimens) {
    assert.equal(by["lab-bundles"].packs, by["lab-bundles"].specimens * 3, "paired releases render as packs");
    assert.ok(by["lab-bundles"].slices.every((count) => count >= 2 && count <= 5));
    for (const count of [3, 4, 5]) assert.ok(by["lab-assembled"].slices.includes(count), `${count}-edition pack rendered`);
  }
  for (const group of groups) if (group.id !== "lab-fallback") assert.equal(group.broken, 0, `${group.id}: every image loaded`);
  for (const group of groups) {
    const section = page.locator(`[data-cover-group="${group.id}"]`);
    await section.scrollIntoViewIfNeeded();
    await settle();
    await page.waitForTimeout(250);
    await section.screenshot({ path: `${out}covers-${group.id.replace("lab-", "")}.png` });
  }
  // The same covers at phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  await page.waitForTimeout(300);
  // A phone-sized excerpt: the first rows of real packs.
  const mobile = await page.locator('[data-cover-group="lab-bundles"]').boundingBox();
  await page.screenshot({ path: `${out}covers-bundles-mobile.png`, fullPage: true,
    clip: { x: mobile.x, y: mobile.y, width: mobile.width, height: Math.min(mobile.height, 1500) } });
  // Review filters and the edition section of a paired release.
  await page.setViewportSize({ width: 1280, height: 1000 });
  const listed = {};
  for (const [name, query] of [["horizontal", "cover=horizontal"], ["sem-vertical", "cover=without-vertical"], ["pacotes", "bundle=yes"],
    ["sem-trailer", "trailer=missing"], ["compressao-pendente", "compression=pending"]]) {
    await page.goto(`${base}/mvp/games?${query}`, { waitUntil: "load" });
    await page.waitForTimeout(600);
    listed[name] = (await page.locator("main p").first().innerText()).replace(/\s+/g, " ");
    await settle();
    await page.screenshot({ path: `${out}studio-filtro-${name}.png` });
  }
  report.filters = listed;
  const bundle = page.locator('main a[href^="/mvp/game/"]:not([aria-hidden])').first();
  await page.goto(`${base}/mvp/games?bundle=yes`, { waitUntil: "load" });
  if (await bundle.count()) {
    await bundle.click();
    await page.getByRole("heading", { name: "Capa e trailer" }).waitFor();
    assert.ok(await page.locator('[aria-label="Edições desta ficha"] figure').count() >= 2, "edition covers listed for review");
    await settle();
    await page.screenshot({ path: `${out}studio-ficha-pacote.png`, fullPage: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...report, screenshots: out }, null, 1));
} finally {
  await browser.close();
}
