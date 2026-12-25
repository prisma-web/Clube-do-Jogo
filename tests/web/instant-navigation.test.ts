import { expect, test, type Page, type Request } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

const skipBackgroundRevalidation = (page: Page) => page.route('**/api/product-update', (route) => route.continue());
test.beforeEach(({ page }) => skipBackgroundRevalidation(page));

type NextWindow = { next: { router: { prefetch(href: string): void; push(href: string): void } } };

const isRsc = (request: Request, pathname: string) =>
  new URL(request.url()).pathname === pathname && request.headers()['rsc'] === '1';
const isPrefetch = (request: Request) => request.headers()['next-router-prefetch'] !== undefined;

async function prefetch(page: Page, href: string) {
  const asked = page.waitForRequest((request) => isRsc(request, href) && isPrefetch(request), { timeout: 2_000 }).catch(() => null);
  await page.evaluate((target) => (window as unknown as NextWindow).next.router.prefetch(target), href);
  await (await asked)?.response();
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
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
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
  await expect(page.getByLabel('Carregando o jogo').or(page.locator('main h1')).filter({ visible: true }).first()).toBeVisible();
  expect(hold.held()).toBe(1);
  await hold.release();
});

function watchPrefetches(page: Page) {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (isPrefetch(request)) asked.push(new URL(request.url()).pathname);
  });
  return asked;
}

const gameCards = (page: Page) => page.locator('main a[href^="/jogos/"]');
const shownGames = (page: Page) =>
  gameCards(page).evaluateAll((links) =>
    links
      .filter((link) => {
        const box = link.getBoundingClientRect();
        const width = Math.min(box.right, innerWidth) - Math.max(box.left, 0);
        const height = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
        return width > 0 && height > 0 && width * height >= box.width * box.height * 0.5;
      })
      .map((link) => link.getAttribute('href')!),
  );

async function openSearch(page: Page) {
  await page.goto('/jogos?em=jogos');
  await expect(gameCards(page).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

test('opening a page prepares the games on screen and never the page itself or what is below', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const asked = watchPrefetches(page);
  await openSearch(page);
  const shown = await shownGames(page);
  const hrefs = await gameCards(page).evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
  const below = hrefs.filter((href) => !shown.includes(href));
  expect(shown.length).toBeGreaterThan(0);
  expect(below.length).toBeGreaterThan(0);
  for (const href of shown) await expect.poll(() => asked).toContain(href);
  expect(asked).not.toContain('/jogos');
  expect(asked.filter((path) => below.includes(path))).toEqual([]);

  await expect(async () => {
    await gameCards(page).last().scrollIntoViewIfNeeded();
    expect(asked).toContain(hrefs.at(-1)!);
  }).toPass({ timeout: 15_000 });
});

async function scrollPastGames(page: Page) {
  return page.evaluate(async () => {
    const nearlySettled = 280;
    const enteredAt = new Map<Element, number>();
    const passedBy = new Set<string>();
    const settled = new Set<string>();
    let scrolledAt = performance.now();
    document.addEventListener('scroll', () => (scrolledAt = performance.now()), { capture: true, passive: true });
    const sight = new IntersectionObserver((entries) => {
      const now = performance.now();
      for (const { target, intersectionRatio } of entries) {
        const href = target.getAttribute('href')!;
        const entered = enteredAt.get(target);
        if (intersectionRatio >= 0.5) {
          if (now - scrolledAt >= nearlySettled) settled.add(href);
          if (entered === undefined) enteredAt.set(target, now);
        } else if (entered !== undefined) {
          (now - entered < nearlySettled ? passedBy : settled).add(href);
          enteredAt.delete(target);
        }
      }
    }, { threshold: 0.5 });
    for (const link of document.querySelectorAll('main a[href^="/jogos/"]')) sight.observe(link);
    let steppedAt = performance.now();
    let distance = 120;
    while (scrollY + innerHeight < document.documentElement.scrollHeight - 1) {
      scrollBy(0, distance);
      await new Promise((resolve) => setTimeout(resolve, 30));
      const elapsed = performance.now() - steppedAt;
      steppedAt += elapsed;
      distance = Math.min(innerHeight, Math.max(120, elapsed * 4));
    }
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    sight.disconnect();
    for (const link of enteredAt.keys()) settled.add(link.getAttribute('href')!);
    return [...passedBy].filter((href) => !settled.has(href));
  });
}

test('games that only pass by during a scroll are not prepared', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  let asked: string[] = [];
  let skipped: string[] = [];
  await expect(async () => {
    await openSearch(page);
    await page.evaluate(() => scrollTo(0, 0));
    const preparedAtOpen = await shownGames(page);
    asked = watchPrefetches(page);
    skipped = (await scrollPastGames(page)).filter((href) => !preparedAtOpen.includes(href));
    expect(skipped.length, 'the scroll was fast enough to pass by some games').toBeGreaterThan(0);
  }).toPass({ timeout: 45_000 });
  await page.waitForTimeout(600);
  expect(asked.filter((path) => skipped.includes(path))).toEqual([]);
});

test('with data saving on, a game is prepared only when it is touched', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  const asked = watchPrefetches(page);
  await openSearch(page);
  await page.waitForTimeout(500);
  expect(asked.filter((path) => path.startsWith('/jogos/'))).toEqual([]);

  const card = gameCards(page).first();
  await card.dispatchEvent('pointerdown');
  await expect.poll(() => asked).toContain((await card.getAttribute('href'))!);
});

type Frame = { t: number; path: string; skeletons: number; text: number; title: boolean };
type Probe = { frames: Frame[]; shifts: { t: number; value: number }[]; click: number };
type ProbeWindow = Window & { __probe: Probe };

async function startProbe(page: Page, title: string) {
  await page.evaluate((expected) => {
    const probe: Probe = { frames: [], shifts: [], click: 0 };
    (window as unknown as ProbeWindow).__probe = probe;
    document.addEventListener('click', () => (probe.click = performance.now()), { capture: true, once: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (probe.click) probe.shifts.push({ t: entry.startTime - probe.click, value: (entry as PerformanceEntry & { value: number }).value });
    }).observe({ type: 'layout-shift' });
    const visible = (node: Element) => node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && Number(getComputedStyle(node).opacity) > 0.05;
    const loop = () => {
      const main = document.querySelector('main') ?? document.body;
      probe.frames.push({
        t: performance.now(),
        path: location.pathname,
        skeletons: [...document.querySelectorAll('.ui-skeleton')].filter(visible).length,
        text: main.innerText.trim().length,
        title: [...document.querySelectorAll('h1')].some((node) => node.textContent?.trim() === expected && node.checkVisibility({ visibilityProperty: true })),
      });
      if (!probe.click || performance.now() - probe.click < 3_000) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, title);
}

async function readProbe(page: Page) {
  await page.waitForTimeout(3_200);
  const { frames, shifts, click } = await page.evaluate(() => (window as unknown as ProbeWindow).__probe);
  return { frames: frames.filter((frame) => frame.t >= click).map((frame) => ({ ...frame, t: frame.t - click })), shifts };
}

async function delayNavigation(page: Page, href: string, ms: number) {
  await page.route(
    (url) => url.pathname === href,
    async (route) => {
      const request = route.request();
      if (!isRsc(request, href) || isPrefetch(request)) return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.fallback();
    },
  );
}

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 2e6, uploadThroughput: 1e5 });
}

function assertSmooth({ frames, shifts }: Awaited<ReturnType<typeof readProbe>>, href: string) {
  const arrived = frames.find((frame) => frame.path === href);
  expect(arrived, 'the address changed').toBeTruthy();
  expect(arrived!.t).toBeLessThan(120);
  const shift = shifts.filter((entry) => entry.t > arrived!.t + 50).reduce((sum, entry) => sum + entry.value, 0);
  let since: number | null = null;
  for (const frame of frames) {
    if (frame.skeletons && since === null) since = frame.t;
    if (!frame.skeletons && since !== null) {
      expect(frame.t - since, 'a skeleton stays at least 300 ms').toBeGreaterThan(280);
      expect(frame.title || frame.text > 0, 'no blank frame after the skeleton').toBe(true);
      since = null;
    }
  }
  expect(since, 'the skeleton leaves').toBeNull();
  expect(shift, 'cumulative layout shift').toBeLessThan(0.02);
}

for (const delay of [60, 550, 1_300]) {
  test(`a tapped game card opens at once and settles cleanly after ${delay} ms`, async ({ page }) => {
    await openClub(page);
    await page.goto('/jogos?em=jogos');
    const card = page.locator('main li a[href^="/jogos/"]:has(span)').first();
    await expect(card).toBeVisible();
    const href = (await card.getAttribute('href'))!;
    const title = (await card.locator('span.text-footnote, span.text-subhead').first().innerText()).trim();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await delayNavigation(page, href, delay);
    await throttle(page);
    await startProbe(page, title);
    await card.click();
    const probe = await readProbe(page);
    assertSmooth(probe, href);
    const shown = probe.frames.find((frame) => frame.title);
    expect(shown?.t, 'the tapped title is on the first frame').toBeLessThan(150);
  });

  test(`a tapped person opens at once and settles cleanly after ${delay} ms`, async ({ page }) => {
    await openClub(page);
    await page.goto('/c/clube-do-jogo?aba=membros');
    const person = page.locator('main a[href^="/perfil/"]').filter({ hasText: /\S/ }).first();
    await expect(person).toBeVisible();
    const href = (await person.getAttribute('href'))!;
    const name = (await person.innerText()).trim().split('\n')[0].replace(' (você)', '').trim();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await delayNavigation(page, href, delay);
    await throttle(page);
    await startProbe(page, name);
    await person.click();
    const probe = await readProbe(page);
    assertSmooth(probe, href);
    const shown = probe.frames.find((frame) => frame.title);
    expect(shown?.t, 'the tapped name is on the first frame').toBeLessThan(150);
  });
}
