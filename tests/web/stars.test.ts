import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

test.use({ trace: 'off' });

let script = '';

test.beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/stars.tsx', import.meta.url))],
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
  const html = `<!doctype html><style>
    .inline-grid{display:inline-grid} .inline-flex{display:inline-flex} .inline-block{display:inline-block} .relative{position:relative} .absolute{position:absolute} .inset-0{inset:0}
    .grid-cols-\\[minmax\\(0\\,1fr\\)\\]{grid-template-columns:minmax(0,1fr)} .col-start-1{grid-column-start:1} .row-start-1{grid-row-start:1} .justify-items-start{justify-items:start}
    .min-w-0{min-width:0} .max-w-full{max-width:100%} .shrink{flex-shrink:1} .shrink-0{flex-shrink:0} .overflow-hidden{overflow:hidden} .invisible{visibility:hidden}
    .gap-px{gap:1px} .size-3\\.5{width:14px;height:14px} .size-full{width:100%;height:100%}
  </style><div id="root"></div>`;
  await page.addInitScript(() => {
    localStorage.setItem('clube-do-jogo:view:last-scope', 'anonymous');
    localStorage.setItem('clube-do-jogo:view:anonymous:preferences:rating-scale-choice', '5');
  });
  await page.route('http://stars.test/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://stars.test/');
  await page.addScriptTag({ content: script });
});

const card = (page: Page) => page.getByTestId('card');
const number = (page: Page) => card(page).getByText('4,5');
const resize = (page: Page, width: number) => card(page).evaluate((element, px) => void (element.style.width = `${px}px`), width);

test('a rating shows its stars while they fit the card, and one star with the number when they do not', async ({ page }) => {
  await expect(number(page)).toBeHidden();
  await resize(page, 40);
  await expect(number(page)).toBeVisible();
  await resize(page, 200);
  await expect(number(page)).toBeHidden();
  await resize(page, 40);
  await expect(number(page)).toBeVisible();
  await page.getByRole('button', { name: 'Uma estrela' }).click();
  await expect(card(page).getByText('1', { exact: true })).toBeHidden();
});

test('a long list of ratings opens without a layout per rating', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'LayoutCount')!.value;
  await expect(card(page).getByRole('img')).toBeVisible();
  const before = await layouts();
  await page.getByRole('button', { name: 'Abrir a lista' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(400);
  expect((await layouts()) - before).toBeLessThan(40);
});
