import { AppState, View } from 'react-native';
import { useCatalogPending } from '@clube-do-jogo/client';
import { catalogPendingLabels } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Card } from '@/ui/list';
import { bounded, FEW_MAX } from '@/ui/bounded';

const visible = () => AppState.currentState === 'active';

export function CatalogPending({ search, enabled, onPublished }: { search: string; enabled: boolean; onPublished: () => unknown }) {
  const { items, busy, requestedIds, message, request } = useCatalogPending(search, { enabled, onPublished, visible });
  if (!items.length) return null;
  return (
    <View className="mt-6 gap-2">
      <View className="px-1">
        <Text accessibilityRole="header" className="text-headline">
          {catalogPendingLabels.title}
        </Text>
        <Text className="mt-0.5 text-footnote text-label-2">{catalogPendingLabels.description}</Text>
      </View>
      <Card>
        {bounded(items, FEW_MAX).map((item, index) => {
          const requested = requestedIds.has(item.id);
          return (
            <View key={item.id} className={`min-h-[3.25rem] flex-row items-center justify-between gap-3 px-4 py-2 ${index ? 'border-t border-separator' : ''}`}>
              <Text numberOfLines={1} className="min-w-0 flex-1 text-body">
                {item.title}
              </Text>
              <Button size="sm" variant={requested ? 'gray' : 'tinted'} loading={busy === item.id} disabled={!!busy || requested} title={requested ? catalogPendingLabels.requested : catalogPendingLabels.request} onPress={() => void request(item)} />
            </View>
          );
        })}
      </Card>
      <Text accessibilityLiveRegion="polite" className="min-h-[1.125rem] px-1 text-footnote text-label-2">
        {message}
      </Text>
    </View>
  );
}
