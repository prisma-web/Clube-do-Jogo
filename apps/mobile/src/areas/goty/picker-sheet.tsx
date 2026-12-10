import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useGotySearch } from '@clube-do-jogo/client';
import { gameHref, gotyCopy, gotyGamePageId, openGameLabel, type GotyPersonalCategory, type GotyPersonalPick, type GotySearchGameResult } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Switch } from '@/ui/controls';
import { EmptyState, ListSkeleton } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { ListRow, ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';

function useDebounced(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [ms, value]);
  return settled;
}

export function PickerSheet({ category, current, currentCover, onClose, onPick, onClear }: { category: GotyPersonalCategory | null; current: GotyPersonalPick | null; currentCover: string | null; onClose: () => void; onPick: (game: GotySearchGameResult) => Promise<boolean>; onClear: () => void }) {
  const [query, setQuery] = useState('');
  const [allYears, setAllYears] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [shown, setShown] = useState(category);
  if (category && category !== shown) setShown(category);
  const sheetCategory = category ?? shown;
  const open = Boolean(category);
  const debounced = useDebounced(query.trim(), 260);
  const results = useGotySearch({ query: debounced, includeAllYears: allYears, enabled: open });
  const loading = results.isFetching && !results.data;
  const items = results.data ?? [];

  const reset = () => {
    setQuery('');
    setAllYears(false);
    setSaving(null);
  };

  async function choose(game: GotySearchGameResult) {
    if (saving) return;
    setSaving(game.id);
    const saved = await onPick(game).finally(() => setSaving(null));
    if (saved) onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} onClosed={reset} size="full" title={sheetCategory ? sheetCategory.name : gotyCopy.pickerTitle}>
      <View className="gap-4 px-4 pb-2 pt-1">
        <SearchField value={query} onChangeText={setQuery} loading={results.isFetching} accessibilityLabel={allYears ? gotyCopy.searchGame : gotyCopy.searchGame2026} placeholder={allYears ? gotyCopy.searchGame : gotyCopy.games2026} />
        {!query && sheetCategory?.description ? <Text className="text-subhead text-label-2">{sheetCategory.description}</Text> : null}
        {!query && current ? (
          <ListSection title={gotyCopy.yourPick}>
            <ListRow
              leading={
                <View className="my-1.5">
                  <Poster thumb src={currentCover ?? current.game_image_url} title={current.game_title} width={40} />
                </View>
              }
              title={current.game_title}
              trailing={<Button size="sm" variant="destructive" title={gotyCopy.removePick} onPress={onClear} />}
            />
          </ListSection>
        ) : null}
        {results.error ? <Notice tone="error">{results.error.message || gotyCopy.searchError}</Notice> : null}
        {loading ? (
          <ListSkeleton rows={4} />
        ) : items.length === 0 ? (
          results.error ? null : <EmptyState title={allYears ? gotyCopy.noGameFound : gotyCopy.no2026GameFound} message={allYears ? undefined : gotyCopy.no2026GameHint} />
        ) : (
          <ListSection>
            {items.map((game) => {
              const chosen = current?.game_title.toLowerCase() === game.title.toLowerCase();
              const gameId = gotyGamePageId(game.id);
              return (
                <ListRow
                  key={`${game.id}:${game.igdb_id ?? ''}`}
                  onPress={saving ? undefined : () => void choose(game)}
                  chevron={false}
                  leading={
                    <View className="my-1.5">
                      <Poster thumb src={game.image_url} title={game.title} width={40} />
                    </View>
                  }
                  title={game.title}
                  subtitle={[game.eligibility_label, ...(game.genres || []).slice(0, 2)].filter(Boolean).join(' · ')}
                  trailing={
                    <>
                      {saving === game.id ? (
                        <View className="flex-row items-center gap-1.5">
                          <ActivityIndicator size="small" />
                          <Text className="text-footnote text-label-3">{gotyCopy.saving}</Text>
                        </View>
                      ) : chosen ? (
                        <View accessibilityLabel={gotyCopy.yourPick}>
                          <Icon name="check" size={20} color="accent-text" />
                        </View>
                      ) : null}
                      {gameId ? <IconButton icon="info" size="sm" variant="plain" label={openGameLabel(game.title)} onPress={() => go(gameHref(gameId))} /> : null}
                    </>
                  }
                />
              );
            })}
          </ListSection>
        )}
        <ListSection>
          <ListRow title={gotyCopy.otherYears} subtitle={gotyCopy.otherYearsHint} trailing={<Switch label={gotyCopy.otherYears} value={allYears} onChange={setAllYears} />} />
        </ListSection>
      </View>
    </Sheet>
  );
}
