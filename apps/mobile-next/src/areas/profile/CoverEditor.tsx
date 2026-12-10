import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { ClipPath, Defs, Polygon } from 'react-native-svg';
import { useClientSession, useOwnShowcaseActions, usePersonLibrary, useProfileDiary, useProfileFavorites, useProfileShowcase } from '@clube-do-jogo/client';
import type { ProfileShowcase, ShowcaseGame } from '@clube-do-jogo/data';
import {
  BACKDROP_TONES,
  COVER_GAMES_MAX,
  COVER_INTENSITY_STEP,
  COVER_ZOOM_STEP,
  CUT_LIMIT,
  DEFAULT_FRAMING,
  FRAMING_ZOOM_MAX,
  automaticCover,
  backdropFraming,
  backdropIntensity,
  backdropLeans,
  backdropPanelAt,
  backdropPanelFrame,
  backdropPanelOutline,
  backdropSwatchColor,
  backdropTone,
  backdropToneTints,
  coverAdd,
  coverColorTitle,
  coverCutLabel,
  coverEditorLabels,
  coverFrameLabel,
  coverGamesCount,
  coverRemoveLabel,
  coverResetFramingLabel,
  coverStageHint,
  coverToSave,
  coverZoomPercent,
  cutGrip,
  cutGripAt,
  framingAfterPan,
  framingAfterZoom,
  framingZoomMin,
  hasProfileCover,
  leanAfterDrag,
  leanCut,
  moveLabel,
  profileCoverFollowsFavorites,
  profileCoverGames,
  profileCoverTone,
  profileLabels,
  sameFraming,
  userErrorMessage,
  type BackdropBand,
  type BackdropFraming,
  type BackdropTone,
  type FrameSize,
} from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { REM, useColor } from '@/theme';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card, ListTitle } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { Sortable, SortableGrip } from '@/ui/sortable';
import { CUT, PORTRAIT, ProfileBackdrop, useBackdropBand, useCoverSamples, type BackdropLive } from './ProfileBackdrop';

const GRIP_REACH = 24;
const GRIP = 1.5 * REM;
const CUT_STEP = 0.1;
const THUMB = 1.5 * REM;
const IDENTITY_RISE = 1.14;

interface StagePanel {
  id: string;
  title: string;
  url: string;
  framing: BackdropFraming;
}

interface StageModel {
  band: BackdropBand;
  ids: string[];
  framings: BackdropFraming[];
  images: (FrameSize | null)[];
}

type Drag = { turn: true; index: number; lean: number } | { turn: false; index: number; id: string; moved: boolean };

function Grip({ band, index, live, onCuts }: { band: BackdropBand; index: number; live: BackdropLive; onCuts: (cuts: number[]) => void }) {
  const placed = useAnimatedStyle(() => {
    const at = cutGrip({ ...band, leans: live.leans.get() ?? band.leans }, index);
    return { transform: [{ translateX: at.x - GRIP / 2 }, { translateY: at.y - GRIP / 2 }] };
  });
  const lean = band.leans[index];
  return (
    <Animated.View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={coverCutLabel(index)}
      accessibilityValue={{ min: -CUT_LIMIT, max: CUT_LIMIT, now: Math.round(lean * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onCuts(leanCut(band.leans, index, lean + (e.nativeEvent.actionName === 'increment' ? CUT_STEP : -CUT_STEP)))}
      className="absolute left-0 top-0 items-center justify-center rounded-full"
      style={[{ width: GRIP, height: GRIP, backgroundColor: 'rgba(0,0,0,0.6)', boxShadow: '0 0 0 1.5px rgba(255,255,255,0.85)' }, placed]}
    >
      <Icon name="move-horizontal" size={0.875 * REM} color="#ffffff" />
    </Animated.View>
  );
}

function Selection({ band, index }: { band: BackdropBand; index: number }) {
  const accent = useColor('accent');
  const points = backdropPanelOutline(band, index)
    .map((point) => `${point.x},${point.y}`)
    .join(' ');
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={band.width} height={band.height}>
        <Defs>
          <ClipPath id="cover-selection">
            <Polygon points={points} />
          </ClipPath>
        </Defs>
        <Polygon points={points} fill="none" stroke="#000" strokeOpacity={0.5} strokeWidth={8} clipPath="url(#cover-selection)" />
        <Polygon points={points} fill="none" stroke={accent} strokeWidth={5} clipPath="url(#cover-selection)" />
      </Svg>
    </View>
  );
}

function Stage({
  width,
  panels,
  seed,
  cuts,
  tone,
  intensity,
  selected,
  identity,
  onSelect,
  onFraming,
  onCuts,
  onRemove,
}: {
  width: number;
  panels: readonly StagePanel[];
  seed: string;
  cuts: number[] | null;
  tone: BackdropTone;
  intensity: number;
  selected: string | null;
  identity?: ReactNode;
  onSelect: (id: string | null) => void;
  onFraming: (id: string, framing: BackdropFraming) => void;
  onCuts: (cuts: number[] | null) => void;
  onRemove: (id: string) => void;
}) {
  const { height } = useBackdropBand();
  const [identityHeight, setIdentityHeight] = useState(0);
  const band: BackdropBand = { width, height, cut: CUT, leans: backdropLeans(panels.length, seed, cuts) };
  const found = useCoverSamples(panels.map((panel) => imageUrl(panel.url) ?? panel.url));
  const images = found.map((sample) => (sample ? { width: sample.width, height: sample.height } : null));
  const liveFraming = useSharedValue<{ id: string; framing: BackdropFraming } | null>(null);
  const liveLeans = useSharedValue<number[] | null>(null);
  const live: BackdropLive = { framing: liveFraming, leans: liveLeans };
  const model = useSharedValue<StageModel>({ band, ids: [], framings: [], images: [] });
  const drag = useSharedValue<Drag | null>(null);
  const framingKey = JSON.stringify(panels.map((panel) => panel.framing));
  const cutsKey = JSON.stringify(cuts);

  useEffect(() => {
    model.set({ band, ids: panels.map((panel) => panel.id), framings: panels.map((panel) => panel.framing), images });
  });
  const panelsKey = panels.map((panel) => panel.id).join('\n');
  useEffect(() => {
    if (!drag.get()) liveFraming.set(null);
  }, [framingKey, panelsKey, drag, liveFraming]);
  useEffect(() => {
    if (!drag.get()) liveLeans.set(null);
  }, [cutsKey, panelsKey, drag, liveLeans]);
  const commitCuts = (next: number[]) => {
    if (JSON.stringify(next) === cutsKey) liveLeans.set(null);
    else onCuts(next);
  };
  const commitFraming = (id: string, framing: BackdropFraming) => {
    if (sameFraming(framing, panels.find((panel) => panel.id === id)?.framing ?? DEFAULT_FRAMING)) liveFraming.set(null);
    else onFraming(id, framing);
  };

  const bandNow = () => {
    'worklet';
    const geometry = model.get().band;
    return { ...geometry, leans: liveLeans.get() ?? geometry.leans };
  };
  const framingNow = (index: number, id: string) => {
    'worklet';
    const moving = liveFraming.get();
    return moving && moving.id === id ? moving.framing : model.get().framings[index];
  };
  const begin = (x: number, y: number) => {
    'worklet';
    const { ids } = model.get();
    if (!ids.length) return;
    const geometry = bandNow();
    const grip = cutGripAt(geometry, { x, y }, GRIP_REACH);
    if (grip !== null) {
      drag.set({ turn: true, index: grip, lean: geometry.leans[grip] });
      scheduleOnRN(onSelect, null);
      return;
    }
    const index = backdropPanelAt(geometry, { x, y });
    const id = ids[index];
    if (id === undefined) return;
    drag.set({ turn: false, index, id, moved: false });
    scheduleOnRN(onSelect, id);
  };
  const move = (dx: number, dy: number) => {
    'worklet';
    const current = drag.get();
    if (!current) return;
    const { band: geometry, images: sizes } = model.get();
    if (current.turn) {
      const lean = leanAfterDrag(geometry, current.lean, dx);
      drag.set({ ...current, lean });
      const cut = leanCut(geometry.leans, current.index, lean);
      const leans: number[] = [];
      for (let index = 0; index < cut.length; index++) leans.push(cut[index] / 100);
      liveLeans.set(leans);
      return;
    }
    const frame = backdropPanelFrame(geometry, current.index);
    liveFraming.set({ id: current.id, framing: framingAfterPan(framingNow(current.index, current.id), { x: dx, y: dy }, frame, sizes[current.index]) });
    if (!current.moved) drag.set({ ...current, moved: true });
  };
  const zoom = (factor: number, x: number, y: number) => {
    'worklet';
    const current = drag.get();
    if (!current || current.turn) return;
    const { band: geometry, images: sizes } = model.get();
    const frame = backdropPanelFrame(geometry, current.index);
    const from = framingNow(current.index, current.id);
    liveFraming.set({ id: current.id, framing: framingAfterZoom(from, from.zoom * factor, { x: x - frame.left, y }, frame, sizes[current.index]) });
    if (!current.moved) drag.set({ ...current, moved: true });
  };
  const finish = () => {
    'worklet';
    const current = drag.get();
    drag.set(null);
    if (!current) return;
    if (current.turn) {
      const leans = liveLeans.get();
      if (!leans) return;
      const next: number[] = [];
      for (let index = 0; index < leans.length; index++) next.push(Math.round(leans[index] * 100));
      scheduleOnRN(commitCuts, next);
      return;
    }
    const moving = liveFraming.get();
    if (current.moved && moving && moving.id === current.id) scheduleOnRN(commitFraming, moving.id, moving.framing);
    else liveFraming.set(null);
  };

  const enabled = panels.length > 0;
  const pan = usePanGesture({
    enabled,
    minDistance: 2,
    averageTouches: true,
    onBegin: (e) => {
      begin(e.x, e.y);
    },
    onUpdate: (e) => {
      move(e.changeX, e.changeY);
    },
    onFinalize: () => {
      finish();
    },
  });
  const pinch = usePinchGesture({
    enabled,
    onUpdate: (e) => {
      zoom(e.scaleChange, e.focalX, e.focalY);
    },
  });
  const reset = useTapGesture({
    enabled,
    numberOfTaps: 2,
    onActivate: (e) => {
      const { ids } = model.get();
      const geometry = bandNow();
      if (cutGripAt(geometry, { x: e.x, y: e.y }, GRIP_REACH) !== null) return;
      const id = ids[backdropPanelAt(geometry, { x: e.x, y: e.y })];
      if (id !== undefined) scheduleOnRN(onFraming, id, DEFAULT_FRAMING);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, reset);

  const selectedIndex = panels.findIndex((panel) => panel.id === selected);
  const current = selectedIndex >= 0 ? panels[selectedIndex] : null;
  const slot = panels.length ? width / panels.length : 0;
  const identityTop = height - PORTRAIT * IDENTITY_RISE - 4;
  const zoomBy = (panel: StagePanel, index: number, factor: number) => {
    const frame = backdropPanelFrame(band, index);
    onFraming(panel.id, framingAfterZoom(panel.framing, panel.framing.zoom * factor, { x: frame.width / 2, y: Math.min(frame.height, band.height) / 2 }, frame, images[index]));
  };

  return (
    <View className="border-b-hairline border-separator bg-bg">
      <View className="overflow-hidden" style={{ height: Math.max(height, identity ? identityTop + identityHeight : 0) }}>
        <ProfileBackdrop panels={panels} seed={seed} cuts={cuts} tone={tone} intensity={intensity} width={width} height={height} live={enabled ? live : undefined} />
        {current ? <Selection band={band} index={selectedIndex} /> : null}
        {enabled ? (
          <GestureDetector gesture={gesture}>
            <View collapsable={false} style={{ position: 'absolute', left: 0, top: 0, width, height }}>
              {panels.map((panel, index) => (
                <View
                  key={panel.id}
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel={coverFrameLabel(panel.title)}
                  accessibilityState={{ selected: panel.id === selected }}
                  accessibilityValue={{ text: coverZoomPercent(panel.framing.zoom) }}
                  accessibilityActions={[{ name: 'activate' }, { name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={(e) => {
                    const action = e.nativeEvent.actionName;
                    if (action === 'activate') onSelect(panel.id);
                    else zoomBy(panel, index, action === 'increment' ? COVER_ZOOM_STEP : 1 / COVER_ZOOM_STEP);
                  }}
                  style={{ position: 'absolute', top: 0, left: index * slot, width: slot, height }}
                />
              ))}
              {band.leans.map((_, index) => (
                <Grip key={index} band={band} index={index} live={live} onCuts={onCuts} />
              ))}
            </View>
          </GestureDetector>
        ) : null}
        {identity ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={(e) => setIdentityHeight(e.nativeEvent.layout.height)}
            className="absolute inset-x-0 px-4 pb-2"
            style={{ top: identityTop }}
          >
            {identity}
          </View>
        ) : null}
      </View>
      <View className="min-h-12 flex-row items-center gap-1 pl-4 pr-2">
        {current ? (
          <>
            <Text numberOfLines={1} className="min-w-0 flex-1 text-subhead font-medium text-label">
              {current.title}
            </Text>
            <IconButton
              icon="minus"
              variant="plain"
              label={coverEditorLabels.zoomOut}
              disabled={current.framing.zoom <= framingZoomMin(backdropPanelFrame(band, selectedIndex), images[selectedIndex])}
              onPress={() => zoomBy(current, selectedIndex, 1 / COVER_ZOOM_STEP)}
            />
            <Text className="tabular text-center text-footnote text-label-2" style={{ width: 2.75 * REM }}>
              {coverZoomPercent(current.framing.zoom)}
            </Text>
            <IconButton icon="plus" variant="plain" label={coverEditorLabels.zoomIn} disabled={current.framing.zoom >= FRAMING_ZOOM_MAX} onPress={() => zoomBy(current, selectedIndex, COVER_ZOOM_STEP)} />
            <IconButton icon="rotate-ccw" variant="plain" label={coverResetFramingLabel(current.title)} disabled={sameFraming(current.framing, DEFAULT_FRAMING)} onPress={() => onFraming(current.id, DEFAULT_FRAMING)} />
            <IconButton icon="x" variant="plain" label={coverRemoveLabel(current.title)} onPress={() => onRemove(current.id)} />
          </>
        ) : (
          <>
            <Text className="flex-1 text-footnote text-label-2">{coverStageHint(panels.length)}</Text>
            {cuts && panels.length > 1 ? <IconButton icon="rotate-ccw" variant="plain" label={coverEditorLabels.autoCuts} onPress={() => onCuts(null)} /> : null}
          </>
        )}
      </View>
    </View>
  );
}

function ToneSwatches({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const accent = useColor('accent');
  const bg = useColor('bg');
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={coverEditorLabels.colorGroup} className="-mx-4" contentContainerStyle={{ paddingHorizontal: 0.625 * REM }}>
      {BACKDROP_TONES.map((option) => {
        const selected = option.key === value;
        const color = backdropSwatchColor(option, accent);
        return (
          <Press
            key={option.key}
            label={option.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.key)}
            className="size-11 items-center justify-center rounded-full"
          >
            <View className="size-8 items-center justify-center rounded-full" style={{ backgroundColor: color, borderWidth: selected ? 0 : 1, borderColor: 'rgba(0,0,0,0.18)' }}>
              {selected ? <View className="absolute rounded-full" style={{ left: 2, top: 2, right: 2, bottom: 2, borderWidth: 2, borderColor: bg }} /> : null}
              {selected ? <Icon name="check" size={REM} strokeWidth={3} color="#ffffff" /> : null}
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}

function IntensitySlider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const level = useSharedValue(value);
  const width = useSharedValue(1);
  useEffect(() => {
    level.set(value);
  }, [level, value]);
  const pick = (x: number) => {
    'worklet';
    const share = Math.min(1, Math.max(0, (x - THUMB / 2) / Math.max(1, width.get() - THUMB)));
    const next = Math.round((share * 100) / COVER_INTENSITY_STEP) * COVER_INTENSITY_STEP;
    if (next === level.get()) return;
    level.set(next);
    scheduleOnRN(haptic.tick);
    scheduleOnRN(onChange, next);
  };
  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      pick(e.x);
    },
    onUpdate: (e) => {
      pick(e.x);
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      pick(e.x);
    },
  });
  const gesture = useCompetingGestures(pan, tap);
  const fill = useAnimatedStyle(() => ({ width: THUMB / 2 + (level.get() / 100) * (width.get() - THUMB) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: (level.get() / 100) * (width.get() - THUMB) }] }));
  const step = (direction: 1 | -1) => onChange(Math.min(100, Math.max(0, value + direction * COVER_INTENSITY_STEP)));
  return (
    <View className="mt-1 min-h-11 flex-row items-center gap-3 px-1">
      <Text className="shrink-0 text-footnote text-label-2">{coverEditorLabels.intensity}</Text>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={coverEditorLabels.intensity}
          accessibilityValue={{ min: 0, max: 100, now: value, text: `${value}%` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          onLayout={(e) => width.set(Math.max(1, e.nativeEvent.layout.width))}
          className="h-11 min-w-0 flex-1 justify-center"
        >
          <View className="h-1.5 overflow-hidden rounded-full bg-fill-2">
            <Animated.View className="h-full rounded-full bg-accent" style={fill} />
          </View>
          <Animated.View className="absolute left-0 rounded-full border-hairline border-separator bg-accent" style={[{ width: THUMB, height: THUMB }, thumb]} />
        </View>
      </GestureDetector>
      <Text className="tabular shrink-0 text-right text-footnote text-label-2" style={{ width: 2.5 * REM }}>
        {`${value}%`}
      </Text>
    </View>
  );
}

function Editor({
  seed,
  identity,
  startingGames,
  suggested,
  options,
  initial,
  onDone,
}: {
  seed: string;
  identity?: ReactNode;
  startingGames: readonly ShowcaseGame[];
  suggested: readonly ShowcaseGame[];
  options: readonly ShowcaseGame[];
  initial: ProfileShowcase;
  onDone: () => void;
}) {
  const { saveCover, restoreCover } = useOwnShowcaseActions();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const [width, setWidth] = useState(0);
  const [games, setGames] = useState<readonly ShowcaseGame[]>(startingGames);
  const [tone, setTone] = useState(profileCoverTone(initial).key);
  const [intensity, setIntensity] = useState(backdropIntensity(initial.intensity));
  const [framing, setFraming] = useState<Record<string, BackdropFraming>>(() => Object.fromEntries(startingGames.map((game) => [game.id, backdropFraming(initial.framing, game.id)])));
  const [cuts, setCuts] = useState(initial.cuts);
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const next = coverToSave({ games, tone, intensity, framing, cuts });
  const dirty = useDiscardGuard(next);

  const byId = new Map([...startingGames, ...options].map((game) => [game.id, game]));
  const chosen = new Set(games.map((game) => game.id));
  const rest = [...byId.values()].filter((game) => !chosen.has(game.id));
  const full = games.length >= COVER_GAMES_MAX;
  const currentTone = backdropTone(tone);
  const panels: StagePanel[] = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ id: game.id, title: game.title, url, framing: framing[game.id] ?? DEFAULT_FRAMING }] : [];
  });

  const remove = (id: string) => {
    setGames((list) => list.filter((game) => game.id !== id));
    setSelected((current) => (current === id ? null : current));
  };
  const add = (game: ShowcaseGame) => {
    if (full) return;
    setGames((list) => coverAdd(list, game));
    if (game.image_url?.trim()) setSelected(game.id);
  };
  const submit = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await action();
      onDone();
    } catch (cause) {
      setError(userErrorMessage(cause, coverEditorLabels.saveFailed));
      setSaving(false);
    }
  };

  return (
    <View className="flex-1" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Stage
          width={width}
          panels={panels}
          seed={seed}
          cuts={cuts}
          tone={currentTone}
          intensity={intensity}
          selected={selected}
          identity={identity}
          onSelect={setSelected}
          onFraming={(id, value) => setFraming((map) => ({ ...map, [id]: value }))}
          onCuts={setCuts}
          onRemove={remove}
        />
      ) : null}
      <Animated.ScrollView ref={scroll} nestedScrollEnabled showsVerticalScrollIndicator={false} className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 1.25 * REM, paddingBottom: 1.5 * REM }}>
        <ListTitle>{`${coverEditorLabels.games} ${coverGamesCount(games.length)}`}</ListTitle>
        {profileCoverFollowsFavorites(initial) ? <Text className="mb-2 px-4 text-footnote text-label-2">{coverEditorLabels.followsFavorites}</Text> : null}
        {(!games.length && suggested.length > 0) || hasProfileCover(initial) ? (
          <View className="mb-3 flex-row flex-wrap gap-2">
            {!games.length && suggested.length > 0 ? <Button variant="tinted" size="sm" icon="heart" title={coverEditorLabels.useFavorites} disabled={saving} onPress={() => setGames(suggested)} /> : null}
            {hasProfileCover(initial) ? <Button variant="tinted" size="sm" icon="rotate-ccw" title={coverEditorLabels.restore} disabled={saving} onPress={() => void submit(restoreCover)} /> : null}
          </View>
        ) : null}
        {games.length ? (
          <Card>
            <Sortable
              items={games.map((game) => game.id)}
              scrollRef={scroll}
              onOrderChange={(order) => setGames(order.flatMap((id) => byId.get(id) ?? []))}
              renderItem={(id) => {
                const game = byId.get(id);
                if (!game) return <View />;
                const active = selected === id;
                const framed = Boolean(game.image_url?.trim());
                return (
                  <View className={`min-h-[3.75rem] flex-row items-center pr-1 ${active ? 'bg-fill-4' : 'bg-surface-card'}`}>
                    <Press
                      feedback="row"
                      label={game.title}
                      disabled={!framed}
                      accessibilityState={{ selected: active, disabled: !framed }}
                      onPress={() => setSelected(active ? null : id)}
                      className="min-h-[3.75rem] min-w-0 flex-1 flex-row items-center gap-3 py-2 pl-4"
                    >
                      <Poster src={game.image_url} title={game.title} thumb width={2.25 * REM} />
                      <Text numberOfLines={1} className={`min-w-0 flex-1 text-body ${active ? 'font-medium text-accent-text' : 'text-label'}`}>
                        {game.title}
                      </Text>
                    </Press>
                    <IconButton icon="x" variant="plain" label={coverRemoveLabel(game.title)} onPress={() => remove(id)} />
                    <SortableGrip label={moveLabel(game.title)} />
                  </View>
                );
              }}
            />
          </Card>
        ) : null}
        {rest.length ? (
          <>
            <Text className="mb-1.5 mt-4 px-4 text-footnote text-label-2">{full ? coverEditorLabels.full : coverEditorLabels.pick}</Text>
            <Card>
              {rest.map((game, index) => (
                <Press
                  key={game.id}
                  feedback="row"
                  label={`${game.title}, ${coverEditorLabels.addToCover}`}
                  disabled={full}
                  onPress={() => add(game)}
                  className={`min-h-[3.5rem] flex-row items-center gap-3 px-4 py-1.5 ${full ? 'opacity-70' : ''} ${index ? 'border-t-hairline border-separator' : ''}`}
                >
                  <Poster src={game.image_url} title={game.title} thumb width={2 * REM} />
                  <Text numberOfLines={1} className="min-w-0 flex-1 text-body text-label-2">
                    {game.title}
                  </Text>
                  <Icon name="plus" size={1.25 * REM} color="accent-text" />
                </Press>
              ))}
            </Card>
          </>
        ) : null}
        {!byId.size ? <Text className="px-4 text-subhead text-label-2">{coverEditorLabels.noGames}</Text> : null}
        <View className="mt-6">
          <ListTitle>{coverColorTitle(currentTone)}</ListTitle>
          <ToneSwatches value={tone} onChange={setTone} />
          {backdropToneTints(currentTone) ? <IntensitySlider value={intensity} onChange={setIntensity} /> : null}
        </View>
      </Animated.ScrollView>
      <View className="border-t-hairline border-separator bg-sheet px-4 pb-4 pt-3">
        {error ? (
          <Notice tone="error" className="mb-3">
            {error}
          </Notice>
        ) : null}
        <Button block title={coverEditorLabels.save} loading={saving} disabled={!dirty} onPress={() => void submit(() => saveCover(next))} />
      </View>
    </View>
  );
}

function FreshCover({ profileId, identity, onDone }: { profileId: string; identity?: ReactNode; onDone: () => void }) {
  const favorites = useProfileFavorites(profileId, null);
  const showcase = useProfileShowcase(profileId);
  const diary = useProfileDiary(profileId, null);
  const { isDemo } = useClientSession();
  const [attempt, setAttempt] = useState(0);
  const [fetched, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const { refetch: readFavorites } = favorites;
  const { refetch: readShowcase } = showcase;
  useEffect(() => {
    if (isDemo) return;
    let alive = true;
    void Promise.all([readFavorites(), readShowcase()]).then((results) => {
      if (alive) setState(results.every((result) => !result.isError) ? 'ready' : 'failed');
    });
    return () => {
      alive = false;
    };
  }, [attempt, isDemo, readFavorites, readShowcase]);
  const state = isDemo ? 'ready' : fetched;

  const entries = favorites.data ?? [];
  const needsLibrary = state === 'ready' && !automaticCover(entries).length;
  const library = usePersonLibrary(profileId, needsLibrary);

  if (state === 'failed')
    return (
      <View className="flex-1 justify-center">
        <EmptyState
          icon="cloud-off"
          title={coverEditorLabels.loadFailed}
          message={profileLabels.loadFailedMessage}
          action={
            <Button
              variant="tinted"
              title={profileLabels.retry}
              onPress={() => {
                setState('loading');
                setAttempt((count) => count + 1);
              }}
            />
          }
        />
      </View>
    );
  const waiting = needsLibrary && ((diary.data === undefined && !diary.error) || library.isLoading);
  if (state !== 'ready' || !favorites.data || !showcase.data || waiting) return <View accessibilityState={{ busy: true }} className="flex-1" />;

  const played = [...(diary.data?.entries ?? []), ...(library.data?.library ?? [])].map((entry) => entry.game);
  const games = profileCoverGames(showcase.data, [...entries.map((entry) => entry.game), ...showcase.data.games], automaticCover(entries, played));
  return (
    <Editor
      seed={profileId}
      identity={identity}
      startingGames={games}
      suggested={automaticCover(entries)}
      options={[...entries.map((entry) => entry.game), ...(entries.length ? [] : played)]}
      initial={showcase.data}
      onDone={onDone}
    />
  );
}

export function CoverEditorSheet({ open, onClose, profileId, identity }: { open: boolean; onClose: () => void; profileId: string; identity?: ReactNode }) {
  return (
    <Sheet open={open} onClose={onClose} title={profileLabels.editCover} size="full" scroll={false}>
      {open ? <FreshCover profileId={profileId} identity={identity} onDone={onClose} /> : null}
    </Sheet>
  );
}
