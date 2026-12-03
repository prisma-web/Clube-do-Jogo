import { useCallback, useEffect, type ReactNode } from 'react';
import { Text, View, type AccessibilityActionEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { moveItem } from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { radii, spacing, themedStyles, useNativeTheme, useThemeColors } from '@/theme';
import type { VitrineGame } from './VitrineBand';
import { movePositions, orderFromPositions, reorderSlot } from './vitrine-geometry';

export const ROW_HEIGHT = 60;
const GRIP_SLOP = 3;
const SETTLE = { damping: 28, stiffness: 300, overshootClamping: true } as const;

export function SortableGames({ games, selectedId = null, dimmed, onReorder, renderAction, onDragging }: {
  games: VitrineGame[];
  selectedId?: string | null;
  dimmed?: ReadonlySet<string>;
  onReorder: (ids: string[]) => void;
  renderAction: (game: VitrineGame) => ReactNode;
  onDragging: (dragging: boolean) => void;
}) {
  const styles = useGameRowStyles();
  const ids = games.map(game => game.id);
  const key = ids.join('|');
  const membership = [...ids].sort().join('|');
  const positions = useSharedValue<Record<string, number>>(Object.fromEntries(ids.map((id, index) => [id, index])));
  const animate = useSharedValue(false);
  const dragId = useSharedValue<string | null>(null);
  const dragY = useSharedValue(0);
  const startSlot = useSharedValue(0);

  useEffect(() => {
    animate.set(false);
  }, [animate, membership]);

  useEffect(() => {
    positions.set(Object.fromEntries(key.split('|').map((id, index) => [id, index])));
  }, [key, positions]);

  const drop = useCallback((next: string[]) => {
    onDragging(false);
    onReorder(next);
  }, [onDragging, onReorder]);

  return (
    <View style={[styles.card, { height: games.length * ROW_HEIGHT }]}>
      {games.map((game, index) => (
        <SortableRow
          key={game.id}
          game={game}
          index={index}
          count={games.length}
          selected={selectedId === game.id}
          positions={positions}
          animate={animate}
          dragId={dragId}
          dragY={dragY}
          startSlot={startSlot}
          onLift={() => onDragging(true)}
          onDrop={drop}
          onMove={direction => onReorder(moveItem(ids, index, index + direction))}
          dimmed={dimmed?.has(game.id) ?? false}
          action={renderAction(game)}
        />
      ))}
    </View>
  );
}

function SortableRow({ game, index, count, selected, positions, animate, dragId, dragY, startSlot, onLift, onDrop, onMove, dimmed, action }: {
  game: VitrineGame;
  index: number;
  count: number;
  selected: boolean;
  positions: SharedValue<Record<string, number>>;
  animate: SharedValue<boolean>;
  dragId: SharedValue<string | null>;
  dragY: SharedValue<number>;
  startSlot: SharedValue<number>;
  onLift: () => void;
  onDrop: (ids: string[]) => void;
  onMove: (direction: -1 | 1) => void;
  dimmed: boolean;
  action: ReactNode;
}) {
  const styles = useGameRowStyles();
  const colors = useThemeColors();
  const { reduceMotion } = useNativeTheme();
  const id = game.id;

  const liftedColor = colors.selected;
  const style = useAnimatedStyle(() => {
    const lifted = dragId.value === id;
    const y = (positions.value[id] ?? index) * ROW_HEIGHT;
    const settle = animate.value && !reduceMotion ? withSpring(y, SETTLE) : y;
    return {
      zIndex: lifted ? 10 : 0,
      shadowOpacity: lifted ? 0.35 : 0,
      backgroundColor: lifted ? liftedColor : 'transparent',
      transform: [
        { translateY: lifted ? dragY.value : settle },
        { scale: reduceMotion ? 1 : withTiming(lifted ? 1.03 : 1, { duration: 120 }) },
      ],
    };
  });

  const grip = Gesture.Pan()
    .activeOffsetY([-GRIP_SLOP, GRIP_SLOP])
    .onStart(() => {
      animate.set(true);
      startSlot.set(positions.value[id] ?? index);
      dragY.set(startSlot.value * ROW_HEIGHT);
      dragId.set(id);
      runOnJS(onLift)();
    })
    .onUpdate(event => {
      if (dragId.value !== id) return;
      dragY.set(startSlot.value * ROW_HEIGHT + event.translationY);
      const to = reorderSlot(startSlot.value, event.translationY, ROW_HEIGHT, count);
      if (to !== positions.value[id]) positions.set(movePositions(positions.value, id, to));
    })
    .onFinalize(() => {
      if (dragId.value !== id) return;
      dragId.set(null);
      runOnJS(onDrop)(orderFromPositions(positions.value));
    });

  function onAccessibilityAction(event: AccessibilityActionEvent) {
    if (event.nativeEvent.actionName === 'increment' && index < count - 1) onMove(1);
    if (event.nativeEvent.actionName === 'decrement' && index > 0) onMove(-1);
  }

  return (
    <Animated.View style={[styles.sortRow, style]}>
      <GestureDetector gesture={grip}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Mover ${game.title}`}
          accessibilityHint="Arraste para mudar a ordem."
          accessibilityActions={[{ name: 'increment', label: 'Mover para baixo' }, { name: 'decrement', label: 'Mover para cima' }]}
          onAccessibilityAction={onAccessibilityAction}
          style={styles.grip}
        >
          <Ionicons name="reorder-three" size={22} color={colors.zinc500} />
        </View>
      </GestureDetector>
      <Image source={{ uri: gameCoverUrl(game.image_url) }} style={[styles.cover, selected && styles.coverSelected, dimmed && styles.dimmed]} contentFit="cover" />
      <Text style={[styles.rowTitle, dimmed && styles.dimmed]} numberOfLines={1}>{game.title}</Text>
      {action}
    </Animated.View>
  );
}

export const useGameRowStyles = themedStyles(colors => ({
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  cover: { width: 30, height: 40, borderRadius: 4, backgroundColor: colors.zinc900 },
  coverSelected: { borderWidth: 2, borderColor: colors.violet400 },
  sortRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.xs,
    borderRadius: radii.lg,
    shadowColor: '#000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  grip: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
}));
