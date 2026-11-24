"use client";

import { useState } from "react";
import { FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { ProfileBackdrop } from "./profile-backdrop";
import { useProfileStats } from "./profile-diary-sections";
import { personal, useDiary } from "./scope";

const textAction = "hit inline-flex min-h-8 items-center rounded-button px-1 text-subhead font-medium text-accent-text";

/**
 * The top of a profile: the identity block (`children`: avatar, name, actions) over a backdrop
 * made from the person's favorite covers, and the favorites themselves right under it, before
 * anything else. Without favorites the header is the plain one. Favorites follow the diary's
 * visibility: a profile whose diary the reader may not see shows neither.
 */
export const ProfileHero = personal(function ProfileHero({
  profileId,
  own,
  children,
}: {
  profileId: string;
  own?: boolean;
  children: React.ReactNode;
}) {
  const { userId } = useDiary();
  const mine = own ?? profileId === userId;
  const stats = useProfileStats(profileId);
  const favorites = useFavorites(profileId);
  const [editing, setEditing] = useState(false);
  const hidden = stats.data?.visible === false;
  const highlights = hidden ? [] : (favorites.data || []).filter((entry) => entry.position).slice(0, FAVORITE_SLOTS);
  const loading = !hidden && favorites.data === undefined && favorites.status !== "error";
  const covers = highlights.map((entry) => entry.game.image_url?.trim()).filter((url): url is string => Boolean(url));
  const backdrop = covers.length > 0;

  return (
    <div className="relative isolate space-y-4 sm:space-y-6">
      {backdrop && (
        <ProfileBackdrop
          covers={covers}
          seed={profileId}
          className="-inset-x-4 -top-3 bottom-[8%] -z-10 sm:-inset-x-8 min-[900px]:inset-x-0 min-[900px]:-top-2 min-[900px]:rounded-t-card"
        />
      )}
      <div className={cn(backdrop && "pt-3 sm:pt-10 min-[900px]:px-8")}>{children}</div>
      {loading ? (
        <FavoritesShowcaseSkeleton />
      ) : (
        (mine || highlights.length > 0) && (
          <FavoritesShowcase
            entries={highlights}
            mine={mine}
            onEdit={() => setEditing(true)}
            editAction={
              mine && (
                <button type="button" className={textAction} onClick={() => setEditing(true)}>
                  Editar
                </button>
              )
            }
          />
        )
      )}
      {mine && <FavoritesEditor open={editing} onOpenChange={setEditing} />}
    </div>
  );
});
