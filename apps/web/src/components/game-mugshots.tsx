"use client";

import { useState } from "react";
import { Check, UserRound } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog } from "@/hooks/use-url-state";
import type { AvatarCrop, GameMugshot as Mugshot } from "@/lib/types";
import { useApp } from "./app-provider";
import { DEFAULT_AVATAR_SELECTION_CROP, imageAvatarLabels } from "@clube-do-jogo/domain";
import { avatarUrlFor, ImageGalleryDialog } from "./game-gallery";
import { AvatarCropEditor } from "./avatar-crop-editor";
import { normalizeAvatarCrop } from "./ui/avatar";
import { SectionHeader } from "./ui/page";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";
import { queryKeys } from "@clube-do-jogo/data";

export function GameMugshots({
  gameId,
  title,
}: {
  gameId: string;
  title: string;
}) {
  const { isDemo, user, profile, updateProfile, notify } = useApp();
  const canChoose = Boolean(user);
  const [updatingUrl, setUpdatingUrl] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<Mugshot | null>(null);
  const gallery = useUrlDialog("gallery", {
    source: `game-mugshots-${gameId}`,
  });
  const query = useStaleQuery<{ mugshots: Mugshot[] }>(
    queryKeys.gameMugshots(gameId),
    async () => {
      const response = await apiFetch(`/api/games/${gameId}/mugshots`);
      if (!response.ok)
        throw new Error("Não foi possível buscar os personagens.");
      return response.json();
    },
    !isDemo,
    { staleTime: 300_000 },
  );
  const mugshots = query.data?.mugshots || [];
  const images = mugshots.map((mugshot) => mugshot.image_url);
  const requestedIndex = Number(gallery.getParam("image") || 0);
  const activeIndex =
    Number.isInteger(requestedIndex) &&
    requestedIndex >= 0 &&
    requestedIndex < images.length
      ? requestedIndex
      : 0;

  function isCurrentAvatar(mugshot: Mugshot) {
    return (
      Boolean(profile?.avatar_url) &&
      profile?.avatar_url === avatarUrlFor(mugshot.image_url)
    );
  }

  function cropFor(mugshot: Mugshot): AvatarCrop {
    return isCurrentAvatar(mugshot)
      ? normalizeAvatarCrop(profile!.avatar_crop)
      : DEFAULT_AVATAR_SELECTION_CROP;
  }

  async function chooseAvatar(mugshot: Mugshot, avatarCrop: AvatarCrop) {
    if (updatingUrl) return;
    const avatarUrl = avatarUrlFor(mugshot.image_url);
    if (!avatarUrl) {
      setCropTarget(null);
      notify(imageAvatarLabels.unavailable);
      return;
    }
    setUpdatingUrl(mugshot.image_url);
    const saved = await updateProfile({
      avatar_url: avatarUrl,
      avatar_crop: normalizeAvatarCrop(avatarCrop),
    });
    setUpdatingUrl(null);
    if (saved) {
      setCropTarget(null);
      notify(imageAvatarLabels.portraitDone(mugshot.name));
    }
  }

  if (isDemo || (query.status !== "loading" && !mugshots.length)) return null;

  return (
    <section>
      <div className={query.status === "loading" ? "invisible" : undefined}>
        <SectionHeader title="Personagens" />
        {canChoose && <p className="text-footnote text-label-2">{imageAvatarLabels.portraitHint}</p>}
      </div>
      <DelayedSkeleton
        loading={query.status === "loading"}
        fallback={
          <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="aspect-square rounded-card" />
            ))}
          </div>
        }
      >
        <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {mugshots.map((mugshot, index) => {
            const selected = isCurrentAvatar(mugshot);
            const updating = updatingUrl === mugshot.image_url;
            return (
              <li key={mugshot.id} className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => gallery.show({ image: index })}
                  aria-label={`Ampliar retrato de ${mugshot.name}`}
                  className="block w-full cursor-zoom-in overflow-hidden rounded-card bg-fill-3"
                >
                  <img
                    src={mugshot.image_url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="aspect-square w-full object-cover"
                  />
                </button>
                <span className="mt-1.5 block truncate text-footnote text-label">{mugshot.name}</span>
                {canChoose && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() =>
                      avatarUrlFor(mugshot.image_url) ? setCropTarget(mugshot) : notify(imageAvatarLabels.unavailable)
                    }
                    aria-label={selected ? imageAvatarLabels.portraitAdjust(mugshot.name) : imageAvatarLabels.portraitUse(mugshot.name)}
                    title={selected ? imageAvatarLabels.adjustShort : imageAvatarLabels.useShort}
                    className={`hit absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full transition-transform press:scale-90 disabled:opacity-70 ${selected ? "bg-accent text-accent-fg" : "glass text-label"}`}
                  >
                    {selected ? <Check className="size-4" /> : <UserRound className="size-4" />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </DelayedSkeleton>
      <p className="mt-3 text-footnote text-label-3">Personagens associados a {title} pela IGDB.</p>
      <ImageGalleryDialog
        title={`Mugshots de ${title}`}
        images={images}
        open={gallery.open}
        onOpenChange={(open) => {
          if (!open) gallery.close();
        }}
        activeIndex={activeIndex}
        onActiveIndexChange={(index) => gallery.setParam("image", index)}
      />
      <AvatarCropEditor
        key={cropTarget?.id ?? "empty"}
        imageUrl={cropTarget?.image_url || null}
        name={cropTarget?.name || ""}
        crop={cropTarget ? cropFor(cropTarget) : DEFAULT_AVATAR_SELECTION_CROP}
        open={Boolean(cropTarget)}
        saving={Boolean(updatingUrl)}
        onOpenChange={(open) => {
          if (!open && !updatingUrl) setCropTarget(null);
        }}
        onSave={(crop) => {
          if (cropTarget) void chooseAvatar(cropTarget, crop);
        }}
      />
    </section>
  );
}
