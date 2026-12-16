"use client";

import { useSyncExternalStore } from "react";
import { BRAND_SOUND_COPY } from "@clube-do-jogo/domain";
import { ThemeSelector } from "@/components/theme-selector";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Switch } from "@/components/ui/switch";
import { BRAND_SOUND_EVENT, brandSoundsOn, setBrandSounds } from "@/lib/brand-sound";

const motionEvent = "clube-reduce-motion";
function useReduceMotion() {
  const enabled = useSyncExternalStore(
    (callback) => {
      window.addEventListener(motionEvent, callback);
      return () => window.removeEventListener(motionEvent, callback);
    },
    () => localStorage.getItem("clube-do-jogo:reduce-motion") === "true",
    () => false,
  );
  const set = (value: boolean) => {
    document.documentElement.dataset.reduceMotion = value ? "true" : "false";
    localStorage.setItem("clube-do-jogo:reduce-motion", String(value));
    window.dispatchEvent(new Event(motionEvent));
  };
  return [enabled, set] as const;
}

function useBrandSounds() {
  const enabled = useSyncExternalStore(
    (callback) => {
      window.addEventListener(BRAND_SOUND_EVENT, callback);
      return () => window.removeEventListener(BRAND_SOUND_EVENT, callback);
    },
    brandSoundsOn,
    () => true,
  );
  return [enabled, setBrandSounds] as const;
}

export default function AppearanceSettings() {
  const [reduceMotion, setReduceMotion] = useReduceMotion();
  const [sounds, setSounds] = useBrandSounds();
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Aparência" />
      <ThemeSelector />
      <ListSection title="Exibição">
        <ListRow
          title="Reduzir movimento"
          subtitle="Menos deslizes e zooms"
          trailing={<Switch label="Reduzir movimento" checked={reduceMotion} onCheckedChange={setReduceMotion} />}
        />
        <ListRow
          title={BRAND_SOUND_COPY.title}
          subtitle={BRAND_SOUND_COPY.subtitle}
          trailing={<Switch label={BRAND_SOUND_COPY.title} checked={sounds} onCheckedChange={setSounds} />}
        />
      </ListSection>
    </Page>
  );
}
