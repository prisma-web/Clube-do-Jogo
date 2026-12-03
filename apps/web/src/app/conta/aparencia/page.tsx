"use client";

import { useSyncExternalStore } from "react";
import { ThemeSelector } from "@/components/theme-selector";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { useRatingScale } from "@/hooks/use-rating-scale";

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

export default function AppearanceSettings() {
  const [scale, setScale] = useRatingScale();
  const [reduceMotion, setReduceMotion] = useReduceMotion();
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Aparência" />
      <ThemeSelector />
      <ListSection title="Exibição">
        <ListRow
          title="Escala das notas"
          trailing={
            <Segmented
              label="Escala das notas"
              size="sm"
              value={String(scale) as "10" | "5"}
              onChange={(value) => setScale(value === "5" ? 5 : 10)}
              options={[
                { value: "10", label: "0–10" },
                { value: "5", label: "5 estrelas" },
              ]}
            />
          }
        />
        <ListRow
          title="Reduzir movimento"
          subtitle="Troca deslizes e zooms por dissolves"
          trailing={<Switch label="Reduzir movimento" checked={reduceMotion} onCheckedChange={setReduceMotion} />}
        />
      </ListSection>
    </Page>
  );
}
