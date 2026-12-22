import { expect, test, type Page } from '@playwright/test';

const CLUB = '/c/clube-do-jogo';
const BACK_TOLERANCE = 2;

const devices = {
  phone: { viewport: { width: 393, height: 851 }, deviceScaleFactor: 2.75, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1280, height: 800 } },
} as const;

type Frame = { path: string; y: number };
type Recorder = Window & { __frames: Frame[]; __waitFor: string | null };

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

async function room(page: Page, height = 2400) {
  await page.addStyleTag({ content: `main::after{content:"";display:block;height:${height}px}` });
}

async function open(page: Page, path: string, ready: string, filler = 2400) {
  await page.goto(path);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 45_000 });
  if (filler) await room(page, filler);
  await page.waitForTimeout(800);
}

async function openVoting(page: Page) {
  await open(page, `${CLUB}?aba=votacao`, 'main a[href^="/jogos/"]', 0);
  await page.getByRole('button', { name: 'Votar rápido' }).click();
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  await expect(deck).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(deck).toHaveCount(0);
  await page.waitForTimeout(400);
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  await page.waitForTimeout(250);
  return scrollY(page);
}

async function record(page: Page, selector: string | null = null) {
  await page.evaluate((wanted) => {
    const recorder = window as unknown as Recorder;
    recorder.__frames = [];
    recorder.__waitFor = wanted;
    const tick = () => {
      if (!recorder.__waitFor || document.querySelector(recorder.__waitFor))
        recorder.__frames.push({ path: window.location.pathname, y: Math.round(window.scrollY) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, selector);
}

async function framesOn(page: Page, path: string | RegExp) {
  const frames = await page.evaluate(() => (window as unknown as Recorder).__frames);
  return frames.filter((frame) => (typeof path === 'string' ? frame.path === path : path.test(frame.path))).map((frame) => frame.y);
}

async function press(page: Page, x: number, y: number) {
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function pressVisible(page: Page, selector: string) {
  const point = await page.evaluate((query) => {
    for (const element of document.querySelectorAll<HTMLElement>(query)) {
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (box.width && y > 80 && y < window.innerHeight - 110 && element.contains(document.elementFromPoint(x, y)))
        return { x, y, href: element.getAttribute('href') };
    }
    return null;
  }, selector);
  expect(point, `no visible ${selector}`).not.toBeNull();
  await press(page, point!.x, point!.y);
  return point!.href ?? '';
}

async function pushKeepsTop(page: Page, from: number, link: string) {
  const before = await scrollTo(page, from);
  await record(page);
  const href = await pressVisible(page, link);
  await page.waitForURL((url) => url.pathname === href.split(/[?#]/)[0]);
  await page.waitForTimeout(700);
  const frames = await framesOn(page, href.split(/[?#]/)[0]);
  expect(Math.max(...frames), `every painted frame of ${href} starts at the top`).toBe(0);
  return { before, href };
}

async function backReturns(page: Page, path: string, selector: string, before: number, how: 'browser' | 'app' = 'browser') {
  await record(page, selector);
  if (how === 'browser') await page.goBack();
  else await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.waitForURL((url) => url.pathname === path);
  await page.waitForTimeout(900);
  const frames = await framesOn(page, path);
  const off = frames.filter((y) => Math.abs(y - before) > BACK_TOLERANCE);
  expect(off, `every frame of ${path} after Back is at ${before}`).toEqual([]);
}

async function swipe(page: Page, direction: 1 | -1) {
  const client = await page.context().newCDPSession(page);
  const x = 196 - direction * 120;
  const y = 420;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 12; step += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + direction * step * 20, y }] });
    await page.waitForTimeout(16);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
}

const tabLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Navegação principal' }).locator('visible=true').getByRole('link', { name, exact: false }).first();

for (const [name, device] of Object.entries(devices)) {
  test.describe(name, () => {
    test.use(device);

    for (const from of [30, 60, 130, 420, 1200]) {
      test(`Buscar scrolled ${from} px opens a game at the top`, async ({ page }) => {
        await open(page, '/jogos', 'main a[href^="/jogos/"]', from > 900 ? 0 : 2400);
        await pushKeepsTop(page, Math.min(from, 900), 'main a[href^="/jogos/"]');
      });
    }

    for (const how of ['browser', 'app'] as const) {
      test(`Buscar, game and Back (${how})`, async ({ page }) => {
        await open(page, '/jogos', 'main a[href^="/jogos/"]', 0);
        const { before } = await pushKeepsTop(page, 500, 'main a[href^="/jogos/"]');
        await backReturns(page, '/jogos', 'main a[href="/jogos/gris"]', before, how);
      });
    }

    test('votação, game and Back', async ({ page }) => {
      await openVoting(page);
      const { before } = await pushKeepsTop(page, 480, 'main a[href^="/jogos/"]');
      await backReturns(page, CLUB, 'main a[href="/jogos/gris"]', before);
    });

    test('club, subpage and Back', async ({ page }) => {
      await open(page, CLUB, '#progresso', 0);
      const link = `main a[href^="${CLUB}/"]:not([href*="/conversa"])`;
      const place = await page.locator(link).last().evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
      const { before } = await pushKeepsTop(page, place - 400, link);
      await backReturns(page, CLUB, '#progresso', before);
    });

    test('the conversation opens at its end and keeps its place after Back', async ({ page }) => {
      await open(page, CLUB, '#progresso', 0);
      const link = page.locator(`main a[href="${CLUB}/conversa"], aside a[href="${CLUB}/conversa"]`).first();
      await link.click();
      await page.waitForURL(`**${CLUB}/conversa`);
      const toEnd = () => page.evaluate(() => Math.round(document.documentElement.scrollHeight - window.innerHeight - window.scrollY));
      await expect(page.locator('[id^="message-"]').first()).toBeAttached();
      await expect.poll(toEnd).toBeLessThanOrEqual(2);
      const { before } = await pushKeepsTop(page, 500, 'main a[href^="/perfil/"]');
      await backReturns(page, `${CLUB}/conversa`, '[id^="message-"]', before);
    });

    test('a page without a loading screen and with slow data starts at the top', async ({ page }) => {
      await open(page, '/jogos', 'main a[href^="/jogos/"]', 0);
      await page.route('**/*_rsc=*', async (route) => {
        await new Promise((done) => setTimeout(done, 900));
        await route.continue().catch(() => undefined);
      });
      await scrollTo(page, 500);
      await record(page);
      const href = await pressVisible(page, 'main a[href^="/jogos/"]');
      await page.waitForURL((url) => url.pathname === href, { timeout: 20_000 });
      await page.waitForTimeout(1500);
      expect(Math.max(...(await framesOn(page, href)))).toBe(0);
    });

    test('main sections keep their own position', async ({ page }) => {
      await open(page, '/jogos', 'main a[href^="/jogos/"]');
      const buscar = await scrollTo(page, 700);
      await record(page);
      await tabLink(page, 'Biblioteca').click();
      await page.waitForURL('**/biblioteca');
      await page.waitForTimeout(700);
      expect(Math.max(...(await framesOn(page, '/biblioteca'))), 'a section opened for the first time starts at the top').toBe(0);
      const biblioteca = await scrollTo(page, 260);

      await record(page, 'main a[href="/jogos/gris"]');
      await tabLink(page, 'Buscar').click();
      await page.waitForURL('**/jogos');
      await page.waitForTimeout(700);
      const back = await framesOn(page, '/jogos');
      expect(back.filter((y) => Math.abs(y - buscar) > BACK_TOLERANCE)).toEqual([]);

      await tabLink(page, 'Biblioteca').click();
      await page.waitForURL('**/biblioteca');
      await expect.poll(() => scrollY(page)).toBe(biblioteca);
    });

    test('a section entered again starts on its first tab; Back returns to the tab that was left', async ({ page }) => {
      await open(page, CLUB, '[role="tab"]');
      const tab = page.locator('main [role="tab"]');
      await tab.filter({ hasText: 'Membros' }).click();
      await expect(page).toHaveURL(/aba=membros/);
      const before = await scrollTo(page, 600);
      await tabLink(page, 'Buscar').click();
      await page.waitForURL('**/jogos');
      await page.getByRole('navigation', { name: 'Navegação principal' }).locator(`a[href="${CLUB}"]`).locator('visible=true').click();
      await page.waitForURL(`**${CLUB}`);
      await expect(page.locator('main [role="tab"][aria-selected="true"]')).toHaveText('Agora');
      expect(await scrollY(page)).toBe(0);
      await page.goBack();
      await page.waitForURL('**/jogos');
      await page.goBack();
      await page.waitForURL(/clube-do-jogo\?aba=membros/);
      await expect(page.locator('main [role="tab"][aria-selected="true"]')).toHaveText('Membros');
      await expect.poll(() => scrollY(page)).toBe(before);
    });

    test('the active section scrolls to the top, smoothly', async ({ page }) => {
      await open(page, '/jogos', 'main a[href^="/jogos/"]');
      await scrollTo(page, 900);
      await record(page);
      await tabLink(page, 'Buscar').click();
      await expect.poll(() => scrollY(page)).toBe(0);
      const steps = new Set(await framesOn(page, '/jogos'));
      expect(steps.size).toBeGreaterThan(3);
    });

    test('the active section, from a page inside it, returns to where the section was', async ({ page }) => {
      await open(page, '/jogos', 'main a[href^="/jogos/"]');
      const { before } = await pushKeepsTop(page, 500, 'main a[href^="/jogos/"]');
      await tabLink(page, 'Buscar').click();
      await page.waitForURL('**/jogos');
      await expect.poll(() => scrollY(page)).toBe(before);
    });

    test('view tabs do not move the page', async ({ page }) => {
      await open(page, '/goty-2026', '[role="tab"]', 0);
      const tabs = page.getByRole('tablist', { name: /GOTY|Seções|Visões/i }).first().getByRole('tab');
      const bar = () => tabs.first().evaluate((element) => Math.round(element.getBoundingClientRect().top));
      const natural = await bar();
      await scrollTo(page, Math.max(0, natural - 150));
      const before = { y: await scrollY(page), bar: await bar() };
      await record(page);
      await tabs.nth(1).click();
      await page.waitForTimeout(600);
      expect(new Set(await framesOn(page, '/goty-2026'))).toEqual(new Set([before.y]));
      expect(await bar()).toBe(before.bar);
      await tabs.first().click();
      await page.waitForTimeout(600);
      expect(await scrollY(page)).toBe(before.y);
    });

    if (name === 'phone')
      test('a tab reached by swiping starts at its beginning, with the bar under the header, both ways', async ({ page }) => {
        await open(page, '/goty-2026', '[role="tab"]');
        const bar = page.getByRole('tablist').first();
        const belowHeader = await page.evaluate(() => Math.round(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)));
        const barTop = () => bar.evaluate((element) => Math.round(element.getBoundingClientRect().top));
        await scrollTo(page, 1800);
        await swipe(page, -1);
        await expect(bar.getByRole('tab', { selected: true })).toHaveText(/Seu GOTY/);
        await expect.poll(barTop).toBe(belowHeader);
        await scrollTo(page, 1800);
        await swipe(page, 1);
        await expect(bar.getByRole('tab', { selected: true })).toHaveText(/Bolão/);
        await expect.poll(barTop).toBe(belowHeader);
      });

    test('a menu keeps the page where it is, also when its button is under the bars', async ({ page }) => {
      await openVoting(page);
      const trigger = page.locator('main button[aria-label^="Opções de "]').nth(6);
      const place = await trigger.evaluate((element) => element.getBoundingClientRect().bottom + window.scrollY - window.innerHeight);
      const before = await scrollTo(page, Math.round(place) + 8);
      await record(page);
      await trigger.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible();
      await page.waitForTimeout(300);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(new Set(await framesOn(page, CLUB))).toEqual(new Set([before]));
    });

    test('a sheet keeps the page where it is', async ({ page }) => {
      await open(page, '/jogos/hades', '.game-detail-page');
      const before = await scrollTo(page, 4);
      await record(page);
      await page.getByRole('button', { name: 'Já joguei', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(500);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(new Set(await framesOn(page, '/jogos/hades'))).toEqual(new Set([before]));
    });

    test('the image viewer keeps the page where it is', async ({ page }) => {
      await open(page, '/jogos/hades', '.game-detail-page');
      const image = page.getByRole('button', { name: 'Abrir imagem 1 da galeria' });
      const place = await image.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
      const before = await scrollTo(page, place - 300);
      await record(page);
      await image.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(500);
      await page.goBack();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(new Set(await framesOn(page, '/jogos/hades'))).toEqual(new Set([before]));
    });

    test('a link to a section of a page lands on it, below the header', async ({ page }) => {
      await page.addInitScript(() =>
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = 'main::after{content:"";display:block;height:2400px}';
          document.head.appendChild(style);
        }),
      );
      await page.goto(`${CLUB}/ciclos/2026-11#progresso`);
      const target = page.locator('#progresso');
      await expect(target).toBeVisible({ timeout: 45_000 });
      const top = () => target.evaluate((element) => Math.round(element.getBoundingClientRect().top));
      await expect.poll(top).toBeLessThan(200);
      await page.waitForTimeout(1200);
      const header = await page.evaluate(() => {
        const bar = document.querySelector('.shell-topbar');
        return bar ? Math.round(bar.getBoundingClientRect().bottom) : 0;
      });
      expect(await top()).toBeGreaterThanOrEqual(header);
      expect(await top()).toBeLessThan(200);
    });

    test('Back while the list is still loading returns to the same place', async ({ page }) => {
      await open(page, '/jogos', 'main a[href^="/jogos/"]', 0);
      const { before } = await pushKeepsTop(page, 480, 'main a[href^="/jogos/"]');
      await page.reload();
      await expect(page.locator('.game-detail-page')).toBeVisible({ timeout: 45_000 });
      await page.waitForTimeout(800);
      await backReturns(page, '/jogos', 'main a[href="/jogos/gris"]', before);
    });
  });
}
