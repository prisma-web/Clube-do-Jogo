import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, compositeOver, contrastRatio, parseColor, spoilerTagLabel, type ClubComment } from '@clube-do-jogo/domain';
import { ownBubbleColor } from '../../apps/mobile/src/features/timeline/bubble-tint';
import { commentQuote, messageRows, previewMessageRows } from '../../apps/mobile/src/features/timeline/message-rows';
import { themePalettes } from '../../apps/mobile/src/theme/palette';

function comment(id: string, userId: string, createdAt: string, extra: Partial<ClubComment> = {}): ClubComment {
  return {
    id,
    user_id: userId,
    game_id: 'game',
    club_month: '2026-12',
    parent_id: null,
    body: id,
    spoiler: null,
    created_at: createdAt,
    updated_at: createdAt,
    reactions: [],
    replies: [],
    ...extra,
  };
}

function outline(comments: ClubComment[]): string[] {
  return messageRows(comments).map(row => (row.kind === 'day' ? 'day' : `${row.first ? '*' : ''}${row.key}`));
}

test('messages read from the oldest to the newest whatever order they arrive in', () => {
  const rows = outline([comment('b', 'ana', '2026-12-03T15:01:00Z'), comment('a', 'ana', '2026-12-03T15:00:00Z')]);
  assert.deepEqual(rows, ['day', '*a', 'b']);
});

test('another person starts a group; a long pause on the same day does not', () => {
  const rows = outline([
    comment('a', 'ana', '2026-12-03T15:00:00Z'),
    comment('b', 'bia', '2026-12-03T15:01:00Z'),
    comment('c', 'bia', '2026-12-03T15:30:00Z'),
  ]);
  assert.deepEqual(rows, ['day', '*a', '*b', 'c']);
});

test('midnight in Brasília separates the day and starts a group', () => {
  const rows = outline([comment('a', 'ana', '2026-12-04T02:59:00Z'), comment('b', 'ana', '2026-12-04T03:01:00Z')]);
  assert.deepEqual(rows, ['day', '*a', 'day', '*b']);
});

test('a reply sits at its own time and carries the message it answers', () => {
  const reply = comment('reply', 'bia', '2026-12-03T15:20:00Z', { parent_id: 'a' });
  const rows = messageRows([
    comment('a', 'ana', '2026-12-03T15:00:00Z', { replies: [reply] }),
    comment('b', 'ana', '2026-12-03T15:10:00Z'),
  ]);
  assert.deepEqual(rows.map(row => row.key).slice(1), ['a', 'b', 'reply']);
  const last = rows[rows.length - 1];
  assert.equal(last.kind === 'message' && last.parent?.id, 'a');
});

function previewOutline(comments: ClubComment[], limit?: number): string[] {
  return previewMessageRows(comments, limit).map(row => `${row.first ? '*' : ''}${row.key}${row.parent ? `>${row.parent.id}` : ''}`);
}

test('the preview shows the latest messages, replies included, from the oldest to the newest', () => {
  const nested = comment('nested', 'ana', '2026-12-03T15:40:00Z', { parent_id: 'reply' });
  const reply = comment('reply', 'bia', '2026-12-03T15:20:00Z', { parent_id: 'a', replies: [nested] });
  const rows = previewOutline([
    comment('a', 'ana', '2026-12-03T15:00:00Z', { replies: [reply] }),
    comment('b', 'caio', '2026-12-03T15:30:00Z'),
  ]);
  assert.deepEqual(rows, ['*reply>a', '*b', '*nested>reply']);
});

test('a reply in the preview carries a message older than the preview', () => {
  const reply = comment('reply', 'bia', '2026-12-03T16:00:00Z', { parent_id: 'old' });
  const rows = previewOutline([
    comment('old', 'ana', '2026-12-03T15:00:00Z', { replies: [reply] }),
    comment('b', 'caio', '2026-12-03T15:10:00Z'),
    comment('c', 'ana', '2026-12-03T15:20:00Z'),
  ]);
  assert.deepEqual(rows, ['*b', '*c', '*reply>old']);
});

test('the preview starts a group on its first message even when the same person wrote the ones before it', () => {
  const rows = previewOutline([
    comment('a', 'ana', '2026-12-03T15:00:00Z'),
    comment('b', 'ana', '2026-12-03T15:01:00Z'),
    comment('c', 'ana', '2026-12-03T15:02:00Z'),
    comment('d', 'ana', '2026-12-03T15:03:00Z'),
    comment('e', 'bia', '2026-12-03T15:04:00Z'),
  ]);
  assert.deepEqual(rows, ['*c', 'd', '*e']);
});

test('the preview is empty with no messages or no room', () => {
  assert.deepEqual(previewOutline([]), []);
  assert.deepEqual(previewOutline([comment('a', 'ana', '2026-12-03T15:00:00Z')], 0), []);
});

test('a quoted spoiler shows its tag, and a quote without a name falls back to Membro', () => {
  const spoiler = comment('a', 'ana', '2026-12-03T15:00:00Z', { body: 'o final', spoiler: { hint: 'final' }, profile: { id: 'ana', name: 'Ana', avatar_url: null } });
  assert.deepEqual(commentQuote(spoiler), { name: 'Ana', text: spoilerTagLabel('final') });
  assert.deepEqual(commentQuote(comment('b', 'bia', '2026-12-03T15:00:00Z', { body: 'oi' })), { name: 'Membro', text: 'oi' });
  assert.equal(commentQuote(null), null);
});

test('text stays readable on both bubbles in every theme', () => {
  const low: string[] = [];
  for (const [id, colors] of Object.entries(themePalettes)) {
    for (const [side, fill] of [['own', ownBubbleColor(colors)], ['other', colors.bubble]]) {
      for (const [label, text] of [['body', colors.foreground], ['time', colors.zinc300], ...(side === 'other' ? [['name', colors.violet300]] : [])]) {
        const ratio = contrastRatio(text, fill, colors.background);
        if (ratio < CONTRAST_BODY_TEXT) low.push(`${id} ${side} ${label} ${ratio.toFixed(2)}`);
      }
      const deep = parseColor(colors.surfaceDeep);
      const base = parseColor(fill);
      assert.ok(deep && base);
      const { r, g, b } = compositeOver(deep, base);
      const quote = contrastRatio(colors.foreground, `rgb(${r}, ${g}, ${b})`, colors.background);
      if (quote < CONTRAST_BODY_TEXT) low.push(`${id} ${side} quote ${quote.toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});
