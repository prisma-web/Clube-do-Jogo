import { test, expect, devices } from "@playwright/test";
import { admin, catalogGame, createAccount, openGame, settle, signIn, userClient } from "./support";

const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = devices["Pixel 7"];
const phone = { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor };
test.use(phone);

test("a locked profile is found by name, asks for approval and then shares the registros", async ({ page, browser }) => {
  const owner = await createAccount(`Trancada ${Date.now().toString(36)}`);
  const reader = await createAccount("Leitor");
  const game = await catalogGame(page, "Hades");
  const { error } = await admin.from("game_logs").insert({ user_id: owner.id, game_id: game.id, rating: 9, review: "Resenha da pessoa trancada", visibility: "public", status_after: "finished" });
  if (error) throw error;
  const ownerClient = await userClient(owner);
  const locked = await ownerClient.from("account_preferences").upsert({ user_id: owner.id, profile_locked: true });
  if (locked.error) throw locked.error;

  await signIn(page, reader);
  await openGame(page, game);
  await expect(page.getByText("Resenha da pessoa trancada")).toHaveCount(0);

  await page.goto("/jogos?em=pessoas");
  await settle(page);
  await page.getByPlaceholder("Nome da pessoa").fill(owner.name);
  await expect(page.getByRole("link", { name: owner.name })).toBeVisible();
  await page.getByRole("link", { name: owner.name }).click();
  await expect(page).toHaveURL(new RegExp(owner.id));
  await expect(page.getByRole("heading", { name: "Este perfil é fechado" })).toBeVisible();
  await page.getByRole("button", { name: /Pedir para seguir/ }).first().click();
  await expect(page.getByRole("button", { name: /Pedido enviado/ }).first()).toBeVisible();
  await expect(page.getByText("Resenha da pessoa trancada")).toHaveCount(0);

  const context = await browser.newContext(phone);
  const other = await context.newPage();
  await signIn(other, owner);
  await other.goto("/atividade");
  await settle(other);
  await other.getByRole("button", { name: /Aceitar/ }).first().click();
  await expect(other.getByRole("button", { name: /Aceitar/ })).toHaveCount(0);
  await context.close();

  await page.reload();
  await openGame(page, game);
  await expect(page.getByRole("heading", { name: "Quem você segue" })).toBeVisible();
  await expect(page.getByText("“Resenha da pessoa trancada”")).toBeVisible();
  await page.getByText("“Resenha da pessoa trancada”").scrollIntoViewIfNeeded();
});
