"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
  GOTY_2026_CURATED_CATALOG,
  gotyGamePageId,
  type GotyPersonalCategory,
  type GotyPersonalPick,
  type GotySearchGameResult,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { GameInfoLink } from "@/components/game/game-info-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Sheet } from "@/components/ui/sheet";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useUrlText } from "@/hooks/use-url-state";
import { apiFetch } from "@/lib/api-client";

const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function demoSearch(query: string) {
  const needle = fold(query);
  return GOTY_2026_CURATED_CATALOG.filter((game) => !needle || fold(game.title).includes(needle)).slice(0, 18);
}

const ALL_YEARS = "todos-os-anos";

type Results = { key: string; items: GotySearchGameResult[]; error: string | null };

export function GotyPickerSheet({
  category,
  current,
  currentCover,
  onClose,
  onPick,
  onClear,
}: {
  category: GotyPersonalCategory | null;
  current: GotyPersonalPick | null;
  currentCover?: string | null;
  onClose: () => void;
  onPick: (game: GotySearchGameResult) => Promise<boolean>;
  onClear: () => Promise<void>;
}) {
  const { isDemo } = useApp();
  const [query, setQuery] = useUrlText("modalQuery");
  const [yearsParam, setYearsParam] = useUrlText("modalTab");
  const allYears = yearsParam === ALL_YEARS;
  const setAllYears = (next: boolean) => setYearsParam(next ? ALL_YEARS : "");
  const [results, setResults] = useState<Results | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const debounced = useDebouncedValue(query.trim(), 260);
  const open = Boolean(category);
  const key = `${debounced}|${allYears}`;

  useEffect(() => {
    if (!open) return;
    if (isDemo) {
      queueMicrotask(() => setResults({ key, items: demoSearch(debounced), error: null }));
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ q: debounced, includeAllYears: String(allYears), limit: "18" });
    void apiFetch(`/api/goty/search-games?${params}`)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { items?: GotySearchGameResult[]; error?: string } | null;
        if (!response.ok) throw new Error(payload?.error || "Não foi possível buscar jogos.");
        if (!cancelled) setResults({ key, items: payload?.items || [], error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setResults({ key, items: [], error: error instanceof Error ? error.message : "Não foi possível buscar jogos." });
      });
    return () => {
      cancelled = true;
    };
  }, [allYears, debounced, isDemo, key, open]);

  const loading = !results || results.key !== key;
  const searching = useDelayedFlag(open && loading);

  function close() {
    setResults(null);
    onClose();
  }

  async function choose(game: GotySearchGameResult) {
    setSaving(game.id);
    const saved = await onPick(game).finally(() => setSaving(null));
    if (saved) close();
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={category ? category.name : "Escolher jogo"}
    >
      <div className="space-y-4 pb-2 pt-1">
        <SearchField
          value={query}
          onValueChange={setQuery}
          busy={searching}
          label={allYears ? "Buscar jogo" : "Buscar jogo de 2026"}
          placeholder={allYears ? "Buscar jogo" : "Jogos de 2026"}
        />
        {!query && category?.description && <p className="text-subhead text-label-2">{category.description}</p>}
        {!query && current && (
          <ListSection title="Sua escolha">
            <ListRow
              leading={
                <Poster
                  thumb
                  src={currentCover ?? current.game_image_url}
                  title={current.game_title}
                  gameId={gotyGamePageId(current.game_id)}
                  className="my-1.5 w-10"
                />
              }
              title={current.game_title}
              trailing={
                <Button size="sm" variant="destructive" onClick={() => void onClear()}>
                  Remover
                </Button>
              }
            />
          </ListSection>
        )}
        {results?.error && <Notice tone="error">{results.error}</Notice>}
        {loading ? (
          <ListSkeleton count={4} />
        ) : results.items.length === 0 ? (
          <EmptyState
            compact
            title={allYears ? "Nenhum jogo encontrado" : "Nenhum lançamento de 2026 encontrado"}
            message={allYears ? undefined : "Tente outro nome ou ligue Outros anos."}
          />
        ) : (
          <ListSection>
            {results.items.map((game) => {
              const chosen = current?.game_title.toLowerCase() === game.title.toLowerCase();
              const gameId = gotyGamePageId(game.id);
              return (
                <ListRow
                  key={`${game.id}:${game.igdb_id ?? ""}`}
                  onClick={saving ? undefined : () => void choose(game)}
                  aside={gameId && <GameInfoLink gameId={gameId} title={game.title} />}
                  leading={<Poster thumb src={game.image_url} title={game.title} className="my-1.5 w-10" />}
                  title={<span className="line-clamp-2 whitespace-normal">{game.title}</span>}
                  subtitle={[game.eligibility_label, ...(game.genres || []).slice(0, 2)].filter(Boolean).join(" · ")}
                  trailing={
                    saving === game.id ? (
                      <span className="text-footnote text-label-3">Salvando…</span>
                    ) : chosen ? (
                      <Check aria-label="Sua escolha" className="size-5 text-accent-text" />
                    ) : undefined
                  }
                />
              );
            })}
          </ListSection>
        )}
        <ListSection>
          <ListRow
            title="Outros anos"
            subtitle="Para um jogo de 2026 que o catálogo registra em outro ano"
            trailing={<Switch label="Outros anos" checked={allYears} onCheckedChange={setAllYears} />}
          />
        </ListSection>
      </div>
    </Sheet>
  );
}
