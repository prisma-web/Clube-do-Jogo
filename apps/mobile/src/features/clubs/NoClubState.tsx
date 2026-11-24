import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/Button';
import { getMobileSiteUrl } from '@/platform/config';
import { useApp } from '@/state/app-provider';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

/** Clubs are created and joined on the web for now; the app picks them up on refresh. */
export function NoClubState() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { refresh } = useApp();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const site = getMobileSiteUrl();

  const check = () => {
    setChecking(true);
    setError(null);
    void refresh()
      .catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar seus clubes.'))
      .finally(() => setChecking(false));
  };

  return (
    <View style={styles.box} testID="no-club-state">
      <Ionicons name="people-outline" size={32} color={colors.violet300} />
      <Text style={styles.title}>Você ainda não participa de um clube</Text>
      <Text style={styles.description}>
        Para votar e acompanhar o jogo do ciclo, entre em um clube pelo convite que recebeu ou crie o seu no site do Clube do Jogo.
        Sua biblioteca e seu perfil continuam disponíveis aqui.
      </Text>
      {site ? (
        <Button
          label="Abrir clubes no site"
          variant="secondary"
          icon={<Ionicons name="open-outline" size={16} color={colors.violet300} />}
          onPress={() => void Linking.openURL(`${site}/clubes`)}
        />
      ) : null}
      <Button label="Já entrei em um clube" loading={checking} onPress={check} />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  box: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
  },
  title: { ...typography.h3, color: colors.foreground, textAlign: 'center' },
  description: { ...typography.small, color: colors.zinc400, textAlign: 'center', lineHeight: 18 },
  error: { ...typography.small, color: colors.red300, textAlign: 'center' },
}));
