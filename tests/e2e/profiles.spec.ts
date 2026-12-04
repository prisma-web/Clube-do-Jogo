import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  catalogGame,
  clubFixture,
  createAccount,
  escape,
  settle,
  signIn,
  type Account,
  openGame,
  NAVIGATION,
} from "./support";

async function diarist(page: Page) {
  const person = await createAccount("Resenhista");
  const [hades, celeste, hollow] = await Promise.all(
    ["Hades", "Celeste", "Hollow Knight"].map((title) =>
      catalogGame(page, title),
    ),
  );
  const reviews = {
    public: `Resenha pública ${Date.now().toString(36)}`,
    followers: `Resenha para seguidores ${Date.now().toString(36)}`,
    private: `Resenha privada ${Date.now().toString(36)}`,
  };
  const { error } = await admin.from("game_logs").insert([
    {
      user_id: person.id,
      game_id: hades.id,
      rating: 9,
      review: reviews.public,
      visibility: "public",
    },
    {
      user_id: person.id,
      game_id: celeste.id,
      rating: 8,
      review: reviews.followers,
      visibility: "followers",
    },
    {
      user_id: person.id,
      game_id: hollow.id,
      rating: 7,
      review: reviews.private,
      visibility: "private",
    },
  ]);
  if (error) throw error;
  return { person, reviews, games: { hades, celeste, hollow } };
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("follow someone from their public profile and see what followers see", async ({
  page,
}) => {
  const { person, reviews } = await diarist(page);
  const follower = await createAccount("Seguidora");
  await signIn(page, follower);
  await page.goto(`/perfil/${person.id}`);
  await settle(page);
  await expect(
    page.getByRole("heading", { level: 1, name: person.name }),
  ).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByText(reviews.public)).toBeVisible();
  await expect(main.getByText(reviews.followers)).toHaveCount(0);
  await expect(main.getByText(reviews.private)).toHaveCount(0);

  await main.getByRole("button", { name: `Seguir ${person.name}` }).click();
  await expect(
    main.getByRole("button", {
      name: `Seguindo ${person.name}. Deixar de seguir`,
    }),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: "1 seguidor" })).toBeVisible();
  const { data: follows } = await admin
    .from("user_follows")
    .select("follower_id")
    .eq("followee_id", person.id);
  expect(follows).toEqual([{ follower_id: follower.id }]);

  await page.reload();
  await expect(main.getByText(reviews.public)).toBeVisible();
  await expect(main.getByText(reviews.followers)).toBeVisible();
  await expect(main.getByText(reviews.private)).toHaveCount(0);

  await main.getByRole("link", { name: "1 seguidor" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/perfil/${person.id}/seguidores$`),
    NAVIGATION,
  );
  await expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .getByRole("link", { name: "Você" }),
  ).toBeVisible();
});

test("my profile shows what others see, and Privacidade previews it for anyone and for a follower", async ({
  page,
}) => {
  const { person, reviews } = await diarist(page);
  await signIn(page, person);
  await page.goto("/perfil");
  await settle(page);
  await expect(
    page.getByRole("main").getByText(reviews.followers),
  ).toBeVisible();
  await expect(page.getByRole("main").getByText(reviews.private)).toHaveCount(
    0,
  );
  await page.goto("/conta/privacidade");
  await page.getByRole("link", { name: "Ver perfil como visitante" }).click();
  const banner = page.getByRole("region", {
    name: "Visualização como visitante",
  });
  await expect(banner).toBeVisible();
  const main = page.getByRole("main");
  await expect(
    banner.getByRole("button", { name: "Visitante: Qualquer pessoa. Trocar" }),
  ).toBeVisible();
  await expect(main.getByText(reviews.public)).toBeVisible();
  await expect(main.getByText(reviews.followers)).toHaveCount(0);
  await expect(main.getByText(reviews.private)).toHaveCount(0);

  await banner
    .getByRole("button", { name: "Visitante: Qualquer pessoa. Trocar" })
    .click();
  await page.getByRole("menuitemradio", { name: "Um seguidor" }).click();
  await expect(
    banner.getByRole("button", { name: "Visitante: Um seguidor. Trocar" }),
  ).toBeVisible();
  await expect(main.getByText(reviews.public)).toBeVisible();
  await expect(main.getByText(reviews.followers)).toBeVisible();
  await expect(main.getByText(reviews.private)).toHaveCount(0);
});

test.describe("signed out", () => {
  test("a visitor opens a profile, a game page and Buscar, but a club asks to sign in", async ({
    page,
  }) => {
    const { person, reviews, games } = await diarist(page);
    const owner = await createAccount("Clubista");
    const club = await clubFixture(
      owner,
      `Clube Privado ${Date.now().toString(36)}`,
      {
        game: games.hades,
      },
    );
    const { data: list, error } = await admin
      .from("game_lists")
      .insert({
        owner_id: person.id,
        title: "Roguelikes de cabeceira",
        visibility: "public",
      })
      .select("id")
      .single();
    if (error) throw error;
    await admin
      .from("game_list_items")
      .insert({ list_id: list.id, game_id: games.hades.id, position: 1 });

    await page.goto(`/perfil/${person.id}`);
    await settle(page);
    const main = page.getByRole("main");
    await expect(
      page.getByRole("heading", { level: 1, name: person.name }),
    ).toBeVisible();
    await expect(main.getByText(reviews.public)).toBeVisible();
    await expect(main.getByText(reviews.followers)).toHaveCount(0);
    await expect(main.getByText(reviews.private)).toHaveCount(0);
    await expect(main.getByText("Hollow Knight")).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: `Entrar para seguir ${person.name}` }),
    ).toHaveAttribute(
      "href",
      `/entrar?next=${encodeURIComponent(`/perfil/${person.id}`)}`,
    );

    await page.goto(`/listas/${list.id}`);
    await expect(
      page.getByRole("heading", { name: "Roguelikes de cabeceira" }),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Hades").first(),
    ).toBeVisible();

    await page.goto("/jogos");
    await settle(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Buscar" }),
    ).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar jogos" }).fill("Port");
    await expect(
      page.getByRole("main").getByText("Portal").first(),
    ).toBeVisible();

    await openGame(page, games.hades);
    await expect(page.getByRole("button", { name: "Registrar" })).toHaveCount(
      0,
    );
    await expect(page.getByText("Nos seus clubes")).toHaveCount(0);
    const enter = page.getByRole("link", { name: "Entrar para registrar" });
    await expect(enter).toHaveAttribute(
      "href",
      new RegExp(
        `^/entrar\\?next=${escape(encodeURIComponent(`/jogos/${games.hades.id}`))}`,
      ),
    );

    await page.goto(`/c/${club.slug}`);
    await expect(
      page.getByRole("textbox", { name: "E-mail", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(club.name)).toHaveCount(0);
  });
});

test("signing in from a game page returns to it, and signing out ends the session", async ({
  page,
}) => {
  const person: Account = await createAccount("Visitante");
  const hades = await catalogGame(page, "Hades");
  await openGame(page, hades);
  await page.getByRole("link", { name: "Entrar para registrar" }).click();
  await expect(page).toHaveURL(/\/entrar\?next=/, NAVIGATION);
  await page
    .getByRole("textbox", { name: "E-mail", exact: true })
    .fill(person.email);
  await page
    .getByLabel("Senha", { exact: true })
    .fill("local-test-not-production1!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/jogos/${hades.id}$`), NAVIGATION);
  await expect(
    page.getByRole("button", { name: "Registrar", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Abrir menu da conta" }).click();
  await page.getByRole("menuitem", { name: "Sair da conta" }).click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) =>
        c.name.includes("auth-token"),
      ),
    )
    .toBe(false);
  await page.goto("/biblioteca");
  await expect(
    page.getByRole("textbox", { name: "E-mail", exact: true }),
  ).toBeVisible();
});
