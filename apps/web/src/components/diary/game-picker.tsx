"use client";

import { useMemo, useRef, useState } from "react";
import { Check, SearchX } from "lucide-react";
import { useGameSearch } from "@/hooks/use-game-search";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { GameRowBody } from "@/components/game/game-card";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { diaryKeys, fetchShelves, type DiaryGame } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { useDiary } from "./scope";

function Rows({
  games,
  taken,
  onToggle,
}: {
  games: readonly DiaryGame[];
  taken?: ReadonlySet<string>;
  onToggle: (game: DiaryGame, chosen: boolean) => void;
}) {
  return (
    <ul className="card divide-y divide-separator overflow-hidden">
      {games.map((game) => {
        const chosen = taken?.has(game.id);
        return (
          <li key={game.id}>
            <button
              type="button"
              aria-pressed={chosen}
              onClick={() => onToggle(game, Boolean(chosen))}
              className="flex min-h-[67px] w-full items-center gap-3 px-4 py-[6px] text-left transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3"
            >
              <GameRowBody game={game} meta={game.custom_club_id && <CustomGameBadge game={game} />} />
              {taken && <Check aria-hidden className={cn("size-5 shrink-0 text-accent-text", !chosen && "invisible")} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RowsSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-busy="true" aria-label="Buscando jogos">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex min-h-[67px] items-center gap-3 px-4 py-[6px]">
          <Skeleton className="aspect-[3/4] w-[40px] rounded-[8px]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GamePicker({
  onPick,
  onRemove,
  taken,
  suggestions,
}: {
  suggestions?: readonly DiaryGame[];
} & (
  | { onPick: (game: DiaryGame) => void; onRemove?: never; taken?: never }
  | { onPick: (game: DiaryGame) => unknown; onRemove: (game: DiaryGame) => unknown; taken: ReadonlySet<string> }
)) {
  const { supabase, userId, isDemo } = useDiary();
  const [text, setText] = useState("");
  const saving = useRef(new Set<string>());
  const { active, search, waiting, busy } = useGameSearch(text, { isDemo });
  const shelves = useStaleQuery(diaryKeys.shelves(userId || ""), () => (isDemo ? Promise.resolve([]) : fetchShelves(supabase, userId!)), Boolean(userId) && !suggestions);
  const offered = useMemo(
    () => (suggestions ? [...suggestions] : (shelves.data || []).map((entry) => entry.game)).slice(0, 8),
    [shelves.data, suggestions],
  );

  const toggle = async (game: DiaryGame, chosen: boolean) => {
    if (saving.current.has(game.id)) return;
    saving.current.add(game.id);
    try {
      await (chosen ? onRemove?.(game) : onPick(game));
    } finally {
      saving.current.delete(game.id);
    }
  };

  return (
    <div className="space-y-4">
      <SearchField
        value={text}
        onValueChange={setText}
        busy={busy}
        label="Buscar jogo"
        placeholder="Buscar jogo"
        autoFocus
        autoComplete="off"
        maxLength={120}
      />
      <div className="min-h-[16rem]">
        {!active ? (
          offered.length > 0 ? (
            <section>
              <h3 className="list-title mb-1.5 px-4">Seus jogos</h3>
              <Rows games={offered} taken={taken} onToggle={toggle} />
            </section>
          ) : (
            <p className="list-note px-4 pt-2 text-subhead text-label-2">Digite pelo menos duas letras do nome do jogo.</p>
          )
        ) : search && (search.games.length > 0 || !waiting) ? (
          search.error ? (
            <EmptyState compact icon={<SearchX />} title="Busca indisponível" message={search.error} />
          ) : search.games.length > 0 ? (
            <div className={waiting ? "opacity-60 transition-opacity" : undefined}>
              <Rows games={search.games} taken={taken} onToggle={toggle} />
            </div>
          ) : (
            <EmptyState compact icon={<SearchX />} title="Nenhum jogo encontrado" message={`Nada no catálogo para “${search.term}”.`} />
          )
        ) : busy ? (
          <RowsSkeleton />
        ) : null}
      </div>
    </div>
  );
}
