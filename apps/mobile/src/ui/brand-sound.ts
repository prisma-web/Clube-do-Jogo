import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { BRAND_SOUND_PREF, brandSoundLevel, brandStrikeHaptic, type BrandSoundLevel } from '@clube-do-jogo/domain';
import { getPref, usePref } from '@/lib/prefs';
import normal from '../../assets/sounds/plim-normal.wav';
import medium from '../../assets/sounds/plim-medium.wav';
import strong from '../../assets/sounds/plim-strong.wav';
import { haptic } from './haptics';

const SOURCES: Record<BrandSoundLevel, number> = { normal, medium, strong };
let players: Record<BrandSoundLevel, AudioPlayer> | null = null;

function loaded() {
  if (!players) {
    void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined);
    players = { normal: createAudioPlayer(SOURCES.normal), medium: createAudioPlayer(SOURCES.medium), strong: createAudioPlayer(SOURCES.strong) };
  }
  return players;
}

export const useBrandSounds = () => usePref<boolean>(BRAND_SOUND_PREF, true);

export function warmBrandSound() {
  if (getPref(BRAND_SOUND_PREF, true)) loaded();
}

export function playPlim(charge = 0) {
  if (!getPref(BRAND_SOUND_PREF, true)) return;
  const player = loaded()[brandSoundLevel(charge)];
  void player.seekTo(0).catch(() => undefined);
  player.play();
}

export function brandStrike(charge = 0) {
  playPlim(charge);
  haptic[brandStrikeHaptic(charge)]();
}
