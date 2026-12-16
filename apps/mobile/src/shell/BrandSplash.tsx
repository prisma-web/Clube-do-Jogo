import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import * as SplashScreen from 'expo-splash-screen';
import { BRAND_SPLASH } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { SPLASH_DEADLINE_MS } from '@/boot/session-restore';
import { BrandMarkLive, useBrandMarkMotion } from '@/ui/brand-live';
import { warmBrandSound } from '@/ui/brand-sound';
import { useCalm } from '@/ui/feedback';

export function BrandSplash() {
  const calm = useCalm();
  const [shown, setShown] = useState(!calm);
  if (!shown) return null;
  return <Splash onDone={() => setShown(false)} />;
}

function Splash({ onDone }: { onDone: () => void }) {
  const { ready } = useApp();
  const motion = useBrandMarkMotion();
  const { play, finish } = motion;
  const veil = useSharedValue(1);
  const finishing = useRef(false);
  const style = useAnimatedStyle(() => ({ opacity: veil.get() }));

  useEffect(() => {
    play();
    warmBrandSound();
  }, [play]);

  useEffect(() => {
    const end = () => {
      if (finishing.current) return;
      finishing.current = true;
      veil.set(withDelay(BRAND_SPLASH.revealAfterMs, withTiming(0, { duration: BRAND_SPLASH.revealMs })));
      finish(onDone);
    };
    if (ready) {
      end();
      return;
    }
    const deadline = setTimeout(end, SPLASH_DEADLINE_MS);
    return () => clearTimeout(deadline);
  }, [ready, finish, onDone, veil]);

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={() => void SplashScreen.hideAsync().catch(() => undefined)}
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND_SPLASH.background }, style]}
    >
      <BrandMarkLive motion={motion} size={BRAND_SPLASH.size} />
    </Animated.View>
  );
}
