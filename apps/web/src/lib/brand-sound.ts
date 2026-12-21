import { BRAND_SOUND_PREF, DECK_PASS_RATE, DECK_PASS_TAKE_COUNT, brandPlimRecipe, deckPassTake, deckSoundRecipe, nextDeckPassTake, renderSound, type DeckOpening, type DeckSound, type DeckSynth } from "@clube-do-jogo/domain";

export const BRAND_SOUND_EVENT = "clube-do-jogo:sounds-change";

type WebkitWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

const FADE_SECONDS = 0.05;
const RATE = 44100;
const DECK_SOUNDS: readonly DeckSynth[] = ["quick", "heavy", "finale"];

let context: AudioContext | null = null;
const buffers = new Map<string, AudioBuffer>();

export function brandSoundsOn() {
  try {
    return window.localStorage.getItem(BRAND_SOUND_PREF) !== "false";
  } catch {
    return true;
  }
}

export function setBrandSounds(on: boolean) {
  window.localStorage.setItem(BRAND_SOUND_PREF, String(on));
  window.dispatchEvent(new Event(BRAND_SOUND_EVENT));
}

function audio() {
  if (context && context.state !== "closed") return context;
  const AudioContextClass = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
  context = AudioContextClass ? new AudioContextClass() : null;
  return context;
}

type Samples = () => { samples: Float32Array; rate: number };

function bufferFor(name: string, make: Samples) {
  const known = buffers.get(name);
  if (known) return known;
  const { samples, rate } = make();
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: rate });
  buffer.getChannelData(0).set(samples);
  buffers.set(name, buffer);
  return buffer;
}

export interface Playing {
  stop: () => void;
  position: () => number | null;
}

const SILENT: Playing = { stop: () => {}, position: () => null };

function play(name: string, make: Samples): Playing {
  const a = brandSoundsOn() ? audio() : null;
  if (!a) return SILENT;
  if (a.state === "suspended") void a.resume();
  const source = a.createBufferSource();
  const level = a.createGain();
  source.buffer = bufferFor(name, make);
  source.connect(level).connect(a.destination);
  const startAt = a.currentTime + 0.005;
  source.start(startAt);
  return {
    stop: () => {
      level.gain.setValueAtTime(1, a.currentTime);
      level.gain.linearRampToValueAtTime(0, a.currentTime + FADE_SECONDS);
      source.stop(a.currentTime + FADE_SECONDS);
    },
    position: () => (a.state === "running" ? (a.currentTime - startAt - (a.outputLatency || 0)) * 1000 : null),
  };
}

export function playPlim(charge = 0) {
  const level = Math.round(charge * 20) / 20;
  play(`plim-${level}`, () => ({ samples: renderSound(brandPlimRecipe(level), RATE), rate: RATE }));
}

let passTake = -1;

function deckBuffer(sound: DeckSynth | number): [string, Samples] {
  if (typeof sound === "number") return [`deck-pass-${sound}`, () => ({ samples: deckPassTake(sound), rate: DECK_PASS_RATE })];
  return [`deck-${sound}`, () => ({ samples: renderSound(deckSoundRecipe(sound), RATE), rate: RATE })];
}

export function warmDeckSounds() {
  if (!brandSoundsOn() || typeof AudioBuffer === "undefined") return;
  const sounds = [...DECK_SOUNDS, ...Array.from({ length: DECK_PASS_TAKE_COUNT }, (_, take) => take)];
  sounds.forEach((sound, index) => setTimeout(() => bufferFor(...deckBuffer(sound)), index * 60));
}

function playDeck(sound: DeckSound): Playing {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return SILENT;
  if (sound !== "pass") return play(...deckBuffer(sound));
  passTake = nextDeckPassTake(passTake);
  return play(...deckBuffer(passTake));
}

export const playDeckSound = (sound: Exclude<DeckSound, DeckOpening>) => playDeck(sound).stop;

export const playOpening = (opening: DeckOpening) => playDeck(opening);

export function vibrate(ms: number) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
}
