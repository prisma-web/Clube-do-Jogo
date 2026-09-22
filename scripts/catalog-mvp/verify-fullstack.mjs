// Local fixture only. One browser; no parallel pages or production credentials.
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import pg from "pg";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:43122";
const out = ".local/catalog-mvp/verification";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [],
  remote = new Set();
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  const url = request.url();
  if (
    /^https?:/.test(url) &&
    !url.startsWith(base) &&
    !url.startsWith("http://127.0.0.1:54381")
  )
    remote.add(new URL(url).origin);
});
try {
  assert.equal((await page.request.get(base + "/api/discover")).status(), 401);
  await page.goto(base + "/entrar?next=%2Fjogos", {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail", { exact: true }).fill("catalogo@local.test");
  await page.getByLabel("Senha", { exact: true }).fill("Catalogo-local-2026!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(base + "/jogos", { timeout: 90000 });
  await page.locator(".discover-game-card").first().waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".discover-game-card img")]
      .slice(0, 12)
      .every((i) => i.complete && i.naturalWidth > 0),
  );
  assert.equal(
    await page.locator("html").getAttribute("data-theme"),
    "original",
  );
  await page.screenshot({ path: out + "/fullstack-catalog-desktop.png" });
  console.log(
    JSON.stringify({
      stage: "logged-in-real-catalog",
      cards: await page.locator(".discover-game-card").count(),
      errors,
      remote: [...remote],
    }),
  );
  const snapshot = JSON.parse(
    await readFile(".local/catalog-mvp/catalog.json", "utf8"),
  );
  const expanded = snapshot.games.find(g => g.title === "Fruit Ninja" && g.readiness === "ready");
  if (expanded) {
    const response = await page.request.get(base + "/api/games/" + expanded.id);
    assert.equal(response.status(), 200, "newly collected game projects without restarting the app");
    const projected = await response.json();
    assert.equal(projected.id, expanded.id);
    assert.equal(projected.description, expanded.description);
    assert.ok(projected.platforms.length > 0);
    assert.equal((await page.request.get(base + projected.image_url)).status(), 200);
    console.log(JSON.stringify({ stage: "expanded-catalog-projection", title: expanded.title }));
  }
  for (const title of ["RuneScape", "Spacewar!"]) {
    const pending = snapshot.games.find(g => g.title === title && g.readiness !== "ready");
    if (!pending) continue;
    const request = await page.request.post(base + "/api/catalog/requests", {
      headers: { Origin: base }, data: { id: pending.id },
    });
    assert.ok([200, 202].includes(request.status()), "indexed requests are accepted");
  }
  assert.equal((await page.request.post(base + "/api/catalog/requests", {
    headers: { Origin: base }, data: { id: "ffffffff-ffff-4fff-8fff-ffffffffffff" },
  })).status(), 404, "unknown identities cannot create source jobs");
  const game = snapshot.games.find(
    (g) => g.title === "Pong" && g.readiness === "ready",
  );
  assert.ok(game);
  await page.goto(base + "/jogos/" + game.id, {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await page.getByRole("heading", { name: "Pong", exact: true }).waitFor();
  const add = page.getByRole("button", {
    name: "Adicionar a Meus Jogos",
    exact: true,
  });
  if (await add.count()) await add.click();
  await page
    .getByRole("button", { name: "Opções de Meus Jogos", exact: true })
    .waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "Opções de Meus Jogos", exact: true })
    .waitFor();
  await page.screenshot({ path: out + "/fullstack-game-desktop.png" });
  await page.goto(base + "/c/catalogo-local/jogos/" + game.id, {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  const vote = page.locator('.preference-picker [data-choice="would_play"]');
  await vote.waitFor();
  if (await vote.isDisabled()) {
    await page
      .getByRole("button", { name: "Gerenciar jogo do clube", exact: true })
      .click();
    await page.getByRole("button", { name: /Definir jogo do ciclo/ }).click();
    await page
      .getByRole("button", { name: /Confirmar/ })
      .last()
      .click();
    await page.getByRole("heading", { name: "Decisão aplicada" }).waitFor();
    await page.keyboard.press("Escape");
  }
  if ((await vote.getAttribute("data-selected")) !== "true") await vote.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('.preference-picker [data-choice="would_play"]')
        ?.getAttribute("data-selected") === "true",
  );
  await page.goto(base + "/c/retro-local/jogos/" + game.id, {
    waitUntil: "networkidle",
  });
  await page
    .getByRole("button", { name: "Opções de Meus Jogos", exact: true })
    .waitFor();
  assert.equal(
    await page
      .locator('.preference-picker [data-choice="would_play"]')
      .getAttribute("data-selected"),
    "false",
    "votes belong to one club, backlog is personal",
  );
  await page.goto(base + "/seus-jogos", { waitUntil: "networkidle" });
  await page.getByText("Pong", { exact: true }).first().waitFor();
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(base + "/jogos/" + game.id, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Pong", exact: true }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `overflow ${width}`,
    );
    if (width === 375)
      await page.screenshot({
        path: out + "/fullstack-game-mobile.png",
        fullPage: true,
      });
  }
  const db = new pg.Client({
    connectionString: "postgresql://postgres:postgres@127.0.0.1:54382/postgres",
  });
  await db.connect();
  try {
    const rows = await db.query(
      "SELECT b.game_id FROM backlogs b JOIN auth.users u ON u.id=b.user_id WHERE u.email=$1 AND b.game_id=$2",
      ["catalogo@local.test", game.id],
    );
    assert.equal(rows.rowCount, 1, "backlog persisted in local PostgreSQL");
    const votes = await db.query(
      "SELECT c.slug FROM votes v JOIN clubs c ON c.id=v.club_id JOIN auth.users u ON u.id=v.user_id WHERE u.email=$1 AND v.game_id=$2",
      ["catalogo@local.test", game.id],
    );
    assert.deepEqual(
      votes.rows.map((r) => r.slug),
      ["catalogo-local"],
    );
  } finally {
    await db.end();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual([...remote], []);
  console.log(
    JSON.stringify({
      fullstack: "passed",
      directDetail: true,
      personalBacklog: "postgres",
      clubVoteIsolation: true,
      responsive: [375, 320],
      errors,
    }),
  );
} catch (error) {
  console.log(
    JSON.stringify({
      failedAt: page.url(),
      errors,
      remote: [...remote],
      text: (await page.locator("body").innerText()).slice(0, 2500),
    }),
  );
  await page.screenshot({ path: out + "/fullstack-error.png" });
  throw error;
} finally {
  await browser.close();
}
