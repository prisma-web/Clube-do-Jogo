import { test, expect } from "@playwright/test";
import { admin, createAccount, settle, signIn } from "./support";

test("opening the notifications marks them read, keeps them new for the visit and clears the badge", async ({ page }) => {
  const person = await createAccount("Notificada");
  const { error } = await admin.from("user_notifications").insert(
    ["Celeste", "Hades"].map((game, index) => ({
      user_id: person.id,
      kind: "cycle_started",
      payload: { game_title: game },
      href: "/inicio",
      created_at: new Date(Date.now() - index * 60_000).toISOString(),
    })),
  );
  if (error) throw error;
  await signIn(page, person);
  await settle(page);
  await expect(page.getByRole("link", { name: "Notificações, 2 não lidas" })).toBeVisible({ timeout: 30000 });

  await page.getByRole("link", { name: /^Notificações/ }).click();
  await expect(page).toHaveURL(/\/atividade$/);
  const rows = page.getByRole("listitem").filter({ hasText: "Novo jogo do ciclo" });
  await expect(rows).toHaveCount(2);
  await expect(page.getByText("Não lida:")).toHaveCount(2);
  await expect(page.getByText("2 não lidas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Marcar todas como lidas" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Notificações", exact: true })).toBeVisible();
  await expect
    .poll(async () => (await admin.from("user_notifications").select("id").eq("user_id", person.id).is("read_at", null)).data?.length)
    .toBe(0);

  await page.goto("/inicio");
  await settle(page);
  await page.getByRole("link", { name: "Notificações", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByText("Não lida:")).toHaveCount(0);
  await expect(page.getByText("Tudo lido")).toBeVisible();
});
