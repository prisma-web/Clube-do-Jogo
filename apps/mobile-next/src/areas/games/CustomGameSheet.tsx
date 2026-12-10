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
  type Game,
} from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextArea, TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { useNoteImageEncoder } from './notes/NoteImageEncoder';
import type { ImageEncoding } from './notes/note-image';

const COVER_ENCODING: ImageEncoding = {
  encodings: CUSTOM_GAME_COVER_ENCODINGS.map(([side, quality]) => [Math.min(side, CUSTOM_GAME_COVER_FRAME.height), quality] as const),
  target: CUSTOM_GAME_COVER_MAX,
};
const ACCEPTED: readonly string[] = CUSTOM_GAME_COVER_TYPES;
const THIS_YEAR = new Date().getFullYear();

function CustomGameForm({ club, game, initialTitle, onDone }: { club: { id: string }; game?: Game | null; initialTitle: string; onDone: (saved: Game | null) => void }) {
  const actions = useCustomGameActions();
  const { encoder, encode } = useNoteImageEncoder();
  const [title, setTitle] = useState(game?.title || initialTitle.trim());
  const [year, setYear] = useState(game?.release_year ? String(game.release_year) : '');
  const [platform, setPlatform] = useState(game?.platforms?.[0] || '');
  const [description, setDescription] = useState(game?.description || '');
  const [cover, setCover] = useState<string | null | undefined>(game ? undefined : null);
  const [encoding, setEncoding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const shownCover = cover === undefined ? game?.image_url || null : cover;
  useDiscardGuard({ title, year, platform, description, cover });

  async function chooseCover() {
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [CUSTOM_GAME_COVER_FRAME.width, CUSTOM_GAME_COVER_FRAME.height], base64: true, quality: 1 });
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset?.base64) return;
      const type = asset.mimeType ?? 'image/jpeg';
      if (!ACCEPTED.includes(type)) return setError(customGameLabels.coverType);
      setEncoding(true);
      const encoded = await encode(`data:${type};base64,${asset.base64}`, COVER_ENCODING);
      if (!encoded) return setError(customGameLabels.coverUnreadable);
      if (encoded.length > CUSTOM_GAME_COVER_MAX) return setError(customGameLabels.coverTooLarge);
      setCover(encoded);
    } catch {
      setError(customGameLabels.coverUnreadable);
    } finally {
      setEncoding(false);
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
  return (
    <Sheet open={open} onClose={onClose} onClosed={() => setRound((n) => n + 1)} title={game ? customGameLabels.editTitle : customGameLabels.addTitle} description={game ? undefined : customGameLabels.addDescription}>
      <CustomGameForm
        key={round}
        club={club}
        game={game}
        initialTitle={initialTitle}
        onDone={(saved) => {
          onClose();
          if (saved) onSaved?.(saved);
        }}
      />
    </Sheet>
  );
}
