import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentProps, type Ref } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View, useWindowDimensions, type AccessibilityActionEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  BACKDROP_TONES,
  CUT_LIMIT,
  DEFAULT_FRAMING,
  FAVORITE_SLOTS,
  backdropLeans,
  backdropIntensity,
  backdropPanelAt,
  backdropPanelFrame,
  backdropTone,
  backdropToneColor,
  backdropToneTints,
  cutGrip,
  cutGripAt,
  framingAfterPan,
  framingAfterZoom,
  framingToStore,
  hasProfileCover,
  leanAfterDrag,
  leanCut,
  profileCoverFollowsFavorites,
  profileCoverTone,
  type BackdropBand,
  type BackdropFraming,
} from '@clube-do-jogo/domain';
import { NO_COVER } from '@clube-do-jogo/data';
import { GameListRow } from '@/components/GameListRow';
import { confirmDiscard } from '@/components/Sheet';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { gameCoverUrl } from '@/lib/media';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useSaveProfileShowcase } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import { ProfileIdentity } from './ProfileIdentity';
import { SortableGames, useGameRowStyles } from './SortableGames';
import { useFreshRead } from './use-fresh-read';
import { VitrineBand, framingMap, useVitrineData, type LiveFraming, type VitrineGame } from './VitrineBand';
import {
  VITRINE_COVER_SIZE,
  steppedValue,
  vitrineBand,
  type Size,
} from './vitrine-geometry';

const THUMB = 28;
const GRIP = 24;
const GRIP_REACH = 24;
const CUT_STEP = 0.1;

type Turn = { index: number; from: number; lean: number };

type BandLayout = { ids: string[]; band: BackdropBand; images: Size[] };

type EditorHandle = { requestClose: () => void };

export function VitrineEditor({ userId, onClose }: { userId: string; onClose: () => void }) {
  const vitrine = useVitrineData(userId);
  const fresh = useFreshRead(vitrine.refresh);
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const editor = useRef<EditorHandle>(null);
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => (editor.current ? editor.current.requestClose() : onClose())}>
      <GestureHandlerRootView style={styles.page}>
        {fresh.ready && vitrine.settled ? (
          <EditorBody
            ref={editor}
            userId={userId}
            options={vitrine.options}
            suggested={vitrine.suggested}
            made={hasProfileCover(vitrine.showcase)}
            followsFavorites={profileCoverFollowsFavorites(vitrine.showcase)}
            initialGames={vitrine.games}
            initialFraming={framingMap(vitrine.games, vitrine.showcase?.framing)}
            initialCuts={vitrine.showcase?.cuts ?? null}
            initialTone={profileCoverTone(vitrine.showcase).key}
            initialIntensity={backdropIntensity(vitrine.showcase?.intensity)}
            onClose={onClose}
          />
        ) : (
          <>
            <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
              <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8} style={styles.headerButton}>
                <Text style={styles.headerCancel}>Cancelar</Text>
              </Pressable>
              <Text style={styles.headerTitle} accessibilityRole="header">Capa do perfil</Text>
              <View style={styles.headerButton} />
            </View>
            <View style={styles.pending}>
              {fresh.failed
                ? <ErrorState message="Não foi possível carregar sua capa. Confira sua conexão." onRetry={fresh.retry} />
                : <LoadingState />}
            </View>
          </>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

function payloadOf(games: readonly VitrineGame[], framing: Readonly<Record<string, BackdropFraming>>, tone: string, intensity: number, cuts: number[] | null) {
  const ids = games.map(game => game.id);
  return { gameIds: ids, games: [...games], tone, intensity, framing: framingToStore(framing, ids), cuts: ids.length ? cuts : null };
}

function EditorBody({ ref, userId, options, suggested, made, followsFavorites, initialGames, initialFraming, initialCuts, initialTone, initialIntensity, onClose }: {
  ref: Ref<EditorHandle>;
  userId: string;
  options: VitrineGame[];
  suggested: VitrineGame[];
  made: boolean;
  followsFavorites: boolean;
  initialGames: VitrineGame[];
  initialFraming: Record<string, BackdropFraming>;
  initialCuts: number[] | null;
  initialTone: string;
  initialIntensity: number;
  onClose: () => void;
}) {
  const styles = useStyles();
  const rowStyles = useGameRowStyles();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const save = useSaveProfileShowcase();
  const person = useProfile(userId).data?.profile;
  const [order, setOrder] = useState(() => initialGames.map(game => game.id));
  const [framing, setFraming] = useState(initialFraming);
  const [cuts, setCuts] = useState(initialCuts);
  const [toneKey, setToneKey] = useState(initialTone);
  const [intensity, setIntensity] = useState(initialIntensity);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imageSizes, setImageSizes] = useState<Record<string, Size>>({});
  const [initial] = useState(() => JSON.stringify(payloadOf(initialGames, initialFraming, initialTone, initialIntensity, initialCuts)));

  const byId = useMemo(() => new Map([...initialGames, ...options].map(game => [game.id, game])), [initialGames, options]);
  const chosen = order.map(id => byId.get(id)).filter((game): game is VitrineGame => Boolean(game));
  const others = [...byId.values()].filter(game => !order.includes(game.id));
  const tone = backdropTone(toneKey);
  const full = order.length >= FAVORITE_SLOTS;
  const payload = payloadOf(chosen, framing, toneKey, intensity, cuts);
  const dirty = JSON.stringify(payload) !== initial;
  const leans = useMemo(() => backdropLeans(chosen.length, userId, cuts), [chosen.length, cuts, userId]);
  const canSave = dirty && !save.isPending;

  const live = useSharedValue<LiveFraming>({ id: null, ...DEFAULT_FRAMING });
  const framingShared = useSharedValue(framing);
  const layout = useSharedValue<BandLayout>({ ids: [], band: vitrineBand([], 0), images: [] });
  const target = useSharedValue<string | null>(null);
  const start = useSharedValue<BackdropFraming>(DEFAULT_FRAMING);
  const panning = useSharedValue(false);
  const pinching = useSharedValue(false);
  const turn = useSharedValue<Turn | null>(null);

  useEffect(() => {
    framingShared.set(framing);
  }, [framing, framingShared]);

  useEffect(() => {
    const band = vitrineBand(leans, width);
    layout.set({
      ids: chosen.map(game => game.id),
      band,
      images: chosen.map(game => imageSizes[gameCoverUrl(game.image_url)] ?? VITRINE_COVER_SIZE),
    });
  }, [chosen, imageSizes, layout, leans, width]);

  const commitFraming = useCallback((id: string, x: number, y: number, zoom: number) => {
    setFraming(current => ({ ...current, [id]: { x, y, zoom } }));
  }, []);

  const tiltCut = (index: number, lean: number) => setCuts(leanCut(leans, index, lean));

  function requestClose() {
    if (!dirty) {
      onClose();
      return;
    }
    confirmDiscard(onClose);
  }

  useImperativeHandle(ref, () => ({ requestClose }));

  function submit() {
    save.mutate(payload, { onSuccess: onClose });
  }

  function restore() {
    save.mutate(NO_COVER, { onSuccess: onClose });
  }

  function fillWithFavorites() {
    setOrder(suggested.map(game => game.id));
    setFraming(current => ({ ...framingMap(suggested, null), ...current }));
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
      const { band } = layout.value;
      const grip = cutGripAt(band, { x: event.x - event.translationX, y: event.y - event.translationY }, GRIP_REACH);
      if (grip === null) {
        begin(event.x, event.y);
        return;
      }
      target.set(null);
      turn.set({ index: grip, from: band.leans[grip], lean: band.leans[grip] });
      runOnJS(setSelectedId)(null);
    })
    .onUpdate(event => {
      const turning = turn.value;
      if (turning) {
        turn.set({ ...turning, lean: leanAfterDrag(layout.value.band, turning.from, event.translationX) });
        return;
      }
      const id = target.value;
      if (!id || pinching.value) return;
      const current = layout.value;
      const index = current.ids.indexOf(id);
      if (index < 0) return;
      const frame = backdropPanelFrame(current.band, index);
      const next = framingAfterPan(start.value, { x: event.translationX, y: event.translationY }, frame, current.images[index]);
      live.set({ id, x: next.x, y: next.y, zoom: live.value.zoom });
    })
    .onEnd(() => {
      const turning = turn.value;
      if (turning) runOnJS(tiltCut)(turning.index, turning.lean);
      else commit();
    })
    .onFinalize(() => {
      turn.set(null);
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
      if (cutGripAt(layout.value.band, event, GRIP_REACH) !== null) return;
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
      if (cutGripAt(layout.value.band, event, GRIP_REACH) === null) begin(event.x, event.y);
      else runOnJS(setSelectedId)(null);
    });

  const bandGesture = Gesture.Simultaneous(Gesture.Simultaneous(pan, pinch), Gesture.Exclusive(doubleTap, tap));

  return (
    <>
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
        <Pressable onPress={requestClose} accessibilityRole="button" hitSlop={8} style={styles.headerButton}>
          <Text style={styles.headerCancel}>Cancelar</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">Capa do perfil</Text>
        <Pressable
          onPress={submit}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave, busy: save.isPending }}
          hitSlop={8}
          style={[styles.headerButton, styles.headerTrailing]}
        >
          {save.isPending ? <ActivityIndicator color={colors.violet400} /> : (
            <Text style={[styles.headerSave, !canSave && styles.headerSaveDisabled]}>Salvar</Text>
          )}
        </Pressable>
      </View>
      {save.error ? <Text style={styles.error}>{save.error.message}</Text> : null}

      <GestureDetector gesture={bandGesture}>
        <View accessibilityLabel="Prévia da capa" accessibilityHint="Arraste um jogo para enquadrar, pince para aproximar ou afastar e toque duas vezes para voltar ao enquadramento automático.">
          <TiltableBand
            turn={turn}
            onTilt={tiltCut}
            seed={userId}
            cuts={cuts}
            games={chosen}
            framing={framing}
            tone={tone}
            intensity={intensity}
            width={width}
            live={live}
            selectedId={selectedId}
            revealOnLoad={false}
            blank
            onSizes={setImageSizes}
          />
        </View>
      </GestureDetector>
      <View style={styles.identity} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ProfileIdentity name={person?.name} avatarUrl={person?.avatar_url} avatarCrop={person?.avatar_crop} />
      </View>
      <View style={styles.hintRow}>
        <Text style={styles.hint}>
          {chosen.length > 1
            ? 'Arraste um jogo para enquadrar e um ponto para inclinar o corte. Pince para aproximar, toque duas vezes para voltar ao automático.'
            : chosen.length
              ? 'Arraste para enquadrar, pince para aproximar ou afastar, toque duas vezes para voltar ao automático.'
              : 'Capa só com a cor. Escolha jogos para pôr os desenhos deles.'}
        </Text>
        {cuts && chosen.length > 1 ? (
          <Pressable onPress={() => setCuts(null)} accessibilityRole="button" accessibilityLabel="Voltar aos cortes automáticos" style={pressedStyle(styles.resetCuts)}>
            <Ionicons name="refresh" size={20} color={colors.violet300} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]} scrollEnabled={!dragging}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Jogos na capa</Text>
          <Text style={styles.sectionCount}>{chosen.length}/{FAVORITE_SLOTS}</Text>
        </View>
        {chosen.length ? (
          <SortableGames
            games={chosen}
            selectedId={selectedId}
            onReorder={setOrder}
            renderAction={game => (
              <Pressable onPress={() => remove(game.id)} accessibilityRole="button" accessibilityLabel={`Tirar ${game.title} da capa`} style={rowStyles.action}>
                <Ionicons name="close" size={18} color={colors.zinc400} />
              </Pressable>
            )}
            onDragging={setDragging}
          />
        ) : null}
        {followsFavorites ? <Text style={styles.muted}>Acompanha seus favoritos até você mudar algo aqui.</Text> : null}
        {!chosen.length && suggested.length ? (
          <Pressable onPress={fillWithFavorites} disabled={save.isPending} accessibilityRole="button" style={pressedStyle(styles.restore)}>
            <Ionicons name="heart-outline" size={18} color={colors.violet300} />
            <Text style={styles.restoreLabel}>Usar meus favoritos</Text>
          </Pressable>
        ) : null}
        {made ? (
          <Pressable onPress={restore} disabled={save.isPending} accessibilityRole="button" style={pressedStyle(styles.restore)}>
            <Ionicons name="refresh" size={18} color={colors.violet300} />
            <Text style={styles.restoreLabel}>Voltar à capa padrão</Text>
          </Pressable>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Outros jogos</Text>
        </View>
        {full && others.length ? <Text style={styles.muted}>A capa mostra até {FAVORITE_SLOTS} jogos. Tire um para adicionar outro.</Text> : null}
        {others.length ? (
          <View>
            {others.map(game => (
              <GameListRow
                key={game.id}
                game={game}
                onPress={full ? undefined : () => add(game.id)}
                coverOpens={false}
                accessibilityLabel={`Adicionar ${game.title} à capa`}
                trailing={<Ionicons name="add-circle-outline" size={24} color={full ? colors.zinc600 : colors.violet400} />}
              />
            ))}
          </View>
        ) : byId.size ? null : (
          <Text style={styles.muted}>Marque jogos como favoritos para usá-los na capa.</Text>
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
                <View style={[styles.swatch, { backgroundColor: backdropToneColor(entry, colors.violet400, 0.92 * entry.depth) }]}>
                  {selected ? <View style={styles.swatchRing} /> : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        {backdropToneTints(tone) ? (
          <View style={styles.intensity}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Intensidade da cor</Text>
              <Text style={styles.sectionCount}>{intensity}%</Text>
            </View>
            <IntensitySlider value={intensity} color={backdropToneColor(tone, colors.violet400)} onChange={setIntensity} />
          </View>
        ) : null}
      </ScrollView>
    </>
  );
}

function TiltableBand({ turn, onTilt, cuts, ...band }: Omit<ComponentProps<typeof VitrineBand>, 'cuts' | 'children'> & {
  turn: SharedValue<Turn | null>;
  onTilt: (index: number, lean: number) => void;
  cuts: number[] | null;
}) {
  const styles = useStyles();
  const [turning, setTurning] = useState<Turn | null>(null);
  useAnimatedReaction(() => turn.get(), (current, previous) => {
    if (current !== previous) runOnJS(setTurning)(current);
  });
  const count = band.games.length;
  const saved = useMemo(() => backdropLeans(count, band.seed, cuts), [band.seed, count, cuts]);
  const shown = useMemo(() => (turning ? leanCut(saved, turning.index, turning.lean) : cuts), [cuts, saved, turning]);
  const leans = backdropLeans(count, band.seed, shown);
  const geometry = vitrineBand(leans, band.width);
  return (
    <VitrineBand {...band} cuts={shown}>
      {leans.map((lean, index) => {
        const { x, y } = cutGrip(geometry, index);
        return (
          <View
            key={index}
            pointerEvents="none"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Inclinação do corte ${index + 1}`}
            accessibilityValue={{ min: -CUT_LIMIT, max: CUT_LIMIT, now: Math.round(lean * 100) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={event => onTilt(index, lean + (event.nativeEvent.actionName === 'increment' ? CUT_STEP : -CUT_STEP))}
            style={[styles.grip, { left: x - GRIP / 2, top: y - GRIP / 2 }]}
          >
            <Ionicons name="swap-horizontal" size={14} color="#fff" />
          </View>
        );
      })}
    </VitrineBand>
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
  pending: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  headerButton: { minWidth: 88, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  headerTrailing: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.foreground },
  headerCancel: { fontSize: 16, color: colors.zinc300 },
  headerSave: { fontSize: 16, fontWeight: '700', color: colors.violet400 },
  headerSaveDisabled: { color: colors.zinc600 },
  error: { ...typography.small, color: colors.red300, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  identity: { paddingHorizontal: spacing.lg },
  hintRow: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 52, marginTop: spacing.xs },
  hint: { ...typography.small, color: colors.zinc500, textAlign: 'center' },
  resetCuts: { position: 'absolute', right: spacing.xs, top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
  grip: { position: 'absolute', width: GRIP, height: GRIP, borderRadius: GRIP / 2, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.foreground },
  sectionCount: { fontSize: 13, color: colors.zinc500, fontVariant: ['tabular-nums'] },
  muted: { fontSize: 13, color: colors.zinc500 },
  restore: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  restoreLabel: { fontSize: 15, fontWeight: '600', color: colors.violet300 },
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
