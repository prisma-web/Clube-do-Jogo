import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { getRetrospectiveAvailability, retrospectiveCopy, retrospectiveHref, RETROSPECTIVE_BANNER_DISMISSED_KEY } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { usePref } from '@/lib/prefs';
import { timing } from '@/theme/motion';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Card } from '@/ui/list';

export function RetrospectiveBanner() {
  const { club } = useApp();
  const [dismissed, setDismissed] = usePref<boolean>(RETROSPECTIVE_BANNER_DISMISSED_KEY, false);
  const availability = getRetrospectiveAvailability();
  if (!availability.active || dismissed) return null;
  return (
    <Animated.View entering={FadeInUp.duration(timing.open.duration)} exiting={FadeOutUp.duration(timing.fade.duration)} layout={LinearTransition}>
      <Card className="p-4 pr-12">
        <View accessibilityLabel={retrospectiveCopy.title(availability.year)} className="gap-3">
          <View className="min-w-0">
            <Text className="text-headline text-label">{retrospectiveCopy.bannerTitle(availability.year)}</Text>
            <Text className="text-footnote text-label-3">{retrospectiveCopy.availableUntil(availability)}</Text>
            <Text className="mt-1 text-subhead text-label-2">{retrospectiveCopy.bannerBody}</Text>
          </View>
          <View className="self-start">
            <Button variant="tinted" size="sm" title={retrospectiveCopy.bannerAction} onPress={() => go(retrospectiveHref(club?.slug, availability.year))} />
          </View>
        </View>
        <View className="absolute right-2 top-2">
          <IconButton icon="x" size="sm" variant="plain" label={retrospectiveCopy.bannerDismiss} onPress={() => setDismissed(true)} />
        </View>
      </Card>
    </Animated.View>
  );
}
