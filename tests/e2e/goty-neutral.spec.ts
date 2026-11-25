import { expect, test } from "@playwright/test";
import {
  NAVIGATION,
  addMember,
  admin,
  catalogGame,
  clubFixture,
  createAccount,
  settle,
  signIn,
  signedInPage,
  sql,
  userClient,
} from "./support";

// Merged from master (docs/goty.md): "Neutro" is a stored answer, and GOTY 2026 belongs to the
// legacy club. The legacy club is never cleaned up; only this run's accounts leave it.
const LEGACY_CLUB = "00000000-0000-4000-8000-000000000001";

test("Neutro from the quick deck is stored, counted, and the game is not asked again", async ({ page, browser }) => {
  test.setTimeout(180000);
  const owner = await createAccount("Neutra dona");
  const member = await createAccount("Neutro");
  await signIn(page, owner);
  const portal = await catalogGame(page, "Portal");
  const hades = await catalogGame(page, "Hades");
  const club = await clubFixture(owner, `Clube Neutro ${Date.now().toString(36)}`, { members: [member], game: portal });
  const [cycle] = await sql<{ month: string }>("select month from public.club_cycles where club_id = $1 and status = 'active'", [club.id]);
  const [year, month] = cycle.month.split("-").map(Number);
  const voteMonth = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  const vote = await (await userClient(owner))
    .from("votes")
    .insert({ club_id: club.id, user_id: owner.id, game_id: hades.id, vote_month: voteMonth, choice: "would_play" });
  expect(vote.error).toBeNull();

  const memberPage = await signedInPage(browser, member);
  await memberPage.goto(`/c/${club.slug}/ranking`, NAVIGATION);
  const deck = memberPage.locator('[aria-labelledby="quick-voting-title"]');
  await expect(deck.getByRole("heading", { name: "Hades" })).toBeVisible({ timeout: 30000 });
  await deck.getByRole("button", { name: "Neutro" }).click();
  await expect(deck).toBeHidden();
  await expect
    .poll(async () => (await admin.from("votes").select("choice").eq("club_id", club.id).eq("user_id", member.id)).data)
    .toEqual([{ choice: "neutral" }]);
  await expect(memberPage.getByRole("button", { name: "Neutro: 1 voto" })).toBeVisible();

  // Stored on the server: a new visit does not ask again.
  await memberPage.reload(NAVIGATION);
  await settle(memberPage);
  await expect(memberPage.getByRole("button", { name: "Neutro: 1 voto" })).toBeVisible();
  await memberPage.waitForTimeout(2000);
  await expect(deck).toBeHidden();
  await memberPage.context().close();
});

test("GOTY 2026 is for members of the legacy club: they guess, everyone else is turned away", async ({ page, browser }) => {
  test.setTimeout(180000);
  const insider = await createAccount("Palpiteira");
  const outsider = await createAccount("De fora");
  await addMember(LEGACY_CLUB, insider.id);
  const [{ slug }] = await sql<{ slug: string }>("select slug from public.clubs where id = $1", [LEGACY_CLUB]);
  const [{ open }] = await sql<{ open: boolean }>("select public.is_goty_bolao_open(2026) as open");

  await signIn(page, insider);
  await page.goto("/goty-2026", NAVIGATION);
  await expect(page).toHaveURL(new RegExp(`/c/${slug}/goty$`), NAVIGATION);
  await expect(page.getByRole("heading", { level: 1, name: "GOTY 2026" })).toBeVisible();
  // The hero's line-up opens Jogo do Ano, one category at a time.
  await page.getByRole("button", { name: /Abrir Jogo do Ano/ }).click();
  const sheet = page.getByRole("dialog", { name: "Jogo do Ano" });
  await expect(sheet.getByRole("radio").first()).toBeVisible();
  if (open) {
    await sheet.getByRole("radio", { name: /Grand Theft Auto VI/ }).click();
    await expect
      .poll(async () => (await admin.from("goty_bolao_votes").select("nominee_id").eq("user_id", insider.id)).data)
      .toEqual([{ nominee_id: "tga2026:game-of-the-year:grand-theft-auto-vi" }]);
    // A first answer moves on to the next category without a guess.
    await expect(page.getByRole("dialog", { name: "Melhor Direção de Jogo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Seu progresso no Bolão" })).toContainText("1 de 30");
    await expect(page.getByRole("button", { name: /^Jogo do Ano.*Grand Theft Auto VI/ })).toBeVisible();
  } else {
    await page.keyboard.press("Escape");
  }

  const outsiderPage = await signedInPage(browser, outsider);
  await outsiderPage.goto("/goty-2026", NAVIGATION);
  await expect(outsiderPage).toHaveURL(/\/clubes$/, NAVIGATION);
  await outsiderPage.goto(`/c/${slug}/goty`, NAVIGATION);
  await settle(outsiderPage);
  await expect(outsiderPage.getByRole("heading", { name: "GOTY 2026" })).toHaveCount(0);
  await outsiderPage.context().close();
});
