import { Text, View } from 'react-native';
import type { AvatarCrop } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles, typography } from '@/theme';

export function ProfileIdentity({ name, avatarUrl, avatarCrop }: {
  name: string | null | undefined;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
}) {
  const styles = useStyles();
  return (
    <View style={styles.identity}>
      <View style={styles.avatarRing}>
        <Avatar uri={avatarUrl} crop={avatarCrop} name={name} size={84} />
      </View>
      <View style={styles.nameBlock}>
        <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name || 'Membro'}</Text>
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginTop: -44 },
  avatarRing: { borderRadius: radii.full, borderWidth: 3, borderColor: colors.background },
  nameBlock: { flex: 1, minWidth: 0, paddingBottom: 4 },
  name: { ...typography.h2, fontSize: 24, color: colors.foreground },
}));
