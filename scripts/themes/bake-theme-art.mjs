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
  'giant.webp': resolve(sourceArt, 'spaceflight-giant-v3.webp'),
  'ringed.webp': resolve(sourceArt, 'spaceflight-ringed-body-v3.webp'),
  'rocky.webp': resolve(publicThemes, 'cosmic-campfire/spaceflight-rocky-v1.webp'),
};

const bodies = [
  {
    name: 'spaceflight-giant',
    size: 1024,
    css: `
      background: url(/giant.webp) center / contain no-repeat;
      filter: brightness(.82) saturate(1.18) contrast(.98);`,
    layers: [
      { image: 'giant.webp', background: 'radial-gradient(ellipse at 19% 14%, transparent 0 9%, rgb(1 2 5 / 12%) 21%, rgb(1 2 5 / 72%) 47%, rgb(1 2 5 / 96%) 66%, #010205 80%)' },
      { image: 'giant.webp', background: 'radial-gradient(ellipse at 82% 28%, rgb(1 2 5 / 88%) 0 15%, transparent 42%), radial-gradient(ellipse at 43% 91%, rgb(1 2 5 / 92%) 0 18%, transparent 45%), radial-gradient(ellipse at 27% 20%, rgb(188 229 215 / 11%) 0 4%, transparent 23%)' },
    ],
  },
  {
    name: 'spaceflight-ember-world',
    size: 640,
    css: `
      background: url(/ringed.webp) center / contain no-repeat;
      filter: brightness(.58) saturate(.9) contrast(.92);`,
    layers: [
      { image: 'ringed.webp', background: 'radial-gradient(ellipse at 22% 16%, transparent 0 11%, rgb(1 2 5 / 16%) 26%, rgb(1 2 5 / 76%) 49%, rgb(1 2 5 / 97%) 68%, #010205 82%), radial-gradient(circle at 55% 58%, transparent 0 9%, rgb(37 19 66 / 22%) 15%, transparent 26%)' },
    ],
  },
  {
    name: 'spaceflight-copper-world',
    size: 320,
    css: `
      background: url(/ringed.webp) center / contain no-repeat;
      filter: brightness(.78) saturate(1.2) contrast(1.02);`,
    layers: [
      { image: 'ringed.webp', background: 'linear-gradient(135deg, transparent 0 27%, rgb(1 2 5 / 12%) 45%, rgb(1 2 5 / 74%) 72%, #010205 100%)' },
    ],
  },
  {
    name: 'spaceflight-asteroid',
    size: 192,
    css: `
      background: url(/rocky.webp) center / contain no-repeat;
      filter: brightness(.34) saturate(.52) contrast(.82);`,
    layers: [
      { image: 'rocky.webp', background: 'radial-gradient(circle at 26% 21%, transparent 0 8%, rgb(1 2 5 / 18%) 24%, rgb(1 2 5 / 78%) 59%, #010205 84%)' },
    ],
  },
  {
    name: 'spaceflight-moon',
    size: 128,
    css: `
      background: url(/rocky.webp) center / contain no-repeat;
      filter: brightness(.6) saturate(.62) contrast(.9);`,
    layers: [
      { image: 'rocky.webp', background: 'radial-gradient(circle at 26% 21%, transparent 0 8%, rgb(1 2 5 / 22%) 24%, rgb(1 2 5 / 82%) 58%, #010205 82%)' },
    ],
  },
  {
    name: 'hearth-planet',
    size: 256,
    css: `
      background: url(/giant.webp) center / contain no-repeat;
      opacity: .32;`,
    layers: [],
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
  const layers = body.layers
    .map((layer) => `<i style="position:absolute;inset:0;background:${layer.background};-webkit-mask:url(/${layer.image}) center / contain no-repeat;mask:url(/${layer.image}) center / contain no-repeat"></i>`)
    .join('');
  return `<div id="art" style="position:relative;width:${body.size}px;height:${body.size}px;${body.css}">${layers}</div>`;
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

function starTile(size = 1024) {
  const random = mulberry32(20261202);
  const pixels = new Float32Array(size * size * 4);
  const palette = [
    [242, 239, 213],
    [255, 246, 217],
    [127, 197, 205],
    [196, 181, 227],
    [126, 210, 216],
  ];
  const stars = 40;
  for (let star = 0; star < stars; star += 1) {
    const cx = random() * size;
    const cy = random() * size;
    const bright = random() < 0.18;
    const radius = bright ? 2.4 + random() * 0.9 : 1.2 + random() * 0.8;
    const alpha = bright ? 0.6 + random() * 0.25 : 0.3 + random() * 0.3;
    const color = palette[Math.floor(random() * palette.length)];
    const reach = Math.ceil(radius * 3);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const px = Math.floor(cx) + dx;
        const py = Math.floor(cy) + dy;
        const distance = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        const core = Math.max(0, 1 - Math.max(0, distance - radius * 0.5) / (radius * 0.9));
        const halo = bright ? 0.22 * Math.exp(-((distance / (radius * 2.2)) ** 2)) : 0;
        const value = Math.min(1, core + halo) * alpha;
        if (value <= 0.002) continue;
        const x = ((px % size) + size) % size;
        const y = ((py % size) + size) % size;
        const index = (y * size + x) * 4;
        const previous = pixels[index + 3];
        const next = previous + value * (1 - previous);
        for (let channel = 0; channel < 3; channel += 1) {
          pixels[index + channel] = next > 0 ? (pixels[index + channel] * previous + color[channel] * value * (1 - previous)) / next : 0;
        }
        pixels[index + 3] = next;
      }
    }
  }
  const out = Buffer.alloc(size * size * 4);
  for (let index = 0; index < out.length; index += 4) {
    out[index] = Math.round(pixels[index]);
    out[index + 1] = Math.round(pixels[index + 1]);
    out[index + 2] = Math.round(pixels[index + 2]);
    out[index + 3] = Math.round(pixels[index + 3] * 255);
  }
  return sharp(out, { raw: { width: size, height: size, channels: 4 } });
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
  await starTile().webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(resolve(cosmicOut, 'spaceflight-stars.webp'));
  console.log('baked spaceflight-stars');
  await grainTile().webp({ quality: 70, alphaQuality: 70, effort: 6 }).toFile(resolve(islandOut, 'paper-grain.webp'));
  console.log('baked paper-grain');
}

await main();
