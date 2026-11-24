import { test, expect } from "@playwright/test";
import {
  admin,
  catalogGame,
  clubFixture,
  createAccount,
  createClub,
  escape,
  fillLogin,
  settle,
  signIn,
  signedInPage,
  sql,
  openGame,
  NAVIGATION,
} from "./support";

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
// The cycle's month is the club's (Fortaleza by default) and the suite runs in UTC: near midnight they differ.
function cycleMonthNames() {
  const now = new Date();
  const local = new Date(now.getTime() - 3 * 3600 * 1000);
  return [...new Set([MONTHS[local.getUTCMonth()], MONTHS[now.getUTCMonth()]])];
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("create a club, set its cycle game, invite with a code and join from another browser", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const owner = await createAccount("Dona");
  const guest = await createAccount("Convidado");
  await signIn(page, owner);
  const club = await createClub(page, `Clube E2E ${Date.now().toString(36)}`);
  await expect(
    page.getByRole("heading", { level: 1, name: club.name }),
  ).toBeVisible();
  await expect(
    page.getByText("Escolha o primeiro jogo do clube"),
  ).toBeVisible();

  // The game page belongs to no club: "Mais ações" lists the clubs the person administers.
  const portal = await catalogGame(page, "Portal");
  await openGame(page, portal);
  await page.getByRole("button", { name: "Mais ações", exact: true }).click();
  await page.getByRole("menuitem", { name: club.name, exact: true }).click();
  await expect(page).toHaveURL(/[?&]modal=club-game-/, NAVIGATION);
  await page.getByRole("button", { name: /Definir jogo do ciclo/ }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText("Decisão registrada")).toBeVisible();
  await page.getByRole("button", { name: "Concluir", exact: true }).click();

  // The cycle hero is named by the cycle's length: 30 days (the default) is the month.
  await page.goto(`/c/${club.slug}`);
  await settle(page);
  const hero = page.getByRole("region", { name: /: Portal$/ });
  await expect(hero).toBeVisible();
  const heroName = (await hero.getAttribute("aria-label"))!.replace(
    /: Portal$/,
    "",
  );
  expect(cycleMonthNames().map((m) => `Jogo de ${m}`)).toContain(heroName);

  // Invite with an 8-character code.
  await page.getByRole("link", { name: "Convidar", exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/c/${club.slug}/convites$`),
    NAVIGATION,
  );
  await page.getByRole("button", { name: "Criar convite" }).click();
  const sheet = page.getByRole("dialog", { name: "Novo convite" });
  await expect(
    sheet.getByRole("switch", { name: "Incluir código curto" }),
  ).toBeChecked();
  await sheet.getByRole("button", { name: "Criar convite" }).click();
  const created = page.getByRole("dialog", { name: "Convite criado" });
  const code = (await created
    .getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    .textContent())!.trim();
  await expect(created.getByText(/\/convite\//)).toBeVisible();
  await created.getByRole("button", { name: "Fechar" }).click();
  await expect(
    page.getByRole("heading", { name: "Convites ativos" }),
  ).toBeVisible();

  // The guest, in a browser of their own, joins with the code.
  const guestPage = await signedInPage(browser, guest);
  await guestPage.getByRole("button", { name: /Entrar com código/ }).click();
  await guestPage
    .getByRole("textbox", { name: "Código do convite" })
    .fill(code.toLowerCase().replace("-", ""));
  await guestPage.getByRole("button", { name: "Continuar" }).click();
  const join = guestPage.getByRole("dialog", { name: "Entrar com código" });
  await expect(join.getByRole("heading", { name: club.name })).toBeVisible();
  await join.getByRole("button", { name: "Entrar no clube" }).click();
  await expect(guestPage).toHaveURL(new RegExp(`/c/${club.slug}$`), NAVIGATION);
  await expect(
    guestPage.getByText(`Você entrou em ${club.name}`),
  ).toBeVisible();
  await expect(
    guestPage.getByRole("main").getByText("Membro", { exact: true }),
  ).toBeVisible();
  await expect(
    guestPage.getByRole("region", { name: `${heroName}: Portal` }),
  ).toBeVisible();
  await expect(
    guestPage.getByRole("link", { name: "Membros 2" }),
  ).toBeVisible();

  // A member who administers no club gets no "Mais ações" on the game page.
  await openGame(guestPage, portal);
  await expect(
    guestPage.getByRole("button", { name: "Mais ações" }),
  ).toHaveCount(0);

  // Removing the member closes the club to them at once.
  await guestPage.goto(`/c/${club.slug}`);
  await expect(
    guestPage.getByRole("heading", { level: 1, name: club.name }),
  ).toBeVisible();
  await sql(
    "update public.club_memberships set status = 'removed' where club_id = $1 and user_id = $2",
    [club.id, guest.id],
  );
  await guestPage.reload();
  await expect(
    guestPage.getByRole("heading", { name: "Clube indisponível" }),
  ).toBeVisible();
  await guestPage.context().close();
});

test("an invite link brings a signed-out person through sign-in back to the club", async ({
  page,
  browser,
}) => {
  const owner = await createAccount("Anfitria");
  const guest = await createAccount("Visita");
  const club = await clubFixture(
    owner,
    `Clube Link ${Date.now().toString(36)}`,
  );
  const ownerClient = await signedInPage(browser, owner);
  const invite = await ownerClient.evaluate(
    (id) =>
      fetch(`/api/clubs/${id}/invites`, { method: "POST" }).then((r) =>
        r.json(),
      ),
    club.id,
  );
  await ownerClient.context().close();
  expect(invite.url).toContain("/convite/");

  await page.goto(new URL(invite.url).pathname);
  await expect(page.getByRole("heading", { name: club.name })).toBeVisible();
  await page.getByRole("link", { name: "Entrar no clube" }).click();
  await expect(page).toHaveURL(/\/entrar\?next=%2Fconvite%2F/, NAVIGATION);
  await page
    .getByRole("textbox", { name: "E-mail", exact: true })
    .fill(guest.email);
  await page
    .getByLabel("Senha", { exact: true })
    .fill("local-test-not-production1!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/convite\//, NAVIGATION);
  await page.getByRole("button", { name: "Entrar no clube" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${club.slug}$`), NAVIGATION);
  await expect(
    page.getByRole("heading", { level: 1, name: club.name }),
  ).toBeVisible();
});

test("the cycle is named by its length: week, any other length, month", async ({
  page,
}) => {
  test.setTimeout(180000);
  const owner = await createAccount("Ciclista");
  await signIn(page, owner);
  const [portal, hades, celeste] = await Promise.all(
    ["Portal", "Hades", "Celeste"].map((title) => catalogGame(page, title)),
  );
  const club = await clubFixture(
    owner,
    `Clube Ciclos ${Date.now().toString(36)}`,
    {
      game: portal,
    },
  );

  async function setDuration(days: number) {
    await page.goto(`/c/${club.slug}/configuracoes`);
    await settle(page);
    const duration = page.getByRole("spinbutton", {
      name: "Duração do ciclo em dias",
    });
    await duration.fill(String(days));
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Salvar", exact: true }),
    ).toBeDisabled();
  }
  async function startCycle(game: { id: string; title: string }) {
    await openGame(page, game);
    await page.getByRole("button", { name: "Mais ações", exact: true }).click();
    await page.getByRole("menuitem", { name: club.name, exact: true }).click();
    await page
      .getByRole("button", {
        name: new RegExp(`Encerrar ciclo e iniciar ${escape(game.title)}`),
      })
      .click();
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await expect(page.getByText("Decisão registrada")).toBeVisible();
    await page.getByRole("button", { name: "Concluir", exact: true }).click();
    await page.goto(`/c/${club.slug}`);
    await settle(page);
  }

  await setDuration(7);
  await startCycle(hades);
  await expect(
    page.getByRole("region", { name: "Jogo da semana: Hades" }),
  ).toBeVisible();
  await expect(page.getByText("Faltam 7 dias")).toBeVisible();

  await setDuration(10);
  await startCycle(celeste);
  await expect(
    page.getByRole("region", { name: "Jogo da vez: Celeste" }),
  ).toBeVisible();

  // Past cycles keep their own names.
  await page.goto(`/c/${club.slug}/ciclos`);
  await settle(page);
  await expect(page.getByRole("main").getByText("Hades")).toBeVisible();
  await expect(page.getByRole("main").getByText("Portal")).toBeVisible();
});

test("voting: add a game, vote 'Jogaria', and another member votes from the quick deck", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const owner = await createAccount("Eleitora");
  const member = await createAccount("Eleitor");
  await signIn(page, owner);
  const portal = await catalogGame(page, "Portal");
  const club = await clubFixture(
    owner,
    `Clube Votos ${Date.now().toString(36)}`,
    {
      members: [member],
      game: portal,
    },
  );

  await page.goto(`/c/${club.slug}`);
  await settle(page);
  await page
    .getByRole("region", { name: "Votação do próximo jogo" })
    .getByRole("link", { name: "Votar" })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/c/${club.slug}/ranking$`),
    NAVIGATION,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Votação" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Adicionar jogo à votação" }).click();
  await expect(page).toHaveURL(/[?&]modal=vote-game/, NAVIGATION);
  const add = page.getByRole("dialog", { name: "Adicionar jogo à votação" });
  await add.getByRole("searchbox", { name: "Nome do jogo" }).fill("Hades");
  await add.getByRole("button", { name: "Buscar", exact: true }).click();
  const row = add.getByRole("listitem").filter({ hasText: /^Hades\s*2020/ });
  await row.getByRole("button", { name: "Jogaria" }).click();
  await add.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByText("1 de 3 votos “Jogaria” usados")).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Hades", { exact: true }),
  ).toBeVisible();

  // The other member gets the new game in the quick deck over the voting page.
  const memberPage = await signedInPage(browser, member);
  await memberPage.goto(`/c/${club.slug}/ranking`);
  const deck = memberPage.locator('[aria-labelledby="quick-voting-title"]');
  await expect(deck).toBeVisible({ timeout: 30000 });
  await expect(deck.getByRole("heading", { name: "Hades" })).toBeVisible();
  await deck.getByRole("button", { name: "Jogaria" }).click();
  await expect(deck).toBeHidden();
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("votes")
        .select("user_id")
        .eq("club_id", club.id)
        .eq("choice", "would_play");
      return data?.length;
    })
    .toBe(2);
  await expect(
    memberPage.getByRole("button", { name: "Jogaria: 2 votos" }),
  ).toBeVisible();
  await expect(
    memberPage.getByText("1 de 3 votos “Jogaria” usados"),
  ).toBeVisible();
  await memberPage.context().close();
});

test("conversation: a message reaches the other member and the club preview", async ({
  page,
  browser,
}) => {
  const owner = await createAccount("Falante");
  const member = await createAccount("Ouvinte");
  await signIn(page, owner);
  const portal = await catalogGame(page, "Portal");
  const club = await clubFixture(
    owner,
    `Clube Conversa ${Date.now().toString(36)}`,
    {
      members: [member],
      game: portal,
    },
  );
  const memberPage = await signedInPage(browser, member);
  await memberPage.goto(`/c/${club.slug}/conversa`);
  await settle(memberPage);
  await expect(
    memberPage.getByRole("heading", { name: "Nenhuma mensagem ainda" }),
  ).toBeVisible();

  await page.goto(`/c/${club.slug}`);
  await settle(page);
  await page.getByRole("link", { name: "Escrever…" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/c/${club.slug}/conversa`),
    NAVIGATION,
  );
  const message = `Alguém já passou da câmara 19? ${Date.now().toString(36)}`;
  const composer = page.getByRole("textbox", { name: "Escrever mensagem" });
  await expect(composer).toBeFocused();
  await composer.fill(message);
  await page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(
    page.getByRole("log", { name: "Mensagens" }).getByText(message),
  ).toBeVisible();
  await expect(composer).toHaveValue("");

  // Realtime: the other member sees it without reloading.
  await expect(
    memberPage.getByRole("log", { name: "Mensagens" }).getByText(message),
  ).toBeVisible({
    timeout: 30000,
  });
  await memberPage.goto(`/c/${club.slug}`);
  await settle(memberPage);
  await expect(
    memberPage.getByRole("region", { name: "Conversa" }).getByText(message),
  ).toBeVisible();
  await memberPage.context().close();
});

test("a club is closed to signed-out visitors and to non-members", async ({
  page,
  browser,
}) => {
  const owner = await createAccount("Reservada");
  const outsider = await createAccount("Curioso");
  const club = await clubFixture(
    owner,
    `Clube Fechado ${Date.now().toString(36)}`,
  );
  // Signed out, a club address shows the sign-in in its place, and signing in opens the club.
  await page.goto(`/c/${club.slug}`);
  await expect(
    page.getByRole("textbox", { name: "E-mail", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(club.name)).toHaveCount(0);
  await fillLogin(page, owner.email);
  await expect(page).toHaveURL(new RegExp(`/c/${club.slug}$`), NAVIGATION);
  await expect(
    page.getByRole("heading", { level: 1, name: club.name }),
  ).toBeVisible();

  const outsiderPage = await signedInPage(browser, outsider);
  await outsiderPage.goto(`/c/${club.slug}`);
  await expect(
    outsiderPage.getByRole("heading", { name: "Clube indisponível" }),
  ).toBeVisible();
  await expect(outsiderPage.getByText(club.name)).toHaveCount(0);
  await outsiderPage.context().close();
});
