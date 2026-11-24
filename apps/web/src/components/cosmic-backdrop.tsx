'use client';

import { useEffect, useState } from 'react';
import { COSMIC_BACKDROP_EVENT, getCosmicBackdrop, type CosmicBackdropMode } from '@/lib/cosmic-backdrop';
import { useApp } from './app-provider';
import { CosmicHearthScene } from './cosmic-hearth-scene';
import { CosmicSpaceflight } from './cosmic-spaceflight';

/** The Fogueira Cósmica scene; nothing is mounted under the other themes (its animations and timers stay off). */
export function CosmicBackdrop() {
  const { theme } = useApp();
  const [mode, setMode] = useState<CosmicBackdropMode>('hearth');

  useEffect(() => {
    const sync = () => setMode(getCosmicBackdrop());
    sync();
    window.addEventListener(COSMIC_BACKDROP_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COSMIC_BACKDROP_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.cosmicBackdrop = mode;
    return () => { delete document.documentElement.dataset.cosmicBackdrop; };
  }, [mode]);

  if (theme !== 'cosmic-campfire') return null;
  return mode === 'spaceflight' ? <CosmicSpaceflight /> : <CosmicHearthScene />;
}
