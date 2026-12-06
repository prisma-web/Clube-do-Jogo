import { useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View, useWindowDimensions, type LayoutChangeEvent, type ViewInstance } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaFrame } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Button, ButtonPair } from '@/components/Button';
import { useKeepFormAboveKeyboard } from '@/components/Screen';
import { keyboardOverlap } from '@/hooks/keyboard-core';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ImageGalleryModal } from '@/features/media/ImageGalleryModal';
import { useAppInternal } from '@/state/app-provider';
import { summarizeNotesSync, type NotesSyncSummary } from '@/state/notes-offline-cache';
import { useNotesOfflineCache } from '@/state/use-notes-offline-cache';
import { createNativeNoteId, mergePendingIntoList, useDeleteNote, useNoteDraft, useNotes, useNotesPendingQueue, type NoteConflict } from '@/state/discussion-queries';
import { themedStyles, useThemeColors, radii, spacing, typography } from '@/theme';
import { formatDate, formatPartialDate, formatShortDate, formatTime, notesTimeline, todayISO, type GameLog, type LocalNote, type NoteSeparator } from '@clube-do-jogo/domain';
import { Stars } from '@/features/diary/Rating';
import { shouldShowDateSeparator } from './date-grouping';
import { planNoteImage, settleNoteImage } from './note-image';
import { useNoteImageEncoder } from './NoteImageEncoder';
import { imageSizeFromDataUrl, isNearEnd, noteImageGallery, noteThumbAspect, noteThumbSize, type ImageSize } from './note-thumb';

const LIST_HEIGHT_SHARE = 0.56;
const LIST_HEIGHT_CAP = 560;
const BUBBLE_WIDTH_SHARE = 0.85;
const PREVIEW_HEIGHT = 72;

export interface NoteCycleMarker {
  start: string;
  end: string | null;
  label: string;
}

type PrivateNotesProps = {
  gameId: string;
  snapshotMonth?: string;
  personal?: boolean;
  markers?: readonly NoteCycleMarker[];
  registros?: readonly GameLog[];
};

export function PrivateNotes(props: PrivateNotesProps) {
  const { sessionEpoch, selectedMonth } = useAppInternal();
  const scope = props.personal ? 'personal' : props.snapshotMonth || selectedMonth;
  return <NotesEditor key={`${sessionEpoch}:${props.gameId}:${scope}`} {...props} />;
}

function RegistroSeparator({ separator }: { separator: NoteSeparator }) {
  const styles = useStyles();
  return (
    <View style={styles.cycleMarker}>
      <View style={styles.cycleMarkerLine} />
      <Text style={styles.cycleMarkerText} numberOfLines={1}>{`${separator.label} · ${formatPartialDate(separator.date, todayISO())}`}</Text>
      <Stars rating={separator.rating} size={11} />
      <View style={styles.cycleMarkerLine} />
    </View>
  );
}

function markerAt(markers: readonly NoteCycleMarker[] | undefined, createdAt: string) {
  return markers?.find(marker => createdAt >= marker.start && (!marker.end || createdAt <= marker.end)) ?? null;
}

function NotesEditor({ gameId, snapshotMonth, personal, markers, registros }: PrivateNotesProps) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { isDemo, isHistorical, userId } = useAppInternal();
  const readOnly = Boolean(snapshotMonth) || (!personal && isHistorical);

  const notesQuery = useNotes(gameId, personal ? { snapshotMonth: null } : { snapshotMonth });
  const offline = useNotesOfflineCache(gameId, personal ? null : snapshotMonth || null, notesQuery);
  const deleteNote = useDeleteNote();
  const draftState = useNoteDraft(gameId);
  const pendingQueue = useNotesPendingQueue(gameId);
  const imageEncoder = useNoteImageEncoder();

  const [imageError, setImageError] = useState('');
  const [picking, setPicking] = useState(false);
  const [actionsTarget, setActionsTarget] = useState<LocalNote | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocalNote | null>(null);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const window = useWindowDimensions();
  const listRef = useAnimatedRef<Animated.ScrollView>();
  const followEnd = useRef(true);
  const atEnd = useSharedValue(true);
  const contentHeight = useSharedValue(0);
  const viewportBase = useSharedValue(0);
  const keyboardLift = useSharedValue(0);
  const composerRef = useRef<ViewInstance>(null);
  const keepComposerAboveKeyboard = useKeepFormAboveKeyboard(composerRef);
  const listMaxHeight = Math.min(window.height * LIST_HEIGHT_SHARE, LIST_HEIGHT_CAP);
  const bubbleMaxWidth = (window.width - spacing.lg * 2) * BUBBLE_WIDTH_SHARE - 2;

  const onListScroll = useAnimatedScrollHandler(event => {
    atEnd.set(isNearEnd(event.contentOffset.y, event.layoutMeasurement.height, event.contentSize.height));
  });

  function onListContentSize(_width: number, height: number) {
    const first = contentHeight.get() === 0;
    contentHeight.set(height);
    if (followEnd.current || atEnd.get()) listRef.current?.scrollToEnd({ animated: !first });
    followEnd.current = false;
  }

  function onListLayout(event: LayoutChangeEvent) {
    if (keyboardLift.get() === 0) viewportBase.set(event.nativeEvent.layout.height);
  }

  const fromCache = !notesQuery.data && Boolean(offline.cache);
  const confirmedNotes = notesQuery.data ?? offline.cache?.notes ?? [];
  const notes = mergePendingIntoList(confirmedNotes, pendingQueue.queue);
  const pendingIds = pendingQueue.queue;
  const syncSummary = summarizeNotesSync({
    confirmed: confirmedNotes,
    queue: pendingQueue.queue,
    conflicts: pendingQueue.conflicts,
    serverError: notesQuery.isError || (!notesQuery.data && notesQuery.fetchStatus === 'paused'),
    fromCache,
    fetching: notesQuery.isFetching,
  });

  function syncAgain() {
    void notesQuery.refetch();
    pendingQueue.retryAll();
  }

  const draft = draftState.draft;
  const editing = draft.target?.kind === 'edit' ? draft.target : null;
  const busy = draftState.loading || pendingQueue.loading;
  const conflictEntries = Array.from(pendingQueue.conflicts.entries());
  const rejectedEntries = Array.from(pendingQueue.queue.values()).filter(entry => entry.rejectedReason);

  function beginEdit(note: LocalNote) {
    setActionsTarget(null);
    draftState.setDraft({ target: { kind: 'edit', id: note.id, createdAt: note.createdAt, expectedUpdatedAt: note.updatedAt }, body: note.body, imageDataUrl: note.imageDataUrl, updatedAt: new Date().toISOString() });
  }

  function cancelEdit() {
    draftState.clearDraft();
  }

  function submit() {
    const text = draft.body.trim();
    if (!text && !draft.imageDataUrl) return;
    if (busy || !userId) return;
    if (editing) {
      pendingQueue.submitUpdate(
        { id: editing.id, userId, gameId, body: text, imageDataUrl: draft.imageDataUrl, createdAt: editing.createdAt, updatedAt: new Date().toISOString() },
        editing.expectedUpdatedAt,
      );
      Keyboard.dismiss();
      draftState.clearDraft();
      return;
    }
    followEnd.current = true;
    const target = draft.target || { kind: 'new' as const, id: createNativeNoteId(), createdAt: new Date().toISOString() };
    pendingQueue.submitCreate({ id: target.id, userId, gameId, body: text, imageDataUrl: draft.imageDataUrl, createdAt: target.createdAt, updatedAt: target.createdAt });
    Keyboard.dismiss();
    draftState.clearDraft();
  }

  function removeImage() {
    draftState.setDraft(current => ({ ...current, imageDataUrl: undefined, updatedAt: new Date().toISOString() }));
  }

  async function pickImage() {
    Keyboard.dismiss();
    setImageError('');
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;
      const planned = planNoteImage(result.assets[0]);
      const plan = planned.kind === 'encode' ? settleNoteImage(planned, await imageEncoder.encode(planned.source)) : planned;
      if (plan.kind === 'error') {
        setImageError(plan.message);
        return;
      }
      const dataUrl = plan.dataUrl;
      draftState.setDraft(current => ({ ...current, imageDataUrl: dataUrl, updatedAt: new Date().toISOString() }));
    } catch {
      setImageError('Não foi possível abrir as fotos. Tente novamente.');
    } finally {
      setPicking(false);
    }
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    deleteNote.mutate({ gameId, noteId: deleteTarget.id, expectedUpdatedAt: deleteTarget.updatedAt }, {
      onSuccess: () => {
        if (editing?.id === deleteTarget.id) cancelEdit();
        setDeleteTarget(null);
      },
    });
  }

  const noteImages = noteImageGallery(notes);
  const previousNotes = new Map(notes.map((note, index) => [note.id, notes[index - 1]]));

  if (!notesQuery.data && !offline.cache && (notesQuery.isLoading || offline.loading)) {
    return <LoadingState label="Carregando anotações…" />;
  }
  if (notesQuery.isError && !offline.cache) {
    return <ErrorState message={notesQuery.error.message} onRetry={syncAgain} />;
  }

  return (
    <View style={[styles.container, personal && styles.listFill]}>
      {!readOnly && !isDemo && !personal ? (
        <View style={styles.syncNotice}>
          <Ionicons name="information-circle-outline" size={14} color={colors.zinc400} />
          <Text style={styles.syncNoticeText}>
            Anotações escritas sem conexão ficam guardadas neste aparelho e são enviadas automaticamente assim que a conexão voltar ou o app for reaberto.
          </Text>
        </View>
      ) : null}

      {!readOnly && !isDemo ? (
        <SyncStatusBar
          summary={syncSummary}
          cachedAt={fromCache ? offline.cache?.savedAt : undefined}
          syncing={notesQuery.isFetching}
          onRetry={syncAgain}
        />
      ) : null}

      {!readOnly && conflictEntries.length > 0 ? (
        <View style={styles.conflictPanel} testID="notes-conflicts">
          <Text style={styles.conflictHeading}>
            {conflictEntries.length} {conflictEntries.length === 1 ? 'anotação precisa' : 'anotações precisam'} de revisão
          </Text>
          {conflictEntries.map(([noteId, conflict]) => (
            <ConflictCard
              key={noteId}
              conflict={conflict}
              disabled={busy}
              onUseLocal={() => pendingQueue.resolveUseLocal(noteId)}
              onUseRemote={() => pendingQueue.resolveUseRemote(noteId)}
              onEditRemote={conflict.kind === 'changed' ? () => { pendingQueue.resolveUseRemote(noteId); beginEdit(conflict.remote); } : undefined}
              onAcceptDeletion={() => pendingQueue.resolveAcceptDeletion(noteId)}
              onKeepAsNew={() => pendingQueue.resolveKeepAsNew(noteId)}
            />
          ))}
        </View>
      ) : null}

      {notes.length === 0 ? (
        <View style={personal ? styles.listFill : undefined}>
        <EmptyState
          icon="create-outline"
          title={snapshotMonth ? 'Nenhuma anotação neste ciclo' : personal ? 'Nenhuma anotação ainda' : 'Guarde ideias para a reunião'}
          description={snapshotMonth ? 'Não havia anotações registradas quando o ciclo foi encerrado.' : 'Registre detalhes, teorias e momentos do jogo conforme avança.'}
        />
        </View>
      ) : (
        <Animated.ScrollView
          ref={listRef}
          style={personal ? styles.listFill : { maxHeight: listMaxHeight }}
          contentContainerStyle={styles.listContent}
          nestedScrollEnabled
          onScroll={onListScroll}
          scrollEventThrottle={32}
          onContentSizeChange={onListContentSize}
          onLayout={onListLayout}
        >
          {notesTimeline(notes, registros ?? []).map(item => {
            if (item.kind === 'separator') return <RegistroSeparator key={item.id} separator={item} />;
            const { note } = item;
            const previous = previousNotes.get(note.id);
            const marker = markerAt(markers, note.createdAt);
            const showMarker = Boolean(marker) && marker !== markerAt(markers, previous?.createdAt ?? '');
            return (
            <View key={note.id}>
              {showMarker ? (
                <View style={styles.cycleMarker} accessibilityRole="header">
                  <View style={styles.cycleMarkerLine} />
                  <Text style={styles.cycleMarkerText} numberOfLines={1}>{marker!.label}</Text>
                  <View style={styles.cycleMarkerLine} />
                </View>
              ) : null}
              {shouldShowDateSeparator(previous?.createdAt, note.createdAt) ? (
                <View style={styles.dateSeparator}>
                  <Text style={styles.dateSeparatorText}>{formatDate(note.createdAt)}</Text>
                </View>
              ) : null}
              <View style={styles.bubbleRow}>
                <View style={[styles.bubble, pendingIds.has(note.id) && styles.bubblePending]}>
                  {!readOnly && !pendingIds.has(note.id) ? (
                    <Pressable
                      onPress={() => setActionsTarget(note)}
                      accessibilityRole="button"
                      accessibilityLabel={`Opções da anotação de ${formatShortDate(note.createdAt)}`}
                      hitSlop={8}
                      style={[styles.bubbleMenu, note.imageDataUrl && styles.bubbleMenuOverImage]}
                      testID={`note-menu-${note.id}`}
                    >
                      <Ionicons name="chevron-down" size={14} color={note.imageDataUrl ? colors.white : colors.zinc400} />
                    </Pressable>
                  ) : null}
                  {note.imageDataUrl ? (
                    <NoteThumb
                      uri={note.imageDataUrl}
                      maxWidth={bubbleMaxWidth}
                      onPress={() => setGalleryIndex(Math.max(0, noteImages.indexOf(note.id)))}
                    />
                  ) : null}
                  <Pressable
                    onLongPress={() => { if (!readOnly && !pendingIds.has(note.id)) setActionsTarget(note); }}
                    accessibilityRole={readOnly ? undefined : 'button'}
                    accessibilityLabel={readOnly ? undefined : `${note.body || "Anotação com imagem"}. Opções da anotação de ${formatShortDate(note.createdAt)}`}
                    testID={`note-row-${note.id}`}
                  >
                    {note.body ? <Text style={[styles.bubbleText, !readOnly && styles.bubbleTextWithMenu]}>{note.body}</Text> : null}
                    <View style={styles.bubbleFooter}>
                      {pendingIds.get(note.id)?.rejectedReason ? <Text style={[styles.bubbleMeta, styles.bubbleMetaError]}>não enviada · </Text>
                        : pendingIds.has(note.id) ? <Text style={styles.bubbleMeta}>enviando… · </Text>
                        : note.updatedAt !== note.createdAt ? <Text style={styles.bubbleMeta}>editada · </Text> : null}
                      <Text style={styles.bubbleMeta}>{formatTime(note.createdAt)}</Text>
                    </View>
                  </Pressable>
                </View>
              </View>
            </View>
            );
          })}
        </Animated.ScrollView>
      )}

      {!readOnly ? (
        <View ref={composerRef} style={styles.composerCard}>
          {editing ? (
            <View style={styles.editingBanner}>
              <Text style={styles.editingBannerText}>Editando anotação</Text>
              <Pressable onPress={cancelEdit} accessibilityRole="button" accessibilityLabel="Cancelar edição" hitSlop={8}>
                <Ionicons name="close" size={16} color={colors.violet300} />
              </Pressable>
            </View>
          ) : null}
          {imageError ? <Text style={styles.formError}>{imageError}</Text> : null}
          {draftState.error ? <Text style={styles.formError}>{draftState.error.message}</Text> : null}
          {pendingQueue.corruptionError ? <Text style={styles.formError}>{pendingQueue.corruptionError.message}</Text> : null}
          {draft.imageDataUrl ? (
            <View style={styles.previewRow}>
              <Image
                source={{ uri: draft.imageDataUrl }}
                style={[styles.previewImage, { width: PREVIEW_HEIGHT * noteThumbAspect(imageSizeFromDataUrl(draft.imageDataUrl)) }]}
                contentFit="cover"
              />
              <Pressable onPress={removeImage} accessibilityRole="button" accessibilityLabel="Remover imagem" style={styles.previewRemove}>
                <Ionicons name="close" size={13} color={colors.black} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.composerRow}>
            <Pressable
              onPress={() => void pickImage()}
              disabled={picking || busy}
              accessibilityRole="button"
              accessibilityLabel={picking ? 'Preparando imagem' : 'Anexar imagem'}
              accessibilityState={{ busy: picking, disabled: picking || busy }}
              style={styles.imageButton}
            >
              <Ionicons name="image-outline" size={18} color={colors.zinc400} />
            </Pressable>
            <TextInput
              editable={!busy}
              value={draft.body}
              onChangeText={text => draftState.setDraft(current => ({ ...current, body: text, updatedAt: new Date().toISOString() }))}
              placeholder="Anote uma ideia…"
              placeholderTextColor={colors.zinc600}
              multiline
              style={styles.composerInput}
              {...keepComposerAboveKeyboard}
              testID="private-notes-input"
              accessibilityLabel="Escrever anotação"
            />
            <Pressable
              onPress={submit}
              disabled={(!draft.body.trim() && !draft.imageDataUrl) || busy}
              accessibilityRole="button"
              accessibilityLabel="Salvar anotação"
              style={[styles.sendButton, !draft.body.trim() && !draft.imageDataUrl ? styles.sendButtonDisabled : styles.sendButtonReady]}
            >
              <Ionicons name="send" size={16} color={colors.primaryOn} />
            </Pressable>
          </View>
          {rejectedEntries.map(entry => (
            <View key={entry.note.id} style={styles.actionsBody}>
              <Text style={styles.formError}>{`Anotação não enviada: ${entry.rejectedReason}`}</Text>
              {entry.note.body ? <Text style={styles.bubbleText} numberOfLines={3}>{entry.note.body}</Text> : null}
              {entry.note.body.trim() ? (
                <ButtonPair
                  negative={{ label: 'Descartar', variant: 'danger', onPress: () => pendingQueue.discardPending(entry.note.id) }}
                  positive={{ label: 'Enviar sem a imagem', onPress: () => pendingQueue.retryWithoutImage(entry.note.id) }}
                />
              ) : (
                <Button label="Descartar" variant="danger" onPress={() => pendingQueue.discardPending(entry.note.id)} />
              )}
            </View>
          ))}
        </View>
      ) : null}

      {!readOnly && personal ? (
        <KeyboardSpacer lift={keyboardLift} listRef={listRef} atEnd={atEnd} contentHeight={contentHeight} viewportBase={viewportBase} />
      ) : null}

      <Sheet visible={Boolean(actionsTarget)} title="Anotação" onClose={() => setActionsTarget(null)}>
        <SheetScrollView contentContainerStyle={styles.actionsBody}>
          <ButtonPair
            negative={{
              label: 'Excluir',
              variant: 'danger',
              onPress: () => {
                setDeleteTarget(actionsTarget);
                setActionsTarget(null);
              },
            }}
            positive={{ label: 'Editar', variant: 'secondary', onPress: () => actionsTarget && beginEdit(actionsTarget) }}
          />
        </SheetScrollView>
      </Sheet>

      <Sheet visible={Boolean(deleteTarget)} title="Apagar anotação?" onClose={() => setDeleteTarget(null)}>
        <SheetScrollView contentContainerStyle={styles.actionsBody}>
          <Text style={styles.deleteText}>Esta ação não pode ser desfeita.</Text>
          {deleteNote.isError ? <Text style={styles.formError}>{deleteNote.error?.message}</Text> : null}
          <ButtonPair
            negative={{ label: 'Cancelar', onPress: () => setDeleteTarget(null) }}
            positive={{ label: 'Apagar', variant: 'danger', loading: deleteNote.isPending, onPress: confirmDelete }}
          />
        </SheetScrollView>
      </Sheet>

      {imageEncoder.encoder}

      {galleryIndex !== null ? <ImageGalleryModal
        visible={galleryIndex !== null}
        title="Anotações"
        images={noteImages.urls}
        activeIndex={galleryIndex ?? 0}
        onActiveIndexChange={setGalleryIndex}
        onClose={() => setGalleryIndex(null)}
      /> : null}
    </View>
  );
}

function KeyboardSpacer({ lift, listRef, atEnd, contentHeight, viewportBase }: {
  lift: SharedValue<number>;
  listRef: AnimatedRef<Animated.ScrollView>;
  atEnd: SharedValue<boolean>;
  contentHeight: SharedValue<number>;
  viewportBase: SharedValue<number>;
}) {
  const keyboard = useKeyboardHeight();
  const frame = useSafeAreaFrame();
  const windowHeight = frame.y + frame.height;
  const spacerRef = useRef<ViewInstance>(null);
  const viewBottom = useSharedValue(-1);
  useAnimatedReaction(
    () => (viewBottom.get() < 0 ? 0 : keyboardOverlap(keyboard.height.get(), windowHeight, viewBottom.get())),
    (next, previous) => {
      if (next === previous) return;
      lift.set(next);
      if (atEnd.get() && viewportBase.get() > 0) {
        scrollTo(listRef, 0, Math.max(0, contentHeight.get() - (viewportBase.get() - next)), false);
      }
    },
  );
  const style = useAnimatedStyle(() => ({ height: lift.get() }));
  const styles = useStyles();
  return (
    <Animated.View
      ref={spacerRef}
      style={[styles.keyboardSpacer, style]}
      pointerEvents="none"
      onLayout={() => spacerRef.current?.measureInWindow((_x, y, _width, height) => viewBottom.set(y + height))}
    />
  );
}

function NoteThumb({ uri, maxWidth, onPress }: { uri: string; maxWidth: number; onPress: () => void }) {
  const styles = useStyles();
  const header = useMemo(() => imageSizeFromDataUrl(uri), [uri]);
  const [loaded, setLoaded] = useState<{ uri: string; size: ImageSize } | null>(null);
  const size = loaded?.uri === uri ? loaded.size : header;
  const box = noteThumbSize(size, maxWidth);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Abrir imagem da anotação" style={styles.bubbleImageWrap}>
      <Image
        source={{ uri }}
        style={[styles.bubbleImage, box]}
        contentFit="cover"
        onLoad={event => {
          const next = { width: event.source.width, height: event.source.height };
          if (Math.abs(noteThumbAspect(next) - noteThumbAspect(size)) > 0.02) setLoaded({ uri, size: next });
        }}
      />
    </Pressable>
  );
}

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function SyncStatusBar({ summary, cachedAt, syncing, onRetry }: {
  summary: NotesSyncSummary;
  cachedAt?: string;
  syncing: boolean;
  onRetry(): void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const tone = summary.state === 'conflict' || summary.state === 'pending' || summary.state === 'offline'
    ? colors.amber300
    : summary.state === 'error' ? colors.red300 : colors.emerald400;
  const icon = summary.state === 'synced' ? 'cloud-done-outline'
    : summary.state === 'syncing' ? 'sync-outline'
      : summary.state === 'offline' ? 'cloud-offline-outline'
        : summary.state === 'conflict' ? 'git-compare-outline'
          : summary.state === 'error' ? 'alert-circle-outline' : 'cloud-upload-outline';
  const headline = summary.state === 'synced' ? 'Tudo sincronizado'
    : summary.state === 'syncing' ? 'Sincronizando…'
      : summary.state === 'offline' ? 'Sem conexão com o servidor'
        : summary.state === 'conflict' ? plural(summary.conflicts, 'conflito', 'conflitos')
          : summary.state === 'error' ? 'Falha ao sincronizar' : 'Envio pendente';
  return (
    <View style={styles.statusBar} accessibilityRole="summary" testID="notes-sync-status" accessibilityLabel={`Sincronização: ${headline}`}>
      <View style={styles.statusHeadline}>
        <Ionicons name={icon} size={14} color={tone} />
        <Text style={[styles.statusHeadlineText, { color: tone }]}>{headline}</Text>
      </View>
      <View style={styles.statusDetails}>
        <Text style={styles.statusMeta}>{plural(summary.synced, 'sincronizada', 'sincronizadas')}</Text>
        {summary.pending > 0 ? <Text style={[styles.statusMeta, styles.statusWarn]}>{plural(summary.pending, 'pendente', 'pendentes')}</Text> : null}
        {summary.conflicts > 0 ? <Text style={[styles.statusMeta, styles.statusWarn]}>{plural(summary.conflicts, 'conflito', 'conflitos')}</Text> : null}
        {summary.failed > 0 ? <Text style={[styles.statusMeta, styles.statusError]}>{plural(summary.failed, 'falha no envio', 'falhas no envio')}</Text> : null}
        {cachedAt ? <Text style={styles.statusMeta}>cópia de {formatShortDate(cachedAt)} · {formatTime(cachedAt)}</Text> : null}
        {summary.canRetry ? (
          <Pressable
            onPress={onRetry}
            disabled={syncing}
            accessibilityRole="button"
            accessibilityLabel="Sincronizar novamente"
            accessibilityState={{ disabled: syncing }}
            style={[styles.statusRetry, syncing && styles.statusRetryDisabled]}
            testID="notes-sync-retry"
          >
            <Text style={styles.statusRetryLabel}>{syncing ? 'Sincronizando…' : 'Sincronizar novamente'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function ConflictVersion({ label, note, emptyLabel }: { label: string; note: LocalNote | null; emptyLabel: string }) {
  const styles = useStyles();
  return (
    <View style={styles.conflictVersion}>
      <Text style={styles.conflictVersionLabel}>{label}</Text>
      {note ? (
        <>
          {note.imageDataUrl ? (
            <Image
              source={{ uri: note.imageDataUrl }}
              style={styles.conflictImage}
              contentFit="cover"
              accessibilityLabel={`Imagem da ${label.toLowerCase()}`}
            />
          ) : null}
          <Text style={styles.conflictBody} numberOfLines={8}>{note.body || '(sem texto)'}</Text>
          <Text style={styles.conflictTime}>{formatDate(note.updatedAt)} · {formatTime(note.updatedAt)}</Text>
        </>
      ) : (
        <Text style={styles.conflictBodyMuted}>{emptyLabel}</Text>
      )}
    </View>
  );
}

function ConflictCard({ conflict, disabled, onUseLocal, onUseRemote, onEditRemote, onAcceptDeletion, onKeepAsNew }: {
  conflict: NoteConflict;
  disabled: boolean;
  onUseLocal(): void;
  onUseRemote(): void;
  onEditRemote?: () => void;
  onAcceptDeletion(): void;
  onKeepAsNew(): void;
}) {
  const styles = useStyles();
  const changed = conflict.kind === 'changed';
  return (
    <View style={styles.conflictCard} testID={`note-conflict-${conflict.local.id}`}>
      <Text style={styles.conflictTitle}>
        {changed ? 'Esta anotação mudou em outro aparelho.' : 'Esta anotação foi removida em outro aparelho.'}
      </Text>
      <View style={styles.conflictColumns}>
        <ConflictVersion label="Sua versão" note={conflict.local} emptyLabel="(sem texto)" />
        <ConflictVersion label="Versão do servidor" note={changed ? conflict.remote : null} emptyLabel="Removida no servidor." />
      </View>
      <View style={styles.conflictActions}>
        {changed ? (
          <>
            <Button label="Usar minha versão" onPress={onUseLocal} disabled={disabled} accessibilityLabel="Usar minha versão e sobrescrever a do servidor" />
            <Button label="Usar versão do servidor" variant="secondary" onPress={onUseRemote} disabled={disabled} accessibilityLabel="Usar versão do servidor e descartar a minha" />
            {onEditRemote ? <Button label="Editar versão do servidor" variant="secondary" onPress={onEditRemote} disabled={disabled} /> : null}
          </>
        ) : (
          <ButtonPair
            negative={{ label: 'Aceitar exclusão', variant: 'danger', onPress: onAcceptDeletion, disabled, accessibilityLabel: 'Aceitar exclusão e descartar minha versão' }}
            positive={{ label: 'Restaurar a minha', onPress: onUseLocal, disabled, accessibilityLabel: 'Restaurar minha versão' }}
          />
        )}
        <Button label="Manter como nova anotação" variant="ghost" onPress={onKeepAsNew} disabled={disabled} />
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  container: { gap: spacing.md },
  keyboardSpacer: { marginTop: -spacing.md },
  syncNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSofter,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.sm,
  },
  syncNoticeText: { flex: 1, ...typography.small, color: colors.zinc500, lineHeight: 16 },
  listFill: { flex: 1 },
  cycleMarker: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.sm },
  cycleMarkerLine: { flex: 1, height: 1, backgroundColor: colors.hairline },
  cycleMarkerText: { fontSize: 11, fontWeight: '800', color: colors.amber300, flexShrink: 1 },
  listContent: { gap: spacing.sm },
  dateSeparator: { alignItems: 'center', marginVertical: spacing.sm },
  dateSeparatorText: {
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: '700',
    color: colors.zinc500,
  },
  bubbleRow: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '85%',
    minWidth: 96,
    borderRadius: radii.xl,
    borderBottomRightRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.bubble,
    overflow: 'hidden',
  },
  bubblePending: { opacity: 0.6 },
  bubbleImageWrap: { alignSelf: 'center' },
  bubbleImage: { backgroundColor: colors.zinc900 },
  bubbleText: { ...typography.body, color: colors.foreground, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  bubbleTextWithMenu: { paddingRight: spacing.xl + spacing.sm },
  bubbleMenu: {
    position: 'absolute',
    top: 6,
    right: 6,
    zIndex: 2,
    width: 26,
    height: 26,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleMenuOverImage: { backgroundColor: 'rgba(9,9,11,0.45)' },
  statusBar: {
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.sm,
  },
  statusHeadline: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statusHeadlineText: { fontSize: 12, fontWeight: '800' },
  statusDetails: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  statusMeta: { fontSize: 10, fontWeight: '700', color: colors.zinc500 },
  statusWarn: { color: colors.amber300 },
  statusError: { color: colors.red300 },
  statusRetry: { borderRadius: radii.full, backgroundColor: colors.surfaceSoft, paddingHorizontal: spacing.sm, paddingVertical: 5, minHeight: 28, justifyContent: 'center' },
  statusRetryDisabled: { opacity: 0.5 },
  statusRetryLabel: { fontSize: 11, fontWeight: '800', color: colors.zinc300 },
  conflictPanel: {
    gap: spacing.sm,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.25)',
    backgroundColor: 'rgba(245,158,11,0.06)',
    padding: spacing.md,
  },
  conflictHeading: { fontSize: 12, fontWeight: '800', color: colors.amber300 },
  conflictCard: { gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', backgroundColor: colors.surfaceDeep, padding: spacing.sm },
  conflictTitle: { ...typography.small, color: colors.zinc300, fontWeight: '700' },
  conflictColumns: { flexDirection: 'row', gap: spacing.sm },
  conflictVersion: { flex: 1, gap: 4, borderRadius: radii.md, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.sm },
  conflictVersionLabel: { fontSize: 11, fontWeight: '800', color: colors.zinc500 },
  conflictImage: { width: '100%', height: 80, borderRadius: radii.md, backgroundColor: colors.zinc900 },
  conflictBody: { fontSize: 12, lineHeight: 16, color: colors.zinc300 },
  conflictBodyMuted: { fontSize: 12, color: colors.zinc500 },
  conflictTime: { fontSize: 11, color: colors.zinc500 },
  conflictActions: { gap: spacing.xs },
  bubbleFooter: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  bubbleMeta: { fontSize: 11, color: colors.zinc400, fontWeight: '600' },
  bubbleMetaError: { color: colors.red300 },
  composerCard: {
    gap: spacing.sm,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.md,
  },
  editingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.md,
    backgroundColor: 'rgba(139,92,246,0.12)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  editingBannerText: { fontSize: 11, fontWeight: '700', color: colors.violet300 },
  formError: { ...typography.small, color: colors.red300 },
  previewRow: { alignSelf: 'flex-start' },
  previewImage: { height: PREVIEW_HEIGHT, borderRadius: radii.lg, backgroundColor: colors.zinc900 },
  previewRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: radii.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  imageButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceDeep },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 96,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.body,
    color: colors.foreground,
  },
  sendButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  sendButtonReady: { backgroundColor: colors.violet600 },
  sendButtonDisabled: { backgroundColor: colors.zinc800 },
  actionsBody: { padding: spacing.lg, gap: spacing.sm },
  deleteText: { ...typography.body, color: colors.zinc400 },
}));
