import { useState } from 'react';
import { View } from 'react-native';
import { useGameSearch } from '@clube-do-jogo/client';
import type { Game, RankingItem, VoteChoice } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';
import { VoteButtons } from './VoteButtons';

export function AddGameSheet({ open, onClose, ranking, wouldPlayBlocked, onChoose }: {
  open: boolean;
  onClose: () => void;
  ranking: readonly RankingItem[];
  wouldPlayBlocked: boolean;
  onChoose: (game: Game, choice: VoteChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const search = useGameSearch(query);
  const term = query.trim();
  const results = term.length > 1 ? (search.data ?? []) : [];
  const waiting = term.length > 1 && search.isFetching;
  return (
    <Sheet open={open} onClose={onClose} onClosed={() => setQuery('')} title="Adicionar jogo à votação" size="full">
      <View className="gap-4 px-4 pb-6">
        <SearchField autoFocus value={query} onChangeText={setQuery} placeholder="Nome do jogo" accessibilityLabel="Nome do jogo" loading={waiting} />
        {waiting && !results.length ? (
          <View className="gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-card" />
            ))}
          </View>
        ) : search.error && term.length > 1 ? (
          <EmptyState icon="alert-circle" title={search.error.message} />
        ) : results.length ? (
          <Card className={waiting ? 'opacity-60' : ''}>
            {results.map((game, i) => {
              const existing = ranking.find((item) => item.game.id === game.id);
              const meta = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean).join(' · ');
              return (
                <View key={game.id} className={`px-4 py-3 ${i ? 'border-t-hairline border-separator' : ''}`}>
                  <View className="min-w-0 flex-row items-center gap-3">
                    <Poster thumb src={game.image_url} title={game.title} width={48} />
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={2} className="text-headline">
                        {game.title}
                      </Text>
                      {meta ? <Text className="mt-0.5 text-footnote text-label-2">{meta}</Text> : null}
                    </View>
                  </View>
                  <VoteButtons className="mt-3" value={existing?.myChoice ?? null} wouldPlayBlocked={wouldPlayBlocked} onChange={(choice) => onChoose(game, choice)} />
                </View>
              );
            })}
          </Card>
        ) : (
          <EmptyState
            icon="search"
            title={term.length > 1 ? 'Nenhum jogo encontrado' : 'Busque pelo nome do jogo'}
            message={term.length > 1 ? 'Confira o nome ou tente outro termo.' : 'Seu voto coloca o jogo na votação do clube.'}
          />
        )}
      </View>
    </Sheet>
  );
}
