import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, FadeOutLeft, FadeOutRight, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { RETROSPECTIVE_ONBOARDING_STEPS, retrospectiveCopy, type RetrospectiveOnboardingStep } from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { Icon, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Sheet } from '@/ui/sheet';
import { bounded, FEW_MAX } from '@/ui/bounded';

const stepIcons: Record<RetrospectiveOnboardingStep['id'], IconName> = {
  map: 'map',
  compare: 'users',
  public: 'share-2',
};

function Dot({ active }: { active: boolean }) {
  const width = useSharedValue(active ? 22 : 6);
  useEffect(() => {
    width.set(withTiming(active ? 22 : 6, timing.open));
  }, [active, width]);
  const style = useAnimatedStyle(() => ({ width: width.get() }));
  return <Animated.View className={`h-1.5 rounded-full ${active ? 'bg-accent' : 'bg-fill-2'}`} style={style} />;
}

function OnboardingSteps({ onDone }: { onDone: () => void }) {
  const [position, setPosition] = useState({ index: 0, direction: 1 });
  const steps = RETROSPECTIVE_ONBOARDING_STEPS;
  const step = steps[position.index];
  const last = position.index === steps.length - 1;
  const go = (offset: number) => setPosition((current) => ({ index: Math.max(0, Math.min(steps.length - 1, current.index + offset)), direction: offset }));
  const forward = position.direction > 0;
  return (
    <View className="px-5 pb-6 pt-2">
      <View className="min-h-36 overflow-hidden">
        <Animated.View
          key={step.id}
          entering={(forward ? FadeInRight : FadeInLeft).duration(timing.open.duration)}
          exiting={(forward ? FadeOutLeft : FadeOutRight).duration(timing.quick.duration)}
        >
          <Icon name={stepIcons[step.id]} size={28} color="accent-text" />
          <Text className="mt-3 text-title3 text-label">{step.title}</Text>
          <Text className="mt-1.5 text-body text-label-2">{step.body}</Text>
        </Animated.View>
      </View>
      <View className="mt-5 flex-row items-center justify-between gap-3">
        <View accessibilityRole="image" accessibilityLabel={retrospectiveCopy.onboardingStepLabel(position.index, steps.length)} className="flex-row items-center gap-1.5">
          {bounded(steps, FEW_MAX).map((item, index) => (
            <Dot key={item.id} active={index === position.index} />
          ))}
        </View>
        <View className="flex-row items-center gap-1.5">
          {!last ? <Button variant="plain" size="sm" title={retrospectiveCopy.skip} onPress={onDone} /> : null}
          {position.index > 0 ? <Button variant="gray" size="sm" title={retrospectiveCopy.back} onPress={() => go(-1)} /> : null}
          <Button size="sm" title={last ? retrospectiveCopy.start : retrospectiveCopy.next} onPress={() => (last ? onDone() : go(1))} />
        </View>
      </View>
    </View>
  );
}

export function RetrospectiveOnboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={retrospectiveCopy.onboardingTitle} description={retrospectiveCopy.onboardingDescription}>
      {open ? <OnboardingSteps onDone={onClose} /> : <View />}
    </Sheet>
  );
}
