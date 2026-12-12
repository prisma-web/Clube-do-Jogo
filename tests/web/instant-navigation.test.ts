import { expect, test, type Page, type Request } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

type NextWindow = { next: { router: { prefetch(href: string): void; push(href: string): void } } };

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

const isRsc = (request: Request, pathname: string) =>
  new URL(request.url()).pathname === pathname && request.headers()['rsc'] === '1';
const isPrefetch = (request: Request) => request.headers()['next-router-prefetch'] !== undefined;

async function prefetch(page: Page, href: string) {
  const done = page.waitForResponse((response) => isRsc(response.request(), href) && isPrefetch(response.request()), { timeout: 10_000 });
  await page.evaluate((target) => (window as unknown as NextWindow).next.router.prefetch(target), href);
  await done.catch(() => null);
  await page.waitForTimeout(300);
}

async function holdNavigation(page: Page, href: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(
    (url) => url.pathname === href,
    async (route) => {
      const request = route.request();
      if (!isRsc(request, href) || isPrefetch(request)) return route.fallback();
      held += 1;
      await released;
      await route.fallback();
    },
  );
  return {
    held: () => held,
    release: async () => {
      release();
      await page.unroute((url) => url.pathname === href);
    },
  };
}

async function navigate(page: Page, href: string) {
  await page.evaluate((target) => (window as unknown as NextWindow).next.router.push(target), href);
}

async function openClub(page: Page) {
  await page.goto('/c/clube-do-jogo');
  await closeQuickVoting(page);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible({ timeout: 30_000 });
}

const visibleSkeletons = (page: Page) =>
  page.locator('[aria-busy="true"]').evaluateAll((nodes) => nodes.filter((node) => (node as HTMLElement).offsetParent !== null).length);

const destinations = [
  { name: 'a club page', href: '/c/clube-do-jogo/encontros', ready: (page: Page) => page.getByRole('button', { name: /^(Novo|Propor)$/ }) },
  { name: 'a server page', href: '/atividade', ready: (page: Page) => page.getByRole('heading', { name: 'Notificações' }) },
];

for (const destination of destinations) {
  test(`${destination.name} shows its skeleton at the tap, mounts once when the server answers, and paints final on a revisit`, async ({ page }) => {
    await openClub(page);
    await prefetch(page, destination.href);
    const hold = await holdNavigation(page, destination.href);

    await navigate(page, destination.href);
    await expect(page).toHaveURL(new RegExp(`${destination.href}$`));
    await expect(page.getByRole('heading', { name: 'Hades' })).toHaveCount(0);
    await expect.poll(() => visibleSkeletons(page)).toBeGreaterThan(0);
    expect(hold.held()).toBe(1);
    await hold.release();
    await expect(destination.ready(page)).toBeVisible();
    await expect.poll(() => visibleSkeletons(page)).toBe(0);

    await navigate(page, '/c/clube-do-jogo');
    await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
    await closeQuickVoting(page);

    const again = await holdNavigation(page, destination.href);
    await navigate(page, destination.href);
    await expect(page).toHaveURL(new RegExp(`${destination.href}$`));
    await expect(destination.ready(page)).toBeVisible();
    expect(await visibleSkeletons(page)).toBe(0);
    expect(again.held()).toBe(0);
    await again.release();
  });
}

test('a game page opens at the tap with its own skeleton or its cached data', async ({ page }) => {
  await openClub(page);
  const href = await page.locator('main a[href^="/jogos/"]').first().getAttribute('href');
  expect(href).toMatch(/^\/jogos\/[^/?#]+$/);
  await prefetch(page, href!);
  const hold = await holdNavigation(page, href!);

  await navigate(page, href!);
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByRole('tablist', { name: 'Seções do clube' })).toHaveCount(0);
  await expect(page.getByLabel('Carregando o jogo').or(page.locator('main h1').first())).toBeVisible();
  expect(hold.held()).toBe(1);
  await hold.release();
});
