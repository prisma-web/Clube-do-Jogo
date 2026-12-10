"use client";

import { saveProfileTheme, queryKeys } from "@clube-do-jogo/data";
import { Check } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { ThemeColors } from "@/components/theme-selector";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryErrorMessage } from "@/lib/diary";
import { fetchPublicProfile, type PublicProfile } from "@clube-do-jogo/data";
import { getSelectableThemes, type ThemeId } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useDiary } from "./scope";

export function useOwnProfileTheme(enabled: boolean) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<PublicProfile | null>(
    queryKeys.diary.publicProfile(userId ?? ""),
    () => fetchPublicProfile(supabase, userId!),
    enabled && Boolean(userId) && !isDemo,
  );
}

export function ProfileThemeSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { supabase } = useDiary();
  const { unlockedThemeIds } = useApp();
  const toast = useToast();
  const card = useOwnProfileTheme(open);
  const current = card.data?.profile_theme ?? null;
  const options = [{ id: null, name: "Nenhum: cada um vê no próprio tema", colors: [] }, ...getSelectableThemes(unlockedThemeIds)];

  async function choose(theme: ThemeId | null) {
    if (!card.data || theme === current) return;
    const show = (value: string | null) => card.setData((profile) => (profile ? { ...profile, profile_theme: value } : null));
    show(theme);
    try {
      await saveProfileTheme(supabase, theme);
    } catch (error) {
      show(current);
      toast.show({ message: diaryErrorMessage(error, "Não foi possível mudar o tema do perfil."), tone: "error" });
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Tema do perfil">
      <p className="px-1 pb-3 pt-1 text-subhead text-label-2">
        Quem abre seu perfil vê o app neste tema enquanto estiver nele. Ao sair, volta ao tema de cada um.
      </p>
      <div role="radiogroup" aria-label="Tema do perfil" className="card divide-y divide-separator overflow-hidden">
        {options.map((option) => {
          const selected = option.id === current;
          return (
            <button
              key={option.id ?? "none"}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => void choose(option.id)}
              className="flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-fill-4 focus-visible:outline-offset-[-2px]"
            >
              <span className={cn("min-w-0 flex-1 text-body", selected ? "font-medium text-accent-text" : "text-label")}>{option.name}</span>
              <ThemeColors colors={option.colors} />
              <Check aria-hidden className={cn("size-5 shrink-0 text-accent-text", !selected && "invisible")} />
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
