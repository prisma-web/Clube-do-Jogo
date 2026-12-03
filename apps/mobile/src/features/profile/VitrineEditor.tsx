import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View, useWindowDimensions, type AccessibilityActionEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  BACKDROP_TONES,
  DEFAULT_FRAMING,
  FAVORITE_SLOTS,
  backdropLeans,
  backdropIntensity,
  backdropPanelAt,
  backdropPanelFrame,
  backdropTone,
  framingAfterPan,
  framingAfterZoom,
  framingToStore,
  moveItem,
  type BackdropBand,
  type BackdropFraming,
} from '@clube-do-jogo/domain';
import { confirmDiscard } from '@/components/Sheet';
import { LoadingState } from '@/components/StateViews';
import { gameCoverUrl } from '@/lib/media';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';
import { useSaveProfileShowcase } from '@/state/diary-queries';
import { VitrineBand, framingMap, toneColor, useVitrineData, type LiveFraming, type VitrineGame } from './VitrineBand';
import {
  VITRINE_COVER_SIZE,
  movePositions,
  orderFromPositions,
  reorderSlot,
  steppedValue,
  vitrineBand,
  type Size,
} from './vitrine-geometry';

const ROW_HEIGHT = 60;
const HOLD_MS = 350;
const THUMB = 28;
const SETTLE = { damping: 28, stiffness: 300, overshootClamping: true } as const;

type BandLayout = { ids: string[]; band: BackdropBand; images: Size[] };

export function VitrineEditor({ userId, onClose }: { userId: string; onClose: () => void }) {
  const vitrine = useVitrineData(userId);
  const styles = useStyles();
  if (!vitrine.settled) {
    return (
      <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
        <View style={[styles.page, styles.centered]}>
          <LoadingState />
        </View>
      </Modal>
    );
  }
  return (
    <EditorBody
      userId={userId}
      favorites={vitrine.favorites}
      initialGames={vitrine.games}
      initialFraming={framingMap(vitrine.games, vitrine.showcase?.framing)}
      initialTone={backdropTone(vitrine.showcase?.tone).key}
      initialIntensity={backdropIntensity(vitrine.showcase?.intensity)}
      onClose={onClose}
    />
  );
}

function payloadOf(order: readonly string[], framing: Readonly<Record<string, BackdropFraming>>, tone: string, intensity: number) {
  return { gameIds: order.length ? [...order] : null, tone, intensity, framing: framingToStore(framing, order) };
}

function EditorBody({ userId, favorites, initialGames, initialFraming, initialTone, initialIntensity, onClose }: {
  userId: string;
  favorites: VitrineGame[];
  initialGames: VitrineGame[];
  initialFraming: Record<string, BackdropFraming>;
  initialTone: string;
  initialIntensity: number;
  onClose: () => void;
}) {
  const styles = useStyles();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const save = useSaveProfileShowcase();
  const [order, setOrder] = useState(() => initialGames.map(game => game.id));
  const [framing, setFraming] = useState(initialFraming);
  const [toneKey, setToneKey] = useState(initialTone);
  const [intensity, setIntensity] = useState(initialIntensity);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imageSizes, setImageSizes] = useState<Record<string, Size>>({});
  const [initial] = useState(() => JSON.stringify(payloadOf(initialGames.map(game => game.id), initialFraming, initialTone, initialIntensity)));

  const byId = useMemo(() => new Map([...initialGames, ...favorites].map(game => [game.id, game])), [favorites, initialGames]);
  const chosen = order.map(id => byId.get(id)).filter((game): game is VitrineGame => Boolean(game));
  const others = favorites.filter(game => !order.includes(game.id));
  const tone = backdropTone(toneKey);
  const full = order.length >= FAVORITE_SLOTS;
  const payload = payloadOf(order, framing, toneKey, intensity);
  const dirty = JSON.stringify(payload) !== initial;

  const live = useSharedValue<LiveFraming>({ id: null, ...DEFAULT_FRAMING });
  const framingShared = useSharedValue(framing);
  const layout = useSharedValue<BandLayout>({ ids: [], band: vitrineBand([], 0), images: [] });
  const target = useSharedValue<string | null>(null);
  const start = useSharedValue<BackdropFraming>(DEFAULT_FRAMING);
  const panning = useSharedValue(false);
  const pinching = useSharedValue(false);

  useEffect(() => {
    framingShared.set(framing);
  }, [framing, framingShared]);

  useEffect(() => {
    const band = vitrineBand(backdropLeans(chosen.length, userId), width);
    layout.set({
      ids: chosen.map(game => game.id),
      band,
      images: chosen.map(game => imageSizes[gameCoverUrl(game.image_url)] ?? VITRINE_COVER_SIZE),
    });
  }, [chosen, imageSizes, layout, userId, width]);

  const commitFraming = useCallback((id: string, x: number, y: number, zoom: number) => {
    setFraming(current => ({ ...current, [id]: { x, y, zoom } }));
  }, []);

  function requestClose() {
    if (!dirty) {
      onClose();
      return;
    }
    confirmDiscard(onClose);
  }

  function submit() {
    save.mutate(payload, { onSuccess: onClose });
  }

  function remove(id: string) {
    setOrder(current => current.filter(entry => entry !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function add(id: string) {
    if (full) return;
    setOrder(current => (current.includes(id) ? current : [...current, id]));
    setFraming(current => (current[id] ? current : { ...current, [id]: DEFAULT_FRAMING }));
  }

  const begin = (x: number, y: number) => {
    'worklet';
    const current = layout.value;
    const id = current.ids[backdropPanelAt(current.band, { x, y })];
    if (!id) {
      target.set(null);
      return;
    }
    const known = live.value.id === id ? live.value : framingShared.value[id] ?? DEFAULT_FRAMING;
    target.set(id);
    start.set({ x: known.x, y: known.y, zoom: known.zoom });
    live.set({ id, x: known.x, y: known.y, zoom: known.zoom });
    runOnJS(setSelectedId)(id);
  };

  const commit = () => {
    'worklet';
    const id = target.value;
    if (!id || live.value.id !== id) return;
    runOnJS(commitFraming)(id, live.value.x, live.value.y, live.value.zoom);
  };

  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(4)
    .onStart(event => {
      panning.set(true);
      begin(event.x, event.y);
    })
    .onUpdate(event => {
      const id = target.value;
      if (!id || pinching.value) return;
      const current = layout.value;
      const index = current.ids.indexOf(id);
      if (index < 0) return;
      const frame = backdropPanelFrame(current.band, index);
      const next = framingAfterPan(start.value, { x: event.translationX, y: event.translationY }, frame, current.images[index]);
      live.set({ id, x: next.x, y: next.y, zoom: live.value.zoom });
    })
    .onEnd(() => commit())
    .onFinalize(() => {
      panning.set(false);
    });

  const pinch = Gesture.Pinch()
    .onStart(event => {
      pinching.set(true);
      if (!panning.value) begin(event.focalX, event.focalY);
      start.set({ x: live.value.x, y: live.value.y, zoom: live.value.zoom });
    })
    .onUpdate(event => {
      const id = target.value;
      if (!id) return;
      const current = layout.value;
      const index = current.ids.indexOf(id);
      if (index < 0) return;
      const frame = backdropPanelFrame(current.band, index);
      const at = { x: event.focalX - frame.left, y: event.focalY };
      live.set({ id, ...framingAfterZoom(start.value, start.value.zoom * event.scale, at, frame, current.images[index]) });
    })
    .onEnd(() => commit())
    .onFinalize(() => {
      pinching.set(false);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(300)
    .maxDistance(40)
    .onEnd(event => {
      begin(event.x, event.y);
      const id = target.value;
      if (!id) return;
      live.set({ id, ...DEFAULT_FRAMING });
      runOnJS(commitFraming)(id, DEFAULT_FRAMING.x, DEFAULT_FRAMING.y, DEFAULT_FRAMING.zoom);
    });

  const tap = Gesture.Tap()
    .maxDistance(12)
    .requireExternalGestureToFail(doubleTap)
    .onEnd(event => {
      begin(event.x, event.y);
    });

  const bandGesture = Gesture.Simultaneous(Gesture.Simultaneous(pan, pinch), Gesture.Exclusive(doubleTap, tap));

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={requestClose}>
      <GestureHandlerRootView style={styles.page}>
        <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
          <Pressable onPress={requestClose} accessibilityRole="button" hitSlop={8} style={styles.headerButton}>
            <Text style={styles.headerCancel}>Cancelar</Text>
          </Pressable>
          <Text style={styles.headerTitle} accessibilityRole="header">Vitrine</Text>
          <Pressable
            onPress={submit}
            disabled={!dirty || save.isPending}
            accessibilityRole="button"
            accessibilityState={{ disabled: !dirty || save.isPending, busy: save.isPending }}
            hitSlop={8}
            style={[styles.headerButton, styles.headerTrailing]}
          >
            {save.isPending ? <ActivityIndicator color={colors.violet400} /> : (
              <Text style={[styles.headerSave, !dirty && styles.headerSaveDisabled]}>Salvar</Text>
            )}
          </Pressable>
        </View>
        {save.error ? <Text style={styles.error}>{save.error.message}</Text> : null}

        <GestureDetector gesture={bandGesture}>
          <View accessibilityLabel="Prévia da vitrine" accessibilityHint="Arraste um jogo para enquadrar, pince para aproximar ou afastar e toque duas vezes para voltar ao enquadramento automático.">
            <VitrineBand
              seed={userId}
              games={chosen}
              framing={framing}
              tone={tone}
              intensity={intensity}
              width={width}
              live={live}
              selectedId={selectedId}
              revealOnLoad={false}
              onSizes={setImageSizes}
            />
          </View>
        </GestureDetector>
        <Text style={styles.hint}>
          {chosen.length ? 'Arraste para enquadrar, pince para aproximar ou afastar, toque duas vezes para voltar ao automático.' : 'Escolha jogos favoritos para a vitrine.'}
        </Text>

        <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]} scrollEnabled={!dragging}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Jogos na vitrine</Text>
            <Text style={styles.sectionCount}>{chosen.length}/{FAVORITE_SLOTS}</Text>
          </View>
          {chosen.length ? (
            <SortableGames
              games={chosen}
              selectedId={selectedId}
              onReorder={setOrder}
              onRemove={remove}
              onDragging={setDragging}
            />
          ) : (
            <Text style={styles.muted}>Nenhum jogo escolhido: a vitrine mostra seus destaques.</Text>
          )}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Favoritos</Text>
          </View>
          {full && others.length ? <Text style={styles.muted}>A vitrine mostra até {FAVORITE_SLOTS} jogos. Tire um para adicionar outro.</Text> : null}
          {others.length ? (
            <View style={styles.card}>
              {others.map((game, index) => (
                <Pressable
                  key={game.id}
                  onPress={() => add(game.id)}
                  disabled={full}
                  accessibilityRole="button"
                  accessibilityLabel={`Adicionar ${game.title} à vitrine`}
                  accessibilityState={{ disabled: full }}
                  style={[styles.row, index > 0 && styles.separated, full && styles.rowDisabled]}
                >
                  <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" />
                  <Text style={styles.rowTitle} numberOfLines={1}>{game.title}</Text>
                  <Ionicons name="add-circle-outline" size={22} color={full ? colors.zinc600 : colors.violet400} />
                </Pressable>
              ))}
            </View>
          ) : favorites.length ? null : (
            <Text style={styles.muted}>Marque jogos como favoritos para usá-los na vitrine.</Text>
          )}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Cor</Text>
            <Text style={styles.sectionCount}>{tone.label}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
            {BACKDROP_TONES.map(entry => {
              const selected = entry.key === toneKey;
              return (
                <Pressable
                  key={entry.key}
                  onPress={() => setToneKey(entry.key)}
                  accessibilityRole="radio"
                  accessibilityLabel={entry.label}
                  accessibilityState={{ checked: selected }}
                  style={styles.swatchTarget}
                >
                  <View style={[styles.swatch, { backgroundColor: entry.saturation > 0 || entry.key === 'accent' ? toneColor(entry, colors.violet400) : `hsl(0, 0%, ${Math.round(42 * entry.depth)}%)` }]}>
                    {selected ? <View style={styles.swatchRing} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          {tone.saturation > 0 || tone.key === 'accent' ? (
            <View style={styles.intensity}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Intensidade da cor</Text>
                <Text style={styles.sectionCount}>{intensity}%</Text>
              </View>
              <IntensitySlider value={intensity} color={toneColor(tone, colors.violet400)} onChange={setIntensity} />
            </View>
          ) : null}
        </ScrollView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function SortableGames({ games, selectedId, onReorder, onRemove, onDragging }: {
  games: VitrineGame[];
  selectedId: string | null;
  onReorder: (ids: string[]) => void;
  onRemove: (id: string) => void;
  onDragging: (dragging: boolean) => void;
}) {
  const styles = useStyles();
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
          onRemove={() => onRemove(game.id)}
        />
      ))}
    </View>
  );
}

function SortableRow({ game, index, count, selected, positions, animate, dragId, dragY, startSlot, onLift, onDrop, onMove, onRemove }: {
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
  onRemove: () => void;
}) {
  const styles = useStyles();
  const colors = useThemeColors();
  const { reduceMotion } = useNativeTheme();
  const id = game.id;

  const style = useAnimatedStyle(() => {
    const lifted = dragId.value === id;
    const y = (positions.value[id] ?? index) * ROW_HEIGHT;
    const settle = animate.value && !reduceMotion ? withSpring(y, SETTLE) : y;
    return {
      zIndex: lifted ? 10 : 0,
      shadowOpacity: lifted ? 0.35 : 0,
      transform: [
        { translateY: lifted ? dragY.value : settle },
        { scale: reduceMotion ? 1 : withTiming(lifted ? 1.03 : 1, { duration: 120 }) },
      ],
    };
  });

  const grip = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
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
          accessibilityHint="Segure e arraste para mudar a ordem."
          accessibilityActions={[{ name: 'increment', label: 'Mover para baixo' }, { name: 'decrement', label: 'Mover para cima' }]}
          onAccessibilityAction={onAccessibilityAction}
          style={styles.grip}
        >
          <Ionicons name="reorder-three" size={22} color={colors.zinc500} />
        </View>
      </GestureDetector>
      <Image source={{ uri: gameCoverUrl(game.image_url) }} style={[styles.cover, selected && styles.coverSelected]} contentFit="cover" />
      <Text style={styles.rowTitle} numberOfLines={1}>{game.title}</Text>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Tirar ${game.title} da vitrine`} style={styles.remove}>
        <Ionicons name="close" size={18} color={colors.zinc400} />
      </Pressable>
    </Animated.View>
  );
}

function IntensitySlider({ value, color, onChange }: { value: number; color: string; onChange: (value: number) => void }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const last = useSharedValue(value);
  const active = useSharedValue(false);

  useEffect(() => {
    if (active.value) return;
    x.set((width * value) / 100);
    last.set(value);
  }, [active, last, value, width, x]);

  const update = (position: number) => {
    'worklet';
    const clamped = Math.min(width, Math.max(0, position));
    x.set(clamped);
    const next = steppedValue(clamped, width);
    if (next !== last.value) {
      last.set(next);
      runOnJS(onChange)(next);
    }
  };

  const settle = () => {
    'worklet';
    active.set(false);
    x.set(withTiming((width * last.value) / 100, { duration: 120 }));
  };

  const drag = Gesture.Pan()
    .activeOffsetX([-4, 4])
    .failOffsetY([-10, 10])
    .onStart(event => {
      active.set(true);
      update(event.x - THUMB / 2);
    })
    .onUpdate(event => update(event.x - THUMB / 2))
    .onFinalize(settle);

  const tap = Gesture.Tap().onEnd(event => {
    update(event.x - THUMB / 2);
    settle();
  });

  const gesture = Gesture.Race(drag, tap);

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: width > 0 ? x.value / width : 0 }] }));

  function onAccessibilityAction(event: AccessibilityActionEvent) {
    if (event.nativeEvent.actionName === 'increment') onChange(Math.min(100, value + 5));
    if (event.nativeEvent.actionName === 'decrement') onChange(Math.max(0, value - 5));
  }

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.slider}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Intensidade da cor"
        accessibilityValue={{ min: 0, max: 100, now: value, text: `${value}%` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={event => setWidth(Math.max(0, event.nativeEvent.layout.width - THUMB))}
      >
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { backgroundColor: color, width }, fillStyle]} />
        </View>
        <Animated.View style={[styles.thumb, thumbStyle]} />
      </View>
    </GestureDetector>
  );
}

const useStyles = themedStyles(colors => ({
  page: { flex: 1, backgroundColor: colors.background },
  centered: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  headerButton: { minWidth: 88, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  headerTrailing: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.foreground },
  headerCancel: { fontSize: 16, color: colors.zinc300 },
  headerSave: { fontSize: 16, fontWeight: '700', color: colors.violet400 },
  headerSaveDisabled: { color: colors.zinc600 },
  error: { ...typography.small, color: colors.red300, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  hint: { ...typography.small, color: colors.zinc500, textAlign: 'center', paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.foreground },
  sectionCount: { fontSize: 13, color: colors.zinc500, fontVariant: ['tabular-nums'] },
  muted: { fontSize: 13, color: colors.zinc500 },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: ROW_HEIGHT, paddingHorizontal: spacing.md },
  rowDisabled: { opacity: 0.5 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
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
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  grip: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatches: { gap: spacing.xs, paddingVertical: spacing.xs },
  swatchTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  swatchRing: { width: 32, height: 32, borderRadius: radii.full, borderWidth: 3, borderColor: colors.foreground },
  intensity: { gap: spacing.xs },
  slider: { height: 44, justifyContent: 'center' },
  track: { marginHorizontal: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: colors.zinc800, overflow: 'hidden' },
  fill: { height: 4, transformOrigin: 'left' },
  thumb: { position: 'absolute', left: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.white, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
}));
