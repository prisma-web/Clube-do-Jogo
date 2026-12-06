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

test("starting and finishing the cycle game from its page updates the club progress", async ({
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
  await expect(page.getByText("Nos seus clubes")).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: new RegExp(`^Jogo de \\S+ ${club.name} · Ciclo atual`),
    }),
  ).toHaveAttribute("href", new RegExp(`/c/${club.slug}`));
  const actions = page.getByRole("group", { name: "Registrar Portal" });
  await actions.getByRole("button", { name: "Comecei a jogar" }).click();
  await expect(actions.getByRole("button", { name: "Pausei" })).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("game_statuses")
        .select("status")
        .eq("user_id", player.id)
        .maybeSingle();
      return data?.status;
    })
    .toBe("playing");

  await page.goto(`/c/${club.slug}?aba=membros`);
  await settle(page);
  const progress = page.getByRole("tabpanel", { name: "Membros" });
  await expect(progress.getByText("Jogando", { exact: true })).toBeVisible();

  await openGame(page, portal);
  await actions.getByRole("button", { name: "Terminei" }).click();
  const sheet = page.getByRole("dialog", { name: "Terminei" });
  const stars = sheet.getByRole("slider", { name: "Nota", exact: true });
  await stars.focus();
  for (let step = 0; step < 8; step++) await stars.press("ArrowRight");
  await expect(stars).toHaveAttribute("aria-valuetext", "4 de 5 estrelas");
  await sheet
    .getByRole("textbox", { name: "O que você achou?" })
    .fill("As câmaras finais são as melhores.");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet).toBeHidden();
  const latest = page.getByRole("region", { name: "Seus registros" });
  await expect(latest).toContainText("As câmaras finais são as melhores.");
  await expect(
    latest.getByRole("img", { name: "4 de 5 estrelas" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("game_logs")
        .select("status_after")
        .eq("user_id", player.id);
      return data;
    })
    .toEqual([{ status_after: "finished" }]);

  const { data: row } = await admin
    .from("game_progress")
    .select("status, rating")
    .eq("user_id", player.id)
    .eq("game_id", portal.id)
    .single();
  expect(row?.status).toBe("finished");
  expect(Number(row?.rating)).toBe(8);
  await page.goto(`/c/${club.slug}?aba=membros`);
  await settle(page);
  await expect(progress.getByText("Finalizou", { exact: true })).toBeVisible();
  await expect(
    progress.getByRole("img", { name: "4 de 5 estrelas" }),
  ).toBeVisible();
  await expect(progress.getByText("Jogando", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Agora" }).click();
  await expect(
    page.getByRole("button", {
      name: `Progresso do clube: ${player.name}, finalizou`,
    }),
  ).toBeVisible();
});

test("a note written on the game's notes page stays there", async ({
  page,
}) => {
  const writer = await createAccount("Anotadora");
  await signIn(page, writer);
  const hades = await catalogGame(page, "Hades");
  await openGame(page, hades);
  await page.getByRole("link", { name: "Anotar" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/jogos/${hades.id}/anotacoes$`),
    NAVIGATION,
  );
  const note = `Zagreus: usar o escudo contra o Hidra ${Date.now().toString(36)}`;
  await page.getByRole("textbox", { name: "Nova anotação" }).fill(note);
  const sent = page.waitForResponse((response) => response.url().includes("/rest/v1/game_notes") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await sent;
  const timeline = page.getByRole("list", {
    name: "Linha do tempo das anotações",
  });
  await expect(timeline.getByText(note)).toBeVisible();
  await page.reload();
  await expect(timeline.getByText(note)).toBeVisible();
});

test("favorites (all shown, in order, hideable) and the profile cover", async ({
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
  const { error } = await admin
    .from("favorite_games")
    .insert(games.map((game) => ({ user_id: curator.id, game_id: game.id })));
  if (error) throw error;
  const portal = await catalogGame(page, "Portal");
  await openGame(page, portal);
  const favorite = page.getByRole("button", { name: "Favorito", exact: true });
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");

  await page.goto("/perfil");
  await settle(page);
  await page.getByRole("button", { name: "Editar vitrine" }).click();
  await page.getByRole("menuitem", { name: "Editar favoritos" }).click();
  const editor = page.getByRole("dialog", { name: "Favoritos do perfil" });
  for (const title of ["Portal", ...titles])
    await expect(
      editor.getByRole("button", { name: `Mostrar ${title} no perfil` }),
    ).toHaveAttribute("aria-pressed", "true");
  await editor
    .getByRole("button", { name: "Mostrar Undertale no perfil" })
    .click();
  await editor
    .getByRole("button", { name: "Mover Portal" })
    .press("ArrowDown");
  await editor.getByRole("button", { name: "Salvar favoritos" }).click();
  await expect(editor).toBeHidden();
  const { data: saved } = await admin
    .from("favorite_games")
    .select("game_id, position, hidden")
    .eq("user_id", curator.id);
  const place = (title: string) =>
    saved!.find(
      (row) =>
        row.game_id ===
        [portal, ...games].find((game) => game.title === title)?.id,
    );
  expect(place("Portal")).toMatchObject({ position: 2, hidden: false });
  expect(place("Undertale")).toMatchObject({ position: null, hidden: true });
  await expect(
    page
      .getByRole("region", { name: "Jogos favoritos" })
      .getByRole("listitem"),
  ).toHaveCount(5);

  await page.getByRole("button", { name: "Editar vitrine" }).click();
  await page.getByRole("menuitem", { name: "Editar capa" }).click();
  const vitrine = page.getByRole("dialog", { name: "Editar capa" });
  await vitrine.getByRole("button", { name: "Usar meus favoritos" }).click();
  await expect(
    vitrine.getByRole("button", { name: "Tirar Portal do fundo" }),
  ).toBeVisible();
  await vitrine.getByRole("button", { name: "Tirar Portal do fundo" }).click();
  await vitrine.getByRole("radio", { name: "Esmeralda" }).click();
  await vitrine.getByRole("button", { name: "Salvar capa" }).click();
  await expect(vitrine).toBeHidden();
  const { data: profile } = await admin
    .from("profiles")
    .select("backdrop_game_ids, backdrop_tone")
    .eq("id", curator.id)
    .single();
  expect(profile?.backdrop_game_ids).not.toContain(portal.id);
  expect(profile?.backdrop_game_ids?.length).toBe(4);
  expect(profile?.backdrop_tone).toBeTruthy();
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
  await page.getByRole("button", { name: "Lista", exact: true }).click();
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
