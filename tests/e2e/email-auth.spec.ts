import { test, expect } from "@playwright/test";
import pg from "pg";
import { DATABASE_URL, latestMail, testEmail, NAVIGATION } from "./support";
/** The /auth/confirm link of the latest message Mailpit received for an address. */
async function localEmailLink(email: string) {
  let link = "";
  await expect
    .poll(
      async () => {
        const html = await latestMail(email, "html");
        link =
          html
            .match(/href="([^"]*\/auth\/(?:confirm|v1\/verify)\?[^"]*)"/)?.[1]
            ?.replaceAll("&amp;", "&") || "";
        return Boolean(link);
      },
      { timeout: 30000 },
    )
    .toBe(true);
  // The repo's templates verify a token hash on the app itself (/auth/confirm); a local Supabase that
  // was not restarted since then still sends Supabase's default /auth/v1/verify link. Both stay local.
  expect(["http://127.0.0.1:43122", "http://127.0.0.1:54381"]).toContain(
    new URL(link).origin,
  );
  return link;
}
test("sign-up keeps next, and password recovery and reauthentication go through the local inbox", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const email = testEmail("mail"),
    password = "local-first-password1!",
    updated = "local-recovered-password1!";
  await page.goto("/entrar?next=%2Fclubes%3Fonboarding%3Dmail");
  await page.getByRole("radio", { name: "Criar conta" }).click();
  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  // The local stack confirms sign-ups right away (enable_confirmations = false in
  // infra/local-supabase/supabase/config.toml): the new account enters and keeps `next`.
  await expect(page).toHaveURL(/\/clubes\?onboarding=mail$/, {
    timeout: 30000,
  });
  // Recovery starts in a fresh browser session, not an already authenticated account.
  const context = await browser.newContext();
  const recovery = await context.newPage();
  await recovery.goto("/recuperar-senha");
  await recovery
    .getByRole("textbox", { name: "E-mail", exact: true })
    .fill(email);
  await recovery.getByRole("button", { name: "Enviar link" }).click();
  await expect(
    recovery.getByText(
      "Se a conta existir, enviaremos um link de recuperação.",
    ),
  ).toBeVisible();
  const recoveryLink = await localEmailLink(email);
  await recovery.goto(recoveryLink);
  await expect(recovery).toHaveURL(/\/conta\/seguranca$/, NAVIGATION);
  await recovery.getByLabel("Nova senha", { exact: true }).fill(updated);
  await recovery
    .getByRole("button", { name: "Alterar senha", exact: true })
    .click();
  await expect(
    recovery.getByText("Senha alterada.", { exact: true }),
  ).toBeVisible();
  const db = new pg.Client({
    connectionString: DATABASE_URL,
  });
  await db.connect();
  try {
    await db.query(
      "UPDATE auth.sessions s SET created_at=now()-interval '25 hours' FROM auth.users u WHERE u.id=s.user_id AND u.email=$1",
      [email],
    );
  } finally {
    await db.end();
  }
  const finalPassword = "local-reauthenticated-password1!";
  await recovery.getByLabel("Nova senha", { exact: true }).fill(finalPassword);
  await recovery
    .getByRole("button", { name: "Alterar senha", exact: true })
    .click();
  await recovery
    .getByRole("button", { name: "Enviar código de segurança" })
    .click();
  let nonce = "";
  await expect
    .poll(
      async () => {
        nonce =
          (await latestMail(email, "txt")).match(/\b([0-9]{6})\b/)?.[1] || "";
        return Boolean(nonce);
      },
      { timeout: 30000 },
    )
    .toBe(true);
  await recovery.getByLabel("Código de segurança", { exact: true }).fill(nonce);
  await recovery
    .getByRole("button", { name: "Alterar senha", exact: true })
    .click();
  await expect(
    recovery.getByRole("button", { name: "Enviar código de segurança" }),
  ).toHaveCount(0);
  await context.close();
  const fresh = await browser.newContext();
  const login = await fresh.newPage();
  await login.goto("/entrar");
  await login.getByRole("textbox", { name: "E-mail", exact: true }).fill(email);
  await login.getByLabel("Senha", { exact: true }).fill(finalPassword);
  await login.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(login).toHaveURL(/\/clubes$/, NAVIGATION);
  await fresh.close();
});
