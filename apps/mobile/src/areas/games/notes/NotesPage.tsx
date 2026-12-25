import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type TextInputInstance, type ViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { onlineManager } from '@tanstack/react-query';
import { useCyclePeriods, useGame, useGameRegistros } from '@clube-do-jogo/client';
import {
  buildTimeline,
  formatLocalClock,
  formatPartialDate,
  gameHref,
  hasNoteImage,
  NOTE_BODY_MAX_LENGTH,
  NOTE_DELETE_UNDO_MS,
  NOTE_THUMB_FALLBACK_RATIO,
  noteImageCaption,
  noteImages,
  noteImageSource,
  notesJournalLabels,
  noteThumbRatio,
  todayISO,
  withSceneReference,
  type LocalNote,
  type NoteSeparator,
  type TimelineSegment,
} from '@clube-do-jogo/domain';
import { formatDayHeading } from '@clube-do-jogo/domain/when';
import { useAppInternal } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { summarizeNotesSync } from '@/state/notes-offline-cache';
import { useNotesOfflineCache } from '@/state/use-notes-offline-cache';
import { useRadius } from '@/theme';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { Stars } from '@/ui/rating';
import { TopBar } from '@/ui/screen';
import { clearNoteStart, peekNoteStart, showNoteGallery, takeNoteFocus } from '../note-start';
import { imagesPath } from '../paths';
import { NoteComposer } from './NoteComposer';
import { pickImage as pickPhoto } from '@/components/image-upload';
import { prepareNoteImage, prepareNoteImageFromUrl } from './note-image';
import { NotesSyncPanel, type NotesSyncActions } from './NotesSyncPanel';
import {
  createNativeNoteId,
  mergePendingIntoList,
  notesQueryKey,
  useDeleteNote,
  useNoteDraft,
  useNotes,
  useMobileNoteImageUrls,
  useNotesPendingQueue,
} from './notes-sync';

const NEAR_END = 140;
const HIGHLIGHT_MS = 1600;
const DOUBLE_TAP_MS = 600;
const NO_NOTES: LocalNote[] = [];
const thumbRatios = new Map<string, number>();

type MenuFor = (note: LocalNote) => { onEdit: () => void; onDelete: () => void } | null;

export function NotesPage({ gameId, focusId }: { gameId: string; focusId?: string }) {
  const { sessionEpoch, userId, isDemo } = useAppInternal();
  return <Journal key={`${sessionEpoch}:${userId}:${isDemo}:${gameId}`} gameId={gameId} focusId={focusId} />;
}

function NoteThumb({ note, src, onOpen }: { note: LocalNote; src: string; onOpen: () => void }) {
  const key = `${note.id}:${note.updatedAt}`;
  const [ratio, setRatio] = useState(() => thumbRatios.get(key) ?? NOTE_THUMB_FALLBACK_RATIO);
  const radius = Math.min(useRadius('card'), 14);
  return (
    <Press label={notesJournalLabels.openImage} onPress={onOpen} className="mt-3 h-44 max-w-full self-start overflow-hidden bg-fill-4" style={{ aspectRatio: ratio, borderRadius: radius }}>
      <Image
        source={{ uri: src }}
        contentFit="cover"
        style={{ width: '100%', height: '100%' }}
        onLoad={(event) => {
          if (thumbRatios.has(key)) return;
          const next = noteThumbRatio(event.source.width, event.source.height);
          thumbRatios.set(key, next);
          setRatio(next);
        }}
      />
    </Press>
  );
}

const subscribeOnline = (listener: () => void) => onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

function MissingNoteThumb() {
  const online = useSyncExternalStore(subscribeOnline, isOnline);
  const radius = Math.min(useRadius('card'), 14);
  return (
    <View
      accessibilityLabel={online ? notesJournalLabels.imageLoading : notesJournalLabels.imageOffline}
      className="mt-3 h-44 max-w-full items-center justify-center gap-1.5 self-start overflow-hidden bg-fill-4 px-4"
      style={{ aspectRatio: NOTE_THUMB_FALLBACK_RATIO, borderRadius: radius }}
    >
      <Icon name={online ? 'images' : 'cloud-off'} size={20} color="label-3" />
      {online ? null : <Text className="text-center text-footnote text-label-2">{notesJournalLabels.imageOffline}</Text>}
    </View>
  );
}

function NoteEntry({
  note,
  pending,
  rejected,
  editing,
  highlighted,
  actions,
  image,
  onOpenImage,
  register,
}: {
  note: LocalNote;
  pending: boolean;
  rejected: boolean;
  editing: boolean;
  highlighted: boolean;
  actions: ReturnType<MenuFor>;
  image: string | undefined;
  onOpenImage: (note: LocalNote) => void;
  register: (id: string, view: ViewInstance | null) => void;
}) {
  const radius = useRadius('card');
  const glow = useAnimatedStyle(() => ({ opacity: withTiming(highlighted ? 1 : 0, { duration: 700 }) }));
  const edited = note.updatedAt !== note.createdAt;
  const copy = note.body
    ? {
        title: notesJournalLabels.copy,
        icon: 'copy' as const,
        onPress: () => {
          void Clipboard.setStringAsync(note.body).then(() => toast({ message: notesJournalLabels.copied }));
        },
      }
    : null;
  const menu = actions
    ? [
        { title: notesJournalLabels.edit, icon: 'pencil' as const, onPress: actions.onEdit },
        copy,
        { title: notesJournalLabels.remove, icon: 'trash-2' as const, destructive: true, onPress: actions.onDelete },
      ]
    : copy
      ? [copy]
      : undefined;
  return (
    <View ref={(view) => register(note.id, view)} collapsable={false} accessibilityLabel={notesJournalLabels.entryTime(formatLocalClock(note.createdAt))}>
        <Card panel className="px-4 pb-4 pt-2.5">
          <Animated.View pointerEvents="none" className="absolute inset-0 bg-accent-soft" style={[{ borderRadius: radius }, glow]} />
          <View className="min-h-8 flex-row items-center gap-1.5">
            <Text className="text-footnote text-label-3" style={{ fontVariant: ['tabular-nums'] }}>
              {formatLocalClock(note.createdAt)}
            </Text>
            {edited ? <Text className="text-footnote text-label-3">· {notesJournalLabels.edited}</Text> : null}
            {rejected ? (
              <Text className="text-footnote text-sys-red">· {notesJournalLabels.rejected}</Text>
            ) : pending ? (
              <View className="flex-row items-center gap-1">
                <Text className="text-footnote text-sys-orange">·</Text>
                <Icon name="clock-3" size={14} color="sys-orange" />
                <Text className="text-footnote text-sys-orange">{notesJournalLabels.pending}</Text>
              </View>
            ) : null}
            {editing ? <Text className="text-footnote font-medium text-accent-text">· {notesJournalLabels.editing}</Text> : null}
            {actions && menu ? (
              <View className="-mr-2 ml-auto">
                <IconButton icon="ellipsis" label={notesJournalLabels.options} size="sm" variant="plain" menu={menu} menuOnTap />
              </View>
            ) : null}
          </View>
          {note.body ? (
            <Press feedback="none" menu={menu} label={note.body}>
              <Text className="mt-1 text-body leading-relaxed text-label">{note.body}</Text>
            </Press>
          ) : null}
          {image ? <NoteThumb key={note.updatedAt} note={note} src={image} onOpen={() => onOpenImage(note)} /> : hasNoteImage(note) ? <MissingNoteThumb /> : null}
          {editing ? <View pointerEvents="none" className="absolute inset-0 border-2 border-accent" style={{ borderRadius: radius }} /> : null}
        </Card>
    </View>
  );
}

function RegistroSeparator({ separator }: { separator: NoteSeparator }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-px min-w-4 flex-1 bg-separator" />
      <View className="shrink flex-row items-center gap-1.5">
        <Text className="shrink text-footnote text-label-2">
          <Text className="text-footnote font-semibold text-label">{separator.label}</Text> · {formatPartialDate(separator.date, todayISO())}
        </Text>
        <Stars rating={separator.rating} size="sm" />
      </View>
      <View className="h-px min-w-4 flex-1 bg-separator" />
    </View>
  );
}

function Timeline({
  segments,
  entry,
}: {
  segments: TimelineSegment<LocalNote>[];
  entry: (note: LocalNote) => React.ReactNode;
}) {
  return (
    <View accessibilityLabel={notesJournalLabels.timeline} className="gap-7">
      {segments.map((segment) => {
        const entries = segment.entries.map((item) =>
          item.kind === 'separator' ? (
            <RegistroSeparator key={item.id} separator={item} />
          ) : (
            <View key={item.key} className="gap-2.5">
              <Text accessibilityRole="header" className="px-1 text-footnote font-semibold text-label-2">
                {formatDayHeading(item.date)}
              </Text>
              {item.notes.map(entry)}
            </View>
          ),
        );
        return segment.label ? (
          <View key={segment.key} className="pl-3">
            <View className="absolute bottom-0 left-0 top-0 w-0.5 bg-accent" />
            <View className="mb-3 flex-row items-center gap-1.5">
              <Icon name="crown" size={16} color="accent-text" />
              <Text className="min-w-0 flex-1 text-footnote font-semibold text-accent-text">{segment.label}</Text>
            </View>
            <View className="gap-6">{entries}</View>
          </View>
        ) : (
          <View key={segment.key} className="gap-6">
            {entries}
          </View>
        );
      })}
    </View>
  );
}

function JournalHeader({ game, count }: { game?: { title: string; image_url?: string | null } | null; count?: number }) {
  return (
    <View className="flex-row items-center gap-4">
      {game ? (
        <Poster src={game.image_url} title={game.title} thumb width={56} />
      ) : (
        <View style={{ width: 56, height: 75 }}>
          <Skeleton className="h-full w-full rounded-[8px]" />
        </View>
      )}
      <View className="min-w-0 flex-1">
        <Text accessibilityRole="header" display className="text-title1 text-label">
          {notesJournalLabels.title}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-subhead text-label-2">
          {notesJournalLabels.subtitle(count)}
        </Text>
      </View>
    </View>
  );
}

function TimelineSkeleton() {
  return (
    <View accessibilityLabel={notesJournalLabels.loading} className="gap-2.5">
      <View style={{ height: 16, width: 112 }}>
        <Skeleton className="h-full w-full" />
      </View>
      {[112, 176, 96].map((height) => (
        <View key={height} style={{ height }}>
          <Skeleton className="h-full w-full rounded-card" />
        </View>
      ))}
    </View>
  );
}

function Journal({ gameId, focusId }: { gameId: string; focusId?: string }) {
  const context = useAppInternal();
  const { userId, isDemo, queryClient } = context;
  const game = useGame(gameId).data;
  const registros = useGameRegistros(gameId).data?.registros;
  const periods = useCyclePeriods(gameId, context.clubs);
  const notesQuery = useNotes(gameId);
  const offline = useNotesOfflineCache(gameId, null, notesQuery);
  const deleteNote = useDeleteNote();
  const draftState = useNoteDraft(gameId);
  const pendingQueue = useNotesPendingQueue(gameId);

  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [imageError, setImageError] = useState('');
  const [start] = useState(() => peekNoteStart(gameId));
  const [scene, setScene] = useState(start);
  const [preparing, setPreparing] = useState(Boolean(start));

  const fromCache = !notesQuery.data && Boolean(offline.cache);
  const confirmedNotes = notesQuery.data ?? offline.cache?.notes ?? NO_NOTES;
  const { queue, conflicts } = pendingQueue;
  const notes = useMemo(() => {
    const merged = mergePendingIntoList(confirmedNotes, queue);
    return hidden.size ? merged.filter((note) => !hidden.has(note.id)) : merged;
  }, [confirmedNotes, hidden, queue]);
  const segments = useMemo(() => buildTimeline(notes, periods, registros), [notes, periods, registros]);
  const imageUrls = useMobileNoteImageUrls(notes);
  const gallery = useMemo(() => noteImages(notes, imageUrls), [imageUrls, notes]);
  const summary = summarizeNotesSync({
    confirmed: confirmedNotes,
    queue,
    conflicts,
    serverError: notesQuery.isError || (!notesQuery.data && notesQuery.fetchStatus === 'paused'),
    fromCache,
    fetching: notesQuery.isFetching,
  });
  const ready = Boolean(notesQuery.data || offline.cache);
  const loading = !ready && (notesQuery.isLoading || offline.loading || notesQuery.fetchStatus === 'paused');
  const draft = draftState.draft;
  const draftImage = useMobileNoteImageUrls(draft.imageKey ? [{ imageKey: draft.imageKey }] : NO_NOTES);
  const editing = draft.target?.kind === 'edit' ? draft.target : null;
  const busy = draftState.loading || pendingQueue.loading;

  const scroller = useRef<ScrollViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const positions = useRef(new Map<string, ViewInstance>());
  const pinned = useRef(true);
  const opened = useRef(false);
  const lastSubmit = useRef(0);
  const imagePick = useRef(0);
  const stash = useRef<{ body: string; imageDataUrl?: string; imageKey?: string } | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);

  const register = useCallback((id: string, view: ViewInstance | null) => {
    if (view) positions.current.set(id, view);
    else positions.current.delete(id);
  }, []);

  const focusNote = useCallback((id: string) => {
    const node = positions.current.get(id);
    const root = content.current;
    if (!node || !root) return false;
    pinned.current = false;
    node.measureLayout(root, (_x, y) => scroller.current?.scrollTo({ y: Math.max(0, y - 120), animated: true }));
    clearTimeout(highlightTimer.current);
    setHighlightedId(id);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return true;
  }, []);

  const wanted = useRef(focusId ?? null);
  useEffect(() => {
    const id = wanted.current;
    if (!id || !ready) return;
    const frame = requestAnimationFrame(() => {
      wanted.current = null;
      opened.current = true;
      focusNote(id);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusNote, ready, notes]);

  useFocusEffect(
    useCallback(() => {
      const id = takeNoteFocus(gameId);
      if (!id) return undefined;
      const frame = requestAnimationFrame(() => focusNote(id));
      return () => cancelAnimationFrame(frame);
    }, [focusNote, gameId]),
  );

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    pinned.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < NEAR_END;
  };
  const onContentSize = () => {
    if (!opened.current) {
      if (!notes.length || wanted.current) return;
      opened.current = true;
      scroller.current?.scrollToEnd({ animated: false });
      return;
    }
    if (pinned.current) scroller.current?.scrollToEnd({ animated: true });
  };
  const onViewport = () => {
    if (opened.current && pinned.current) scroller.current?.scrollToEnd({ animated: false });
  };

  const unhide = useCallback((id: string) => {
    setHidden((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);
  const remove = useRef(deleteNote.mutate);
  useEffect(() => {
    remove.current = deleteNote.mutate;
  });
  const pendingDeletes = useRef(new Map<string, { note: LocalNote; timer: ReturnType<typeof setTimeout> }>());
  const commitDelete = useCallback(
    (id: string) => {
      const pending = pendingDeletes.current.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingDeletes.current.delete(id);
      const key = notesQueryKey(context, gameId);
      remove.current(
        { gameId, noteId: id, expectedUpdatedAt: pending.note.updatedAt },
        {
          onSuccess: () => queryClient.setQueryData<LocalNote[]>(key, (list) => list?.filter((note) => note.id !== id)),
          onError: (error) => toast({ message: error.message, tone: 'error' }),
          onSettled: () => unhide(id),
        },
      );
    },
    [context, gameId, queryClient, unhide],
  );
  useEffect(() => {
    const pending = pendingDeletes.current;
    return () => {
      for (const id of Array.from(pending.keys())) commitDelete(id);
    };
  }, [commitDelete]);

  const restoreStash = () => {
    const kept = stash.current;
    stash.current = null;
    if (kept && (kept.body || kept.imageDataUrl || kept.imageKey)) draftState.setDraft({ body: kept.body, imageDataUrl: kept.imageDataUrl, imageKey: kept.imageKey, updatedAt: new Date().toISOString() });
    else draftState.clearDraft();
  };
  const beginEdit = (note: LocalNote) => {
    if (!editing) stash.current = { body: draft.body, imageDataUrl: draft.imageDataUrl, imageKey: draft.imageKey };
    imagePick.current += 1;
    setImageError('');
    draftState.setDraft({ target: { kind: 'edit', id: note.id, createdAt: note.createdAt, expectedUpdatedAt: note.updatedAt }, body: note.body, imageDataUrl: note.imageDataUrl, imageKey: note.imageKey, updatedAt: new Date().toISOString() });
    setTimeout(() => input.current?.focus(), 50);
  };
  const cancelEdit = () => {
    imagePick.current += 1;
    setImageError('');
    restoreStash();
  };

  const deleteWithUndo = (note: LocalNote) => {
    if (pendingDeletes.current.has(note.id)) return;
    if (editing?.id === note.id) cancelEdit();
    haptic.light();
    setHidden((current) => new Set(current).add(note.id));
    pendingDeletes.current.set(note.id, { note, timer: setTimeout(() => commitDelete(note.id), NOTE_DELETE_UNDO_MS) });
    toast({
      message: notesJournalLabels.deleted,
      duration: NOTE_DELETE_UNDO_MS,
      undo: () => {
        const pending = pendingDeletes.current.get(note.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        pendingDeletes.current.delete(note.id);
        unhide(note.id);
      },
    });
  };

  const submit = () => {
    const text = draft.body.trim();
    if ((!text && !hasNoteImage(draft)) || busy || preparing || !userId) return;
    const now = Date.now();
    if (now - lastSubmit.current < DOUBLE_TAP_MS) return;
    lastSubmit.current = now;
    if (text.length > NOTE_BODY_MAX_LENGTH) {
      toast({ message: notesJournalLabels.tooLong, tone: 'error' });
      return;
    }
    setImageError('');
    if (editing) {
      pendingQueue.submitUpdate(
        { id: editing.id, userId, gameId, body: text, imageDataUrl: draft.imageDataUrl, imageKey: draft.imageKey, createdAt: editing.createdAt, updatedAt: new Date().toISOString() },
        editing.expectedUpdatedAt,
      );
      haptic.light();
      restoreStash();
      return;
    }
    pinned.current = true;
    opened.current = true;
    const target = draft.target || { kind: 'new' as const, id: createNativeNoteId(), createdAt: new Date().toISOString() };
    pendingQueue.submitCreate({ id: target.id, userId, gameId, body: text, imageDataUrl: draft.imageDataUrl, imageKey: draft.imageKey, createdAt: target.createdAt, updatedAt: target.createdAt });
    haptic.light();
    draftState.clearDraft();
  };

  const { setDraft } = draftState;

  const pickImage = async () => {
    const pick = ++imagePick.current;
    setImageError('');
    setScene(null);
    try {
      const picked = await pickPhoto();
      if (pick !== imagePick.current || !picked) return;
      setPreparing(true);
      const dataUrl = await prepareNoteImage(picked);
      if (pick !== imagePick.current) return;
      setDraft((current) => ({ ...current, imageDataUrl: dataUrl, imageKey: undefined, updatedAt: new Date().toISOString() }));
    } catch (error) {
      if (pick === imagePick.current) setImageError(error instanceof Error && error.message ? error.message : 'Não foi possível abrir as fotos. Tente novamente.');
    } finally {
      if (pick === imagePick.current) setPreparing(false);
    }
  };

  const sceneStarted = useRef(false);
  useEffect(() => {
    if (!start || draftState.loading || sceneStarted.current) return;
    sceneStarted.current = true;
    clearNoteStart(gameId);
    const pick = ++imagePick.current;
    const focus = setTimeout(() => input.current?.focus(), 350);
    void prepareNoteImageFromUrl(start.imageUrl)
      .then((dataUrl) => {
        if (pick === imagePick.current) setDraft((current) => ({ ...current, imageDataUrl: dataUrl, imageKey: undefined, updatedAt: new Date().toISOString() }));
      })
      .catch(() => {
        if (pick !== imagePick.current) return;
        setImageError(notesJournalLabels.sceneFailed);
        setDraft((current) => ({ ...current, body: withSceneReference(current.body, start.scene), updatedAt: new Date().toISOString() }));
      })
      .finally(() => {
        if (pick !== imagePick.current) return;
        setPreparing(false);
        setScene(null);
      });
    return () => clearTimeout(focus);
  }, [draftState.loading, gameId, setDraft, start]);

  const openImage = (note: LocalNote) => {
    const index = Math.max(0, gallery.indexOf(note.id));
    showNoteGallery(gameId, {
      images: gallery.images,
      noteIds: gallery.noteIds,
      captions: gallery.noteIds.map((id) => {
        const item = notes.find((candidate) => candidate.id === id);
        return item ? noteImageCaption(item.createdAt) : '';
      }),
    });
    go(imagesPath(game ?? { id: gameId }, 'anotacoes', index));
  };

  const syncAgain = () => {
    void notesQuery.refetch();
    pendingQueue.retryAll();
  };
  const actions: NotesSyncActions = {
    retry: syncAgain,
    useLocal: pendingQueue.resolveUseLocal,
    useRemote: pendingQueue.resolveUseRemote,
    editRemote: (noteId, remote) => {
      pendingQueue.resolveUseRemote(noteId);
      beginEdit(remote);
    },
    acceptDeletion: pendingQueue.resolveAcceptDeletion,
    keepAsNew: pendingQueue.resolveKeepAsNew,
    discard: pendingQueue.discardPending,
    sendWithoutImage: pendingQueue.retryWithoutImage,
  };
  const conflictEntries = Array.from(conflicts.entries());
  const rejected = Array.from(queue.values()).filter((entry) => entry.rejectedReason);
  const retryCount = Math.max(0, ...Array.from(queue.values()).filter((entry) => entry.lastError && !entry.rejectedReason).map((entry) => entry.generation));
  const problems = [draftState.error?.message, pendingQueue.corruptionError?.message].filter((message): message is string => Boolean(message));
  const menuFor: MenuFor = (note) => (queue.has(note.id) ? null : { onEdit: () => beginEdit(note), onDelete: () => deleteWithUndo(note) });

  return (
    <View className="flex-1">
      <TopBar back={gameHref(game ?? { id: gameId })} title={game?.title ?? notesJournalLabels.back} />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          ref={scroller}
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={32}
          onScroll={onScroll}
          onContentSizeChange={onContentSize}
          onLayout={onViewport}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}
        >
          <View ref={content} collapsable={false} className="gap-6">
            <JournalHeader game={game} count={notes.length || undefined} />
            {isDemo ? null : (
              <NotesSyncPanel
                summary={summary}
                conflicts={conflictEntries}
                rejected={rejected}
                retryCount={retryCount}
                cachedAt={fromCache ? offline.cache?.savedAt : undefined}
                syncing={notesQuery.isFetching}
                problems={problems}
                busy={busy}
                actions={actions}
              />
            )}
            {notesQuery.isError && !offline.cache ? (
              <EmptyState icon="cloud-off" title={notesQuery.error.message} action={<Button variant="tinted" title={notesJournalLabels.retry} onPress={syncAgain} />} />
            ) : loading ? (
              <TimelineSkeleton />
            ) : notes.length ? (
              <Timeline
                segments={segments}
                entry={(note) => (
                  <NoteEntry
                    key={note.id}
                    note={note}
                    pending={queue.has(note.id)}
                    rejected={Boolean(queue.get(note.id)?.rejectedReason)}
                    editing={editing?.id === note.id}
                    highlighted={highlightedId === note.id}
                    actions={menuFor(note)}
                    image={noteImageSource(note, imageUrls)}
                    onOpenImage={openImage}
                    register={register}
                  />
                )}
              />
            ) : (
              <EmptyState icon="notebook-pen" title={notesJournalLabels.emptyTitle(game?.title)} message={notesJournalLabels.emptyMessage} />
            )}
          </View>
        </ScrollView>
        <NoteComposer
          inputRef={input}
          body={draft.body}
          image={noteImageSource(draft, draftImage)}
          attached={hasNoteImage(draft)}
          scenePreview={scene?.imageUrl}
          preparing={preparing}
          imageError={imageError}
          editing={Boolean(editing)}
          disabled={busy || !ready}
          onChangeBody={(body) => setDraft((current) => ({ ...current, body, updatedAt: new Date().toISOString() }))}
          onPickImage={() => void pickImage()}
          onRemoveImage={() => setDraft((current) => ({ ...current, imageDataUrl: undefined, imageKey: undefined, updatedAt: new Date().toISOString() }))}
          onCancelEdit={cancelEdit}
          onSubmit={submit}
        />
      </KeyboardAvoidingView>
    </View>
  );
}
