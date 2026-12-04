import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { RETROSPECTIVE_ONBOARDING_STEPS, type RetrospectiveOnboardingStep } from '@clube-do-jogo/domain';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useDotWidth, useStepEntrance } from './retrospective-motion';

const STEP_ICONS: Readonly<Record<RetrospectiveOnboardingStep['id'], keyof typeof Ionicons.glyphMap>> = {
  map: 'map-outline',
  compare: 'git-compare-outline',
  public: 'share-social-outline',
};

export function RetrospectiveOnboardingSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} title="Como funciona" onClose={onClose}>
      {visible ? <OnboardingSteps onDone={onClose} /> : null}
    </Sheet>
  );
}

function OnboardingSteps({ onDone }: { onDone: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [position, setPosition] = useState<{ index: number; direction: 1 | -1 }>({ index: 0, direction: 1 });
  const entering = useStepEntrance(position.direction);
  const total = RETROSPECTIVE_ONBOARDING_STEPS.length;
  const step = RETROSPECTIVE_ONBOARDING_STEPS[position.index];
  const isLast = position.index === total - 1;

  function go(delta: 1 | -1) {
    const next = position.index + delta;
    if (next >= total) return onDone();
    if (next >= 0) setPosition({ index: next, direction: delta });
  }

  return (
    <SheetScrollView contentContainerStyle={styles.body}>
      <Animated.View key={step.id} entering={entering} style={styles.step}>
        <View style={styles.icon}>
          <Ionicons name={STEP_ICONS[step.id]} size={28} color={colors.violet300} />
        </View>
        <Text style={styles.title} accessibilityRole="header">{step.title}</Text>
        <Text style={styles.text}>{step.body}</Text>
      </Animated.View>
      <View style={styles.dots} accessible accessibilityLabel={`Passo ${position.index + 1} de ${total}`}>
        {RETROSPECTIVE_ONBOARDING_STEPS.map((item, index) => (
          <Dot key={item.id} active={index === position.index} />
        ))}
      </View>
      <View style={styles.actions}>
        {position.index === 0 ? (
          <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel="Pular a apresentação" style={styles.ghost} hitSlop={8}>
            <Text style={styles.ghostLabel}>Pular</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => go(-1)} accessibilityRole="button" accessibilityLabel="Passo anterior" style={styles.ghost} hitSlop={8}>
            <Ionicons name="chevron-back" size={16} color={colors.zinc300} />
            <Text style={styles.ghostLabel}>Voltar</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => go(1)}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Começar' : 'Próximo passo'}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          <Text style={styles.primaryLabel}>{isLast ? 'Começar' : 'Próximo'}</Text>
          <Ionicons name={isLast ? 'checkmark' : 'chevron-forward'} size={16} color={colors.primaryOn} />
        </Pressable>
      </View>
    </SheetScrollView>
  );
}

function Dot({ active }: { active: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const widthStyle = useDotWidth(active);
  return <Animated.View style={[styles.dot, { backgroundColor: active ? colors.violet400 : colors.zinc700 }, widthStyle]} />;
}

const useStyles = themedStyles(colors => ({
  body: { padding: spacing.lg, gap: spacing.lg },
  step: { alignItems: 'center', gap: spacing.sm, minHeight: 180 },
  icon: { width: 60, height: 60, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(139,92,246,0.14)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)' },
  title: { ...typography.h2, color: colors.foreground, textAlign: 'center' },
  text: { ...typography.body, color: colors.zinc400, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 8, borderRadius: radii.full },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: spacing.sm },
  ghostLabel: { ...typography.small, fontWeight: '800', color: colors.zinc300 },
  primary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.lg },
  primaryLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  pressed: { opacity: 0.8 },
}));
