import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useGameSearch, useShelves } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import { userErrorMessage, type Game } from '@clube-do-jogo/domain';
import { GameRowBody } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { Icon, Press, Text } from '@/ui/base';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { Card } from '@/ui/list';

const diaryGame = (game: Game): DiaryGame => ({
  id: game.id,
  title: game.title,
  image_url: game.image_url ?? null,
  release_year: game.release_year ?? null,
  platforms: game.platforms ?? null,
  custom_club_id: game.custom_club_id ?? null,
});

function Rows({ games, taken, onToggle }: { games: readonly DiaryGame[]; taken: ReadonlySet<string>; onToggle: (game: DiaryGame, chosen: boolean) => void }) {
  return (
    <Card>
      {games.map((game, index) => {
        const chosen = taken.has(game.id);
        return (
          <View key={game.id}>
            {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
            <Press feedback="row" label={game.title} accessibilityState={{ selected: chosen }} onPress={() => onToggle(game, chosen)} className="min-h-[67px] flex-row items-center gap-3 px-4 py-1.5">
              <GameRowBody game={toRegistroGame(game)} />
              <View style={{ opacity: chosen ? 1 : 0 }}>
                <Icon name="check" size={20} color="accent-text" />
              </View>
            </Press>
          </View>
        );
      })}
    </Card>
  );
}

function RowsSkeleton() {
  return (
    <View accessibilityLabel="Buscando jogos" className="overflow-hidden rounded-card bg-surface-card">
      {[0, 1, 2, 3].map((index) => (
        <View key={index} className="min-h-[67px] flex-row items-center gap-3 px-4 py-1.5">
          <Skeleton className="aspect-[3/4] w-10 rounded-[8px]" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function GamePicker({ taken, onPick, onRemove, suggestions }: { taken: ReadonlySet<string>; onPick: (game: DiaryGame) => unknown; onRemove: (game: DiaryGame) => unknown; suggestions?: readonly DiaryGame[] }) {
  const [text, setText] = useState('');
  const saving = useRef(new Set<string>());
  const term = text.trim();
  const active = term.length > 1;
  const search = useGameSearch(text);
  const shelves = useShelves(!suggestions);
  const offered = useMemo(() => (suggestions ? [...suggestions] : (shelves.data ?? []).map((entry) => entry.game)).slice(0, 8), [shelves.data, suggestions]);
  const results = useMemo(() => (search.data ?? []).map(diaryGame), [search.data]);

  const toggle = async (game: DiaryGame, chosen: boolean) => {
    if (saving.current.has(game.id)) return;
    saving.current.add(game.id);
    try {
      await (chosen ? onRemove(game) : onPick(game));
    } finally {
      saving.current.delete(game.id);
    }
  };

  return (
    <View className="gap-4 pb-2">
      <SearchField value={text} onChangeText={setText} placeholder="Buscar jogo" accessibilityLabel="Buscar jogo" autoFocus autoCorrect={false} maxLength={120} loading={active && search.isFetching} />
      <View className="min-h-64">
        {!active ? (
          offered.length > 0 ? (
            <View>
              <Text accessibilityRole="header" className="mb-1.5 px-4 text-subhead font-semibold text-label-2">
                Seus jogos
              </Text>
              <Rows games={offered} taken={taken} onToggle={(game, chosen) => void toggle(game, chosen)} />
            </View>
          ) : (
            <Text className="px-4 pt-2 text-subhead text-label-2">Digite pelo menos duas letras do nome do jogo.</Text>
          )
        ) : search.error ? (
          <EmptyState icon="search-x" title="Busca indisponível" message={userErrorMessage(search.error, 'Tente de novo em instantes.')} />
        ) : results.length > 0 ? (
          <View style={{ opacity: search.isFetching ? 0.6 : 1 }}>
            <Rows games={results} taken={taken} onToggle={(game, chosen) => void toggle(game, chosen)} />
          </View>
        ) : search.data ? (
          <EmptyState icon="search-x" title="Nenhum jogo encontrado" message={`Nada no catálogo para “${term}”.`} />
        ) : (
          <RowsSkeleton />
        )}
      </View>
    </View>
  );
}
