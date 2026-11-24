import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
const env = Object.fromEntries(
  readFileSync("apps/web/.env.local", "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
if (env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54381")
  throw Error("E2E writes are restricted to isolated local Supabase");
const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const password = "local-test-not-production1!";
async function account(prefix: string) {
  const email = `${prefix}-${Date.now()}@local.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: prefix },
  });
  if (error) throw error;
  return { email, id: data.user.id };
}
async function login(page: Page, email: string) {
  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(email);
  await page
    .getByRole("textbox", { name: "Senha", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}
test("two clubs, invitation through login and personal backlog without IGDB", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = await account("e2e-owner");
  const guest = await account("e2e-guest");
  const prohibited: string[] = [];
  page.on("request", (r) => {
    if (/igdb\.com|images\.igdb/i.test(r.url())) prohibited.push(r.url());
  });
  await page.goto("/entrar");
  await login(page, owner.email);
  await expect(page).toHaveURL(/\/clubes$/);
  const slugs: string[] = [];
  for (const name of ["Alfa", "Beta"]) {
    await page.goto("/clubes");
    await page
      .getByRole("textbox", { name: "Nome do clube" })
      .fill(`${name} ${Date.now()}`);
    await page
      .getByRole("button", { name: "Criar clube", exact: true })
      .click();
    await expect(page).toHaveURL(/\/c\/[^/]+$/);
    slugs.push(new URL(page.url()).pathname.split("/")[2]);
    await expect(
      page.getByRole("heading", { name: "Clube indisponível" }),
    ).toHaveCount(0);
  }
  const games = await page.evaluate(() =>
    fetch("/api/search?q=Hades").then((r) => r.json()),
  );
  expect(games.length).toBeGreaterThan(0);
  const game = games[0];
  const { error } = await admin
    .from("backlogs")
    .insert({ user_id: owner.id, game_id: game.id });
  if (error) throw error;
  for (const slug of slugs) {
    await page.goto(`/c/${slug}`);
    await expect(
      page.getByRole("heading", { name: "Clube indisponível" }),
    ).toHaveCount(0);
    await page.goto("/meus-jogos");
    await expect(
      page.getByText(game.title, { exact: true }).first(),
    ).toBeVisible();
  }
  const { data: club } = await admin
    .from("clubs")
    .select("id, name")
    .eq("slug", slugs[0])
    .single();
  // The game page belongs to no club: the club address redirects, and "⋯" lists the clubs the
  // person administers.
  await page.goto(`/c/${slugs[0]}/jogos/${game.id}`);
  await expect(page).toHaveURL(new RegExp(`/jogos/${game.id}$`));
  await page.getByRole("button", { name: "Mais ações", exact: true }).click();
  await page
    .getByRole("menuitem", { name: club!.name, exact: true })
    .click();
  await page.getByRole("button", { name: /Definir jogo do ciclo/ }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  const { data: activeCycle } = await admin
    .from("club_cycles")
    .select("game_id")
    .eq("club_id", club!.id)
    .eq("status", "active")
    .single();
  expect(activeCycle?.game_id).toBe(game.id);
  const invite = await page.evaluate(
    (id) =>
      fetch(`/api/clubs/${id}/invites`, { method: "POST" }).then((r) =>
        r.json(),
      ),
    club!.id,
  );
  expect(invite.url).toContain("/convite/");
  const context = await browser.newContext();
  const guestPage = await context.newPage();
  await guestPage.goto(invite.url);
  await guestPage.getByRole("link", { name: "Entrar para aceitar" }).click();
  await login(guestPage, guest.email);
  await expect(guestPage).toHaveURL(/\/convite\//);
  await guestPage.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(guestPage).toHaveURL(new RegExp(`/c/${slugs[0]}$`));
  await expect(
    guestPage.getByRole("button", {
      name: "Gerenciar jogo do clube",
      exact: true,
    }),
  ).toHaveCount(0);
  await guestPage.goto(`/c/${slugs[1]}`);
  await expect(
    guestPage.getByRole("heading", { name: "Clube indisponível" }),
  ).toBeVisible();
  await guestPage.goto(`/c/${slugs[0]}`);
  const removed = await admin
    .from("club_memberships")
    .update({ status: "removed" })
    .eq("club_id", club!.id)
    .eq("user_id", guest.id);
  if (removed.error) throw removed.error;
  await expect(
    guestPage.getByRole("heading", { name: "Clube indisponível" }),
  ).toBeVisible({ timeout: 20000 });
  await context.close();
  const exported = await page.evaluate(() =>
    fetch("/api/account/export").then(async (r) => ({
      status: r.status,
      data: await r.json(),
    })),
  );
  expect(exported.status).toBe(200);
  expect(exported.data.account.id).toBe(owner.id);
  expect(
    exported.data.backlogs.every(
      (row: { user_id: string }) => row.user_id === owner.id,
    ),
  ).toBe(true);
  await page
    .locator('button[aria-label="Abrir menu da conta"]:visible')
    .click();
  await page
    .getByRole("menuitem", { name: "Sair da conta", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "E-mail", exact: true }),
  ).toBeVisible();
  await login(page, guest.email);
  await expect(page).toHaveURL(/\/clubes$/);
  await page.goto("/meus-jogos");
  await expect(page.getByText(game.title, { exact: true })).toHaveCount(0);
  expect(prohibited).toEqual([]);
});
test("all theme layouts and accessibility on mobile and desktop", async ({
  page,
}, testInfo) => {
  test.setTimeout(240000);
  const owner = await account("e2e-theme");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/entrar");
  await login(page, owner.email);
  await expect(page).toHaveURL(/\/clubes$/);
  const failures: unknown[] = [];
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of [
      "original",
      "deluxe",
      "retro-tech",
      "peaceful-island",
      "luminous-grove",
      "cosmic-campfire",
    ]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`${theme}-${width}.png`),
        animations: "disabled",
      });
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      failures.push(
        ...result.violations.map((v) => ({
          theme,
          width,
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      );
    }
  }
  await testInfo.attach("accessibility.json", {
    body: JSON.stringify(failures, null, 2),
    contentType: "application/json",
  });
  expect(failures).toEqual([]);
});

test("pending catalog request polls publication and refreshes discovery without resubmitting", async ({
  page,
}) => {
  const owner = await account("e2e-catalog");
  await page.goto("/entrar");
  await login(page, owner.email);
  await expect(page).toHaveURL(/\/clubes$/);
  const games = await page.evaluate(() =>
    fetch("/api/search?q=Hades").then((r) => r.json()),
  );
  const game = games[0];
  expect(game.id).toBeTruthy();
  let published = false,
    polls = 0,
    requests = 0;
  await page.route("**/api/discover?**", async (route) =>
    published
      ? route.continue()
      : route.fulfill({ json: { items: [], hasMore: false } }),
  );
  await page.route("**/api/catalog/requests**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (request.method() === "POST") {
      requests++;
      expect(request.postDataJSON()).toEqual({ id: game.id });
      await route.fulfill({ status: 202, json: { state: "queued" } });
    } else if (url.searchParams.has("id")) {
      polls++;
      published = polls >= 2;
      await route.fulfill({
        json: {
          id: game.id,
          title: game.title,
          state: published ? "published" : "researching",
        },
      });
    } else
      await route.fulfill({
        json: [{ id: game.id, title: game.title, state: "queued" }],
      });
  });
  await page.goto("/jogos");
  await page
    .getByPlaceholder("Buscar jogos, gêneros ou plataformas")
    .fill("Hades");
  await page.getByRole("button", { name: "Solicitar", exact: true }).click();
  await expect.poll(() => polls, { timeout: 40000 }).toBeGreaterThanOrEqual(2);
  await expect(
    page.getByRole("heading", { name: "Ainda em catalogação" }),
  ).toHaveCount(0);
  await expect(
    page.getByText(game.title, { exact: true }).first(),
  ).toBeVisible();
  expect(requests).toBe(1);
});
