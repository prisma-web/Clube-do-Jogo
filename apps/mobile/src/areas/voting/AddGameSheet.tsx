import { useState } from 'react';
import { View } from 'react-native';
import { useGameSearch } from '@clube-do-jogo/client';
import { matchesSearch, votingTabLabels, withCustomGames, type Game, type RankingItem, type VoteChoice } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { CustomGameSheet } from '@/areas/games/CustomGameSheet';
import { CustomGameBadge } from '@/areas/games/GameSections';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';
import { VoteButtons } from '@/ui/vote';
import { bounded, SEARCH_RESULTS_MAX } from '@/ui/bounded';

export function AddGameSheet({ open, onClose, ranking, wouldPlayBlocked, onChoose }: {
  open: boolean;
  onClose: () => void;
  ranking: readonly RankingItem[];
  wouldPlayBlocked: boolean;
  onChoose: (game: Game, choice: VoteChoice) => void;
}) {
  const { club, isDemo } = useApp();
  const [query, setQuery] = useState('');
  const [created, setCreated] = useState<readonly Game[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const search = useGameSearch(query);
  const term = query.trim();
  const searched = term.length > 1;
  const results = searched ? withCustomGames(created.filter((game) => matchesSearch(game, term)), search.data ?? []) : [];
  const waiting = searched && search.isFetching;
  const canAddCustom = searched && !search.error && !waiting && !isDemo && !!club;
  return (
    <>
      <Sheet open={open} onClose={onClose} onClosed={() => setQuery('')} title="Adicionar jogo à votação" size="full">
        <View className="gap-4 px-4 pb-6">
          <SearchField autoFocus value={query} onChangeText={setQuery} placeholder="Nome do jogo" accessibilityLabel="Nome do jogo" loading={waiting} />
          {waiting && !results.length ? (
            <View className="gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-28 w-full rounded-card" />
              ))}
            </View>
          ) : search.error && searched ? (
            <EmptyState icon="alert-circle" title={search.error.message} />
          ) : results.length ? (
            <Card className={waiting ? 'opacity-60' : ''}>
              {bounded(results, SEARCH_RESULTS_MAX).map((game, i) => {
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
                        {game.custom_club_id ? <CustomGameBadge clubName={null} /> : null}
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
              title={searched ? votingTabLabels.searchNotFound : votingTabLabels.searchPrompt}
              message={searched ? votingTabLabels.searchNotFoundMessage : votingTabLabels.searchPromptMessage}
            />
          )}
          {canAddCustom && club ? (
            <View className="items-center gap-2">
              {results.length ? <Text className="text-footnote text-label-2">{votingTabLabels.notFoundQuestion}</Text> : null}
              <Button block wrap icon="plus" variant={results.length ? 'gray' : 'filled'} title={votingTabLabels.addCustomGame(club.name)} onPress={() => setCustomOpen(true)} />
            </View>
          ) : null}
        </View>
      </Sheet>
      {club ? (
        <CustomGameSheet
          open={customOpen}
          onClose={() => setCustomOpen(false)}
          club={club}
          initialTitle={term}
          onSaved={(game) => setCreated((current) => [game, ...current])}
        />
      ) : null}
    </>
  );
}
