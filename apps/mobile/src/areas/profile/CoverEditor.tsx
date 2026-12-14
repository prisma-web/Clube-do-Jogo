import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useClientSession, useOwnShowcaseActions, usePersonLibrary, useProfileDiary, useProfileFavorites, useProfileShowcase } from '@clube-do-jogo/client';
import type { ProfileShowcase, ShowcaseGame } from '@clube-do-jogo/data';
import {
  COVER_COLOR_OPTIONS,
  COVER_CONTRAST_STEP,
  COVER_GAMES_MAX,
  COVER_INTENSITY_STEP,
  COVER_TOOLS,
  COVER_ZOOM_STEP,
  CUT_LIMIT,
  DEFAULT_FRAMING,
  FRAMING_ZOOM_MAX,
  ORIGINAL_COLORS,
  ORIGINAL_SWATCH_COLORS,
  automaticCover,
  backdropFraming,
  backdropLeans,
  backdropPanelAt,
  backdropPanelFrame,
  backdropSwatchColor,
  backdropTone,
  backdropToneTints,
  coverAdd,
  coverColorLabel,
  coverCutLabel,
  coverEditorLabels,
  coverFollowWhole,
  coverFrameLabel,
  coverGamesCount,
  coverItemLook,
  coverItemOwnsLook,
  coverItemScopeLabel,
  coverLights,
  coverPalette,
  coverPanels,
  coverRemoveLabel,
  coverResetFramingLabel,
  coverRestyle,
  coverStageHint,
  coverStyle,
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
  profileLabels,
  sameFraming,
  userErrorMessage,
  type BackdropBand,
  type BackdropFraming,
  type CoverLook,
  type CoverLookPatch,
  type CoverPalette,
  type CoverPanel,
  type CoverScope,
  type CoverStyle,
  type CoverTool,
  type FrameSize,
} from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { REM, useColor } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Segmented } from '@/ui/controls';
import { EmptyState } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { Slider } from '@/ui/slider';
import { Sortable, SortableGrip } from '@/ui/sortable';
import { CUT, PORTRAIT, ProfileBackdrop, useBackdropBand, useCoverArt, type BackdropLive } from './ProfileBackdrop';
import { bounded } from '@/ui/bounded';

const GRIP_REACH = 24;
const GRIP = 1.5 * REM;
const CUT_STEP = 0.1;
const IDENTITY_RISE = 1.14;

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

const Stage = memo(function Stage({
  width,
  panels,
  seed,
  cuts,
  whole,
  palette,
  selected,
  identity,
  onSelect,
  onFraming,
  onCuts,
}: {
  width: number;
  panels: readonly CoverPanel[];
  seed: string;
  cuts: number[] | null;
  whole: CoverLook;
  palette: CoverPalette;
  selected: string | null;
  identity?: ReactNode;
  onSelect: (id: string | null) => void;
  onFraming: (id: string, framing: BackdropFraming) => void;
  onCuts: (cuts: number[] | null) => void;
}) {
  const { height } = useBackdropBand();
  const leans = useMemo(() => backdropLeans(panels.length, seed, cuts), [panels.length, seed, cuts]);
  const band = useMemo<BackdropBand>(() => ({ width, height, cut: CUT, leans }), [width, height, leans]);
  const arts = useCoverArt(panels.map((panel) => imageUrl(panel.url) ?? panel.url));
  const sizesKey = arts.map((art) => (art ? `${art.width}x${art.height}` : '-')).join(',');
  const images = useMemo(() => arts.map((art) => (art ? { width: art.width, height: art.height } : null)), [sizesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveFraming = useSharedValue<{ id: string; framing: BackdropFraming } | null>(null);
  const liveLeans = useSharedValue<number[] | null>(null);
  const liveSelected = useSharedValue(-1);
  const live = useMemo<BackdropLive>(() => ({ framing: liveFraming, leans: liveLeans, selected: liveSelected }), [liveFraming, liveLeans, liveSelected]);
  const model = useSharedValue<StageModel>({ band, ids: [], framings: [], images: [] });
  const selectedId = useSharedValue<string | null>(selected);
  const drag = useSharedValue<Drag | null>(null);
  const idsKey = panels.map((panel) => panel.id).join('\n');
  const framingKey = JSON.stringify(panels.map((panel) => panel.framing));
  const cutsKey = JSON.stringify(cuts);
  const selectedIndex = panels.findIndex((panel) => panel.id === selected);

  useEffect(() => {
    model.set({ band, ids: idsKey ? idsKey.split('\n') : [], framings: JSON.parse(framingKey) as BackdropFraming[], images });
  }, [model, band, idsKey, framingKey, images]);
  useEffect(() => {
    selectedId.set(selected);
    liveSelected.set(selectedIndex);
  }, [selectedId, liveSelected, selected, selectedIndex]);
  useEffect(() => {
    if (!drag.get()) liveFraming.set(null);
  }, [framingKey, idsKey, drag, liveFraming]);
  useEffect(() => {
    if (!drag.get()) liveLeans.set(null);
  }, [cutsKey, idsKey, drag, liveLeans]);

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
      return;
    }
    const index = backdropPanelAt(geometry, { x, y });
    const id = ids[index];
    if (id === undefined) return;
    drag.set({ turn: false, index, id, moved: false });
    if (selectedId.get() !== id) {
      selectedId.set(id);
      liveSelected.set(index);
      scheduleOnRN(onSelect, id);
    }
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
      const next: number[] = [];
      for (let index = 0; index < cut.length; index++) next.push(cut[index] / 100);
      liveLeans.set(next);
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
      const moving = liveLeans.get();
      if (!moving) return;
      const next: number[] = [];
      for (let index = 0; index < moving.length; index++) next.push(Math.round(moving[index] * 100));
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

  const slot = panels.length ? width / panels.length : 0;
  const identityTop = height - PORTRAIT * IDENTITY_RISE - 4;
  const zoomBy = (panel: CoverPanel, index: number, factor: number) => {
    const frame = backdropPanelFrame(band, index);
    onFraming(panel.id, framingAfterZoom(panel.framing, panel.framing.zoom * factor, { x: frame.width / 2, y: Math.min(frame.height, band.height) / 2 }, frame, images[index]));
  };

  return (
    <View className="overflow-hidden border-b-hairline border-separator bg-bg" style={{ height }}>
      <ProfileBackdrop panels={panels} seed={seed} cuts={cuts} whole={whole} palette={palette} width={width} height={height} live={enabled ? live : undefined} />
      {enabled ? (
        <GestureDetector gesture={gesture}>
          <View collapsable={false} style={{ position: 'absolute', left: 0, top: 0, width, height }}>
            {bounded(panels, COVER_GAMES_MAX).map((panel, index) => (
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
            {bounded(band.leans, COVER_GAMES_MAX).map((_, index) => (
              <Grip key={index} band={band} index={index} live={live} onCuts={onCuts} />
            ))}
          </View>
        </GestureDetector>
      ) : null}
      {identity ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="absolute inset-x-0 px-4" style={{ top: identityTop }}>
          {identity}
        </View>
      ) : null}
    </View>
  );
});

function ColorSwatch({ color, selected, accent, onPress }: { color: string; selected: boolean; accent: string; onPress: () => void }) {
  const bg = useColor('bg');
  const original = color === ORIGINAL_COLORS;
  const fill = original ? null : backdropSwatchColor(backdropTone(color), accent);
  return (
    <Press label={coverColorLabel(color)} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} className="size-11 items-center justify-center rounded-full">
      <View className="size-8 items-center justify-center overflow-hidden rounded-full" style={{ backgroundColor: fill ?? undefined, borderWidth: selected ? 0 : 1, borderColor: 'rgba(0,0,0,0.18)' }}>
        {original ? (
          <View className="absolute inset-0 flex-row flex-wrap">
            {bounded(ORIGINAL_SWATCH_COLORS, ORIGINAL_SWATCH_COLORS.length).map((swatch) => (
              <View key={swatch} style={{ width: '50%', height: '50%', backgroundColor: swatch }} />
            ))}
          </View>
        ) : null}
        {selected ? <View className="absolute rounded-full" style={{ left: 2, top: 2, right: 2, bottom: 2, borderWidth: 2, borderColor: bg }} /> : null}
        {selected ? <Icon name="check" size={REM} strokeWidth={3} color="#ffffff" /> : null}
      </View>
    </Press>
  );
}

function ScopePicker({ scope, title, onChange }: { scope: CoverScope; title: string | null; onChange: (scope: CoverScope) => void }) {
  if (!title) return <Text className="mb-2 text-footnote text-label-2">{coverEditorLabels.scopeHint}</Text>;
  return (
    <Segmented
      label={coverEditorLabels.scope}
      block
      size="sm"
      value={scope}
      onChange={onChange}
      options={[
        { value: 'whole', label: coverEditorLabels.scopeWhole },
        { value: 'item', label: coverItemScopeLabel(title) },
      ]}
      className="mb-3"
    />
  );
}

function FollowWhole({ visible, onPress }: { visible: boolean; onPress: () => void }) {
  return visible ? <Button variant="plain" size="sm" icon="rotate-ccw" title={coverEditorLabels.followWhole} onPress={onPress} className="mt-1 self-start" /> : null;
}

function LookSlider({ label, value, step, onChange, format }: { label: string; value: number; step: number; onChange: (value: number) => void; format: (value: number) => string }) {
  return (
    <View className="min-h-11 flex-row items-center gap-3">
      <Text className="shrink-0 text-footnote text-label-2" style={{ width: 5.5 * REM }}>
        {label}
      </Text>
      <Slider min={0} max={100} step={step} value={value} onChange={onChange} label={label} format={format} className="min-w-0 flex-1" />
      <Text className="tabular shrink-0 text-right text-footnote text-label-2" style={{ width: 2.5 * REM }}>
        {format(value)}
      </Text>
    </View>
  );
}

const percent = (value: number) => `${value}%`;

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
  const insets = useSafeAreaInsets();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const [width, setWidth] = useState(0);
  const [tool, setTool] = useState<CoverTool>('games');
  const [games, setGames] = useState<readonly ShowcaseGame[]>(startingGames);
  const [style, setStyle] = useState<CoverStyle>(() => coverStyle(initial));
  const [framing, setFraming] = useState<Record<string, BackdropFraming>>(() => Object.fromEntries(startingGames.map((game) => [game.id, backdropFraming(initial.framing, game.id)])));
  const [cuts, setCuts] = useState(initial.cuts);
  const [selected, setSelected] = useState<string | null>(null);
  const [scope, setScope] = useState<CoverScope>('item');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { height: stageHeight } = useBackdropBand();
  const palette = useMemo(() => coverPalette(initial.theme), [initial.theme]);
  const stored = useMemo(() => coverLights(initial.framing), [initial.framing]);
  const dirty = useDiscardGuard(coverToSave({ games, style, framing, cuts }));

  const byId = new Map([...startingGames, ...options].map((game) => [game.id, game]));
  const chosen = new Set(games.map((game) => game.id));
  const rest = [...byId.values()].filter((game) => !chosen.has(game.id));
  const full = games.length >= COVER_GAMES_MAX;
  const panels = useMemo(() => coverPanels(games, style, framing, stored), [games, style, framing, stored]);
  const arts = useCoverArt(panels.map((panel) => imageUrl(panel.url) ?? panel.url));
  const current = panels.find((panel) => panel.id === selected) ?? null;
  const currentIndex = current ? panels.indexOf(current) : -1;
  const active: CoverScope = current ? scope : 'whole';
  const look = coverItemLook(style, active === 'item' ? selected : null);
  const owns = current ? coverItemOwnsLook(style, current.id) : false;
  const itemLook = current ? style.items[current.id] : undefined;

  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (id) setScope('item');
  }, []);
  const reframe = useCallback((id: string, value: BackdropFraming) => setFraming((map) => ({ ...map, [id]: value })), []);
  const restyle = (change: CoverLookPatch) => setStyle((now) => coverRestyle(now, active, selected, change));
  const remove = (id: string) => {
    setGames((list) => list.filter((game) => game.id !== id));
    setSelected((now) => (now === id ? null : now));
  };
  const add = (game: ShowcaseGame) => {
    if (full) return;
    setGames((list) => coverAdd(list, game));
    if (game.image_url?.trim()) select(game.id);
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
  const save = () => {
    const lights = { ...stored };
    panels.forEach((panel, index) => {
      const luminance = arts[index]?.luminance;
      if (typeof luminance === 'number') lights[panel.id] = luminance;
    });
    return saveCover(coverToSave({ games, style, framing, cuts, lights }));
  };

  const accent = palette.accent;
  const tints = look.color !== ORIGINAL_COLORS && backdropToneTints(backdropTone(look.color));
  const zoomFrame = current ? backdropPanelFrame({ width, height: stageHeight, cut: CUT, leans: backdropLeans(panels.length, seed, cuts) }, currentIndex) : null;

  const tools = (
    <View className="flex-1">
      <View className="px-4 pb-2 pt-3">
        <Segmented label={coverEditorLabels.tools} block value={tool} onChange={setTool} options={COVER_TOOLS} />
      </View>
      {tool === 'games' ? (
        <Animated.ScrollView ref={scroll} nestedScrollEnabled showsVerticalScrollIndicator={false} className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 0.5 * REM, paddingBottom: 1.5 * REM }}>
          <View className="mb-2 flex-row items-center justify-between px-4">
            <Text className="text-footnote font-semibold uppercase text-label-2">{`${coverEditorLabels.games} ${coverGamesCount(games.length)}`}</Text>
          </View>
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
                  const on = selected === id;
                  const framed = Boolean(game.image_url?.trim());
                  return (
                    <View className={`min-h-[3.75rem] flex-row items-center pr-1 ${on ? 'bg-fill-4' : 'bg-surface-card'}`}>
                      <Press
                        feedback="row"
                        label={game.title}
                        disabled={!framed}
                        accessibilityState={{ selected: on, disabled: !framed }}
                        onPress={() => select(on ? null : id)}
                        className="min-h-[3.75rem] min-w-0 flex-1 flex-row items-center gap-3 py-2 pl-4"
                      >
                        <Poster src={game.image_url} title={game.title} thumb width={2.25 * REM} />
                        <Text numberOfLines={1} className={`min-w-0 flex-1 text-body ${on ? 'font-medium text-accent-text' : 'text-label'}`}>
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
        </Animated.ScrollView>
      ) : (
        <View className="flex-1 px-4 pt-1">
          {tool === 'color' ? (
            <>
              <ScopePicker scope={active} title={current?.title ?? null} onChange={setScope} />
              <View accessibilityRole="radiogroup" accessibilityLabel={coverEditorLabels.colorGroup} className="-mx-1.5 flex-row flex-wrap">
                {COVER_COLOR_OPTIONS.map((color) => (
                  <ColorSwatch key={color} color={color} accent={accent} selected={look.color === color} onPress={() => restyle({ color })} />
                ))}
              </View>
              {tints ? <LookSlider label={coverEditorLabels.intensity} value={look.intensity} step={COVER_INTENSITY_STEP} onChange={(intensity) => restyle({ intensity })} format={percent} /> : null}
              <FollowWhole visible={active === 'item' && owns && (itemLook?.color !== undefined || itemLook?.intensity !== undefined)} onPress={() => current && setStyle((now) => coverFollowWhole(now, current.id, ['color', 'intensity']))} />
            </>
          ) : null}
          {tool === 'contrast' ? (
            <>
              <ScopePicker scope={active} title={current?.title ?? null} onChange={setScope} />
              <LookSlider label={coverEditorLabels.contrast} value={look.contrast} step={COVER_CONTRAST_STEP} onChange={(contrast) => restyle({ contrast })} format={percent} />
              <View className="flex-row justify-between pl-[6.25rem] pr-12">
                <Text className="text-caption text-label-2">{coverEditorLabels.contrastSoft}</Text>
                <Text className="text-caption text-label-2">{coverEditorLabels.contrastStrong}</Text>
              </View>
              <FollowWhole visible={active === 'item' && itemLook?.contrast !== undefined} onPress={() => current && setStyle((now) => coverFollowWhole(now, current.id, ['contrast']))} />
            </>
          ) : null}
          {tool === 'frame' ? (
            current && zoomFrame ? (
              <>
                <Text numberOfLines={1} className="mb-1 text-subhead font-medium text-label">
                  {current.title}
                </Text>
                <View className="min-h-12 flex-row items-center gap-1">
                  <IconButton
                    icon="minus"
                    variant="gray"
                    label={coverEditorLabels.zoomOut}
                    disabled={current.framing.zoom <= framingZoomMin(zoomFrame, arts[currentIndex])}
                    onPress={() => reframe(current.id, framingAfterZoom(current.framing, current.framing.zoom / COVER_ZOOM_STEP, { x: zoomFrame.width / 2, y: zoomFrame.height / 2 }, zoomFrame, arts[currentIndex]))}
                  />
                  <Text className="tabular text-center text-subhead text-label" style={{ width: 3.25 * REM }}>
                    {coverZoomPercent(current.framing.zoom)}
                  </Text>
                  <IconButton
                    icon="plus"
                    variant="gray"
                    label={coverEditorLabels.zoomIn}
                    disabled={current.framing.zoom >= FRAMING_ZOOM_MAX}
                    onPress={() => reframe(current.id, framingAfterZoom(current.framing, current.framing.zoom * COVER_ZOOM_STEP, { x: zoomFrame.width / 2, y: zoomFrame.height / 2 }, zoomFrame, arts[currentIndex]))}
                  />
                  <View className="flex-1" />
                  <IconButton icon="rotate-ccw" variant="plain" label={coverResetFramingLabel(current.title)} disabled={sameFraming(current.framing, DEFAULT_FRAMING)} onPress={() => reframe(current.id, DEFAULT_FRAMING)} />
                  <IconButton icon="trash-2" variant="plain" label={coverRemoveLabel(current.title)} onPress={() => remove(current.id)} />
                </View>
                <Text className="mt-2 text-footnote text-label-2">{coverStageHint(panels.length)}</Text>
              </>
            ) : (
              <Text className="text-footnote text-label-2">{panels.length ? coverEditorLabels.frameHint : coverStageHint(0)}</Text>
            )
          ) : null}
          {tool === 'frame' && cuts && panels.length > 1 ? <Button variant="plain" size="sm" icon="rotate-ccw" title={coverEditorLabels.autoCuts} onPress={() => setCuts(null)} className="mt-2 self-start" /> : null}
        </View>
      )}
    </View>
  );

  return (
    <View className="flex-1" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? <Stage width={width} panels={panels} seed={seed} cuts={cuts} whole={style.whole} palette={palette} selected={selected} identity={identity} onSelect={select} onFraming={reframe} onCuts={setCuts} /> : null}
      {tools}
      <View className="border-t-hairline border-separator bg-sheet px-4 pt-3" style={{ paddingBottom: Math.max(REM, insets.bottom + 0.5 * REM) }}>
        {error ? (
          <Notice tone="error" className="mb-3">
            {error}
          </Notice>
        ) : null}
        <Button block title={coverEditorLabels.save} loading={saving} disabled={!dirty} onPress={() => void submit(save)} />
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
    <Sheet open={open} onClose={onClose} title={profileLabels.editCover} size="full" scroll={false} draggable={false}>
      {open ? <FreshCover profileId={profileId} identity={identity} onDone={onClose} /> : null}
    </Sheet>
  );
}
