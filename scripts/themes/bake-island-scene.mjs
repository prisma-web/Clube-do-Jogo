#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = fileURLToPath(new URL('../../apps/web/public/themes/peaceful-island', import.meta.url));

const formats = [
  { name: 'shore-mobile', width: 900, height: 1950, unit: 900, horizon: 0.6 },
  { name: 'shore-desktop', width: 1920, height: 1200, unit: 720, horizon: 0.5 },
];

function cloud(x, y, size, opacity) {
  const puffs = [[-1.05, 0.1, 0.42], [-0.45, -0.22, 0.6], [0.3, -0.1, 0.5], [0.95, 0.14, 0.36]];
  const circles = puffs.map(([dx, dy, r]) => `<circle cx="${x + dx * size}" cy="${y + dy * size}" r="${r * size}"/>`).join('');
  return `<g fill="#f3fbf6" opacity="${opacity}">${circles}<rect x="${x - 1.45 * size}" y="${y}" width="${2.75 * size}" height="${0.5 * size}" rx="${0.25 * size}"/></g>`;
}

function tree(x, y, size, crown) {
  return `<rect x="${x - size * 0.09}" y="${y - size * 0.6}" width="${size * 0.18}" height="${size * 0.65}" rx="${size * 0.07}" fill="#eedbb8"/>
    <g fill="${crown}"><circle cx="${x - size * 0.27}" cy="${y - size * 0.78}" r="${size * 0.32}"/><circle cx="${x + size * 0.27}" cy="${y - size * 0.78}" r="${size * 0.32}"/><circle cx="${x}" cy="${y - size * 1.08}" r="${size * 0.36}"/></g>`;
}

function ripple(x, y, size) {
  return `<path d="M${x - size} ${y}q${size / 4} ${-size * 0.2} ${size / 2} 0t${size / 2} 0t${size / 2} 0t${size / 2} 0" fill="none" stroke="#dcf7f0" stroke-width="${size * 0.09}" stroke-linecap="round"/>`;
}

function flower(x, y, size, color) {
  const petals = Array.from({ length: 5 }, (_, i) => {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    return `<circle cx="${x + Math.cos(a) * size * 0.6}" cy="${y + Math.sin(a) * size * 0.6}" r="${size * 0.46}"/>`;
  }).join('');
  return `<g fill="${color}">${petals}</g><circle cx="${x}" cy="${y}" r="${size * 0.34}" fill="#fbdc83"/>`;
}

function shoreline(w, y, depth) {
  return `M0 ${y + depth * 0.5}C${w * 0.18} ${y - depth * 0.5} ${w * 0.34} ${y + depth * 0.9} ${w * 0.56} ${y + depth * 0.3}S${w * 0.86} ${y - depth * 0.6} ${w} ${y}`;
}

function scene({ width: w, height: h, unit: u, horizon }) {
  const sea = h * horizon;
  const sand = h - u * 0.48;
  const grass = h - u * 0.26;
  const foam = shoreline(w, sand, u * 0.07);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#afe3ec"/><stop offset=".55" stop-color="#cdf0ea"/><stop offset="1" stop-color="#fdf2d4"/></linearGradient>
      <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#a9e0e2"/><stop offset="1" stop-color="#c6efe4"/></linearGradient>
    </defs>
    <rect width="${w}" height="${sea + 2}" fill="url(#sky)"/>
    <circle cx="${w * 0.83}" cy="${h * 0.17}" r="${u * 0.17}" fill="#fff3c9" opacity=".55"/>
    <circle cx="${w * 0.83}" cy="${h * 0.17}" r="${u * 0.11}" fill="#ffeeb4"/>
    ${cloud(w * 0.2, h * 0.13, u * 0.115, 0.8)}
    ${cloud(w * 0.82, h * 0.27, u * 0.14, 0.75)}
    ${cloud(w * 0.24, h * 0.39, u * 0.1, 0.7)}
    ${cloud(w * 0.6, h * 0.49, u * 0.07, 0.6)}
    <rect y="${sea}" width="${w}" height="${h - sea}" fill="url(#sea)"/>
    <ellipse cx="${w * 0.12}" cy="${sea}" rx="${u * 0.36}" ry="${u * 0.1}" fill="#c3e7b0"/>
    <ellipse cx="${w * 0.12 + u * 0.24}" cy="${sea}" rx="${u * 0.24}" ry="${u * 0.055}" fill="#d0edbb"/>
    ${tree(w * 0.12 - u * 0.04, sea - u * 0.09, u * 0.075, '#bbe2aa')}
    ${tree(w * 0.12 + u * 0.1, sea - u * 0.075, u * 0.06, '#c2e6b1')}
    <rect y="${sea}" width="${w}" height="${u * 0.12}" fill="#a9e0e2"/>
    ${ripple(w * 0.7, sea + u * 0.1, u * 0.07)}
    ${ripple(w * 0.28, sea + u * 0.19, u * 0.055)}
    ${ripple(w * 0.86, sea + u * 0.25, u * 0.05)}
    <path d="${foam}V${h}H0Z" fill="#fdf0cb"/>
    <path d="${foam}" fill="none" stroke="#f4fcf6" stroke-width="${u * 0.026}"/>
    <path d="M0 ${grass - u * 0.1}Q${w * 0.3} ${grass - u * 0.13} ${w * 0.52} ${grass + u * 0.05}T${w} ${grass + u * 0.02}V${h}H0Z" fill="#c9eaab"/>
    <path d="M0 ${grass + u * 0.06}Q${w * 0.26} ${grass + u * 0.02} ${w * 0.5} ${grass + u * 0.14}T${w} ${grass + u * 0.12}V${h}H0Z" fill="#bce49b"/>
    ${flower(w * 0.09, grass + u * 0.005, u * 0.016, '#fff8ee')}
    ${flower(w * 0.24, grass + u * 0.05, u * 0.013, '#ffd9dd')}
    ${flower(w * 0.91, grass + u * 0.085, u * 0.016, '#ffd9dd')}
    ${flower(w * 0.78, grass + u * 0.11, u * 0.013, '#fff8ee')}
  </svg>`;
}

for (const format of formats) {
  await sharp(Buffer.from(scene(format))).webp({ quality: 72, effort: 6 }).toFile(resolve(out, `${format.name}.webp`));
  console.log(`baked ${format.name}`);
}
