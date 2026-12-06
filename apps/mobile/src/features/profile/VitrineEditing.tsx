import type { Profile } from '@clube-do-jogo/domain';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useApp } from '@/state/app-provider';
import { useProfileShowcase } from '@/state/diary-queries';
import { useUpdateProfile } from '@/state/profile-queries';
import { spacing, themedStyles } from '@/theme';
import { FavoritesSheet } from './FavoritesSheet';
import { GenresSheet } from './GenresSheet';
import { PlatformPicker } from './PlatformPicker';
import { ProfileEditSheet } from './ProfileEditSheet';
import { ProfileThemeSheet } from './ProfileThemeSheet';
import { VitrineEditor } from './VitrineEditor';

export function VitrineEditing({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const styles = useStyles();
  const { isDemo } = useApp();
  const update = useUpdateProfile();
  const showcase = useProfileShowcase();
  const { layer, open } = useSheetLayer<'menu' | 'person' | 'cover' | 'favorites' | 'genres' | 'theme' | 'platforms'>('menu');

  if (layer === 'person') {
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
  if (layer === 'cover') return <VitrineEditor userId={profile.id} onClose={onClose} />;
  if (layer === 'favorites') return <FavoritesSheet onClose={onClose} />;
  if (layer === 'genres') return <GenresSheet onClose={onClose} />;
  if (layer === 'theme') return <ProfileThemeSheet onClose={onClose} />;
  if (layer === 'platforms') return <PlatformPicker visible onClose={onClose} />;
  if (layer !== 'menu') return null;
  return (
    <Sheet visible title="Editar vitrine" onClose={onClose}>
      <SheetScrollView contentContainerStyle={styles.rows}>
        <SheetRow icon="person-outline" label="Foto, nome e frase" onPress={() => open('person')} />
        {!isDemo ? <SheetRow icon="images-outline" label="Capa" onPress={() => open('cover')} /> : null}
        {!isDemo ? <SheetRow icon="heart-outline" label="Favoritos" onPress={() => open('favorites')} /> : null}
        {!isDemo ? <SheetRow icon="pricetags-outline" label="Gêneros preferidos" onPress={() => open('genres')} /> : null}
        {showcase.data?.themesEnabled ? <SheetRow icon="color-palette-outline" label="Tema do perfil" onPress={() => open('theme')} /> : null}
        <SheetRow icon="game-controller-outline" label="Meus consoles" onPress={() => open('platforms')} />
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(() => ({ rows: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm } }));
