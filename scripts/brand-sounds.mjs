import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_SOUND_CHARGE, brandPlimRecipe } from '../packages/domain/src/brand-motion.ts';

const RATE = 44100;
const out = fileURLToPath(new URL('../apps/mobile/assets/sounds/', import.meta.url));

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function envelope(t, at, amp, length) {
  const attack = 0.006;
  const floor = 0.0001;
  if (t < at || t > at + length) return 0;
  if (t < at + attack) return floor * Math.pow(amp / floor, (t - at) / attack);
  return amp * Math.pow(floor / amp, (t - at - attack) / (length - attack));
}

function render(charge) {
  const recipe = brandPlimRecipe(charge);
  const end = Math.max(...recipe.tones.map((tone) => tone.at + tone.length)) + 0.03;
  const samples = new Float32Array(Math.ceil(end * RATE));
  const random = seeded(1);
  const noise = recipe.noise;
  const w0 = (2 * Math.PI * noise.frequency) / RATE;
  const alpha = Math.sin(w0) / (2 * noise.q);
  const a0 = 1 + alpha;
  const [b0, b2, a1, a2] = [alpha / a0, -alpha / a0, (-2 * Math.cos(w0)) / a0, (1 - alpha) / a0];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  const noiseLength = Math.floor(noise.length * RATE);
  for (let i = 0; i < samples.length; i++) {
    const x = i < noiseLength ? (random() * 2 - 1) * Math.pow(1 - i / noiseLength, 4) : 0;
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    samples[i] += y * noise.gain;
  }
  for (const tone of recipe.tones) {
    let phase = 0;
    for (let i = Math.floor(tone.at * RATE); i < samples.length; i++) {
      const t = i / RATE;
      if (t > tone.at + tone.length) break;
      const glide = Math.min(1, (t - tone.at) / (tone.length * 0.6));
      const frequency = tone.from * Math.pow(tone.to / tone.from, glide);
      phase = (phase + frequency / RATE) % 1;
      const wave = tone.wave === 'sine' ? Math.sin(2 * Math.PI * phase) : 1 - 4 * Math.abs(phase - 0.5);
      samples[i] += wave * envelope(t, tone.at, tone.amp, tone.length);
    }
  }
  return samples.map((s) => s * recipe.gain);
}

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
for (const [level, charge] of Object.entries(BRAND_SOUND_CHARGE)) {
  await writeFile(join(out, `plim-${level}.wav`), wav(render(charge)));
  console.log(`plim-${level}.wav`);
}
