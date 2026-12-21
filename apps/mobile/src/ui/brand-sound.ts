import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { BRAND_SOUND_PREF, brandSoundLevel, brandStrikeHaptic, type BrandSoundLevel, type DeckOpening, type DeckSound } from '@clube-do-jogo/domain';
import { getPref, usePref } from '@/lib/prefs';
import normal from '../../assets/sounds/plim-normal.wav';
import medium from '../../assets/sounds/plim-medium.wav';
import strong from '../../assets/sounds/plim-strong.wav';
import deckFinale from '../../assets/sounds/deck-finale.wav';
import deckHeavy from '../../assets/sounds/deck-heavy.wav';
import deckPass from '../../assets/sounds/deck-pass.wav';
import deckQuick from '../../assets/sounds/deck-quick.wav';
import { haptic } from './haptics';

type Sound = BrandSoundLevel | DeckSound;

const SOURCES: Record<Sound, number> = { normal, medium, strong, quick: deckQuick, heavy: deckHeavy, finale: deckFinale, pass: deckPass };
const CLICKS: readonly Sound[] = ['normal', 'medium', 'strong'];
const DECK: readonly Sound[] = ['quick', 'heavy', 'finale', 'pass'];
const players = new Map<Sound, AudioPlayer>();
const START_WAIT_MS = 250;
const START_POLL_MS = 12;
const LISTEN_MS = 100;
const AHEAD_MS = 150;
let ready = false;

function loaded(sound: Sound): AudioPlayer {
  if (!ready) {
    ready = true;
    void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined);
  }
  const player = players.get(sound) ?? createAudioPlayer(SOURCES[sound]);
  players.set(sound, player);
  return player;
}

const soundsOn = () => getPref(BRAND_SOUND_PREF, true);

function play(sound: Sound): AudioPlayer | null {
  if (!soundsOn()) return null;
  const player = loaded(sound);
  if (player.currentTime > 0) void player.seekTo(0).catch(() => undefined);
  player.play();
  return player;
}

export const useBrandSounds = () => usePref<boolean>(BRAND_SOUND_PREF, true);

export function warmBrandSound() {
  if (soundsOn()) CLICKS.forEach(loaded);
}

export function warmDeckSounds() {
  if (soundsOn()) DECK.forEach(loaded);
}

export function playPlim(charge = 0) {
  play(brandSoundLevel(charge));
}

export function playDeckSound(sound: DeckSound): () => void {
  const player = play(sound);
  return () => player?.pause();
}

export function playOpening(opening: DeckOpening, begin: (at: number) => void, heard: (at: number) => void): () => void {
  const player = play(opening);
  if (!player) {
    begin(0);
    return () => undefined;
  }
  const asked = Date.now();
  let timer: ReturnType<typeof setTimeout>;
  const position = () => {
    const at = player.currentTime * 1000;
    return at > 0 && at < Date.now() - asked + AHEAD_MS ? at : null;
  };
  const listen = () => {
    const at = position();
    if (at !== null) heard(at);
    timer = setTimeout(listen, LISTEN_MS);
  };
  const wait = () => {
    const at = position();
    if (at === null && Date.now() - asked < START_WAIT_MS) {
      timer = setTimeout(wait, START_POLL_MS);
      return;
    }
    begin(at ?? 0);
    timer = setTimeout(listen, LISTEN_MS);
  };
  wait();
  return () => {
    clearTimeout(timer);
    player.pause();
  };
}

export function brandStrike(charge = 0) {
  playPlim(charge);
  haptic[brandStrikeHaptic(charge)]();
}
