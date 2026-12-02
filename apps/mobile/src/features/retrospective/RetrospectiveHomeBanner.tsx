import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { usePulse } from '@/features/themes/animation';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';
import { AnimatedPressable, useFadeEntrance } from './retrospective-motion';
import { useRetrospectiveFlag } from './use-retrospective-flag';

export function RetrospectiveHomeBanner() {
  const availability = getRetrospectiveAvailability();
  const [dismissed, dismiss] = useRetrospectiveFlag('banner-dismissed', availability.year);
  if (!availability.active || dismissed !== false) return null;
  return <Banner year={availability.year} endsLabel={availability.endsLabel} onDismiss={dismiss} />;
}

function Banner({ year, endsLabel, onDismiss }: { year: number; endsLabel: string; onDismiss: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const theme = useNativeTheme();
  const router = useRouter();
  const entering = useFadeEntrance();
  const pulse = usePulse(theme.animated, 1400);
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.35 + pulse.get() * 0.65, transform: [{ scale: 0.85 + pulse.get() * 0.3 }] }));

  function open() {
    router.push({ pathname: '/(app)/retrospectiva/[year]', params: { year: String(year) } });
  }

  return (
    <Animated.View entering={entering} style={styles.wrapper}>
      <AnimatedPressable onPress={open} accessibilityRole="button" accessibilityLabel={`Retrospectiva ${year} no ar. Disponível até ${endsLabel}. Abrir retrospectiva`} style={styles.card}>
        <View style={styles.top}>
          <View style={styles.icon}>
            <Ionicons name="map" size={20} color={colors.amber300} />
            <Animated.View style={[styles.glow, glowStyle]} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>Retrospectiva {year} no ar</Text>
            <Text style={styles.kicker}>Disponível até {endsLabel}</Text>
          </View>
        </View>
        <Text style={styles.body}>Explore o mapa do ano, compare suas notas com o clube ou amigos e compartilhe seu link público.</Text>
        <View style={styles.cta}>
          <Text style={styles.ctaLabel}>Abrir retrospectiva</Text>
          <Ionicons name="arrow-forward" size={15} color={colors.primaryOn} />
        </View>
      </AnimatedPressable>
      <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dispensar aviso da retrospectiva" hitSlop={10} style={styles.close}>
        <Ionicons name="close" size={16} color={colors.zinc400} />
      </Pressable>
    </Animated.View>
  );
}

const useStyles = themedStyles(colors => ({
  wrapper: { position: 'relative', marginBottom: spacing.lg },
  card: { gap: spacing.sm, borderRadius: radii.xl, borderWidth: 1, borderColor: 'rgba(251,191,36,0.35)', backgroundColor: 'rgba(251,191,36,0.08)', padding: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingRight: spacing.xl },
  icon: { width: 40, height: 40, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(251,191,36,0.14)' },
  glow: { position: 'absolute', top: 4, right: 4, width: 8, height: 8, borderRadius: radii.full, backgroundColor: colors.amber300 },
  text: { flex: 1, gap: 2 },
  title: { ...typography.h3, color: colors.foreground },
  kicker: { ...typography.tiny, color: colors.amber300 },
  body: { ...typography.small, color: colors.zinc300 },
  cta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 36, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.md },
  ctaLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  close: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
}));
