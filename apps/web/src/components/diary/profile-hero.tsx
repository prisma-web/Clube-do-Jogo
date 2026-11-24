"use client";

import { useState } from "react";
import { ChevronLeft, Ellipsis, Eye, Heart, Palette, Pencil, Share2 } from "lucide-react";
import { backdropFraming, backdropGames, backdropIntensity, backdropTone, FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import { overMediaButton } from "@/components/game-hero";
import { IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useAppBack } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import {
  DEFAULT_SHOWCASE,
  fetchProfileShowcase,
  saveProfileShowcase,
  showcaseKey,
  type ProfileShowcase,
} from "@/lib/profile-showcase";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { ProfileBackdrop } from "./profile-backdrop";
import { useProfileStats } from "./profile-diary-sections";
import { personal, useDiary } from "./scope";
import { ShowcaseEditor } from "./showcase-editor";

/**
 * The top of a profile, in three bands that share one art direction:
 *
 * 1. the backdrop cut from the favorite covers (profiles.backdrop_*), with nothing on it but the
 *    back button and the "⋯" menu in its corners;
 * 2. the identity (`identity`: avatar, name, short bio, Seguir), centered, the avatar overlapping
 *    only the part where the backdrop dissolves;
 * 3. the favorites as a hand of cards, before anything else of the diary.
 *
 * Without favorites there is no backdrop and the identity starts the page. The highlights and the
 * backdrop's favorites follow the profile, not the library: whoever opens the profile sees them
 * exactly as the person set them (20261130060000_public_profiles.sql). `mine` is the
 * owner looking at their own profile (not "as others see it"): the menu then edits the profile,
 * the favorites and the showcase, and offers the visitor's view.
 */
export const ProfileHero = personal(function ProfileHero({
  profileId,
  mine,
  identity,
  backHref,
  onEditProfile,
  onPreview,
}: {
  profileId: string;
  mine: boolean;
  identity: React.ReactNode;
  /** Shows a back button that falls back to this address. */
  backHref?: string;
  onEditProfile?: () => void;
  onPreview?: () => void;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const toast = useToast();
  const stats = useProfileStats(profileId);
  const favorites = useFavorites(profileId);
  const showcase = useStaleQuery<ProfileShowcase>(
    showcaseKey(profileId),
    () => (isDemo ? Promise.resolve(DEFAULT_SHOWCASE) : fetchProfileShowcase(supabase, profileId)),
  );
  const [editingFavorites, setEditingFavorites] = useState(false);
  const [editingShowcase, setEditingShowcase] = useState(false);
  const goBack = useAppBack(backHref || "/perfil");

  const hidden = stats.data?.visible === false;
  const entries = hidden ? [] : favorites.data || [];
  const highlights = entries.filter((entry) => entry.position).slice(0, FAVORITE_SLOTS);
  const loading = !hidden && favorites.data === undefined && favorites.status !== "error";
  const games = backdropGames(
    showcase.data?.gameIds,
    entries.map((entry) => entry.game),
    highlights.map((entry) => entry.game),
  );
  const panels = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ url, framing: backdropFraming(showcase.data?.framing, game.id) }] : [];
  });
  // While the favorites load, the band keeps its place so nothing below jumps when it arrives.
  const band = loading || panels.length > 0;

  async function shareProfile() {
    const url = `${window.location.origin}/perfil/${encodeURIComponent(profileId)}`;
    if (navigator.share) await navigator.share({ url }).catch(() => undefined);
    else
      await navigator.clipboard
        ?.writeText(url)
        .then(() => toast.show({ message: "Link copiado" }))
        .catch(() => undefined);
  }

  const trigger = band ? (
    <button type="button" aria-label="Mais opções do perfil" className={overMediaButton}>
      <Ellipsis aria-hidden />
    </button>
  ) : (
    <IconButton label="Mais opções do perfil" variant="plain">
      <Ellipsis />
    </IconButton>
  );
  const menu = (
    <Menu>
      <MenuTrigger asChild>{trigger}</MenuTrigger>
      <MenuContent align="end">
        {mine ? (
          <>
            <MenuItem icon={<Pencil />} onSelect={() => onEditProfile?.()}>
              Editar perfil
            </MenuItem>
            <MenuItem icon={<Heart />} onSelect={() => setEditingFavorites(true)}>
              Editar favoritos
            </MenuItem>
            <MenuItem icon={<Palette />} onSelect={() => setEditingShowcase(true)}>
              Editar vitrine
            </MenuItem>
            <MenuItem icon={<Eye />} onSelect={() => onPreview?.()}>
              Ver como os outros veem
            </MenuItem>
          </>
        ) : (
          <MenuItem icon={<Share2 />} onSelect={() => void shareProfile()}>
            Compartilhar perfil
          </MenuItem>
        )}
      </MenuContent>
    </Menu>
  );
  const back = backHref ? (
    band ? (
      <button type="button" aria-label="Voltar" onClick={goBack} className={overMediaButton}>
        <ChevronLeft aria-hidden strokeWidth={2.4} />
      </button>
    ) : (
      <IconButton label="Voltar" variant="plain" onClick={goBack}>
        <ChevronLeft strokeWidth={2.4} />
      </IconButton>
    )
  ) : (
    <span />
  );

  return (
    <div className="relative">
      {band ? (
        <div className="relative -mx-4 -mt-3 h-[clamp(8.5rem,21svh,11rem)] sm:-mx-8 sm:h-56 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64">
          {panels.length > 0 && (
            <ProfileBackdrop
              panels={panels}
              seed={profileId}
              tone={backdropTone(showcase.data?.tone)}
              intensity={backdropIntensity(showcase.data?.intensity)}
              // Reaches below the band to just above the name (the avatar is centered on the band's
              // bottom edge: 88px on phones, 112px from sm up); the dissolve curves up around the
              // avatar's upper half, so the name and bio never sit on the art.
              className="inset-x-0 top-0 h-[calc(100%+3rem)] [--dissolve-rx:230px] [--dissolve-ry:94px] sm:h-[calc(100%+4rem)] sm:[--dissolve-rx:250px] sm:[--dissolve-ry:123px] min-[900px]:rounded-t-card"
            />
          )}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3 sm:px-8 min-[900px]:px-4">
            {back}
            {menu}
          </div>
        </div>
      ) : (
        <div className="flex min-h-11 items-center justify-between">
          {back}
          {menu}
        </div>
      )}
      <div className={cn("relative", band && "-mt-11 sm:-mt-14")}>{identity}</div>
      <div className="mt-4 sm:mt-6">{loading ? <FavoritesShowcaseSkeleton /> : <FavoritesShowcase entries={highlights} />}</div>
      {mine && (
        <>
          <FavoritesEditor open={editingFavorites} onOpenChange={setEditingFavorites} />
          <ShowcaseEditor
            open={editingShowcase}
            onOpenChange={setEditingShowcase}
            seed={profileId}
            favorites={favorites.data?.map((entry) => entry.game)}
            highlights={highlights.map((entry) => entry.game)}
            showcase={showcase.data}
            onSave={async (next) => {
              await saveProfileShowcase(supabase, userId!, next);
              showcase.setData(next);
              setEditingShowcase(false);
              toast.show({ message: "Vitrine salva" });
            }}
          />
        </>
      )}
    </div>
  );
});
