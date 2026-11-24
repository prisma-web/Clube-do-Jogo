import { test, expect } from "@playwright/test";
import {
  admin,
  catalogGame,
  clubFixture,
  createAccount,
  settle,
  signIn,
  openGame,
  NAVIGATION,
} from "./support";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("logging the cycle game from its page (status and stars) updates the club progress", async ({
  page,
}) => {
  const player = await createAccount("Jogadora");
  await signIn(page, player);
  const portal = await catalogGame(page, "Portal");
  const club = await clubFixture(
    player,
    `Clube Progresso ${Date.now().toString(36)}`,
    {
      game: portal,
    },
  );

  await openGame(page, portal);
  // "Nos seus clubes": the page reads every club of the person, not a selected one.
  await expect(page.getByText("Nos seus clubes")).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: new RegExp(`^Jogo de \\S+ ${club.name} · Ciclo atual`),
    }),
  ).toHaveAttribute("href", new RegExp(`/c/${club.slug}`));
  // Status first, from the summary row.
  await page.getByRole("button", { name: "Definir status do jogo" }).click();
  await page.getByRole("menuitem", { name: "Jogando" }).click();
  await expect(
    page.getByRole("button", { name: "Status: Jogando. Alterar" }),
  ).toBeVisible();

  await page.goto(`/c/${club.slug}`);
  await settle(page);
  const progress = page.getByRole("region", { name: "Progresso do clube" });
  await expect(progress.getByText("Jogando", { exact: true })).toBeVisible();

  // Then a session with four stars that finishes the game.
  await openGame(page, portal);
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Registrar" });
  const stars = sheet.getByRole("slider", { name: "Nota" });
  await stars.focus();
  for (let step = 0; step < 8; step++) await stars.press("ArrowRight");
  await expect(stars).toHaveAttribute("aria-valuetext", "4 de 5 estrelas");
  await sheet
    .getByRole("combobox", { name: "Status depois da sessão" })
    .click();
  await page.getByRole("option", { name: "Finalizado" }).click();
  await sheet
    .getByRole("textbox", { name: "Resenha" })
    .fill("As câmaras finais são as melhores.");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Status: Finalizado. Alterar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "4 de 5 estrelas" }).first(),
  ).toBeVisible();

  // The club progress is a projection of the diary (database trigger), not a second form.
  const { data: row } = await admin
    .from("game_progress")
    .select("status, rating")
    .eq("user_id", player.id)
    .eq("game_id", portal.id)
    .single();
  expect(row?.status).toBe("finished");
  expect(Number(row?.rating)).toBe(8);
  await page.goto(`/c/${club.slug}`);
  await settle(page);
  await expect(progress.getByText("Finalizou", { exact: true })).toBeVisible();
  await expect(
    progress.getByRole("img", { name: "4 de 5 estrelas" }),
  ).toBeVisible();
  await expect(progress.getByText("Jogando", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("link", {
      name: `Progresso do clube: ${player.name}, finalizou`,
    }),
  ).toBeVisible();
});

test("a note written on the game's notes page stays there and is counted on the game page", async ({
  page,
}) => {
  const writer = await createAccount("Anotadora");
  await signIn(page, writer);
  const hades = await catalogGame(page, "Hades");
  await openGame(page, hades);
  await page.getByRole("link", { name: "Anotações" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/jogos/${hades.id}/anotacoes$`),
    NAVIGATION,
  );
  const note = `Zagreus: usar o escudo contra o Hidra ${Date.now().toString(36)}`;
  await page.getByRole("textbox", { name: "Nova anotação" }).fill(note);
  await page.getByRole("button", { name: "Salvar anotação" }).click();
  const timeline = page.getByRole("list", {
    name: "Linha do tempo das anotações",
  });
  await expect(timeline.getByText(note)).toBeVisible();
  await page.reload();
  await expect(timeline.getByText(note)).toBeVisible();
  await openGame(page, hades);
  await expect(page.getByRole("link", { name: /Anotações\s*1/ })).toBeVisible();
});

test("favorites (up to five, in order) and the profile vitrine", async ({
  page,
}) => {
  const curator = await createAccount("Curadora");
  await signIn(page, curator);
  const titles = [
    "Hades",
    "Celeste",
    "Hollow Knight",
    "Stardew Valley",
    "Undertale",
  ];
  const games = await Promise.all(
    titles.map((title) => catalogGame(page, title)),
  );
  // Five ♥ games already in the library (setup); the sixth is hearted on its page.
  const { error } = await admin
    .from("favorite_games")
    .insert(games.map((game) => ({ user_id: curator.id, game_id: game.id })));
  if (error) throw error;
  const portal = await catalogGame(page, "Portal");
  await openGame(page, portal);
  await page.getByRole("button", { name: "Adicionar aos favoritos" }).click();
  await expect(
    page.getByRole("button", { name: "Remover dos favoritos" }),
  ).toBeVisible();

  await page.goto("/perfil");
  await settle(page);
  await page.getByRole("button", { name: "Mais opções do perfil" }).click();
  await page.getByRole("menuitem", { name: "Editar favoritos" }).click();
  const editor = page.getByRole("dialog", { name: "Favoritos do perfil" });
  for (const title of ["Portal", ...titles.slice(0, 4)]) {
    await editor.getByRole("button", { name: "Escolher jogo" }).click();
    // Picker rows read "Capa de <jogo> <jogo> <ano>"; the ♥ games are offered first.
    await editor
      .getByRole("button", {
        name: new RegExp(`^Capa de ${title} ${title} \\d{4}$`),
      })
      .click();
    await expect(
      editor.getByRole("button", { name: `Tirar ${title} dos destaques` }),
    ).toBeVisible();
  }
  // Five slots: no sixth "Escolher jogo".
  await expect(
    editor.getByRole("button", { name: "Escolher jogo" }),
  ).toHaveCount(0);
  await editor.getByRole("button", { name: "Subir Celeste" }).click();
  await editor.getByRole("button", { name: "Salvar favoritos" }).click();
  await expect(editor).toBeHidden();
  const { data: saved } = await admin
    .from("favorite_games")
    .select("game_id, position")
    .eq("user_id", curator.id)
    .not("position", "is", null)
    .order("position");
  const order = saved!.map(
    (row) => [portal, ...games].find((g) => g.id === row.game_id)?.title,
  );
  expect(order).toEqual([
    "Portal",
    "Celeste",
    "Hades",
    "Hollow Knight",
    "Stardew Valley",
  ]);

  // The vitrine (profile backdrop) is made from favorites.
  await page.getByRole("button", { name: "Mais opções do perfil" }).click();
  await page.getByRole("menuitem", { name: "Editar vitrine" }).click();
  const vitrine = page.getByRole("dialog", { name: "Editar vitrine" });
  await expect(
    vitrine.getByRole("button", { name: "Tirar Portal do fundo" }),
  ).toBeVisible();
  await vitrine.getByRole("button", { name: "Tirar Portal do fundo" }).click();
  await vitrine.getByRole("radio", { name: "Esmeralda" }).click();
  await vitrine.getByRole("button", { name: "Salvar vitrine" }).click();
  await expect(vitrine).toBeHidden();
  const { data: profile } = await admin
    .from("profiles")
    .select("backdrop_game_ids, backdrop_tone")
    .eq("id", curator.id)
    .single();
  expect(profile?.backdrop_game_ids).not.toContain(portal.id);
  expect(profile?.backdrop_game_ids?.length).toBe(4);
  expect(profile?.backdrop_tone).toBeTruthy();
  // Saved for everyone: the public profile shows the same favorites.
  await page.goto(`/perfil/${curator.id}`);
  await settle(page);
  for (const title of [
    "Portal",
    "Celeste",
    "Hades",
    "Hollow Knight",
    "Stardew Valley",
  ])
    await expect(
      page
        .getByRole("main")
        .getByRole("img", { name: `Capa de ${title}` })
        .first(),
    ).toBeVisible();
});

test("add a game to a new list from its page", async ({ page }) => {
  const person = await createAccount("Listeira");
  await signIn(page, person);
  const celeste = await catalogGame(page, "Celeste");
  await openGame(page, celeste);
  await page.getByRole("button", { name: "Adicionar a uma lista" }).click();
  const sheet = page.getByRole("dialog", { name: "Adicionar a uma lista" });
  await expect(sheet.getByText("Você ainda não tem listas")).toBeVisible();
  await sheet.getByRole("button", { name: "Nova lista" }).click();
  const editor = page.getByRole("dialog", { name: "Nova lista" });
  await editor
    .getByRole("textbox", { name: "Título" })
    .fill("Plataformas difíceis");
  await editor.getByRole("button", { name: "Criar" }).click();
  await expect(
    sheet.getByRole("button", { name: /Plataformas difíceis\s*1 jogo/ }),
  ).toHaveAttribute("aria-pressed", "true");
  const { data: list } = await admin
    .from("game_lists")
    .select("id, game_list_items(game_id)")
    .eq("owner_id", person.id)
    .single();
  expect(list?.game_list_items).toEqual([{ game_id: celeste.id }]);
  await page.goto(`/listas/${list!.id}`);
  await expect(
    page.getByRole("heading", { name: "Plataformas difíceis" }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Celeste").first(),
  ).toBeVisible();
});
