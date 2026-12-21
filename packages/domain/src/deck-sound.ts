import { brandPlimRecipe } from './brand-motion';
import { DECK_FINALE, DECK_SHOWS, deckLandAt, type DeckOpening } from './deck-opening';
import { mixSounds, type SoundNoise, type SoundRecipe, type SoundShape, type SoundTone } from './sound';

export type DeckSound = DeckOpening | 'finale' | 'pass';

const NOTES = [1175, 1568, 1760, 2349] as const;
const SOFT = 0.004;

function charge(seconds: number, shape?: SoundShape): SoundRecipe {
  return {
    gain: 0.3,
    noises: [{ at: 0, length: seconds, from: 260, to: 2100, amp: 0.32, q: 1.6, filter: 'bandpass', attack: seconds * 0.92, shape }],
    tones: [{ at: 0, from: 130, to: 560, length: seconds * 1.02, amp: 0.16, wave: 'triangle', attack: seconds * 0.9, shape }],
  };
}

function land(slot: number): SoundRecipe {
  return {
    gain: 0.13,
    noises: [{ at: 0, length: 0.02, from: 2600, to: 2000, amp: 0.6, q: 1, filter: 'bandpass', attack: SOFT }],
    tones: [{ at: 0, from: NOTES[slot] * 0.5, to: NOTES[slot] * 0.49, length: 0.12, amp: 0.5, wave: 'triangle' }],
  };
}

const PRESS: SoundRecipe = { ...brandPlimRecipe(0.6), gain: 0.18 };

const BIRTH: SoundRecipe = {
  gain: 0.17,
  noises: [{ at: 0, length: 0.09, from: 900, to: 4200, amp: 0.5, q: 0.8, filter: 'bandpass', attack: SOFT }],
  tones: [
    { at: 0, from: 392, to: 588, length: 0.16, amp: 0.5, wave: 'triangle' },
    { at: 0.05, from: 1175, to: 1170, length: 0.22, amp: 0.25, wave: 'sine' },
  ],
};

function snap(index: number): SoundRecipe {
  return {
    gain: 0.16,
    noises: [{ at: 0, length: 0.045, from: 3400 - index * 250, to: 1500, amp: 0.7, q: 0.9, filter: 'bandpass', attack: SOFT }],
    tones: [{ at: 0, from: 300 + index * 45, to: 190, length: 0.05, amp: 0.4, wave: 'triangle' }],
  };
}

const TURN: SoundRecipe = {
  gain: 0.16,
  noises: [{ at: 0, length: 0.3, from: 500, to: 2600, amp: 0.55, q: 1.1, filter: 'bandpass', attack: 0.2 }],
  tones: [],
};

const IMPACT: SoundRecipe = {
  gain: 0.22,
  noises: [
    { at: 0, length: 0.17, from: 3200, to: 380, amp: 0.55, q: 1.07, filter: 'lowpass', attack: 0.002 },
    { at: 0, length: 0.2, from: 1900, to: 700, amp: 0.7, q: 0.8, filter: 'bandpass', attack: 0.002 },
  ],
  tones: [
    { at: 0, from: 165, to: 52, length: 0.26, amp: 0.85, wave: 'sine', attack: 0.003 },
    { at: 0, from: 430, to: 150, length: 0.13, amp: 0.42, wave: 'triangle', attack: 0.003 },
    { at: 0, from: 880, to: 390, length: 0.24, amp: 0.5, wave: 'triangle', attack: 0.003 },
    { at: 0.02, from: 1175, to: 1165, length: 0.26, amp: 0.1, wave: 'triangle' },
    { at: 0.05, from: 1568, to: 1560, length: 0.3, amp: 0.09, wave: 'sine' },
    { at: 0.09, from: 2349, to: 2340, length: 0.34, amp: 0.05, wave: 'sine' },
  ],
};

const FAN: SoundRecipe = {
  gain: 0.1,
  noises: [0, 1, 2].map((index) => ({ at: index * 0.05, length: 0.035, from: 3000 + index * 400, to: 1800, amp: 0.7, q: 1, filter: 'bandpass', attack: SOFT })),
  tones: [],
};

const PASS: SoundRecipe = {
  gain: 0.22,
  noises: [
    { at: 0, length: 0.2, from: 900, to: 3400, amp: 0.6, q: 0.9, filter: 'bandpass', attack: 0.07 },
    { at: 0.07, length: 0.16, from: 3000, to: 1200, amp: 0.3, q: 1.2, filter: 'bandpass', attack: 0.03 },
  ],
  tones: [],
};

const FANFARE: SoundRecipe = {
  gain: 0.15,
  noises: [],
  tones: NOTES.flatMap((note, index) => [
    { at: index * 0.085, from: note, to: note * 0.998, length: 0.34 + index * 0.08, amp: 0.42, wave: 'triangle' as const },
    { at: index * 0.085, from: note / 2, to: note / 2, length: 0.2, amp: 0.18, wave: 'sine' as const },
  ]),
};

const seconds = (ms: number) => ms / 1000;

function quickSound(): SoundRecipe {
  const { enter, build } = DECK_SHOWS.quick;
  const burst = seconds(enter.burstAt);
  return mixSounds([
    [0, charge(seconds(build.pressAt), { start: 0.16, fade: 0.12 })],
    ...[0, 1, 2, 3].map((slot) => [seconds(deckLandAt(slot, DECK_SHOWS.quick)), land(slot)] as const),
    [seconds(build.contactAt), PRESS],
    [seconds(build.contactAt), BIRTH],
    ...[0, 1, 2].map((index) => [seconds(build.dealAt + index * 40), snap(index)] as const),
    [seconds(enter.flipAt) + 0.06, TURN],
    [burst, IMPACT],
    [burst + 0.06, FAN],
  ]);
}

const HEAVY_WAIT = 0.14;

function heavyCharge(length: number): { tones: SoundTone[]; noises: SoundNoise[] } {
  const attack = length * 0.97;
  const pulse = { from: 5, to: 24, depth: 0.55 };
  const rise = (from: number, amp: number, wave: SoundTone['wave'], start: number, beating = true): SoundTone => ({ at: HEAVY_WAIT, from, to: from * 4, length, amp, wave, attack, glide: 1, shape: { start, fade: 0.38, pulse: beating ? pulse : undefined } });
  return {
    tones: [rise(98, 0.2, 'triangle', 0.42), rise(148, 0.15, 'triangle', 0.4), rise(197, 0.12, 'triangle', 0.3, false), rise(440, 0.13, 'triangle', 0.5), rise(660, 0.07, 'sine', 0.4)],
    noises: [
      { at: HEAVY_WAIT, length, from: 700, to: 4200, amp: 0.36, q: 1.1, filter: 'bandpass', attack, shape: { start: 0.45, fade: 0.38, pulse } },
      { at: HEAVY_WAIT, length, from: 170, to: 620, amp: 0.42, q: 0.9, filter: 'lowpass', attack, shape: { start: 0.55, fade: 0.38 } },
    ],
  };
}

function heavySound(): SoundRecipe {
  const show = DECK_SHOWS.heavy;
  const birth = seconds(show.build.contactAt);
  const burst = seconds(show.enter.burstAt);
  const gather = seconds(show.build.streamsEnd);
  const energy = heavyCharge(birth - HEAVY_WAIT);
  const lands = NOTES.map((note, slot) => ({ note, at: seconds(deckLandAt(slot, show)) }));
  const swelling = { start: 0.05 };
  return {
    gain: 0.62,
    tones: [
      ...energy.tones,
      ...lands.flatMap(({ note, at }): SoundTone[] => [
        { at, from: note / 2, to: note / 2, length: 0.3, amp: 0.2, wave: 'triangle' },
        { at, from: note, to: note * 0.998, length: 0.34, amp: 0.1, wave: 'sine' },
        { at, from: note / 4, to: note / 5, length: 0.16, amp: 0.2, wave: 'triangle' },
      ]),
      { at: gather, from: 300, to: 1900, length: birth - gather, amp: 0.16, wave: 'triangle', attack: birth - gather - 0.02, glide: 1, shape: swelling },
      ...[294, 440, 587, 740, 880, 1175].map((note, i): SoundTone => ({ at: birth + i * 0.018, from: note, to: note * 1.002, length: 1 - i * 0.05, amp: 0.085 - i * 0.008, wave: i % 2 ? 'sine' : 'triangle', attack: 0.09 + i * 0.015, shape: swelling })),
      ...[1175, 1760, 1480, 2349, 1760, 2960, 2349, 3520].map((note, i): SoundTone => ({ at: birth + 0.03 + i * 0.042, from: note, to: note, length: 0.42 - i * 0.012, amp: 0.085 - i * 0.004, wave: 'sine', attack: SOFT })),
      { at: burst - 0.45, from: 220, to: 880, length: 0.45, amp: 0.09, wave: 'triangle', attack: 0.42, glide: 1, shape: swelling },
      { at: burst, from: 150, to: 42, length: 0.75, amp: 0.62, wave: 'sine', attack: 0.003 },
      { at: burst, from: 420, to: 120, length: 0.55, amp: 0.5, wave: 'triangle', attack: 0.003 },
      { at: burst, from: 620, to: 170, length: 0.24, amp: 0.24, wave: 'triangle', attack: 0.002 },
      { at: burst + 0.04, from: 74, to: 34, length: 1.1, amp: 0.3, wave: 'sine', attack: 0.02 },
      ...[587, 880, 1175, 1480, 1760, 2349].map((note, i): SoundTone => ({ at: burst + 0.12 + i * 0.055, from: note, to: note * 0.999, length: 1.15 - i * 0.05, amp: 0.1 - i * 0.008, wave: i % 2 ? 'sine' : 'triangle' })),
    ],
    noises: [
      ...energy.noises,
      { at: gather, length: birth - gather, from: 1300, to: 7200, amp: 0.34, q: 1, filter: 'bandpass', attack: birth - gather - 0.02, shape: swelling },
      ...lands.map(({ at }): SoundNoise => ({ at, length: 0.05, from: 2600, to: 1700, amp: 0.4, q: 1, filter: 'bandpass', attack: 0.002 })),
      { at: birth, length: 0.6, from: 5200, to: 8500, amp: 0.07, q: 0.7, filter: 'bandpass', attack: 0.12, shape: { start: 0.03 } },
      { at: burst - 0.7, length: 0.7, from: 450, to: 3400, amp: 0.24, q: 1, filter: 'bandpass', attack: 0.62, shape: { start: 0.04 } },
      { at: burst, length: 1.35, from: 6200, to: 190, amp: 0.62, q: 0.9, filter: 'lowpass', attack: 0.002 },
      { at: burst, length: 0.09, from: 1900, to: 900, amp: 0.6, q: 0.8, filter: 'bandpass', attack: 0.001 },
      ...Array.from({ length: 9 }, (_, i): SoundNoise => ({ at: burst + 0.22 + i * 0.075 + (i % 2) * 0.03, length: 0.03, from: 3600 - i * 190, to: 1900, amp: 0.17 - i * 0.013, q: 1.4, filter: 'bandpass', attack: 0.001 })),
    ],
  };
}

export function deckSoundRecipe(sound: DeckSound): SoundRecipe {
  if (sound === 'quick') return quickSound();
  if (sound === 'heavy') return heavySound();
  if (sound === 'pass') return PASS;
  const hit = seconds(DECK_FINALE.impactAt);
  return mixSounds([[0, charge(hit)], [hit, { ...IMPACT, gain: IMPACT.gain * 1.1 }], [hit + 0.13, FANFARE]]);
}
