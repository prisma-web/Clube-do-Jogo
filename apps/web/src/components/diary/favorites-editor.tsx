"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Plus, X } from "lucide-react";
import { FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, IconButton } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { Grip, useSortable } from "@/components/ui/sortable";
import { diaryKeys, fetchFavorites, type DiaryGame, type FavoriteEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { useDiscardGuard } from "./discard-guard";
import { useAudienceKey, useProfileAudience } from "./profile-audience";
import { GamePicker } from "./game-picker";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

export function useFavorites(userId: string | null) {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  const key = useAudienceKey();
  return useStaleQuery<FavoriteEntry[]>(
    key(diaryKeys.favorites(userId || "")),
    () => (isDemo ? Promise.resolve([]) : fetchFavorites(supabase, userId!, audience)),
    Boolean(userId),
    { isEmpty: (entries) => entries.length === 0 },
  );
}

function Editor({
  initial,
  others,
  onSave,
  onDirtyChange,
}: {
  initial: DiaryGame[];
  others: DiaryGame[];
  onSave: (games: DiaryGame[]) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [picking, setPicking] = useState(false);
  const taken = useMemo(() => new Set(draft.map((game) => game.id)), [draft]);
  const changed = draft.length !== initial.length || draft.some((game, index) => game.id !== initial[index]?.id);
  const byId = new Map([...initial, ...others, ...draft].map((game) => [game.id, game]));
  const sort = useSortable({
    items: draft.map((game) => game.id),
    onCommit: (order) => setDraft(order.flatMap((id) => byId.get(id) ?? [])),
  });

  useEffect(() => {
    onDirtyChange(changed);
  }, [changed, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  if (picking)
    return (
      <div className="space-y-3">
        <Button variant="plain" size="sm" className="-ml-2" onClick={() => setPicking(false)}>
          <ChevronLeft aria-hidden />
          Favoritos
        </Button>
        <GamePicker
          taken={taken}
          suggestions={others.length ? others : undefined}
          suggestionsTitle={others.length ? "Seus favoritos" : undefined}
          onPick={(game) => {
            setDraft((games) => [...games, game].slice(0, FAVORITE_SLOTS));
            setPicking(false);
          }}
        />
      </div>
    );

  return (
    <div className="space-y-4">
      <p className="px-1 text-subhead text-label-2">Aparecem no topo do seu perfil, nesta ordem.</p>
      <ol className={cn("card relative divide-y divide-separator", sort.draggingId ? "overflow-visible" : "overflow-hidden")}>
        {sort.render((id, index) => {
          const game = byId.get(id);
          if (!game) return null;
          return (
            <li key={id} ref={sort.itemRef(id)} className="flex min-h-[4.5rem] items-center gap-3 py-2 pl-4 pr-1">
              <span aria-hidden className="tabular w-4 shrink-0 text-center text-subhead text-label-2">
                {index + 1}
              </span>
              <Poster src={game.image_url} title={game.title} thumb className="w-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-label">{game.title}</span>
                <span className="block h-[1.125rem] text-footnote text-label-2">{game.release_year || ""}</span>
              </span>
              <IconButton
                label={`Tirar ${game.title} dos destaques`}
                variant="plain"
                onClick={() => setDraft((games) => games.filter((item) => item.id !== game.id))}
              >
                <X />
              </IconButton>
              <Grip label={`Mover ${game.title}`} handle={sort.handle(id)} className="-ml-2" />
            </li>
          );
        }, "li")}
        {Array.from({ length: Math.max(0, FAVORITE_SLOTS - draft.length) }, (_, offset) => {
          const index = draft.length + offset;
          return (
            <li key={`slot-${index}`} className="flex min-h-[4.5rem] items-center gap-3 px-4 py-2">
              <span aria-hidden className="tabular w-4 shrink-0 text-center text-subhead text-label-2">
                {index + 1}
              </span>
              {offset === 0 ? (
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  className="flex min-h-11 flex-1 items-center gap-3 rounded-control text-left text-body text-accent-text"
                >
                  <span className="grid aspect-[3/4] w-10 shrink-0 place-items-center rounded-[8px] bg-accent-soft">
                    <Plus aria-hidden className="size-5" />
                  </span>
                  Escolher jogo
                </button>
              ) : (
                <span className="flex flex-1 items-center gap-3 text-body text-label-2">
                  <span aria-hidden className="aspect-[3/4] w-10 shrink-0 rounded-[8px] bg-fill-4" />
                  Vazio
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <Button block disabled={!changed} onClick={() => onSave(draft)}>
        Salvar favoritos
      </Button>
    </div>
  );
}

export const FavoritesEditor = personal(function FavoritesEditor({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const favorites = useFavorites(userId);
  const entries = favorites.data || [];
  const highlights = entries.filter((entry) => entry.position).map((entry) => entry.game);
  const others = entries.filter((entry) => !entry.position).map((entry) => entry.game);
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onOpenChange(false);
  };
  const guard = useDiscardGuard(dirty, close);
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : guard.onOpenChange(false))} title="Favoritos do perfil">
        {favorites.data ? (
          <Editor
            initial={highlights}
            others={others}
            onDirtyChange={setDirty}
            onSave={(games) => {
              close();
              void actions.setHighlights(games, highlights);
            }}
          />
        ) : (
          <div className="min-h-[24rem]" aria-busy="true" />
        )}
      </Sheet>
      {guard.dialog}
    </>
  );
});
