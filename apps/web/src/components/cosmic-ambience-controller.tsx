'use client';

import { useEffect } from 'react';
import { COSMIC_AMBIENCE_EVENT, COSMIC_AMBIENCE_VOLUME_EVENT, isCosmicAmbienceEnabled, setCosmicAmbienceSuspended, startCosmicAmbience, stopCosmicAmbience } from '@/lib/cosmic-ambience';
import { COSMIC_BACKDROP_EVENT, getCosmicBackdrop } from '@/lib/cosmic-backdrop';
import { setCosmicSignalsSuspended } from '@/lib/cosmic-sound';
import { useApp } from './app-provider';

export function CosmicAmbienceController() {
  const { theme, ownTheme } = useApp();
  const audible = theme === 'cosmic-campfire' && ownTheme === theme;

  useEffect(() => {
    if (!audible) {
      stopCosmicAmbience();
      return;
    }
    const sync = () => {
      if (isCosmicAmbienceEnabled()) startCosmicAmbience(getCosmicBackdrop());
      else stopCosmicAmbience();
    };
    const suspend = () => {
      setCosmicAmbienceSuspended(document.hidden);
      setCosmicSignalsSuspended(document.hidden);
    };
    sync();
    document.addEventListener('visibilitychange', suspend);
    window.addEventListener(COSMIC_AMBIENCE_EVENT, sync);
    window.addEventListener(COSMIC_AMBIENCE_VOLUME_EVENT, sync);
    window.addEventListener(COSMIC_BACKDROP_EVENT, sync);
    window.addEventListener('pointerdown', sync, { passive: true });
    window.addEventListener('keydown', sync);
    return () => {
      document.removeEventListener('visibilitychange', suspend);
      window.removeEventListener(COSMIC_AMBIENCE_EVENT, sync);
      window.removeEventListener(COSMIC_AMBIENCE_VOLUME_EVENT, sync);
      window.removeEventListener(COSMIC_BACKDROP_EVENT, sync);
      window.removeEventListener('pointerdown', sync);
      window.removeEventListener('keydown', sync);
      stopCosmicAmbience();
    };
  }, [audible]);

  return null;
}
