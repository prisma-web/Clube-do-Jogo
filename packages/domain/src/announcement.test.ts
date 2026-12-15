import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANNOUNCEMENT_WINDOW_DAYS, announcementSql, gameAnnouncement, isRecentAnnouncement, newestAnnouncementFirst, type AnnouncedRecord } from './announcement';
import { shiftDay } from './dates';

const today = '2026-12-15';
const homeCutoff = shiftDay(today, -ANNOUNCEMENT_WINDOW_DAYS.home);

test('the home shelf keeps announcements of the last 90 days, never a future or year-only one', () => {
  assert.equal(homeCutoff, '2026-09-16');
  const recent = (announced_at: string | null) => isRecentAnnouncement({ announced_at }, today, homeCutoff);
  assert.ok(recent('2026-12-15'));
  assert.ok(recent('2026-09-16'));
  assert.ok(!recent('2026-09-15'));
  assert.ok(recent('2026-10'), 'a month inside the window counts');
  assert.ok(!recent('2026-09'), 'a month that starts before the window does not');
  assert.ok(!recent('2026'), 'a year says nothing about when it was shown');
  assert.ok(!recent('2026-12-16'), 'a date after today is bad data');
  assert.ok(!recent(null));
});

test('announcements run from the newest to the oldest', () => {
  const list: AnnouncedRecord[] = [{ announced_at: '2026-10-01' }, { announced_at: '2026-12-10' }, { announced_at: '2026-12' }, { announced_at: null }];
  assert.deepEqual(list.sort(newestAnnouncementFirst).map(game => game.announced_at), ['2026-12-10', '2026-12', '2026-10-01', null]);
});

test('an announcement reaches the app only with a known source', () => {
  assert.deepEqual(gameAnnouncement({ announced_at: '2026-12-10', announced_source: 'wikidata-p6949' }), { announced_at: '2026-12-10', source: 'wikidata-p6949' });
  assert.deepEqual(gameAnnouncement({ announced_at: '2026-11-02', announced_source: 'wikidata-created' }), { announced_at: '2026-11-02', source: 'wikidata-created' });
  assert.equal(gameAnnouncement({ announced_at: '2026-12-10', announced_source: null }), null);
  assert.equal(gameAnnouncement({ announced_at: '', announced_source: 'wikidata-p6949' }), null);
});

test('the SQL window compares the same text the domain rule compares', () => {
  const sql = announcementSql('p.payload');
  assert.equal(sql.at, `(p.payload->>'announced_at') COLLATE "C"`);
  assert.equal(sql.within('$1', '$2'), `${sql.at}>=$2 AND ${sql.at}<=$1 AND length(p.payload->>'announced_at')>=7`);
});
