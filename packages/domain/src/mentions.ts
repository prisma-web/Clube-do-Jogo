// @mentions in conversation messages. Stored in the body as `@[Name](user-uuid)`; the server
// keeps `mentioned_user_ids` = ids in the markup (plus ids sent by the client) that are active
// members of the club. A mention is highlighted only when its id is in that list.

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const MENTION_SOURCE = `@\\[([^\\]\\n]{1,100})\\]\\((${UUID})\\)`;
const mentionPattern = () => new RegExp(MENTION_SOURCE, 'g');

export const MAX_MENTIONS_PER_MESSAGE = 20;
export const MESSAGE_MAX_LENGTH = 4000;

/** A display name that cannot break the markup: no brackets or line breaks, at most 100 characters. */
export function mentionName(name: string | null | undefined): string {
  const clean = (name || '').replace(/[\[\]\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return clean || 'Membro';
}

/** `@[Ana Ribeiro](uuid)` */
export function mentionMarkup(person: { id: string; name: string | null | undefined }): string {
  return `@[${mentionName(person.name)}](${person.id.toLowerCase()})`;
}

/** Ids mentioned in the body, in order of first appearance, without repeats, lower case. */
export function extractMentionIds(body: string): string[] {
  const ids: string[] = [];
  for (const match of body.matchAll(mentionPattern())) {
    const id = match[2].toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export type MessageSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; id: string; name: string; text: string; active: boolean };

/**
 * Splits a body for rendering. `activeIds` is the message's `mentioned_user_ids`: a mention the
 * server did not keep (not an active member) comes back with `active: false` and should be
 * drawn as plain text.
 */
export function parseMentions(body: string, activeIds?: readonly string[] | null): MessageSegment[] {
  const active = activeIds ? new Set(activeIds.map(id => id.toLowerCase())) : null;
  const segments: MessageSegment[] = [];
  let cursor = 0;
  for (const match of body.matchAll(mentionPattern())) {
    const index = match.index ?? 0;
    if (index > cursor) segments.push({ type: 'text', text: body.slice(cursor, index) });
    const id = match[2].toLowerCase();
    segments.push({ type: 'mention', id, name: match[1], text: `@${match[1]}`, active: active ? active.has(id) : true });
    cursor = index + match[0].length;
  }
  if (cursor < body.length) segments.push({ type: 'text', text: body.slice(cursor) });
  return segments;
}

/** `Oi @[Ana](uuid)!` -> `Oi @Ana!` (previews, notifications, copy to clipboard). */
export function mentionsToPlainText(body: string): string {
  return body.replace(mentionPattern(), '@$1');
}

/**
 * Replaces the `@query` being typed (ending at `caret`) with the mention markup and a space.
 * Returns the new body and caret. Null when there is no `@query` right before the caret.
 */
export function insertMention(
  body: string,
  caret: number,
  person: { id: string; name: string | null | undefined },
): { body: string; caret: number } | null {
  const query = mentionQueryAt(body, caret);
  if (!query) return null;
  const markup = `${mentionMarkup(person)} `;
  return { body: body.slice(0, query.start) + markup + body.slice(caret), caret: query.start + markup.length };
}

/**
 * The `@query` under the caret, for the member picker: starts at an `@` that begins the text or
 * follows whitespace, with up to 40 characters and no line break after it.
 */
export function mentionQueryAt(body: string, caret: number): { start: number; query: string } | null {
  const before = body.slice(0, caret);
  const match = /(^|\s)@([^\s@\[\]()]{0,40})$/.exec(before);
  if (!match) return null;
  return { start: before.length - match[2].length - 1, query: match[2] };
}

/** Members whose name matches what was typed after `@`, accents and case ignored. */
export function filterMentionCandidates<T extends { id: string; name: string | null }>(members: readonly T[], query: string, limit = 8): T[] {
  const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const wanted = fold(query);
  return members
    .filter(member => fold(member.name || '').split(/\s+/).some(part => part.startsWith(wanted)) || fold(member.name || '').startsWith(wanted))
    .slice(0, limit);
}
