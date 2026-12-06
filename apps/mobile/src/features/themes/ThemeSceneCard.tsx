import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';
import { CosmicScene } from './scenes/CosmicScene';
import { CrossingScene } from './scenes/CrossingScene';
import { OriScene } from './scenes/OriScene';
import { useThemeScene } from './scene-context';

const copy = {
  crossing: {
    title: 'A vila',
    description: 'Colinas, maré e uma árvore que responde ao toque.',
  },
  ori: {
    title: 'A floresta',
    description: 'Toque ou arraste para guiar a luz espiritual entre as raízes.',
  },
  cosmic: {
    title: 'O recanto',
    description: 'A fogueira do clube e o mapa dos corpos celestes.',
  },
};

export function ThemeSceneCard() {
  const theme = useNativeTheme();
  const colors = useThemeColors();
  const styles = useStyles();
  const { audio } = useThemeScene();
  const focused = useIsFocused();

  if (theme.scene === 'none') return null;
  const text = copy[theme.scene];

  return (
    <View style={styles.card} testID="theme-scene-card">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{text.title}</Text>
          <Text style={styles.description}>{text.description}</Text>
        </View>
        {theme.reduceMotion ? (
          <View style={styles.badge}>
            <Ionicons name="pause-outline" size={11} color={colors.zinc400} />
            <Text style={styles.badgeText}>Sem animação</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.stage}>
        {theme.scene === 'crossing' ? <CrossingScene interactive live={focused} /> : null}
        {theme.scene === 'ori' ? <OriScene interactive live={focused} /> : null}
        {theme.scene === 'cosmic' ? <CosmicScene interactive live={focused} /> : null}
      </View>

      {audio.error ? (
        <View style={styles.audioError} accessibilityRole="alert">
          <Ionicons name="volume-mute-outline" size={14} color={colors.red400} />
          <Text style={styles.audioErrorText}>{audio.error}</Text>
          <Pressable
            onPress={audio.retry}
            accessibilityRole="button"
            accessibilityLabel="Tentar carregar o áudio novamente"
            hitSlop={8}
            testID="theme-audio-retry"
          >
            <Text style={styles.audioRetry}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  card: {
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headerText: { flex: 1, gap: 2 },
  title: { ...typography.h3, color: colors.foreground },
  description: { ...typography.small, color: colors.zinc500 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceSoft,
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.zinc400 },
  stage: {
    height: 220,
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
  },
  audioError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.red600,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  audioErrorText: { flex: 1, ...typography.tiny, color: colors.red300, lineHeight: 15 },
  audioRetry: { ...typography.small, fontWeight: '800', color: colors.violet300 },
}));
