import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { rewardCelebrationLabels, rewardCelebrationReason, themeIdFromReward, type RewardGrant } from '@clube-do-jogo/domain';
import { setThemePref } from '@/theme';
import { timing } from '@/theme/motion';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Sheet } from '@/ui/sheet';
import { Confetti } from './Confetti';
import type { RewardArt } from './reward-art';
import { REWARD_UNLOCK_SVG } from './reward-unlock-art';

function Prize({ art }: { art: RewardArt }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withDelay(80, withTiming(1, { ...timing.open, duration: 500 })));
  }, [shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: 0.8 + shown.get() * 0.2 }] }));
  return (
    <Animated.View style={[{ width: '100%', maxWidth: 265, aspectRatio: 4 / 3 }, style]} className="mb-5 mt-6 items-center justify-center self-center overflow-hidden rounded-card bg-accent-soft">
      <View style={{ width: '82%', height: '82%' }}>
        {art.image ? <Image source={art.image} contentFit="contain" style={{ flex: 1 }} /> : <SvgXml xml={REWARD_UNLOCK_SVG} width="100%" height="100%" />}
      </View>
    </Animated.View>
  );
}

export function RewardCelebration({ grant, art, onClosed }: { grant: RewardGrant; art: RewardArt; onClosed: () => void }) {
  const [open, setOpen] = useState(true);
  const close = () => setOpen(false);
  const themeId = themeIdFromReward(grant.reward);
  const reason = rewardCelebrationReason(grant.reward.cycle?.game?.title, grant.reward.cycle?.month || grant.reward.club_month);
  return (
    <Sheet open={open} onClose={close} onClosed={onClosed} title={grant.reward.name} hideTitle>
      <View testID="reward-celebration" className="px-1 pt-8">
        <Confetti />
        <Text accessibilityRole="header" display className="px-10 text-center text-title1 text-label">
          {grant.reward.name}
        </Text>
        <Text className="mt-2 text-center text-subhead text-label-2">
          {reason.before}
          {reason.game ? <Text className="text-subhead font-semibold text-label">{reason.game}</Text> : null}
          {reason.after}
        </Text>
        <Prize art={art} />
        {grant.reward.description ? <Text className="text-center text-subhead text-label">{grant.reward.description}</Text> : null}
        <View className="mt-5 gap-2">
          {themeId ? (
            <Button
              block
              size="lg"
              title={rewardCelebrationLabels.useTheme}
              onPress={() => {
                setThemePref(themeId);
                close();
              }}
            />
          ) : null}
          <Button block variant={themeId ? 'plain' : 'filled'} size={themeId ? 'md' : 'lg'} title={themeId ? rewardCelebrationLabels.notNow : rewardCelebrationLabels.close} onPress={close} />
        </View>
        <View className="absolute right-0 top-3">
          <IconButton icon="x" label={rewardCelebrationLabels.close} size="sm" onPress={close} />
        </View>
      </View>
    </Sheet>
  );
}
