#!/usr/bin/env node
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../..', import.meta.url));
const sourceArt = resolve(root, 'scripts/themes/source-art');
const publicThemes = resolve(root, 'apps/web/public/themes');
const cosmicOut = resolve(publicThemes, 'cosmic-campfire/baked');
const islandOut = resolve(publicThemes, 'peaceful-island');

const sources = {
  'giant.webp': resolve(sourceArt, 'hearth-planet-v3.webp'),
};

const bodies = [
  {
    name: 'hearth-planet',
    size: 256,
    css: `
      background: url(/giant.webp) center / contain no-repeat;
      opacity: .32;`,
  },
];

const flamePolygon = 'polygon(50% 0, 70% 25%, 88% 47%, 82% 76%, 63% 100%, 33% 96%, 13% 72%, 19% 44%, 36% 27%)';
const flames = [
  { name: 'hearth-flame-back', width: 64, height: 88, background: 'linear-gradient(180deg, rgb(255 217 116 / 5%), #ef6d23 52%, #8c250d 100%)', opacity: 0.8 },
  { name: 'hearth-flame-main', width: 44, height: 72, background: 'linear-gradient(180deg, #fff0a1, #ffad3f 38%, #ed5d1c 78%, #9f260e)', opacity: 1 },
  { name: 'hearth-flame-front', width: 24, height: 49, background: 'linear-gradient(180deg, #fffbd0, #ffd86a 45%, #ff8027 100%)', opacity: 1 },
];
const FLAME_SCALE = 3;

function bodyHtml(body) {
  return `<div id="art" style="width:${body.size}px;height:${body.size}px;${body.css}"></div>`;
}

function flameHtml(flame) {
  return `<div id="art" style="width:${flame.width * FLAME_SCALE}px;height:${flame.height * FLAME_SCALE}px;background:${flame.background};opacity:${flame.opacity};clip-path:${flamePolygon}"></div>`;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function grainTile(size = 160) {
  const random = mulberry32(7);
  const out = Buffer.alloc(size * size * 4);
  for (let index = 0; index < out.length; index += 4) {
    const light = random() < 0.5;
    const value = light ? 255 : 120;
    out[index] = value;
    out[index + 1] = light ? 250 : 92;
    out[index + 2] = light ? 236 : 54;
    out[index + 3] = Math.round(random() * random() * 0.07 * 255);
  }
  return sharp(out, { raw: { width: size, height: size, channels: 4 } });
}

function serve() {
  const server = createServer((request, response) => {
    const name = decodeURIComponent((request.url || '/').slice(1).split('?')[0]);
    if (sources[name]) {
      response.writeHead(200, { 'content-type': 'image/webp' });
      response.end(readFileSync(sources[name]));
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><html><body style="margin:0;background:transparent"></body></html>');
  });
  return new Promise((resolveServer) => server.listen(0, '127.0.0.1', () => resolveServer(server)));
}

async function render(page, origin, html) {
  await page.goto(`${origin}/index.html`);
  const preload = Object.keys(sources).map((name) => `<img src="/${name}" alt="" style="display:none">`).join('');
  await page.setContent(`<!doctype html><html><head><base href="${origin}/"></head><body style="margin:0;background:transparent">${preload}${html}</body></html>`);
  await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete));
  await page.waitForTimeout(250);
  return page.locator('#art').screenshot({ omitBackground: true, type: 'png' });
}

async function main() {
  mkdirSync(cosmicOut, { recursive: true });
  mkdirSync(islandOut, { recursive: true });
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  try {
    for (const body of bodies) {
      const png = await render(page, origin, bodyHtml(body));
      await sharp(png).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(resolve(cosmicOut, `${body.name}.webp`));
      console.log(`baked ${body.name}`);
    }
    for (const flame of flames) {
      const png = await render(page, origin, flameHtml(flame));
      await sharp(png).webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(resolve(cosmicOut, `${flame.name}.webp`));
      console.log(`baked ${flame.name}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
  await grainTile().webp({ quality: 70, alphaQuality: 70, effort: 6 }).toFile(resolve(islandOut, 'paper-grain.webp'));
  console.log('baked paper-grain');
}

await main();
