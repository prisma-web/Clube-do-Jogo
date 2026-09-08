import { test, expect } from "@playwright/test";
import pg from "pg";
async function localEmailLink(email: string) {
  let link = "";
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `http://127.0.0.1:54384/view/latest.html?query=${encodeURIComponent("to:" + email)}`,
        );
        if (!response.ok) return false;
        const html = await response.text();
        link =
          html
            .match(/href="([^"]*\/auth\/v1\/verify[^\"]*)"/)?.[1]
            ?.replaceAll("&amp;", "&") || "";
        return Boolean(link);
      },
      { timeout: 30000 },
    )
    .toBe(true);
  expect(new URL(link).origin).toBe("http://127.0.0.1:54381");
  return link;
}
test("email confirmation and password recovery use the local callback and preserve next", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const email = `mail-${Date.now()}@local.test`,
    password = "local-first-password1!",
    updated = "local-recovered-password1!";
  await page.goto("/entrar?next=%2Fclubes%3Fonboarding%3Dmail");
  await page.getByRole("button", { name: "Ainda não tenho conta" }).click();
  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(
    page.getByText(
      "Cadastro feito! Abra o link que enviamos para o seu e-mail.",
    ),
  ).toBeVisible();
  const confirmation = await localEmailLink(email);
  await page.goto(confirmation);
  await expect(page).toHaveURL(/\/clubes\?onboarding=mail$/);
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
  let recoveryLink = "";
  await expect
    .poll(
      async () => {
        recoveryLink = await localEmailLink(email);
        return recoveryLink !== confirmation;
      },
      { timeout: 30000 },
    )
    .toBe(true);
  await recovery.goto(recoveryLink);
  await expect(recovery).toHaveURL(/\/conta\/seguranca$/);
  await recovery.getByLabel("Nova senha", { exact: true }).fill(updated);
  await recovery
    .getByRole("button", { name: "Alterar senha", exact: true })
    .click();
  await expect(
    recovery.getByText("Senha alterada.", { exact: true }),
  ).toBeVisible();
  const db = new pg.Client({
    connectionString: "postgresql://postgres:postgres@127.0.0.1:54382/postgres",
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
        const response = await fetch(
          `http://127.0.0.1:54384/view/latest.txt?query=${encodeURIComponent("to:" + email)}`,
        );
        nonce = (await response.text()).match(/\b([0-9]{6})\b/)?.[1] || "";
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
  await expect(login).toHaveURL(/\/clubes$/);
  await fresh.close();
});
