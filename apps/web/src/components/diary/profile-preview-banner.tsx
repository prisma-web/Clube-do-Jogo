"use client";

import { DEFAULT_ACCOUNT_PREFERENCES, fetchAccountPreferences, type AccountPreferences, queryKeys } from "@clube-do-jogo/data";
import { Check, ChevronDown, Eye } from "lucide-react";
import Link from "@/components/app-link";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { audienceCode, previewAudience, previewLibraryNote, profileLabels, type ProfileAudience } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";
import { AUDIENCES } from "./profile-audience";
import { useDiary } from "./scope";


function usePreferences() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<AccountPreferences>(
    queryKeys.accountPreferences(userId),
    () => (isDemo ? Promise.resolve(DEFAULT_ACCOUNT_PREFERENCES) : fetchAccountPreferences(supabase, userId!)),
    Boolean(userId),
    { staleTime: 0 },
  );
}

export function ProfilePreviewBanner({
  audience,
  onChange,
  onLeave,
}: {
  audience: ProfileAudience;
  onChange: (audience: ProfileAudience) => void;
  onLeave: () => void;
}) {
  const preferences = usePreferences().data;
  const current = previewAudience(audience);
  const closed = preferences?.profile_locked && !audience.follower;
  return (
    <div role="region" aria-label="Visualização como visitante" className="rounded-card bg-fill-3 px-3.5 py-3 max-[900px]:mt-12">
      <div className="flex min-h-11 items-center gap-2">
        <Eye aria-hidden className="size-4 shrink-0 text-label-2" />
        <span className="min-w-0 truncate text-subhead text-label-2">
          <span className="sm:hidden">Como</span>
          <span className="max-sm:hidden">Vendo como</span>
        </span>
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={`Visitante: ${current.label}. Trocar`}
              className="hit inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-button px-1 text-subhead font-semibold text-accent-text hover:bg-fill-4"
            >
              <span>{current.label}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0" />
            </button>
          </MenuTrigger>
          <MenuContent align="start">
            {AUDIENCES.map((entry) => {
              const selected = audienceCode(entry.audience) === audienceCode(audience);
              return (
                <MenuItem
                  key={audienceCode(entry.audience)}
                  aria-checked={selected}
                  role="menuitemradio"
                  icon={selected ? <Check /> : <span className="block size-[1.15em]" />}
                  onSelect={() => onChange(entry.audience)}
                >
                  {entry.label}
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
        <button type="button" onClick={onLeave} className="hit ml-auto shrink-0 rounded-button px-1 text-subhead font-semibold text-accent-text">
          Sair
        </button>
      </div>
      <p className="pb-0.5 pl-6 text-footnote text-label-2">{closed ? profileLabels.previewClosed : current.hint}</p>
      <p className={cn("mt-1.5 pl-6 text-footnote text-label-2", !preferences && "invisible")} aria-hidden={preferences ? undefined : true}>
        {previewLibraryNote(preferences ?? DEFAULT_ACCOUNT_PREFERENCES)}{" "}
        <Link href="/conta/privacidade" tabIndex={preferences ? undefined : -1} className="font-semibold text-accent-text">
          Privacidade
        </Link>
      </p>
    </div>
  );
}
