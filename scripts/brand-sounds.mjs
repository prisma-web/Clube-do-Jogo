import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_SOUND_CHARGE, brandPlimRecipe, deckSoundRecipe, renderSound } from '../packages/domain/src/index.ts';

const RATE = 44100;
const out = fileURLToPath(new URL('../apps/mobile/assets/sounds/', import.meta.url));

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

await mkdir(out, { recursive: true });
const files = [
  ...Object.entries(BRAND_SOUND_CHARGE).map(([level, charge]) => [`plim-${level}.wav`, brandPlimRecipe(charge)]),
  ...['quick', 'heavy', 'finale', 'pass'].map((sound) => [`deck-${sound}.wav`, deckSoundRecipe(sound)]),
];
for (const [file, recipe] of files) {
  await writeFile(join(out, file), wav(renderSound(recipe, RATE)));
  console.log(file);
}
