import { useRef, useState } from 'react';
import { View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useCustomGameActions } from '@clube-do-jogo/client';
import {
  CUSTOM_GAME_COVER_ENCODINGS,
  CUSTOM_GAME_COVER_FRAME,
  CUSTOM_GAME_COVER_MAX,
  CUSTOM_GAME_COVER_TYPES,
  CUSTOM_GAME_LIMITS,
  customGameErrorMessage,
  customGameFields,
  customGameLabels,
  customGameYearInput,
  croppedImageFraction,
  DEFAULT_AVATAR_CROP,
  type AvatarCrop,
  type AvatarImageSize,
  type Game,
} from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextArea, TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { ImageCropEditor } from '@/components/ImageCropEditor';
import { useNoteImageEncoder } from './notes/NoteImageEncoder';
import type { ImageEncoding } from './notes/note-image';

const COVER_ENCODING: ImageEncoding = {
  encodings: CUSTOM_GAME_COVER_ENCODINGS.map(([side, quality]) => [Math.min(side, CUSTOM_GAME_COVER_FRAME.height), quality] as const),
  target: CUSTOM_GAME_COVER_MAX,
};
const ACCEPTED: readonly string[] = CUSTOM_GAME_COVER_TYPES;
const PICK_QUALITY = 0.7;
const PREVIEW_WIDTH = 180;

type Photo = { uri: string; data: string; size: AvatarImageSize | null; crop: AvatarCrop };
const THIS_YEAR = new Date().getFullYear();

function CustomGameForm({
  club,
  game,
  initialTitle,
  onDone,
  onFraming,
}: {
  club: { id: string };
  game?: Game | null;
  initialTitle: string;
  onDone: (saved: Game | null) => void;
  onFraming: (framing: boolean) => void;
}) {
  const actions = useCustomGameActions();
  const { encoder, encode } = useNoteImageEncoder();
  const [title, setTitle] = useState(game?.title || initialTitle.trim());
  const [year, setYear] = useState(game?.release_year ? String(game.release_year) : '');
  const [platform, setPlatform] = useState(game?.platforms?.[0] || '');
  const [description, setDescription] = useState(game?.description || '');
  const [cover, setCover] = useState<string | null | undefined>(game ? undefined : null);
  const [encoding, setEncoding] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [framing, setFraming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const shownCover = cover === undefined ? game?.image_url || null : cover;
  useDiscardGuard({ title, year, platform, description, cover });

  function frame(next: boolean) {
    setFraming(next);
    onFraming(next);
  }

  async function chooseCover() {
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, base64: true, quality: PICK_QUALITY });
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset?.base64) return;
      const type = asset.mimeType ?? 'image/jpeg';
      if (!ACCEPTED.includes(type)) return setError(customGameLabels.coverType);
      setPhoto({ uri: asset.uri, data: `data:${type};base64,${asset.base64}`, size: asset.width && asset.height ? { width: asset.width, height: asset.height } : null, crop: DEFAULT_AVATAR_CROP });
      frame(true);
    } catch {
      setError(customGameLabels.coverUnreadable);
    }
  }

  async function applyFraming(crop: AvatarCrop, shown: AvatarImageSize | null) {
    const size = shown ?? photo?.size;
    if (!photo || !size) return;
    setEncoding(true);
    setError('');
    try {
      const encoded = await encode(photo.data, { ...COVER_ENCODING, area: croppedImageFraction(crop, CUSTOM_GAME_COVER_FRAME, size) });
      if (!encoded) setError(customGameLabels.coverUnreadable);
      else if (encoded.length > CUSTOM_GAME_COVER_MAX) setError(customGameLabels.coverTooLarge);
      else {
        setCover(encoded);
        setPhoto({ ...photo, crop });
      }
    } catch {
      setError(customGameLabels.coverUnreadable);
    } finally {
      setEncoding(false);
      frame(false);
    }
  }

  async function save() {
    if (saving.current) return;
    const checked = customGameFields({ title, year, platform, description });
    if (!checked.input) return setError(checked.problem);
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = game ? await actions.update(game.id, { ...checked.input, cover }) : await actions.create(club.id, { ...checked.input, cover: cover || null });
      toast({ message: game ? customGameLabels.updated : customGameLabels.added(saved.title) });
      onDone(saved);
    } catch (reason) {
      setError(customGameErrorMessage(reason));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (framing && photo) {
    return (
      <View className="gap-4">
        <ImageCropEditor
          uri={photo.uri}
          name={title.trim() || customGameLabels.adjustCover}
          caption={title.trim() || customGameLabels.adjustCover}
          shape="rect"
          aspect={CUSTOM_GAME_COVER_FRAME.width / CUSTOM_GAME_COVER_FRAME.height}
          maxWidth={PREVIEW_WIDTH}
          initial={photo.crop}
          centered={DEFAULT_AVATAR_CROP}
          saveTitle={customGameLabels.useCover}
          saving={encoding}
          onSave={(crop, shown) => void applyFraming(crop, shown)}
        />
        <Button block variant="plain" disabled={encoding} title={customGameLabels.backToForm} onPress={() => frame(false)} />
        {encoder}
      </View>
    );
  }

  return (
    <View className="gap-4">
      <TextField label={customGameLabels.name} value={title} onChangeText={setTitle} maxLength={CUSTOM_GAME_LIMITS.title} autoFocus={!game && !initialTitle} />
      <View className="flex-row gap-3">
        <TextField className="w-28" label={customGameLabels.year} keyboardType="number-pad" placeholder={String(THIS_YEAR)} value={year} onChangeText={(value) => setYear(customGameYearInput(value))} />
        <TextField className="min-w-0 flex-1" label={customGameLabels.platform} placeholder={customGameLabels.platformPlaceholder} value={platform} onChangeText={setPlatform} maxLength={CUSTOM_GAME_LIMITS.platform} />
      </View>
      <View className="flex-row items-center gap-4 px-1">
        <Poster src={shownCover} title={title.trim() || 'Jogo'} width={80} />
        <View className="min-w-0 flex-1 items-start gap-2">
          <Button size="sm" variant="gray" icon="image-plus" loading={encoding} title={shownCover ? customGameLabels.replaceCover : customGameLabels.chooseCover} onPress={() => void chooseCover()} />
          {shownCover ? <Button size="sm" variant="plain" icon="trash-2" title={customGameLabels.removeCover} onPress={() => setCover(null)} /> : null}
          <Text className="text-footnote text-label-3">{customGameLabels.coverHint}</Text>
        </View>
      </View>
      <TextArea label={customGameLabels.description} value={description} onChangeText={setDescription} maxLength={CUSTOM_GAME_LIMITS.description} hint={customGameLabels.descriptionHint} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!game ? <Text className="px-4 text-footnote text-label-2">{customGameLabels.addNote}</Text> : null}
      <Button block loading={busy} disabled={encoding || !title.trim()} title={game ? customGameLabels.save : customGameLabels.add} onPress={() => void save()} />
      {encoder}
    </View>
  );
}

export function CustomGameSheet({ open, onClose, club, game, initialTitle = '', onSaved }: { open: boolean; onClose: () => void; club: { id: string }; game?: Game | null; initialTitle?: string; onSaved?: (game: Game) => void }) {
  const [round, setRound] = useState(0);
  const [framing, setFraming] = useState(false);
  const title = framing ? customGameLabels.adjustCover : game ? customGameLabels.editTitle : customGameLabels.addTitle;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      onClosed={() => {
        setFraming(false);
        setRound((n) => n + 1);
      }}
      title={title}
      description={game || framing ? undefined : customGameLabels.addDescription}
    >
      <CustomGameForm
        key={round}
        club={club}
        game={game}
        initialTitle={initialTitle}
        onFraming={setFraming}
        onDone={(saved) => {
          onClose();
          if (saved) onSaved?.(saved);
        }}
      />
    </Sheet>
  );
}
