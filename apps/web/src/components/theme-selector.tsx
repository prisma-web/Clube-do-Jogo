'use client';

import { useEffect, useState } from 'react';
import { Check, Palette, Volume2 } from 'lucide-react';
import { getSelectableThemes } from '@/lib/themes';
import { COSMIC_AMBIENCE_EVENT, COSMIC_AMBIENCE_VOLUME_EVENT, getCosmicAmbienceVolume, isCosmicAmbienceEnabled, setCosmicAmbienceEnabled, setCosmicAmbienceVolume } from '@/lib/cosmic-ambience';
import { COSMIC_BACKDROP_EVENT, getCosmicBackdrop, setCosmicBackdrop, type CosmicBackdropMode } from '@/lib/cosmic-backdrop';
import { COSMIC_SOUND_EVENT, isCosmicSoundEnabled, playCosmicSignal, setCosmicSoundEnabled } from '@/lib/cosmic-sound';
import { cn } from '@/lib/utils';
import { useApp } from './app-provider';
import { ListRow, ListSection } from './ui/list';
import { Segmented } from './ui/segmented';
import { Sheet } from './ui/sheet';
import { Switch } from './ui/switch';

function ThemeColors({ colors, className }: { colors: readonly string[]; className?: string }) {
  return (
    <span className={cn('flex gap-1.5', className)} aria-hidden="true">
      {colors.map((color) => (
        <span key={color} className="size-5 rounded-full shadow-[inset_0_0_0_1px_var(--separator)]" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

export function ThemeSelector() {
  const [choosing, setChoosing] = useState(false);
  const { theme, setTheme, unlockedThemeIds } = useApp();
  const selectableThemes = getSelectableThemes(unlockedThemeIds);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [ambienceEnabled, setAmbienceEnabled] = useState(false);
  const [ambienceVolume, setAmbienceVolumeState] = useState(0.8);
  const [backdrop, setBackdropState] = useState<CosmicBackdropMode>('hearth');

  useEffect(() => {
    const syncSound = () => setSoundEnabled(isCosmicSoundEnabled());
    syncSound();
    window.addEventListener(COSMIC_SOUND_EVENT, syncSound);
    window.addEventListener('storage', syncSound);
    return () => {
      window.removeEventListener(COSMIC_SOUND_EVENT, syncSound);
      window.removeEventListener('storage', syncSound);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      setAmbienceEnabled(isCosmicAmbienceEnabled());
      setAmbienceVolumeState(getCosmicAmbienceVolume());
      setBackdropState(getCosmicBackdrop());
    };
    sync();
    window.addEventListener(COSMIC_AMBIENCE_EVENT, sync);
    window.addEventListener(COSMIC_AMBIENCE_VOLUME_EVENT, sync);
    window.addEventListener(COSMIC_BACKDROP_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COSMIC_AMBIENCE_EVENT, sync);
      window.removeEventListener(COSMIC_AMBIENCE_VOLUME_EVENT, sync);
      window.removeEventListener(COSMIC_BACKDROP_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggleSound = (next: boolean) => {
    setCosmicSoundEnabled(next);
    setSoundEnabled(next);
    if (next) playCosmicSignal('enable');
  };

  const selectBackdrop = (mode: CosmicBackdropMode) => {
    setCosmicBackdrop(mode);
    setBackdropState(mode);
  };

  const ambienceLabel = backdrop === 'hearth' ? 'Fogueira ambiente' : 'Ambiente espacial';
  const toggleAmbience = (next: boolean) => {
    setCosmicAmbienceEnabled(next);
    setAmbienceEnabled(next);
  };

  const changeAmbienceVolume = (value: number) => {
    const next = value / 100;
    setCosmicAmbienceVolume(next);
    setAmbienceVolumeState(next);
  };

  const current = selectableThemes.find((option) => option.id === theme);
  return (
    <ListSection title="Tema">
      <ListRow
        title={current?.name ?? "Padrão"}
        trailing={current && <ThemeColors colors={current.colors} />}
      />
      <ListRow
        leading={<Palette className="size-5 text-accent-text" />}
        title={<span className="text-accent-text">Trocar tema</span>}
        onClick={() => setChoosing(true)}
      />
      <Sheet open={choosing} onOpenChange={setChoosing} title="Tema">
        <div role="radiogroup" aria-label="Tema visual" className="grid grid-cols-2 gap-2 pt-1">
          {selectableThemes.map((option) => {
            const selected = option.id === theme;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(option.id)}
                className={cn(
                  "relative min-w-0 overflow-hidden rounded-control p-3 text-left transition-colors duration-150",
                  selected
                    ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent)]"
                    : "bg-fill-4 hover:bg-fill-3",
                )}
              >
                {selected && (
                  <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-accent-solid text-accent-fg">
                    <Check aria-hidden className="size-3.5" />
                  </span>
                )}
                <ThemeColors colors={option.colors} className="mb-2" />
                <span className="block truncate pr-7 text-subhead font-semibold text-label">{option.name}</span>
              </button>
            );
          })}
        </div>
      </Sheet>
      {theme === "cosmic-campfire" && (
        <li className="space-y-3 p-3">
          <Segmented
            label="Plano de fundo da Fogueira Cósmica"
            value={backdrop}
            onChange={selectBackdrop}
            className="flex w-full"
            options={[
              { value: "hearth", label: "Recanto" },
              { value: "spaceflight", label: "Travessia" },
            ]}
          />
          <ul className="divide-y divide-separator overflow-hidden rounded-control bg-fill-4">
            <ListRow
              title={ambienceLabel}
              subtitle={backdrop === "hearth" ? "Crepitar baixo e orgânico" : "Um vazio calmo e inquietante"}
              trailing={<Switch label={ambienceLabel} checked={ambienceEnabled} onCheckedChange={toggleAmbience} />}
            />
            <li className="flex min-h-11 items-center gap-3 px-4 text-label-2">
              <Volume2 aria-hidden className="size-4 shrink-0" />
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={Math.round(ambienceVolume * 100)}
                onChange={(event) => changeAmbienceVolume(Number(event.target.value))}
                aria-label="Volume do som ambiente"
                className="cosmic-volume-slider min-w-0 flex-1"
              />
              <span className="tabular w-10 text-right text-footnote">{Math.round(ambienceVolume * 100)}%</span>
            </li>
            <ListRow
              title="Sons do comunicador"
              subtitle="Sinais em todos os controles interativos"
              trailing={<Switch label="Sons do comunicador" checked={soundEnabled} onCheckedChange={toggleSound} />}
            />
          </ul>
        </li>
      )}
    </ListSection>
  );
}
