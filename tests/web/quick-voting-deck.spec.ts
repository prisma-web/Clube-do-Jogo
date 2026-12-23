import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

function deck(page: Page) {
  return page.getByRole('dialog', { name: 'Votação rápida' });
}

function cardTitle(page: Page) {
  return deck(page).getByRole('heading', { level: 3 });
}

async function currentTitle(page: Page) {
  await expect(cardTitle(page)).toBeVisible();
  return cardTitle(page).innerText();
}

const COVER_SHAPES: Record<string, readonly [number, number]> = {
  co4v2z: [460, 215],
  co3byy: [300, 300],
};

test.beforeEach(async ({ page }) => {
  await page.route('https://images.igdb.com/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!.replace(/\.\w+$/, '');
    const [width, height] = COVER_SHAPES[name] ?? [264, 352];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#456"/></svg>`,
    });
  });
});

async function openDeck(page: Page) {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await page.getByRole('button', { name: 'Votar rápido' }).click();
}

function opening(page: Page) {
  return page.locator('[data-quick-deck-opening]');
}

async function holdOpening(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { openingHeld: boolean };
    state.openingHeld = true;
    const frame = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const latest = new Map<number, number>();
    window.requestAnimationFrame = (callback) => {
      const step = (time: number) => {
        if (state.openingHeld && document.querySelector('[data-quick-deck-opening]')) return void latest.set(id, frame(step));
        latest.delete(id);
        callback(time);
      };
      const id = frame(step);
      latest.set(id, id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      cancel(latest.get(id) ?? id);
      latest.delete(id);
    };
  });
}

async function releaseOpening(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { openingHeld: boolean }).openingHeld = false;
  });
}

function topFace(page: Page) {
  return deck(page).locator('[data-deck-card="top"] .qc-face');
}

async function dragCard(page: Page, dx: number, dy: number) {
  const box = (await deck(page).locator('[data-deck-card="top"]').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) await page.mouse.move(x + (dx * step) / 10, y + (dy * step) / 10);
  await page.mouse.up();
}

test('a neutral answer stays answered when the tab regains focus', async ({ page }) => {
  await openDeck(page);
  const neutral = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(neutral);
  const second = await currentTitle(page);

  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(500);
  await expect(cardTitle(page)).toHaveText(second);
  await expect(cardTitle(page)).not.toHaveText(neutral);
});

test('"Não" waits for a reason: closing the reason sheet puts the card back, tapping a reason votes and moves on', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const counter = await position.innerText();

  await deck(page).getByRole('button', { name: 'Não' }).click();
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await expect(reason).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);
  await expect(position).toHaveText(counter);

  await deck(page).getByRole('button', { name: 'Não' }).click();
  await expect(reason).toBeVisible();
  await expect(reason.getByRole('button', { name: 'Enviar' })).toHaveCount(0);
  await reason.getByRole('button', { name: 'Longo demais para o ciclo' }).click();
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).not.toHaveText(first);
});

for (const key of ['Enter', 'Space']) {
  test(`${key} on a reason saves it`, async ({ page }) => {
    await openDeck(page);
    const first = await currentTitle(page);
    await deck(page).getByRole('button', { name: 'Não' }).click();
    const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
    await reason.getByRole('button', { name: 'Longo demais para o ciclo' }).focus();
    await page.keyboard.press(key);
    await expect(reason).toBeHidden();
    await expect(cardTitle(page)).not.toHaveText(first);
  });
}

test('"Outro" asks for text and votes only with its send button', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Não' }).click();
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await reason.getByRole('button', { name: 'Outro' }).click();
  const send = reason.getByRole('button', { name: 'Enviar' });
  await expect(send).toBeDisabled();
  await reason.getByLabel('Conte o motivo').fill('   ');
  await expect(send).toBeDisabled();
  await reason.getByLabel('Conte o motivo').fill('Cansei do gênero');
  await expect(reason).toBeVisible();
  await send.click();
  await expect(reason).toBeHidden();
  await expect(cardTitle(page)).not.toHaveText(first);
});

test('swiping left past the threshold asks for the reason before voting', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  await dragCard(page, -160, 0);
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await expect(reason).toBeVisible();
  await reason.getByRole('button', { name: 'Fechar' }).click();
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);
});

test('swiping down answers Neutro and swiping up puts the card back', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const counter = await position.innerText();

  await dragCard(page, 0, -180);
  await page.waitForTimeout(600);
  await expect(cardTitle(page)).toHaveText(first);
  await expect(position).toHaveText(counter);

  await dragCard(page, 0, 180);
  await expect(cardTitle(page)).not.toHaveText(first);
  await expect(position).not.toHaveText(counter);
  await expect(page.getByRole('dialog', { name: 'Por que você não jogaria?' })).toBeHidden();
});

test('the deck shows no helper text and a blocked "Jogaria" explains the limit instead of voting', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  await expect(deck(page)).not.toContainText('Arraste');
  await expect(deck(page)).not.toContainText('usados');
  const wouldPlay = deck(page).getByRole('button', { name: 'Jogaria' });
  await expect(wouldPlay).toHaveAttribute('aria-disabled', 'true');

  await wouldPlay.click({ force: true });
  await expect(page.getByText(/Limite de \d+ “Jogaria”/)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);

  await dragCard(page, 180, 0);
  await page.waitForTimeout(600);
  await expect(cardTitle(page)).toHaveText(first);
});

test('tapping the card opens the game, and Back returns to the same card, counter and scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDeck(page);
  await currentTitle(page);
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 420));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(200);
  const scrollY = await page.evaluate(() => Math.round(window.scrollY));
  await page.getByRole('button', { name: 'Votar rápido' }).evaluate((button: HTMLElement) => button.click());
  await currentTitle(page);
  const start = Number((await deck(page).getByLabel(/^Jogo \d+ de \d+$/).innerText()).split(' ')[0]);

  for (let answered = 0; answered < 2; answered++) {
    const shown = await currentTitle(page);
    await deck(page).getByRole('button', { name: 'Neutro' }).click();
    await expect(cardTitle(page)).not.toHaveText(shown);
  }
  const title = await currentTitle(page);
  const counter = await deck(page).getByLabel(/^Jogo \d+ de \d+$/).innerText();
  expect(counter.startsWith(`${start + 2} de`)).toBe(true);

  const box = (await deck(page).locator('[data-deck-card="top"]').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForURL(/\/jogos\//);

  await page.goBack();
  await expect(deck(page)).toBeVisible();
  expect(await opening(page).count()).toBe(0);
  await expect(cardTitle(page)).toHaveText(title);
  await expect(deck(page).getByLabel(/^Jogo \d+ de \d+$/)).toHaveText(counter);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(scrollY);
});

test('a drag that ends on the card does not open the game', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  await dragCard(page, 40, 10);
  await page.waitForTimeout(600);
  expect(new URL(page.url()).pathname).toBe('/c/clube-do-jogo');
  await expect(cardTitle(page)).toHaveText(first);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`at ${viewport.width}px the deck covers the viewport and nothing can clip the card`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openDeck(page);
    await currentTitle(page);
    const overlay = await deck(page).boundingBox();
    const layout = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    expect(overlay).toEqual({ x: 0, y: 0, ...layout });
    const clipping = await page.locator('[data-deck-card="top"]').evaluate(card => {
      const found: string[] = [];
      let fixed = false;
      for (let node = card.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        const name = `${node.tagName}.${node.className}`;
        if (fixed) {
          if (style.transform !== 'none' || style.filter !== 'none' || style.backdropFilter !== 'none' || style.contain !== 'none' || style.perspective !== 'none')
            found.push(`contains the overlay: ${name}`);
          continue;
        }
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible' || style.clipPath !== 'none' || style.contain !== 'none')
          found.push(`clips: ${name}`);
        if (style.position === 'fixed') fixed = true;
      }
      return fixed ? found : ['no fixed overlay'];
    });
    expect(clipping).toEqual([]);
  });
}

test('Escape closes the deck and gives focus back to the page', async ({ page }) => {
  await openDeck(page);
  await currentTitle(page);
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.getByRole('button', { name: 'Votar rápido' }).focus();
  await page.keyboard.press('Enter');
  await currentTitle(page);
  await expect(deck(page).getByRole('button', { name: 'Fechar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Votar rápido' })).toBeFocused();
});

test('the deck opened from the button records its request and the voted card in the URL, and closing clears it', async ({ page }) => {
  await openDeck(page);
  await currentTitle(page);
  await expect.poll(() => new URL(page.url()).searchParams.get('rapida')).not.toBeNull();

  const first = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(first);
  await expect.poll(() => new URL(page.url()).searchParams.get('rapida')).not.toBeNull();

  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao$/);
});

test('two quick answers vote two different cards', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const start = Number((await position.innerText()).split(' ')[0]);
  const neutral = deck(page).getByRole('button', { name: 'Neutro' });
  await neutral.click();
  await expect(cardTitle(page)).not.toHaveText(first);
  const second = await cardTitle(page).innerText();
  await neutral.click();
  await expect(position).toHaveText(new RegExp(`^${start + 2} de`));
  await expect(cardTitle(page)).not.toHaveText(first);
  await expect(cardTitle(page)).not.toHaveText(second);
});

async function deckChunk(page: Page) {
  await openDeck(page);
  await expect(deck(page)).toBeVisible();
  const url = await page.evaluate(async () => {
    const sources = Array.from(document.scripts, (script) => script.src).filter((src) => src.includes('/_next/static/chunks/'));
    for (const src of sources.reverse()) if ((await (await fetch(src)).text()).includes('data-quick-deck-opening')) return src;
    return null;
  });
  expect(url, 'the script that carries the deck').not.toBeNull();
  return url!;
}

test('a tap on "Votar rápido" made before the deck has loaded still opens it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const chunk = await deckChunk(page);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route(chunk, async (route) => {
    held = true;
    await released;
    await route.continue();
  });
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const button = page.getByRole('button', { name: 'Votar rápido' });
  await hydrated(button);
  await expect.poll(() => held).toBe(true);
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  release();
  await currentTitle(page);
});

test('leaving the voting tab before the deck appears cancels it, and coming back does not open it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDeck(page);
  await expect(deck(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();

  const members = page.getByRole('tab', { name: 'Membros' });
  await page.getByRole('button', { name: 'Votar rápido' }).evaluate((button: HTMLElement, tab) => {
    button.click();
    (tab as HTMLElement).click();
  }, await members.elementHandle());
  await expect(members).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Votar rápido' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Votação' }).click();
  await expect(page.getByRole('button', { name: 'Votar rápido', includeHidden: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(deck(page)).toBeHidden();
});

async function reachLastCard(page: Page) {
  await openDeck(page);
  await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const neutral = deck(page).getByRole('button', { name: 'Neutro' });
  for (;;) {
    const [current, total] = (await position.innerText()).split(' de ').map(Number);
    if (current === total) break;
    const shown = await cardTitle(page).innerText();
    await neutral.click();
    await expect(cardTitle(page)).not.toHaveText(shown);
  }
  return neutral;
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the last vote ends on the finished screen, ${reducedMotion === 'reduce' ? 'still' : 'with a finale that clears itself'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const neutral = await reachLastCard(page);
    await neutral.click();
    await expect(deck(page).getByText('Você votou em todos os jogos')).toBeVisible();
    const finale = page.locator('[data-quick-deck-finale]');
    await expect(finale).toHaveCount(reducedMotion === 'reduce' ? 0 : 1, { timeout: 1500 });
    await expect(finale).toHaveCount(0, { timeout: 6000 });
    await deck(page).getByRole('button', { name: 'Fechar' }).last().click();
    await expect(deck(page)).toBeHidden();
  });
}

test('closing while the last card flies away keeps the deck closed', async ({ page }) => {
  const neutral = await reachLastCard(page);
  await neutral.click();
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.waitForTimeout(800);
  await expect(deck(page)).toBeHidden();
});

test('arriving at the voting tab does not open the deck, and "Votar rápido" does', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await expect(page.getByRole('button', { name: 'Votar rápido' })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(deck(page)).toBeHidden();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Votar rápido' })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(deck(page)).toBeHidden();

  await page.getByRole('button', { name: 'Votar rápido' }).click();
  await currentTitle(page);
});

test('a closed deck stays closed when a vote is removed', async ({ page }) => {
  await openDeck(page);
  const first = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(first);
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();

  const myVotes = page.locator('[data-choice][aria-pressed="true"]');
  const before = await myVotes.count();
  expect(before).toBeGreaterThan(0);
  await myVotes.first().click();
  await expect(myVotes).toHaveCount(before - 1);
  await page.waitForTimeout(800);
  await expect(deck(page)).toBeHidden();
});

test('each card takes its layout from the shape of its cover', async ({ page }) => {
  await openDeck(page);
  await expect(cardTitle(page)).toHaveText('Cocoon');
  await expect(topFace(page)).toHaveAttribute('data-layout', 'bleed');
  await expect(topFace(page).locator('img.qc-art')).toHaveAttribute('src', /images\.igdb\.com\/.*co4v2z/);

  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).toHaveText('Celeste');
  await expect(topFace(page)).toHaveAttribute('data-layout', 'window');

  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).toHaveText('Tunic');
  await expect(topFace(page)).toHaveAttribute('data-layout', 'full');
  await expect(topFace(page).locator('img.qc-cover')).toHaveAttribute('src', /images\.igdb\.com\//);
  await expect(deck(page).locator('img[src*="ctfassets"]')).toHaveCount(0);
});

test('the card shows the hours alone, without labels', async ({ page }) => {
  await openDeck(page);
  await expect(cardTitle(page)).toHaveText('Cocoon');
  const card = deck(page).locator('[data-deck-card="top"]');
  await expect(card.locator('.qc-hours')).toHaveText('5 h');
  await expect(card.locator('.qc-gem')).toHaveText('2023');
  await expect(card).not.toContainText('Duração');
  await expect(card).not.toContainText(/\bano\b/i);
  await expect(card).not.toContainText('~');
});

test('the opening blocks the votes until it ends, and any key skips it', async ({ page }) => {
  await holdOpening(page);
  await openDeck(page);
  await expect(opening(page)).toBeVisible();
  await expect(page.locator('[inert] [data-choice="neutral"]')).toHaveCount(1);
  await expect(cardTitle(page)).toBeHidden();
  await page.keyboard.press('Shift');
  await expect(opening(page)).toHaveCount(0, { timeout: 500 });
  await expect(page.locator('[inert] [data-choice="neutral"]')).toHaveCount(0);
  const first = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click({ timeout: 1000 });
  await expect(cardTitle(page)).not.toHaveText(first);
});

test('a tap skips the opening without opening the game, and left alone it ends by itself', async ({ page }) => {
  await holdOpening(page);
  await openDeck(page);
  await expect(opening(page)).toBeVisible();
  const box = (await opening(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(opening(page)).toHaveCount(0, { timeout: 500 });
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname).toBe('/c/clube-do-jogo');

  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.getByRole('button', { name: 'Votar rápido' }).click();
  await expect(opening(page)).toBeVisible();
  await releaseOpening(page);
  await expect(opening(page)).toHaveCount(0, { timeout: 6000 });
  await currentTitle(page);
});

test('holding the button to the end opens the bigger opening, and a plain click the usual one', async ({ page }) => {
  await holdOpening(page);
  await openDeck(page);
  await expect(opening(page)).toBeVisible();
  await expect(page.locator('.qd-dark')).toHaveCount(0);
  await page.keyboard.press('a');
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();

  const box = (await page.getByRole('button', { name: 'Votar rápido' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  await expect(opening(page)).toBeVisible();
  await expect(page.locator('.qd-dark')).toHaveCount(1);
  await page.keyboard.press('a');
  await expect(opening(page)).toHaveCount(0, { timeout: 500 });
});

test('dragging the card shows the sign of the vote it would cast and lights that edge of the screen, and letting it go back hides both', async ({ page }) => {
  await holdOpening(page);
  await openDeck(page);
  await expect(opening(page)).toBeVisible();
  await page.keyboard.press('a');
  await expect(opening(page)).toHaveCount(0);
  const signs = page.locator('[data-deck-card="top"] .deck-tag');
  const visible = () => signs.evaluateAll((all) => all.filter((sign) => getComputedStyle(sign).visibility === 'visible').map((sign) => sign.getAttribute('data-sign')));
  const glowing = () => page.locator('.deck-glow i').evaluateAll((all) => all.filter((side) => Number(getComputedStyle(side).opacity) > 0.05).map((side) => side.getAttribute('data-sign')));
  const box = (await deck(page).locator('[data-deck-card="top"]').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  expect(await visible()).toEqual([]);
  expect(await glowing()).toEqual([]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [dx, dy, choice] of [[-80, 0, 'would_not_play'], [80, 0, 'would_play'], [0, 80, 'neutral']] as const) {
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await expect.poll(visible).toEqual([choice]);
    await expect.poll(glowing).toEqual([choice]);
  }
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(visible).toEqual([]);
  await expect.poll(glowing).toEqual([]);
});

test('with reduced motion the deck fades in without dealing or flipping cards', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    (window as unknown as { openings: number }).openings = 0;
    new MutationObserver(() => {
      if (document.querySelector('[data-quick-deck-opening]')) (window as unknown as { openings: number }).openings++;
    }).observe(document, { childList: true, subtree: true });
  });
  await openDeck(page);
  const first = await currentTitle(page);
  await expect(page.locator('[inert] [data-choice="neutral"]')).toHaveCount(0);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(first);
  expect(await page.evaluate(() => (window as unknown as { openings: number }).openings)).toBe(0);
});
