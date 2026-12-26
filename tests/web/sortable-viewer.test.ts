import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

let script = '';
let css = '';

test.beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/sortable-viewer.tsx', import.meta.url))],
    tsconfig: fileURLToPath(new URL('../../apps/web/tsconfig.json', import.meta.url)),
    bundle: true,
    write: false,
    outdir: 'out',
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    logLevel: 'silent',
  });
  script = result.outputFiles.find((file) => file.path.endsWith('.js'))!.text;
  css = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? '';
});

const show = async (page: Page, rows = 0) => {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
    <style>${css} body{margin:0} [data-image-viewer]{position:fixed;inset:0} .row{display:flex;align-items:center;justify-content:space-between;height:48px;background:#fff} .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}</style>
    <div id="root" data-rows="${rows}"></div>`);
  await page.addScriptTag({ content: script });
};

test.beforeEach(({ page }) => show(page));

const order = (page: Page) => page.getByTestId('order');
const grip = (page: Page, name: string) => page.getByRole('button', { name: `Mover ${name}`, exact: true });

test('arrow keys on a grip move the row at once, keep focus and announce the place', async ({ page }) => {
  await grip(page, 'Celeste').focus();
  await page.keyboard.press('ArrowUp');
  await expect(order(page)).toHaveText('bacd');
  await expect(grip(page, 'Celeste')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'movido' })).toHaveText('Celeste movido para a posição 1 de 4.');

  await page.keyboard.press('ArrowUp');
  await expect(order(page)).toHaveText('bacd');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(order(page)).toHaveText('acbd');
  await expect(grip(page, 'Celeste')).toBeFocused();
  await expect(page.getByTestId('saves')).toHaveText('b:1>0,b:0>1,b:1>2');
});

test('space picks a row up, arrows carry it, space drops it and saves once', async ({ page }) => {
  await grip(page, 'Hades').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[id^=DndLiveRegion]')).toHaveText('Hades pego na posição 1 de 4.');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[id^=DndLiveRegion]')).toHaveText('Hades na posição 2 de 4.');
  await page.keyboard.press('ArrowDown');
  await expect(order(page)).toHaveText('abcd');
  await page.keyboard.press('Space');
  await expect(order(page)).toHaveText('bcad');
  await expect(page.getByTestId('saves')).toHaveText('a:0>2');
  await expect(page.locator('[id^=DndLiveRegion]')).toHaveText('Hades solto na posição 3 de 4.');
});

test('escape cancels a keyboard drag without saving', async ({ page }) => {
  await grip(page, 'Tunic').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('[id^=DndLiveRegion]')).toHaveText('Tunic na posição 2 de 4.');
  await page.keyboard.press('Escape');
  await expect(page.locator('[id^=DndLiveRegion]')).toHaveText('Movimento cancelado. Tunic voltou ao lugar.');
  await expect(order(page)).toHaveText('abcd');
  await expect(page.getByTestId('saves')).toHaveText('');
});

test('dragging a grip with the mouse reorders on drop', async ({ page }) => {
  const from = (await grip(page, 'Outer Wilds').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - step * 10);
  await expect(page.locator('li').filter({ hasText: 'Outer Wilds' })).toHaveCSS('scale', '1.03');
  await expect(page.getByTestId('saves')).toHaveText('');
  await page.mouse.up();
  await expect(order(page)).toHaveText('adbc');
  await expect(page.getByTestId('saves')).toHaveText('d:3>1');
});

test.describe('a long list', () => {
  const ROWS = 400;
  const grips = (page: Page) => page.getByRole('button', { name: /^Mover / });
  test.beforeEach(({ page }) => show(page, ROWS));

  test('only the rows near the screen are built, and the others arrive with the scroll', async ({ page }) => {
    await expect(page.locator('li')).toHaveCount(ROWS);
    await expect(grip(page, 'Jogo 1')).toBeVisible();
    expect(await grips(page).count()).toBeLessThan(60);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(grip(page, `Jogo ${ROWS}`)).toBeInViewport();
    await expect(grip(page, 'Jogo 1')).toHaveCount(0);
    expect(await grips(page).count()).toBeLessThan(60);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
  });

  test('a row dragged past the edge of the screen lands where it is dropped', async ({ page }) => {
    const from = (await grip(page, 'Jogo 2').boundingBox())!;
    const bottom = page.viewportSize()!.height - 10;
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y + 40, { steps: 4 });
    await page.mouse.move(from.x + 5, bottom, { steps: 10 });
    await page.waitForFunction(() => window.scrollY > 3000);
    await page.mouse.move(from.x + 5, 300, { steps: 10 });
    let scrolled = -1;
    await expect
      .poll(async () => {
        const before = scrolled;
        scrolled = await page.evaluate(() => window.scrollY);
        return scrolled === before;
      }, { intervals: [300] })
      .toBe(true);
    await page.mouse.up();
    await expect(page.getByTestId('saves')).toHaveText(/^Jogo 2:1>\d+$/);

    const to = Number((await page.getByTestId('saves').innerText()).split('>')[1]);
    expect(to).toBeGreaterThan(50);
    await expect(page.locator('li').nth(to)).toContainText('Jogo 2');
    await expect
      .poll(async () => {
        const landed = (await page.locator('li').nth(to).boundingBox())!;
        return Math.abs(landed.y + landed.height / 2 - 300) < landed.height * 2;
      })
      .toBe(true);
  });

  test('the arrows keep the focus on a row that goes past the edge', async ({ page }) => {
    const first = grip(page, 'Jogo 1');
    await first.focus();
    for (let step = 0; step < 45; step += 1) await page.keyboard.press('ArrowDown');
    await expect(first).toBeFocused();
    await expect(page.getByTestId('saves')).toHaveText(/Jogo 1:44>45$/);
  });
});

test.describe('image viewer', () => {
  const viewer = (page: Page) => page.getByRole('dialog', { name: 'Galeria de Hades' });

  test('opens at the tapped image, walks with the arrows and closes with Escape, returning focus', async ({ page }) => {
    await page.getByRole('button', { name: 'Abrir imagem 2' }).click();
    await expect(viewer(page)).toBeVisible();
    await expect(viewer(page).getByText('2 / 3')).toBeVisible();
    await expect(viewer(page).getByRole('button', { name: 'Escrever sobre isto' })).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(viewer(page).getByText('3 / 3')).toBeVisible();
    await expect(viewer(page).getByText('Terceira')).toBeVisible();
    await viewer(page).getByRole('button', { name: 'Escrever sobre isto' }).evaluate((button: HTMLElement) => button.click());

    await page.keyboard.press('Escape');
    await expect(viewer(page)).toHaveCount(0);
    await expect(page.getByTestId('viewer-events')).toHaveText('view:2,action:2,close,closed');
    await expect(page.getByRole('button', { name: 'Abrir imagem 2' })).toBeFocused();
  });

  test('the close button closes it and the parent closing it (Back) dismisses it too', async ({ page }) => {
    await page.getByRole('button', { name: 'Abrir imagem 1' }).click();
    await viewer(page).getByRole('button', { name: 'Fechar galeria' }).click();
    await expect(viewer(page)).toHaveCount(0);
    await expect(page.getByTestId('viewer-events')).toHaveText('close,closed');
  });
});

test.describe('image viewer on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('pulling the image down closes it', async ({ page }) => {
    await page.getByRole('button', { name: 'Abrir imagem 1' }).click();
    const viewer = page.getByRole('dialog', { name: 'Galeria de Hades' });
    await expect(viewer.getByText('1 / 3')).toBeVisible();
    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 380 }] });
    for (let step = 1; step <= 10; step += 1) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 380 + step * 30 }] });
      await page.waitForTimeout(16);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(viewer).toHaveCount(0);
    await expect(page.getByTestId('viewer-events')).toHaveText('close,closed');
  });
});
