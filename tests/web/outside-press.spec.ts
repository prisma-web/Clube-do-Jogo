import { expect, test, type Locator, type Page } from "@playwright/test";

const OPEN_MS = 400;
const INSIDE_SHEET = { x: 190, y: 815 };
const OVER_SCRIM = { x: 20, y: 12 };

async function watchClicks(page: Page) {
  await page.evaluate(() => {
    const seen = ((window as unknown as { pressed: string[] }).pressed = [] as string[]);
    for (const el of document.querySelectorAll("main, .ui-sheet, .shell-tabbar"))
      for (const type of ["click", "pointerdown", "touchstart", "mousedown"]) el.addEventListener(type, (event) => seen.push(event.type), true);
  });
}
const pressed = (page: Page) => page.evaluate(() => (window as unknown as { pressed: string[] }).pressed);

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const touch of [true, false]) {
  test.describe(touch ? "touch" : "mouse", () => {
    test.use({ viewport: { width: 384, height: 832 }, isMobile: touch, hasTouch: touch });
    const press = (page: Page, at: { x: number; y: number }) =>
      touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y);

    test("a press outside an open menu only closes it", async ({ page }) => {
      await page.goto("/jogos");
      const trigger = page.locator('main [aria-haspopup="menu"]').first();
      await expect(trigger).toBeVisible({ timeout: 30_000 });
      const link = page.locator('main a[href^="/jogos/"]').last();
      const menu = page.locator('.ui-pop[role="menu"]');
      await expect(async () => {
        if (!(await menu.isVisible())) await press(page, await centre(trigger));
        await expect(menu).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 30_000 });
      await page.waitForTimeout(OPEN_MS);
      await watchClicks(page);
      const before = { url: page.url(), y: await page.evaluate(() => window.scrollY) };
      const target = page.locator(".shell-tabbar a").first();
      await press(page, await centre((await target.count()) ? target : link));
      await expect(menu).toBeHidden();
      await page.waitForTimeout(OPEN_MS);
      expect(page.url()).toBe(before.url);
      expect(await page.evaluate(() => window.scrollY)).toBe(before.y);
      expect(await pressed(page)).toEqual([]);

      await press(page, await centre(trigger));
      await expect(menu).toBeVisible();
      await page.waitForTimeout(OPEN_MS);
      await press(page, await centre(trigger));
      await expect(menu).toBeHidden();
      await page.waitForTimeout(OPEN_MS);
      await expect(menu).toBeHidden();
    });

    test("inside a sheet, a press outside a select or calendar closes only that panel", async ({ page }) => {
      await page.goto("/jogos/hades");
      await page.getByRole("button", { name: "Já joguei", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Já joguei" });
      await expect(sheet).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(OPEN_MS);
      const panels = [
        { trigger: sheet.getByRole("combobox", { name: "Plataforma" }), panel: page.getByRole("listbox") },
        { trigger: sheet.getByRole("button", { name: "Outro dia" }), panel: page.getByRole("dialog", { name: "Outro dia" }) },
      ];
      for (const { trigger, panel } of panels) {
        await press(page, await centre(trigger));
        await expect(panel).toBeVisible();
        await page.waitForTimeout(OPEN_MS);
        await watchClicks(page);
        await press(page, INSIDE_SHEET);
        await expect(panel).toBeHidden();
        await page.waitForTimeout(OPEN_MS);
        await expect(sheet).toBeVisible();
        expect(await pressed(page)).toEqual([]);

        await press(page, await centre(trigger));
        await expect(panel).toBeVisible();
        await page.waitForTimeout(OPEN_MS);
        await press(page, OVER_SCRIM);
        await expect(panel).toBeHidden();
        await page.waitForTimeout(OPEN_MS);
        await expect(sheet).toBeVisible();
      }
    });
  });
}
