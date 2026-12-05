import { test, expect } from "@playwright/test";
import { openGameLabel } from "@clube-do-jogo/domain";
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

  const portal = await catalogGame(page, "Portal");
  await openGame(page, portal);
  await page.getByRole("button", { name: "Mais ações", exact: true }).click();
  await page.getByRole("menuitem", { name: club.name, exact: true }).click();
  await expect(page).toHaveURL(/[?&]modal=club-game-/, NAVIGATION);
  await page.getByRole("button", { name: /Definir jogo do ciclo/ }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText("Decisão registrada")).toBeVisible();
  await page.getByRole("button", { name: "Concluir", exact: true }).click();

  await page.goto(`/c/${club.slug}`);
  await settle(page);
  const hero = page.getByRole("region", { name: /: Portal$/ });
  await expect(hero).toBeVisible();
  const heroName = (await hero.getAttribute("aria-label"))!.replace(
    /: Portal$/,
    "",
  );
  expect(cycleMonthNames().map((m) => `Jogo de ${m}`)).toContain(heroName);

  await page.getByRole("tab", { name: "Membros" }).click();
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

  const guestPage = await signedInPage(browser, guest);
  await guestPage.goto("/clubes");
  await settle(guestPage);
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
  await guestPage.getByRole("tab", { name: "Membros" }).click();
  await expect(
    guestPage.getByRole("heading", { name: "2 membros" }),
  ).toBeVisible();

  await openGame(guestPage, portal);
  await expect(
    guestPage.getByRole("button", { name: "Mais ações" }),
  ).toHaveCount(0);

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

  await page.goto(`/c/${club.slug}?aba=estante`);
  await settle(page);
  const shelf = page.getByRole("tabpanel", { name: "Estante" });
  for (const title of ["Hades", "Portal"]) {
    await expect(shelf.getByRole("link", { name: openGameLabel(title), exact: true })).toHaveAttribute("href", /^\/jogos\//);
    await expect(shelf.getByRole("link", { name: new RegExp(`^${title} `) })).toHaveAttribute("href", /aba=estante&mes=\d{4}-\d{2}$/);
  }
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
  await page.getByRole("tab", { name: "Votação" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${club.slug}\\?aba=votacao$`));
  await page.getByRole("button", { name: "Adicionar jogo à votação" }).click();
  await expect(page).toHaveURL(/[?&]modal=vote-game/, NAVIGATION);
  const add = page.getByRole("dialog", { name: "Adicionar jogo à votação" });
  await add.getByRole("searchbox", { name: "Nome do jogo" }).fill("Hades");
  const row = add.getByRole("listitem").filter({ hasText: /^Hades\s*2020/ });
  await row.getByRole("button", { name: "Jogaria" }).click();
  await add.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByText("1 de 3 votos")).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Hades", { exact: true }),
  ).toBeVisible();

  const memberPage = await signedInPage(browser, member);
  await memberPage.goto(`/c/${club.slug}?aba=votacao`);
  const deck = memberPage.getByRole("dialog", { name: "Votação rápida" });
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
    memberPage.getByText("1 de 3 votos"),
  ).toBeVisible();
  await memberPage.context().close();
});

test("'Quem falta votar': a cover opens the game and Back reopens the sheet as it was", async ({
  page,
}) => {
  test.setTimeout(180000);
  const owner = await createAccount("Apuradora");
  const first = await createAccount("Votante A");
  const second = await createAccount("Votante B");
  await signIn(page, owner);
  const portal = await catalogGame(page, "Portal");
  const club = await clubFixture(owner, `Clube Apuracao ${Date.now().toString(36)}`, {
    members: [first, second],
    game: portal,
  });

  await page.goto(`/c/${club.slug}?aba=votacao`);
  await settle(page);
  await page.getByRole("button", { name: "Adicionar jogo à votação" }).click();
  const add = page.getByRole("dialog", { name: "Adicionar jogo à votação" });
  for (const title of ["Hades", "Celeste"]) {
    await add.getByRole("searchbox", { name: "Nome do jogo" }).fill(title);
    await add
      .getByRole("listitem")
      .filter({ hasText: new RegExp(`^${title}\\s*\\d{4}`) })
      .getByRole("button", { name: "Jogaria" })
      .click();
    await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
  }
  await add.getByRole("button", { name: "Fechar" }).click();
  await expect(add).toBeHidden();

  await page.setViewportSize({ width: 390, height: 420 });
  await page.getByRole("button", { name: "Quem falta votar" }).click();
  await expect(page).toHaveURL(/[?&]modal=quem-falta-votar/, NAVIGATION);
  const sheet = page.getByRole("dialog", { name: "Quem falta votar" });
  const memberA = sheet.getByRole("button", { name: /^Votante A/ });
  const memberB = sheet.getByRole("button", { name: /^Votante B/ });
  await expect(memberA).toHaveAttribute("aria-expanded", "true");
  await memberA.click();
  await expect(memberA).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(new RegExp(`[?&]modalCollapsed=${first.id}`));
  await expect(memberB).toHaveAttribute("aria-expanded", "true");

  const body = sheet.locator("[data-sheet-body]");
  await expect.poll(() => body.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(20);
  await body.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await page.waitForTimeout(400);
  const inner = await body.evaluate((element) => Math.round(element.scrollTop));
  expect(inner).toBeGreaterThan(20);

  const cover = sheet.getByRole("link", { name: openGameLabel("Celeste"), exact: true });
  await expect(cover).toHaveCount(1);
  await cover.click();
  await expect(page).toHaveURL(/\/jogos\/[^/?]+$/, NAVIGATION);
  await expect(page.getByRole("heading", { level: 1, name: "Celeste" })).toBeVisible(NAVIGATION);

  await page.goBack();
  await expect(sheet).toBeVisible(NAVIGATION);
  await expect(memberA).toHaveAttribute("aria-expanded", "false");
  await expect(memberB).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => body.evaluate((element) => Math.round(element.scrollTop))).toBe(inner);

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).not.toHaveURL(/modal=|modalCollapsed=/, NAVIGATION);
  await page.getByRole("main").getByRole("link", { name: "Hades", exact: true }).click();
  await expect(page).toHaveURL(/\/jogos\/[^/?]+$/, NAVIGATION);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/c/${club.slug}\\?aba=votacao$`), NAVIGATION);
  await expect(sheet).toBeHidden();

  await page.goto(`/c/${club.slug}?aba=votacao&modalCollapsed=${first.id}`);
  await settle(page);
  await expect(sheet).toBeHidden();
  await page.goto(`/c/${club.slug}?aba=votacao&modal=quem-falta-votar&modalCollapsed=someone-who-left`);
  await settle(page);
  await expect(sheet).toBeVisible();
  await expect(memberA).toHaveAttribute("aria-expanded", "true");
  await expect(memberB).toHaveAttribute("aria-expanded", "true");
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
