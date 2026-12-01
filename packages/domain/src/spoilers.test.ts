import assert from 'node:assert/strict';
import test from 'node:test';
import { commentSpoiler, maskSpoiler, spoilerVisibility, type SpoilerViewer } from './spoilers';

const spoiler = { user_id: 'author', game_id: 'outer-wilds', spoiler: { hint: 'final do jogo' } };
const viewer = (userId: string | null, finished: string[] = []): SpoilerViewer => ({ userId, finishedGameIds: new Set(finished) });

test('a comment without spoiler is plain for everyone', () => {
  assert.equal(spoilerVisibility({ ...spoiler, spoiler: null }, viewer('someone')), 'plain');
  assert.equal(spoilerVisibility({ ...spoiler, spoiler: null }, viewer(null)), 'plain');
});

test('a spoiler is hidden from someone who has not finished the game', () => {
  assert.equal(spoilerVisibility(spoiler, viewer('someone')), 'hidden');
  assert.equal(spoilerVisibility(spoiler, viewer('someone', ['hades'])), 'hidden');
  assert.equal(spoilerVisibility(spoiler, viewer(null)), 'hidden');
});

test('a spoiler opens by itself for its author and for whoever finished that game', () => {
  assert.equal(spoilerVisibility(spoiler, viewer('author')), 'revealed');
  assert.equal(spoilerVisibility(spoiler, viewer('someone', ['outer-wilds'])), 'revealed');
});

test('commentSpoiler trims the hint and drops an empty one', () => {
  assert.equal(commentSpoiler(false, 'final'), null);
  assert.deepEqual(commentSpoiler(true, '  depois do Interloper  '), { hint: 'depois do Interloper' });
  assert.deepEqual(commentSpoiler(true, '   '), { hint: null });
  assert.deepEqual(commentSpoiler(true, null), { hint: null });
});

test('a masked spoiler keeps its shape but none of its words', () => {
  const body = 'O loop vem da sonda.\nFinal!';
  const masked = maskSpoiler(body);
  assert.equal(masked.length, body.length);
  assert.equal(masked.replace(/\S/g, ''), body.replace(/\S/g, ''));
  assert.ok(!/loop|sonda|Final/.test(masked));
});
