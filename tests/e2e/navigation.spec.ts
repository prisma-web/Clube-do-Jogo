import { test, expect } from "@playwright/test";
import {
  catalogGame,
  createAccount,
  openGame,
  settle,
  signIn,
  NAVIGATION,
} from "./support";

// Chrome hands the platform "Back" (Android's button, Esc on desktop) to the newest CloseWatcher, which is how
// the app closes the top layer before navigating (hooks/use-back-dismiss.ts). Esc is that request here;
// URL dialogs (`?modal=`) also live in the history, so the browser's own Back and Forward close and reopen them.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("Back closes the top layer (sheet, menu, hold menu) before navigating; URL dialogs come back", async ({
  page,
}) => {
  const person = await createAccount("Navegante");
  await signIn(page, person);
  const portal = await catalogGame(page, "Portal");
  await page.goto("/jogos");
  await settle(page);
  await openGame(page, portal);
  const gameUrl = page.url();

  // A sheet: Back closes it and stays on the page.
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Registrar" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  expect(page.url()).toBe(gameUrl);

  // A menu.
  await page.getByRole("button", { name: "Definir status do jogo" }).click();
  const menu = page.getByRole("menu", { name: "Definir status do jogo" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(page.url()).toBe(gameUrl);

  // A URL dialog (the cover viewer, `?modal=gallery`): Back closes it, Forward reopens it, and coming back
  // to its page from elsewhere finds it open.
  await page.getByRole("button", { name: "Ampliar capa" }).click();
  await expect(page).toHaveURL(/[?&]modal=gallery/, NAVIGATION);
  const viewer = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("img", { name: /Portal/ }) });
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/modal=/, NAVIGATION);
  await expect(viewer).toBeHidden();
  await page.goForward();
  await expect(page).toHaveURL(/[?&]modal=gallery/, NAVIGATION);
  await expect(viewer).toBeVisible();
  await page.goto("/diario");
  await settle(page);
  await page.goBack();
  await expect(page).toHaveURL(/[?&]modal=gallery/, NAVIGATION);
  await expect(viewer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(page).not.toHaveURL(/modal=/, NAVIGATION);
  // Closing consumed the dialog's history step: Back now leaves the game page.
  await page.goBack();
  await expect(page).toHaveURL(/\/jogos$/, NAVIGATION);

  // A hold menu (right-click stands in for the long press) on an Explorar card.
  await settle(page);
  await page.getByRole("searchbox", { name: "Buscar jogos" }).fill("Portal");
  const card = page
    .getByRole("main")
    .getByRole("link", { name: "Capa de Portal Portal 2007" });
  await expect(card).toBeVisible();
  await card.click({ button: "right" });
  const hold = page.getByRole("menu", { name: "Portal" });
  await expect(hold).toBeVisible();
  await expect(hold.getByRole("menuitem", { name: "Registrar" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hold).toBeHidden();
  await expect(page).toHaveURL(/\/jogos(\?.*)?$/, NAVIGATION);
});

test("searching 'Port' ranks Portal first", async ({ page }) => {
  const response = await page.request.get("/api/search?q=Port");
  const results = (await response.json()) as { title: string }[];
  expect(results[0]?.title).toBe("Portal");

  await page.goto("/jogos");
  await settle(page);
  await page.getByRole("searchbox", { name: "Buscar jogos" }).fill("Port");
  const first = page
    .getByRole("main")
    .getByRole("list")
    .getByRole("listitem")
    .first();
  await expect(first).toContainText("Portal");
  await expect(first.getByText(/^Portal$/).first()).toBeVisible();
});
