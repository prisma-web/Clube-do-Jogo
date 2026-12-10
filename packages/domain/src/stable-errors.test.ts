import assert from 'node:assert/strict';
import test from 'node:test';
import { DIARY_ERROR_TEXT, LIMIT_MESSAGES, diaryErrorKey, diaryErrorText, stableError, stableErrorKey } from './stable-errors';

test('reads the stable key and Portuguese hint of a rule error', () => {
  assert.deepEqual(stableError({ code: 'P0001', message: 'meeting_time_past', hint: 'Escolha uma data no futuro.' }),
    { key: 'meeting_time_past', text: 'Escolha uma data no futuro.', kind: 'rule' });
  assert.equal(stableErrorKey({ code: 'P0001', message: 'invite_banned', hint: null }), 'invite_banned');
  assert.equal(stableError({ code: 'P0001', message: 'Too many comments' }), null, 'free text is not a stable key');
});

test('maps named limits and permission errors', () => {
  const limit = stableError({ code: '23514', message: 'new row for relation "club_meeting_rsvps" violates check constraint "club_meeting_rsvps_reason_limit"' });
  assert.deepEqual(limit, { key: 'club_meeting_rsvps_reason_limit', text: LIMIT_MESSAGES.club_meeting_rsvps_reason_limit, kind: 'limit' });
  assert.equal(stableError({ code: '23514', message: 'violates check constraint "something_else"' }), null);
  assert.equal(stableError({ code: '42501', message: 'Membership required' })?.kind, 'forbidden');
  assert.equal(stableError(null), null);
  assert.equal(stableError({ code: 'PGRST301', message: 'JWT expired' }), null);
});

test('a duplicate list item is told apart from other unique violations', () => {
  const duplicate = { code: '23505', message: 'duplicate key value violates unique constraint "game_list_items_pkey"', details: 'Key (list_id, game_id)' };
  assert.equal(diaryErrorKey(duplicate), 'list_item_duplicate');
  assert.equal(diaryErrorText(duplicate), DIARY_ERROR_TEXT.list_item_duplicate);
  const other = { code: '23505', message: 'duplicate key value violates unique constraint "favorite_games_pkey"', details: '' };
  assert.equal(diaryErrorKey(other), null);
  assert.equal(diaryErrorText(other), null);
});

test('diary text wins over the server hint for a stable key, else the server hint is used', () => {
  assert.equal(diaryErrorKey({ code: 'P0001', message: 'list_limit_reached', hint: 'outro' }), 'list_limit_reached');
  assert.equal(diaryErrorText({ code: 'P0001', message: 'list_limit_reached', hint: 'outro' }), 'Você chegou ao limite de 100 listas.');
  assert.equal(diaryErrorText({ code: 'P0001', message: 'meeting_time_past', hint: 'Escolha uma data no futuro.' }), 'Escolha uma data no futuro.');
  assert.equal(diaryErrorText({ code: 'P0001', message: 'meeting_time_past', hint: null }), 'Não foi possível concluir. Tente de novo.');
});

test('limits, permission and unknown errors in the diary', () => {
  const limit = { code: '23514', message: 'violates check constraint "game_lists_title_limit"' };
  assert.equal(diaryErrorKey(limit), 'game_lists_title_limit');
  assert.equal(diaryErrorText(limit), LIMIT_MESSAGES.game_lists_title_limit);
  assert.equal(diaryErrorKey({ code: '42501', message: 'denied' }), 'forbidden');
  assert.equal(diaryErrorText({ code: '42501', message: 'denied' }), DIARY_ERROR_TEXT.forbidden);
  assert.equal(diaryErrorText({ code: 'PGRST301', message: 'JWT expired' }), null);
  assert.equal(diaryErrorKey(null), null);
  assert.equal(diaryErrorText(null), null);
  assert.equal(diaryErrorText(new Error('boom')), null);
});
