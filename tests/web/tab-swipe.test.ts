import { expect, test, type Locator, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

test.use({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true });

let script = '';

test.beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/tab-swipe.tsx', import.meta.url))],
    tsconfig: fileURLToPath(new URL('../../apps/web/tsconfig.json', import.meta.url)),
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    logLevel: 'silent',
  });
  script = result.outputFiles[0].text;
});

test.beforeEach(async ({ page }) => {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
    <style>
      body{margin:0} main{min-height:1400px;touch-action:manipulation}
      [role=tabpanel]>*{display:block;box-sizing:border-box;width:100%;height:56px;margin-top:12px}
      [data-hs-scroller]{display:flex;overflow-x:auto;height:56px}
    </style><div id="root"></div>`);
  await page.addScriptTag({ content: script });
  await expect(selected(page)).toHaveText('dois');
});

const selected = (page: Page) => page.locator('[role="tab"][aria-selected="true"]');
const panel = (page: Page) => page.getByRole('tabpanel');
const layers = (page: Page) => page.locator('[role="menu"], [role="listbox"], [role="dialog"]');

async function drag(page: Page, target: Locator, dx: number, dy = 0) {
  const box = (await target.boundingBox())!;
  const x = Math.min(box.x + box.width / 2, 192) - dx / 2;
  const y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 10; step += 1) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
    });
    await page.waitForTimeout(16);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}

const controls: Record<string, (page: Page) => Locator> = {
  'a menu button': (page) => panel(page).getByTestId('menu'),
  'a popover button': (page) => panel(page).getByTestId('popover'),
  'a select': (page) => panel(page).getByRole('combobox'),
  'a button': (page) => panel(page).getByTestId('button'),
  'a link': (page) => panel(page).getByTestId('link'),
  'a card': (page) => panel(page).getByTestId('card'),
};

for (const [name, control] of Object.entries(controls))
  test(`a swipe that starts on ${name} changes the tab and never triggers it`, async ({ page }) => {
    await drag(page, control(page), -200);
    await expect(selected(page)).toHaveText('três');
    await drag(page, control(page), 200);
    await expect(selected(page)).toHaveText('dois');
    await expect(layers(page)).toHaveCount(0);
    await expect(page.getByTestId('clicks')).toHaveText('0');
  });

test('a click the browser still sends after a swipe is dropped, and the next tap works', async ({ page }) => {
  const button = panel(page).getByTestId('button');
  await page.evaluate(() =>
    document.addEventListener('touchend', () => setTimeout(() => document.querySelector<HTMLElement>('[role=tabpanel] [data-testid=button]')!.click()), {
      once: true,
    }),
  );
  await drag(page, button, -200);
  await expect(selected(page)).toHaveText('três');
  await expect(page.getByTestId('clicks')).toHaveText('0');
  await drag(page, button, 200);
  await button.tap();
  await expect(page.getByTestId('clicks')).toHaveText('1');
});

test('touch opens a menu on release, not on press', async ({ page }) => {
  const trigger = panel(page).getByTestId('menu');
  const box = (await trigger.boundingBox())!;
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 100, y: box.y + 20 }] });
  await page.waitForTimeout(100);
  await expect(layers(page)).toHaveCount(0);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('menu')).toBeVisible();
  await page.getByRole('menuitem').tap();
  await expect(layers(page)).toHaveCount(0);
  await expect(page.getByTestId('clicks')).toHaveText('1');
  await trigger.tap();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.touchscreen.tap(200, 800);
  await expect(layers(page)).toHaveCount(0);
});

test('the mouse still opens a menu on press and the keyboard on Enter', async ({ page }) => {
  await panel(page).getByTestId('menu').hover();
  await page.mouse.down();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(layers(page)).toHaveCount(0);
  await panel(page).getByTestId('menu').press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
});

test('a horizontal list keeps its own scroll', async ({ page }) => {
  await drag(page, panel(page).getByTestId('item-1'), -140);
  await expect(selected(page)).toHaveText('dois');
  expect(await panel(page).locator('[data-hs-scroller]').evaluate((list) => list.scrollLeft)).toBeGreaterThan(40);
  await expect(page.getByTestId('clicks')).toHaveText('0');
});

test('a vertical drag scrolls the page', async ({ page }) => {
  await drag(page, panel(page).getByTestId('menu'), 0, -60);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40);
  await expect(selected(page)).toHaveText('dois');
  await expect(layers(page)).toHaveCount(0);
});
