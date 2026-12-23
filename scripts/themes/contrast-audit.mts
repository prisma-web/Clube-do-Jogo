import { writeFileSync } from 'node:fs';
import { chromium, type BrowserContext, type Page } from 'playwright';
import sharp from 'sharp';
import {
  CONTRAST_BODY_TEXT,
  CONTRAST_LARGE_TEXT,
  compositeOver,
  relativeLuminance,
  type Rgba,
} from '../../packages/domain/src/contrast';
import { themes } from '../../packages/domain/src/themes';

interface Sample {
  kind: 'texto' | 'ícone' | 'placeholder';
  text: string;
  where: string;
  color: Rgba;
  large: boolean;
  disabled: boolean;
  rect: { x: number; y: number; width: number; height: number };
}

interface Finding extends Omit<Sample, 'rect' | 'color' | 'kind'> {
  kind: Sample['kind'] | 'cartão';
  theme: string;
  page: string;
  ratio: number;
  minimum: number;
  foreground: string;
  background: string;
}

interface Visit {
  name: string;
  path: string;
  open?: string;
  follow?: string;
}

function option(name: string, fallback: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const base = option('url', 'http://127.0.0.1:3103');
const club = option('club', 'catalogo-local');
const outFile = option('out', '');
const shotsDir = option('shots', '');
const account = { email: process.env.AUDIT_EMAIL || '', password: process.env.AUDIT_PASSWORD || '' };
const wantedThemes = option('themes', themes.map((theme) => theme.id).join(',')).split(',');
const wantedPages = option('pages', '');
const viewport = { width: Number(option('width', '393')), height: Number(option('height', '851')) };
const screens = Number(option('screens', '3'));

const visits: Visit[] = [
  { name: 'atividade', path: '/atividade' },
  { name: 'menu', path: `/c/${club}?aba=votacao`, open: '[aria-label^="Opções de"]' },
  { name: 'clube', path: `/c/${club}` },
  { name: 'jogo-do-mes', path: `/c/${club}/jogo-do-mes` },
  { name: 'membros', path: `/c/${club}?aba=membros` },
  { name: 'estante', path: `/c/${club}?aba=estante` },
  { name: 'votacao', path: `/c/${club}?aba=votacao` },
  { name: 'folha', path: `/c/${club}?aba=votacao`, open: '[aria-label$="Ver quem votou"]' },
  { name: 'conversa', path: `/c/${club}/conversa` },
  { name: 'encontros', path: `/c/${club}/encontros` },
  { name: 'explorar', path: '/jogos' },
  { name: 'filtros', path: '/jogos', open: '[aria-label="Filtros e exibição"]' },
  { name: 'diario', path: '/diario' },
  { name: 'perfil', path: '/perfil' },
  { name: 'conta', path: '/conta' },
  { name: 'jogo', path: '/perfil', follow: 'main a[href*="/jogos/"]' },
].filter((visit) => !wantedPages || wantedPages.split(',').includes(visit.name));

const CARD_SEPARATION = 1.1;
const readingRpcs = new Set([
  'can_read_library', 'club_capabilities', 'club_ranking', 'club_ranking_compact', 'follow_suggestions', 'friend_activity',
  'game_club_relations', 'list_own_sessions', 'my_club_cards', 'profile_follows', 'profile_preview_access',
  'profile_preview_favorites', 'profile_preview_lists', 'profile_preview_logs', 'profile_preview_stats',
  'profile_stats', 'public_profile', 'session_assured', 'unread_notification_summary',
]);

const hideText = `
  *, *::before, *::after { -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; }
  ::placeholder { color: transparent !important; }
  svg { visibility: hidden !important; }
`;

function collect(): Sample[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const brush = canvas.getContext('2d', { willReadFrequently: true })!;
  const toRgba = (value: string) => {
    brush.clearRect(0, 0, 1, 1);
    brush.fillStyle = value;
    brush.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = brush.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a: a / 255 };
  };
  const describe = (element: Element) => {
    const chain: string[] = [];
    for (let node: Element | null = element; node && chain.length < 3; node = node.parentElement) {
      const names = (node.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 7).join('.');
      chain.unshift(node.tagName.toLowerCase() + (names ? `.${names}` : ''));
    }
    return chain.join(' > ');
  };
  const samples: Sample[] = [];
  const push = (element: Element, box: DOMRect, value: string, kind: Sample['kind'], text: string) => {
    let [left, top, right, bottom] = [Math.max(0, box.left), Math.max(0, box.top), Math.min(innerWidth, box.right), Math.min(innerHeight, box.bottom)];
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (getComputedStyle(node).overflow === 'visible' || node === document.body) continue;
      const clip = node.getBoundingClientRect();
      [left, top, right, bottom] = [Math.max(left, clip.left + 2), Math.max(top, clip.top + 2), Math.min(right, clip.right - 2), Math.min(bottom, clip.bottom - 2)];
    }
    const [x, y, width, height] = [left, top, right - left, bottom - top];
    if (width < 4 || height < 6 || element.closest('body > [aria-hidden="true"]')) return;
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    if (!hit || !(hit.contains(element) || element.contains(hit))) return;
    const color = toRgba(value);
    for (let node: Element | null = element; node; node = node.parentElement) color.a *= Number(getComputedStyle(node).opacity);
    if (color.a < 0.1) return;
    const style = getComputedStyle(element);
    const size = parseFloat(style.fontSize);
    samples.push({
      kind,
      text: text.trim().slice(0, 48),
      where: describe(element),
      color,
      large: kind === 'ícone' || size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700),
      disabled: Boolean(element.closest(':disabled, [aria-disabled="true"], [data-disabled]')),
      rect: { x, y, width, height },
    });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!parent || !node.textContent?.trim() || parent.closest('script, style, noscript, nextjs-portal')) continue;
    if (!/[\p{L}\p{N}]/u.test(node.textContent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = Array.from(range.getClientRects()).find((rect) => rect.bottom > 0 && rect.top < innerHeight);
    if (box) push(parent, box, getComputedStyle(parent).color, 'texto', node.textContent);
  }
  for (const icon of document.querySelectorAll('svg')) {
    if (icon.parentElement?.closest('svg, nextjs-portal')) continue;
    const style = getComputedStyle(icon);
    const paint = style.stroke !== 'none' ? style.stroke : style.fill;
    const label = icon.getAttribute('class')?.match(/lucide-[\w-]+/)?.[0] || 'svg';
    if (paint !== 'none') push(icon, icon.getBoundingClientRect(), paint, 'ícone', label);
  }
  for (const field of document.querySelectorAll<HTMLInputElement>('input[placeholder], textarea[placeholder]')) {
    if (!field.value) push(field, field.getBoundingClientRect(), getComputedStyle(field, '::placeholder').color, 'placeholder', field.placeholder);
  }
  return samples;
}

function cards() {
  return Array.from(document.querySelectorAll('main .card'))
    .map((card) => ({ where: card.className.toString().slice(0, 80), rect: card.getBoundingClientRect().toJSON() as DOMRect }))
    .filter(({ rect }) => rect.left >= 8 && rect.height > 40 && rect.top > 90 && rect.top + rect.height / 2 < innerHeight - 100);
}

function ratioOf(one: Rgba, other: Rgba) {
  const [light, dark] = [relativeLuminance(one), relativeLuminance(other)].sort((left, right) => right - left);
  return (light + 0.05) / (dark + 0.05);
}

function hex({ r, g, b }: Rgba) {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

async function measure(page: Page, theme: string, name: string, screen: number) {
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/${theme}-${name}-${screen}.png`, scale: 'css' });
  const samples = await page.evaluate(collect);
  const boxes = await page.evaluate(cards);
  const style = await page.addStyleTag({ content: hideText });
  const shot = await page.screenshot({ scale: 'css' });
  await style.evaluate((element) => (element as HTMLStyleElement).remove());
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const findings: Finding[] = [];
  for (const { rect, color, ...sample } of samples) {
    const ratios: { ratio: number; back: Rgba }[] = [];
    for (let y = Math.ceil(rect.y); y < Math.min(info.height, rect.y + rect.height); y += 2) {
      for (let x = Math.ceil(rect.x); x < Math.min(info.width, rect.x + rect.width); x += 2) {
        const index = (y * info.width + x) * 3;
        const back: Rgba = { r: data[index], g: data[index + 1], b: data[index + 2], a: 1 };
        ratios.push({ ratio: ratioOf(compositeOver(color, back), back), back });
      }
    }
    if (!ratios.length) continue;
    ratios.sort((left, right) => left.ratio - right.ratio);
    const low = ratios[Math.floor(ratios.length * (sample.kind === 'ícone' ? 0.4 : 0.1))];
    const minimum = sample.large || sample.disabled ? CONTRAST_LARGE_TEXT : CONTRAST_BODY_TEXT;
    if (low.ratio < minimum - 0.02) {
      findings.push({ ...sample, theme, page: name, ratio: Number(low.ratio.toFixed(2)), minimum, foreground: hex(compositeOver(color, low.back)), background: hex(low.back) });
    }
  }
  for (const { rect, where } of boxes) {
    const row = Math.round(rect.top + rect.height / 2);
    const average = (from: number): Rgba => {
      const sum = { r: 0, g: 0, b: 0 };
      for (let y = row - 12; y < row + 12; y += 1) {
        for (let x = Math.round(from); x < from + 4; x += 1) {
          const index = (y * info.width + x) * 3;
          sum.r += data[index] / 96;
          sum.g += data[index + 1] / 96;
          sum.b += data[index + 2] / 96;
        }
      }
      return { ...sum, a: 1 };
    };
    const inside = average(rect.left + 3);
    const outside = average(rect.left - 7);
    const ratio = ratioOf(inside, outside);
    if (ratio < CARD_SEPARATION) {
      findings.push({ kind: 'cartão', text: '', where, large: false, disabled: false, theme, page: name, ratio: Number(ratio.toFixed(2)), minimum: CARD_SEPARATION, foreground: hex(inside), background: hex(outside) });
    }
  }
  return { checked: samples.length, findings };
}

async function signIn(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto(`${base}/entrar`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('[aria-label="Abrindo o Clube do Jogo"]').waitFor({ state: 'hidden', timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  await page.locator('input[type="email"]').fill(account.email);
  await page.locator('input[type="password"]').fill(account.password);
  await page.locator('form button[type="submit"]').first().click();
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if ((await context.cookies()).some((cookie) => cookie.name.includes('auth-token'))) break;
    await page.waitForTimeout(500);
  }
  const state = await context.storageState();
  await page.close();
  if (!state.cookies.some((cookie) => cookie.name.includes('auth-token'))) throw new Error('Login não concluído.');
  return state;
}

const browser = await chromium.launch();
const device = { viewport, isMobile: viewport.width < 900, hasTouch: viewport.width < 900, reducedMotion: 'reduce' as const };
const loginContext = await browser.newContext({ viewport });
const storageState = account.email ? await signIn(loginContext) : undefined;
await loginContext.close();

const all: Finding[] = [];
let checked = 0;
for (const theme of wantedThemes) {
  const context = await browser.newContext({ ...device, storageState });
  await context.addInitScript({ content: 'globalThis.__name = (value) => value;' });
  await context.addInitScript((id) => {
    localStorage.setItem('clube-do-jogo:theme', id);
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '[aria-labelledby="quick-voting-title"], nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  }, theme);
  await context.route(/\/rest\/v1\/|\/api\//, (route) => {
    const request = route.request();
    const rpc = request.url().match(/\/rpc\/(\w+)/)?.[1];
    const reads = ['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || (rpc && readingRpcs.has(rpc));
    return reads ? route.fallback() : route.abort();
  });
  await context.route(/\/rest\/v1\/club_settings\?.*active_theme/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: [{ active_theme: theme }], headers: { 'access-control-allow-origin': '*' } })
      : route.fallback(),
  );
  for (const visit of visits) {
    const page = await context.newPage();
    try {
      await page.goto(base + visit.path, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.locator('[aria-label="Abrindo o Clube do Jogo"]').waitFor({ state: 'hidden', timeout: 60000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
      await page.waitForTimeout(900);
      if (visit.follow) {
        const href = await page.locator(visit.follow).first().getAttribute('href', { timeout: 15000 });
        await page.goto(new URL(href!, base).href, { waitUntil: 'domcontentloaded', timeout: 120000 });
        await page.waitForTimeout(5000);
      }
      if (visit.open) {
        await page.locator(visit.open).first().click({ timeout: 8000 });
        await page.waitForTimeout(900);
      }
      const applied = await page.evaluate(() => document.documentElement.dataset.theme);
      if (applied !== theme) throw new Error(`tema aplicado foi ${applied}`);
      for (let screen = 0; screen < (visit.open ? 1 : screens); screen += 1) {
        if (screen > 0) {
          const moved = await page.evaluate(() => {
            const before = scrollY;
            scrollBy({ top: innerHeight * 0.75, behavior: 'instant' });
            return scrollY > before;
          });
          if (!moved) break;
          await page.waitForTimeout(500);
        }
        const result = await measure(page, theme, visit.name, screen);
        checked += result.checked;
        all.push(...result.findings);
      }
    } catch (error) {
      console.error(`${theme} / ${visit.name}: ${(error as Error).message.split('\n')[0]}`);
      process.exitCode = 1;
    }
    await page.close();
  }
  await context.close();
}
await browser.close();

const groups = new Map<string, Finding & { count: number }>();
for (const finding of all) {
  const key = [finding.theme, finding.where, finding.foreground, finding.kind].join('|');
  const previous = groups.get(key);
  if (!previous) groups.set(key, { ...finding, count: 1 });
  else groups.set(key, { ...(finding.ratio < previous.ratio ? finding : previous), count: previous.count + 1 });
}
const report = [...groups.values()].sort((left, right) => left.theme.localeCompare(right.theme) || left.ratio - right.ratio);
if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 1));
for (const item of report) {
  console.log(`${item.theme}  ${item.ratio} < ${item.minimum}  ${item.foreground} em ${item.background}  [${item.page}${item.disabled ? ', desativado' : ''}] ${item.kind} "${item.text}" ×${item.count}\n    ${item.where}`);
}
console.log(`${checked} textos e ícones medidos, ${report.length} combinações abaixo do mínimo.`);
if (report.length) process.exitCode = 1;
