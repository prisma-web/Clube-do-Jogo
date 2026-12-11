import { useState } from 'react';
import { View } from 'react-native';
import { collapsedTiles, consoleLabels, SHOW_LESS, showMoreLabel } from '@clube-do-jogo/domain';
import { Press, Text } from '@/ui/base';
import { ConsoleIcon, type ConsolePlatform } from './ConsoleIcon';
import { bounded, PLATFORM_CATALOG_MAX } from '@/ui/bounded';

export function ConsoleTile({ platform }: { platform: ConsolePlatform & { name: string } }) {
  return (
    <View className="min-h-14 min-w-0 flex-row items-center gap-2 rounded-card bg-fill-4 px-2.5 py-2">
      <ConsoleIcon platform={platform} size={20} />
      <Text numberOfLines={2} className="min-w-0 flex-1 text-subhead leading-tight text-label">
        {platform.name}
      </Text>
    </View>
  );
}

export function ConsoleTiles({ platforms, title = 'Consoles' }: { platforms: readonly (ConsolePlatform & { name: string; igdb_platform_id: number })[]; title?: string }) {
  const [open, setOpen] = useState(false);
  if (!platforms.length) return null;
  const { count, toggle } = collapsedTiles(platforms.length, open);
  return (
    <View accessibilityLabel={title} className="min-w-0">
      <Text accessibilityRole="header" display className="text-title3 text-label">
        {title}
      </Text>
      <View className="mt-2.5 flex-row flex-wrap" style={{ gap: 8 }}>
        {bounded(platforms.slice(0, count), PLATFORM_CATALOG_MAX).map((item) => (
          <View key={item.igdb_platform_id} style={{ width: '48.5%' }}>
            <ConsoleTile platform={item} />
          </View>
        ))}
        {toggle ? (
          <Press
            label={toggle.kind === 'more' ? showMoreLabel(toggle.rest) : consoleLabels.showLessA11y}
            accessibilityState={{ expanded: toggle.kind === 'less' }}
            onPress={() => setOpen(toggle.kind === 'more')}
            style={{ width: '48.5%' }}
            className="min-h-14 items-center justify-center rounded-card border border-dashed border-separator px-3"
          >
            <Text className="text-subhead font-semibold text-label-2">{toggle.kind === 'more' ? `+${toggle.rest}` : SHOW_LESS}</Text>
          </Press>
        ) : null}
      </View>
    </View>
  );
}
