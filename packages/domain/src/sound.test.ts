import assert from 'node:assert/strict';
import test from 'node:test';
import { BRAND_SOUND_CHARGE, brandPlimRecipe } from './brand-motion';
import { deckSoundRecipe } from './deck-sound';
import { mixSounds, renderSound, soundSeconds } from './sound';

const RATE = 44100;
const peak = (samples: Float32Array) => samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
const plim = (charge: number) => renderSound(brandPlimRecipe(charge), RATE);
const decibels = (ratio: number) => 20 * Math.log10(ratio);

test('a mix shifts each part in time and keeps its own loudness', () => {
  const tone = { at: 0.1, from: 440, to: 440, length: 0.2, amp: 0.5, wave: 'sine' as const };
  const mixed = mixSounds([[0, { gain: 1, tones: [tone], noises: [] }], [1, { gain: 0.5, tones: [tone], noises: [] }]]);
  assert.deepEqual(mixed.tones.map((part) => [part.at, part.amp]), [[0.1, 0.5], [1.1, 0.25]]);
  assert.ok(Math.abs(soundSeconds(mixed) - 1.33) < 1e-9);
});

test('a render is the same every time, starts and ends in silence and never clips', () => {
  const recipes = [...Object.values(BRAND_SOUND_CHARGE).map(brandPlimRecipe), ...(['build', 'impact', 'finale'] as const).map(deckSoundRecipe)];
  for (const recipe of recipes) {
    const samples = renderSound(recipe, RATE);
    assert.equal(samples.length, Math.ceil(soundSeconds(recipe) * RATE));
    assert.deepEqual(samples, renderSound(recipe, RATE));
    assert.ok(samples.every(Number.isFinite));
    assert.ok(peak(samples) > 0.01 && peak(samples) < 0.9);
    assert.ok(Math.abs(samples[samples.length - 1]) < 0.001);
  }
});

test('a charged click is louder than a quick one, but only a little', () => {
  const louder = decibels(peak(plim(1)) / peak(plim(0)));
  assert.ok(louder > 1 && louder < 6, `${louder.toFixed(1)} dB`);
});
