import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, FadeOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { retrospectiveCopy, RETROSPECTIVE_JOURNEY_STEP_MS, type RetrospectiveStage } from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { Press, Text } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { Glass } from '@/ui/glass';
import { Poster } from '@/ui/media';

export function useJourney(stages: readonly RetrospectiveStage[], selectedMonth: string | null, select: (month: string | null) => void) {
  const [active, setActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const index = stages.findIndex((stage) => stage.month === selectedMonth);

  useEffect(() => {
    if (!active || !playing || index < 0) return;
    const timer = setTimeout(() => {
      const next = stages[index + 1];
      if (next) select(next.month);
      else setPlaying(false);
    }, RETROSPECTIVE_JOURNEY_STEP_MS);
    return () => clearTimeout(timer);
  }, [active, playing, index, select, stages]);

  const start = useCallback(() => {
    if (!stages.length) return;
    setActive(true);
    setPlaying(true);
    select(stages[0].month);
  }, [select, stages]);

  const stop = useCallback(() => {
    setActive(false);
    setPlaying(false);
  }, []);

  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => setPlaying((value) => !value), []);

  const step = useCallback(
    (offset: number) => {
      const next = stages[Math.max(0, Math.min(stages.length - 1, index + offset))];
      if (next) select(next.month);
    },
    [index, select, stages],
  );

  return { active, playing, index, start, stop, pause, toggle, step };
}

function StepProgress({ playing, restartKey }: { playing: boolean; restartKey: string }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(progress);
    progress.set(0);
    if (playing) progress.set(withTiming(1, { duration: RETROSPECTIVE_JOURNEY_STEP_MS, easing: Easing.linear }));
  }, [playing, restartKey, progress]);
  const style = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return (
    <View className="h-1 overflow-hidden rounded-full bg-fill-2">
      <Animated.View className="h-full rounded-full bg-accent" style={style} />
    </View>
  );
}

export function JourneyDock({ journey, stage, total, bottom, onOpen }: { journey: ReturnType<typeof useJourney>; stage: RetrospectiveStage | null; total: number; bottom: number; onOpen: () => void }) {
  if (!journey.active) return null;
  const index = Math.max(0, journey.index);
  return (
    <Animated.View entering={FadeInDown.duration(timing.open.duration)} exiting={FadeOutDown.duration(timing.fade.duration)} pointerEvents="box-none" className="absolute inset-x-3" style={{ bottom }}>
      <Glass className="gap-2 p-3">
        <View className="flex-row items-center gap-1">
          <Text numberOfLines={1} className="tabular min-w-0 flex-1 text-subhead text-label-2">
            {retrospectiveCopy.journeyCounter(index, total)}
          </Text>
          <IconButton icon="skip-back" variant="plain" size="sm" label={retrospectiveCopy.journeyPrevious} disabled={index <= 0} onPress={() => journey.step(-1)} />
          <IconButton icon={journey.playing ? 'pause' : 'play'} variant="plain" size="sm" label={journey.playing ? retrospectiveCopy.journeyPause : retrospectiveCopy.journeyResume} onPress={journey.toggle} />
          <IconButton icon="skip-forward" variant="plain" size="sm" label={retrospectiveCopy.journeyNext} disabled={index >= total - 1} onPress={() => journey.step(1)} />
          <IconButton icon="x" variant="plain" size="sm" label={retrospectiveCopy.journeyStop} onPress={journey.stop} />
        </View>
        {stage ? (
          <Press feedback="row" label={stage.game.title} onPress={onOpen} className="flex-row items-center gap-3 rounded-control">
            <Poster src={stage.game.image_url} title={stage.game.title} width={36} radius={6} />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-footnote text-label-2">
                {stage.label}
              </Text>
              <Text numberOfLines={1} className="text-subhead font-semibold text-label">
                {stage.game.title}
              </Text>
            </View>
          </Press>
        ) : null}
        <StepProgress playing={journey.playing} restartKey={stage?.month ?? ''} />
      </Glass>
    </Animated.View>
  );
}
