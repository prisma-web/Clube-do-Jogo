import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useFavoriteActions, useGameSearch, useOwnShowcaseActions, useProfileFavorites, useSaveProfile, useSelectableThemes } from '@clube-do-jogo/client';
import { apiRoutes, type DiaryGame, type FavoriteEntry, type PublicProfile } from '@clube-do-jogo/data';
import {
  AVATAR_IMAGE,
  avatarContentPosition,
  avatarNativeTransform,
  avatarUrlProblem,
  bioTooLong,
  DEFAULT_AVATAR_SELECTION_CROP,
  FAVORITE_GENRES_MAX,
  genresHint,
  initials,
  isFavoriteHidden,
  mediaImageLabels,
  moveLabel,
  pickGameLabel,
  PROFILE_AVATAR_URL_MAX,
  PROFILE_BIO_MAX,
  PROFILE_GENRES,
  PROFILE_NAME_MAX,
  profileLabels,
  toggleGenre,
  userErrorMessage,
  type AvatarCrop,
  type ProfileGenre,
  type ThemeId,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { REM } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Chip } from '@/ui/controls';
import { SearchField, TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { imageUrl, mediaUploadsEnabled } from '@/platform/config';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { Sortable, SortableGrip } from '@/ui/sortable';
import { ThemeColors } from '@/components/ThemeSelector';
import { AvatarCropSheet } from '@/components/ImageCropEditor';
import { pickImage, prepareImage, uploadImage, type PreparedImage } from '@/components/image-upload';
import { bounded, FEW_MAX, SEARCH_RESULTS_MAX } from '@/ui/bounded';

export type OwnSheet = 'identity' | 'favorites' | 'cover' | 'genres' | 'platforms' | 'theme';

const unlockAll = __DEV__ && process.env.EXPO_PUBLIC_UNLOCK_ALL_THEMES === 'true';
const PREVIEW = 4.25 * REM;

type Person = Pick<PublicProfile, 'name' | 'bio' | 'avatar_url' | 'avatar_crop'>;

function AvatarPreview({ url, crop, name, onBroken }: { url: string | null; crop: PublicProfile['avatar_crop']; name: string; onBroken: (url: string) => void }) {
  return (
    <View className="items-center justify-center overflow-hidden rounded-full bg-fill-2" style={{ width: PREVIEW, height: PREVIEW }}>
      {url ? (
        <Image source={imageUrl(url)} accessibilityLabel={name || 'Avatar'} contentFit="cover" contentPosition={avatarContentPosition(crop)} onError={() => onBroken(url)} style={{ width: PREVIEW, height: PREVIEW, transform: avatarNativeTransform(crop, PREVIEW) }} />
      ) : (
        <Text className="text-title3 font-semibold text-label-2">{initials(name)}</Text>
      )}
    </View>
  );
}

function IdentityForm({ person, onDone }: { person: Person; onDone: () => void }) {
  const { showSavedProfile, isDemo } = useApp();
  const save = useSaveProfile();
  const savedBio = person.bio || '';
  const [name, setName] = useState(person.name || '');
  const [bio, setBio] = useState(savedBio);
  const [avatar, setAvatar] = useState(person.avatar_url || '');
  const [crop, setCrop] = useState(person.avatar_crop ?? null);
  const [broken, setBroken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [framing, setFraming] = useState<{ uri: string; upload: PreparedImage | null } | null>(null);
  const [framingOpen, setFramingOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploads = mediaUploadsEnabled() && !isDemo;
  const typed = avatar.trim();
  const changed = typed !== (person.avatar_url || '');
  const problem = changed ? avatarUrlProblem(typed) : '';
  const isBroken = !!typed && broken === typed;
  const bioMax = Math.max(PROFILE_BIO_MAX, savedBio.length);
  const bioLong = bio !== savedBio && bio.trim().length > PROFILE_BIO_MAX;
  useDiscardGuard({ name, bio, avatar, crop });

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError(profileLabels.nameMissing);
    if (problem || (changed && isBroken) || bioLong) return;
    setError('');
    setSaving(true);
    const url = typed || null;
    try {
      const saved = await save({ name: trimmed.slice(0, PROFILE_NAME_MAX), bio: (bio === savedBio ? bio : bio.trim()) || null, avatar_url: url, avatar_crop: url ? crop : null });
      showSavedProfile(saved);
      onDone();
    } catch (failure) {
      setError(userErrorMessage(failure, 'Não foi possível atualizar seu perfil.'));
    } finally {
      setSaving(false);
    }
  };

  const frame = (next: { uri: string; upload: PreparedImage | null }) => {
    setFraming(next);
    setFramingOpen(true);
  };

  const pickPhoto = async () => {
    setError('');
    try {
      const picked = await pickImage();
      if (!picked) return;
      setPreparing(true);
      const upload = await prepareImage(picked, AVATAR_IMAGE);
      frame({ uri: upload.uri, upload });
    } catch (failure) {
      setError(userErrorMessage(failure, mediaImageLabels.unreadable));
    } finally {
      setPreparing(false);
    }
  };

  const saveFraming = async (next: AvatarCrop) => {
    if (!framing) return;
    if (!framing.upload) {
      setCrop(next);
      setFramingOpen(false);
      return;
    }
    setUploading(true);
    try {
      setAvatar((await uploadImage(framing.upload, apiRoutes.mediaAvatar.path)).url);
      setCrop(next);
      setBroken(null);
    } catch (failure) {
      setError(userErrorMessage(failure, mediaImageLabels.uploadFailed));
    } finally {
      setFramingOpen(false);
      setUploading(false);
    }
  };

  const typedUri = !problem && !isBroken ? imageUrl(typed) : null;

  return (
    <View className="gap-4 pt-1">
      <View className="items-center gap-1">
        <AvatarPreview url={problem ? null : typed || null} crop={crop} name={name} onBroken={setBroken} />
        {typedUri ? <Button variant="plain" size="sm" icon="crop" title={profileLabels.adjustPhoto} onPress={() => frame({ uri: typedUri, upload: null })} /> : null}
      </View>
      <TextField
        label={profileLabels.name}
        value={name}
        maxLength={PROFILE_NAME_MAX}
        autoComplete="nickname"
        onChangeText={(value) => {
          setName(value);
          setError('');
        }}
      />
      <TextField label={profileLabels.bio} value={bio} maxLength={bioMax} onChangeText={(value) => setBio(value.slice(0, bioMax))} hint={`${bio.length}/${PROFILE_BIO_MAX}`} error={bioLong ? bioTooLong() : undefined} />
      <TextField
        label={profileLabels.avatarLink}
        value={avatar}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={PROFILE_AVATAR_URL_MAX}
        placeholder="https://…"
        onChangeText={(value) => {
          setAvatar(value);
          setCrop(null);
          setError('');
        }}
        hint={mediaUploadsEnabled() ? profileLabels.avatarHintUploads : profileLabels.avatarHint}
        error={problem || (changed && isBroken ? profileLabels.avatarBroken : undefined)}
      />
      {uploads ? <Button variant="tinted" block icon="image-plus" title={profileLabels.uploadPhoto} loading={preparing || uploading} onPress={() => void pickPhoto()} /> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button block size="lg" title={profileLabels.saveChanges} loading={saving} disabled={uploading} onPress={() => void submit()} />
      <AvatarCropSheet
        open={framingOpen}
        uri={framing?.uri ?? null}
        name={profileLabels.avatarCropCaption}
        crop={(!framing?.upload && crop) || DEFAULT_AVATAR_SELECTION_CROP}
        saving={uploading}
        onClose={() => {
          if (!uploading) setFramingOpen(false);
        }}
        onSave={(next) => void saveFraming(next)}
      />
    </View>
  );
}

function GenresPicker({ initial, onDone }: { initial: readonly ProfileGenre[]; onDone: () => void }) {
  const { saveGenres } = useOwnShowcaseActions();
  const [genres, setGenres] = useState<ProfileGenre[]>([...initial]);
  const [saving, setSaving] = useState(false);
  return (
    <View className="gap-5 pt-1">
      <Text className="text-subhead text-label-2">{genresHint(FAVORITE_GENRES_MAX)}</Text>
      <View accessibilityLabel={profileLabels.genresGroup} className="flex-row flex-wrap gap-2">
        {PROFILE_GENRES.map(({ key, label }) => {
          const selected = genres.includes(key);
          return <Chip key={key} label={label} selected={selected} disabled={!selected && genres.length >= FAVORITE_GENRES_MAX} onPress={() => setGenres((current) => toggleGenre(current, key))} />;
        })}
      </View>
      <Button
        block
        size="lg"
        title={profileLabels.saveGenres}
        loading={saving}
        onPress={() => {
          setSaving(true);
          void saveGenres(genres).then((ok) => {
            setSaving(false);
            if (ok) onDone();
          });
        }}
      />
    </View>
  );
}

function ThemePicker({ current }: { current: ThemeId | null }) {
  const { setTheme } = useOwnShowcaseActions();
  const themes = useSelectableThemes(unlockAll);
  const options = [{ id: null, name: profileLabels.themeNone, colors: [] as readonly string[] }, ...themes];
  return (
    <View className="gap-3">
      <Text className="px-1 pt-1 text-subhead text-label-2">{profileLabels.themeHint}</Text>
      <Card>
        {bounded(options, FEW_MAX).map((option, index) => {
          const selected = option.id === current;
          return (
            <Press
              key={option.id ?? 'none'}
              feedback="row"
              label={option.name}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => void setTheme(option.id, current)}
              className={`min-h-[3.25rem] flex-row items-center gap-3 px-4 py-2 ${index ? 'border-t-hairline border-separator' : ''}`}
            >
              <Text className={`min-w-0 flex-1 text-body ${selected ? 'font-medium text-accent-text' : 'text-label'}`}>{option.name}</Text>
              <ThemeColors colors={option.colors} />
              <View style={{ opacity: selected ? 1 : 0 }}>
                <Icon name="check" size={20} color="accent-text" />
              </View>
            </Press>
          );
        })}
      </Card>
    </View>
  );
}

const signature = (entries: readonly FavoriteEntry[]) => entries.map((entry) => `${entry.game.id}:${entry.hidden}`).join('|');

function GamePicker({ taken, onPick, onRemove }: { taken: ReadonlySet<string>; onPick: (game: DiaryGame) => void; onRemove: (game: DiaryGame) => void }) {
  const [query, setQuery] = useState('');
  const results = useGameSearch(query);
  return (
    <View className="gap-3">
      <SearchField value={query} onChangeText={setQuery} placeholder={profileLabels.searchGame} loading={results.waiting} autoFocus />
      {results.data?.length ? (
        <Card>
          {bounded(results.data, SEARCH_RESULTS_MAX).map((game, index) => {
            const picked = taken.has(game.id);
            const row: DiaryGame = { id: game.id, title: game.title, image_url: game.image_url, release_year: game.release_year ?? null, platforms: game.platforms ?? null, custom_club_id: game.custom_club_id ?? null };
            return (
              <View key={game.id} className={`min-h-[4rem] flex-row items-center gap-3 py-1.5 pl-4 pr-1 ${index ? 'border-t-hairline border-separator' : ''}`}>
                <Poster src={game.image_url} title={game.title} thumb width={2.5 * REM} />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-body text-label">
                    {game.title}
                  </Text>
                  {game.release_year ? <Text className="tabular text-footnote text-label-2">{game.release_year}</Text> : null}
                </View>
                <IconButton icon={picked ? 'check' : 'plus'} variant={picked ? 'tinted' : 'plain'} label={pickGameLabel(game.title, picked)} onPress={() => (picked ? onRemove(row) : onPick(row))} />
              </View>
            );
          })}
        </Card>
      ) : null}
    </View>
  );
}

function FavoritesForm({ entries, onSave }: { entries: FavoriteEntry[]; onSave: (next: FavoriteEntry[], previous: FavoriteEntry[]) => void }) {
  const [initial] = useState(entries);
  const [draft, setDraft] = useState(entries);
  const [picking, setPicking] = useState(false);
  const changed = signature(draft) !== signature(initial);
  const byId = new Map(draft.map((entry) => [entry.game.id, entry]));
  useDiscardGuard(signature(draft));
  if (picking)
    return (
      <View className="gap-3">
        <View className="-ml-2 self-start">
          <Button variant="plain" size="sm" icon="chevron-left" title={profileLabels.favoritesBack} onPress={() => setPicking(false)} />
        </View>
        <GamePicker
          taken={new Set(byId.keys())}
          onPick={(game) => setDraft((list) => [{ game, position: null, hidden: false, created_at: new Date().toISOString() }, ...list])}
          onRemove={(game) => setDraft((list) => list.filter((entry) => entry.game.id !== game.id))}
        />
      </View>
    );
  return (
    <View className="gap-4">
      <Text className="px-1 text-subhead text-label-2">{draft.length ? profileLabels.favoritesHint : profileLabels.favoritesEmptyHint}</Text>
      <Button variant="tinted" block icon="plus" title={profileLabels.addFavorite} onPress={() => setPicking(true)} />
      {draft.length ? (
        <Card>
          <Sortable
            items={draft.map((entry) => entry.game.id)}
            onOrderChange={(order) => setDraft(order.flatMap((id) => byId.get(id) ?? []))}
            renderItem={(id, index) => {
              const entry = byId.get(id)!;
              const { game, hidden } = entry;
              return (
                <View className={`min-h-[67px] flex-row items-center gap-3 bg-surface-card py-1.5 pl-4 pr-1 ${index ? 'border-t-hairline border-separator' : ''}`}>
                  <View className="min-w-0 flex-1 flex-row items-center gap-3" style={{ opacity: hidden ? 0.45 : 1 }}>
                    <Poster src={game.image_url} title={game.title} thumb width={2.5 * REM} />
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={1} className="text-body text-label">
                        {game.title}
                      </Text>
                      {hidden ? <Text className="text-footnote text-label-2">{profileLabels.hidden}</Text> : null}
                    </View>
                  </View>
                  <IconButton
                    icon={hidden ? 'eye-off' : 'eye'}
                    variant="plain"
                    label={hidden ? `${profileLabels.showOnProfile}: ${game.title}` : `${profileLabels.hideFromProfile}: ${game.title}`}
                    onPress={() => setDraft((list) => list.map((item) => (item.game.id === id ? { ...item, hidden: !item.hidden } : item)))}
                  />
                  <SortableGrip label={moveLabel(game.title)} />
                </View>
              );
            }}
          />
        </Card>
      ) : null}
      <Button block title={profileLabels.saveFavorites} disabled={!changed} onPress={() => onSave(draft, initial)} />
    </View>
  );
}

function FreshFavorites({ profileId, onClose }: { profileId: string; onClose: () => void }) {
  const favorites = useProfileFavorites(profileId, null);
  const { arrangeFavorites } = useFavoriteActions();
  const { refetch } = favorites;
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    void refetch().then(() => setFresh(true));
  }, [refetch]);
  if (!fresh || !favorites.data) return null;
  return (
    <FavoritesForm
      entries={favorites.data.map((entry) => ({ ...entry, hidden: isFavoriteHidden(entry) }))}
      onSave={(next, previous) => {
        onClose();
        void arrangeFavorites(next, previous);
      }}
    />
  );
}

export function OwnSheets({ open, onClose, profileId, person, genres, theme }: { open: OwnSheet | null; onClose: () => void; profileId: string; person: Person; genres: readonly ProfileGenre[]; theme: ThemeId | null }) {
  return (
    <>
      <Sheet open={open === 'identity'} onClose={onClose} title={profileLabels.editIdentity}>
        {open === 'identity' ? <IdentityForm person={person} onDone={onClose} /> : null}
      </Sheet>
      <Sheet open={open === 'favorites'} onClose={onClose} title={profileLabels.favoritesTitle} size="full">
        {open === 'favorites' ? <FreshFavorites profileId={profileId} onClose={onClose} /> : null}
      </Sheet>
      <Sheet open={open === 'genres'} onClose={onClose} title={profileLabels.genres}>
        {open === 'genres' ? <GenresPicker initial={genres} onDone={onClose} /> : null}
      </Sheet>
      <Sheet open={open === 'theme'} onClose={onClose} title={profileLabels.profileTheme}>
        <ThemePicker current={theme} />
      </Sheet>
    </>
  );
}
