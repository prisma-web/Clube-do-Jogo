// One browser, local read-only fixture. No catalog/social writes or external media.
import assert from "node:assert/strict";
import { readFile, mkdir, statfs } from "node:fs/promises";
import { chromium } from "playwright";

const base = "http://127.0.0.1:43122";
const directory = ".local/catalog-mvp";
const output = `${directory}/verification`;
const memory = /MemAvailable:\s+(\d+)/.exec(await readFile("/proc/meminfo", "utf8"));
const disk = await statfs(directory);
assert.ok(Number(memory?.[1]) * 1024 >= 1_500_000_000, "need 1.5GB available RAM");
assert.ok(disk.bavail * disk.bsize >= 1_000_000_000, "need 1GB disk available");
const { games } = JSON.parse(await readFile(`${directory}/catalog.json`, "utf8"));
const portrait = games.find(g => g.title === "Chrono Trigger" && !g.trailer_url);
const landscape = games.find(g => g.readiness === "ready" && !g.trailer_url && g.provenance?.cover?.width > g.provenance?.cover?.height * 1.1);
const trailer = games.find(g => g.readiness === "ready" && g.trailer_url);
assert.ok(portrait && landscape && trailer, "need portrait, landscape and trailer samples");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 }, reducedMotion: "reduce" });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
await page.route("**/*", route => {
  const request = route.request();
  const url = new URL(request.url());
  const local = [base, "http://127.0.0.1:54381"].includes(url.origin);
  const auth = url.origin === "http://127.0.0.1:54381" && url.pathname.startsWith("/auth/");
  return local && (["GET", "HEAD", "OPTIONS"].includes(request.method()) || auth)
    ? route.continue() : route.abort();
});
try {
  await page.goto(`${base}/entrar?next=%2Fjogos`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByLabel("E-mail", { exact: true }).fill("catalogo@local.test");
  await page.getByLabel("Senha", { exact: true }).fill("Catalogo-local-2026!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(`${base}/jogos`, { timeout: 90000 });
  const pending = games.findLast(game => game.provenance?.platformCoverage && !game.description);
  if (pending) {
    const response = await page.request.get(`${base}/api/catalog/requests?id=${pending.id}`, { timeout: 90000 });
    assert.equal(response.status(), 200, "expanded priority index remains readable by the real API");
    const body = await response.json();
    if (body.state === "published") {
      // The active collector may finish a game between the initial snapshot and this request.
      const live = JSON.parse(await readFile(`${directory}/catalog.json`, "utf8"));
      assert.equal(live.games.find(game => game.id === pending.id)?.readiness, "ready");
    } else {
      assert.ok(["queued", "researching", "retryable_failure", "manual_review"].includes(body.state), `unexpected state: ${body.state}`);
    }
    console.log(JSON.stringify({ queuedIdentityVisible: pending.title }));
  }
  for (const [name, game, width, height] of [
    ["portrait-desktop", portrait, 1365, 900],
    ["portrait-mobile", portrait, 390, 844],
    ["portrait-narrow", portrait, 320, 640],
    ["portrait-height-limited", portrait, 390, 350],
    ["portrait-short", portrait, 844, 390],
    ["landscape-mobile", landscape, 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/jogos/${game.id}`, { waitUntil: "networkidle", timeout: 90000 });
    const hero = page.locator(".game-detail-cover-fallback");
    await hero.waitFor();
    const cover = hero.locator(":scope > img");
    await cover.evaluate(async image => { if (!image.complete) await image.decode(); });
    assert.ok(await cover.evaluate(image => image.naturalWidth > 0));
    assert.equal(await cover.evaluate(image => getComputedStyle(image).objectFit), "contain");
    const background = hero.locator('[aria-hidden="true"] img');
    assert.equal(await background.evaluate(image => getComputedStyle(image).filter), "blur(6px)");
    assert.equal(await hero.locator(".game-detail-cover-shade").evaluate(element => getComputedStyle(element).backgroundColor), "rgba(0, 0, 0, 0.55)", "theme must preserve the requested black overlay");
    const box = await hero.boundingBox();
    const foreground = await cover.boundingBox();
    const container = await page.locator(".game-detail-trailer-bleed").boundingBox();
    assert.ok(Math.abs(box.width - container.width) <= 1, "background fills all lateral space even with height capped");
    assert.ok(Math.abs(box.height - foreground.height) <= 1, "whole cover remains inside the reserved height");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "no horizontal overflow");
    assert.equal(await page.locator("iframe").count(), 0, "no fake video for cover-only games");
    await page.screenshot({ path: `${output}/cover-fallback-${name}.png` });
    console.log(JSON.stringify({ sample: name, title: game.title, box, foreground }));
  }
  // Error/absence behavior is simulated only in the browser, never saved to the catalog.
  await page.route(`${base}/api/games/${portrait.id}`, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), image_url: "/missing-cover-test.webp" } });
  });
  await page.goto(`${base}/jogos/${portrait.id}`, { waitUntil: "networkidle" });
  await page.locator(".game-detail-cover-fallback").getByText("Capa indisponível", { exact: true }).waitFor();
  await page.screenshot({ path: `${output}/cover-fallback-unavailable.png` });
  await page.goto(`${base}/jogos/${trailer.id}`, { waitUntil: "networkidle" });
  await page.locator("iframe").waitFor();
  assert.equal(await page.locator(".game-detail-cover-fallback").count(), 0);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ok: true, trailerPreserved: trailer.title, externalPlaybackTested: false }));
} catch (error) {
  // Playwright request diagnostics can contain local session cookies; never print that trace.
  console.error(`${error.name}: ${error.message.split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
