"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, Plus, X } from "lucide-react";
import { FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, IconButton } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { diaryKeys, fetchFavorites, fetchPreviewAccess, type DiaryGame, type FavoriteEntry } from "@/lib/diary";
import { useAudienceKey, useProfileAudience } from "./profile-audience";
import { GamePicker } from "./game-picker";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

/** The signed-in person's favorites: the four profile highlights first, then the rest. */
export function useFavorites(userId: string | null) {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  const key = useAudienceKey();
  return useStaleQuery<FavoriteEntry[]>(
    key(diaryKeys.favorites(userId || "")),
    async () => {
      if (isDemo) return [];
      // Favorites are part of the library: the imagined visitor sees them only when they may read it.
      if (audience && !(await fetchPreviewAccess(supabase, audience)).library) return [];
      return fetchFavorites(supabase, userId!);
    },
    Boolean(userId),
    { isEmpty: (entries) => entries.length === 0 },
  );
}

function Editor({ initial, others, onSave }: { initial: DiaryGame[]; others: DiaryGame[]; onSave: (games: DiaryGame[]) => void }) {
  const [draft, setDraft] = useState(initial);
  const [picking, setPicking] = useState(false);
  const taken = useMemo(() => new Set(draft.map((game) => game.id)), [draft]);
  const changed = draft.length !== initial.length || draft.some((game, index) => game.id !== initial[index]?.id);
  const move = (index: number, step: -1 | 1) =>
    setDraft((games) => {
      const next = [...games];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });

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
      <ol className="card divide-y divide-separator overflow-hidden">
        {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => {
          const game = draft[index];
          return (
            <li key={game?.id || `slot-${index}`} className="flex min-h-[4.5rem] items-center gap-3 px-4 py-2">
              <span aria-hidden className="tabular w-4 shrink-0 text-center text-subhead text-label-2">
                {index + 1}
              </span>
              {game ? (
                <>
                  <Poster src={game.image_url} title={game.title} thumb className="w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body text-label">{game.title}</span>
                    <span className="block h-[1.125rem] text-footnote text-label-2">{game.release_year || ""}</span>
                  </span>
                  <IconButton label={`Subir ${game.title}`} variant="plain" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton
                    label={`Descer ${game.title}`}
                    variant="plain"
                    size="sm"
                    disabled={index >= draft.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </IconButton>
                  <IconButton
                    label={`Tirar ${game.title} dos destaques`}
                    variant="plain"
                    size="sm"
                    onClick={() => setDraft((games) => games.filter((item) => item.id !== game.id))}
                  >
                    <X />
                  </IconButton>
                </>
              ) : index === draft.length ? (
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

/**
 * The profile's four favorites: choose, order with the arrows (no hidden drag gesture) and save.
 * Saving is optimistic and the toast offers "Desfazer".
 */
export const FavoritesEditor = personal(function FavoritesEditor({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const favorites = useFavorites(userId);
  const entries = favorites.data || [];
  const highlights = entries.filter((entry) => entry.position).map((entry) => entry.game);
  const others = entries.filter((entry) => !entry.position).map((entry) => entry.game);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Favoritos do perfil">
      {favorites.data ? (
        <Editor
          initial={highlights}
          others={others}
          onSave={(games) => {
            onOpenChange(false);
            void actions.setHighlights(games, highlights);
          }}
        />
      ) : (
        <div className="min-h-[24rem]" aria-busy="true" />
      )}
    </Sheet>
  );
});
