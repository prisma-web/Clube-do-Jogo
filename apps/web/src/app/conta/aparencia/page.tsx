"use client";

import { useSyncExternalStore } from "react";
import { ThemeSelector } from "@/components/theme-selector";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Switch } from "@/components/ui/switch";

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
  const [reduceMotion, setReduceMotion] = useReduceMotion();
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
      </ListSection>
    </Page>
  );
}
