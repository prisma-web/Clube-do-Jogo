import { DECK_PASS_RATE, DECK_PASS_TAKE_COUNT, deckPassTake, deckSoundRecipe, nextDeckPassTake, renderSound, type DeckOpening, type DeckSound, type DeckSynth } from "@clube-do-jogo/domain";
import { brandSoundsOn, bufferFor, play, SILENT, SOUND_RATE, type Playing, type Samples } from "./brand-sound";

const DECK_SOUNDS: readonly DeckSynth[] = ["quick", "heavy", "finale"];

let passTake = -1;

function deckBuffer(sound: DeckSynth | number): [string, Samples] {
  if (typeof sound === "number") return [`deck-pass-${sound}`, () => ({ samples: deckPassTake(sound), rate: DECK_PASS_RATE })];
  return [`deck-${sound}`, () => ({ samples: renderSound(deckSoundRecipe(sound), SOUND_RATE), rate: SOUND_RATE })];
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
