import { useEffect, useRef, useState, type Ref } from 'react';
import { TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import { Image } from 'expo-image';
import { NOTE_BODY_COUNTER_FROM, NOTE_BODY_MAX_LENGTH, notesJournalLabels } from '@clube-do-jogo/domain';
import { useTyping } from '@/shell/insets';
import { useColor } from '@/theme';
import { Icon, MAX_FONT_SCALE, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Glass } from '@/ui/glass';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const FOLD_DELAY_MS = 350;

export interface NoteComposerProps {
  inputRef: Ref<TextInputInstance>;
  body: string;
  imageDataUrl?: string;
  scenePreview?: string;
  preparing: boolean;
  imageError: string;
  editing: boolean;
  disabled: boolean;
  onChangeBody(body: string): void;
  onPickImage(): void;
  onRemoveImage(): void;
  onCancelEdit(): void;
  onSubmit(): void;
}

export function NoteComposer({
  inputRef,
  body,
  imageDataUrl,
  scenePreview,
  preparing,
  imageError,
  editing,
  disabled,
  onChangeBody,
  onPickImage,
  onRemoveImage,
  onCancelEdit,
  onSubmit,
}: NoteComposerProps) {
  const { bottom } = useSafeAreaInsets();
  const typing = useTyping();
  const { height } = useWindowDimensions();
  const placeholder = useColor('label-3');
  const accent = useColor('accent');
  const [focused, setFocused] = useState(false);
  const fold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(fold.current), []);

  const preview = imageDataUrl || (preparing ? scenePreview : undefined);
  const canSave = Boolean(body.trim() || imageDataUrl) && !preparing && !disabled;
  const open = focused || Boolean(body || imageDataUrl || preparing || imageError || editing);
  const attachLabel = imageDataUrl ? notesJournalLabels.replaceImage : notesJournalLabels.attachImage;
  const attach = <IconButton icon="image-plus" label={attachLabel} variant="plain" disabled={disabled || preparing} onPress={onPickImage} />;

  return (
    <View className="px-3 pt-2" style={{ paddingBottom: typing ? 8 : bottom + 8 }}>
      <Glass radius={22} className="p-1.5">
        {editing ? (
          <View className="mb-1.5 min-h-11 flex-row items-center gap-2.5 rounded-control bg-fill-4 py-1 pl-3 pr-1">
            <Icon name="pencil" size={16} color="accent-text" />
            <Text numberOfLines={1} className="min-w-0 flex-1 text-footnote font-medium text-accent-text">
              {notesJournalLabels.editingBanner}
            </Text>
            <IconButton icon="x" label={notesJournalLabels.cancelEdit} size="sm" variant="plain" onPress={onCancelEdit} />
          </View>
        ) : null}
        {preview || preparing || imageError ? (
          <View className="flex-row items-center gap-3 px-1.5 pb-1.5 pt-2">
            {preview ? (
              <View className="shrink-0">
                <Image
                  source={{ uri: preview }}
                  accessibilityLabel={imageDataUrl ? notesJournalLabels.attachedImage : notesJournalLabels.sceneImage}
                  contentFit="cover"
                  style={{ height: 64, width: 96, borderRadius: 10, opacity: imageDataUrl ? 1 : 0.7 }}
                />
                {imageDataUrl ? (
                  <Press label={notesJournalLabels.removeImage} onPress={onRemoveImage} hitSlop={8} className="absolute -right-2 -top-2 size-6 items-center justify-center rounded-full bg-raised">
                    <Icon name="x" size={14} />
                  </Press>
                ) : null}
              </View>
            ) : null}
            {preparing ? <Text className="text-caption font-medium text-label-2">{notesJournalLabels.preparingImage}</Text> : null}
            {imageError ? <Text className="min-w-0 flex-1 text-caption font-medium text-sys-red">{imageError}</Text> : null}
          </View>
        ) : null}
        <View className="flex-row items-end gap-1.5">
          {open ? null : attach}
          <TextInput
            ref={inputRef}
            value={body}
            editable={!disabled}
            multiline
            maxLength={NOTE_BODY_MAX_LENGTH}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            placeholder={preview ? notesJournalLabels.placeholderScene : notesJournalLabels.placeholder}
            placeholderTextColor={placeholder}
            cursorColor={accent}
            selectionColor={accent}
            accessibilityLabel={editing ? notesJournalLabels.editNote : notesJournalLabels.newNote}
            textAlignVertical="top"
            onChangeText={onChangeBody}
            onFocus={() => {
              clearTimeout(fold.current);
              setFocused(true);
            }}
            onBlur={() => {
              clearTimeout(fold.current);
              fold.current = setTimeout(() => setFocused(false), FOLD_DELAY_MS);
            }}
            className={`ui-text min-w-0 flex-1 py-2.5 text-body text-label ${open ? 'px-2.5' : 'px-1'}`}
            style={{ includeFontPadding: false, minHeight: open ? 84 : 44, maxHeight: Math.max(148, height * 0.34) }}
          />
        </View>
        {open ? (
          <View className="flex-row items-center gap-2 pt-0.5">
            {attach}
            <Text numberOfLines={1} className={`min-w-0 flex-1 text-right text-caption ${body.length >= NOTE_BODY_MAX_LENGTH ? 'text-sys-red' : 'text-label-2'}`}>
              {body.length >= NOTE_BODY_COUNTER_FROM ? notesJournalLabels.counter(body.length, NOTE_BODY_MAX_LENGTH) : ''}
            </Text>
            <Button title={editing ? notesJournalLabels.save : notesJournalLabels.add} disabled={!canSave} onPress={onSubmit} />
          </View>
        ) : null}
      </Glass>
    </View>
  );
}
