import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { BRAND_SOUND_PREF, brandSoundLevel, brandStrikeHaptic, type BrandSoundLevel, type DeckSound } from '@clube-do-jogo/domain';
import { getPref, usePref } from '@/lib/prefs';
import normal from '../../assets/sounds/plim-normal.wav';
import medium from '../../assets/sounds/plim-medium.wav';
import strong from '../../assets/sounds/plim-strong.wav';
import deckBuild from '../../assets/sounds/deck-build.wav';
import deckFinale from '../../assets/sounds/deck-finale.wav';
import deckImpact from '../../assets/sounds/deck-impact.wav';
import { haptic } from './haptics';

type Sound = BrandSoundLevel | DeckSound;

const SOURCES: Record<Sound, number> = { normal, medium, strong, build: deckBuild, impact: deckImpact, finale: deckFinale };
const CLICKS: readonly Sound[] = ['normal', 'medium', 'strong'];
const DECK: readonly Sound[] = ['build', 'impact', 'finale'];
const players = new Map<Sound, AudioPlayer>();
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
  void player.seekTo(0).catch(() => undefined);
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

export function brandStrike(charge = 0) {
  playPlim(charge);
  haptic[brandStrikeHaptic(charge)]();
}
