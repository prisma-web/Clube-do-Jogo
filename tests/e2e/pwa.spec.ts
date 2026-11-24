import { test, expect } from "@playwright/test";

// The service worker only runs in a production build: Harbor's "smoke" environment serves one on 43123
// (`harbor start clube-do-jogo/smoke`, after `npm run build`). Without it this spec is skipped.
const SMOKE = "http://127.0.0.1:43123";
test.use({ baseURL: SMOKE });
test.beforeAll(async () => {
  const up = await fetch(`${SMOKE}/api/health`, {
    signal: AbortSignal.timeout(5000),
  })
    .then((r) => r.ok)
    .catch(() => false);
  test.skip(
    !up,
    `No production build on ${SMOKE} (Harbor environment "smoke")`,
  );
});
test("the production service worker keeps only public assets and serves a neutral offline page", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    for (const registration of await navigator.serviceWorker.getRegistrations())
      await registration.unregister();
    const old = await caches.open("clube-do-jogo-v5");
    await old.put("/private-fixture", new Response("PRIVATE FIXTURE"));
    const other = await caches.open("unrelated-fixture");
    await other.put("/unrelated", new Response("preserve"));
  });
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => caches.keys()))
    .not.toContain("clube-do-jogo-v5");
  expect(await page.evaluate(() => caches.keys())).toContain(
    "unrelated-fixture",
  );
  await page.goto("/entrar");
  await page.evaluate(() => fetch("/api/health"));
  const cached = await page.evaluate(async () => {
    const values: string[] = [];
    for (const name of await caches.keys()) {
      if (!name.startsWith("clube-do-jogo-")) continue;
      for (const request of await (await caches.open(name)).keys())
        values.push(new URL(request.url).pathname);
    }
    return values;
  });
  expect(cached).not.toContain("/entrar");
  expect(cached).not.toContain("/api/health");
  expect(cached).not.toContain("/");
  await context.setOffline(true);
  await page.goto("/meus-jogos");
  await expect(page.getByRole("heading")).toContainText(/conexão|offline/i);
  expect(await page.content()).not.toContain("PRIVATE FIXTURE");
  await context.setOffline(false);
  await page.goto("/entrar");
  await expect(
    page.getByRole("textbox", { name: "E-mail", exact: true }),
  ).toBeVisible();
});
