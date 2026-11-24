import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createAccount, settle, signIn } from "./support";

const THEMES = [
  "original",
  "deluxe",
  "retro-tech",
  "peaceful-island",
  "luminous-grove",
  "cosmic-campfire",
];

// Twelve axe passes (six themes, phone and desktop widths): run it with `--grep @slow` or the whole suite.
test("every theme fits the phone and desktop widths and passes axe (WCAG 2.1 AA) @slow", async ({
  page,
}, testInfo) => {
  test.setTimeout(300000);
  const person = await createAccount("Temas");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, person);
  await settle(page);
  const failures: unknown[] = [];
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of THEMES) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`${theme}-${width}.png`),
        animations: "disabled",
      });
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      failures.push(
        ...result.violations.map((v) => ({
          theme,
          width,
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      );
    }
  }
  await testInfo.attach("accessibility.json", {
    body: JSON.stringify(failures, null, 2),
    contentType: "application/json",
  });
  expect(failures).toEqual([]);
});
