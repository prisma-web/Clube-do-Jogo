import { flattenComments } from '@clube-do-jogo/data';
import { dayKey, groupThreadMessages, spoilerTagLabel, type ClubComment } from '@clube-do-jogo/domain';

export type MessageRowItem =
  | { kind: 'day'; key: string; at: string }
  | { kind: 'message'; key: string; comment: ClubComment; parent: ClubComment | null; first: boolean };

export type PreviewMessageRow = Extract<MessageRowItem, { kind: 'message' }>;

export type MessageQuote = { name: string; text: string };

export const authorName = (comment: ClubComment) => comment.profile?.name || 'Membro';

export const previewText = (comment: ClubComment) => (comment.spoiler ? spoilerTagLabel(comment.spoiler.hint) : comment.body);

export function commentQuote(parent: ClubComment | null): MessageQuote | null {
  return parent ? { name: authorName(parent), text: previewText(parent) } : null;
}

function chronological(comments: readonly ClubComment[]): ClubComment[] {
  return flattenComments([...comments]).sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id));
}

function parentOf(comment: ClubComment, byId: ReadonlyMap<string, ClubComment>): ClubComment | null {
  return comment.parent_id ? byId.get(comment.parent_id) ?? null : null;
}

export function messageRows(comments: readonly ClubComment[]): MessageRowItem[] {
  const messages = chronological(comments);
  const byId = new Map(messages.map(message => [message.id, message]));
  const rows: MessageRowItem[] = [];
  let day = '';
  for (const group of groupThreadMessages(messages)) {
    group.forEach((comment, index) => {
      const current = dayKey(comment.created_at);
      const newDay = current !== day;
      if (newDay) rows.push({ kind: 'day', key: current, at: comment.created_at });
      day = current;
      rows.push({ kind: 'message', key: comment.id, comment, parent: parentOf(comment, byId), first: index === 0 || newDay });
    });
  }
  return rows;
}

export function previewMessageRows(comments: readonly ClubComment[], limit = 3): PreviewMessageRow[] {
  const messages = chronological(comments);
  const byId = new Map(messages.map(message => [message.id, message]));
  const latest = limit > 0 ? messages.slice(-limit) : [];
  return groupThreadMessages(latest).flatMap(group => group.map((comment, index): PreviewMessageRow => ({
    kind: 'message',
    key: comment.id,
    comment,
    parent: parentOf(comment, byId),
    first: index === 0,
  })));
}
