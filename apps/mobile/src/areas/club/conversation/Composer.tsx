import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';
import { filterMentionCandidates, MESSAGE_MAX_LENGTH, mentionName, mentionQueryAt } from '@clube-do-jogo/domain/mentions';
import { composeBody, decomposeBody, previewText, SPOILER_HINT_MAX_LENGTH, spoilerLabels, type MentionPerson, type MessageSpoiler, type ThreadMessage } from '@clube-do-jogo/domain';
import { useColor } from '@/theme';
import { haptic, Icon, MAX_FONT_SCALE, Press, Text } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { Avatar } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { bounded } from '@/ui/bounded';

const MENTION_CANDIDATES_MAX = 6;

export interface Candidate {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_crop: ThreadMessage['author']['avatar_crop'];
}

const drafts = new Map<string, { text: string; picked: MentionPerson[] }>();

export function Composer({ draftKey, members, myId, replyTo, editing, onCancelReply, onCancelEdit, onSend, onEdit, placeholder = 'Mensagem', focusSignal }: {
  draftKey: string;
  members: readonly Candidate[];
  myId: string;
  replyTo: ThreadMessage | null;
  editing: ThreadMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSend: (text: string, picked: MentionPerson[], spoiler: MessageSpoiler | null) => Promise<boolean>;
  onEdit: (message: ThreadMessage, text: string, picked: MentionPerson[], spoiler: MessageSpoiler | null) => Promise<boolean>;
  placeholder?: string;
  focusSignal: number;
}) {
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const [muted, accent, label] = [useColor('label-3'), useColor('accent'), useColor('label')];
  const [text, setText] = useState(() => drafts.get(draftKey)?.text || '');
  const [picked, setPicked] = useState<MentionPerson[]>(() => drafts.get(draftKey)?.picked || []);
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [spoiler, setSpoiler] = useState(false);
  const [spoilerHint, setSpoilerHint] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    if (editing) {
      const loaded = decomposeBody(editing.body, editing.mentioned_user_ids);
      setText(loaded.text);
      setPicked(loaded.picked);
      setSpoiler(!!editing.spoiler);
      setSpoilerHint(editing.spoiler_hint || '');
    } else {
      setSpoiler(false);
      setSpoilerHint('');
      setText(drafts.get(draftKey)?.text || '');
      setPicked(drafts.get(draftKey)?.picked || []);
    }
  }

  useEffect(() => {
    if (editingId) return;
    if (text) drafts.set(draftKey, { text, picked });
    else drafts.delete(draftKey);
  }, [draftKey, editingId, picked, text]);

  useEffect(() => {
    if (focusSignal) field.current?.focus();
  }, [focusSignal]);

  const query = mentionQueryAt(text, caret);
  const candidates = query && query.start !== dismissed ? filterMentionCandidates(members.filter((member) => member.id !== myId), query.query, MENTION_CANDIDATES_MAX) : [];

  function pick(person: Candidate) {
    if (!query) return;
    haptic.tick();
    const insert = `@${mentionName(person.name)} `;
    const next = text.slice(0, query.start) + insert + text.slice(caret);
    const position = query.start + insert.length;
    setText(next);
    setPicked((current) => (current.some((item) => item.id === person.id) ? current : [...current, { id: person.id, name: person.name }]));
    setCaret(position);
    setSelection({ start: position, end: position });
  }

  const trimmed = text.trim();
  const tooLong = composeBody(text, picked).body.length > MESSAGE_MAX_LENGTH;

  async function submit() {
    if (!trimmed || busy) return;
    if (tooLong) {
      toast({ message: 'A mensagem aceita até 4.000 caracteres.', tone: 'error' });
      return;
    }
    const sentText = text;
    const sentPicked = picked;
    const sentSpoiler = spoiler ? { hint: spoilerHint.trim() || null } : null;
    if (editing) {
      setBusy(true);
      const saved = await onEdit(editing, sentText, sentPicked, sentSpoiler);
      setBusy(false);
      if (saved) onCancelEdit();
      return;
    }
    haptic.light();
    setText('');
    setPicked([]);
    setCaret(0);
    setSpoiler(false);
    setSpoilerHint('');
    drafts.delete(draftKey);
    const sent = await onSend(sentText, sentPicked, sentSpoiler);
    if (!sent) {
      setText((current) => current || sentText);
      setPicked((current) => (current.length ? current : sentPicked));
      setSpoiler(!!sentSpoiler);
      setSpoilerHint(sentSpoiler?.hint || '');
    }
  }

  const chip = editing
    ? { icon: 'pencil' as const, title: 'Editando mensagem', text: previewText(editing.body, 90), close: onCancelEdit, label: 'Cancelar edição' }
    : replyTo
      ? { icon: 'corner-up-left' as const, title: `Respondendo a ${replyTo.user_id === myId ? 'você' : replyTo.author.name}`, text: previewText(replyTo.body, 90), close: onCancelReply, label: 'Cancelar resposta' }
      : null;

  return (
    <View>
      {candidates.length > 0 ? (
        <View accessibilityLabel="Mencionar um membro" className="mb-2 overflow-hidden rounded-[16px] border-hairline border-glass-edge bg-glass p-1">
          {bounded(candidates, MENTION_CANDIDATES_MAX).map((person) => (
            <Press key={person.id} feedback="row" label={`Mencionar ${person.name}`} onPress={() => pick(person)} className="min-h-11 flex-row items-center gap-3 rounded-control px-2.5">
              <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={28} />
              <Text numberOfLines={1} className="min-w-0 flex-1 text-body">
                {person.name}
              </Text>
            </Press>
          ))}
          <Press feedback="row" label="Fechar sugestões" onPress={() => setDismissed(query?.start ?? null)} className="min-h-9 items-center justify-center">
            <Text className="text-footnote text-label-2">Fechar</Text>
          </Press>
        </View>
      ) : null}
      <View className="rounded-[24px] border-hairline border-glass-edge bg-glass p-1.5" style={{ borderCurve: 'continuous' }}>
        {chip ? (
          <View className="mb-1.5 min-h-11 flex-row items-center gap-2.5 rounded-[16px] bg-fill-4 py-1 pl-3 pr-1">
            <Icon name={chip.icon} size={16} color="accent-text" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-footnote font-medium text-accent-text">
                {chip.title}
              </Text>
              <Text numberOfLines={1} className="text-footnote text-label-2">
                {chip.text}
              </Text>
            </View>
            <IconButton icon="x" label={chip.label} size="sm" variant="plain" onPress={chip.close} />
          </View>
        ) : null}
        <View className="flex-row items-end gap-1.5">
          <TextInput
            ref={field}
            multiline
            value={text}
            selection={selection}
            placeholder={placeholder}
            placeholderTextColor={muted}
            cursorColor={accent}
            selectionColor={accent}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            accessibilityLabel={editing ? 'Editar mensagem' : 'Escrever mensagem'}
            className="ui-text max-h-[148px] min-h-11 flex-1 py-2.5 pl-3 pr-1 text-body"
            style={{ color: label, includeFontPadding: false, textAlignVertical: 'center' }}
            onChangeText={(value) => {
              setText(value);
              setSelection(undefined);
            }}
            onSelectionChange={(event) => {
              const position = event.nativeEvent.selection.start;
              setCaret(position);
              if (dismissed !== null && mentionQueryAt(text, position)?.start !== dismissed) setDismissed(null);
            }}
          />
          <IconButton icon="triangle-alert" label={spoilerLabels.toggle} variant={spoiler ? 'tinted' : 'plain'} onPress={() => setSpoiler((value) => !value)} />
          <IconButton icon={editing ? 'check' : 'arrow-up'} label={editing ? 'Salvar edição' : 'Enviar mensagem'} variant="filled" disabled={!trimmed || busy} onPress={() => void submit()} />
        </View>
        {spoiler ? (
          <View className="min-h-11 flex-row items-center gap-2 px-3 pb-1">
            <Text className="shrink-0 text-footnote font-semibold text-accent-text">{spoilerLabels.toggle}</Text>
            <TextInput
              value={spoilerHint}
              maxLength={SPOILER_HINT_MAX_LENGTH}
              placeholder={spoilerLabels.hintPlaceholder}
              placeholderTextColor={muted}
              cursorColor={accent}
              accessibilityLabel="Aviso de spoiler"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              onChangeText={setSpoilerHint}
              className="ui-text min-w-0 flex-1 py-1 text-footnote"
              style={{ color: label, includeFontPadding: false }}
            />
          </View>
        ) : null}
        {text.length > MESSAGE_MAX_LENGTH - 400 ? (
          <Text className={`px-3 pb-1 text-caption tabular ${tooLong ? 'text-sys-red' : 'text-label-2'}`}>
            {text.length.toLocaleString('pt-BR')} de {MESSAGE_MAX_LENGTH.toLocaleString('pt-BR')} caracteres
          </Text>
        ) : null}
      </View>
    </View>
  );
}
