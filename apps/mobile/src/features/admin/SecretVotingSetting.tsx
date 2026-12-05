import { Alert, Switch, Text, View } from 'react-native';
import { secretVotingLabels } from '@clube-do-jogo/domain';
import { useSetSecretVoting, useVotePrivacy } from '@/state/queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export function SecretVotingSetting() {
  const colors = useThemeColors();
  const styles = useStyles();
  const privacy = useVotePrivacy();
  const save = useSetSecretVoting();
  const secret = save.isPending ? save.variables : privacy.secret;

  function change(enabled: boolean) {
    if (enabled) {
      save.mutate(true);
      return;
    }
    Alert.alert(secretVotingLabels.disableConfirmTitle, secretVotingLabels.disableConfirmMessage, [
      { text: 'Cancelar', style: 'cancel' },
      { text: secretVotingLabels.disable, style: 'destructive', onPress: () => save.mutate(false) },
    ]);
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.label}>{secretVotingLabels.setting}</Text>
        <Switch
          value={secret}
          onValueChange={change}
          disabled={privacy.isLoading || save.isPending}
          accessibilityLabel={secretVotingLabels.setting}
          trackColor={{ false: colors.zinc700, true: colors.violet600 }}
          thumbColor={colors.white}
        />
      </View>
      <Text style={styles.description}>{secretVotingLabels.settingDescription}</Text>
      {save.isError ? <Text style={styles.error} accessibilityRole="alert">{save.error.message}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { ...typography.h3, flex: 1, color: colors.foreground },
  description: { ...typography.small, color: colors.zinc400, lineHeight: 18 },
  error: { ...typography.small, color: colors.red300 },
}));
