import { useState } from 'react';
import { View } from 'react-native';
import type { Profile } from '@clube-do-jogo/domain';
import { Sheet } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { useApp } from '@/state/app-provider';
import { useUpdateProfile } from '@/state/profile-queries';
import { spacing, themedStyles } from '@/theme';
import { FavoritesSheet } from './FavoritesSheet';
import { ProfileEditSheet } from './ProfileEditSheet';
import { VitrineEditor } from './VitrineEditor';

export function VitrineEditing({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const styles = useStyles();
  const { isDemo } = useApp();
  const update = useUpdateProfile();
  const [part, setPart] = useState<'menu' | 'person' | 'cover' | 'favorites'>('menu');

  if (part === 'person') {
    return (
      <ProfileEditSheet
        visible
        profile={profile}
        saving={update.isPending}
        error={update.error?.message}
        onClose={onClose}
        onSave={({ name, bio, avatarUrl, avatarCrop }) => update.mutate(
          { name: name.trim() || null, bio: bio.trim() || null, avatar_url: avatarUrl, avatar_crop: avatarCrop },
          { onSuccess: onClose },
        )}
      />
    );
  }
  if (part === 'cover') return <VitrineEditor userId={profile.id} onClose={onClose} />;
  if (part === 'favorites') return <FavoritesSheet onClose={onClose} />;
  return (
    <Sheet visible title="Editar vitrine" onClose={onClose}>
      <View style={styles.rows}>
        <SheetRow icon="person-outline" label="Foto, nome e frase" onPress={() => setPart('person')} />
        {!isDemo ? <SheetRow icon="images-outline" label="Capa" onPress={() => setPart('cover')} /> : null}
        {!isDemo ? <SheetRow icon="heart-outline" label="Favoritos" onPress={() => setPart('favorites')} /> : null}
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles(() => ({ rows: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm } }));
