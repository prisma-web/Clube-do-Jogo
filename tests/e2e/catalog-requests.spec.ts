import { test, expect } from "@playwright/test";
import { catalogGame, createAccount, settle, signIn } from "./support";

// The catalog worker is not part of the local stack: the request and its polling are answered by routes.
test("a pending catalog request polls until published and refreshes Explorar without resubmitting", async ({
  page,
}) => {
  const person = await createAccount("Pedinte");
  await signIn(page, person);
  const game = await catalogGame(page, "Hades");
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
  await settle(page);
  await page.getByRole("searchbox", { name: "Buscar jogos" }).fill("Hades");
  await expect(
    page.getByRole("heading", { name: "Ainda em catalogação" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Solicitar", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Solicitado", exact: true }),
  ).toBeVisible();
  await expect.poll(() => polls, { timeout: 40000 }).toBeGreaterThanOrEqual(2);
  await expect(
    page.getByRole("heading", { name: "Ainda em catalogação" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("main").getByText(game.title, { exact: true }).first(),
  ).toBeVisible();
  expect(requests).toBe(1);
});
