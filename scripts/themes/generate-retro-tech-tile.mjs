#!/usr/bin/env node

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const usage = 'Uso: node scripts/themes/generate-retro-tech-tile.mjs [--out <pasta>] — gera retro-tech-grid.png, @2x e @3x (padrão: apps/mobile/assets/themes/retro-tech).';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(usage);
  process.exit(0);
}

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const outIndex = process.argv.indexOf('--out');
const outDir = resolve(repoRoot, outIndex === -1 ? 'apps/mobile/assets/themes/retro-tech' : process.argv[outIndex + 1]);

const TILE = { width: 180, height: 150, cell: 30 };
const LAYER_OPACITY = 0.78;
const INK = [75, 65, 61];
const ink = alpha => alpha * LAYER_OPACITY;

function createCanvas(scale) {
  const width = TILE.width * scale;
  const height = TILE.height * scale;
  return { scale, width, height, pixels: new Float64Array(width * height * 4) };
}

function blendPixel(canvas, x, y, alpha) {
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
  const index = (y * canvas.width + x) * 4;
  const below = canvas.pixels[index + 3];
  const out = alpha + below * (1 - alpha);
  for (let channel = 0; channel < 3; channel += 1) {
    const front = INK[channel] * alpha;
    const back = canvas.pixels[index + channel] * below * (1 - alpha);
    canvas.pixels[index + channel] = out > 0 ? (front + back) / out : 0;
  }
  canvas.pixels[index + 3] = out;
}

function fillRect(canvas, x, y, width, height, alpha) {
  const { scale } = canvas;
  const x0 = Math.floor(x * scale);
  const y0 = Math.floor(y * scale);
  const x1 = Math.max(x0 + 1, Math.floor((x + width) * scale));
  const y1 = Math.max(y0 + 1, Math.floor((y + height) * scale));
  for (let row = y0; row < y1; row += 1) {
    for (let column = x0; column < x1; column += 1) blendPixel(canvas, column, row, alpha);
  }
}

function strokeRect(canvas, x, y, size, alpha) {
  const { scale } = canvas;
  const x0 = Math.floor(x * scale);
  const y0 = Math.floor(y * scale);
  const x1 = Math.floor((x + size) * scale);
  const y1 = Math.floor((y + size) * scale);
  for (let row = y0; row < y1; row += 1) {
    for (let column = x0; column < x1; column += 1) {
      const edge = column < x0 + scale || column >= x1 - scale || row < y0 + scale || row >= y1 - scale;
      if (edge) blendPixel(canvas, column, row, alpha);
    }
  }
}

function strokeDiamond(canvas, centerX, centerY, side, alpha) {
  const { scale } = canvas;
  const outer = (side / Math.SQRT2) * scale;
  const inner = outer - Math.SQRT2 * scale;
  const cx = centerX * scale;
  const cy = centerY * scale;
  for (let row = Math.floor(cy - outer); row <= Math.ceil(cy + outer); row += 1) {
    for (let column = Math.floor(cx - outer); column <= Math.ceil(cx + outer); column += 1) {
      const distance = Math.abs(column + 0.5 - cx) + Math.abs(row + 0.5 - cy);
      if (distance <= outer && distance > inner) blendPixel(canvas, column, row, alpha);
    }
  }
}

function drawTile(scale) {
  const canvas = createCanvas(scale);
  const grid = ink(0.07);
  for (let column = 0; column < TILE.width / TILE.cell; column += 1) fillRect(canvas, column * TILE.cell, 0, 1, TILE.height, grid);
  for (let row = 0; row < TILE.height / TILE.cell; row += 1) fillRect(canvas, 0, row * TILE.cell, TILE.width, 1, grid);
  const shape = ink(0.13);
  const cross = ink(0.14);
  strokeDiamond(canvas, 141, 57, 14 * Math.SQRT2 + 1, shape);
  strokeRect(canvas, 24.5, 96.5, 19, shape);
  fillRect(canvas, 110.5, 44, 1, 28, cross);
  fillRect(canvas, 97, 57.5, 13.5, 1, cross);
  fillRect(canvas, 111.5, 57.5, 13.5, 1, cross);
  return canvas;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

function encodePng(canvas) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(canvas.width, 0);
  header.writeUInt32BE(canvas.height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(6, 9);
  const stride = canvas.width * 4 + 1;
  const raw = Buffer.alloc(stride * canvas.height);
  for (let row = 0; row < canvas.height; row += 1) {
    for (let column = 0; column < canvas.width; column += 1) {
      const source = (row * canvas.width + column) * 4;
      const target = row * stride + 1 + column * 4;
      for (let channel = 0; channel < 3; channel += 1) raw[target + channel] = Math.round(canvas.pixels[source + channel]);
      raw[target + 3] = Math.round(canvas.pixels[source + 3] * 255);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });
for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
  const file = resolve(outDir, `retro-tech-grid${suffix}.png`);
  writeFileSync(file, encodePng(drawTile(scale)));
  console.log(`gerado: ${file.replace(`${repoRoot}`, '')}`);
}
