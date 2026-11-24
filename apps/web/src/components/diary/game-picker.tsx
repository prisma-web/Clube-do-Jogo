"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, SearchX } from "lucide-react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useClub } from "@/components/club-provider";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { CustomGameSheet } from "@/components/custom-game/custom-game-sheet";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { searchCustomGames, withCustomGames } from "@/lib/custom-games";
import { diaryKeys, fetchShelves, type DiaryGame } from "@/lib/diary";
import { readJsonResponse, userErrorMessage } from "@/lib/user-errors";
import { cn } from "@/lib/utils";
import { useDiary } from "./scope";

type Search = { term: string; games: DiaryGame[]; error?: string };

function Rows({ games, taken, onPick }: { games: readonly DiaryGame[]; taken?: ReadonlySet<string>; onPick: (game: DiaryGame) => void }) {
  return (
    <ul className="card divide-y divide-separator overflow-hidden">
      {games.map((game) => {
        const used = taken?.has(game.id);
        return (
          <li key={game.id}>
            <button
              type="button"
              // Not `disabled`: a row just picked keeps the focus instead of dropping it to the page.
              aria-disabled={used || undefined}
              onClick={() => !used && onPick(game)}
              className={cn(
                "flex min-h-[3.75rem] w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-100",
                used ? "cursor-default" : "hover:bg-fill-4 active:bg-fill-3",
              )}
            >
              <Poster src={game.image_url} title={game.title} thumb className="w-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-label">{game.title}</span>
                {game.custom_club_id ? (
                  <CustomGameBadge game={game} className="mt-0.5" />
                ) : (
                  <span className="block h-[1.125rem] text-footnote text-label-2">{game.release_year || ""}</span>
                )}
              </span>
              {used && (
                <span className="inline-flex shrink-0 items-center gap-1 text-footnote text-label-2">
                  <Check aria-hidden className="size-4" />
                  Já está
                </span>
              )}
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
        <div key={index} className="flex min-h-[3.75rem] items-center gap-3 px-4 py-2">
          <Skeleton className="aspect-[3/4] w-9 rounded-[8px]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Chooses a game: search in the catalog, with the person's own games offered before they type.
 * `taken` marks games that cannot be chosen again (already on the list, already a highlight).
 */
export function GamePicker({
  onPick,
  taken,
  suggestions,
  suggestionsTitle = "Seus jogos",
  autoFocus = true,
}: {
  onPick: (game: DiaryGame) => void;
  taken?: ReadonlySet<string>;
  /** Games offered before a search. Default: the person's shelves, most recent first. */
  suggestions?: readonly DiaryGame[];
  suggestionsTitle?: string;
  autoFocus?: boolean;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const [customOpen, setCustomOpen] = useState(false);
  const [term, setTerm] = useState("");
  const debounced = useDebouncedValue(term.trim(), 300);
  const [search, setSearch] = useState<Search | null>(null);
  const request = useRef(0);
  const shelves = useStaleQuery(diaryKeys.shelves(userId || ""), () => (isDemo ? Promise.resolve([]) : fetchShelves(supabase, userId!)), Boolean(userId) && !suggestions);
  const offered = useMemo(
    () => (suggestions ? [...suggestions] : (shelves.data || []).map((entry) => entry.game)).slice(0, 8),
    [shelves.data, suggestions],
  );
  const active = debounced.length >= 2;
  const waiting = active && search?.term !== debounced;
  const showSkeleton = useDelayedFlag(waiting && !search, 300, 400);

  useEffect(() => {
    if (debounced.length < 2) return;
    const id = ++request.current;
    const found: Promise<DiaryGame[]> = isDemo
      ? import("@/lib/demo-data").then(({ demoGames }) =>
          demoGames.filter((game) => game.title.toLocaleLowerCase("pt-BR").includes(debounced.toLocaleLowerCase("pt-BR"))),
        )
      : Promise.all([
          // Custom games of the person's clubs come first; a failure there never hides the catalog.
          searchCustomGames(supabase, debounced).catch(() => []),
          readJsonResponse<DiaryGame[]>(fetch(`/api/search?q=${encodeURIComponent(debounced)}`), "Não foi possível buscar jogos agora."),
        ]).then(([custom, catalog]) => withCustomGames<DiaryGame>(custom, Array.isArray(catalog) ? catalog : []));
    found
      .then((games) => {
        if (id === request.current) setSearch({ term: debounced, games: Array.isArray(games) ? games : [] });
      })
      .catch((error) => {
        if (id === request.current) setSearch({ term: debounced, games: [], error: userErrorMessage(error, "Não foi possível buscar jogos agora.") });
      });
  }, [debounced, isDemo, supabase]);
  const canAddCustom = !isDemo && clubs.length > 0 && active && Boolean(search) && !waiting && !search?.error;

  return (
    <div className="space-y-4">
      <SearchField
        value={term}
        onValueChange={setTerm}
        label="Buscar jogo"
        placeholder="Buscar jogo"
        autoFocus={autoFocus}
        autoComplete="off"
        maxLength={120}
      />
      {/* The results area keeps a minimum height, so the sheet does not resize while typing. */}
      <div className="min-h-[16rem]">
        {!active ? (
          offered.length > 0 ? (
            <section>
              <h3 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">{suggestionsTitle}</h3>
              <Rows games={offered} taken={taken} onPick={onPick} />
            </section>
          ) : (
            <p className="px-4 pt-2 text-subhead text-label-2">Digite pelo menos duas letras do nome do jogo.</p>
          )
        ) : search && (search.games.length > 0 || !waiting) ? (
          search.error ? (
            <EmptyState compact icon={<SearchX />} title="Busca indisponível" message={search.error} />
          ) : search.games.length > 0 ? (
            <div className={waiting ? "opacity-60 transition-opacity" : undefined}>
              <Rows games={search.games} taken={taken} onPick={onPick} />
            </div>
          ) : (
            <EmptyState compact icon={<SearchX />} title="Nenhum jogo encontrado" message={`Nada no catálogo para “${search.term}”.`} />
          )
        ) : showSkeleton ? (
          <RowsSkeleton />
        ) : null}
        {canAddCustom && (
          <div className="mt-4 text-center">
            {Boolean(search?.games.length) && <p className="mb-2 text-footnote text-label-2">Não achou o jogo?</p>}
            <Button
              block
              variant={search?.games.length ? "gray" : "tinted"}
              className="h-auto min-h-11 whitespace-normal py-2.5"
              onClick={() => setCustomOpen(true)}
            >
              <Plus aria-hidden className="size-4" />
              Adicionar jogo personalizado ao clube
            </Button>
          </div>
        )}
      </div>
      <CustomGameSheet
        open={customOpen}
        onOpenChange={setCustomOpen}
        clubs={clubs}
        initialTitle={debounced}
        onSaved={(game) => onPick({ ...game, image_url: game.image_url ?? null })}
      />
    </div>
  );
}
