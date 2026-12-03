"use client";

import { useRef, useState } from "react";
import { ChevronLeft, Ellipsis, Eye, Heart, Palette, Pencil, Share2 } from "lucide-react";
import { DEFAULT_SHOWCASE, fetchProfileShowcase, saveProfileShowcase, type ProfileShowcase } from "@clube-do-jogo/data";
import { backdropFraming, backdropGames, backdropIntensity, backdropTone, FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import { overMediaButton } from "@/components/game-hero";
import { IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useAppBack } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { HERO_DISSOLVE, ProfileBackdrop } from "./profile-backdrop";
import { useProfileStats } from "./profile-diary-sections";
import { ProfileNumbers } from "./profile-numbers";
import { personal, useDiary } from "./scope";
import { ShowcaseEditor } from "./showcase-editor";

const BAND =
  "-mx-4 -mt-3 h-[clamp(8.5rem,21svh,11rem)] sm:-mx-8 sm:h-56 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64";
const BACKDROP_BOX = "inset-x-0 top-0 h-[calc(100%+3rem)] sm:h-[calc(100%+4rem)]";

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

  const hidden = stats.data?.visible === false;
  const entries = hidden ? [] : favorites.data || [];
  const highlights = entries.filter((entry) => entry.position).slice(0, FAVORITE_SLOTS);
  const loading =
    stats.isInitialLoading || (!hidden && (favorites.isInitialLoading || showcase.isInitialLoading));
  const games = backdropGames(
    showcase.data?.gameIds,
    entries.map((entry) => entry.game),
    highlights.map((entry) => entry.game),
  );
  const panels = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ id: game.id, url, framing: backdropFraming(showcase.data?.framing, game.id) }] : [];
  });
  const band = loading || panels.length > 0;
  const frame = (
    <div ref={frameRef} aria-hidden className={cn("pointer-events-none invisible absolute", BACKDROP_BOX)} />
  );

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
        <div className={cn("relative", BAND)}>
          {frame}
          {!loading && panels.length > 0 && (
            <ProfileBackdrop
              panels={panels}
              seed={profileId}
              tone={backdropTone(showcase.data?.tone)}
              intensity={backdropIntensity(showcase.data?.intensity)}
              className={cn(BACKDROP_BOX, HERO_DISSOLVE, "min-[900px]:rounded-t-card")}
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
          {editingShowcase && <div className={cn("pointer-events-none invisible absolute inset-x-0 top-0", BAND)}>{frame}</div>}
        </div>
      )}
      <div className={cn("relative", band && "-mt-11 sm:-mt-14")}>
        {identity}
        <ProfileNumbers profileId={profileId} mine={mine} />
      </div>
      <div className="mt-4 sm:mt-6">{loading ? <FavoritesShowcaseSkeleton /> : <FavoritesShowcase entries={highlights} />}</div>
      {mine && (
        <>
          <FavoritesEditor open={editingFavorites} onOpenChange={setEditingFavorites} />
          <ShowcaseEditor
            open={editingShowcase}
            onOpenChange={setEditingShowcase}
            seed={profileId}
            frameRef={frameRef}
            favorites={favorites.data?.map((entry) => entry.game)}
            highlights={highlights.map((entry) => entry.game)}
            showcase={showcase.data}
            onSave={async (next) => {
              const previous = showcase.data ?? DEFAULT_SHOWCASE;
              await saveProfileShowcase(supabase, userId!, next);
              showcase.setData(next);
              setEditingShowcase(false);
              toast.show({
                message: "Vitrine salva",
                undo: () =>
                  void saveProfileShowcase(supabase, userId!, previous).then(
                    () => showcase.setData(previous),
                    () => toast.show({ message: "Não foi possível desfazer.", tone: "error" }),
                  ),
              });
            }}
          />
        </>
      )}
    </div>
  );
});
