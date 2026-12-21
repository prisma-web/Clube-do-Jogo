import { brandPlimRecipe } from './brand-motion';
import { DECK_BUILD, DECK_FINALE, deckLandAt } from './deck-opening';
import { QUICK_DECK_ENTRANCE as E } from './quick-voting-card';
import { mixSounds, type SoundRecipe } from './sound';

export type DeckSound = 'build' | 'impact' | 'finale';

const NOTES = [1175, 1568, 1760, 2349] as const;
const SOFT = 0.004;

function charge(seconds: number): SoundRecipe {
  return {
    gain: 0.3,
    noises: [{ at: 0, length: seconds, from: 260, to: 2100, amp: 0.32, q: 1.6, filter: 'bandpass', attack: seconds * 0.92 }],
    tones: [{ at: 0, from: 130, to: 560, length: seconds * 1.02, amp: 0.16, wave: 'triangle', attack: seconds * 0.9 }],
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
  noises: [{ at: 0, length: 0.17, from: 3200, to: 380, amp: 0.55, q: 1.07, filter: 'lowpass', attack: 0.002 }],
  tones: [
    { at: 0, from: 165, to: 52, length: 0.26, amp: 0.85, wave: 'sine', attack: 0.003 },
    { at: 0, from: 430, to: 150, length: 0.13, amp: 0.42, wave: 'triangle', attack: 0.003 },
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

const FANFARE: SoundRecipe = {
  gain: 0.15,
  noises: [],
  tones: NOTES.flatMap((note, index) => [
    { at: index * 0.085, from: note, to: note * 0.998, length: 0.34 + index * 0.08, amp: 0.42, wave: 'triangle' as const },
    { at: index * 0.085, from: note / 2, to: note / 2, length: 0.2, amp: 0.18, wave: 'sine' as const },
  ]),
};

const seconds = (ms: number) => ms / 1000;

export function deckSoundRecipe(sound: DeckSound): SoundRecipe {
  if (sound === 'impact') return mixSounds([[0, IMPACT], [0.06, FAN]]);
  if (sound === 'finale') {
    const hit = seconds(DECK_FINALE.impactAt);
    return mixSounds([[0, charge(hit)], [hit, { ...IMPACT, gain: IMPACT.gain * 1.1 }], [hit + 0.13, FANFARE]]);
  }
  const b = DECK_BUILD;
  return mixSounds([
    [0, charge(seconds(b.pressAt))],
    ...[0, 1, 2, 3].map((slot) => [seconds(deckLandAt(slot)), land(slot)] as const),
    [seconds(b.contactAt), PRESS],
    [seconds(b.contactAt), BIRTH],
    ...[0, 1, 2].map((index) => [seconds(b.dealAt + index * 40), snap(index)] as const),
    [seconds(E.flipAt) + 0.06, TURN],
  ]);
}
