import { Pressable, Text, View } from 'react-native';
import type { AvatarCrop } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { pressedStyle, radii, spacing, themedStyles, typography } from '@/theme';
import { PORTRAIT_BELOW, PORTRAIT_SIZE } from './vitrine-geometry';

const AVATAR_RING = 4;

export function ProfileIdentity({ name, avatarUrl, avatarCrop, onOpenPhoto }: {
  name: string | null | undefined;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  onOpenPhoto?: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.identity}>
      <Pressable
        onPress={onOpenPhoto}
        disabled={!onOpenPhoto}
        accessibilityRole={onOpenPhoto ? 'imagebutton' : undefined}
        accessibilityLabel={onOpenPhoto ? `Ampliar foto de ${name || 'membro'}` : undefined}
        style={pressedStyle(styles.avatarRing)}
      >
        <Avatar uri={avatarUrl} crop={avatarCrop} name={name} size={PORTRAIT_SIZE} />
      </Pressable>
      <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name || 'Membro'}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  identity: { alignItems: 'center', marginTop: -(PORTRAIT_SIZE + AVATAR_RING + PORTRAIT_BELOW) },
  avatarRing: { borderRadius: radii.full, borderWidth: AVATAR_RING, borderColor: colors.background },
  name: { ...typography.h1, fontSize: 27, marginTop: spacing.xs, textAlign: 'center', color: colors.foreground },
}));
