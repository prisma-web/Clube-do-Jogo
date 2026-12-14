import { expect, test, type Locator, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const ORIGIN = 'http://tabs.test';
const HEADER = 64;
const STILL_BEFORE_RELEASE_MS = 80;

const SHELL = `<!doctype html><html><head><meta name="viewport" content="width=device-width">
<style>
  html{scroll-padding-top:${HEADER}px}
  body{margin:0;font:16px sans-serif}
  .topbar{position:fixed;inset:0 0 auto 0;height:${HEADER}px;background:#ddd;z-index:20}
  main{position:relative;z-index:10;box-sizing:border-box;margin:0 auto;width:100%;max-width:64rem;padding:${HEADER + 12}px 16px 120px;touch-action:manipulation}
  @media (min-width:640px){main{padding-left:32px;padding-right:32px}}
  @media (min-width:900px){main{margin-left:calc(248px + 0.75rem);width:calc(100% - 248px - 0.75rem);max-width:none;padding-left:40px;padding-right:40px}}
  @media (min-width:1400px){main{padding-left:56px;padding-right:56px}}
  .page{margin:0 auto;width:100%;max-width:64rem}
  .bar{display:flex;width:100%;max-width:28rem;position:relative}
  .bar button{flex:1;height:40px}
  .bar>span{position:absolute;left:0;top:0;transform-origin:top left;pointer-events:none;background:#fff;box-shadow:0 1px 3px #0003}
  .bar button{position:relative;z-index:1;background:none;border:0}
  .panel{min-height:60vh}
  .controls>*{display:block;box-sizing:border-box;width:100%;height:56px;margin-top:12px}
  [data-hs-scroller]{display:flex;overflow-x:auto;height:56px}
</style></head><body><div class="topbar"></div><div id="root"></div><script src="/fixture.js"></script></body></html>`;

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

async function open(page: Page, path = '/c') {
  await page.route(`${ORIGIN}/**`, (route) =>
    new URL(route.request().url()).pathname === '/fixture.js'
      ? route.fulfill({ contentType: 'text/javascript', body: script })
      : route.fulfill({ contentType: 'text/html', body: SHELL }),
  );
  await page.goto(`${ORIGIN}${path}`);
  await expect(page.getByRole('tablist')).toBeVisible();
}

const selected = (page: Page) => page.locator('[role="tab"][aria-selected="true"]');
const panel = (page: Page) => page.getByRole('tabpanel');
const layers = (page: Page) => page.locator('[role="menu"], [role="listbox"], [role="dialog"]');
const tabParam = (page: Page) => new URL(page.url()).searchParams.get('aba');

async function expectTab(page: Page, name: 'um' | 'dois' | 'três') {
  await expect(selected(page)).toHaveText(name);
  await expect(panel(page).getByTestId(`content-${name}`)).toBeVisible();
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await expect.poll(() => tabParam(page)).toBe(name === 'dois' ? null : name);
}

async function alignment(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')!;
    const style = getComputedStyle(main);
    const box = main.getBoundingClientRect();
    const left = box.left + parseFloat(style.paddingLeft);
    const width = main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const shown = document.querySelector('[role="tabpanel"]')!.getBoundingClientRect();
    return { offset: shown.left - left, widthGap: shown.width - width, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
}

async function expectAligned(page: Page) {
  await expect
    .poll(async () => {
      const { offset, widthGap, overflow } = await alignment(page);
      return Math.abs(offset) <= 1 && Math.abs(widthGap) <= 1 && overflow <= 0;
    })
    .toBe(true);
}

async function expectIndicatorOnSelected(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bar = document.querySelector('[role="tablist"]')!;
        const pill = bar.querySelector(':scope > span')!.getBoundingClientRect();
        const tab = bar.querySelector('[aria-selected="true"]')!.getBoundingClientRect();
        return Math.max(Math.abs(pill.left - tab.left), Math.abs(pill.right - tab.right), Math.abs(pill.top - tab.top));
      }),
    )
    .toBeLessThanOrEqual(1);
}

async function drag(page: Page, target: Locator, dx: number, dy = 0, steps = 10, stillMs = 0) {
  const box = (await target.boundingBox())!;
  const width = page.viewportSize()!.width;
  const x = Math.min(Math.max(box.x + box.width / 2, 40 + Math.max(0, -dx)), width - 40 - Math.max(0, dx));
  const y = box.y + Math.min(box.height / 2, 20);
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= steps; step += 1) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / steps, y: y + (dy * step) / steps }],
    });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(stillMs);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}

for (const width of [360, 390, 1280]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 }, ...(width < 900 ? { isMobile: true, hasTouch: true } : {}) });

    test('every tab sits on the content box of main, with the pill under it', async ({ page }) => {
      await open(page);
      for (const name of ['dois', 'um', 'três', 'dois'] as const) {
        await page.getByRole('tab', { name }).click();
        await expectTab(page, name);
        await expectAligned(page);
        await expectIndicatorOnSelected(page);
      }
    });

    test('arrow keys, Home and End change the tab and the URL', async ({ page }) => {
      await open(page);
      await page.getByRole('tab', { name: 'dois' }).focus();
      await page.keyboard.press('ArrowRight');
      await expectTab(page, 'três');
      await expect(page.getByRole('tab', { name: 'três' })).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expectTab(page, 'um');
      await page.keyboard.press('End');
      await expectTab(page, 'três');
      await page.keyboard.press('ArrowLeft');
      await expectTab(page, 'dois');
      await expectAligned(page);
      await expectIndicatorOnSelected(page);
    });

    test('a deep link opens its tab, and Back from another page returns to the tab that was left', async ({ page }) => {
      await open(page, '/c?aba=um');
      await expectTab(page, 'um');
      await page.getByRole('tab', { name: 'três' }).click();
      await expectTab(page, 'três');
      await page.evaluate(() => (window as unknown as { openPage(href: string): void }).openPage('/outra'));
      await expect(page.getByRole('heading', { name: 'Outra página' })).toBeVisible();
      await page.goBack();
      await expectTab(page, 'três');
      await expectAligned(page);
      await expectIndicatorOnSelected(page);
      await page.goForward();
      await expect(page.getByRole('heading', { name: 'Outra página' })).toBeVisible();
      await page.goBack();
      await expectTab(page, 'três');
    });

    test('a new tab starts at its top, and a short one leaves no blank space', async ({ page }) => {
      await open(page, '/c?aba=um');
      const choose = (name: string) =>
        page.evaluate((wanted) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === wanted)!.click(), name);
      const layout = () =>
        page.evaluate(() => {
          const main = document.querySelector('main')!;
          const root = document.documentElement;
          const barTop = document.querySelector('[role="tablist"]')!.getBoundingClientRect().top;
          const start = barTop + window.scrollY - parseFloat(getComputedStyle(root).scrollPaddingTop);
          return {
            barTop: Math.round(barTop),
            offStart: Math.round(window.scrollY - Math.min(start, root.scrollHeight - window.innerHeight)),
            spare: Math.round(root.scrollHeight - Math.max(window.innerHeight, main.getBoundingClientRect().bottom + window.scrollY)),
            inlineHeights: [...document.querySelectorAll<HTMLElement>('main *')].filter((el) => el.style.minHeight).length,
          };
        });

      await page.evaluate(() => window.scrollTo({ top: 1800, behavior: 'instant' }));
      await page.waitForTimeout(100);
      await choose('três');
      await expectTab(page, 'três');
      expect(await layout()).toMatchObject({ barTop: HEADER, offStart: 0, spare: 0, inlineHeights: 0 });

      await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
      await page.waitForTimeout(100);
      await choose('dois');
      await expectTab(page, 'dois');
      expect(await layout()).toMatchObject({ offStart: 0, spare: 0, inlineHeights: 0 });
      await expectAligned(page);

      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(100);
      await choose('um');
      await expectTab(page, 'um');
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a swipe changes the tab and the URL, and the pill follows', async ({ page }) => {
    await open(page);
    await drag(page, panel(page).getByTestId('content-dois'), -200);
    await expectTab(page, 'três');
    await expectAligned(page);
    await expectIndicatorOnSelected(page);
    await drag(page, panel(page).getByTestId('content-três'), -200);
    await expectTab(page, 'três');
    await expectAligned(page);
    await drag(page, panel(page).getByTestId('content-três'), 200);
    await expectTab(page, 'dois');
    await drag(page, panel(page).getByTestId('content-dois'), 200);
    await expectTab(page, 'um');
    await expectAligned(page);
    await expectIndicatorOnSelected(page);
  });

  test('a short slow drag springs back to the same tab', async ({ page }) => {
    await open(page);
    await drag(page, panel(page).getByTestId('content-dois'), -40, 0, 30);
    await expectTab(page, 'dois');
    await expectAligned(page);
    await expect.poll(() => panel(page).evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });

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
      await open(page);
      await drag(page, control(page), -200);
      await expectTab(page, 'três');
      await drag(page, control(page), 200);
      await expectTab(page, 'dois');
      await expect(layers(page)).toHaveCount(0);
      await expect(page.getByTestId('clicks')).toHaveText('0');
    });

  test('a click the browser still sends after a swipe is dropped, and the next tap works', async ({ page }) => {
    await open(page);
    await page.evaluate(() =>
      document.addEventListener('touchend', () => setTimeout(() => document.querySelector<HTMLElement>('[role=tabpanel] [data-testid=button]')!.click()), {
        once: true,
      }),
    );
    await drag(page, panel(page).getByTestId('button'), -200);
    await expectTab(page, 'três');
    await expect(page.getByTestId('clicks')).toHaveText('0');
    await drag(page, panel(page).getByTestId('button'), 200, 0, 10, STILL_BEFORE_RELEASE_MS);
    await panel(page).getByTestId('button').tap();
    await expect(page.getByTestId('clicks')).toHaveText('1');
  });

  test('touch opens a menu on release, not on press', async ({ page }) => {
    await open(page);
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
  });

  test('a horizontal list keeps its own scroll', async ({ page }) => {
    await open(page);
    await drag(page, panel(page).getByTestId('item-1'), -140);
    await expectTab(page, 'dois');
    expect(await panel(page).locator('[data-hs-scroller]').evaluate((list) => list.scrollLeft)).toBeGreaterThan(40);
    await expect(page.getByTestId('clicks')).toHaveText('0');
  });

  test('a vertical drag scrolls the page and keeps the tab', async ({ page }) => {
    await open(page, '/c?aba=um');
    await drag(page, panel(page).getByTestId('menu'), 0, -80);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40);
    await expectTab(page, 'um');
    await expect(layers(page)).toHaveCount(0);
  });
});

test('the mouse opens a menu on press and the keyboard on Enter', async ({ page }) => {
  await open(page);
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
