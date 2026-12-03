#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = fileURLToPath(new URL('../../apps/web/public/themes/peaceful-island', import.meta.url));

const formats = [
  { name: 'shore-mobile', width: 480, height: 1040, blur: 24, horizon: 0.66 },
  { name: 'shore-desktop', width: 1200, height: 750, blur: 34, horizon: 0.6 },
];

function cloud(x, y, size, color) {
  const banks = [[0, 0, 2.6, 0.34, 0.8], [0.7, -0.3, 1.5, 0.36, 0.7], [-0.9, 0.26, 1.7, 0.24, 0.6]];
  return banks.map(([dx, dy, rx, ry, opacity]) => `<ellipse cx="${x + dx * size}" cy="${y + dy * size}" rx="${rx * size}" ry="${ry * size}" fill="${color}" opacity="${opacity}"/>`).join('');
}

function scene({ width: w, height: h, horizon }) {
  const sea = h * horizon;
  const unit = Math.min(w, h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#a6e0e8"/><stop offset=".6" stop-color="#c8eee6"/><stop offset="1" stop-color="#fff0cf"/></linearGradient>
      <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#a1dfe4"/><stop offset="1" stop-color="#bdebe2"/></linearGradient>
      <radialGradient id="sun"><stop stop-color="#fff3c4"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${w * 0.86}" cy="${h * 0.07}" r="${unit * 0.55}" fill="url(#sun)"/>
    ${cloud(w * 0.2, h * 0.2, unit * 0.17, '#ffffff')}
    ${cloud(w * 0.8, h * 0.36, unit * 0.2, '#ffe3e6')}
    ${cloud(w * 0.3, h * 0.5, unit * 0.13, '#fff6e2')}
    <rect y="${sea}" width="${w}" height="${h - sea}" fill="url(#sea)"/>
    <ellipse cx="${w * 0.02}" cy="${sea}" rx="${w * 0.42}" ry="${h * 0.035}" fill="#b5dfa0"/>
    <ellipse cx="${w * 0.6}" cy="${h * 1.02}" rx="${w * 0.95}" ry="${h * 0.2}" fill="#fdebb8"/>
    <ellipse cx="${w * 0.02}" cy="${h * 1.03}" rx="${w * 0.72}" ry="${h * 0.17}" fill="#b9e18f"/>
    <ellipse cx="${w * 1.04}" cy="${h * 1.04}" rx="${w * 0.6}" ry="${h * 0.14}" fill="#c8e99f"/>
  </svg>`;
}

for (const format of formats) {
  const bleed = format.blur * 3;
  const { width, height } = format;
  await sharp(Buffer.from(scene(format)))
    .extend({ top: bleed, bottom: bleed, left: bleed, right: bleed, extendWith: 'copy' })
    .blur(format.blur)
    .toBuffer()
    .then((image) => sharp(image).extract({ left: bleed, top: bleed, width, height }).webp({ quality: 78, effort: 6 }).toFile(resolve(out, `${format.name}.webp`)));
  console.log(`baked ${format.name}`);
}
