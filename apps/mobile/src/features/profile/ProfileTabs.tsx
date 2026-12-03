import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import type { Game, UserPlatform } from '@clube-do-jogo/domain';
import { GameListRow } from '@/components/GameListRow';
import { EmptyState } from '@/components/StateViews';
import { SwipePanels, useSlidingIndicator } from '@/components/SwipeTabs';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { FavoriteGameCard } from './FavoriteGameCard';
import { PlatformCard } from './PlatformCard';

const TABS = [
  { key: 'favorites', label: 'Favoritos', icon: 'heart-outline' as const },
  { key: 'backlog', label: 'Biblioteca', icon: 'library-outline' as const },
  { key: 'completed', label: 'Finalizados', icon: 'flag-outline' as const },
  { key: 'platforms', label: 'Consoles', icon: 'game-controller-outline' as const },
];
type TabKey = typeof TABS[number]['key'];
const TAB_KEYS: readonly TabKey[] = TABS.map(item => item.key);
const ROW_PADDING = spacing.xs;
const ROW_GAP = spacing.xs;

const EMPTY_TITLES: Record<Exclude<TabKey, 'platforms'>, { icon: keyof typeof Ionicons.glyphMap; title: string }> = {
  favorites: { icon: 'heart-outline', title: 'Nenhum jogo favoritado ainda.' },
  backlog: { icon: 'library-outline', title: 'Nenhum jogo na biblioteca ainda.' },
  completed: { icon: 'flag-outline', title: 'Nenhum jogo finalizado ainda.' },
};

export function ProfileTabs({ favorites, backlog, completed, platforms, onOpenGame, platformsHeader }: {
  favorites: Game[];
  backlog: Game[];
  completed: Game[];
  platforms: UserPlatform[];
  onOpenGame: (game: Game) => void;
  platformsHeader?: ReactNode;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [tab, setTab] = useState<TabKey>('favorites');
  const [width, setWidth] = useState(0);
  const segmentWidth = Math.max(0, (width - ROW_PADDING * 2 - ROW_GAP * (TABS.length - 1)) / TABS.length);
  const indicatorStyle = useSlidingIndicator(TAB_KEYS.indexOf(tab), segmentWidth, segmentWidth + ROW_GAP);
  const counts: Record<TabKey, number> = {
    favorites: favorites.length,
    backlog: backlog.length,
    completed: completed.length,
    platforms: platforms.length,
  };

  function panel(key: TabKey) {
    if (key === 'platforms') {
      return (
        <>
          {platformsHeader}
          {platforms.length ? (
            <View style={styles.platformGrid}>
              {platforms.map(platform => <PlatformCard key={platform.igdb_platform_id} platform={platform} />)}
            </View>
          ) : (
            <EmptyState icon="game-controller-outline" title="Nenhum console adicionado" />
          )}
        </>
      );
    }
    const games = key === 'favorites' ? favorites : key === 'backlog' ? backlog : completed;
    if (!games.length) return <EmptyState icon={EMPTY_TITLES[key].icon} title={EMPTY_TITLES[key].title} />;
    if (key === 'favorites') {
      return (
        <View style={styles.posterGrid}>
          {games.map(game => <FavoriteGameCard key={game.id} game={game} onPress={() => onOpenGame(game)} />)}
        </View>
      );
    }
    return (
      <View style={styles.list}>
        {games.map(game => <GameListRow key={game.id} game={game} onPress={() => onOpenGame(game)} />)}
      </View>
    );
  }

  return (
    <>
      <View style={styles.tabsRow} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? <Animated.View pointerEvents="none" style={[styles.indicator, indicatorStyle]} /> : null}
        {TABS.map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              accessibilityRole="tab"
              accessibilityLabel={`${item.label}, ${counts[item.key]}`}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [styles.tabButton, pressed && !active && styles.tabButtonPressed]}
            >
              <Ionicons name={item.icon} size={16} color={active ? colors.violet300 : colors.zinc500} />
              <Text style={[styles.tabCount, active && styles.tabCountActive]}>{counts[item.key]}</Text>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <SwipePanels tabs={TAB_KEYS} value={tab} onChange={setTab} style={styles.section}>
        {panel}
      </SwipePanels>
    </>
  );
}

const useStyles = themedStyles(colors => ({
  tabsRow: { flexDirection: 'row', gap: ROW_GAP, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: ROW_PADDING, marginBottom: spacing.lg },
  indicator: { position: 'absolute', top: ROW_PADDING, bottom: ROW_PADDING, left: ROW_PADDING, borderRadius: radii.lg, backgroundColor: 'rgba(139,92,246,0.12)' },
  tabButton: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radii.lg, paddingVertical: spacing.sm },
  tabButtonPressed: { opacity: 0.7 },
  tabCount: { fontSize: 13, fontWeight: '900', color: colors.zinc400 },
  tabCountActive: { color: colors.violet300 },
  tabLabel: { fontSize: 11, fontWeight: '800', color: colors.zinc500 },
  tabLabelActive: { color: colors.violet300 },
  section: { marginBottom: spacing.lg },
  list: { gap: spacing.sm },
  posterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  platformGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
}));
