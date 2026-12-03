import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AvatarCrop, Profile } from '@clube-do-jogo/domain';
import { PROFILE_BIO_MAX_LENGTH, PROFILE_NAME_MAX_LENGTH, PROFILE_URL_MAX_LENGTH, isStoredImageUrl } from '@clube-do-jogo/data';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { Button } from '@/components/Button';
import { Avatar } from '@/components/Avatar';
import { AvatarCropEditor, DEFAULT_AVATAR_SELECTION_CROP } from './AvatarCropEditor';
import { themedStyles, useThemeColors, radii, spacing, typography } from '@/theme';

export function parseAvatarUrlInput(raw: string): { value: string | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: null };
  try {
    new URL(trimmed);
    if (isStoredImageUrl(trimmed)) return { value: trimmed, error: null };
  } catch {
  }
  return { value: null, error: 'Informe um endereço https válido para o avatar (ex.: https://exemplo.com/avatar.png).' };
}

export function ProfileEditSheet({ visible, profile, saving, error, onClose, onSave }: {
  visible: boolean;
  profile: Profile;
  saving: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (input: { name: string; bio: string; avatarUrl: string | null; avatarCrop: AvatarCrop | null }) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [name, setName] = useState(profile.name || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || '');
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const savedCrop = avatarUrl.trim() === (profile.avatar_url || '') ? profile.avatar_crop ?? null : null;
  const [framed, setFramed] = useState<{ url: string; crop: AvatarCrop } | null>(null);
  const [framing, setFraming] = useState<{ url: string; thenSave: boolean } | null>(null);
  const avatarCrop = framed?.url === avatarUrl.trim() ? framed.crop : savedCrop;
  const dirty = name !== (profile.name || '') || bio !== (profile.bio || '') || avatarUrl !== (profile.avatar_url || '') || avatarCrop !== savedCrop;

  function handleAvatar(thenSave: boolean) {
    const parsed = parseAvatarUrlInput(avatarUrl);
    if (parsed.error) {
      setAvatarError(parsed.error);
      return;
    }
    setAvatarError(null);
    if (parsed.value && (!thenSave || (parsed.value !== profile.avatar_url && framed?.url !== parsed.value))) {
      setFraming({ url: parsed.value, thenSave });
      return;
    }
    onSave({ name, bio, avatarUrl: parsed.value, avatarCrop: parsed.value ? avatarCrop : null });
  }

  return (
    <Sheet visible={visible} title="Editar perfil" onClose={onClose} dirty={dirty && !saving}>
      <SheetScrollView contentContainerStyle={styles.content}>
        <View style={styles.avatarRow}>
          <Avatar uri={avatarUrl || null} crop={avatarCrop} name={name || profile.name} size={72} />
          <View style={styles.avatarText}>
            <Text style={styles.avatarHint}>Use a imagem de um jogo, um personagem ou o endereço de uma imagem.</Text>
            {avatarUrl.trim() ? (
              <Pressable onPress={() => handleAvatar(false)} accessibilityRole="button" hitSlop={10} testID="profile-avatar-frame">
                <Text style={styles.avatarFrame}>Enquadrar imagem</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Nome</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Seu nome"
            placeholderTextColor={colors.zinc600}
            maxLength={PROFILE_NAME_MAX_LENGTH}
            style={styles.input}
            selectTextOnFocus
            testID="profile-name"
            accessibilityLabel="Nome"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Sobre você</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            placeholder="Fale um pouco sobre você"
            placeholderTextColor={colors.zinc600}
            maxLength={PROFILE_BIO_MAX_LENGTH}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textarea]}
            testID="profile-bio"
            accessibilityLabel="Sobre você"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>URL do avatar</Text>
          <View style={styles.urlRow}>
            <TextInput
              value={avatarUrl}
              onChangeText={value => { setAvatarUrl(value); if (avatarError) setAvatarError(null); }}
              placeholder="https://…"
              placeholderTextColor={colors.zinc600}
              maxLength={PROFILE_URL_MAX_LENGTH}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.input, styles.urlInput]}
              selectTextOnFocus
              testID="profile-avatar-url"
              accessibilityLabel="URL do avatar"
            />
            {avatarUrl ? (
              <Pressable
                onPress={() => { setAvatarUrl(''); setAvatarError(null); }}
                accessibilityRole="button"
                accessibilityLabel="Limpar URL do avatar"
                hitSlop={8}
                style={styles.urlClear}
              >
                <Ionicons name="close" size={16} color={colors.zinc500} />
              </Pressable>
            ) : null}
          </View>
          {avatarError ? <Text style={styles.error} testID="profile-avatar-url-error">{avatarError}</Text> : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          label={saving ? 'Salvando…' : 'Salvar alterações'}
          loading={saving}
          onPress={() => handleAvatar(true)}
        />
      </SheetScrollView>
      {framing ? (
        <AvatarCropEditor
          key={framing.url}
          visible
          imageUrl={framing.url}
          name={name || profile.name || 'Avatar'}
          crop={avatarCrop ?? DEFAULT_AVATAR_SELECTION_CROP}
          saving={false}
          onClose={() => setFraming(null)}
          onSave={crop => {
            setFramed({ url: framing.url, crop });
            setFraming(null);
            if (framing.thenSave) onSave({ name, bio, avatarUrl: framing.url, avatarCrop: crop });
          }}
        />
      ) : null}
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  content: { padding: spacing.lg, gap: spacing.lg },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatarText: { flex: 1, gap: spacing.sm },
  avatarHint: { ...typography.small, color: colors.zinc500 },
  avatarFrame: { ...typography.body, fontWeight: '700', color: colors.violet300 },
  field: { gap: spacing.xs },
  label: { ...typography.tiny, color: colors.zinc500 },
  input: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    paddingHorizontal: spacing.md,
    color: colors.foreground,
    fontSize: 14,
  },
  textarea: { minHeight: 84, textAlignVertical: 'top', paddingTop: spacing.sm },
  urlRow: { position: 'relative', justifyContent: 'center' },
  urlInput: { paddingRight: 44 },
  urlClear: {
    position: 'absolute',
    right: spacing.xs,
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { color: colors.red300, fontSize: 11, fontWeight: '600' },
}));
