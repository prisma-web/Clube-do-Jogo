export interface SoundTone {
  at: number;
  from: number;
  to: number;
  length: number;
  amp: number;
  wave: 'sine' | 'triangle';
  attack?: number;
}

export interface SoundNoise {
  at: number;
  length: number;
  from: number;
  to: number;
  amp: number;
  q: number;
  filter: 'bandpass' | 'lowpass';
  attack: number | 'tick';
}

export interface SoundRecipe {
  gain: number;
  tones: readonly SoundTone[];
  noises: readonly SoundNoise[];
}

const FLOOR = 0.0001;
const DEFAULT_ATTACK = 0.006;
const TAIL = 0.03;
const FILTER_STEP = 32;

export function mixSounds(parts: readonly (readonly [at: number, recipe: SoundRecipe])[]): SoundRecipe {
  return {
    gain: 1,
    tones: parts.flatMap(([at, recipe]) => recipe.tones.map((tone) => ({ ...tone, at: tone.at + at, amp: tone.amp * recipe.gain }))),
    noises: parts.flatMap(([at, recipe]) => recipe.noises.map((noise) => ({ ...noise, at: noise.at + at, amp: noise.amp * recipe.gain }))),
  };
}

export function soundSeconds(recipe: SoundRecipe): number {
  return Math.max(0, ...[...recipe.tones, ...recipe.noises].map((part) => part.at + part.length)) + TAIL;
}

function envelope(t: number, amp: number, length: number, attack: number): number {
  if (t < 0 || t > length || amp <= FLOOR) return 0;
  if (t < attack) return FLOOR * Math.pow(amp / FLOOR, t / attack);
  return amp * Math.pow(FLOOR / amp, (t - attack) / (length - attack));
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function addNoise(samples: Float32Array, noise: SoundNoise, rate: number, random: () => number) {
  const start = Math.floor(noise.at * rate);
  const count = Math.floor(noise.length * rate);
  const end = Math.min(samples.length, start + count + (noise.attack === 'tick' ? Math.ceil(TAIL * rate) : 0));
  let [b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = start; i < end; i++) {
    const n = i - start;
    const p = Math.min(1, n / count);
    if (n % FILTER_STEP === 0) {
      const w = (2 * Math.PI * noise.from * Math.pow(noise.to / noise.from, p)) / rate;
      const alpha = Math.sin(w) / (2 * noise.q);
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      a1 = (-2 * cos) / a0;
      a2 = (1 - alpha) / a0;
      if (noise.filter === 'bandpass') [b0, b1, b2] = [alpha / a0, 0, -alpha / a0];
      else [b0, b1, b2] = [(1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0];
    }
    const raw = n < count ? random() * 2 - 1 : 0;
    const x = noise.attack === 'tick' ? raw * Math.pow(1 - p, 4) : raw;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    samples[i] += y * (noise.attack === 'tick' ? noise.amp : envelope(n / rate, noise.amp, noise.length, noise.attack));
  }
}

function addTone(samples: Float32Array, tone: SoundTone, rate: number) {
  let phase = tone.wave === 'triangle' ? 0.25 : 0;
  const start = Math.floor(tone.at * rate);
  const end = Math.min(samples.length, Math.floor((tone.at + tone.length) * rate));
  for (let i = start; i < end; i++) {
    const t = i / rate - tone.at;
    const glide = Math.min(1, Math.max(0, t / (tone.length * 0.6)));
    phase = (phase + (tone.from * Math.pow(tone.to / tone.from, glide)) / rate) % 1;
    const wave = tone.wave === 'sine' ? Math.sin(2 * Math.PI * phase) : 1 - 4 * Math.abs(phase - 0.5);
    samples[i] += wave * envelope(t, tone.amp, tone.length, tone.attack ?? DEFAULT_ATTACK);
  }
}

export function renderSound(recipe: SoundRecipe, rate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(soundSeconds(recipe) * rate));
  const random = seeded(1);
  for (const noise of recipe.noises) addNoise(samples, noise, rate, random);
  for (const tone of recipe.tones) addTone(samples, tone, rate);
  for (let i = 0; i < samples.length; i++) samples[i] *= recipe.gain;
  return samples;
}
