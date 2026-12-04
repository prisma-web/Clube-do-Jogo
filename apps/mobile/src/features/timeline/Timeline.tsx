import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Pressable, Text, View, type TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  commentSpoiler,
  friendlyRankingDay,
  maskSpoiler,
  spoilerTagLabel,
  spoilerVeilLabel,
  spoilerVisibility,
  type ClubComment,
  type SpoilerViewer,
  type SpoilerVisibility,
} from '@clube-do-jogo/domain';
import { ButtonPair } from '@/components/Button';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { BadgeMedal } from '@/features/badges/ClubBadges';
import { MonthClosingPost } from '@/features/month-closing';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useAppInternal } from '@/state/app-provider';
import { useComments, useCreateComment, useDeleteComment, useSetCommentReaction, useUpdateComment } from '@/state/discussion-queries';
import { useProgress } from '@/state/queries';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { MessageBubble } from './MessageBubble';
import { MessageComposer, type SpoilerDraft } from './MessageComposer';
import { messageRows, type MessageRowItem } from './message-rows';
import { ReactionPickerSheet, ReactionsListSheet } from './ReactionSheets';

const REACTION_LIMIT = 10;
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const;
const noSpoiler: SpoilerDraft = { enabled: false, hint: '' };

type TimelineProps = { gameId: string; clubMonth?: string; fill?: boolean };
type Layer = { kind: 'menu' | 'react' | 'reactions' | 'delete'; comment: ClubComment };
type Draft = { kind: 'reply' | 'edit'; comment: ClubComment };

const rowKey = (item: MessageRowItem) => item.key;
const authorName = (comment: ClubComment) => comment.profile?.name || 'Membro';
const previewText = (comment: ClubComment) => (comment.spoiler ? spoilerTagLabel(comment.spoiler.hint) : comment.body);

export function Timeline(props: TimelineProps) {
  const { sessionEpoch, selectedMonth } = useAppInternal();
  return <Discussion key={`${sessionEpoch}:${props.gameId}:${props.clubMonth || selectedMonth}`} {...props} />;
}

function Discussion({ gameId, clubMonth, fill = false }: TimelineProps) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { push } = useRouter();
  const { userId, isHistorical } = useAppInternal();
  const commentsQuery = useComments(gameId, clubMonth);
  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteComment();
  const setReaction = useSetCommentReaction();
  const progress = useProgress(gameId).data;
  const { layer, open, close } = useSheetLayer<Layer>();
  const input = useRef<TextInput>(null);
  const list = useRef<FlatList<MessageRowItem>>(null);

  const [body, setBody] = useState('');
  const [spoiler, setSpoiler] = useState<SpoilerDraft>(noSpoiler);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [reactionNotice, setReactionNotice] = useState('');

  const viewer = useMemo<SpoilerViewer>(() => ({
    userId,
    finishedGameIds: new Set(progress?.some(item => item.user_id === userId && item.status === 'finished') ? [gameId] : []),
  }), [gameId, progress, userId]);
  const rows = useMemo(() => messageRows(commentsQuery.data ?? []), [commentsQuery.data]);
  const newestFirst = useMemo(() => (fill ? [...rows].reverse() : rows), [fill, rows]);

  const reveal = useCallback((id: string) => setRevealedIds(current => new Set(current).add(id)), []);
  const openMenu = useCallback((comment: ClubComment) => open({ kind: 'menu', comment }), [open]);
  const openReactions = useCallback((comment: ClubComment) => open({ kind: 'reactions', comment }), [open]);
  const openProfile = useCallback((id: string) => push({ pathname: '/(app)/perfil/[id]', params: { id } }), [push]);

  function reset() {
    setBody('');
    setSpoiler(noSpoiler);
    setDraft(null);
  }

  function start(next: Draft) {
    close();
    setDraft(next);
    if (next.kind === 'edit') {
      setBody(next.comment.body);
      setSpoiler({ enabled: Boolean(next.comment.spoiler), hint: next.comment.spoiler?.hint ?? '' });
    }
    setTimeout(() => input.current?.focus(), 350);
  }

  function send() {
    const text = body.trim();
    if (!text || isHistorical) return;
    const message = { gameId, clubMonth, body: text, spoiler: commentSpoiler(spoiler.enabled, spoiler.hint) };
    if (draft?.kind === 'edit') {
      updateComment.mutate({ ...message, commentId: draft.comment.id, expectedUpdatedAt: draft.comment.updated_at }, { onSuccess: reset });
    } else {
      createComment.mutate({ ...message, parentId: draft?.comment.id ?? null }, { onSuccess: () => {
        reset();
        list.current?.scrollToOffset({ offset: 0, animated: true });
      } });
    }
  }

  function react(comment: ClubComment, emoji: string) {
    const existing = comment.reactions.find(reaction => reaction.emoji === emoji);
    if (!existing && comment.reactions.length >= REACTION_LIMIT) {
      setReactionNotice('Limite de 10 emojis diferentes nesta mensagem.');
      if (layer?.kind !== 'react') open({ kind: 'react', comment });
      return;
    }
    setReactionNotice('');
    close();
    setReaction.mutate({ gameId, clubMonth, commentId: comment.id, emoji, enabled: !existing?.reactedByMe });
  }

  const renderRow = useCallback((item: MessageRowItem) => {
    if (item.kind === 'day') return <DaySeparator key={item.key} at={item.at} />;
    const { comment } = item;
    return (
      <Message
        key={item.key}
        comment={comment}
        parent={item.parent}
        first={item.first}
        mine={Boolean(userId) && comment.user_id === userId}
        visibility={revealedIds.has(comment.id) ? 'revealed' : spoilerVisibility(comment, viewer)}
        onMenu={isHistorical ? undefined : openMenu}
        onReveal={reveal}
        onReactions={openReactions}
        onProfile={openProfile}
      />
    );
  }, [isHistorical, openMenu, openProfile, openReactions, reveal, revealedIds, userId, viewer]);
  const renderItem = useCallback(({ item }: { item: MessageRowItem }) => renderRow(item), [renderRow]);

  const loading = useLoadingHold(commentsQuery.isLoading);
  if (loading.hold) return <LoadingState label="Carregando conversa…" visible={loading.visible} />;
  if (commentsQuery.isError) return <ErrorState message={commentsQuery.error.message} onRetry={() => commentsQuery.refetch()} />;

  const empty = (
    <EmptyState
      icon="chatbubbles-outline"
      title={isHistorical ? 'Ninguém escreveu neste ciclo' : 'A conversa ainda não começou'}
      description={isHistorical ? undefined : 'Mande a primeira mensagem sobre o jogo.'}
    />
  );
  const selected = layer?.comment;
  const sheets = selected ? (
    <>
      {layer.kind === 'menu' ? (
        <Sheet visible title={selected.user_id === userId ? 'Sua mensagem' : authorName(selected)} onClose={close}>
          <SheetScrollView contentContainerStyle={styles.menu}>
            <View style={styles.quickReactions}>
              {QUICK_REACTIONS.map(emoji => (
                <Pressable key={emoji} onPress={() => react(selected, emoji)} accessibilityRole="button" accessibilityLabel={`Reagir com ${emoji}`} style={pressedStyle(styles.quickReaction)}>
                  <Text style={styles.quickEmoji}>{emoji}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => open({ kind: 'react', comment: selected })} accessibilityRole="button" accessibilityLabel="Outras reações" style={pressedStyle(styles.quickReaction)}>
                <Ionicons name="add" size={22} color={colors.zinc300} />
              </Pressable>
            </View>
            <SheetRow icon="arrow-undo-outline" label="Responder" onPress={() => start({ kind: 'reply', comment: selected })} />
            {selected.user_id === userId ? (
              <>
                <SheetRow icon="pencil-outline" label="Editar" onPress={() => start({ kind: 'edit', comment: selected })} />
                <SheetRow icon="trash-outline" iconColor={colors.red400} label="Apagar" onPress={() => open({ kind: 'delete', comment: selected })} />
              </>
            ) : null}
          </SheetScrollView>
        </Sheet>
      ) : null}
      <ReactionPickerSheet visible={layer.kind === 'react'} notice={reactionNotice} onClose={close} onSelect={emoji => react(selected, emoji)} />
      <ReactionsListSheet visible={layer.kind === 'reactions'} comment={selected} onClose={close} />
      <Sheet visible={layer.kind === 'delete'} title="Apagar mensagem?" onClose={close}>
        <SheetScrollView contentContainerStyle={styles.deleteBody}>
          <Text style={styles.deleteText}>{selected.replies.length ? 'As respostas também serão apagadas.' : 'Esta ação não pode ser desfeita.'}</Text>
          {deleteComment.isError ? <Text style={styles.error}>{deleteComment.error.message}</Text> : null}
          <ButtonPair
            negative={{ label: 'Cancelar', onPress: close }}
            positive={{
              label: 'Apagar',
              variant: 'danger',
              loading: deleteComment.isPending,
              onPress: () => deleteComment.mutate(
                { gameId, clubMonth, commentId: selected.id, expectedUpdatedAt: selected.updated_at },
                { onSuccess: close },
              ),
            }}
          />
        </SheetScrollView>
      </Sheet>
    </>
  ) : null;

  if (!fill) {
    return (
      <View>
        {rows.length ? rows.map(renderRow) : empty}
        {isHistorical && clubMonth ? <MonthClosingPost month={clubMonth} /> : null}
        {sheets}
      </View>
    );
  }
  const sendError = draft?.kind === 'edit' ? updateComment.error : createComment.error;
  return (
    <AboveKeyboard>
      {rows.length ? (
        <FlatList
          ref={list}
          inverted
          data={newestFirst}
          keyExtractor={rowKey}
          renderItem={renderItem}
          initialNumToRender={14}
          maxToRenderPerBatch={10}
          windowSize={9}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          style={styles.list}
          contentContainerStyle={styles.listContent}
        />
      ) : <View style={styles.list}>{empty}</View>}
      {isHistorical ? null : (
        <MessageComposer
          ref={input}
          body={body}
          onBody={setBody}
          spoiler={spoiler}
          onSpoiler={setSpoiler}
          context={draft ? { title: draft.kind === 'edit' ? 'Editar mensagem' : authorName(draft.comment), text: previewText(draft.comment) } : null}
          onCancelContext={() => (draft?.kind === 'edit' ? reset() : setDraft(null))}
          sending={createComment.isPending || updateComment.isPending}
          error={sendError?.message}
          onSend={send}
        />
      )}
      {sheets}
    </AboveKeyboard>
  );
}

function AboveKeyboard({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const style = useAnimatedStyle(() => ({ paddingBottom: Math.max(bottom, keyboard.height.get()) }));
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

function DaySeparator({ at }: { at: string }) {
  const styles = useStyles();
  return <View style={styles.day}><Text style={styles.dayText}>{friendlyRankingDay(at)}</Text></View>;
}

const Message = memo(function Message({ comment, parent, first, mine, visibility, onMenu, onReveal, onReactions, onProfile }: {
  comment: ClubComment;
  parent: ClubComment | null;
  first: boolean;
  mine: boolean;
  visibility: SpoilerVisibility;
  onMenu?: (comment: ClubComment) => void;
  onReveal: (id: string) => void;
  onReactions: (comment: ClubComment) => void;
  onProfile: (id: string) => void;
}) {
  const styles = useStyles();
  const hint = comment.spoiler?.hint ?? null;
  return (
    <MessageBubble
      mine={mine}
      first={first}
      author={comment.profile}
      badge={first && !mine ? <BadgeMedal userId={comment.user_id} /> : null}
      quote={parent ? { name: authorName(parent), text: previewText(parent) } : null}
      body={comment.body}
      veil={visibility === 'hidden' ? (
        <Pressable onPress={() => onReveal(comment.id)} accessibilityRole="button" accessibilityLabel={spoilerVeilLabel(hint)} testID={`comment-spoiler-${comment.id}`} style={pressedStyle(styles.veil)}>
          <Text style={styles.veilText} numberOfLines={3} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{maskSpoiler(comment.body)}</Text>
          <Text style={styles.veilLabel}>{spoilerVeilLabel(hint)}</Text>
        </Pressable>
      ) : null}
      tag={visibility === 'revealed' ? spoilerTagLabel(hint) : null}
      time={comment.created_at}
      onPress={onMenu ? () => onMenu(comment) : undefined}
      onAuthor={() => onProfile(comment.user_id)}
      testID={`comment-body-${comment.id}`}
      reactions={comment.reactions.length ? (
        <Pressable
          onPress={() => onReactions(comment)}
          accessibilityRole="button"
          accessibilityLabel={`Reações: ${comment.reactions.map(reaction => `${reaction.emoji} ${reaction.users.length}`).join(', ')}`}
          hitSlop={{ top: 4, bottom: 12, left: 8, right: 8 }}
          style={pressedStyle(styles.reactions)}
        >
          {comment.reactions.map(reaction => (
            <Text key={reaction.emoji} style={styles.reaction}>{reaction.emoji}{reaction.users.length > 1 ? ` ${reaction.users.length}` : ''}</Text>
          ))}
        </Pressable>
      ) : null}
    />
  );
});

const useStyles = themedStyles(colors => ({
  fill: { flex: 1 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  day: { alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.xs },
  dayText: { overflow: 'hidden', borderRadius: radii.full, paddingHorizontal: spacing.md, paddingVertical: 4, fontSize: 12, fontWeight: '600', color: colors.zinc300, backgroundColor: colors.card },
  veil: { minWidth: 160, minHeight: 44, justifyContent: 'center', borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surfaceDeep, padding: spacing.sm },
  veilText: { ...typography.body, position: 'absolute', opacity: 0 },
  veilLabel: { fontSize: 14, lineHeight: 19, fontWeight: '700', textAlign: 'center', color: colors.foreground },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -4, marginHorizontal: spacing.sm, borderRadius: radii.full, borderWidth: 1, borderColor: colors.background, backgroundColor: colors.surfaceSoft, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  reaction: { fontSize: 13, lineHeight: 18, color: colors.foreground },
  menu: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  quickReactions: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.sm },
  quickReaction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: colors.surfaceSoft },
  quickEmoji: { fontSize: 22 },
  deleteBody: { padding: spacing.lg, gap: spacing.md },
  deleteText: { ...typography.body, color: colors.zinc300 },
  error: { fontSize: 13, color: colors.red300 },
}));
