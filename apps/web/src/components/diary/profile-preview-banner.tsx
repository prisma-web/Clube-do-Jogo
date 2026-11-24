"use client";

import { Check, ChevronDown, Eye } from "lucide-react";
import Link from "@/components/app-link";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { audienceCode, type ProfileAudience } from "@/lib/diary";
import { AUDIENCES } from "./profile-audience";
import { useDiary } from "./scope";

/** Your library's visibility (`account_preferences.library_visibility`, "private" when never chosen). */
function useLibraryVisibility() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<string>(
    `account:library-visibility:${userId}`,
    async () => {
      if (isDemo) return "club_members";
      const { data } = await supabase.from("account_preferences").select("library_visibility").eq("user_id", userId!).maybeSingle();
      return (data?.library_visibility as string | undefined) || "private";
    },
    Boolean(userId),
  );
}

/**
 * The bar over "Ver como os outros veem": who is being imagined (a menu of the four audiences the
 * database's rules tell apart), what that visitor gets, and "Sair". When the library is closed it
 * says why the favorites and the backdrop are missing, with the way to open it.
 */
export function ProfilePreviewBanner({
  audience,
  onChange,
  onLeave,
}: {
  audience: ProfileAudience;
  onChange: (audience: ProfileAudience) => void;
  onLeave: () => void;
}) {
  const library = useLibraryVisibility();
  const current = AUDIENCES.find((entry) => audienceCode(entry.audience) === audienceCode(audience)) ?? AUDIENCES[0];
  const closed = library.data === "private";
  return (
    <div role="region" aria-label="Visualização como visitante" className="rounded-card bg-fill-3 px-3.5 py-3">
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
      <p className="pb-0.5 pl-6 text-footnote text-label-2">{current.hint}</p>
      {library.data && (closed || !audience.member) && (
        <p className="mt-1.5 pl-6 text-footnote text-label-2">
          {closed ? (
            <>
              Sua biblioteca está como “Somente eu”: favoritos, fundo do perfil e jogos não aparecem para ninguém.{" "}
              <Link href="/conta" className="font-semibold text-accent-text">
                Mudar
              </Link>
            </>
          ) : (
            "Favoritos, fundo do perfil e jogos só aparecem para quem está nos seus clubes."
          )}
        </p>
      )}
    </div>
  );
}
