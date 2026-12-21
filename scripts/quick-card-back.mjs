import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { quickCardBackArtSvg, quickCardBackMarkSvg, quickCardBubbleSvg, quickCardButtonSvg } from '../packages/domain/src/quick-card-back.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps/mobile/assets/cards');
const WIDTH = 945;
const HEIGHT = Math.round((WIDTH * 880) / 630);
const MARK = Math.round(WIDTH * 0.56);
const BUBBLE = 760;
const BUTTON = 160;

const base = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 630 880">
  <defs>
    <linearGradient id="bg" x1="0.37" y1="0" x2="0.63" y2="1"><stop offset="0" stop-color="#4a4870"/><stop offset=".42" stop-color="#36354f"/><stop offset="1" stop-color="#24232f"/></linearGradient>
    <radialGradient id="halo" cx="315" cy="378" r="289.8" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".3" stop-color="rgb(190,178,255)" stop-opacity=".1"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="630" height="880" fill="url(#bg)"/>
  <image href="data:image/svg+xml;base64,${Buffer.from(quickCardBackArtSvg()).toString('base64')}" width="630" height="880" preserveAspectRatio="xMidYMid slice"/>
  <circle cx="315" cy="378" r="289.8" fill="url(#halo)"/>
</svg>`;

await mkdir(out, { recursive: true });
await sharp(Buffer.from(base)).webp({ quality: 88 }).toFile(join(out, 'quick-card-back.webp'));
await sharp(Buffer.from(quickCardBackMarkSvg())).resize(MARK, MARK).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, 'quick-card-mark.webp'));
await sharp(Buffer.from(quickCardBubbleSvg())).resize(BUBBLE, BUBBLE).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, 'quick-card-bubble.webp'));
const buttons = await Promise.all([0, 1, 2, 3].map((slot) => sharp(Buffer.from(quickCardButtonSvg(slot))).resize(BUTTON, BUTTON).png().toBuffer()));
await sharp({ create: { width: BUTTON * 4, height: BUTTON, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(buttons.map((input, slot) => ({ input, left: slot * BUTTON, top: 0 })))
  .webp({ quality: 92, alphaQuality: 100 })
  .toFile(join(out, 'quick-card-buttons.webp'));
console.log(`quick card back: ${WIDTH}x${HEIGHT}, mark ${MARK}px`);
