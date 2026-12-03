import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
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
  const router = useRouter();
  const entering = useFadeEntrance();

  function open() {
    router.push({ pathname: '/(app)/retrospectiva/[year]', params: { year: String(year) } });
  }

  return (
    <Animated.View entering={entering} style={styles.wrapper}>
      <AnimatedPressable onPress={open} accessibilityRole="button" accessibilityLabel={`Retrospectiva ${year} no ar. Disponível até ${endsLabel}. Abrir retrospectiva`} style={styles.card}>
        <View style={styles.top}>
          <View style={styles.text}>
            <Text style={styles.title}>Retrospectiva {year} no ar</Text>
            <Text style={styles.kicker}>Disponível até {endsLabel}</Text>
          </View>
        </View>
        <Text style={styles.body}>Explore o mapa do ano, compare suas notas com o clube ou amigos e compartilhe seu cartão.</Text>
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
  card: { gap: spacing.sm, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingRight: spacing.xl },
  text: { flex: 1, gap: 2 },
  title: { ...typography.h3, color: colors.foreground },
  kicker: { ...typography.small, fontWeight: '500', color: colors.zinc400 },
  body: { ...typography.small, color: colors.zinc300 },
  cta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 36, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.md },
  ctaLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  close: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
}));
