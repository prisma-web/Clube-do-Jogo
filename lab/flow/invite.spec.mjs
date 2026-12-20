import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NAVIGATION, createAccount, createClub, settle, signIn, signedInPage, userClient } from "../../tests/e2e/support.ts";

const flow = join(process.env.EVIDENCE, "flow");
const read = (name) => JSON.parse(readFileSync(join(flow, name), "utf8"));
const write = (name, value) => writeFileSync(join(flow, name), JSON.stringify(value, null, 2) + "\n");

test.describe.configure({ mode: "serial" });

test("hop 1: a new owner creates a club and an invite on the web", async ({ page }) => {
  const startedAt = new Date().toISOString();
  const owner = await createAccount("Dona");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, owner);
  const club = await createClub(page, `Clube Lab ${process.env.LAB_RUN_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: club.name })).toBeVisible();
  await page.getByRole("tab", { name: "Membros" }).click();
  await page.getByRole("link", { name: "Convidar", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${club.slug}/convites$`), NAVIGATION);
  await page.getByRole("button", { name: "Criar convite" }).click();
  const sheet = page.getByRole("dialog", { name: "Novo convite" });
  await expect(sheet.getByRole("switch", { name: "Incluir código curto" })).toBeChecked();
  await sheet.getByRole("button", { name: "Criar convite" }).click();
  const created = page.getByRole("dialog", { name: "Convite criado" });
  const code = (await created.getByText(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/).textContent()).trim();
  const link = (await created.getByText(/\/convite\//).textContent()).trim();
  const token = /\/convite\/([A-Za-z0-9_-]{43})$/.exec(link)?.[1];
  expect(token, `no invite token in "${link}"`).toBeTruthy();
  await page.screenshot({ path: join(flow, "hop1.png") });
  write("hop1.json", {
    runId: process.env.LAB_RUN_ID,
    startedAt,
    owner: { id: owner.id, email: owner.email },
    club: { name: club.name, slug: club.slug },
    invite: { link, token, code },
    screenshot: "hop1.png",
  });
});

test("hop 2: a second account previews the invite through the API", async ({ request }) => {
  const hop1 = read("hop1.json");
  const guest = await createAccount("Convidado");
  const { data } = await (await userClient(guest)).auth.getSession();
  const path = `/api/invites/${hop1.invite.token}`;
  const response = await request.get(path, { headers: { authorization: `Bearer ${data.session.access_token}` } });
  write("hop2.json", {
    account: { id: guest.id, email: guest.email },
    request: { method: "GET", path },
    status: response.status(),
    body: await response.json(),
  });
  expect(response.status()).toBe(200);
});

test("hop 3: the second account joins with the short code in a second browser context", async ({ browser }) => {
  const hop1 = read("hop1.json");
  const hop2 = read("hop2.json");
  const clubName = hop2.body.club.name;
  const page = await signedInPage(browser, { ...hop2.account, name: "Convidado" });
  await page.goto("/clubes");
  await settle(page);
  await page.getByRole("button", { name: /Entrar com código/ }).click();
  await page.getByRole("textbox", { name: "Código do convite" }).fill(hop1.invite.code);
  await page.getByRole("button", { name: "Continuar" }).click();
  const dialog = page.getByRole("dialog", { name: "Entrar com código" });
  await expect(dialog.getByRole("heading", { name: clubName })).toBeVisible();
  await dialog.getByRole("button", { name: "Entrar no clube" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${hop1.club.slug}$`), NAVIGATION);
  await expect(page.getByText(`Você entrou em ${clubName}`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: clubName })).toBeVisible();
  await page.screenshot({ path: join(flow, "hop3.png") });
  write("hop3.json", {
    account: hop2.account,
    code: hop1.invite.code,
    expectedClubName: clubName,
    url: page.url(),
    screenshot: "hop3.png",
    standsInFor: "the Android app, until stage 2",
  });
  await page.context().close();
});
