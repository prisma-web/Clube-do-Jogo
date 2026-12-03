import { flattenComments } from '@clube-do-jogo/data';
import { dayKey, groupThreadMessages, type ClubComment } from '@clube-do-jogo/domain';

export type MessageRowItem =
  | { kind: 'day'; key: string; at: string }
  | { kind: 'message'; key: string; comment: ClubComment; parent: ClubComment | null; first: boolean };

export function messageRows(comments: readonly ClubComment[]): MessageRowItem[] {
  const messages = flattenComments([...comments]).sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id));
  const byId = new Map(messages.map(message => [message.id, message]));
  const rows: MessageRowItem[] = [];
  let day = '';
  for (const group of groupThreadMessages(messages)) {
    group.forEach((comment, index) => {
      const current = dayKey(comment.created_at);
      const newDay = current !== day;
      if (newDay) rows.push({ kind: 'day', key: current, at: comment.created_at });
      day = current;
      rows.push({
        kind: 'message',
        key: comment.id,
        comment,
        parent: comment.parent_id ? byId.get(comment.parent_id) ?? null : null,
        first: index === 0 || newDay,
      });
    });
  }
  return rows;
}
