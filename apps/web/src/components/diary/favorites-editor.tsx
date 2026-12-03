"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Eye, EyeOff, Plus } from "lucide-react";
import { isFavoriteHidden } from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, IconButton } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { Grip, useSortable } from "@/components/ui/sortable";
import { diaryKeys, fetchFavorites, type FavoriteEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { EditorPending } from "./editor-pending";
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
  const sort = useSortable({
    items: draft.map((entry) => entry.game.id),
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
          taken={new Set(byId.keys())}
          onPick={(game) => {
            setDraft((list) => [{ game, position: null, hidden: false, created_at: new Date().toISOString() }, ...list]);
            setPicking(false);
          }}
        />
      </div>
    );

  return (
    <div>
      <p className="px-1 text-subhead text-label-2">
        {draft.length ? "Todos aparecem no seu perfil. Toque no olho para esconder um jogo." : "Os jogos que você favoritar aparecem no seu perfil."}
      </p>
      <Button variant="tinted" block className="mt-4" onClick={() => setPicking(true)}>
        <Plus aria-hidden />
        Adicionar favorito
      </Button>
      {draft.length > 0 && (
        <ol className={cn("card relative mt-4 divide-y divide-separator", sort.draggingId ? "overflow-visible" : "overflow-hidden")}>
          {sort.render((id) => {
            const entry = byId.get(id);
            if (!entry) return null;
            const { game, hidden } = entry;
            return (
              <li key={id} ref={sort.itemRef(id)} className="flex min-h-[4.25rem] items-center gap-3 py-2 pl-4 pr-1">
                <span className={cn("flex min-w-0 flex-1 items-center gap-3 transition-opacity duration-150", hidden && "opacity-45")}>
                  <Poster src={game.image_url} title={game.title} thumb className="w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body text-label">{game.title}</span>
                    <span className="block h-[1.125rem] text-footnote text-label-2">{hidden ? "Escondido" : game.release_year || ""}</span>
                  </span>
                </span>
                <IconButton
                  label={`Mostrar ${game.title} no perfil`}
                  title={hidden ? "Mostrar no perfil" : "Esconder do perfil"}
                  variant="plain"
                  aria-pressed={!hidden}
                  onClick={() => setDraft((list) => list.map((item) => (item.game.id === id ? { ...item, hidden: !item.hidden } : item)))}
                >
                  {hidden ? <EyeOff /> : <Eye />}
                </IconButton>
                <Grip label={`Mover ${game.title}`} handle={sort.handle(id)} className="-ml-3" />
              </li>
            );
          }, "li")}
        </ol>
      )}
      <div className="sticky -bottom-5 z-30 -mx-4 -mb-5 mt-4 bg-bg px-4 pb-5 pt-3 shadow-[0_-0.5px_0_var(--separator)]">
        <Button block disabled={!changed} onClick={() => onSave(draft, initial)}>
          Salvar favoritos
        </Button>
      </div>
    </div>
  );
}

export const FavoritesEditor = personal(function FavoritesEditor({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const favorites = useFavorites(userId);
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onOpenChange(false);
  };
  return (
    <Sheet open={open} dirty={dirty} onOpenChange={(next) => (next ? onOpenChange(true) : close())} title="Favoritos do perfil">
      {favorites.data ? (
        <Editor
          entries={favorites.data.map((entry) => ({ ...entry, hidden: isFavoriteHidden(entry) }))}
          onDirtyChange={setDirty}
          onSave={(next, previous) => {
            close();
            void actions.arrangeFavorites(next, previous);
          }}
        />
      ) : (
        <EditorPending failed={favorites.status === "error"} onRetry={favorites.refresh} />
      )}
    </Sheet>
  );
});
