"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Eye, EyeOff, Plus } from "lucide-react";
import { isFavoriteHidden, moveLabel, profileLabels } from "@clube-do-jogo/domain";
import { Button, IconButton } from "@/components/ui/button";
import { GameRowBody } from "@/components/game/game-card";
import { Sheet } from "@/components/ui/sheet";
import { Grip, SortableItem, SortableList } from "@/components/ui/sortable";
import { useClientSession, useFavoriteActions, useFavoritesOf } from "@clube-do-jogo/client";
import type { FavoriteEntry } from "@clube-do-jogo/data";
import { cn } from "@/lib/utils";
import { AfterFreshRead } from "./after-fresh-read";
import { useProfileAudience } from "./profile-audience";
import { GamePicker } from "./game-picker";
import { personal } from "./scope";

export function useFavorites(userId: string | null) {
  return useFavoritesOf(userId, useProfileAudience());
}

const signature = (entries: readonly FavoriteEntry[]) => entries.map((entry) => `${entry.game.id}:${entry.hidden}`).join("|");

function Editor({
  entries,
  onSave,
  onDirtyChange,
}: {
  entries: FavoriteEntry[];
  onSave: (next: FavoriteEntry[], previous: FavoriteEntry[]) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [initial] = useState(entries);
  const [draft, setDraft] = useState(entries);
  const [picking, setPicking] = useState(false);
  const changed = signature(draft) !== signature(initial);
  const byId = new Map(draft.map((entry) => [entry.game.id, entry]));

  useEffect(() => {
    onDirtyChange(changed);
  }, [changed, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  if (picking)
    return (
      <div className="space-y-3">
        <Button variant="plain" size="sm" className="-ml-2" onClick={() => setPicking(false)}>
          <ChevronLeft aria-hidden />
          {profileLabels.favoritesBack}
        </Button>
        <GamePicker
          taken={new Set(byId.keys())}
          onPick={(game) => setDraft((list) => [{ game, position: null, hidden: false, created_at: new Date().toISOString() }, ...list])}
          onRemove={(game) => setDraft((list) => list.filter((entry) => entry.game.id !== game.id))}
        />
      </div>
    );

  return (
    <div>
      <p className="px-1 text-subhead text-label-2">
        {draft.length ? profileLabels.favoritesHint : profileLabels.favoritesEmptyHint}
      </p>
      <Button variant="tinted" block className="mt-4" onClick={() => setPicking(true)}>
        <Plus aria-hidden />
        {profileLabels.addFavorite}
      </Button>
      {draft.length > 0 && (
        <SortableList
          items={draft.map((entry) => entry.game.id)}
          nameOf={(id) => byId.get(id)?.game.title ?? ""}
          onCommit={(order) => setDraft(order.flatMap((id) => byId.get(id) ?? []))}
          className="card mt-4 divide-y divide-separator"
        >
          {(id) => {
            const entry = byId.get(id);
            if (!entry) return null;
            const { game, hidden } = entry;
            return (
              <SortableItem key={id} id={id} className="flex min-h-[67px] items-center gap-3 py-[6px] pl-4 pr-1">
                {(handle) => (
                  <>
                    <span className={cn("flex min-w-0 flex-1 items-center gap-3 transition-opacity duration-150", hidden && "opacity-45")}>
                      <GameRowBody game={game} meta={hidden && profileLabels.hidden} />
                    </span>
                    <IconButton
                      label={`Mostrar ${game.title} no perfil`}
                      title={hidden ? profileLabels.showOnProfile : profileLabels.hideFromProfile}
                      variant="plain"
                      aria-pressed={!hidden}
                      onClick={() => setDraft((list) => list.map((item) => (item.game.id === id ? { ...item, hidden: !item.hidden } : item)))}
                    >
                      {hidden ? <EyeOff /> : <Eye />}
                    </IconButton>
                    <Grip label={moveLabel(game.title)} handle={handle} className="-ml-3" />
                  </>
                )}
              </SortableItem>
            );
          }}
        </SortableList>
      )}
      <div className="sticky -bottom-5 z-30 -mx-4 -mb-5 mt-4 bg-bg px-4 pb-5 pt-3 shadow-[0_-0.5px_0_var(--separator)]">
        <Button block disabled={!changed} onClick={() => onSave(draft, initial)}>
          {profileLabels.saveFavorites}
        </Button>
      </div>
    </div>
  );
}

export const FavoritesEditor = personal(function FavoritesEditor({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { userId } = useClientSession();
  const actions = useFavoriteActions();
  const favorites = useFavorites(userId);
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onOpenChange(false);
  };
  return (
    <Sheet open={open} dirty={dirty} onOpenChange={(next) => (next ? onOpenChange(true) : close())} title={profileLabels.favoritesTitle}>
      <AfterFreshRead read={() => favorites.refetch().then((result) => !result.isError)}>
        {favorites.data && (
          <Editor
            entries={favorites.data.map((entry) => ({ ...entry, hidden: isFavoriteHidden(entry) }))}
            onDirtyChange={setDirty}
            onSave={(next, previous) => {
              close();
              void actions.arrangeFavorites(next, previous);
            }}
          />
        )}
      </AfterFreshRead>
    </Sheet>
  );
});
