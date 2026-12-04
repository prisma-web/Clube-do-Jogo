import { Text, View } from 'react-native';
import type { AvatarCrop } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles, typography } from '@/theme';

const AVATAR_SIZE = 112;

export function ProfileIdentity({ name, avatarUrl, avatarCrop }: {
  name: string | null | undefined;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
}) {
  const styles = useStyles();
  return (
    <View style={styles.identity}>
      <View style={styles.avatarRing}>
        <Avatar uri={avatarUrl} crop={avatarCrop} name={name} size={AVATAR_SIZE} />
      </View>
      <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name || 'Membro'}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  identity: { alignItems: 'center', marginTop: -(AVATAR_SIZE / 2 + spacing.lg) },
  avatarRing: { borderRadius: radii.full, borderWidth: 4, borderColor: colors.background },
  name: { ...typography.h1, marginTop: spacing.sm, textAlign: 'center', color: colors.foreground },
}));
