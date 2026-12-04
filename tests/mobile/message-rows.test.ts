import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, compositeOver, contrastRatio, parseColor, type ClubComment } from '@clube-do-jogo/domain';
import { ownBubbleColor } from '../../apps/mobile/src/features/timeline/bubble-tint';
import { messageRows } from '../../apps/mobile/src/features/timeline/message-rows';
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
