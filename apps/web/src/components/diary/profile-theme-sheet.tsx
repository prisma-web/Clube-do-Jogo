"use client";

import { useClientSession, useOwnShowcaseActions, usePublicProfile } from "@clube-do-jogo/client";
import { Check } from "lucide-react";
import { profileLabels } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { ThemeColors } from "@/components/theme-selector";
import { Sheet } from "@/components/ui/sheet";
import { getSelectableThemes, type ThemeId } from "@/lib/themes";
import { cn } from "@/lib/utils";

export function useOwnProfileTheme(enabled: boolean) {
  const { userId } = useClientSession();
  return usePublicProfile(userId ?? "", enabled);
}

export function ProfileThemeSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { unlockedThemeIds } = useAppPick("unlockedThemeIds");
  const { setTheme } = useOwnShowcaseActions();
  const card = useOwnProfileTheme(open);
  const current = card.data?.profile_theme ?? null;
  const options = [{ id: null, name: profileLabels.themeNone, colors: [] }, ...getSelectableThemes(unlockedThemeIds)];

  async function choose(theme: ThemeId | null) {
    if (!card.data || theme === current) return;
    await setTheme(theme, current);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={profileLabels.profileTheme}>
      <p className="px-1 pb-3 pt-1 text-subhead text-label-2">{profileLabels.themeHint}</p>
      <div role="radiogroup" aria-label={profileLabels.profileTheme} className="card divide-y divide-separator overflow-hidden">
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
