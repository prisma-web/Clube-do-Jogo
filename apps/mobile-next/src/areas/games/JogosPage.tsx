import { useState } from 'react';
import { View } from 'react-native';
import { useDiscovery, useGameSearch } from '@clube-do-jogo/client';
import { discoverSourceLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameGrid } from '@/components/GameCard';
import { EmptyState, QueryState } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { SectionHeader } from '@/ui/list';
import { Screen } from '@/ui/screen';

export function JogosPage() {
  const { userId, isDemo } = useApp();
  const signedIn = !!userId || isDemo;
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 1;
  const popular = useDiscovery('recent');
  const results = useGameSearch(query);
  return (
    <Screen keyboard>
      <SearchField value={query} onChangeText={setQuery} placeholder="Buscar jogos" loading={searching && results.isFetching} />
      {searching ? (
        <QueryState query={results} isEmpty={(games) => games.length === 0} empty={<EmptyState icon="search" title="Nenhum jogo encontrado" />}>
          {(games) => <GameGrid games={games.map((g) => ({ id: g.id, title: g.title, image_url: g.image_url ?? null, release_year: g.release_year ?? null, platforms: g.platforms ?? null }))} signedIn={signedIn} />}
        </QueryState>
      ) : (
        <View className="gap-3">
          <SectionHeader title={discoverSourceLabels.recent} />
          <QueryState query={popular}>
            {(items) => <GameGrid games={items.map(({ game: g }) => ({ id: g.id, title: g.title, image_url: g.image_url ?? null, release_year: g.release_year ?? null, platforms: g.platforms ?? null }))} signedIn={signedIn} />}
          </QueryState>
        </View>
      )}
    </Screen>
  );
}
