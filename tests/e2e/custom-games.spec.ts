import { test, expect } from "@playwright/test";
import {
  admin,
  catalogGame,
  clubFixture,
  createAccount,
  openGame,
  settle,
  signIn,
  signedInPage,
} from "./support";

test("a custom club game: created from the voting search, badged, and seen only by members", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = await createAccount("Criadora");
  const member = await createAccount("Colega");
  const outsider = await createAccount("Estranho");
  await signIn(page, owner);
  const portal = await catalogGame(page, "Portal");
  const club = await clubFixture(
    owner,
    `Clube Indie ${Date.now().toString(36)}`,
    {
      members: [member],
      game: portal,
    },
  );
  const title = `Protótipo do Primo ${Date.now().toString(36)}`;

  await page.goto(`/c/${club.slug}/ranking`);
  await settle(page);
  await page.getByRole("button", { name: "Adicionar jogo à votação" }).click();
  const add = page.getByRole("dialog", { name: "Adicionar jogo à votação" });
  await add.getByRole("searchbox", { name: "Nome do jogo" }).fill(title);
  await add.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(add.getByText("Nenhum jogo encontrado")).toBeVisible();
  await add
    .getByRole("button", { name: "Adicionar jogo personalizado ao clube" })
    .click();
  const form = page.getByRole("dialog", {
    name: "Adicionar jogo personalizado",
  });
  await expect(form.getByRole("textbox", { name: "Nome do jogo" })).toHaveValue(
    title,
  );
  await form
    .getByRole("textbox", { name: "Ano" })
    .or(form.getByRole("spinbutton", { name: "Ano" }))
    .fill("2024");
  await form.getByRole("textbox", { name: "Plataforma" }).fill("PC");
  await form
    .getByRole("textbox", { name: "Descrição curta" })
    .fill("Plataforma feito num fim de semana.");
  await form.getByRole("button", { name: "Adicionar ao clube" }).click();
  await expect(form).toBeHidden();

  // The new game tops the results, marked, ready for the vote.
  const row = add.getByRole("listitem").first();
  await expect(row).toContainText(title);
  await expect(row).toContainText("Personalizado");
  await row.getByRole("button", { name: "Jogaria" }).click();
  await add.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("main").getByText(title)).toBeVisible();

  const { data: game } = await admin
    .from("games")
    .select("id, custom_club_id")
    .eq("title", title)
    .single();
  expect(game?.custom_club_id).toBe(club.id);

  // A member sees it, with the club in the badge on the game page.
  const memberPage = await signedInPage(browser, member);
  await openGame(memberPage, { id: game!.id, title });
  await expect(
    memberPage.getByText(`Personalizado · ${club.name}`),
  ).toBeVisible();
  await memberPage.context().close();

  // Someone outside the club, and a signed-out visitor, find no such game.
  const outsiderPage = await signedInPage(browser, outsider);
  await outsiderPage.goto(`/jogos/${game!.id}`);
  await expect(outsiderPage.getByText("Jogo não encontrado")).toBeVisible();
  await expect(outsiderPage.getByText(title)).toHaveCount(0);
  const search = await outsiderPage.request.get(
    `/api/search?q=${encodeURIComponent(title)}`,
  );
  expect(JSON.stringify(await search.json())).not.toContain(title);
  await outsiderPage.context().close();

  const visitor = await browser.newContext();
  const visitorPage = await visitor.newPage();
  await visitorPage.goto(`/jogos/${game!.id}`);
  await expect(visitorPage.getByText("Jogo não encontrado")).toBeVisible();
  await expect(visitorPage.getByText(title)).toHaveCount(0);
  await visitor.close();
});
