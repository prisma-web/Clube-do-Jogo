import type { ReactNode } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ratingScaleLabels, type RatingScale } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useThemeScene } from '@/features/themes/scene-context';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';

const scales: RatingScale[] = [5, 10];

export function PreferencesPanel({
  reduceMotion,
  audioEnabled,
  saving,
  onReduceMotion,
  onAudioEnabled,
}: {
  reduceMotion: boolean;
  audioEnabled: boolean;
  saving: boolean;
  onReduceMotion(value: boolean): void;
  onAudioEnabled(value: boolean): void;
}) {
  const theme = useNativeTheme();
  const colors = useThemeColors();
  const styles = useStyles();
  const { audio } = useThemeScene();
  const [ratingScale, setRatingScale] = useRatingScale();
  const toggleAudio = (value: boolean) => {
    onAudioEnabled(value);
    if (value) audio.queueSignal('enable');
  };

  const motionHint = theme.systemReduceMotion
    ? 'O sistema já pede menos movimento, então as animações seguem pausadas.'
    : 'Pausa as animações de fundo e as cenas dos temas.';
  const audioHint = theme.usesAudio
    ? 'Sinais em todos os controles interativos. O som para quando o app vai para segundo plano.'
    : 'O tema atual não usa som. A preferência fica guardada para os temas com trilha.';

  return (
    <View style={styles.panel}>
      <Row
        icon="pause-circle-outline"
        title="Reduzir movimento"
        hint={motionHint}
        control={
          <Switch
            value={reduceMotion}
            onValueChange={onReduceMotion}
            disabled={saving}
            accessibilityLabel="Reduzir movimento"
            accessibilityState={{ checked: reduceMotion, disabled: saving }}
            trackColor={{ false: colors.zinc700, true: colors.violet600 }}
            thumbColor={colors.white}
            testID="settings-reduce-motion"
          />
        }
        colors={colors}
        styles={styles}
      />

      <Row
        icon="radio-outline"
        title="Sons do comunicador"
        hint={audioHint}
        control={
          <Switch
            value={audioEnabled}
            onValueChange={toggleAudio}
            disabled={saving}
            accessibilityLabel="Som dos temas"
            accessibilityState={{ checked: audioEnabled, disabled: saving }}
            trackColor={{ false: colors.zinc700, true: colors.violet600 }}
            thumbColor={colors.white}
            testID="settings-audio"
          />
        }
        colors={colors}
        styles={styles}
      />

      <View style={styles.row}>
        <View style={styles.rowIcon}>
          <Ionicons name="star-outline" size={16} color={colors.violet300} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>Notas</Text>
          <Text style={styles.rowHint}>Como as notas aparecem no app e no site.</Text>
          <View style={styles.scaleRow} accessibilityRole="radiogroup" accessibilityLabel="Notas">
            {scales.map(scale => {
              const active = scale === ratingScale;
              return (
                <Pressable
                  key={scale}
                  onPress={() => {
                    audio.playSignal('select');
                    setRatingScale(scale);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active, checked: active }}
                  accessibilityLabel={ratingScaleLabels[scale]}
                  style={[styles.scaleButton, active && styles.scaleButtonActive]}
                  testID={`settings-rating-${scale}`}
                >
                  <Text style={[styles.scaleLabel, active && styles.scaleLabelActive]}>{ratingScaleLabels[scale]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

function Row({ icon, title, hint, control, colors, styles }: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint: string;
  control: ReactNode;
  colors: ReturnType<typeof useThemeColors>;
  styles: ReturnType<typeof useStyles>;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={16} color={colors.violet300} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      {control}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  panel: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSoft,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...typography.small, fontWeight: '800', color: colors.foreground },
  rowHint: { fontSize: 11, fontWeight: '600', color: colors.zinc500, lineHeight: 15 },
  scaleRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  scaleButton: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
  },
  scaleButtonActive: { borderColor: colors.violet400, backgroundColor: colors.selected },
  scaleLabel: { ...typography.small, color: colors.zinc400 },
  scaleLabelActive: { color: colors.violet300, fontWeight: '800' },
}));
