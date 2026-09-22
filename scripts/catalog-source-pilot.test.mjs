// Lightweight visual smoke test. Reuses installed Chrome; downloads no browser.
// node scripts/catalog-source-pilot.test.mjs /absolute/pilot-directory
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const directory = process.argv[2];
if (!directory) throw new Error("Provide pilot directory");
const data = JSON.parse(
  await readFile(join(directory, "results.json"), "utf8"),
);
assert.equal(data.games.length, 10);
assert.equal(new Set(data.games.map((g) => g.qid)).size, 10);
assert.equal(data.games.filter((g) => g.cover).length, 10);
assert.equal(data.games.filter((g) => g.appid).length, 8);
for (const g of data.games) {
  assert(g.synopsis.text.length > 30);
  assert(g.platforms.length > 0);
  assert(
    !g.platforms.some((p) => /^Q\d+$/.test(p)),
    `${g.name}: unresolved platform`,
  );
  assert(g.cover.width >= 200 && g.cover.height >= 200);
  assert(g.cover.bytes < 200_000);
  if (g.trailer) {
    assert.match(g.trailer.id, /^[\w-]{11}$/);
    assert.equal(g.trailer.oembed, true);
    assert.equal(g.trailer.playbackTested, false);
  }
}
const screenshots = await mkdtemp(join(tmpdir(), "catalog-source-pilot-"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 },
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(join(directory, "index.html")).href);
  assert.equal(
    await page
      .locator("article img")
      .evaluateAll(
        (imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
      ),
    10,
  );
  assert.equal(
    await page.locator("iframe").count(),
    0,
    "No eager video players",
  );
  await page.screenshot({ path: join(screenshots, "desktop.png") });
  await page.setViewportSize({ width: 320, height: 800 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({ path: join(screenshots, "mobile.png") });
  await page.locator("#search").fill("persona");
  assert.equal(await page.locator("article:visible").count(), 1);
  assert.match(await page.locator("article:visible h2").textContent(), /Royal/);
  await page.locator("#search").fill("not a game");
  assert.equal(await page.locator("article:visible").count(), 0);
  assert.equal(await page.locator(".empty").isVisible(), true);
  await page.locator("#search").fill("");
  assert.equal(await page.locator("article:visible").count(), 10);
  // Test embedded player creation on an intercepted HTTPS origin, no local server.
  const html = await readFile(join(directory, "index.html"), "utf8");
  await page.route("https://catalog-pilot.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto("https://catalog-pilot.test/");
  await page.locator('[data-video="FqBj2IGg6Uw"]').click();
  assert.equal(await page.locator("iframe").count(), 1);
  const frame = page.locator("iframe");
  assert.match(
    await frame.getAttribute("src"),
    /youtube-nocookie.com\/embed\/FqBj2IGg6Uw/,
  );
  // This observation is diagnostic only; oEmbed and DOM insertion aren't playback.
  await page.waitForTimeout(2500);
  const child = page.frames().find((f) => f.url().includes("youtube-nocookie"));
  let playbackObservation = "Player frame unavailable";
  if (child)
    try {
      playbackObservation = (
        await child.locator("body").innerText({ timeout: 3000 })
      ).slice(0, 2000);
    } catch (e) {
      playbackObservation = e.message;
    }
  await writeFile(
    join(screenshots, "playback-observation.txt"),
    playbackObservation,
  );
  await page.locator('[data-video="FqBj2IGg6Uw"]').click();
  assert.equal(await page.locator("iframe").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        passed: true,
        covers: 10,
        trailersWithOembed: data.games.filter((g) => g.trailer).length,
        screenSizes: [1200, 320],
        screenshots,
        playbackObservation,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
