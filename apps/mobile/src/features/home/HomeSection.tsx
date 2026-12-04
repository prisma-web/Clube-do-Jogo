import type { ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import type { SearchTarget } from './home-rows';

const VISIBLE_CARDS = 3.2;

export function useShelfCardWidth() {
  const { width } = useWindowDimensions();
  return Math.min(150, Math.floor((width - spacing.lg) / VISIBLE_CARDS - spacing.md));
}

export function SectionTitle({ title, target }: { title: string; target?: SearchTarget }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  if (!target) return <View style={styles.heading}><Text style={styles.title} accessibilityRole="header">{title}</Text></View>;
  return (
    <Pressable
      onPress={() => router.navigate({ pathname: '/(app)/(tabs)/jogos', params: target })}
      accessibilityRole="link"
      accessibilityLabel={`${title}, ver mais`}
      style={pressedStyle(styles.heading)}
    >
      <Text style={styles.title}>{title}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.zinc400} />
    </Pressable>
  );
}

export function HomeSection({ title, target, children }: { title: string; target?: SearchTarget; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <SectionTitle title={title} target={target} />
      {children}
    </View>
  );
}

export function SectionSkeleton() {
  const styles = useStyles();
  const width = useShelfCardWidth();
  return (
    <View style={styles.section} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.heading}><View style={styles.titleBlank} /></View>
      <View style={styles.blanks}>
        {[0, 1, 2, 3].map(index => (
          <View key={index} style={[styles.blank, { width }]}>
            <View style={styles.coverBlank} />
            <View style={styles.captionBlank} />
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  section: { marginBottom: spacing.md },
  heading: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { ...typography.h2, color: colors.foreground },
  titleBlank: { width: 120, height: 18, borderRadius: radii.sm, backgroundColor: colors.surfaceSoft },
  blanks: { flexDirection: 'row', gap: spacing.md, marginRight: -spacing.lg, overflow: 'hidden' },
  blank: { gap: spacing.sm, height: 210 },
  coverBlank: { aspectRatio: 264 / 374, borderRadius: radii.md, backgroundColor: colors.surfaceSoft },
  captionBlank: { width: '80%', height: 14, borderRadius: radii.sm, backgroundColor: colors.surfaceSoft },
}));
