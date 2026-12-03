"use client";

import { useRef, useState } from "react";
import { ChevronLeft, Ellipsis, Eye, Heart, Palette, Pencil, Share2 } from "lucide-react";
import { DEFAULT_SHOWCASE, fetchProfileShowcase, saveProfileShowcase, type ProfileShowcase } from "@clube-do-jogo/data";
import { automaticCover, backdropFraming, backdropGames, backdropIntensity, backdropTone, isFavoriteHidden } from "@clube-do-jogo/domain";
import { overMediaButton } from "@/components/game-hero";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useAppBack } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { shareLink } from "@/lib/share-link";
import type { ProfileWithGames } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { HERO_DISSOLVE, ProfileBackdrop } from "./profile-backdrop";
import { useDiaryLogs, useProfileStats } from "./profile-diary-sections";
import { ProfileNumbers } from "./profile-numbers";
import { personal, useDiary } from "./scope";
import { ShowcaseEditor } from "./showcase-editor";

const BAND =
  "-mx-4 -mt-3 h-[clamp(8.5rem,21svh,11rem)] sm:-mx-8 sm:h-56 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64";
const BACKDROP_BOX = "inset-x-0 top-0 h-[calc(100%+3rem)] sm:h-[calc(100%+4rem)]";

export const ProfileHero = personal(function ProfileHero({
  profileId,
  mine,
  name,
  library,
  identity,
  backHref,
  onEditProfile,
  onPreview,
}: {
  profileId: string;
  mine: boolean;
  name: string;
  library: ProfileWithGames["library"];
  identity: React.ReactNode;
  backHref?: string;
  onEditProfile?: () => void;
  onPreview?: () => void;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const toast = useToast();
  const stats = useProfileStats(profileId);
  const favorites = useFavorites(profileId);
  const showcase = useStaleQuery<ProfileShowcase>(
    `profile:showcase:${profileId}`,
    () => (isDemo ? Promise.resolve(DEFAULT_SHOWCASE) : fetchProfileShowcase(supabase, profileId)),
  );
  const [editingFavorites, setEditingFavorites] = useState(false);
  const [editingShowcase, setEditingShowcase] = useState(false);
  const goBack = useAppBack(backHref || "/perfil");
  const frameRef = useRef<HTMLDivElement>(null);

  const entries = stats.data?.visible === false ? [] : favorites.data || [];
  const shown = entries.filter((entry) => !isFavoriteHidden(entry)).map((entry) => entry.game);
  const needsLibrary = showcase.data?.gameIds === null && favorites.data !== undefined && !automaticCover(entries).length;
  const logs = useDiaryLogs(needsLibrary ? profileId : null);
  const played = [...(logs.data?.entries ?? []), ...library].map((entry) => entry.game);
  const loading =
    stats.isInitialLoading || favorites.isInitialLoading || showcase.isInitialLoading || (needsLibrary && logs.isInitialLoading);
  const games = backdropGames(
    showcase.data?.gameIds,
    [...entries.map((entry) => entry.game), ...(showcase.data?.games ?? [])],
    automaticCover(entries, played),
  );
  const panels = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ id: game.id, url, framing: backdropFraming(showcase.data?.framing, game.id) }] : [];
  });

  async function shareProfile() {
    const url = `${window.location.origin}/perfil/${encodeURIComponent(profileId)}`;
    const result = await shareLink({ title: `${name} no Clube do Jogo`, url });
    if (result === "copied") toast.show({ message: "Link do perfil copiado" });
    if (result === "failed") toast.show({ message: "Não foi possível compartilhar agora.", tone: "error" });
  }

  async function saveShowcase(next: ProfileShowcase, message: string) {
    const previous = showcase.data ?? DEFAULT_SHOWCASE;
    await saveProfileShowcase(supabase, userId!, next);
    showcase.setData(next);
    setEditingShowcase(false);
    toast.show({
      message,
      undo: () =>
        void saveProfileShowcase(supabase, userId!, previous).then(
          () => showcase.setData(previous),
          () => toast.show({ message: "Não foi possível desfazer.", tone: "error" }),
        ),
    });
  }

  return (
    <div className="relative">
      <div className={cn("relative", BAND)}>
        <div ref={frameRef} aria-hidden className={cn("pointer-events-none invisible absolute", BACKDROP_BOX)} />
        {!loading && (
          <ProfileBackdrop
            panels={panels}
            seed={profileId}
            tone={backdropTone(showcase.data?.tone)}
            intensity={backdropIntensity(showcase.data?.intensity)}
            className={cn(BACKDROP_BOX, HERO_DISSOLVE, "min-[900px]:rounded-t-card")}
          />
        )}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3 sm:px-8 min-[900px]:px-4">
          {backHref ? (
            <button type="button" aria-label="Voltar" onClick={goBack} className={overMediaButton}>
              <ChevronLeft aria-hidden strokeWidth={2.4} />
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-3">
            <button
              type="button"
              aria-label="Compartilhar perfil"
              title="Compartilhar perfil"
              onClick={() => void shareProfile()}
              className={overMediaButton}
            >
              <Share2 aria-hidden />
            </button>
            {mine && (
              <Menu>
                <MenuTrigger asChild>
                  <button type="button" aria-label="Mais opções do perfil" className={overMediaButton}>
                    <Ellipsis aria-hidden />
                  </button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem icon={<Pencil />} onSelect={() => onEditProfile?.()}>
                    Editar perfil
                  </MenuItem>
                  <MenuItem icon={<Heart />} onSelect={() => setEditingFavorites(true)}>
                    Editar favoritos
                  </MenuItem>
                  <MenuItem icon={<Palette />} onSelect={() => setEditingShowcase(true)}>
                    Editar capa
                  </MenuItem>
                  <MenuItem icon={<Eye />} onSelect={() => onPreview?.()}>
                    Ver como os outros veem
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </div>
        </div>
      </div>
      <div className="relative -mt-11 sm:-mt-14">
        {identity}
        <ProfileNumbers profileId={profileId} mine={mine} />
      </div>
      <div className="mt-4 sm:mt-6">{loading ? <FavoritesShowcaseSkeleton /> : <FavoritesShowcase games={shown} />}</div>
      {mine && (
        <>
          <FavoritesEditor open={editingFavorites} onOpenChange={setEditingFavorites} />
          <ShowcaseEditor
            open={editingShowcase}
            onOpenChange={setEditingShowcase}
            seed={profileId}
            frameRef={frameRef}
            games={games}
            options={loading ? undefined : favorites.data && [...entries.map((entry) => entry.game), ...(entries.length ? [] : played)]}
            showcase={showcase.data}
            failed={favorites.status === "error" || showcase.status === "error"}
            onRetry={() => Promise.all([favorites.data ? null : favorites.refresh(), showcase.data ? null : showcase.refresh()])}
            onSave={(next) => saveShowcase(next, "Capa salva")}
            onRestore={(next) => saveShowcase(next, "A capa voltou a acompanhar seus favoritos")}
          />
        </>
      )}
    </div>
  );
});
