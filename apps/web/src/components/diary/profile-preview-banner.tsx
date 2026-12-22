"use client";

import { useOwnPrivacy } from "@clube-do-jogo/client";
import { DEFAULT_ACCOUNT_PREFERENCES } from "@clube-do-jogo/data";
import { Check, ChevronDown, Eye } from "lucide-react";
import Link from "@/components/app-link";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { audienceCode, previewAudience, previewLibraryNote, profileLabels, type ProfileAudience } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";
import { AUDIENCES } from "./profile-audience";

export function ProfilePreviewBanner({
  audience,
  onChange,
  onLeave,
}: {
  audience: ProfileAudience;
  onChange: (audience: ProfileAudience) => void;
  onLeave: () => void;
}) {
  const preferences = useOwnPrivacy(true).data;
  const current = previewAudience(audience);
  const closed = preferences?.profile_locked && !audience.follower;
  return (
    <div role="region" aria-label="Visualização como visitante" className="page-bleed rounded-card bg-fill-3 px-3.5 py-3 max-[900px]:mt-12 min-[900px]:flex min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:px-[var(--page-x)] min-[900px]:py-1.5">
      <div className="flex min-h-11 items-center gap-2 min-[900px]:contents">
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
        <button type="button" onClick={onLeave} className="hit ml-auto shrink-0 min-[900px]:order-last min-[900px]:min-h-11 rounded-button px-1 text-subhead font-semibold text-accent-text">
          Sair
        </button>
      </div>
      <p className="pb-0.5 pl-6 text-footnote text-label-2 min-[900px]:p-0">{closed ? profileLabels.previewClosed : current.hint}</p>
      <p className={cn("mt-1.5 pl-6 text-footnote text-label-2 min-[900px]:m-0 min-[900px]:p-0", !preferences && "invisible")} aria-hidden={preferences ? undefined : true}>
        {previewLibraryNote(preferences ?? DEFAULT_ACCOUNT_PREFERENCES)}{" "}
        <Link href="/conta/privacidade" tabIndex={preferences ? undefined : -1} className="font-semibold text-accent-text">
          Privacidade
        </Link>
      </p>
    </div>
  );
}
