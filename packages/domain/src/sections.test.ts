import assert from 'node:assert/strict';
import test from 'node:test';
import { CLUB_DESKTOP_TABS, CLUB_TABS, clubMeetingsHref, isClubTab, quickVotingHref } from './sections';

test('pending votes open the club voting tab with the quick deck', () => {
  assert.equal(quickVotingHref('turma'), '/c/turma?aba=votacao&rapida=iniciar');
});

test('the desktop club shows the phone tabs, in the same order, plus the meetings', () => {
  assert.deepEqual(CLUB_DESKTOP_TABS.filter(isClubTab), [...CLUB_TABS]);
  assert.deepEqual(CLUB_DESKTOP_TABS.filter(tab => !isClubTab(tab)), ['encontros']);
  assert.equal(clubMeetingsHref('turma'), '/c/turma/encontros');
});
