'use client';

import { apiFetch } from '@/lib/api-client';
import { apiRoutes, createCommentsClient, type ApiRequestBody } from '@clube-do-jogo/data';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import * as Dialog from '@radix-ui/react-dialog';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import EmojiPicker, { EmojiStyle, Theme, type EmojiClickData } from 'emoji-picker-react';
import { CornerDownRight, MessageCircle, Send, SmilePlus, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { demoCommentsFor, demoProfiles } from '@/lib/demo-data';
import type { ClubComment, CommentReaction, Game } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useApp } from './app-provider';
import { Avatar } from './ui/avatar';
import { Skeleton } from './ui/skeleton';
import { NomaiThreadConnector } from './nomai-thread-connector';
import { MonthClosingPost } from './month-closing';
import { BadgeMedal, useClubBadges } from './club-badges';

export function Timeline({ game }: { game: Game }) {
  const supabase = useMemo(() => createClient(), []);
  const { user, profile, isDemo, dataClient, selectedMonth, isHistorical, runOptimistic } = useApp();
  const [body, setBody] = useState('');
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);
  const [reactionNotice, setReactionNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ comment: ClubComment; rootId: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reactionTarget, setReactionTarget] = useState<ClubComment | null>(null);
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  const [commentsParent] = useAutoAnimate<HTMLDivElement>({ duration: 160, easing: 'cubic-bezier(.22, 1, .36, 1)' });

  const query = useStaleQuery<ClubComment[]>(`comments:${game.id}:${selectedMonth}`, async () => {
    if (isDemo) return demoCommentsFor(game.id, selectedMonth);
    return dataClient.readCommentTimeline({ userId: user?.id ?? '', gameId: game.id, clubMonth: selectedMonth });
  });
  const comments = query.data || [];
  const refreshTimeline = query.refresh;
  const userId = user?.id;

  useEffect(() => {
    if (isDemo || !userId) return;
    return createCommentsClient({ supabase }).subscribe({
      userId,
      isDemo,
      gameId: game.id,
      clubMonth: selectedMonth,
      onEvent: () => void refreshTimeline(),
    });
  }, [game.id, isDemo, refreshTimeline, selectedMonth, supabase, userId]);

  async function post(parentId: string | null) {
    const text = (parentId ? replyBody : body).trim();
    if (!text || isHistorical) return;
    setSending(true);
    const now = new Date().toISOString();
    const next: ClubComment = { id: `optimistic-${crypto.randomUUID()}`, user_id: user!.id, game_id: game.id, club_month: selectedMonth, parent_id: parentId, body: text, created_at: now, updated_at: now, profile: profile || demoProfiles[0], reactions: [], replies: [] };
    const nextComments = parentId ? comments.map(comment => comment.id === parentId ? { ...comment, replies: [...comment.replies, next] } : comment) : [...comments, next];
    setBody('');
    setReplyBody('');
    setReplyingTo(null);
    if (isDemo) {
      query.setData(nextComments);
    } else {
      let savedCommentId: string | null = null;
      const saved = await runOptimistic(parentId ? 'Enviando resposta…' : 'Publicando comentário…', () => query.setData(nextComments), () => query.setData(comments), async () => {
        savedCommentId = await dataClient.insertComment({ userId: user!.id, gameId: game.id, clubMonth: selectedMonth, parentId, body: text });
      });
      if (saved) {
        await query.refresh();
        if (savedCommentId) {
          void apiFetch(apiRoutes.pushComment.path, {
            method: apiRoutes.pushComment.method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ commentId: savedCommentId } satisfies ApiRequestBody<'pushComment'>),
          }).catch(() => {});
        }
      }
      else if (parentId) {
        setReplyingTo(parentId);
        setReplyBody(text);
      } else setBody(text);
    }
    setSending(false);
  }

  async function toggleReaction(comment: ClubComment, emoji: string, rootId: string) {
    const reaction = comment.reactions.find(item => item.emoji === emoji);
    if (!reaction && comment.reactions.length >= 10) {
      setReactionNotice('Limite de 10 emojis diferentes atingido neste comentário.');
      return;
    }
    setReactionNotice('');
    const nextReaction: CommentReaction = reaction ? {
      ...reaction,
      reactedByMe: !reaction.reactedByMe,
      users: reaction.reactedByMe ? reaction.users.filter(person => person.id !== user!.id) : [...reaction.users, profile || demoProfiles[0]],
    } : { emoji, reactedByMe: true, users: [profile || demoProfiles[0]] };
    const updateComment = (item: ClubComment) => item.id === comment.id ? { ...item, reactions: reaction ? item.reactions.map(value => value.emoji === emoji ? nextReaction : value).filter(value => value.users.length) : [...item.reactions, nextReaction] } : item;
    const nextComments = comments.map(root => root.id === rootId ? (root.id === comment.id ? updateComment(root) : { ...root, replies: root.replies.map(updateComment) }) : root);
    if (isDemo) {
      query.setData(nextComments);
      return;
    }
    const request = () => dataClient.writeCommentReaction({ userId: user!.id, commentId: comment.id, emoji, gameId: game.id, clubMonth: selectedMonth, enabled: !reaction?.reactedByMe });
    await runOptimistic(reaction?.reactedByMe ? 'Removendo reação…' : 'Adicionando reação…', () => query.setData(nextComments), () => query.setData(comments), request);
  }

  function toggleReply(commentId: string) {
    setReplyingTo(current => current === commentId ? null : commentId);
  }

  async function deleteComment() {
    if (!deleteTarget || isHistorical) return;
    const { comment, rootId } = deleteTarget;
    const nextComments = comment.id === rootId
      ? comments.filter(item => item.id !== comment.id)
      : comments.map(root => root.id === rootId ? { ...root, replies: root.replies.filter(reply => reply.id !== comment.id) } : root);
    setDeleting(true);
    if (isDemo) {
      query.setData(nextComments);
      setDeleteTarget(null);
    } else {
      const deleted = await runOptimistic(
        'Apagando comentário…',
        () => query.setData(nextComments),
        () => query.setData(comments),
        () => dataClient.deleteOwnComment({ userId: user!.id, commentId: comment.id }),
      );
      if (deleted) setDeleteTarget(null);
    }
    setDeleting(false);
  }

  return <>
    <div ref={commentsParent} className="space-y-4">
      {!isHistorical && <div className="comment-composer rounded-2xl bg-white/[0.025] p-3"><div className="flex items-start gap-3"><Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} className="comment-avatar size-9" /><textarea value={body} onChange={event => setBody(event.target.value)} rows={2} placeholder="O que você está achando do jogo?" className="min-h-16 min-w-0 flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed outline-none placeholder:text-zinc-600" /></div><div className="mt-2 flex justify-end"><button disabled={!body.trim() || sending} onClick={() => void post(null)} className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-4 text-xs font-bold transition active:scale-95 disabled:bg-zinc-800 disabled:text-zinc-600"><Send className="size-3.5" />Comentar</button></div></div>}
      {reactionNotice && <div className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{reactionNotice}</div>}
      {query.isInitialLoading ? <div className="space-y-3">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-32 w-full" />)}</div> : comments.length === 0 ? <div className="grid min-h-56 place-items-center rounded-3xl border border-dashed border-white/10 p-8 text-center"><div><MessageCircle className="mx-auto size-8 text-zinc-700" /><h3 className="mt-3 text-sm font-bold text-zinc-300">A conversa ainda não começou</h3><p className="mt-1 text-xs text-zinc-500">Compartilhe a primeira impressão sobre o jogo.</p></div></div> : comments.map(comment => {
        const focusedReply = comment.replies.find(reply => reply.id === focusedCommentId);
        const pathActive = focusedCommentId === comment.id || Boolean(focusedReply);
        return (
        <div key={comment.id} className="thread-group" data-thread-path-active={pathActive || undefined}>
          <Comment comment={comment} rootId={comment.id} pathActive={pathActive} selectedCommentId={focusedCommentId} currentUserId={user!.id} isHistorical={isHistorical} onSelect={setFocusedCommentId} onReact={toggleReaction} onToggleReply={toggleReply} onDelete={setDeleteTarget} onShowReactions={setReactionTarget} />
          {(comment.replies.length > 0 || replyingTo === comment.id) && <div className="thread-branch ml-9 mt-3 space-y-2 pl-4 sm:ml-12">{comment.replies.map(reply => <div key={reply.id} className="thread-path" data-thread-path-active={focusedCommentId === reply.id || undefined}><NomaiThreadConnector active={focusedCommentId === reply.id} className="nomai-thread-connector" /><Comment comment={reply} rootId={comment.id} nested pathActive={focusedCommentId === reply.id} selectedCommentId={focusedCommentId} currentUserId={user!.id} isHistorical={isHistorical} onSelect={setFocusedCommentId} onReact={toggleReaction} onToggleReply={toggleReply} onDelete={setDeleteTarget} onShowReactions={setReactionTarget} /></div>)}
            {replyingTo === comment.id && <div className="mt-2 flex items-center gap-2"><input autoFocus value={replyBody} onChange={event => setReplyBody(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void post(comment.id); }} placeholder={`Responder a ${comment.profile?.name || 'membro'}…`} className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-xs outline-none focus:border-violet-500" /><button aria-label="Enviar resposta" disabled={!replyBody.trim()} onClick={() => void post(comment.id)} className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-600 disabled:bg-zinc-800"><Send className="size-3.5" /></button></div>}
          </div>}
        </div>
      );})}
      {isHistorical && !query.isInitialLoading && <MonthClosingPost month={selectedMonth} />}
    </div>
    <Dialog.Root open={Boolean(deleteTarget)} onOpenChange={open => { if (!open && !deleting) setDeleteTarget(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="animated-modal fixed left-1/2 top-1/2 z-[91] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#121216] p-5 shadow-2xl outline-none">
          <Dialog.Title className="text-base font-black">Apagar comentário?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-zinc-400">{deleteTarget && !deleteTarget.comment.parent_id && deleteTarget.comment.replies.length > 0 ? 'As respostas também serão apagadas.' : 'Esta ação não pode ser desfeita.'}</Dialog.Description>
          <div className="mt-5 flex justify-end gap-2"><Dialog.Close asChild><button disabled={deleting} className="h-10 rounded-xl bg-white/5 px-4 text-xs font-bold text-zinc-300 transition hover:bg-white/10 disabled:opacity-50">Cancelar</button></Dialog.Close><button disabled={deleting} onClick={() => void deleteComment()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"><Trash2 className="size-3.5" />{deleting ? 'Apagando…' : 'Apagar'}</button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <Dialog.Root open={Boolean(reactionTarget)} onOpenChange={open => { if (!open) setReactionTarget(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="app-dialog animated-modal fixed left-1/2 top-1/2 z-[91] max-h-[80dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-white/10 bg-[#121216] shadow-2xl outline-none">
          <div className="app-dialog-header border-b border-white/8 px-5 py-4"><Dialog.Title className="text-base font-black">Reações</Dialog.Title><Dialog.Description className="sr-only">Pessoas que reagiram a este comentário.</Dialog.Description></div>
          <div className="max-h-[64dvh] overflow-y-auto p-3">{reactionTarget?.reactions.flatMap(reaction => reaction.users.map(person => <div key={`${reaction.emoji}-${person.id}`} className="reaction-person flex items-center gap-3 rounded-xl px-2 py-2.5"><Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="size-10" /><span className="min-w-0 flex-1 truncate text-sm font-bold">{person.name || 'Membro'}</span><span className="text-xl" aria-label={`Reagiu com ${reaction.emoji}`}>{reaction.emoji}</span></div>))}</div>
          <div className="border-t border-white/8 p-3"><Dialog.Close className="h-10 w-full rounded-xl bg-white/5 text-xs font-bold">Fechar</Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

type ReactToComment = (comment: ClubComment, emoji: string, rootId: string) => void;

function ReactionPicker({ comment, rootId, onReact }: { comment: ClubComment; rootId: string; onReact: ReactToComment }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label="Adicionar reação" className="grid size-7 place-items-center rounded-full text-zinc-600 transition hover:bg-white/5 hover:text-zinc-300"><SmilePlus className="size-3.5" /></Popover.Trigger>
      <Popover.Portal><Popover.Content side="top" align="start" sideOffset={8} className="animated-popup z-[90] overflow-hidden rounded-2xl border border-white/10 shadow-2xl"><EmojiPicker theme={Theme.DARK} emojiStyle={EmojiStyle.NATIVE} width={Math.min(340, typeof window === 'undefined' ? 320 : window.innerWidth - 24)} height={380} previewConfig={{ showPreview: false }} searchPlaceHolder="Buscar emoji" onEmojiClick={(data: EmojiClickData) => onReact(comment, data.emoji, rootId)} /></Popover.Content></Popover.Portal>
    </Popover.Root>
  );
}

function Comment({ comment, rootId, nested = false, pathActive = false, selectedCommentId, currentUserId, isHistorical, onSelect, onReact, onToggleReply, onDelete, onShowReactions }: {
  comment: ClubComment;
  rootId: string;
  nested?: boolean;
  pathActive?: boolean;
  selectedCommentId: string | null;
  currentUserId: string;
  isHistorical: boolean;
  onSelect: (commentId: string) => void;
  onReact: ReactToComment;
  onToggleReply: (commentId: string) => void;
  onDelete: (target: { comment: ClubComment; rootId: string }) => void;
  onShowReactions: (comment: ClubComment) => void;
}) {
  const reactionHold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressReactionClick = useRef(false);
  const cancelReactionHold = () => { if (reactionHold.current) clearTimeout(reactionHold.current); };
  const badges = useClubBadges().data;

  return (
    <article
      className={nested ? 'thread-transmission thread-reply flex gap-2.5 rounded-2xl bg-white/[0.025] px-3 py-3' : 'thread-transmission comment-card rounded-2xl bg-white/[0.025] p-4'}
      data-thread-active={pathActive || undefined}
      data-thread-selected={selectedCommentId === comment.id || undefined}
      tabIndex={0}
      aria-label={`Focar transmissão de ${comment.profile?.name || 'membro'}`}
      onClick={() => onSelect(comment.id)}
      onFocus={() => onSelect(comment.id)}
      onKeyDown={event => {
        if (event.currentTarget !== event.target || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onSelect(comment.id);
      }}
    >
      <Avatar src={comment.profile?.avatar_url} crop={comment.profile?.avatar_crop} name={comment.profile?.name} className={`comment-avatar ${nested ? 'size-8' : 'size-9'}`} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="truncate text-xs font-extrabold text-zinc-200">{comment.profile?.name || 'Membro'}</span><BadgeMedal badges={badges} userId={comment.user_id} /><time className="shrink-0 rounded-full border border-white/[0.06] bg-white/[0.045] px-2 py-1 text-[10px] font-semibold text-zinc-400">{formatDateTime(comment.created_at)}</time></div>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-300">{comment.body}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {comment.reactions.map(reaction => <button key={reaction.emoji} data-active={reaction.reactedByMe} onPointerDown={() => { suppressReactionClick.current = false; reactionHold.current = setTimeout(() => { suppressReactionClick.current = true; onShowReactions(comment); }, 520); }} onPointerUp={cancelReactionHold} onPointerCancel={cancelReactionHold} onPointerLeave={cancelReactionHold} onClick={event => { if (suppressReactionClick.current) { event.preventDefault(); suppressReactionClick.current = false; return; } onReact(comment, reaction.emoji, rootId); }} title={reaction.users.map(person => person.name).join(', ')} className={`comment-reaction inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs transition active:scale-95 ${reaction.reactedByMe ? 'border-violet-400/35 bg-violet-500/15 text-violet-200' : 'border-white/8 bg-white/[0.035] text-zinc-400'}`}><span>{reaction.emoji}</span><span className="text-[10px] font-bold">{reaction.users.length}</span></button>)}
          {!isHistorical && <ReactionPicker comment={comment} rootId={rootId} onReact={onReact} />}
          {!nested && !isHistorical && <button onClick={() => onToggleReply(comment.id)} className="ml-1 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[10px] font-bold text-zinc-500 hover:bg-white/5 hover:text-zinc-300"><CornerDownRight className="size-3" />Responder</button>}
          {!isHistorical && comment.user_id === currentUserId && <button type="button" onClick={() => onDelete({ comment, rootId })} aria-label="Apagar comentário" title="Apagar comentário" className="ml-auto grid size-7 place-items-center rounded-full text-zinc-600 transition hover:bg-red-500/10 hover:text-red-300"><Trash2 className="size-3.5" /></button>}
        </div>
      </div>
    </article>
  );
}
