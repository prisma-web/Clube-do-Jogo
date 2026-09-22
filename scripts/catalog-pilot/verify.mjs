// One installed Chrome instance, offline media, no server or browser download.
// node scripts/catalog-pilot/verify.mjs /absolute/report.html /absolute/collection
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const [html, directory] = process.argv.slice(2);
const report = JSON.parse(
  await readFile(join(directory, "results.json"), "utf8"),
);
assert.equal(report.games.length, 20);
assert.equal(new Set(report.games.map((g) => g.qid)).size, 20);
assert.equal(report.games.filter((g) => g.group === "steam").length, 10);
assert.equal(
  report.games.filter((g) => g.appid).length,
  9,
  "Disco Elysium has a deprecated edition mapping",
);
const screenshots = await mkdtemp(join(tmpdir(), "catalog-20-"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  // No network needed to validate the deliverable, even when fonts/images fail elsewhere.
  await p.route(/^https?:/, (r) => r.abort());
  await p.goto(pathToFileURL(html).href);
  assert.equal(await p.locator("article").count(), 20);
  const loaded = await p
    .locator(".art>img")
    .evaluateAll(
      (imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
    );
  assert.equal(loaded, await p.locator(".art>img").count());
  assert.equal(await p.locator("iframe").count(), 0);
  for (const width of [1440, 900, 320]) {
    await p.setViewportSize({ width, height: 900 });
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      `Overflow at ${width}`,
    );
    await p.screenshot({ path: join(screenshots, `viewport-${width}.png`) });
  }
  await p.selectOption("#group", "non-steam");
  assert.equal(await p.locator("article:visible").count(), 10);
  await p.locator("#search").fill("pokemon");
  assert.equal(await p.locator("article:visible").count(), 1);
  await p.locator("#search").fill("no such game");
  assert.equal(await p.locator("article:visible").count(), 0);
  assert.equal(await p.locator(".empty").isVisible(), true);
  await p.locator("#search").fill("");
  await p.selectOption("#group", "all");
  await p.setViewportSize({ width: 1200, height: 900 });
  const horizontal = p
    .locator("article")
    .filter({ has: p.locator(".landscape") })
    .first();
  if (await horizontal.count()) {
    await horizontal.scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(screenshots, "horizontal.png") });
    assert.match(
      await horizontal
        .locator(".art")
        .evaluate((e) => e.style.getPropertyValue("--art")),
      /data:image\/webp/,
    );
  }
  const fallback = p.locator(".video-fallback").first();
  if (await fallback.count())
    assert.equal(
      await fallback.locator("button,a").count(),
      0,
      "No fake play control for still images",
    );
  const dates = p.locator(".releases").first();
  await dates.locator("summary").click();
  assert.equal(
    await dates
      .locator("th")
      .allTextContents()
      .then((a) => a.join("|")),
    "Data|Evento|Plataforma|Região",
  );
  await p.setViewportSize({ width: 320, height: 900 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    "Expanded date table overflows viewport",
  );
  assert.deepEqual(errors, []);
  const result = {
    passed: true,
    loadedImages: loaded,
    games: 20,
    screenshots,
    viewportWidths: [1440, 900, 320],
    notes:
      "Offline images, search, source filters, empty state, accent matching, release context and image fallback tested. Trailer playback not tested.",
  };
  await writeFile(
    join(screenshots, "verification.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
