// Run only against Harbor's existing isolated fullstack fixture. No server start,
// catalog writes, personal actions, video playback, or production credentials.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import pg from "pg";

const base = "http://127.0.0.1:43122";
const authOrigin = "http://127.0.0.1:54381";
const output = resolve(
  ".local/catalog-media-refinement/verification",
  new Date().toISOString().replaceAll(":", "-"),
);
const snapshot = JSON.parse(
  await readFile(".local/catalog-mvp/catalog.json", "utf8"),
);
const targets = ["Q105688771", "Q64577191", "Q115641620"].map((qid) => {
  const game = snapshot.games.find((g) => g.qid === qid);
  assert.ok(game?.readiness === "ready", `Ready local fixture: ${qid}`);
  return game;
});
await mkdir(output, { recursive: true });
const db = new pg.Client({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:54382/postgres",
  statement_timeout: 5000,
});
await db.connect();
const personalFingerprint = async () => {
  const result = await db.query(`
    SELECT 'backlogs' AS kind, to_jsonb(b)::text AS value FROM public.backlogs b
    UNION ALL SELECT 'votes', to_jsonb(v)::text FROM public.votes v
    ORDER BY kind, value
  `);
  return createHash("sha256").update(JSON.stringify(result.rows)).digest("hex");
};
let browser;
const report = {
  at: new Date().toISOString(),
  base,
  playbackTested: false,
  videoStreamsBlocked: true,
  games: [],
  pageErrors: [],
  blockedWrites: [],
};
try {
  const before = await personalFingerprint();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1365, height: 900 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Loading an iframe is not proof of playback. Do not download video streams.
    if (
      request.resourceType() === "media" ||
      url.hostname.endsWith("googlevideo.com")
    )
      return route.abort();
    if (
      [base, authOrigin].includes(url.origin) &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method()) &&
      !(url.origin === authOrigin && url.pathname === "/auth/v1/token")
    ) {
      report.blockedWrites.push({
        method: request.method(),
        path: url.pathname,
      });
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.on("pageerror", (error) => report.pageErrors.push(error.message));
  assert.equal((await page.request.get(base + "/api/discover")).status(), 401);
  await page.goto(base + "/entrar?next=%2Fjogos", {
    waitUntil: "domcontentloaded",
  });
  // Wait for the existing client form to hydrate before submitting it.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail", { exact: true }).fill("catalogo@local.test");
  await page.getByLabel("Senha", { exact: true }).fill("Catalogo-local-2026!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(base + "/jogos");
  await page.locator(".discover-game-card").first().waitFor();
  assert.equal(
    await page.locator("html").getAttribute("data-theme"),
    "original",
  );
  for (const game of targets) {
    const response = await page.request.get(base + "/api/games/" + game.id);
    assert.equal(response.status(), 200, game.title);
    const projected = await response.json();
    assert.equal(projected.id, game.id);
    assert.equal(projected.description, game.description);
    assert.deepEqual(projected.platforms, game.platforms);
    assert.equal(projected.trailer_url, game.trailer_url);
    assert.ok(projected.image_url.endsWith(`?v=${game.revision}`));
    const cover = await page.request.get(base + projected.image_url);
    assert.equal(cover.status(), 200);
    assert.match(cover.headers()["content-type"], /image\/webp/);
    assert.deepEqual(
      await cover.body(),
      await readFile(resolve(".local/catalog-mvp/covers", game.id + ".webp")),
      "API serves the current local cover bytes",
    );
    await page.goto(base + "/jogos", { waitUntil: "domcontentloaded" });
    await page
      .getByPlaceholder("Buscar jogos, gêneros ou plataformas")
      .fill(game.title);
    const image = page.locator(`a[href$="/jogos/${game.id}"] img`).first();
    await image.waitFor();
    await image.evaluate((img) => img.decode());
    const dimensions = await image.evaluate((img) => ({
      width: img.naturalWidth,
      height: img.naturalHeight,
      src: img.getAttribute("src"),
    }));
    assert.ok(dimensions.width > 0 && dimensions.height > dimensions.width);
    assert.equal(dimensions.src, projected.image_url);
    await page.screenshot({ path: resolve(output, game.qid + "-cover.png") });
    await page.goto(base + "/jogos/" + game.id, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("heading", { name: game.title, exact: true })
      .waitFor();
    const frame = page
      .locator(`iframe[title="Trailer de ${game.title}"]`)
      .first();
    let embed = null;
    if (game.trailer_url) {
      await frame.waitFor();
      embed = await frame.getAttribute("src");
      const videoId = new URL(game.trailer_url).searchParams.get("v");
      const embedUrl = new URL(embed);
      assert.ok(
        ["www.youtube.com", "www.youtube-nocookie.com"].includes(
          embedUrl.hostname,
        ),
      );
      assert.equal(embedUrl.pathname, "/embed/" + videoId);
      assert.equal(
        await frame.getAttribute("referrerpolicy"),
        "strict-origin-when-cross-origin",
      );
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: resolve(output, game.qid + "-detail.png") });
    report.games.push({
      title: game.title,
      id: game.id,
      revision: game.revision,
      dimensions,
      embed,
      playbackTested: false,
    });
    console.log(
      JSON.stringify({ stage: "verified-media-ui", ...report.games.at(-1) }),
    );
  }
  report.personalDataUnchanged = before === (await personalFingerprint());
  assert.equal(
    report.personalDataUnchanged,
    true,
    "Backlogs and votes remain unchanged",
  );
  assert.deepEqual(report.blockedWrites, [], "No product mutations attempted");
  assert.deepEqual(report.pageErrors, []);
  report.ok = true;
} catch (error) {
  report.ok = false;
  report.error = error.message;
  throw error;
} finally {
  await browser?.close();
  await db.end();
  await writeFile(
    resolve(output, "report.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ output, ok: report.ok, playbackTested: false }));
}
